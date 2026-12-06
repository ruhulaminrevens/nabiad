"""Unit tests for Phase G TallyPrime sync reliability hardening (G-01..G-10)."""

import io
import json
import tempfile
import unittest
import urllib.error
from contextlib import ExitStack
from datetime import date
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import UUID

import bridge
import cashbank_journal as cb
import collection_journal as cj
import nightly_sync as ns


class TallySyncReliabilityTests(unittest.TestCase):
    def test_tally_down_is_oserror_and_propagates_through_workers(self):
        self.assertTrue(issubclass(bridge.TallyDown, OSError))
        cfg = {
            "tally_url": "http://localhost:9000",
            "supabase_url": "https://example.invalid",
            "supabase_anon_key": "mock",
        }
        row = {
            "collection_id": str(UUID(int=1)),
            "voucher_date": "2026-12-01",
            "tally_guid": "g-1",
            "tally_master_id": "10",
            "tally_voucher_number": "101",
            "reserved": False,
        }
        on_review = Mock()
        with patch("bridge.http_json", return_value=[row]), \
             patch.object(cj, "run_distribution_cancel", side_effect=bridge.TallyDown("Tally closed")):
            with self.assertRaises(bridge.TallyDown):
                cj.run_distribution_cancel_worker(cfg, {"Authorization": "Bearer x"}, on_review=on_review)
        on_review.assert_not_called()

    def test_poller_exponential_backoff_circuit_breaker_and_recovery(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        secret = Path(folder.name, "secret.json")
        secret.touch()
        cfg = {
            "distribution_posting_enabled": True,
            "tally_url": "http://localhost:9000",
            "supabase_url": "https://example.invalid",
            "supabase_anon_key": "mock",
            "distribution_party_ledgers": {str(UUID(int=1)): "Mapped party"},
        }
        with ExitStack() as stack:
            stack.enter_context(patch.multiple(ns, CONFIG=str(secret), SECRET=str(secret),
                                               POSTING_LOCK=str(secret.with_suffix(".lock"))))
            stack.enter_context(patch.object(ns, "load_cfg", return_value=cfg))
            stack.enter_context(patch.object(ns, "load_secret", return_value=("u", "p")))
            stack.enter_context(patch.object(ns, "port_open", return_value=True))
            stack.enter_context(patch("bridge.sb_login", return_value={"Authorization": "Bearer m"}))
            worker = stack.enter_context(patch("collection_journal.run_distribution_worker",
                                               side_effect=bridge.TallyDown("closed")))
            clock = stack.enter_context(patch.object(ns.time, "monotonic", return_value=1000.0))
            report = Mock()
            poller = ns.DistributionPostingPoller(jitter=lambda _b: 0.0)

            expected_waits = [30, 60, 120, 240, 300]
            for idx, wait_s in enumerate(expected_waits, 1):
                poller.poll(report, lambda: True)
                self.assertEqual(poller.consecutive_failures, idx)
                self.assertEqual(poller.retry_after, clock.return_value + wait_s)
                if idx < 5:
                    self.assertFalse(poller.circuit_open)
                else:
                    self.assertTrue(poller.circuit_open)
                # Still cooling down before wait_s elapses
                clock.return_value += wait_s - 1
                calls_before = worker.call_count
                poller.poll(report, lambda: True)
                self.assertEqual(worker.call_count, calls_before)
                clock.return_value += 1

            # Circuit half-open probe succeeds and resets state
            worker.side_effect = None
            poller.poll(report, lambda: True)
            self.assertEqual(poller.consecutive_failures, 0)
            self.assertFalse(poller.circuit_open)
            self.assertIsNone(poller.last_error)

    def test_fetch_ledgers_raises_on_lineerror_and_status_zero(self):
        cfg = {"tally_url": "http://localhost:9000"}
        line_err = "<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Company not loaded</LINEERROR></DATA></BODY></ENVELOPE>"
        with patch.object(bridge, "tally_post", return_value=line_err):
            with self.assertRaisesRegex(RuntimeError, "Company not loaded"):
                bridge.fetch_ledgers(cfg, "Nabiad Distribution Ltd.", lambda _m: None)

    def test_validate_journal_import_and_daybook_include_diagnostics(self):
        bad_import = (
            "<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER>"
            "<BODY><DATA><IMPORTRESULT><CREATED>0</CREATED><ERRORS>1</ERRORS>"
            "<LINEERROR>Ledger Missing</LINEERROR></IMPORTRESULT></DATA></BODY></ENVELOPE>"
        )
        with self.assertRaisesRegex(RuntimeError, "Ledger Missing"):
            cj.validate_journal_import(bad_import)

        journal = cj.CollectionJournal(
            reference="nabiad-distribution-collection:" + str(UUID(int=1)),
            company_name=cj.DISTRIBUTION_COMPANY,
            voucher_date=date(2026, 12, 1),
            debit_ledger=cj.DEBIT_LEDGER,
            credit_ledger="Party A",
            amount=Decimal("500.00"),
        )
        bad_daybook = "<ENVELOPE><BODY><DATA><LINEERROR>Could not set SVCurrentCompany</LINEERROR></DATA></BODY></ENVELOPE>"
        with patch("bridge.tally_post", return_value=bad_daybook):
            with self.assertRaisesRegex(RuntimeError, "Could not set SVCurrentCompany"):
                cj.lookup_collection_journal(journal, "http://localhost:9000")

        cb_journal = cj.CollectionJournal(
            reference="nabiad-cashbank-collection:" + str(UUID(int=1)),
            company_name=cj.CASHBANK_COMPANY,
            voucher_date=date(2026, 12, 1),
            debit_ledger="BRAC Bank",
            credit_ledger=cj.DISTRIBUTION_COMPANY,
            amount=Decimal("500.00"),
        )
        with patch("bridge.tally_post", return_value=bad_daybook):
            with self.assertRaisesRegex(RuntimeError, "Could not set SVCurrentCompany"):
                cb.find_hand_entries(cb_journal, "http://localhost:9000", set())

    def test_check_company_guard_counts_distinct_guids_and_skips_tiny_batches(self):
        cfg = {"supabase_url": "https://example.invalid"}
        rows = [{"guid": f"g{i}"} for i in range(5)]
        hit = [{"company": "Other Co", "guid": f"g{i}"} for i in range(4)]
        with patch.object(bridge, "http_json", return_value=hit):
            with self.assertRaises(bridge.DataMismatch):
                bridge.check_company_guard(cfg, {}, "Target Co", rows)
        # duplicates of one voucher under two other companies count once (1 of 5 is not a mismatch)
        with patch.object(bridge, "http_json", return_value=[{"company": "A", "guid": "g1"}, {"company": "B", "guid": "g1"}]):
            bridge.check_company_guard(cfg, {}, "Target Co", rows)
        # one or two vouchers can match a split company by chance: not checked, the next batch is
        with patch.object(bridge, "http_json", side_effect=AssertionError("must not query")):
            bridge.check_company_guard(cfg, {}, "Target Co", rows[:2])

    def test_http_json_relogin_does_not_clobber_unrelated_caller_headers(self):
        old_relogin = dict(bridge._RELOGIN)
        self.addCleanup(lambda: (bridge._RELOGIN.clear(), bridge._RELOGIN.update(old_relogin)))
        bridge._RELOGIN.clear()
        bridge._RELOGIN.update({
            "cfg": {"supabase_url": "https://example.invalid"},
            "orig_auth": "Bearer stale-a",
            "auth": {"Authorization": "Bearer fresh-a"},
        })
        seen_auth = []

        class _Resp:
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False
            def read(self):
                return b"[]"

        def fake_urlopen(req, timeout=60):
            seen_auth.append(req.get_header("Authorization"))
            return _Resp()

        with patch("urllib.request.urlopen", side_effect=fake_urlopen):
            bridge.http_json("GET", "https://example.invalid/rest/v1/x", {"Authorization": "Bearer caller-b"})
            bridge.http_json("GET", "https://example.invalid/rest/v1/x", {"Authorization": "Bearer stale-a"})
        self.assertEqual(seen_auth, ["Bearer caller-b", "Bearer fresh-a"])

    def test_cli_automatic_respects_posting_lock(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        cfg_path = Path(folder.name, "config.json")
        lock_path = Path(folder.name, "posting.lock")
        cfg_path.write_text(json.dumps({
            "tally_url": "http://localhost:9000",
            "supabase_url": "https://example.invalid",
            "supabase_anon_key": "mock",
            "companies": [cj.DISTRIBUTION_COMPANY],
            "distribution_party_ledgers": {str(UUID(int=1)): "Party A"},
        }), encoding="utf-8")
        with patch.object(ns, "POSTING_LOCK", str(lock_path)), \
             patch("bridge.sb_login") as login_mock:
            with ns.try_lock(str(lock_path)):
                rc = cj.main(["--config", str(cfg_path), "--automatic", "--confirm-live-post"])
        self.assertEqual(rc, 4)
        login_mock.assert_not_called()

    def test_config_use_selected_company_rejected_outside_bridge_main(self):
        cfg = {
            "tally_url": "http://localhost:9000",
            "supabase_url": "https://example.invalid",
            "use_selected_company": [cj.DISTRIBUTION_COMPANY],
        }
        with self.assertRaisesRegex(ValueError, "explicitly selected Distribution company"):
            cj.run_distribution_pilot(
                collection_id=UUID(int=1), cfg=cfg, auth_headers={},
                party_ledgers={UUID(int=2): "Party A"},
            )


if __name__ == "__main__":
    unittest.main()
