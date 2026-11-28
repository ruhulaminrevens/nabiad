import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import UUID

import nightly_sync as ns


class DistributionPostingPollerTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        secret = Path(folder.name, "secret.json")
        secret.touch()
        patches = ExitStack()
        self.addCleanup(patches.close)
        patches.enter_context(patch.multiple(ns, CONFIG=str(secret), SECRET=str(secret),
                                         POSTING_LOCK=str(secret.with_suffix(".lock"))))
        self.cfg = {
            "distribution_posting_enabled": True,
            "tally_url": "http://localhost:9000",
            "supabase_url": "https://example.invalid",
            "supabase_anon_key": "mock",
            "distribution_party_ledgers": {str(UUID(int=1)): "Mapped party"},
        }
        patches.enter_context(patch.object(ns, "load_cfg", return_value=self.cfg))
        patches.enter_context(patch.object(ns, "load_secret", return_value=("mock", "mock")))
        self.port = patches.enter_context(patch.object(ns, "port_open", return_value=True))
        self.login = patches.enter_context(patch("bridge.sb_login", return_value={"Authorization": "mock"}))
        self.worker = patches.enter_context(patch("collection_journal.run_distribution_worker"))
        self.clock = patches.enter_context(patch.object(ns.time, "monotonic", return_value=100))
        self.report = Mock()
        self.poller = ns.DistributionPostingPoller()

    def poll(self):
        self.poller.poll(self.report, lambda: True)

    def test_polls_without_acquiring_mirror_lock_and_reuses_login(self):
        with patch.object(ns, "acquire_lock") as mirror_lock:
            self.poll()
            self.clock.return_value += 5
            self.poll()
        mirror_lock.assert_not_called()
        self.login.assert_called_once()
        self.assertEqual(self.worker.call_count, 2)

    def test_pauses_when_posting_lock_is_held(self):
        with ns.try_lock(ns.POSTING_LOCK):
            self.poll()
        self.login.assert_not_called()
        self.worker.assert_not_called()
        self.poll()
        self.worker.assert_called_once()

    def test_offline_retries_after_backoff_without_signing_in(self):
        self.port.return_value = False
        self.poll()
        self.login.assert_not_called()
        self.worker.assert_not_called()
        self.report.assert_called_once()
        self.port.return_value = True
        self.clock.return_value += 5
        self.poll()
        self.worker.assert_not_called()
        self.clock.return_value += 25
        self.poll()
        self.worker.assert_called_once()

    def test_opt_out_and_unapproved_destination_do_not_run_worker(self):
        self.cfg["distribution_posting_enabled"] = False
        self.poll()
        self.cfg.update(distribution_posting_enabled=True, tally_url="http://example.invalid:9000")
        self.poll()
        self.login.assert_not_called()
        self.worker.assert_not_called()

    def test_review_cooldown_does_not_delay_other_collections(self):
        blocked, ready = UUID(int=1), UUID(int=2)
        self.poll()
        self.worker.call_args.kwargs["on_review"](blocked, "mapping required")
        self.clock.return_value += 5
        self.poll()
        should_try = self.worker.call_args.kwargs["should_try"]
        self.assertFalse(should_try(blocked))
        self.assertTrue(should_try(ready))
        self.clock.return_value += 55
        self.poll()
        self.assertTrue(self.worker.call_args.kwargs["should_try"](blocked))
