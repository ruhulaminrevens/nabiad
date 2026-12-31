"""Tests for the read-only Tally history discovery (nightly_sync.discover): mock Tally on 127.0.0.1 only."""
import csv, json, os, unittest

from test_desktop import Env
import nightly_sync as ns


class Discover(unittest.TestCase):
    def setUp(self):
        self.e = Env(("Co A", "Shop-2026"), loaded=("Co A", "Shop-2026", "Shop 2025", "Old Copy"), start="2023-01-01")
        self.addCleanup(self.e.close)
        h = self.e.h
        h.books = {"Co A": ("20160401", "20250401"), "Shop-2026": ("20260101", "20260101"), "Shop 2025": ("1-Jan-2025", "1-Jan-2025"), "Old Copy": ("", "")}
        h.guids = {"Co A": "g-a", "Old Copy": "g-a", "Shop-2026": "g-s26", "Shop 2025": "g-s25"}
        self.addCleanup(lambda: setattr(h, "books", None)); self.addCleanup(lambda: setattr(h, "guids", None))
        cfg = ns.load_cfg(); cfg["company_start_dates"] = {"Shop-2026": "2026-01-01"}; self.cfg = cfg

    def test_rows(self):
        h = self.e.h; h.log.clear()
        rows = {r["company"]: r for r in ns.discover(self.cfg, log=lambda *_: None, pause=0)}
        self.assertEqual(sorted(rows), ["Co A", "Old Copy", "Shop 2025", "Shop-2026"])
        a = rows["Co A"]
        self.assertEqual((a["books_from"], a["fy_from"], a["bridge_start"], a["in_bridge"]), ("2016-04-01", "2025-04-01", "2023-01-01", "yes"))
        self.assertEqual(a["not_in_app"], "2016-04-01 .. 2022-12-31")
        self.assertEqual(a["same_book_as"], "Old Copy")                        # same Tally GUID
        s = rows["Shop-2026"]
        self.assertEqual((s["bridge_start"], s["not_in_app"]), ("2026-01-01", ""))   # its own later start date is kept
        self.assertEqual(s["maybe_same_business_as"], "Shop 2025")             # same name without the year
        self.assertEqual(rows["Shop 2025"]["books_from"], "2025-01-01")        # Tally's other date spelling
        self.assertEqual((rows["Shop 2025"]["in_bridge"], rows["Shop 2025"]["note"]), ("no", "not in the Bridge yet"))
        self.assertEqual(rows["Old Copy"]["note"], "Tally did not send the Books beginning date")
        # read-only: only the company list and the documented Company object export, never a Day Book or an import
        self.assertTrue(all("<TALLYREQUEST>Export</TALLYREQUEST>" in b for b in h.log))
        self.assertFalse(any("Day Book" in b or "<TDL>" in b or "Import" in b for b in h.log))

    def test_report_files(self):
        rows = ns.discover(self.cfg, log=lambda *_: None, pause=0)
        path = ns.write_discovery(rows, self.e.dir)
        with open(path, encoding="utf-8-sig") as f:
            got = list(csv.DictReader(f))
        self.assertEqual([r["company"] for r in got], [r["company"] for r in rows])
        self.assertEqual(list(got[0]), ns.DISCOVERY_COLS)
        with open(path[:-4] + ".json", encoding="utf-8") as f:
            self.assertEqual(len(json.load(f)["companies"]), 4)

    def test_cli_uploads_nothing(self):
        self.assertEqual(ns.main(["--discover"]), 0)
        self.assertTrue(any(n.startswith("tally_history_discovery_") and n.endswith(".csv") for n in os.listdir(os.path.dirname(ns.CONFIG))))
        from test_bridge import FakeSupabase
        self.assertEqual(FakeSupabase.runs, [])


if __name__ == "__main__":
    unittest.main()
