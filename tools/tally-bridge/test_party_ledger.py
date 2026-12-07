"""New Party ledgers (Bridge 1.8.0): build, send, verify and map approved party requests (no network)."""
import json
import os
import tempfile
import unittest
from unittest.mock import patch
from uuid import UUID
from xml.etree.ElementTree import fromstring

from collection_journal import DISTRIBUTION_COMPANY, run_distribution_worker
from party_ledger import add_party_mapping, build_ledger_import, run_party_ledger_worker, validate_ledger_import

RID = "2a2b3c4d-0000-4000-8000-000000000001"
PID = "3a2b3c4d-0000-4000-8000-000000000002"
CFG = {"supabase_url": "https://example.invalid", "tally_url": "http://localhost:9000", "party_ledger_create_enabled": True}
ROW = {"id": RID, "company": DISTRIBUTION_COMPANY, "name": "New Store-Bogra", "grp": "Bogra ASM",
       "address": "Main Road, Bogra", "contact_person": "Owner", "phone": "01700000000", "party_id": PID}
OK = ("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT><CREATED>1</CREATED><ALTERED>0</ALTERED>"
      "<DELETED>0</DELETED><CANCELLED>0</CANCELLED><COMBINED>0</COMBINED><IGNORED>0</IGNORED><ERRORS>0</ERRORS>"
      "</IMPORTRESULT></DATA></BODY></ENVELOPE>")


class FakeTally:
    """Distribution ledgers and groups export, plus ledger master Create imports."""

    def __init__(self, applies=True, answer=OK, under=None):
        self.ledgers = {"Old Store-Bogra": "Bogra ASM"}
        self.groups = {"Sundry Debtors", "Bogra ASM", "North SM"}
        self.imports, self.applies, self.answer, self.under = [], applies, answer, under

    def __call__(self, _url, body):
        assert f"<SVCURRENTCOMPANY>{DISTRIBUTION_COMPANY}</SVCURRENTCOMPANY>" in body, "wrong company"
        if "<TALLYREQUEST>Import</TALLYREQUEST>" in body:
            self.imports.append(body)
            led = fromstring(body).find(".//LEDGER")
            if self.applies:
                self.ledgers[led.get("NAME")] = self.under or led.findtext("PARENT")
            return self.answer
        if "Groups" in body:
            items = "".join(f'<GROUP NAME="{g}"><PARENT>Primary</PARENT></GROUP>' for g in self.groups)
        else:
            items = "".join(f'<LEDGER NAME="{n}"><PARENT>{p}</PARENT></LEDGER>' for n, p in self.ledgers.items())
        return f"<ENVELOPE><BODY><DATA><TALLYMESSAGE>{items}</TALLYMESSAGE></DATA></BODY></ENVELOPE>"


class FakeApp:
    def __init__(self, rows):
        self.rows, self.calls, self.upserts, self.reserved = rows, [], [], set()

    def http_json(self, _method, url, _headers, payload=None, _retry=True):
        fn = url.rsplit("/", 1)[-1]
        self.calls.append((fn, payload))
        if fn == "list_party_ledger_work":
            return self.rows
        if fn == "reserve_party_ledger":
            if payload["p_id"] in self.reserved:
                return False
            self.reserved.add(payload["p_id"])
            return True
        return [] if fn.startswith("list_") else True

    def sb_upsert(self, _cfg, _hdr, table, rows, conflict, batch=200):
        self.upserts.append((table, rows, conflict))

    def reports(self):
        return [p for fn, p in self.calls if fn == "report_party_ledger_result"]


class Harness(unittest.TestCase):
    def run_worker(self, tally, rows=None, cfg=CFG, config=None):
        app = FakeApp([dict(ROW)] if rows is None else rows)
        mapping, reviews, verified = {}, [], []
        with patch("bridge.tally_post", tally), patch("bridge.http_json", app.http_json), patch("bridge.sb_upsert", app.sb_upsert):
            failures = run_party_ledger_worker(cfg, {}, mapping, config_path=config, on_verified=verified.append,
                                               on_review=lambda _id, m: reviews.append(m))
        return app, mapping, reviews, verified, failures


class BuildTests(unittest.TestCase):
    def test_master_shape(self):
        root = fromstring(build_ledger_import(DISTRIBUTION_COMPANY, "New Store-Bogra", "Bogra ASM",
                                              address="Main Road, Bogra", contact="Owner", phone="01700000000"))
        self.assertEqual(root.findtext("HEADER/ID"), "All Masters")
        self.assertEqual(root.findtext("BODY/DESC/STATICVARIABLES/SVCURRENTCOMPANY"), DISTRIBUTION_COMPANY)
        led = root.find(".//LEDGER")
        self.assertEqual((led.get("NAME"), led.get("ACTION")), ("New Store-Bogra", "Create"))
        self.assertEqual(led.findtext("NAME.LIST/NAME"), "New Store-Bogra")
        self.assertEqual(led.findtext("PARENT"), "Bogra ASM")
        self.assertEqual(led.findtext("ISBILLWISEON"), "Yes")
        self.assertEqual(led.findtext("OPENINGBALANCE"), "0")
        self.assertEqual([a.text for a in led.findall("ADDRESS.LIST/ADDRESS")], ["Main Road", "Bogra"])
        self.assertEqual(led.findtext("LEDGERMOBILE"), "01700000000")
        self.assertEqual(len(root.findall(".//LEDGER")), 1)

    def test_scope_and_names(self):
        with self.assertRaises(ValueError):
            build_ledger_import("Nabiad-Cash & Bank", "New Store", "Bogra ASM")
        for bad in ("ab", "Bad <Store>", 'Store "x"'):
            with self.assertRaises(ValueError):
                build_ledger_import(DISTRIBUTION_COMPANY, bad, "Bogra ASM")
        with self.assertRaises(ValueError):
            build_ledger_import(DISTRIBUTION_COMPANY, "Good Store", "")

    def test_validate(self):
        validate_ledger_import(OK)
        for bad in (OK.replace("<CREATED>1", "<CREATED>0"), OK.replace("<ERRORS>0", "<ERRORS>1"),
                    OK.replace("<ALTERED>0", "<ALTERED>1"), "<oops", "<RESPONSE>Unknown request</RESPONSE>"):
            with self.assertRaises(RuntimeError):
                validate_ledger_import(bad)


