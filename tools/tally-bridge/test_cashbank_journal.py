"""Cash & Bank mirror posting: post, correct and cancel in "Nabiad-Cash & Bank" (no network)."""
import re
import unittest
from datetime import datetime
from unittest.mock import patch
from uuid import UUID
from xml.etree.ElementTree import fromstring

from cashbank_journal import (
    cashbank_account_ledgers, cashbank_journal, narration_text, resolve_cashbank_ledgers, run_cashbank_worker,
)
from collection_journal import CASHBANK_COMPANY, build_journal_import, run_distribution_worker

CID = UUID("1a2b3c4d-0000-4000-8000-000000000001")
CFG = {"supabase_url": "https://example.invalid", "tally_url": "http://localhost:9000"}
LEDGERS = {"Bank A-Distribution-001", "Bank B-Distribution-002",
           "Nabiad Distribution LTD.", "Cash", "Bank Charge-Distribution Payment"}
MAP = {"bbl-1001": "Bank A-Distribution-001", "ibbl-203": "Bank B-Distribution-002"}
SNAP = {"date": "2026-12-02", "party_id": "00000000-0000-0000-0000-000000000001", "amount": 250000, "account": "BBL-1001"}
SNAP2 = {**SNAP, "amount": 260000.5, "account": "IBBL-203", "date": "2026-12-03"}
RESULT = ("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT><CREATED>{c}</CREATED>"
          "<ALTERED>{a}</ALTERED><DELETED>0</DELETED><CANCELLED>{x}</CANCELLED><COMBINED>0</COMBINED>"
          "<IGNORED>0</IGNORED><ERRORS>0</ERRORS></IMPORTRESULT></DATA></BODY></ENVELOPE>")


def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class FakeTally:
    """A tiny Cash & Bank company: Day Book export plus Create, Alter and Cancel imports."""

    def __init__(self, applies=True):
        self.vouchers, self.imports, self.applies, self.next_id = {}, [], applies, 900

    def __call__(self, _url, body):
        if "<TALLYREQUEST>Import</TALLYREQUEST>" in body:
            return self.import_(body)
        assert f"<SVCURRENTCOMPANY>{esc(CASHBANK_COMPANY)}</SVCURRENTCOMPANY>" in body, "wrong company"
        day = datetime.strptime(re.search(r"<SVFROMDATE>(.*?)</SVFROMDATE>", body).group(1), "%d-%b-%Y").strftime("%Y%m%d")
        parts = []
        for v in self.vouchers.values():
            if v["date"] != day:
                continue
            lines = "".join(
                f"<ALLLEDGERENTRIES.LIST><LEDGERNAME>{esc(name)}</LEDGERNAME><AMOUNT>{amount}</AMOUNT></ALLLEDGERENTRIES.LIST>"
                for name, amount in v["entries"])
            parts.append(
                f"<TALLYMESSAGE><VOUCHER VCHTYPE=\"Journal\"><DATE>{v['date']}</DATE><GUID>{v['guid']}</GUID>"
                f"<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>{v['number']}</VOUCHERNUMBER>"
                f"<MASTERID>{v['master']}</MASTERID><ALTERID>{v['alter']}</ALTERID><NARRATION>{esc(v['narration'])}</NARRATION>"
                f"<ISCANCELLED>{'Yes' if v['cancelled'] else 'No'}</ISCANCELLED>{lines}</VOUCHER></TALLYMESSAGE>")
        return "<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>" + "".join(parts) + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"

    def import_(self, body):
        self.imports.append(body)
        root = fromstring(body)
        assert root.findtext("BODY/DESC/STATICVARIABLES/SVCURRENTCOMPANY") == CASHBANK_COMPANY
        voucher = root.find("BODY/DATA/TALLYMESSAGE/VOUCHER")
        action = voucher.get("ACTION")
        if not self.applies:
            return RESULT.format(c=0, a=0, x=0)
        if action == "Cancel":
            target = next(v for v in self.vouchers.values() if v["master"] == voucher.get("TAGVALUE"))
            target.update(cancelled=True, entries=[])
            return RESULT.format(c=0, a=0, x=1)
        entries = [(e.findtext("LEDGERNAME"), e.findtext("AMOUNT")) for e in voucher.findall("ALLLEDGERENTRIES.LIST")]
        fields = dict(date=voucher.findtext("DATE"), narration=voucher.findtext("NARRATION"), entries=entries, cancelled=False)
        if action == "Alter":
            target = next(v for v in self.vouchers.values() if v["master"] == voucher.get("TAGVALUE"))
            target.update(fields, alter=str(int(target["alter"]) + 1))
            return RESULT.format(c=0, a=1, x=0)
        self.next_id += 1
        self.vouchers[self.next_id] = dict(fields, guid=f"g-{self.next_id}", number=str(5000 + self.next_id),
                                           master=str(self.next_id), alter="1")
        return RESULT.format(c=1, a=0, x=0)


