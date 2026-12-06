# PulsoIcon Upstream Parity Audit (NABIAD Smart Finance Suite)

- **Upstream source:** `CityPulso/PulsoIcon-Package`
- **Pinned commit:** `b13f966ab49104e7be6d4392ec8f9c55cc6bc32d`
- **Bundled license:** `assets/pulsoicon/LICENSE` (exact Git blob SHA `19c35a748caeda0ab5092ae08501e9ec008612a0`, 20,040 bytes; ISC + Lucide ISC / Tabler MIT / Simple Icons CC0 notices preserved verbatim)
- **Runtime & registry file:** `src/pulsoicon.js` (43,014 B raw / **10,916 B gzip**)
- **Companion styles:** `src/pulsoicon.css` (0 hardcoded hex colors, 0 `!important`)
- **Semantic slots covered:** **70 icons** (all 63 existing `ICON` keys + fixed missing `alert` & `dash` keys [F-10] + 5 Engineering Command Center keys)

## Honest Runtime Classification

- **Geometry, transform-origin pivots, recipe assignments, durations, delays, amplitudes, and trigger selector:** **70/70 verified exact extraction** from pinned upstream `packages/core/src/icons/*.ts`, `recipes.ts`, `frame.ts`, and `dom.ts`.
- **Animation engine distinction:** Upstream `pulsoicon-core/dom` delegates to the optional npm `motion` library (`import { animate } from "motion"`). Because NABIAD is a zero-build, zero-CDN, CSP-strict static JavaScript PWA, `src/pulsoicon.js` implements a **verified zero-dependency Web Animations API (`Element.animate`) port** of upstream recipes without importing `motion`. We do **not** claim identical `motion`-library spring/runtime parity.
- **SPA Lifecycle Safety:** Uses single `document`-level delegated listeners + `WeakMap<SVGSVGElement, PlayerState>` + transient `activePlayers` `Set` so replacing `#view.innerHTML` across route navigations leaks **zero** event listeners and **zero** detached SVG nodes.
- **Key Motion Behaviors Verified in Chromium (`tests/ui/pulsoicon-test.js`):**
  1. Dual-track `draw` / `drawBack` / `drawOut` timing: `[100ms opacity, 550ms strokeDasharray/strokeDashoffset]`.
  2. `fill: "both"` during active hover/focus to avoid stagger pre-delay flashes and mid-hover snap-back on `spin` icons.
  3. Smooth `250ms ease-out` resting reset for non-`spin` elements and instant `0ms` reset for `spin`.
  4. Finite touch playback on `pointerdown` (`pointerType === "touch"`) with automatic `Promise.allSettled` reset.
  5. Live `prefers-reduced-motion: reduce` + Settings "Reduce motion" toggle (`nabiad:motion-change`) canceling in-flight animations immediately.
  6. Opt-in finite status-driven sync motion (`data-pulso-status="syncing"`, capped cycles, zero perpetual idle loops).
  7. Strict SVG tag & attribute allowlist (no `on*`, no `<script>`, no `<foreignObject>`, no external refs).

## Verified 70-Icon Inventory

