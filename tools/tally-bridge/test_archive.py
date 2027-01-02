"""archive.py against the fake Tally and a fake archive that keeps days like tally_arc_put()."""
import datetime as dt, io, json, os, tempfile, unittest, urllib.error
from unittest.mock import patch

import archive, bridge, mock_tally, nightly_sync as ns
from mock_tally import voucher

D = dt.date
PRE = "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9-"


class FakeDb:
    def __init__(self):
        self.v, self.months, self.begun, self.puts, self.lie, self.fail_after, self.retype, self.refuse = {}, {}, [], [], 0, None, False, False

    def __call__(self, method, url, headers, payload=None, _retry=True):
        name = url.rsplit("/", 1)[1]
        if name == "tally_arc_check":
            return []
        p = payload["p"]
        if name == "tally_arc_begin":
            self.begun.append(p); return {"src": 1, "months": dict(self.months)}
        assert name == "tally_arc_put", name
        if self.fail_after is not None and len(self.puts) >= self.fail_after:
            raise urllib.error.HTTPError(url, 400, "bad", {}, io.BytesIO(b'{"message":"archive stopped: the database is full"}'))
        if self.refuse:   # the database compares before it saves
            raise urllib.error.HTTPError(url, 400, "bad", {}, io.BytesIO(b'{"message":"count or debit differs from Tally; nothing saved"}'))
        self.puts.append(p)
        f, t = D.fromisoformat(p["from"]), D.fromisoformat(p["to"])
        self.v = {g: x for g, x in self.v.items() if not p["from"] <= x["vdate"] <= p["to"]}
        self.v.update({x["guid"]: x for x in p["rows"]})
        for d in bridge.daterange(f, t):
            k = f"{d:%Y-%m}-01"; self.months[k] = self.months.get(k, 0) | 1 << (d.day - 1)
        here = [x for x in self.v.values() if p["from"] <= x["vdate"] <= p["to"]]
        types = {}
        for x in here:
            n, d = types.get(x["vtype"], (0, 0)); types[x["vtype"]] = [n + 1, d + x["amount"]]
        if self.retype:
            types["Other"] = types.pop("Receipt")
        return {"stored": len(here) + self.lie, "debit": sum(x["amount"] for x in here), "db_mb": 300, "types": types}


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.srv, self.h = mock_tally.start()
        self.addCleanup(self.srv.server_close); self.addCleanup(self.srv.shutdown)
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.db, self.said = FakeDb(), []
        self.h.loaded = {"Co A", "Co A 2016-22"}
        self.h.vouchers = [voucher(PRE + "00000001", "20221231", "Receipt", 1, "last day", [("Cash", "-10.50"), ("Test Party &amp; Co", "10.50")]),
                           voucher(PRE + "00000002", "20221130", "Journal", 2, "own", [("Me", "-5.00"), ("Cash", "5.00")]),
                           voucher(PRE + "00000003", "20221101", "Journal", 3, "first day", [("Factory", "-7.00"), ("Cash", "7.00")]),
                           voucher(PRE + "00000009", "20230101", "Receipt", 9, "live", [("Cash", "-1.00"), ("Factory", "1.00")])]
        self.h.trial = lambda company, day: {"Cash": -1500.0} if day < D(2022, 11, 1) else {"Cash": -1498.5, "Test Party & Co": 10.5, "Opening Stock": -3.0}
        self.addCleanup(lambda: setattr(self.h, "trial", None))
        self.cfg = {"tally_url": f"http://127.0.0.1:{self.srv.server_port}", "supabase_url": "https://example.invalid", "supabase_anon_key": "k",
                    "companies": ["Co A"], "start_date": "2023-01-01", "intercompany_ledgers": {"Me": "Co A", "Factory": "Co F"},
                    "archive": [{"company": "Co A", "tally_company": "Co A 2016-22", "from": "2022-11-01"}]}
        books = lambda url, name: {"name": name, "guid": "g", "books_from": "2022-10-15", "fy_from": ""} if name in self.h.loaded else None
        path = lambda n: os.path.join(self.tmp.name, n)
        for p in (patch.multiple(ns, CONFIG=path("config.json"), LOCK=path("l"), LOG=path("log"), STOP_FLAG=path("stop"), ARCHIVE_FLAG=path("arc"), SECRET=path("none")),
                  patch.object(ns, "log", self.said.append), patch.object(archive, "BREAK", 0), patch.object(ns, "company_books", books), patch.object(bridge, "http_json", self.db),
                  patch.object(bridge, "sb_login", lambda *a, **k: {"Authorization": "x"})):
            p.start(); self.addCleanup(p.stop)
        self.addCleanup(bridge._RELOGIN.update, {"cfg": None})

    def run_it(self, *args):
        with open(ns.CONFIG, "w", encoding="utf-8") as f:
            json.dump(self.cfg, f)
        return archive.main(["--pause", "0", *args])

    def test_chunks_skip_read_days_and_never_cross_a_month(self):
        got = list(archive.chunks(D(2022, 11, 27), D(2022, 12, 7), {"2022-12-01": 0b0000100}))   # 3 December is read
        self.assertEqual(got, [(D(2022, 12, 4), D(2022, 12, 7)), (D(2022, 12, 1), D(2022, 12, 2)), (D(2022, 11, 27), D(2022, 11, 30))])
        days = [d for a, b in archive.chunks(D(2020, 1, 1), D(2022, 12, 31), {}) for d in bridge.daterange(a, b)]
        self.assertEqual(len(days), len(set(days))); self.assertEqual(len(days), 1096)

    def test_loads_old_years_under_the_app_name_and_leaves_live_days_alone(self):
        self.assertEqual(self.run_it("--upload"), 0)
        self.assertEqual(sorted(self.db.v), [PRE + "00000001", PRE + "00000002", PRE + "00000003"])
        self.assertEqual({v["company"] for v in self.db.v.values()}, {"Co A"})
        self.assertIsNone(self.db.v[PRE + "00000002"]["counter_company"]); self.assertEqual(self.db.v[PRE + "00000003"]["counter_company"], "Co F")
        b = self.db.begun[0]
        self.assertEqual((b["source"], b["from"], b["to"]), ("Co A 2016-22", "2022-11-01", "2022-12-31"))
        self.assertEqual(b["ledgers"][0], {"name": "Cash", "parent": "Cash-in-Hand", "opening": -1500.0, "closing": -1498.5})
        self.assertEqual(self.db.puts[0]["want"], {"Receipt": (1, 10.5)}); self.assertFalse(os.path.exists(ns.ARCHIVE_FLAG))
        tb = [x for x in self.h.log if "Trial Balance" in x]
        self.assertIn("<SVFROMDATE>01-Jan-2022</SVFROMDATE><SVTODATE>31-Dec-2022</SVTODATE><EXPLODEFLAG>Yes</EXPLODEFLAG><ISLEDGERWISE>Yes</ISLEDGERWISE>", tb[-1])
        self.assertTrue(all("<TALLYREQUEST>Export</TALLYREQUEST>" in x for x in self.h.log))
        asked = len([x for x in self.h.log if "Voucher Register" in x])
        self.assertEqual(asked, 7)   # 31 + 30 days, ten at a time
        self.assertFalse(any("Day Book" in x for x in self.h.log))
        self.assertEqual(self.run_it("--upload"), 0)
        self.assertEqual(len([x for x in self.h.log if "Voucher Register" in x]), asked, "a second run reads no day again")

    def test_stops_and_goes_on(self):
        self.db.fail_after = 3
        self.assertEqual(self.run_it("--upload"), 3)
        self.assertIn("the database is full", self.said[-1])
        self.assertTrue(ns.lock_is_free())
        self.db.fail_after = None
        self.assertEqual(self.run_it("--upload"), 0); self.assertEqual(len(self.db.v), 3)

    def test_stop_flag(self):
        open(ns.STOP_FLAG, "w").close()   # left over from an earlier run: ignored
        with patch.object(archive, "send", side_effect=lambda *a: open(ns.STOP_FLAG, "w").close() or {"db_mb": 1}) as sent:
            self.assertEqual(self.run_it("--upload"), 1)
        self.assertEqual(sent.call_count, 1); self.assertIn("run it again", self.said[-1])

    def test_a_count_that_does_not_match_stops(self):
        self.db.lie = 1
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("the archive holds", self.said[-1])

    def test_days_the_database_refuses_are_read_again(self):
        self.db.refuse = True
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("nothing saved", self.said[-1]); self.assertEqual(self.db.months, {})
        self.db.refuse = False
        self.assertEqual(self.run_it("--upload"), 0); self.assertEqual(len(self.db.v), 3)

    def test_a_database_that_does_not_answer(self):
        with patch.object(archive, "send", side_effect=TimeoutError("read timed out")):
            self.assertEqual(self.run_it("--upload"), 2)
        self.assertIn("did not answer", self.said[-1]); self.assertFalse(os.path.exists(ns.ARCHIVE_FLAG))

    def test_an_old_file_whose_name_is_mapped_to_another_company_stops(self):
        with patch.dict(bridge.TALLY_NAMES, {"Co A 2016-22": "Co A 2026"}), patch.object(ns, "load_cfg", lambda: self.cfg):
            self.assertEqual(archive.main(["--pause", "0", "--upload"]), 3)
        self.assertIn("tally_names", self.said[-1]); self.assertEqual(self.db.begun, [])

    def test_an_empty_first_trial_balance_stops_unless_the_books_begin_there(self):
        full = self.h.trial; self.h.trial = lambda company, day: {} if day.year < 2023 and day < D(2022, 11, 1) else full(company, day)
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("cannot be ruled out", self.said[-1]); self.assertEqual(self.db.begun, [])

    def test_the_nightly_sync_waits_for_a_gap(self):
        open(ns.ARCHIVE_FLAG, "w").close(); free = iter([False] * 8 + [True])
        with patch.object(ns, "acquire_lock", lambda: next(free)), patch.object(ns.time, "sleep", lambda s: None), \
             patch.object(ns, "load_cfg", side_effect=KeyboardInterrupt), patch.object(ns, "release_lock", lambda: None):
            with self.assertRaises(KeyboardInterrupt):
                ns.main([])
        self.assertFalse(any("does nothing" in x for x in self.said))

    def test_own_ledger_name_does_not_hide_another_company(self):
        self.h.vouchers = [voucher(PRE + "00000004", "20221231", "Journal", 4, "", [("Me", "-5.00"), ("Factory", "5.00")])]
        self.assertEqual(self.run_it("--upload"), 0); self.assertEqual(self.db.v[PRE + "00000004"]["counter_company"], "Co F")

    def test_a_voucher_type_that_does_not_match_stops(self):
        self.db.retype = True
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("voucher type 'Other'", self.said[-1])

    def test_older_vouchers_before_the_period_stop_the_load(self):
        self.h.trial = lambda company, day: {"Cash": -999.0}
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("older vouchers exist", self.said[-1]); self.assertEqual(self.db.begun, [])

    def test_no_trial_balance_stops_the_load(self):
        self.h.trial = None
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("no Trial Balance", self.said[-1]); self.assertEqual(self.db.puts, [])

    def test_vouchers_outside_the_asked_days_stop(self):
        self.h.ignore_dates = True
        self.assertEqual(self.run_it("--upload"), 3); self.assertIn("asked for 2022-12-22..2022-12-31", self.said[-1]); self.assertEqual(self.db.puts, [])

    def test_the_range_reads_the_same_as_day_by_day(self):
        days = [v for d in bridge.daterange(D(2022, 11, 1), D(2022, 12, 31)) for v in bridge.fetch_day({**self.cfg, "pause_seconds": 0}, "Co A", d, lambda m: None)]
        key = lambda v: v["guid"]
        self.assertEqual(sorted(bridge.fetch_range({**self.cfg, "pause_seconds": 0}, "Co A", D(2022, 11, 1), D(2022, 12, 31)), key=key), sorted(days, key=key))

    def test_one_refused_file_does_not_hold_up_the_next(self):
        self.cfg["companies"].append("Co B"); self.h.loaded.add("Co B")
        self.cfg["archive"].insert(0, {"company": "Co B", "from": "2022-12-01"})
        full = self.h.trial; self.h.trial = lambda company, day: {"Cash": -999.0} if company == "Co B" else full(company, day)
        self.assertEqual(self.run_it("--upload"), 3)
        self.assertEqual([b["company"] for b in self.db.begun], ["Co A"]); self.assertEqual(len(self.db.v), 3)
        self.assertTrue(any("older vouchers exist" in x for x in self.said))

    def test_a_tally_that_goes_away_ends_the_run(self):
        self.h.crash_after = 6
        self.assertEqual(self.run_it("--upload"), 2); self.assertIn("Not contacting Tally again", self.said[-1])

    def test_dry_run_uploads_nothing(self):
        self.assertEqual(self.run_it(), 0)
        self.assertEqual((self.db.begun, self.db.puts), ([], [])); self.assertIn("1 vouchers on 2022-12-31", self.said[-1])

    def test_file_not_open_or_reaching_into_live_data(self):
        self.h.loaded = {"Co A"}
        self.assertEqual(self.run_it("--upload"), 0); self.assertIn("not open in Tally", self.said[0]); self.assertEqual(self.db.begun, [])
        self.h.loaded = {"Co A", "Co A 2016-22"}; self.cfg["archive"][0]["to"] = "2023-01-01"
        self.assertEqual(self.run_it("--upload"), 3); self.assertEqual(self.db.begun, [])

    def test_books_beginning_is_the_default_start(self):
        del self.cfg["archive"][0]["from"]
        self.assertEqual(self.run_it("--upload"), 0); self.assertEqual(self.db.begun[0]["from"], "2022-10-15")

    def test_real_tally_needs_confirm_live(self):
        self.cfg["tally_url"] = "http://localhost:9000"
        with self.assertRaises(SystemExit):
            self.run_it()


if __name__ == "__main__":
    unittest.main()
