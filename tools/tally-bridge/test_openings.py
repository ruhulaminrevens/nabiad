"""Openings on the start date for companies with older years in Tally (bridge.live_openings), against the fake Tally."""
import datetime as dt, json, os, tempfile, unittest
from unittest import mock

import bridge, mock_tally
from mock_tally import voucher

LEDGERS = """<ENVELOPE><BODY>""" + "".join(f'<LEDGER NAME="{n}"><PARENT>{p}</PARENT><OPENINGBALANCE>{o}</OPENINGBALANCE></LEDGER>' for n, p, o in (
    ("Cash", "Cash-in-Hand", "-1500.00"), ("Party  &amp; Co", "Sundry Debtors", "0"), ("Rent", "Indirect Expenses", "0"), ("Capital", "Capital Account", "1500.00"),
    ("Profit &amp; Loss A/c", "", "0"))) + "</BODY></ENVELOPE>"


class Openings(unittest.TestCase):
    def setUp(self):
        self.srv, self.h = mock_tally.start(); self.addCleanup(self.srv.server_close); self.addCleanup(self.srv.shutdown)
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.path, self.said = os.path.join(self.tmp.name, "openings.json"), []
        self.h.books = {"Co A": ("20160701", "20260101")}; self.h.ledgers = LEDGERS
        self.addCleanup(lambda: (setattr(self.h, "books", None), setattr(self.h, "trial", None)))
        # 31-12-2022: Cash 700 debit, Party 900 debit, Capital 1500 credit, profit 100 credit. 1-1-2023: Party pays 50, rent 20, and three vouchers that do not count.
        self.h.trial = lambda c, day: {"Cash": -730.0, "Party & Co": -850.0, "Rent": -20.0, "Capital": 1500.0, "Profit & Loss A/c": 100.0, "Opening Stock": -3.0, "Sales Bills to Make": 3.0} if day == dt.date(2023, 1, 1) else {}
        self.h.vouchers = [voucher("a", "20230101", "Receipt", 1, "", [("Cash", "-50.00"), ("Party  &amp; Co", "50.00")]),
                           voucher("b", "20230101", "Payment", 2, "", [("Rent", "-20.00"), ("Cash", "20.00")]),
                           voucher("c", "20230101", "Sales Order", 3, "", [("Party  &amp; Co", "-999.00"), ("Rent", "999.00")]),
                           voucher("d", "20230101", "Payment", 4, "", [("Rent", "-5.00"), ("Cash", "5.00")], "Yes"),
                           voucher("e", "20230102", "Payment", 5, "", [("Rent", "-7.00"), ("Cash", "7.00")])]
        self.cfg = {"tally_url": f"http://127.0.0.1:{self.srv.server_port}", "companies": ["Co A"], "start_date": "2023-01-01", "pause_seconds": 0}

    def run_it(self):
        rows = bridge.fetch_ledgers(self.cfg, "Co A", lambda m: None)
        rows, ok = bridge.live_openings(self.cfg, "Co A", rows, self.path, self.said.append)
        return {r["name"]: r.get("opening", "left out") for r in rows}, ok

    def asked(self):
        return sum("Trial Balance" in x for x in self.h.log)

    def test_balance_on_the_start_date(self):
        got, ok = self.run_it()
        self.assertTrue(ok)
        self.assertEqual(got, {"Cash": -700.0, "Party  & Co": -900.0, "Rent": 0.0, "Capital": 1500.0, "Profit & Loss A/c": 100.0})
        self.assertEqual(sum(got.values()), 0)
        self.assertTrue(all("<TALLYREQUEST>Export</TALLYREQUEST>" in x for x in self.h.log))

    def test_a_company_without_older_years_keeps_the_master(self):
        self.h.books = {"Co A": ("20230101", "20260101")}
        got, ok = self.run_it()
        self.assertEqual((got["Cash"], ok, self.asked()), (-1500.0, True, 0))

    def test_read_once_a_day_and_again_when_the_ledger_list_changes(self):
        first = self.run_it(); self.assertEqual(self.run_it(), first); self.assertEqual(self.asked(), 1)
        self.h.ledgers = LEDGERS.replace("</BODY>", '<LEDGER NAME="New"><PARENT>Sundry Debtors</PARENT><OPENINGBALANCE>0</OPENINGBALANCE></LEDGER></BODY>')
        self.assertEqual(self.run_it()[0]["New"], 0.0); self.assertEqual(self.asked(), 2)
        with mock.patch.object(bridge.time, "time", return_value=bridge.time.time() + 90000):
            self.run_it()
        self.assertEqual(self.asked(), 3)

    def test_when_it_cannot_be_read_the_app_keeps_its_openings(self):
        full = self.h.trial
        for trial, why in ((lambda c, d: {}, "is empty"), (lambda c, d: {**full(c, d), "Somebody else": 5.0}, "not in the ledger list")):
            self.h.trial = trial
            got, ok = self.run_it()
            self.assertFalse(ok); self.assertEqual(set(got.values()), {"left out"}); self.assertIn(why, self.said[-1])
        self.assertFalse(os.path.exists(self.path))
        self.h.trial = full; self.assertTrue(self.run_it()[1])


if __name__ == "__main__":
    unittest.main()