| NABIAD Slot | Upstream Key | Upstream Blob SHA | Recipes Used |
|---|---|---|---|
| `alert` | `triangle-alert` | `e00315a18d90ff6fe6e1734b56d0db2af4bb5a50` | `shake(1), grow, pop` |
| `bank` | `landmark` | `9c87f880a29559cd1eb2a77e8543002853d49960` | `grow, drop(2), growX` |
| `bell` | `bell` | `ff0758f8e701c2ba6e7966a29b0f7157575f2901` | `slide(1.5), ring(16)` |
| `book` | `book-open` | `9389cf3305b01ea74e5baf2cc2df53119ebe9d27` | `fade, open` |
| `bot` | `bot` | `96f3559f5e73258c169e372ca0dedf0d415adb59` | `swing(14), wobble(5), fade, blink` |
| `bulb` | `lightbulb` | `b1862ca4f8fae90299c4792782caa3ef920fe0a6` | `flicker, growX` |
| `cal` | `calendar` | `ba3b25f4ceb8fd2476a8cc0a6cffc2730c87387b` | `lift, press(0.05), redraw` |
| `cam` | `camera` | `2fcb19fa2b474a32b93d0c5f9088760fc7643570` | `press(0.06), blink` |
| `card` | `credit-card` | `f75fa9b838e99db72f0a9fcabff8160f780d3177` | `flip` |
| `chart` | `chart-column` | `d9be4b1f5f25c4e839cf40f273c75738985c60bb` | `fade, grow` |
| `check` | `circle-check` | `9011a0768a73f86bca1c377db7a3f39998c26c86` | `press(0.05), draw` |
| `chev` | `chevron-left` | `f79a73e2b4b10a290c39e4380ccebce3f29258d6` | `bounce(2)` |
| `chq` | `receipt-text` | `374fe913843d71e8817ac05ff7fa0c981fd86214` | `growX, jelly(0.05)` |
| `clock` | `clock` | `20590e314352a2b9034761088d6cd1d5b998cd80` | `press(0.04), spin(360)` |
| `coins` | `coins` | `ecab69e82415de31d2697bc5ccbd6ee25627bbd7` | `bounce(1.5), fade, flip` |
| `copy` | `copy` | `247e98ae7a6d8e6cb096d5f9a3b028ab8601319d` | `press(0.05), slide(1.5)` |
| `copyt` | `clipboard-list` | `aa20f708a615594ff18775a7f46c3d607d8cbd01` | `lift, press(0.04), growX, pop` |
| `dash` | `layout-dashboard` | `27a06bfeee1bd1eb0286961d86860886eabec31c` | `grow, growX` |
| `dl` | `download` | `825642bac553566d21a446f340aaf9b3c6f3b7b8` | `bounce(3), press(0.06)` |
| `edit` | `pencil` | `f79dca14997bff1c8bc575caa0e22925d5725f88` | `tilt(12)` |
| `eye` | `eye` | `cbc37a4d264852c1714e08eb8d0a644e18e9d3ad` | `blink, slide(2)` |
| `flag` | `flag` | `b71c6cbf8f97407d717da869cfb00c4377a73db8` | `swing(8)` |
| `gear` | `settings` | `ea42063a239d6fdf69a1df711a4cb553a7393d84` | `spin(180)` |
| `gitBranch` | `git-branch` | `261ba46e73a84d7db3c2f444269c4830b0b9e60b` | `draw, pop` |
| `grid` | `layout-grid` | `e77f8e220b55ba7cdae849ef4e0ac9d46756f1e2` | `pop` |
| `home` | `house` | `c66da92aa1bac85b6ae4507e55e7ead422a55ae6` | `grow, press(0.04)` |
| `img` | `image` | `8c085525b70dec9e1dc19acab9c0257c88b4d671` | `press(0.04), rise(3), draw` |
| `info` | `info` | `511dd54ba18a286ded4d3ff6451ffac1eb7b74f1` | `press(0.05), grow, drop` |
| `ivbox` | `package` | `79a9ae8d3cc2f2633bba97be0ab15c80874d28d1` | `jelly(0.06), grow, fade` |
| `ivcart` | `shopping-cart` | `0f9fc1783beb388e8c8d0d7508f55a07d8a79859` | `slide(1.5), spin(360)` |
| `ivfac` | `factory` | `ed826e2e1c41f4b29c4539a6d40602506f3dce01` | `flicker, press(0.04)` |
| `ivlock` | `lock-keyhole` | `f49b39e98c7bec819d0f7c13b230c209d4e12f7c` | `pop, press(0.04), lift` |
| `ivtruck` | `truck` | `916a7ff909f90eee9fef37a3b7ef2d89fa95ec49` | `slide(1), spin(360)` |
| `key` | `key-round` | `fa864348699c3ebc828ca70a6ade3941d5aeb9d6` | `turn(-25), pop` |
| `layers` | `layers` | `132798738dfa95e303f495ffe4b038fb9f5791cc` | `float(2), float(1), press(0.04)` |
| `ledger` | `notebook-text` | `96c5b5fa747c95e251a45c84399a779a9f830793` | `growX, press(0.04)` |
| `link` | `link` | `b6b23324980351a8e8fc731f7f07a150c2d127c5` | `slide(1.5)` |
| `list` | `list-todo` | `90f86c6b3469978197639e517c1ed50a042d5987` | `growX, draw, press(0.1)` |
| `lock` | `lock` | `54344a87e5599a6ed5cfc4de8cf338ace39d2bf8` | `shake(0.8), lift` |
| `mail` | `mail` | `90de88ecf91d0e5adc74aa12922c34caae1a3518` | `fold, press(0.04)` |
| `map` | `map-pin` | `4d1bb37ff3c76af7ed6ca879e3aea2355f5045d5` | `bounce(2.5), pop` |
| `moon` | `moon` | `35d53a3cfafa9c385498be724f5e4a84566cb4f2` | `swing(20)` |
| `more` | `ellipsis` | `52308d4c09589f337c0651d2baa127af8c27d55c` | `bounce(1.5)` |
| `net` | `network` | `b937fa185debe3f75d90b03734d7153a073c2e36` | `pop, draw, grow` |
| `note` | `banknote` | `e4c387d8e3a58f6df64b570f26f9b7e65303a966` | `flip, spin(-360), fade` |
| `out` | `log-out` | `1f6e09250e0f32d61ed6b68eb52aca1b0668f279` | `shoot(3), press(0.04)` |
| `pause` | `pause` | `5a833240f587123b09db8e59aeaa14f1f1951ffd` | `grow` |
| `phone` | `smartphone` | `c4f4d75f4486f0db6d527e16d26292057140dcf7` | `ring(6), flicker` |
| `pie` | `chart-pie` | `7f24aa2590fa251bcac5cabb4fd73da969b1186a` | `slide(2), spin(-30)` |
| `plus` | `circle-plus` | `c94411e0e7fcd90313e2f96837aa4bb2c17188f6` | `press(0.05), spin(90)` |
| `print` | `printer` | `0aab94853b655f7ae19349d5075937e2722a0a6f` | `press(0.04), slide(2)` |
| `pulse` | `activity` | `fd77033d9a3d1818cc657545ae5810d1ac2c4097` | `redraw` |
| `refresh` | `refresh-cw` | `b911c2eba9ca2ff675bf270904565a3b81283e66` | `spin(360)` |
| `route` | `route` | `49fc751fb3cbcdec3d458415f96a4d04778b23f2` | `pop, draw` |
| `save` | `save` | `1db34372272f0fa9aa681b7556c8cd09cee79d66` | `press(0.06), pulse(0.06), slide(1.5)` |
| `search` | `search` | `707bc8d1df36c06dc47f472dc758a765db34dd77` | `swing(14)` |
| `share` | `share-2` | `8707fde25f85255d5b2f40b8fa223fb60015e98b` | `pop, draw` |
| `shield` | `shield-check` | `37c9312af758a7db1faec64bfd09952ed6f0062d` | `press(0.05), draw` |
| `sliders` | `sliders-horizontal` | `390187011fc14c2e60b9a18a72957e1c09ca5098` | `slide(2)` |
| `sun` | `sun` | `e3c480ae01b4484dc03725d1d55d3a9d7955ca18` | `pulse(0.1), spin(90)` |
| `table` | `table` | `9742e5d4e438b3ed355314a087ff1860f9574f37` | `grow, press(0.04), growX` |
| `tally` | `database` | `09f832cc1afc46061cb58cae7569d561d84860e2` | `float(1.5), press(0.04), float(1)` |
| `terminal` | `terminal` | `08d07de6bfca6aaf8ebd7edcf12f6a92c534fcbf` | `flicker, slide(1.5)` |
| `trash` | `trash` | `bcb0807ba8db932b04e5fef28a461120c20a1272` | `press(0.05), lift(-12)` |
| `trend` | `trending-up` | `d22ec425354a862a9e6e530e18420c7c235ccb73` | `slide(1.5), drawBack` |
| `users` | `users` | `350066f17a06bca676a8c029e569033e3a33d9f1` | `rise(1), slide(1), float(1.5)` |
| `vault` | `vault` | `003dc52a2d0a1dbe75ceb0570b52e5a6029f0a4f` | `press(0.03), pop, spin(180)` |
| `wallet` | `wallet` | `1727eb4603862da4f144965f5d6cf7790db29253` | `slide(1.5), press(0.04)` |
| `x` | `x` | `1ae35d4b52e28daabbfe0ea36aabc9964e8dfb27` | `spin(90)` |
| `xmark` | `circle-x` | `6448771d8933ca74337e45c1785a1d675ecc80e7` | `spin(90), draw` |
