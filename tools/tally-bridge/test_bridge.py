import datetime as dt, json, os, re, sys, tempfile, threading, unittest, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
sys.path.insert(0, os.path.dirname(__file__))
import bridge, mock_tally


def write_cfg(out, srv, extra=None):
    cfg = {"tally_url": f"http://127.0.0.1:{srv.server_address[1]}", "companies": ["Co A", "Co B"], "start_date": "2026-11-01",
           "pause_seconds": 0, "supabase_url": "x", "supabase_anon_key": "x", **(extra or {})}
    cpath = os.path.join(out, "c.json")
    with open(cpath, "w") as f:
        json.dump(cfg, f)
    return cpath


def run(cfg_extra, args, crash_after=None, ignore_dates=False):
    srv, h = mock_tally.start()
    h.crash_after = crash_after
    h.ignore_dates = ignore_dates
    out = tempfile.mkdtemp()
    cpath = write_cfg(out, srv, cfg_extra)
    code = bridge.main(["--config", cpath, "--out", out, "--from", "2026-11-01", "--to", "2026-11-14", *args])
    srv.shutdown(); srv.server_close()
    return code, out, h


class FakeSupabase(BaseHTTPRequestHandler):
    """Just enough PostgREST for the bridge: token, upsert, select, patch, insert."""
    tables = {}
    runs = []
    rpcs = []             # (function, arguments) in call order
    rpc_code = None       # an HTTP error code for every function call
    missing = set()       # tables the database does not have yet (owner SQL not run)
    no_opening = False    # tally_ledgers without the opening column

    def _json(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    def _body(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n)) if n else None

    def do_POST(self):
        u = urllib.parse.urlparse(self.path); body = self._body()
        if u.path.startswith("/auth/v1/token"):
            return self._json({"access_token": "tok"})
        table = u.path.rsplit("/", 1)[-1]
        if table == "tally_sync_runs":
            FakeSupabase.runs.append(body); return self._json(None)
        if table in FakeSupabase.missing:
            return self._json({"code": "PGRST205", "message": "table not found"}, 404)
        if table == "tally_ledgers" and FakeSupabase.no_opening and body and "opening" in body[0]:
            return self._json({"code": "PGRST204", "message": "column opening not found"}, 400)
        if "/rest/v1/rpc/" in u.path:
            FakeSupabase.rpcs.append((table, body))
            if FakeSupabase.rpc_code:
                return self._json({"message": "x"}, FakeSupabase.rpc_code)
            return self._json({"tally_rename_master": {"changed": 2, "more": False}, "tally_prune_masters": {"removed": 0, "kept": 0}, "tally_live_touch": True, "tally_set_company_names": None}[table])
        key = {"tally_ledgers": ("company", "name"), "tally_vouchers": ("company", "guid"), "tally_groups": ("company", "name"), "tally_stock": ("company", "as_of")}[table]
        t = FakeSupabase.tables.setdefault(table, {})
        for r in body:
            k = tuple(r[c] for c in key)
            t[k] = {**t.get(k, {}), **r}
        return self._json(None)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path.endswith("/tally_ledgers"):
            return self._json([{"name": r["name"]} for r in FakeSupabase.tables.get("tally_ledgers", {}).values() if r["company"] == q["company"][0][3:]])
        rows = list(FakeSupabase.tables.get("tally_vouchers", {}).values())
        if q.get("select") == ["alter_id"]:
            top = max((r["alter_id"] for r in rows if r["company"] == q["company"][0][3:]), default=None)
            return self._json([] if top is None else [{"alter_id": top}])
        if q.get("guid"):
            rows = [r for r in rows if r["guid"] in q["guid"][0][4:-1].split(",")]
        rows = [r for r in rows if r["company"] == q["company"][0][3:] and not (q.get("deleted") and q["deleted"][0] == "eq.false" and r.get("deleted"))]
        for f in q.get("vdate", []):
            op, val = f.split(".", 1)
            rows = [r for r in rows if (r["vdate"] >= val if op == "gte" else r["vdate"] <= val)]
        self._json([{"guid": r["guid"], "vdate": r["vdate"]} for r in rows])

    def do_PATCH(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query); body = self._body()
        ids = q["guid"][0][4:-1].split(",")
        for r in FakeSupabase.tables["tally_vouchers"].values():
            if r["guid"] in ids and (not q.get("vdate") or q["vdate"][0] == "eq." + r["vdate"]):
                r.update(body)
        self._json(None)

    def log_message(self, *a): pass


