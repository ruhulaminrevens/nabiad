"""Send Admin-approved edits of posted Distribution collections to Tally (no network)."""
import unittest
from datetime import date
from decimal import Decimal
from unittest.mock import patch
from uuid import UUID

from collection_journal import CollectionJournal, VerifiedJournal, run_distribution_correction_worker

CFG = {"supabase_url": "https://example.invalid", "tally_url": "http://localhost:9000"}
A = {"collection_id": "1a2b3c4d-0000-4000-8000-000000000001", "approval_id": "9a2b3c4d-0000-4000-8000-000000000001", "reserved": False}
B = {"collection_id": "1a2b3c4d-0000-4000-8000-000000000002", "approval_id": "9a2b3c4d-0000-4000-8000-000000000002", "reserved": True}
LEDGERS = {UUID(int=1): "Party"}


def verified(number="101"):
    journal = CollectionJournal("ref", "Nabiad Distribution Ltd.", date(2026, 11, 29), "Bank", "Party", Decimal("5"), None)
    return VerifiedJournal(journal, "guid", number, "51", "991")


class FakeApp:
    def __init__(self, rows):
        self.rows, self.calls = rows, []

    def __call__(self, _method, url, _headers, payload=None):
        name = url.rsplit("/", 1)[-1]
        self.calls.append((name, payload))
        return self.rows if name == "list_distribution_correction_work" else True

    def reports(self):
        return [p for n, p in self.calls if n == "report_distribution_correction_review"]


class CorrectionWorkerTests(unittest.TestCase):
    def run_worker(self, app, runner, **kw):
        with patch("bridge.http_json", side_effect=app), \
                patch("collection_journal.run_distribution_correction", side_effect=runner) as mock:
            return run_distribution_correction_worker(CFG, {"h": "1"}, LEDGERS, **kw), mock

    def test_missing_database_part_or_unreachable_app_does_not_stop_posting(self):
        with patch("bridge.http_json", side_effect=OSError("404")):
            self.assertEqual(run_distribution_correction_worker(CFG, {}, LEDGERS), 0)

    def test_each_approved_correction_is_sent_with_its_approval_and_the_party_ledgers(self):
        app, messages = FakeApp([A, B]), []
        result, mock = self.run_worker(app, lambda **_: verified(), on_verified=messages.append)
        self.assertEqual(result, 0)
        self.assertEqual([(c.kwargs["collection_id"], c.kwargs["approval_id"]) for c in mock.call_args_list],
                         [(UUID(A["collection_id"]), UUID(A["approval_id"])), (UUID(B["collection_id"]), UUID(B["approval_id"]))])
        self.assertTrue(all(c.kwargs["party_ledgers"] is LEDGERS and c.kwargs["auth_headers"] == {"h": "1"}
                            for c in mock.call_args_list))
        self.assertEqual(messages, ["Updated Distribution Journal 101 in Tally"] * 2)
        self.assertEqual(app.reports(), [])

    def test_failure_is_reported_with_its_approval_and_other_rows_continue(self):
        app, reviews = FakeApp([A, B]), []

        def runner(*, collection_id, **_):
            if str(collection_id) == A["collection_id"]:
                raise ValueError("The original voucher changed or its Tally revision is unavailable")
            return verified()

        result, mock = self.run_worker(app, runner, on_review=lambda cid, m: reviews.append(cid), on_verified=lambda _: None)
        self.assertEqual(result, 1)
        self.assertEqual(mock.call_count, 2)
        self.assertEqual(app.reports(), [{"p_collection_id": A["collection_id"], "p_approval_id": A["approval_id"],
                                          "p_reason": "The original voucher changed or its Tally revision is unavailable"}])
        self.assertEqual(reviews, [UUID(A["collection_id"])])

    def test_unreachable_tally_is_not_reported_and_the_poller_retries(self):
        app = FakeApp([A])

        def runner(**_):
            raise ConnectionRefusedError("Tally closed")

        with self.assertRaises(OSError):
            self.run_worker(app, runner)
        self.assertEqual(app.reports(), [])

    def test_approval_no_longer_available_is_skipped_quietly(self):
        app, messages = FakeApp([A]), []
        result, _ = self.run_worker(app, lambda **_: None, on_verified=messages.append)
        self.assertEqual((result, messages, app.reports()), (0, [], []))

    def test_stop_and_backoff_are_respected(self):
        app = FakeApp([A, B])
        _, mock = self.run_worker(app, lambda **_: verified(), should_try=lambda cid: str(cid) != A["collection_id"],
                                  on_verified=lambda _: None)
        self.assertEqual([str(c.kwargs["collection_id"]) for c in mock.call_args_list], [B["collection_id"]])
        _, mock = self.run_worker(FakeApp([A, B]), lambda **_: verified(), can_continue=lambda: False)
        self.assertEqual(mock.call_count, 0)


if __name__ == "__main__":
    unittest.main()