class FakeApp:
    def __init__(self, rows, **answers):
        self.rows, self.answers, self.calls = rows, answers, []

    def __call__(self, _method, url, _headers, payload=None):
        name = url.rsplit("/", 1)[-1]
        self.calls.append((name, payload))
        if name == "list_cashbank_posting_work":
            return self.rows
        if name.startswith("list_"):
            return []
        return self.answers.get(name, True)

    def names(self):
        return [name for name, _ in self.calls]


def work(tally, app, reviews=None):
    reviews = [] if reviews is None else reviews
    with patch("bridge.tally_post", side_effect=tally), patch("bridge.http_json", side_effect=app):
        return run_cashbank_worker(CFG, {}, MAP, get_ledgers=lambda: LEDGERS,
                                   on_verified=lambda _m: None, on_review=lambda _c, m: reviews.append(m))


def post_row(**extra):
    return {"collection_id": str(CID), "kind": "post", "snapshot": SNAP, "previous": None,
            "party": "Example Traders-Town", "reserved": False, **extra}


class MappingTests(unittest.TestCase):
    def test_config_mapping_is_case_insensitive_and_validated(self):
        self.assertEqual(cashbank_account_ledgers({"cashbank_account_ledgers": {" BBL-1001 ": "BRAC Bank "}}), {"bbl-1001": "BRAC Bank"})
        for bad in ({}, {"cashbank_account_ledgers": {}}, {"cashbank_account_ledgers": {"X": ""}},
                    {"cashbank_account_ledgers": {"X": "A", "x": "B"}},
                    {"cashbank_account_ledgers": {"X": "A"}, "use_selected_company": [CASHBANK_COMPANY]}):
            with self.assertRaises(ValueError):
                cashbank_account_ledgers(bad)

    def test_ledgers_resolve_to_tally_spelling_and_must_exist_once(self):
        self.assertEqual(resolve_cashbank_ledgers("bbl-1001", MAP, LEDGERS),
                         ("Bank A-Distribution-001", "Nabiad Distribution LTD."))
        with self.assertRaisesRegex(ValueError, "No Cash & Bank ledger is mapped for account Cash"):
            resolve_cashbank_ledgers("Cash", MAP, LEDGERS)
        with self.assertRaisesRegex(ValueError, "was not found once"):
            resolve_cashbank_ledgers("BBL-1001", MAP, LEDGERS - {"Bank A-Distribution-001"})
        with self.assertRaisesRegex(ValueError, "Nabiad Distribution Ltd. was not found once"):
            resolve_cashbank_ledgers("BBL-1001", MAP, {"Bank A-Distribution-001"})

    def test_journal_is_dr_bank_cr_distribution_with_owner_narration(self):
        journal = cashbank_journal(CID, SNAP, "Example Traders-Town", MAP, LEDGERS)
        self.assertEqual(journal.narration, "BBL-1001 (Bank A-Distribution-001).......Example Traders-Town #1a2b3c4d")
        self.assertEqual(narration_text("BBL-1001", "Bank A", None), "BBL-1001 (Bank A)")
        root = fromstring(build_journal_import(journal))
        self.assertEqual(root.findtext("BODY/DESC/STATICVARIABLES/SVCURRENTCOMPANY"), CASHBANK_COMPANY)
        lines = [(e.findtext("LEDGERNAME"), e.findtext("ISDEEMEDPOSITIVE"), e.findtext("AMOUNT"))
                 for e in root.findall("BODY/DATA/TALLYMESSAGE/VOUCHER/ALLLEDGERENTRIES.LIST")]
        self.assertEqual(lines, [("Bank A-Distribution-001", "Yes", "-250000.00"),
                                 ("Nabiad Distribution LTD.", "No", "250000.00")])
        for amount in (0, -1, "1.001", "NaN"):
            with self.assertRaises(ValueError):
                cashbank_journal(CID, {**SNAP, "amount": amount}, None, MAP, LEDGERS)