class T(unittest.TestCase):
    def test_dry_run_parses_and_dedupes(self):
        code, out, h = run({"intercompany_ledgers": {"Test Factory Ltd.": "Co B"}}, ["--company", "Co A"])
        self.assertEqual(code, 0)
        with open(os.path.join(out, "Co_A.json")) as f:
            d = json.load(f)
        self.assertEqual([l["name"] for l in d["ledgers"]], ["Cash", "Test Party & Co", "Test Factory Ltd."])
        self.assertEqual(len(d["vouchers"]), 3)
        v = {x["guid"]: x for x in d["vouchers"]}
        self.assertEqual(v["g-1"]["amount"], 1500.0)
        self.assertIn("Collection", v["g-1"]["narration"])
        self.assertEqual(v["g-2"]["counter_company"], "Co B")
        self.assertIsNone(v["g-1"]["counter_company"])
        self.assertTrue(v["g-3"]["cancelled"])
        self.assertEqual(v["g-1"]["vdate"], "2026-11-02")

    def test_invoice_voucher_gets_sales_ledger_from_inventory_postings(self):
        def v(inner):
            return ('<ENVELOPE><TALLYMESSAGE><VOUCHER REMOTEID="x"><DATE>20261105</DATE><GUID>x</GUID><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>'
                    '<VOUCHERNUMBER>9</VOUCHERNUMBER>' + inner + '</VOUCHER></TALLYMESSAGE></ENVELOPE>')
        party = '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Test Party</LEDGERNAME><AMOUNT>-1000.00</AMOUNT></ALLLEDGERENTRIES.LIST>'
        inv = ('<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>Item A</STOCKITEMNAME><ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>Sales Account</LEDGERNAME><AMOUNT>600.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>'
               '<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>Item B</STOCKITEMNAME><ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>Sales Account</LEDGERNAME><AMOUNT>400.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>')
        got = bridge.parse_vouchers(v(party + inv), "Co")[0]
        self.assertEqual(got["entries"], [{"ledger": "Test Party", "amount": -1000.0}, {"ledger": "Sales Account", "amount": 1000.0}])
        self.assertEqual(got["amount"], 1000.0)
        # already balanced by direct entries: inventory postings are not added again (no double counting)
        both = party + '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><AMOUNT>1000.00</AMOUNT></ALLLEDGERENTRIES.LIST>'
        self.assertEqual(len(bridge.parse_vouchers(v(both + inv), "Co")[0]["entries"]), 2)
        # postings that would not bring the voucher closer to balance are ignored
        bad = inv.replace("600.00", "-600.00").replace("400.00", "-400.00")
        self.assertEqual(len(bridge.parse_vouchers(v(party + bad), "Co")[0]["entries"]), 1)

    def test_an_optional_voucher_counts_in_no_balance(self):
        import mock_tally
        x = mock_tally.voucher("g-9", "20261105", "Payment", 9, "made-up bill", [("Rent", "-100.00"), ("Cash", "100.00")])
        rows = lambda flag: bridge.parse_vouchers("<ENVELOPE>" + x.replace("<ISCANCELLED>", f"<ISOPTIONAL>{flag}</ISOPTIONAL><ISCANCELLED>") + "</ENVELOPE>", "Co")[0]
        self.assertTrue(rows("Yes")["cancelled"]); self.assertEqual(rows("Yes")["narration"], "Optional in Tally. made-up bill"); self.assertEqual(len(rows("Yes")["entries"]), 2)
        self.assertFalse(rows("No")["cancelled"]); self.assertEqual(rows("No")["narration"], "made-up bill")

    def test_foreign_currency_amount_uses_base_currency_figure(self):
        self.assertEqual(bridge.num("-$ 12,000.00 @ Rs 110/$ = -Rs 1,320,000.00"), -1320000.0)
        self.assertEqual(bridge.num("$ 5,000.00 @ Rs 110/$ = Rs 550,000.00"), 550000.0)
        self.assertEqual((bridge.num("-1,234.50"), bridge.num("1234"), bridge.num(""), bridge.num("abc")), (-1234.5, 1234.0, 0.0, 0.0))
        x = ('<ENVELOPE><TALLYMESSAGE><VOUCHER REMOTEID="f"><DATE>20240130</DATE><GUID>f</GUID><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>634</VOUCHERNUMBER>'
             '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Foreign Party</LEDGERNAME><AMOUNT>-$ 28,500.00 @ Rs 110/$ = -Rs 3,134,910.00</AMOUNT></ALLLEDGERENTRIES.LIST>'
             '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Foreign</LEDGERNAME><AMOUNT>$ 28,500.00 @ Rs 110/$ = Rs 3,134,910.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER></TALLYMESSAGE></ENVELOPE>')
        got = bridge.parse_vouchers(x, "Co")[0]
        self.assertEqual(sum(e["amount"] for e in got["entries"]), 0.0)
        self.assertEqual(got["amount"], 3134910.0)

    def test_only_standard_export_requests(self):
        _, _, h = run({"stock_snapshot": False}, ["--company", "Co A"])
        self.assertTrue(all("<TALLYREQUEST>Export</TALLYREQUEST>" in b and "<TYPE>Data</TYPE>" in b for b in h.log))
        self.assertFalse(any("TDL" in b or "Import" in b for b in h.log))
        self.assertEqual(len(h.log), 2 + 14)  # ledgers + groups + one request per day

    def test_company_not_in_config_is_refused(self):
        with self.assertRaises(SystemExit):
            run({}, ["--company", "Other Co"])

    def test_stops_at_first_failure(self):
        code, out, h = run({}, [], crash_after=1)
        self.assertEqual(code, 2)
        self.assertEqual(len(h.log), 2)
        self.assertFalse(os.path.exists(os.path.join(out, "Co_A.json")))

    def test_wrong_date_from_tally_stops_without_output(self):
        code, out, h = run({}, ["--company", "Co A"], ignore_dates=True)
        self.assertEqual(code, 3)
        self.assertFalse(os.path.exists(os.path.join(out, "Co_A.json")))

    def test_live_port_needs_flag(self):
        cfg = tempfile.mktemp(suffix=".json")
        with open(cfg, "w") as f:
            json.dump({"tally_url": "http://localhost:9000", "companies": ["x"], "start_date": "2026-01-01"}, f)
        with self.assertRaises(SystemExit):
            bridge.main(["--config", cfg])

    def test_utf16_and_escaping(self):
        self.assertIn("<A/>", bridge.decode("<A/>".encode("utf-16")))
        self.assertIn("&amp;", bridge.request_xml("Day Book", "A & B"))

    def test_plan_days_window_and_wrapping_history(self):
        cfg = {"start_date": "2026-11-01", "window_days": 3, "deep_days": 4}
        today = dt.date(2026, 11, 14)
        segs, cur = bridge.plan_days(cfg, {}, today)
        self.assertEqual([str(d) for d in segs[0]], ["2026-11-12", "2026-11-13", "2026-11-14"])
        self.assertEqual([str(d) for d in segs[1]], ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"])
        self.assertEqual(str(cur), "2026-11-05")
        segs, cur = bridge.plan_days(cfg, {"deep_cursor": "2026-11-09"}, today)
        self.assertEqual([str(d) for d in segs[1]], ["2026-11-09", "2026-11-10", "2026-11-11"])
        self.assertEqual(str(cur), "2026-11-01")   # reached the window: wraps to the start
        segs, _ = bridge.plan_days({"start_date": "2026-11-12", "window_days": 3}, {}, today)
        self.assertEqual(len(segs), 1)             # short history: nothing older than the window

    def test_company_start_override(self):
        cfg = {"start_date": "2023-01-01", "company_start_dates": {"N.Zaman Ch.": "2026-01-01"}}
        self.assertEqual(bridge.company_cfg(cfg, "N.Zaman Ch.")["start_date"], "2026-01-01")
        self.assertEqual(bridge.company_cfg(cfg, "Other")["start_date"], "2023-01-01")

    def test_missing_guids(self):
        self.assertEqual(bridge.missing_guids([{"guid": "a"}, {"guid": "b"}, {"guid": "c"}], {"a", "c"}), ["b"])

    def test_groups_and_ledger_opening_in_dry_run(self):
        code, out, h = run({}, ["--company", "Co A", "--today", "2026-12-02"])
        self.assertEqual(code, 0)
        with open(os.path.join(out, "Co_A.json")) as f:
            d = json.load(f)
        g = {x["name"]: x["parent"] for x in d["groups"]}
        self.assertIsNone(g["Indirect Expenses"])          # "&#4; Primary" -> no parent
        self.assertIsNone(g["Current Assets"])             # empty parent -> no parent
        self.assertEqual(g["Area All Expenses"], "Indirect Expenses")
        led = {x["name"]: x for x in d["ledgers"]}
        self.assertEqual(led["Cash"]["opening"], -1500.0)  # negative = debit, like voucher amounts
        self.assertIn("opening", led["Test Party & Co"])   # same keys on every row
        self.assertIsNone(led["Test Party & Co"]["opening"])
        self.assertEqual(d["stock"], [{"company": "Co A", "as_of": "2026-11-30", "value": 3500.5}])  # stock is on by default
        self.assertTrue(all("<TALLYREQUEST>Export</TALLYREQUEST>" in b for b in h.log))

    def test_stock_total_and_month_ends(self):
        self.assertEqual(bridge.parse_stock_total(mock_tally.STOCK), 3500.5)
        self.assertIsNone(bridge.parse_stock_total("<ENVELOPE></ENVELOPE>"))
        ends = bridge.month_ends(dt.date(2026, 1, 1), dt.date(2026, 12, 2), 2, 3, {"2026-09-30"})
        self.assertEqual([str(e) for e in ends], ["2026-11-30", "2026-10-31", "2026-08-31", "2026-07-31", "2026-06-30"])

    def test_stock_enabled_default_is_every_company(self):
        self.assertTrue(bridge.stock_enabled({}, "Co A"))
        self.assertFalse(bridge.stock_enabled({"stock_snapshot": False}, "Co A"))
        self.assertTrue(bridge.stock_enabled({"stock_snapshot": True}, "Co A"))
        self.assertTrue(bridge.stock_enabled({"stock_snapshot": ["Co A"]}, "Co A"))
        self.assertFalse(bridge.stock_enabled({"stock_snapshot": ["Co B"]}, "Co A"))

    def test_stock_snapshot_reads_month_ends_with_standard_report(self):
        code, out, h = run({"stock_snapshot": True, "stock_recent_months": 1, "stock_backfill_months": 1}, ["--company", "Co A", "--today", "2026-12-02"])
        self.assertEqual(code, 0)
        with open(os.path.join(out, "Co_A.json")) as f:
            d = json.load(f)
        self.assertEqual(d["stock"], [{"company": "Co A", "as_of": "2026-11-30", "value": 3500.5}])  # start 2026-11-01: only Nov ends
        self.assertEqual(h.stock_dates[-1], "30-Nov-2026")
        self.assertTrue(all("<TYPE>Data</TYPE>" in b and "TDL" not in b for b in h.log))

    def test_upload_without_owner_sql_still_syncs(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        FakeSupabase.missing = {"tally_groups", "tally_stock"}; FakeSupabase.no_opening = True
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        try:
            self.assertEqual(self._upload(url, tally, out, {"stock_snapshot": True}, ["--from", "2026-11-01", "--to", "2026-11-14", "--today", "2026-12-02"]), 0)
            led = FakeSupabase.tables["tally_ledgers"]
            self.assertEqual(len(led), 3)
            self.assertFalse(any("opening" in r for r in led.values()))   # retried without the new column
            self.assertNotIn("tally_groups", FakeSupabase.tables)
            self.assertEqual(len(FakeSupabase.tables["tally_vouchers"]), 3)
            self.assertTrue(all(r["ok"] for r in FakeSupabase.runs))
        finally:
            FakeSupabase.missing = set(); FakeSupabase.no_opening = False
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_upload_groups_opening_and_stock(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        try:
            self.assertEqual(self._upload(url, tally, out, {"stock_snapshot": True}, ["--from", "2026-11-01", "--to", "2026-11-14", "--today", "2026-12-02"]), 0)
            self.assertEqual(FakeSupabase.tables["tally_ledgers"][("Co A", "Cash")]["opening"], -1500.0)
            self.assertEqual(FakeSupabase.tables["tally_groups"][("Co A", "Area All Expenses")]["parent"], "Indirect Expenses")
            self.assertEqual(FakeSupabase.tables["tally_stock"][("Co A", "2026-11-30")]["value"], 3500.5)
            with open(os.path.join(out, "st.json")) as f:
                self.assertIn("2026-11-30", json.load(f)["Co A"]["stock_done"])
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_old_state_reads_group_tree_once(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        extra = {"window_days": 1, "deep_days": 0}
        try:
            with open(os.path.join(out, "st.json"), "w") as f:      # state left by an older Bridge: ledgers fresh, no tree yet
                json.dump({"Co A": {"ledgers_at": "2026-12-01"}}, f)
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-12-02"]), 0)
            self.assertIn(("Co A", "Area All Expenses"), FakeSupabase.tables["tally_groups"])
            with open(os.path.join(out, "st.json")) as f:
                self.assertEqual(json.load(f)["Co A"]["tree_v"], bridge.TREE_VERSION)
            FakeSupabase.tables.pop("tally_groups")
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-12-02"]), 0)
            self.assertNotIn("tally_groups", FakeSupabase.tables)   # not re-read until the weekly refresh
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_new_ledger_in_vouchers_rereads_the_ledger_list(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        extra = {"window_days": 14, "deep_days": 0}
        try:
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-11-14"]), 0)       # first run reads the masters
            full = dict(FakeSupabase.tables["tally_ledgers"]); self.assertGreater(len(full), 1)
            # same day, ledgers fresh: nothing new in vouchers -> no master read
            FakeSupabase.tables.pop("tally_groups", None)
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-11-14"]), 0)
            self.assertNotIn("tally_groups", FakeSupabase.tables)
            # a ledger the database does not know yet appears in the vouchers -> masters read again in the same sync
            gone = next(k for k in full if k[0] == "Co A" and k[1] != "Cash")
            FakeSupabase.tables["tally_ledgers"].pop(gone)
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-11-14"]), 0)
            self.assertIn(gone, FakeSupabase.tables["tally_ledgers"])
            self.assertIn("tally_groups", FakeSupabase.tables)
            # every name was found in the re-read master, so nothing is remembered as unknown
            with open(os.path.join(out, "st.json")) as f:
                self.assertEqual(json.load(f)["Co A"].get("ledgers_unknown", []), [])
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_new_ledger_names(self):
        rows = [{"entries": [{"ledger": "Cash", "amount": -1}, {"ledger": "New Party", "amount": 1}]}, {"entries": None}]
        self.assertEqual(bridge.new_ledger_names(rows, {"Cash"}), ["New Party"])

    def _upload(self, srv_url, tally, out, extra, args):
        cpath = write_cfg(out, tally, {"supabase_url": srv_url, "supabase_anon_key": "k", **extra})
        os.environ["TALLY_BRIDGE_EMAIL"] = "b@x"; os.environ["TALLY_BRIDGE_PASSWORD"] = "p"
        return bridge.main(["--config", cpath, "--out", out, "--upload", "--state", os.path.join(out, "st.json"), "--company", "Co A", *args])

    def test_upload_marks_deleted_and_undeletes(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        try:
            rng = ["--from", "2026-11-01", "--to", "2026-11-14"]
            self.assertEqual(self._upload(url, tally, out, {}, rng), 0)
            vs = FakeSupabase.tables["tally_vouchers"]
            self.assertEqual(sorted(k[1] for k in vs), ["g-1", "g-2", "g-3"])
            self.assertFalse(any(r["deleted"] for r in vs.values()))
            self.assertEqual(len(FakeSupabase.tables["tally_ledgers"]), 3)
            h.drop = {"g-2"}                                   # voucher deleted in Tally
            self.assertEqual(self._upload(url, tally, out, {}, rng + ["--skip-ledgers"]), 0)
            self.assertTrue(vs[("Co A", "g-2")]["deleted"])
            self.assertFalse(vs[("Co A", "g-1")]["deleted"])
            h.drop = set()                                     # it comes back (or was restored)
            self.assertEqual(self._upload(url, tally, out, {}, rng + ["--skip-ledgers"]), 0)
            self.assertFalse(vs[("Co A", "g-2")]["deleted"])
            self.assertTrue(all(r["ok"] for r in FakeSupabase.runs))
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_mass_missing_is_not_marked_deleted(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        try:
            rng = ["--from", "2026-11-01", "--to", "2026-11-14", "--skip-ledgers"]
            self._upload(url, tally, out, {}, rng)
            h.drop = {"g-1", "g-2", "g-3"}                     # company not loaded: Tally returns nothing
            self.assertEqual(self._upload(url, tally, out, {}, rng), 0)
            self.assertFalse(any(r["deleted"] for r in FakeSupabase.tables["tally_vouchers"].values()))
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()

    def test_nightly_mode_walks_history_and_saves_progress(self):
        sb = HTTPServer(("127.0.0.1", 0), FakeSupabase); FakeSupabase.tables = {}; FakeSupabase.runs = []
        threading.Thread(target=sb.serve_forever, daemon=True).start()
        tally, h = mock_tally.start(); out = tempfile.mkdtemp(); url = f"http://127.0.0.1:{sb.server_address[1]}"
        extra = {"window_days": 3, "deep_days": 4, "batch_days": 2}
        try:
            self.assertEqual(self._upload(url, tally, out, extra, ["--today", "2026-11-14", "--skip-ledgers"]), 0)
            self.assertEqual(sorted(k[1] for k in FakeSupabase.tables["tally_vouchers"]), ["g-1", "g-2"])   # days 1-4 found
            with open(os.path.join(out, "st.json")) as f:
                self.assertEqual(json.load(f)["Co A"]["deep_cursor"], "2026-11-05")
            self._upload(url, tally, out, extra, ["--today", "2026-11-14", "--skip-ledgers"])    # days 5-8
            self._upload(url, tally, out, extra, ["--today", "2026-11-14", "--skip-ledgers"])    # days 9-11
            self.assertEqual(sorted(k[1] for k in FakeSupabase.tables["tally_vouchers"]), ["g-1", "g-2", "g-3"])
            with open(os.path.join(out, "st.json")) as f:
                self.assertEqual(json.load(f)["Co A"]["deep_cursor"], "2026-11-01")                 # wrapped
        finally:
            sb.shutdown(); sb.server_close(); tally.shutdown(); tally.server_close()


if __name__ == "__main__":
    unittest.main()
