# Button design rule (Nabiad)

Buttons with the same purpose look the same on every page — never a per-page variant.

| Purpose | Look | How |
|---|---|---|
| Save / confirm / primary | gradient | `btn pri` |
| Edit | amber, tinted | `s-edit` |
| View | indigo, tinted | `s-view` |
| Delete | red, tinted | `s-del` (also `bad`, `rdo`) |
| Close / Cancel | slate, tinted | `s-close` |
| Print / Share | teal / green, tinted | `s-print` / `s-share` |
| Add photo / Reminder | sky / violet, tinted | `s-photo` / `s-remind` |

- Roles are applied automatically from the button label (EN + BN) by the "button roles" block in `app.js`;
  force one with `data-role="edit|view|del|close|print|share|save|photo|remind"`.
- Action buttons in a modal stay together in the `.modal-actions` grid (Close sits with the others).
- Icon-only row actions use `iconbtn cpi` + `pri` (view) / `am` (edit) / `rd` (delete), with `title`.
- Colours/tints live only in the "Button role system" section of `style.css`.

## Sizes (v6.218, Milestone 2 U3b)

One look per control type. Sizes come from tokens in `src/style.css` `:root`; phones (≤ 900 px) get the touch sizes.

| Control | Class | Height desktop / phone | Radius | Font |
|---|---|---|---|---|
| Small button | `btn sm` | 32 / 36 px (`--btn-h-sm`) | 10 px (`--btn-r`) | 13 px |
| Button | `btn` | 40 / 44 px (`--btn-h`) | 10 px | 14 px |
| Large button | `btn lg`, `btn big` | 46 / 48 px (`--btn-h-lg`) | 10 px | 15 px |
| Filter chip | `chip`, `sn-chip` | 32 / 36 px (`--chip-h`) | pill | 13 px |
| Segmented tab | `.seg`, `.tabs`, `.pbm` chips | 36 / 40 px (`--seg-h`) | 8 px (`--seg-r`) | 13 px |

- Never write a pixel height or radius on a button; use the tokens. A button that must grow for a two-line label
  uses `min-height: var(--btn-h)` with `height: auto`.
- Kept on purpose: the joined date navigator (`.dnav`, square inner edges), the big two-line bottom bar
  (`.cbar .btn.lg`), and form-row buttons that match their input height (`.dcx-grid`, `--fh`).
- `tests/ui/ui-audit-test.js` counts distinct looks of `.btn`, `.chip`, `.sn-chip`, `.iconbtn` per page (`btnKinds`)
  and fails if a page gains one.