def hand(tally, ledgers, number="5233", guid="hand-1", day="20261202", narration="BBL-01.........Example"):
    """A voucher staff entered by hand in Cash & Bank (no #code)."""
    tally.next_id += 1
    tally.vouchers[tally.next_id] = dict(date=day, narration=narration, entries=ledgers, cancelled=False,
                                         guid=guid, number=number, master=str(tally.next_id), alter="1")


class HandEntryTests(unittest.TestCase):
    def test_hand_entry_with_bank_charge_split_is_linked_not_posted(self):
        tally = FakeTally()
        hand(tally, [("Bank A-Distribution-001", "-249950.00"), ("Bank Charge-Distribution Payment", "-50.00"),
                     ("Nabiad Distribution LTD.", "250000.00")])
        app = FakeApp([post_row()])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "record_cashbank_manual_match"])
        self.assertEqual((app.calls[1][1]["p_tally_guid"], app.calls[1][1]["p_voucher_number"]), ("hand-1", "5233"))
        self.assertEqual(tally.imports, [])

    def test_claimed_hand_entry_is_skipped_and_the_collection_posted(self):
        tally = FakeTally()
        hand(tally, [("Bank A-Distribution-001", "-250000.00"), ("Nabiad Distribution LTD.", "250000.00")])
        app = FakeApp([post_row(claimed_guids=["hand-1"])])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "reserve_cashbank_send", "confirm_cashbank_send"])
        self.assertEqual(len(tally.imports), 1)

    def test_other_amount_date_or_cancelled_hand_entries_are_ignored(self):
        tally = FakeTally()
        hand(tally, [("Bank A-Distribution-001", "-1.00"), ("Nabiad Distribution LTD.", "1.00")], guid="h1")
        hand(tally, [("Bank A-Distribution-001", "-250000.00"), ("Nabiad Distribution LTD.", "250000.00")], guid="h2", day="20261203")
        app = FakeApp([post_row()])
        self.assertEqual(work(tally, app), 0)
        self.assertNotIn("record_cashbank_manual_match", app.names())
        self.assertEqual(len(tally.imports), 1)

    def test_hand_entry_on_another_bank_stops_for_review(self):
        tally, reviews = FakeTally(), []
        hand(tally, [("Bank B-Distribution-002", "-250000.00"), ("Nabiad Distribution LTD.", "250000.00")])
        app = FakeApp([post_row()])
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertNotIn("reserve_cashbank_send", app.names())
        self.assertIn("uses another bank ledger: Journal 5233 (Bank B-Distribution-002)", reviews[0])
        self.assertEqual(tally.imports, [])

    def test_hand_entry_of_a_later_collection_does_not_block_an_earlier_one(self):
        # Same date and amount: the hand entry is on Bank B and belongs to the IBBL-203 collection,
        # which is listed after the BBL-1001 one. It is linked first; BBL-1001 is then posted.
        tally = FakeTally()
        hand(tally, [("Bank B-Distribution-002", "-250000.00"), ("Nabiad Distribution LTD.", "250000.00")])
        other = UUID("1a2b3c4d-0000-4000-8000-000000000002")
        app = FakeApp([post_row(), post_row(collection_id=str(other), snapshot={**SNAP, "account": "IBBL-203"})])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "record_cashbank_manual_match",
                                       "reserve_cashbank_send", "confirm_cashbank_send"])
        self.assertEqual(app.calls[1][1]["p_collection_id"], str(other))
        self.assertEqual(app.calls[2][1]["p_collection_id"], str(CID))
        self.assertEqual(len(tally.imports), 1)

    def test_link_refused_goes_to_review_without_posting(self):
        tally, reviews = FakeTally(), []
        hand(tally, [("Bank A-Distribution-001", "-250000.00"), ("Nabiad Distribution LTD.", "250000.00")])
        app = FakeApp([post_row()], record_cashbank_manual_match=False)
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertNotIn("reserve_cashbank_send", app.names())
        self.assertEqual(tally.imports, [])