class WorkerTests(Harness):
    def test_off_by_default(self):
        tally = FakeTally()
        app, *_rest, failures = self.run_worker(tally, cfg={k: v for k, v in CFG.items() if k != "party_ledger_create_enabled"})
        self.assertEqual((app.calls, tally.imports, failures), ([], [], 0))

    def test_creates_verifies_and_maps(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "config.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"tally_url": "x", "distribution_party_ledgers": {"keep": "Old Store-Bogra"}}, f)
            tally = FakeTally()
            app, mapping, reviews, verified, failures = self.run_worker(tally, config=path)
            with open(path, encoding="utf-8") as f:
                saved = json.load(f)
        self.assertEqual((failures, reviews, len(tally.imports)), (0, [], 1))
        self.assertEqual(app.reports(), [{"p_id": RID, "p_status": "created"}])
        self.assertEqual(mapping, {UUID(PID): "New Store-Bogra"})
        self.assertEqual(saved["distribution_party_ledgers"], {"keep": "Old Store-Bogra", PID: "New Store-Bogra"})
        self.assertEqual(saved["tally_url"], "x")
        self.assertEqual(app.upserts[0][0], "tally_ledgers")
        self.assertEqual(app.upserts[0][1], [{"company": DISTRIBUTION_COMPANY, "name": "New Store-Bogra", "parent": "Bogra ASM"}])
        self.assertIn("created", verified[0])

    def test_existing_ledger_only_maps(self):
        tally = FakeTally()
        app, mapping, reviews, _v, failures = self.run_worker(tally, rows=[{**ROW, "name": "old store-bogra"}])
        self.assertEqual((tally.imports, failures), ([], 0))
        self.assertEqual(app.reports(), [{"p_id": RID, "p_status": "exists"}])
        self.assertEqual(mapping, {UUID(PID): "Old Store-Bogra"})

    def test_missing_group_fails_without_sending(self):
        tally = FakeTally()
        app, mapping, reviews, _v, failures = self.run_worker(tally, rows=[{**ROW, "grp": "Gone ASM"}])
        self.assertEqual((tally.imports, mapping, failures), ([], {}, 1))
        self.assertEqual(app.reports()[0]["p_status"], "failed")
        self.assertIn("Gone ASM", app.reports()[0]["p_error"])

    def test_unreadable_answer_but_made_counts_as_created(self):
        tally = FakeTally(answer="<garbled")
        app, mapping, reviews, _v, failures = self.run_worker(tally)
        self.assertEqual((failures, app.reports()[0]["p_status"]), (0, "created"))

    def test_not_made_fails(self):
        tally = FakeTally(applies=False, answer=OK.replace("<CREATED>1", "<CREATED>0").replace("<ERRORS>0", "<ERRORS>1"))
        app, mapping, reviews, _v, failures = self.run_worker(tally)
        self.assertEqual((failures, mapping), (1, {}))
        self.assertEqual(app.reports()[0]["p_status"], "failed")
        self.assertEqual(app.upserts, [])

    def test_wrong_group_after_import_fails(self):
        tally = FakeTally(under="North SM")
        app, mapping, *_r, failures = self.run_worker(tally)
        self.assertEqual((failures, mapping, app.reports()[0]["p_status"]), (1, {}, "failed"))

    def test_reserved_elsewhere_is_skipped(self):
        tally = FakeTally()
        app = FakeApp([dict(ROW)])
        app.reserved.add(RID)
        with patch("bridge.tally_post", tally), patch("bridge.http_json", app.http_json), patch("bridge.sb_upsert", app.sb_upsert):
            self.assertEqual(run_party_ledger_worker(CFG, {}, {}), 0)
        self.assertEqual((tally.imports, app.reports()), ([], []))

    def test_other_company_row_ignored(self):
        tally = FakeTally()
        app, *_r, failures = self.run_worker(tally, rows=[{**ROW, "company": "Nabiad-Cash & Bank"}])
        self.assertEqual([fn for fn, _ in app.calls], ["list_party_ledger_work"])

    def test_mapping_file_is_idempotent(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "config.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({}, f)
            self.assertTrue(add_party_mapping(path, PID, "New Store-Bogra"))
            self.assertFalse(add_party_mapping(path, PID, "New Store-Bogra"))

    def test_hooked_into_distribution_worker(self):
        tally = FakeTally()
        app = FakeApp([dict(ROW)])
        with patch("bridge.tally_post", tally), patch("bridge.http_json", app.http_json), patch("bridge.sb_upsert", app.sb_upsert), \
                patch("party_ledger.add_party_mapping") as add:
            run_distribution_worker({**CFG, "_config_path": "cfg.json"}, {}, {})
        self.assertIn("reserve_party_ledger", [fn for fn, _ in app.calls])
        add.assert_called_once_with("cfg.json", PID, "New Store-Bogra")


if __name__ == "__main__":
    unittest.main()
