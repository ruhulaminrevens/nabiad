"""Cancel a posted Distribution Journal in Tally when its collection is cancelled in Nabiad (no network)."""
import unittest
from datetime import date
from unittest.mock import patch
from uuid import UUID
from xml.etree.ElementTree import fromstring

from collection_journal import (
    build_cancel_import,
    run_distribution_cancel,
    run_distribution_cancel_worker,
    run_distribution_worker,
    validate_cancel_import,
)

CID = UUID("1a2b3c4d-0000-4000-8000-000000000001")
ROW = {"collection_id": str(CID), "voucher_date": "2026-11-29", "tally_guid": "guid-1",
       "tally_master_id": "991", "tally_voucher_number": "101", "reserved": False}
CFG = {"supabase_url": "https://example.invalid", "tally_url": "http://localhost:9000"}
OK_CANCEL = ("<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT><CREATED>0</CREATED>"
             "<ALTERED>0</ALTERED><DELETED>0</DELETED><CANCELLED>1</CANCELLED><COMBINED>0</COMBINED>"
             "<IGNORED>0</IGNORED><ERRORS>0</ERRORS></IMPORTRESULT></DATA></BODY></ENVELOPE>")


def day_book(cancelled=False, master="991", number="101", narration="X-1 (NABIAD DISTRIBUTION LTD) #1a2b3c4d", guid="guid-1"):
    entries = "" if cancelled else (
        "<ALLLEDGERENTRIES.LIST><LEDGERNAME>Nabiad-Cash &amp; Bank</LEDGERNAME><AMOUNT>-700.00</AMOUNT></ALLLEDGERENTRIES.LIST>"
        "<ALLLEDGERENTRIES.LIST><LEDGERNAME>Party</LEDGERNAME><AMOUNT>700.00</AMOUNT></ALLLEDGERENTRIES.LIST>")
    other = ("<TALLYMESSAGE><VOUCHER VCHTYPE=\"Journal\"><DATE>20261129</DATE><GUID>guid-2</GUID>"
             "<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>102</VOUCHERNUMBER><MASTERID>992</MASTERID>"
             "<NARRATION>X-1 (NABIAD DISTRIBUTION LTD) #aaaaaaaa</NARRATION><ISCANCELLED>No</ISCANCELLED></VOUCHER></TALLYMESSAGE>")
    return ("<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>"
            f"<TALLYMESSAGE><VOUCHER VCHTYPE=\"Journal\"><DATE>20261129</DATE><GUID>{guid}</GUID>"
            f"<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>{number}</VOUCHERNUMBER><MASTERID>{master}</MASTERID>"
            f"<NARRATION>{narration}</NARRATION><ISCANCELLED>{'Yes' if cancelled else 'No'}</ISCANCELLED>{entries}</VOUCHER></TALLYMESSAGE>"
            + other + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>")


class FakeTally:
    """Day Book reads return the current state; a Cancel import flips it (unless told otherwise)."""

    def __init__(self, cancelled=False, response=OK_CANCEL, applies=True, **voucher):
        self.cancelled, self.response, self.applies, self.voucher = cancelled, response, applies, voucher
        self.imports = []

    def __call__(self, _url, body):
        if "<ID>Vouchers</ID>" in body:
            self.imports.append(body)
            self.cancelled = self.cancelled or self.applies
            return self.response
        return day_book(self.cancelled, **self.voucher)


class FakeApp:
    def __init__(self, reserve=True, confirm=True):
        self.reserve, self.confirm, self.calls = reserve, confirm, []

    def __call__(self, _method, url, _headers, payload=None):
        name = url.rsplit("/", 1)[-1]
        self.calls.append((name, payload))
        return {"reserve_distribution_cancel_send": self.reserve, "confirm_distribution_cancel": self.confirm}.get(name)

    def names(self):
        return [name for name, _ in self.calls]


def run(tally, app, row=ROW):
    with patch("bridge.tally_post", side_effect=tally), patch("bridge.http_json", side_effect=app):
        return run_distribution_cancel(row, cfg=CFG, auth_headers={})


class CancelImportTests(unittest.TestCase):
    def test_cancel_request_targets_one_journal_by_master_id_in_distribution(self):
        root = fromstring(build_cancel_import("Nabiad Distribution Ltd.", date(2026, 11, 29), "991", " X-1 & Co #1a2b3c4d "))
        self.assertEqual(root.findtext("BODY/DESC/STATICVARIABLES/SVCURRENTCOMPANY"), "Nabiad Distribution Ltd.")
        vouchers = root.findall("BODY/DATA/TALLYMESSAGE/VOUCHER")
        self.assertEqual(len(vouchers), 1)
        self.assertEqual(vouchers[0].attrib, {"DATE": "29-Nov-2026", "TAGNAME": "Master ID", "TAGVALUE": "991",
                                              "VCHTYPE": "Journal", "ACTION": "Cancel"})
        # Tally refuses an empty VOUCHER; only the unchanged narration is sent, no ledger lines.
        self.assertEqual([child.tag for child in vouchers[0]], ["NARRATION"])
        self.assertEqual(vouchers[0].findtext("NARRATION"), "X-1 & Co #1a2b3c4d")
        for bad in ("", "99a", "١٢"):
            with self.assertRaises(ValueError):
                build_cancel_import("Nabiad Distribution Ltd.", date(2026, 11, 29), bad, "X-1 #1a2b3c4d")
        with self.assertRaises(ValueError):
            build_cancel_import("Other Company", date(2026, 11, 29), "991", "X-1 #1a2b3c4d")
        with self.assertRaises(ValueError):
            build_cancel_import("Nabiad Distribution Ltd.", date(2026, 11, 29), "991", "  ")

    def test_response_must_show_exactly_one_changed_voucher_and_no_side_effects(self):
        validate_cancel_import(OK_CANCEL)
        validate_cancel_import(OK_CANCEL.replace("<ALTERED>0</ALTERED>", "<ALTERED>1</ALTERED>").replace("<CANCELLED>1</CANCELLED>", "<CANCELLED>0</CANCELLED>"))
        for bad in (
            OK_CANCEL.replace("<CANCELLED>1</CANCELLED>", "<CANCELLED>0</CANCELLED>"),
            OK_CANCEL.replace("<ALTERED>0</ALTERED>", "<ALTERED>1</ALTERED>"),
            OK_CANCEL.replace("<CREATED>0</CREATED>", "<CREATED>1</CREATED>"),
            OK_CANCEL.replace("<DELETED>0</DELETED>", "<DELETED>1</DELETED>"),
            OK_CANCEL.replace("<ERRORS>0</ERRORS>", "<ERRORS>1</ERRORS>"),
            OK_CANCEL.replace("<STATUS>1</STATUS>", "<STATUS>0</STATUS>"),
            OK_CANCEL.replace("<IMPORTRESULT>", "<IMPORTRESULT><LINEERROR>Voucher not found</LINEERROR>"),
            "<RESPONSE><LINEERROR>bad</LINEERROR></RESPONSE>", "not xml",
        ):
            with self.assertRaises(RuntimeError):
                validate_cancel_import(bad)

    def test_rejection_tells_the_admin_what_tally_answered(self):
        with self.assertRaises(RuntimeError) as caught:
            validate_cancel_import(OK_CANCEL.replace("<CANCELLED>1</CANCELLED>", "<CANCELLED>0</CANCELLED>")
                                   .replace("<IGNORED>0", "<IGNORED>1"))
        self.assertIn("status=1 created=0 altered=0 cancelled=0 deleted=0 combined=0 ignored=1 errors=0", str(caught.exception))
        with self.assertRaises(RuntimeError) as caught:
            validate_cancel_import("<RESPONSE><LINEERROR>Voucher does not exist!</LINEERROR></RESPONSE>")
        self.assertIn("reply=RESPONSE error=Voucher does not exist!", str(caught.exception))


class CancelRunTests(unittest.TestCase):
    def test_active_voucher_is_reserved_cancelled_read_back_and_confirmed(self):
        tally, app = FakeTally(), FakeApp()
        self.assertEqual(run(tally, app), "cancelled")
        self.assertEqual(app.names(), ["reserve_distribution_cancel_send", "confirm_distribution_cancel"])
        self.assertEqual(app.calls[1][1], {"p_collection_id": str(CID), "p_tally_guid": "guid-1"})
        self.assertEqual(len(tally.imports), 1)
        self.assertIn('TAGVALUE="991"', tally.imports[0])

    def test_voucher_already_cancelled_by_hand_is_confirmed_without_sending(self):
        tally, app = FakeTally(cancelled=True, narration=""), FakeApp()
        self.assertEqual(run(tally, app), "already")
        self.assertEqual(app.names(), ["confirm_distribution_cancel"])
        self.assertEqual(tally.imports, [])

    def test_earlier_unconfirmed_attempt_is_never_sent_again(self):
        tally, app = FakeTally(), FakeApp()
        with self.assertRaises(RuntimeError):
            run(tally, app, ROW | {"reserved": True})
        self.assertEqual((tally.imports, app.names()), ([], []))
        tally = FakeTally(cancelled=True)  # the earlier attempt did go through: just record it
        self.assertEqual(run(tally, app, ROW | {"reserved": True}), "already")
        self.assertEqual(tally.imports, [])

    def test_refused_reservation_blocks_the_send(self):
        tally, app = FakeTally(), FakeApp(reserve=False)
        with self.assertRaises(RuntimeError):
            run(tally, app)
        self.assertEqual(tally.imports, [])

    def test_send_without_visible_cancel_is_not_confirmed(self):
        for tally in (FakeTally(applies=False), FakeTally(response=OK_CANCEL.replace("<ERRORS>0", "<ERRORS>1"))):
            app = FakeApp()
            with self.assertRaises(RuntimeError):
                run(tally, app)
            self.assertEqual(app.names(), ["reserve_distribution_cancel_send"])
            self.assertEqual(len(tally.imports), 1)

    def test_changed_or_missing_voucher_is_left_for_the_admin(self):
        for voucher in ({"master": "555"}, {"number": "9999"}, {"narration": "Someone else #bbbbbbbb"}, {"guid": "guid-x"}):
            tally, app = FakeTally(**voucher), FakeApp()
            with self.assertRaises(RuntimeError):
                run(tally, app)
            self.assertEqual((tally.imports, app.names()), ([], []), voucher)

    def test_saving_failure_after_cancel_is_reported(self):
        with self.assertRaises(RuntimeError):
            run(FakeTally(), FakeApp(confirm=False))


class CancelWorkerTests(unittest.TestCase):
    def test_missing_database_part_or_unreachable_app_does_not_stop_posting(self):
        with patch("bridge.http_json", side_effect=OSError("404")):
            self.assertEqual(run_distribution_cancel_worker(CFG, {}), 0)

    def test_failure_is_reported_to_the_app_and_other_rows_continue(self):
        rows = [ROW | {"tally_master_id": "555"},
                ROW | {"collection_id": "5a2b3c4d-0000-4000-8000-000000000002", "tally_guid": "guid-2",
                       "tally_master_id": "992", "tally_voucher_number": "102"}]
        calls, messages = [], []

        def app(_m, url, _h, payload=None):
            name = url.rsplit("/", 1)[-1]
            calls.append((name, payload))
            return rows if name == "list_distribution_cancel_work" else True

        tally = FakeTally()
        with patch("bridge.tally_post", side_effect=tally), patch("bridge.http_json", side_effect=app):
            # row 1: Master ID changed; row 2: the voucher's narration belongs to another collection
            result = run_distribution_cancel_worker(CFG, {}, on_review=lambda _id, m: messages.append(m), on_verified=messages.append)
        self.assertEqual(result, 1)
        reports = [p for n, p in calls if n == "report_distribution_cancel_review"]
        self.assertEqual([r["p_collection_id"] for r in reports], [rows[0]["collection_id"], rows[1]["collection_id"]])
        self.assertEqual(tally.imports, [])

    def test_posting_worker_also_runs_the_correction_and_cancel_batches(self):
        names = []

        def app(_m, url, _h, payload=None):
            names.append(url.rsplit("/", 1)[-1])
            return []

        with patch("bridge.http_json", side_effect=app):
            self.assertEqual(run_distribution_worker(CFG, {}, {}), 0)
        self.assertEqual(names, ["list_distribution_posting_work", "list_distribution_correction_work",
                                 "list_distribution_cancel_work"])


if __name__ == "__main__":
    unittest.main()