class WorkerTests(unittest.TestCase):
    def test_post_reserves_sends_reads_back_and_confirms(self):
        tally, app = FakeTally(), FakeApp([post_row()])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "reserve_cashbank_send", "confirm_cashbank_send"])
        self.assertEqual(app.calls[1][1]["p_snapshot"], SNAP)
        self.assertEqual(app.calls[2][1]["p_voucher_number"], "5901")
        self.assertEqual(len(tally.imports), 1)

    def test_already_visible_voucher_is_confirmed_without_a_second_send(self):
        tally = FakeTally()
        work(tally, FakeApp([post_row()]))
        app = FakeApp([post_row(reserved=True)])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "confirm_cashbank_send"])
        self.assertEqual(len(tally.imports), 1)

    def test_reserved_but_not_visible_is_never_resent(self):
        tally, reviews = FakeTally(), []
        app = FakeApp([post_row(reserved=True)], reserve_cashbank_send=False)
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertEqual(tally.imports, [])
        self.assertEqual(app.names()[-1], "report_cashbank_review")
        self.assertEqual(app.calls[-1][1]["p_kind"], "post")

    def test_unmapped_account_is_reported_before_any_reservation(self):
        tally, reviews = FakeTally(), []
        app = FakeApp([post_row(snapshot={**SNAP, "account": "Cash"})])
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "report_cashbank_review"])
        self.assertIn("No Cash & Bank ledger is mapped for account Cash", reviews[0])

    def test_tally_refusing_the_create_goes_to_review(self):
        tally, reviews = FakeTally(applies=False), []
        app = FakeApp([post_row()])
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertIn("reserve_cashbank_send", app.names())
        self.assertNotIn("confirm_cashbank_send", app.names())

    def correction_row(self, tally, **extra):
        v = next(iter(tally.vouchers.values()))
        return {"collection_id": str(CID), "kind": "correct", "snapshot": SNAP2, "previous": SNAP,
                "party": "Example Traders-Town", "reserved": False, "tally_guid": v["guid"],
                "tally_master_id": v["master"], "tally_voucher_number": v["number"], "tally_alter_id": v["alter"], **extra}

    def test_correction_alters_the_same_voucher_and_moves_the_date(self):
        tally = FakeTally()
        work(tally, FakeApp([post_row()]))
        app = FakeApp([self.correction_row(tally)])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "reserve_cashbank_correction", "confirm_cashbank_correction"])
        (v,) = tally.vouchers.values()
        self.assertEqual((v["date"], v["alter"], v["guid"]), ("20261203", "2", "g-901"))
        self.assertEqual(v["entries"], [("Bank B-Distribution-002", "-260000.50"),
                                        ("Nabiad Distribution LTD.", "260000.50")])
        alter = fromstring(tally.imports[-1]).find("BODY/DATA/TALLYMESSAGE/VOUCHER")
        self.assertEqual((alter.get("ACTION"), alter.get("DATE"), alter.get("TAGVALUE")), ("Alter", "02-Dec-2026", "901"))
        self.assertEqual(app.calls[2][1]["p_alter_id"], "2")

    def test_correction_stops_when_the_voucher_changed_in_tally(self):
        tally, reviews = FakeTally(), []
        work(tally, FakeApp([post_row()]))
        app = FakeApp([self.correction_row(tally, tally_alter_id="0")])
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertNotIn("reserve_cashbank_correction", app.names())
        self.assertEqual(len(tally.imports), 1)

    def test_reserved_correction_is_only_read_back(self):
        tally = FakeTally()
        work(tally, FakeApp([post_row()]))
        row = self.correction_row(tally)
        work(tally, FakeApp([row]))
        sends = len(tally.imports)
        app = FakeApp([{**row, "reserved": True}])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "confirm_cashbank_correction"])
        self.assertEqual(len(tally.imports), sends)

    def cancel_row(self, tally, **extra):
        v = next(iter(tally.vouchers.values()))
        return {"collection_id": str(CID), "kind": "cancel", "snapshot": SNAP, "previous": None, "party": None,
                "reserved": False, "tally_guid": v["guid"], "tally_master_id": v["master"],
                "tally_voucher_number": v["number"], "tally_alter_id": v["alter"], **extra}

    def test_cancel_reserves_cancels_reads_back_and_confirms(self):
        tally = FakeTally()
        work(tally, FakeApp([post_row()]))
        app = FakeApp([self.cancel_row(tally)])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "reserve_cashbank_cancel", "confirm_cashbank_cancel"])
        self.assertTrue(next(iter(tally.vouchers.values()))["cancelled"])
        # Already cancelled by hand: only confirmed.
        app = FakeApp([self.cancel_row(tally)])
        self.assertEqual(work(tally, app), 0)
        self.assertEqual(app.names(), ["list_cashbank_posting_work", "confirm_cashbank_cancel"])

    def test_reserved_cancel_not_visible_goes_to_review(self):
        tally, reviews = FakeTally(), []
        work(tally, FakeApp([post_row()]))
        app = FakeApp([self.cancel_row(tally, reserved=True)])
        self.assertEqual(work(tally, app, reviews), 1)
        self.assertEqual(app.names()[-1], "report_cashbank_review")
        self.assertEqual(len(tally.imports), 1)

    def test_offline_tally_is_retried_not_reviewed(self):
        def down(_url, _body):
            raise OSError("Tally did not answer")
        app = FakeApp([post_row()])
        with self.assertRaises(OSError):
            work(down, app)
        self.assertNotIn("report_cashbank_review", app.names())

    def test_missing_rpc_does_not_break_distribution_posting(self):
        def missing(_method, _url, _headers, _payload=None):
            raise RuntimeError("404")
        with patch("bridge.http_json", side_effect=missing):
            self.assertEqual(run_cashbank_worker(CFG, {}, MAP, get_ledgers=lambda: LEDGERS), 0)


class DistributionWorkerHookTests(unittest.TestCase):
    def test_cash_bank_runs_only_when_enabled_in_config(self):
        app = FakeApp([])
        with patch("bridge.http_json", side_effect=app):
            run_distribution_worker(CFG, {}, {})
        self.assertNotIn("list_cashbank_posting_work", app.names())
        reviews = []
        with patch("bridge.http_json", side_effect=app):
            self.assertEqual(run_distribution_worker({**CFG, "cashbank_posting_enabled": True}, {}, {},
                                                     on_review=lambda _c, m: reviews.append(m)), 1)
        self.assertIn("Cash & Bank posting is not configured", reviews[0])
        app = FakeApp([])
        with patch("bridge.http_json", side_effect=app):
            run_distribution_worker({**CFG, "cashbank_posting_enabled": True, "cashbank_account_ledgers": MAP}, {}, {})
        self.assertIn("list_cashbank_posting_work", app.names())


if __name__ == "__main__":
    unittest.main()
