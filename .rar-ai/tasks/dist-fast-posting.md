# Task dist-fast-posting — Process approved Distribution collections promptly

- State: Review
- Owner: Nabiad project owner. Implementation: Codex.
- Repository / target: `ruhulaminrevens/nabiad` / `main`
- Branch: `ai/dist-fast-posting`. Base: `4695e10556b1d797438ff3be4369b05be2d7395a`.
- Updated UTC: 2026-11-28
- Scope: Windows Bridge Distribution posting. Existing queue schema and posting authorization apply.
- Acceptance: With the desktop Bridge running, a new approval is picked up by the independent five-second poll even while mirroring. Concurrent posting workers share a lock. Each Journal uses the existing database reservation, exact Tally verification, and approved ledger mapping. Offline and review cases have retry delays.
- Evidence: Python 3.12 on Linux with offscreen Qt. Bridge suite ran 91 tests, with 90 passing and Windows DPAPI skipped. JavaScript and shell syntax, Bridge update manifest, repository version and backup consistency, and performance budget passed.
- Rollout: Windows installer build and live Tally acceptance are pending. No production changes or live vouchers were created during validation. Install only after rollout approval. Expect a verified Journal number in Bridge Activity & Logs and Collection Entry. Roll back by disabling Distribution posting on the designated Bridge PC and reconciling any reserved voucher.
- Handoff: The containing Git commit identifies the implementation and this evidence. Review before releasing Bridge 1.3.1.
