"""Tests for live_sync.py: mock Tally and a fake Supabase on 127.0.0.1 only."""
import datetime as dt, json, os, unittest
from unittest import mock

from test_desktop import Env
from test_bridge import FakeSupabase
import bridge, live_sync as LS, mock_tally, nightly_sync as ns

TODAY = dt.date(2026, 11, 14)


def master(tag, name, guid, parent):
    return f'<TALLYMESSAGE><{tag} NAME="{name}"><GUID>{guid}</GUID><PARENT>{parent}</PARENT></{tag}></TALLYMESSAGE>'


def lists(ledgers, groups=(("Area", "g1", "Primary"),)):
    wrap = lambda x: "<ENVELOPE><BODY>" + "".join(x) + "</BODY></ENVELOPE>"
    return wrap(master("LEDGER", *l) for l in ledgers), wrap(master("GROUP", *g) for g in groups)


class Live(unittest.TestCase):
    def setUp(self):
        self.now, self.idle, self.said = 1000.0, 999, []
        self.e = Env(("Co A",)); self.addCleanup(self.e.close)
        FakeSupabase.rpcs = []; FakeSupabase.rpc_code = None; bridge._TOKENS.clear()
        for name, value in (("have_secret", lambda: True), ("load_secret", lambda: ("m", "p")), ("POSTING_LOCK", os.path.join(self.e.dir, "p.lock"))):
            p = mock.patch.object(ns, name, value); p.start(); self.addCleanup(p.stop)
        self.set_cfg(live_sync_enabled=True, start_date="2026-01-01", company_start_dates={})
        self.rests = []
        self.live = LS.LiveSync(idle=lambda: self.idle, clock=lambda: self.now, sleep=self.rests.append, today=lambda: TODAY)
        self.h = self.e.h
        self.h.ledgers, self.h.groups = lists([("Cash", "l1", "Area"), ("Old Party", "l2", "Area")])

    def set_cfg(self, **kw):
        cfg = ns.load_cfg(); cfg.update(kw)
        with open(ns.CONFIG, "w", encoding="utf-8") as f:
            json.dump(cfg, f)

    def step(self, seconds=30):
        self.now += seconds; self.h.log.clear()
        self.live.step(lambda m, lvl="INFO": self.said.append((lvl, m)), lambda: True)
        return self.h.log

    def settle(self):
        FakeSupabase.tables["tally_vouchers"] = {("Co A", v["guid"]): v for d in range(14) for v in self.day(TODAY - dt.timedelta(days=d))}
        self.step(); self.assertEqual(self.live.status, "watching", self.said)
        self.said.clear(); FakeSupabase.rpcs.clear()

    def day(self, d):
        return bridge.fetch_day({**ns.load_cfg(), "pause_seconds": 0}, "Co A", d, lambda m: None)

    def stored(self, guid):
        return FakeSupabase.tables["tally_vouchers"][("Co A", guid)]

    def test_off_by_default_never_talks_to_tally(self):
        self.set_cfg(live_sync_enabled=False)
        self.assertEqual(self.step(), [])

    def test_nothing_changed_costs_one_small_request(self):
        self.settle()
        log = self.step()
        self.assertEqual(len(log), 1)
        self.assertIn("<TYPE>Object</TYPE><SUBTYPE>Company</SUBTYPE>", log[0])
        self.assertNotIn("TDL", log[0].upper())
        self.assertEqual(self.step(3), [])          # not again before 20 seconds

    def test_new_and_edited_vouchers_arrive_and_older_days_are_not_read(self):
        self.settle()
        self.h.vouchers = [*mock_tally.VOUCHERS[:2], mock_tally.voucher("g-3", "20261110", "Payment", 4, "edited", [("Cash", "-250.00"), ("Old Party", "250.00")]),
                           mock_tally.voucher("g-9", "20261114", "Receipt", 5, "new", [("Cash", "-10.00"), ("Old Party", "10.00")])]
        self.h.marks = (1, 5)
        log = self.step()
        self.assertEqual(self.stored("g-3")["narration"], "edited"); self.assertEqual(self.stored("g-9")["amount"], 10)
        self.assertEqual(sum("Day Book" in x for x in log), 5)      # 14 Nov back to 10 Nov, then everything is accounted for
        self.assertEqual(FakeSupabase.rpcs[-1], ("tally_live_touch", {"p_company": "Co A", "p_months": ["2026-11-01"]}))
        self.assertEqual(len(self.step()), 1)
        self.assertTrue(any("2 voucher(s) updated" in m for _, m in self.said))

    def test_deleted_voucher(self):
        self.settle()
        self.h.drop, self.h.marks = {"g-3"}, (1, 5)
        self.step()
        self.assertTrue(self.stored("g-3")["deleted"])
        self.assertEqual(self.live.jobs, {})

    def test_same_voucher_saved_twice_looks_further_only_when_quiet(self):
        self.settle()
        self.h.vouchers = [mock_tally.voucher("g-9", "20261114", "Receipt", 9, "x", [("Cash", "-10.00"), ("Old Party", "10.00")])]
        self.h.vouchers += mock_tally.VOUCHERS
        self.h.marks = (1, 9); self.idle = 3
        self.assertEqual(sum("Day Book" in x for x in self.step()), LS.NEAR_DAYS); self.assertEqual(sum("Day Book" in x for x in self.step()), 0)
        self.idle = 20
        self.assertEqual(sum("Day Book" in x for x in self.step()), LS.WINDOW_DAYS - LS.NEAR_DAYS); self.assertEqual(self.live.tails, {})

    def test_rename_moves_data_and_mappings_not_a_second_ledger(self):
        cfg_party = {"11111111-1111-1111-1111-111111111111": "Old Party"}
        self.set_cfg(distribution_party_ledgers=cfg_party, intercompany_ledgers={"Old Party": "Co B"})
        self.settle()
        self.h.ledgers, self.h.groups = lists([("Cash", "l1", "Area 2"), ("New Party", "l2", "Area 2")], [("Area 2", "g1", "Primary")])
        self.h.marks = (2, 3)
        with mock.patch("collection_journal.DISTRIBUTION_COMPANY", "Co A"):
            self.step()
        self.assertEqual([(n, b.get("p_kind"), b.get("p_old"), b.get("p_new")) for n, b in FakeSupabase.rpcs if n == "tally_rename_master"],
                         [("tally_rename_master", "group", "Area", "Area 2"), ("tally_rename_master", "ledger", "Old Party", "New Party")])
        self.assertIn(("tally_prune_masters", {"p_company": "Co A", "p_kind": "ledger", "p_names": ["Cash", "New Party"]}), FakeSupabase.rpcs)
        cfg = ns.load_cfg()
        self.assertEqual(list(cfg["distribution_party_ledgers"].values()), ["New Party"])
        self.assertEqual(cfg["intercompany_ledgers"], {"Old Party": "Co B", "New Party": "Co B"})
        FakeSupabase.rpcs.clear(); self.h.marks = (3, 3); self.step()
        self.assertFalse([1 for n, _ in FakeSupabase.rpcs if n == "tally_rename_master"])   # once only

    def test_failed_rename_uploads_nothing_and_is_tried_again(self):
        self.settle()
        before = dict(FakeSupabase.tables["tally_ledgers"])
        self.h.ledgers, _ = lists([("Cash", "l1", "Area"), ("New Party", "l2", "Area")])
        self.h.marks = (2, 3); FakeSupabase.rpc_code = 500
        self.step()
        self.assertEqual(FakeSupabase.tables["tally_ledgers"], before); self.assertEqual(self.live.status, "retrying")
        FakeSupabase.rpc_code = None; self.step(60)
        self.assertIn(("Co A", "New Party"), FakeSupabase.tables["tally_ledgers"])

    def test_database_without_the_sql_still_syncs(self):
        self.settle(); FakeSupabase.rpc_code = 404
        self.h.marks = (2, 4)
        self.h.vouchers = [mock_tally.voucher("g-9", "20261114", "Receipt", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")]), *mock_tally.VOUCHERS]
        self.step()
        self.assertIn(("Co A", "g-9"), FakeSupabase.tables["tally_vouchers"]); self.assertEqual(self.live.status, "watching")

    def names_after(self, old, new):
        """Play the renames on a small table of ledger name -> GUID, the way the database does it."""
        rows, seen = {n: g for g, n in old.items()}, dict(old)
        while step := LS.next_rename(seen, new):
            g, was, now = step
            self.assertNotIn(now, rows, "two ledgers would become one")
            rows[now] = rows.pop(was); seen[g] = now
        return {g: n for n, g in rows.items()}

    def test_chain_swap_and_reused_name_keep_ledgers_apart(self):
        for old, new in (({"1": "A", "2": "B"}, {"1": "B", "2": "C"}), ({"1": "A", "2": "B"}, {"1": "B", "2": "A"}), ({"2": "B"}, {"2": "C", "9": "B"}),
                         ({"1": "A", "2": "B", "3": "C"}, {"1": "B", "2": "C", "3": "A"}), ({"1": "Abc"}, {"1": "ABC"})):
            self.assertEqual(self.names_after(old, new), {g: new[g] for g in old})
        self.assertTrue(LS.name_reused({"2": "B"}, {"2": "C", "9": "B"})); self.assertFalse(LS.name_reused({"1": "Abc"}, {"1": "ABC"}))

    def test_swapped_parties_keep_their_own_mapping_and_recent_days_are_read_again(self):
        self.set_cfg(distribution_party_ledgers={"1" * 8: "Cash", "2" * 8: "Old Party"})
        self.settle(); self.step()
        self.h.ledgers, self.h.groups = lists([("Old Party", "l1", "Area"), ("Cash", "l2", "Area")]); self.h.marks = (2, 3)
        with mock.patch("collection_journal.DISTRIBUTION_COMPANY", "Co A"):
            self.step()
        self.assertEqual(ns.load_cfg()["distribution_party_ledgers"], {"1" * 8: "Old Party", "2" * 8: "Cash"})
        self.assertEqual(sum("Day Book" in x for x in self.step()), 13)   # back to the oldest voucher of this small book

    def test_a_rename_stopped_halfway_is_finished_first(self):
        path, cfgp = os.path.join(self.e.dir, "ids.json"), ns.CONFIG
        LS._save(path, {"Co A": {"ledger": {"l1": "A"}, "doing": ["ledger", "l1", "A", "B"]}})
        cfg = ns.load_cfg(); hdr = {}
        self.assertTrue(LS.before_masters(cfg, hdr, "Co A", {"l1": "C"}, {}, path, cfgp, lambda m: None))
        self.assertEqual([(b["p_old"], b["p_new"]) for n, b in FakeSupabase.rpcs if n == "tally_rename_master"], [("A", "B"), ("B", "C")])
        self.assertEqual(LS._load(path)["Co A"], {"ledger": {"l1": "C"}})

    def test_a_short_list_removes_nothing_until_it_comes_twice(self):
        path = os.path.join(self.e.dir, "ids.json"); full = {f"l{i}": f"L{i}" for i in range(12)}
        LS._save(path, {"Co A": {"ledger": full}}); few = {"l1": "L1", "l2": "L2"}; rows = [{"name": n} for n in few.values()]
        after = lambda: LS.after_masters(ns.load_cfg(), {}, "Co A", rows, [], few, {}, path, self.said.append)
        after(); self.assertEqual(FakeSupabase.rpcs, []); self.assertEqual(LS._load(path)["Co A"]["ledger"], full)
        after(); self.assertEqual([n for n, _ in FakeSupabase.rpcs], ["tally_prune_masters"])

    def test_voucher_moved_to_an_older_date_is_never_marked_deleted(self):
        self.settle()
        moved = mock_tally.voucher("g-3", "20261018", "Payment", 4, "moved", [("Cash", "-250.00"), ("Old Party", "250.00")])
        self.h.vouchers, self.h.marks = [*mock_tally.VOUCHERS[:2], moved], (1, 4)
        for _ in range(3):
            self.step(); self.assertFalse(self.stored("g-3").get("deleted"))
        self.assertEqual(self.stored("g-3")["vdate"], "2026-10-18"); self.assertEqual(self.live.tails, {})

    def test_moved_voucher_right_after_switching_on(self):
        self.settle(); path = os.path.join(self.e.dir, "live_state.json")
        LS.save_state(path, "Co A", {**LS._load(path)["Co A"], "first": True})
        self.h.vouchers, self.h.marks = [*mock_tally.VOUCHERS[:2], mock_tally.voucher("g-3", "20261025", "Payment", 4, "m", [("Cash", "-1.00"), ("Old Party", "1.00")])], (1, 4)
        for _ in range(3):
            self.step(); self.assertFalse(self.stored("g-3").get("deleted"))
        self.assertEqual(self.stored("g-3")["vdate"], "2026-10-25")

    def test_a_voucher_the_nightly_run_put_right_is_not_marked_deleted(self):
        self.settle(); self.h.drop = {"g-3"}; self.h.marks = (1, 5); self.idle = 3
        with mock.patch.object(LS, "STEP_BUDGET", 0.001), mock.patch.object(self.live, "clock", side_effect=lambda: self.tick()):
            self.live._confirm_gone(ns.load_cfg() | {"pause_seconds": 0}, {}, "Co A", self.gone_job("g-3", dt.date(2026, 11, 9)), self.said.append)
        self.assertFalse(self.stored("g-3").get("deleted"))

    def tick(self):
        self.now += 0.01
        return self.now

    def gone_job(self, guid, day):
        j = LS.Job(tail=True); j.since, j.vouchers, j.gone = 3, 5, {guid: day}
        return j

    def test_steady_saving_does_not_restart_a_long_job_for_ever(self):
        self.settle(); path = os.path.join(self.e.dir, "live_state.json")
        self.live._timed = lambda fn, *a: (setattr(self, "now", self.now + 1), fn(*a))[1]     # each read costs a second: 15 per step
        LS.save_state(path, "Co A", {**LS._load(path)["Co A"], "vch": 0})
        for n in range(1, 13):                      # a voucher is saved between any two steps
            self.h.marks = (1, 100 + n); self.step()
            if LS._load(path)["Co A"]["vch"]:
                break
        self.assertLess(n, 12); self.assertIn("Co A", self.live.tails)

    def test_a_second_edit_on_an_older_day_is_found_too(self):
        self.settle()
        self.h.vouchers = [mock_tally.voucher("old", "20261020", "Payment", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")]),
                           mock_tally.voucher("new", "20261114", "Payment", 5, "x", [("Cash", "-1.00"), ("Old Party", "1.00")]), *mock_tally.VOUCHERS]
        self.h.marks = (1, 5); self.step()
        self.assertIn(("Co A", "new"), FakeSupabase.tables["tally_vouchers"]); self.assertIn(("Co A", "old"), FakeSupabase.tables["tally_vouchers"])

    def test_failed_day_book_answer_deletes_nothing(self):
        self.settle(); self.h.marks = (1, 5)
        with mock.patch.object(bridge, "fetch_day", side_effect=RuntimeError("status=0")):
            self.step()
        self.assertFalse(any(v.get("deleted") for v in FakeSupabase.tables["tally_vouchers"].values())); self.assertEqual(self.live.status, "retrying")
        self.assertEqual(LS._load(os.path.join(self.e.dir, "live_state.json"))["Co A"]["vch"], 3)

    def test_error_status_is_not_an_empty_day(self):
        with mock.patch.object(bridge, "tally_post", return_value="<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER></ENVELOPE>"), self.assertRaises(RuntimeError):
            bridge.fetch_day({**ns.load_cfg(), "pause_seconds": 0}, "Co A", TODAY, lambda m: None, strict=True)

    def test_empty_answer_is_checked_a_second_time(self):
        self.settle(); self.h.marks = (1, 5); real, day, asked = bridge.fetch_day, dt.date(2026, 11, 10), []

        def odd(cfg, c, d, log, *a, **k):
            asked.append(d)
            return [] if d == day and asked.count(day) == 1 else real(cfg, c, d, log, *a, **k)
        with mock.patch.object(bridge, "fetch_day", odd):
            for _ in range(3):
                self.step()
        self.assertEqual(asked.count(day), 2)
        self.assertFalse(any(v.get("deleted") for v in FakeSupabase.tables["tally_vouchers"].values()))

    def test_one_failing_company_does_not_hold_up_the_others(self):
        self.set_cfg(companies=["Co A", "Co B"]); self.h.loaded = None; self.settle(); self.step()
        self.h.marks = (2, 4)
        self.h.vouchers = [mock_tally.voucher("g-9", "20261114", "Receipt", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")]), *mock_tally.VOUCHERS]
        real = bridge.fetch_ledgers

        def bad(cfg, c, *a):
            if c == "Co A":
                raise RuntimeError("no")
            return real(cfg, c, *a)
        with mock.patch.object(bridge, "fetch_ledgers", bad):
            self.step(); self.step()
        self.assertIn(("Co B", "g-9"), FakeSupabase.tables["tally_vouchers"]); self.assertIn(("Co A", "g-9"), FakeSupabase.tables["tally_vouchers"])

    def test_never_asks_tally_while_a_voucher_is_posted(self):
        self.settle(); self.h.marks = (1, 4)
        with ns.try_lock(ns.POSTING_LOCK):
            self.assertEqual(self.step(), [])
        self.assertTrue(self.step())

    def test_slow_database_gets_smaller_slices(self):
        sent = []

        def rpc(cfg, hdr, name, body):
            sent.append(body.get("p_days"))
            if len(sent) < 3:
                raise LS.urllib.error.HTTPError("", 500, "timeout", {}, None)
            return {"changed": 1, "more": False}
        with mock.patch.object(LS, "_rpc", rpc):
            self.assertEqual(LS._rename({}, {}, "Co A", "ledger", "A", "B"), 1)
        self.assertEqual(sent, [None, 46, 23])

    def test_waits_while_someone_types_in_tally(self):
        self.settle()
        self.h.marks = (2, 4); self.idle = 0.5
        self.assertEqual(self.step(), [])                                     # typing: not even the small request
        self.idle = 3
        self.h.vouchers = [mock_tally.voucher("g-9", "20261114", "Receipt", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")]), *mock_tally.VOUCHERS]
        log = self.step()
        self.assertTrue(any("Day Book" in x for x in log)); self.assertFalse(any("List of Accounts" in x for x in log))
        self.idle = 11
        self.assertTrue(any("List of Accounts" in x for x in self.step(3)))   # the long list only after 10 quiet seconds

    def test_rests_three_times_as_long_as_tally_was_busy(self):
        ticks = iter([10.0, 12.0, 12.0])
        with mock.patch.object(self.live, "clock", lambda: next(ticks)):
            self.live._timed(lambda: None)
        self.assertEqual(self.rests, [6.0])

    def test_stands_aside_for_the_nightly_sync(self):
        self.settle(); self.h.marks = (1, 4)
        with ns.try_lock(ns.LOCK):
            self.assertEqual(self.step(), []); self.assertEqual(self.live.status, "waiting")
        self.step(); self.assertEqual(self.live.status, "watching")

    def test_switches_itself_off_when_tally_dies(self):
        self.settle(); self.h.crash_after = -1
        for _ in range(3):
            self.step(1000)
        self.assertEqual(self.live.status, "stopped"); self.assertTrue(self.said[-1][0] == "ERROR")
        self.h.crash_after = None
        self.assertEqual(self.step(5000), [])
        self.set_cfg(live_sync_enabled=False); self.step(); self.set_cfg(live_sync_enabled=True)
        self.assertTrue(self.step())

    def test_closed_company_deletes_nothing(self):
        self.settle(); self.h.loaded = set()
        self.step()
        self.assertFalse(any(v["deleted"] for v in FakeSupabase.tables["tally_vouchers"].values()))
        self.assertEqual([m for _, m in self.said], ["Live sync: Co A is not loaded in Tally"])
        self.h.loaded = {"Co A"}; self.step()
        with self.assertRaises(RuntimeError):
            self.h.loaded = set(); bridge.fetch_day({**ns.load_cfg(), "pause_seconds": 0}, "Co A", TODAY, lambda m: None, strict=True)

    def sent_names(self):
        return [b["p_names"] for n, b in FakeSupabase.rpcs if n == "tally_set_company_names"]

    def test_renamed_company_goes_on_under_its_new_name(self):
        self.h.company_guid = "same"; self.settle()
        self.h.loaded = {"Co A New"}; self.h.marks = (1, 4)
        self.h.vouchers = [*mock_tally.VOUCHERS, mock_tally.voucher("g-9", "20261114", "Receipt", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")])]
        self.step(); self.step(3)
        self.assertEqual(ns.load_cfg()["tally_names"], {"Co A": "Co A New"}); self.assertEqual(ns.load_cfg()["companies"], ["Co A"])
        self.assertEqual(self.stored("g-9")["alter_id"], 4)                    # stored under the first name
        self.assertEqual(self.sent_names(), [{"Co A": "Co A New"}])
        self.assertTrue(any("'Co A' is now 'Co A New'" in m for _, m in self.said)); self.step(); self.assertEqual(len(self.sent_names()), 1)
        self.assertEqual(bridge.app_company("CO A NEW"), "Co A")              # Detect companies does not add it a second time
        self.h.loaded = {"Co A"}; self.step(); self.step(3)                   # named back
        self.assertEqual(ns.load_cfg()["tally_names"], {}); self.assertEqual(self.sent_names()[-1], {})

    def test_an_older_or_second_copy_is_not_taken_for_the_company(self):
        self.h.company_guid = "same"; self.settle()
        self.h.loaded = {"Co A old copy"}; self.h.marks = (1, 2); self.step()
        self.assertFalse(ns.load_cfg().get("tally_names")); self.assertTrue(any(lvl == "ERROR" and "may be a copy" in m for lvl, m in self.said))
        self.h.loaded = {"Copy 1", "Copy 2"}; self.h.marks = (1, 3); self.step(700)
        self.assertFalse(ns.load_cfg().get("tally_names"))

    def test_a_closed_posting_company_is_not_swapped_for_a_copy(self):
        self.h.company_guid = "same"; self.settle(); self.h.loaded = {"Copy"}; state = LS._load(os.path.join(self.e.dir, "live_state.json"))
        go = lambda recent, num=None, other=None: LS.adopt_names({**ns.load_cfg(), "companies": ["Co A", "Co B"]}, ["Co A"],
            {**state, "Co A": {**state["Co A"], "num": num}, **({"Co B": {"guid": other}} if other else {})}, ns.CONFIG, lambda *a: None, recent=recent)
        with mock.patch("collection_journal.POSTING_COMPANIES", {"Co A"}), mock.patch.object(LS, "read_number", return_value="10002"), mock.patch.object(LS, "save_names"):
            self.assertEqual(go(()), {})                                          # closed or renamed? nobody knows
            self.assertEqual(go(("Co A",)), {"Co A": "Copy"})                     # answered a moment ago: renamed
            self.assertEqual(go(("Co A",), "10001"), {})                          # another company number: a copy
            self.assertEqual(go((), "10002"), {"Co A": "Copy"})                   # the same number: renamed
            self.assertEqual(go(("Co A",), None, state["Co A"]["guid"]), {})      # two companies share the book's GUID

    def test_two_missing_companies_never_get_one_name(self):
        self.h.company_guid = "same"; self.settle(); self.h.loaded = {"New"}
        st = {**LS._load(os.path.join(self.e.dir, "live_state.json"))["Co A"], "num": "1"}
        with mock.patch.object(LS, "read_number", return_value="1"), mock.patch.object(LS, "save_names"):
            out = LS.adopt_names({**ns.load_cfg(), "companies": ["Co A", "Co B"]}, ["Co A", "Co B"], {"Co A": st, "Co B": st}, ns.CONFIG, lambda *a: None)
        self.assertEqual(len(out), 1)

    def test_the_first_name_open_again_ends_the_other_name(self):
        self.h.company_guid = "same"; self.settle(); self.h.loaded = {"Copy"}; self.step(); self.step(3)
        self.assertEqual(ns.load_cfg()["tally_names"], {"Co A": "Copy"})
        self.h.loaded = {"Copy", "Co A"}; self.step(700); self.step(20)
        self.assertEqual(ns.load_cfg()["tally_names"], {}); self.assertTrue(any(l == "ERROR" and "first name again" in m for l, m in self.said))

    def test_vouchers_go_on_when_names_cannot_be_sent(self):
        self.settle(); FakeSupabase.rpc_code = 500; self.h.marks = (1, 4)
        self.h.vouchers = [*mock_tally.VOUCHERS, mock_tally.voucher("g-9", "20261114", "Receipt", 4, "x", [("Cash", "-1.00"), ("Old Party", "1.00")])]
        self.live.names_sent = None; self.live.names_after = 0; self.step()
        self.assertEqual(self.stored("g-9")["alter_id"], 4)

    def test_nightly_run_finds_the_new_name_too(self):
        self.h.company_guid = "same"; self.settle(); self.h.loaded = {"Co A New"}
        self.assertTrue(ns.company_renamed(ns.load_cfg(), "Co A")); self.assertTrue(ns.company_loaded(ns.load_cfg(), "Co A"))
        self.h.loaded = set(); self.assertFalse(ns.company_renamed(ns.load_cfg(), "Co A"))

    def test_posting_uses_the_new_name(self):
        from collection_journal import CASHBANK_COMPANY, build_cancel_import
        bridge.use_tally_names({"tally_names": {CASHBANK_COMPANY: "New & Name"}}); self.addCleanup(bridge.use_tally_names, {})
        self.assertIn(b"<SVCURRENTCOMPANY>New &amp; Name</SVCURRENTCOMPANY>", build_cancel_import(CASHBANK_COMPANY, TODAY, "12", "n"))

    def test_tally_without_counters(self):
        self.h.marks = None; self.step()
        self.assertEqual(self.live.status, "unsupported"); self.assertEqual(len(self.said), 1)

    def test_names_differing_only_in_capitals_are_asked_once(self):
        self.set_cfg(companies=["Co A", "CO A"])
        self.settle()
        self.assertEqual(len(self.step()), 1)

    def test_a_company_that_just_changed_is_asked_every_few_seconds_for_two_minutes(self):
        self.settle()
        edit = lambda n: mock_tally.voucher("g-9", "20261114", "Receipt", n, "x", [("Cash", "-10.00"), ("Old Party", "10.00")])
        self.h.vouchers, self.h.marks = [*mock_tally.VOUCHERS, edit(4)], (1, 4)
        self.step(); self.assertEqual(self.stored("g-9")["alter_id"], 4)
        self.h.vouchers[-1], self.h.marks = edit(5), (1, 5)
        self.step(6); self.assertEqual(self.stored("g-9")["alter_id"], 5)        # not after 20 seconds
        self.assertTrue(self.live.checked["Co A"] and self.live.changed_at["Co A"])
        self.step(20); self.idle = 0; self.assertEqual(self.step(6), []); self.idle = 999   # somebody types: nothing is asked
        self.step(130); self.assertEqual(self.step(6), [])                        # quiet again: back to every 20 seconds

    def test_tally_load_counts_only_the_last_hour(self):
        self.assertIsNone(self.live.tally_load())
        self.live._count(self.now, 2); self.live._count(self.now + 1, 1); self.now += 600; self.live._count(self.now, 3)
        share, longest = self.live.tally_load()
        self.assertAlmostEqual(share, 100 * 6 / (60 * 11)); self.assertEqual(longest, 3)
        self.now += 3601; self.assertIsNone(self.live.tally_load())

    def test_status_says_posting_when_posting_uses_tally(self):
        self.settle()
        with ns.try_lock(ns.POSTING_LOCK):
            self.step()
        self.assertEqual(self.live.status, "posting")


class OneBookOneName(unittest.TestCase):
    TWO = ["Nabiad-Cash & Bank", "Co A", "NABIAD-CASH & BANK", "co a"]

    def test_capital_letters_do_not_make_a_second_company(self):
        cfg = bridge.clean_companies({"companies": self.TWO, "company_start_dates": {"NABIAD-CASH & BANK": "2025-01-01", "Co A": "2026-01-01"},
                                      "intercompany_ledgers": {"NABIAD-CASH & BANK": "NABIAD-CASH & BANK", "Nabiad-Cash & Bank": "Nabiad-Cash & Bank", "HO": "NABIAD-CASH & BANK", "Co A": "Co A"}})
        self.assertEqual(cfg["companies"], ["Nabiad-Cash & Bank", "Co A"])
        self.assertEqual(cfg["company_start_dates"], {"Co A": "2026-01-01"})
        self.assertEqual(set(cfg["intercompany_ledgers"].values()), {"Nabiad-Cash & Bank", "Co A"})

    def test_tallys_own_spelling_becomes_the_apps(self):
        cfg = bridge.clean_companies({"companies": ["NABIAD-CASH & BANK"], "company_start_dates": {"NABIAD-CASH & BANK": "2025-01-01"}})
        self.assertEqual((cfg["companies"], cfg["company_start_dates"]), (["Nabiad-Cash & Bank"], {"Nabiad-Cash & Bank": "2025-01-01"}))

    def test_the_other_side_of_an_entry_gets_the_apps_name(self):
        cfg = bridge.clean_companies({"companies": ["Co A", "Nabiad-Cash & Bank"], "intercompany_ledgers": {"NABIAD-CASH & BANK": "NABIAD-CASH & BANK"}})
        xml = "<ENVELOPE><BODY>" + mock_tally.voucher("g-1", "20261114", "Receipt", 1, "x", [("NABIAD-CASH &amp; BANK", "-1.00"), ("Cash", "1.00")]) + "</BODY></ENVELOPE>"
        self.assertEqual(bridge.parse_vouchers(xml, "Co A", cfg["intercompany_ledgers"])[0]["counter_company"], "Nabiad-Cash & Bank")
        self.assertIsNone(bridge.parse_vouchers(xml, "Nabiad-Cash & Bank", cfg["intercompany_ledgers"])[0]["counter_company"])

    def test_saved_settings_and_the_nightly_list_hold_it_once(self):
        e = Env(tuple(self.TWO)); self.addCleanup(e.close)
        with open(ns.CONFIG, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["companies"], self.TWO[:2])
        with open(ns.CONFIG, "w", encoding="utf-8") as f:           # a file written by an older Bridge
            json.dump({**e.cfg, "companies": self.TWO}, f)
        self.assertEqual(ns.load_cfg()["companies"], self.TWO[:2])


class Nightly(unittest.TestCase):
    def setUp(self):
        self.e = Env(("Co A",)); self.addCleanup(self.e.close)
        FakeSupabase.rpcs = []; FakeSupabase.rpc_code = None; bridge._TOKENS.clear()

    def run_bridge(self, live, *args, code=0):
        cfg = {**ns.load_cfg(), "live_sync_enabled": live, "window_days": 3, "deep_days": 1}
        with open(ns.CONFIG, "w", encoding="utf-8") as f:
            json.dump(cfg, f)
        with mock.patch.dict(os.environ, {"TALLY_BRIDGE_EMAIL": "m", "TALLY_BRIDGE_PASSWORD": "p"}), mock.patch.object(ns, "POSTING_LOCK", os.path.join(self.e.dir, "p.lock")), \
                mock.patch("builtins.print"):
            self.assertEqual(bridge.main(["--config", ns.CONFIG, "--upload", "--state", os.path.join(self.e.dir, "bridge_state.json"), *args]), code)

    def renames(self, live):
        for name in ("Old", "New"):
            self.e.h.ledgers, self.e.h.groups = lists([(name, "l1", "Area")])
            self.run_bridge(live, "--from", "2026-11-10", "--to", "2026-11-10")
        return [b["p_new"] for n, b in FakeSupabase.rpcs if n == "tally_rename_master"]

    def test_nightly_run_renames_too(self):
        self.assertEqual(self.renames(True), ["New"])

    def test_nightly_run_is_as_before_when_live_sync_is_off(self):
        self.assertEqual(self.renames(False), []); self.assertEqual(FakeSupabase.rpcs, [])
        self.run_bridge(False, "--today", "2026-11-14")
        self.assertFalse(any("<TYPE>Object</TYPE>" in x for x in self.e.h.log)); self.assertFalse(os.path.exists(os.path.join(self.e.dir, "master_ids.json")))

    def test_changed_masters_are_read_before_any_voucher(self):
        self.run_bridge(True, "--today", "2026-11-14")
        self.e.h.log.clear(); self.run_bridge(True, "--today", "2026-11-14"); self.assertFalse(any("List of Accounts" in x for x in self.e.h.log))
        self.e.h.marks = (2, 3); self.e.h.log.clear(); self.run_bridge(True, "--today", "2026-11-14")
        kinds = [x for x in self.e.h.log if "List of Accounts" in x or "Day Book" in x]
        self.assertIn("List of Accounts", kinds[0])

    def test_failed_rename_stops_the_company_before_anything_is_stored(self):
        self.e.h.ledgers, self.e.h.groups = lists([("Old", "l1", "Area")]); self.run_bridge(True, "--today", "2026-11-14")
        self.e.h.ledgers, _ = lists([("New", "l1", "Area")]); self.e.h.marks = (2, 3); FakeSupabase.rpc_code = 400; self.e.h.log.clear()
        self.run_bridge(True, "--today", "2026-11-14", code=4)
        self.assertFalse(any("Day Book" in x for x in self.e.h.log)); self.assertNotIn(("Co A", "New"), FakeSupabase.tables["tally_ledgers"])

    def test_reused_name_starts_the_history_again(self):
        state = os.path.join(self.e.dir, "live_state.json")
        self.e.h.ledgers, self.e.h.groups = lists([("A", "l1", "Area")]); self.run_bridge(True, "--today", "2026-11-14")
        self.e.h.ledgers, _ = lists([("B", "l1", "Area"), ("A", "l9", "Area")]); self.e.h.marks = (2, 3); self.run_bridge(True, "--today", "2026-11-14")
        st = LS._load(state)["Co A"]; self.assertEqual((st["vch"], st["rescan"], st["mst"]), (0, True, 2))
        self.run_bridge(True, "--today", "2026-11-14"); self.assertNotIn("rescan", LS._load(state)["Co A"])

    def test_nightly_run_hands_its_starting_number_to_live_sync(self):
        self.e.h.marks = (1, 77); self.run_bridge(True, "--today", "2026-11-14")
        self.assertEqual(LS._load(os.path.join(self.e.dir, "live_state.json"))["Co A"]["vch"], 77)


if __name__ == "__main__":
    unittest.main()
