# Changelog

Each app version bumps `sw.js` and every `?v=` in `index.html`. When a new version reaches `main`,
`.github/workflows/release.yml` publishes a GitHub Release using the matching section below.

## v6.311

**Older Tally years: Admin list and voucher search (Bridge 1.9.3)**

- Admin → Setup & Backup → Older Tally lists every company and year: in the archive, loading, still to load, or live; the voucher count; and whether each ledger closes like Tally on the archive's last day. A year opens its count and amount per voucher type. Until `schema_tally_archive.sql` is applied the page only says that the archive is not switched on.
- Tally Dashboard → Voucher search continues into the archive when the period reaches back there: live vouchers first, then the older ones, one total, marked "Archive", also in Excel.
- Bridge 1.9.3: `archive.py` loads the older years; "Find history in Tally" no longer leaves the dates blank on a real Tally.

## v6.310

**Trial Balance on a phone: readable names**

- The name column was 118 px wide, so "Accounts" broke into "Account / s" and the ledger count "(1)" stood in three lines. It is now 172 px, words and counts stay whole, and open groups are indented less. The Dr and Cr of the Grand Total stand in two lines there, so the Opening amounts fit beside the names. Wider screens are unchanged.
- `mis-dashboard-test.js` opens every group on a phone and fails if a word in the name column breaks. No database change.

## v6.309

**Ready for older Tally years: year lists follow the data, and the Bridge can find each company's Books beginning date**

- P&L and every period bar (Cheque register, Cash reports, Audit, Inventory) listed years from 2023 only. They now start at the first year the Tally mirror holds, taken from the Group P&L answer (earliest first voucher of any company) and remembered on the device. Until older years are loaded nothing changes: the list still starts at 2023.
- The Tally page's "what the app has" list says "since" that first year instead of a fixed 2023.
- Bridge 1.9.2: Company Manager -> "Find history in Tally" (or `py nightly_sync.py --discover`). Read-only: for every company open in Tally it reads the Books beginning and financial-year dates and saves a CSV report next to the Bridge with the years that are in Tally but not in the app, companies with the same Tally GUID, and companies whose names differ only by a year. No amounts, nothing uploaded, no setting changed.
- No database change. No Tally history is loaded by this release.

## v6.308

**Sharper logo, verification box in the middle**

- The green N and the NABIAD wordmark are redrawn from the owner's original picture with fewer, smoother curves. The N sits on a 40 x 33 grid, so its straight edges fall on whole pixels at the sizes the app uses (40, 80, 120 px). On a tall window the log in page shows it at 120 px.
- Two-step verification, 2FA setup, start-up error and Sales verification cards stood in the left column of an old two-column layout on wide screens. They are now in the middle at every width; `mfa-gate-test.js` checks it.
- On phones these cards no longer touch the screen edges, and Verify is the wide button. "Smart Finance Suite" in the sidebar is no longer cut off.
- App icon files are unchanged. No database change.

## v6.307

**Registration: a new person asks for a login, the Admin approves**

- Log in screen: the Register tab sends name, office email and mobile number. No password is asked for, and the answer never says whether an email is already known.
- Admin -> Users lists the open requests. Approve opens the New user form, filled in, to choose the role and password; Reject closes the request. The bell, the Admin menu and "Needs attention" show how many are waiting.
- The language switch left the top bar and the name and log out card left the sidebar: the menu behind the user's picture has both. The theme button is only in the top bar, now on phones too.
- Buttons no longer lift on hover: with the pointer on the lower edge they trembled without end.
- Database: `schema_account_requests.sql` (order 64). A signed-out visitor can only add a request (10 an hour, 30 a day; a known email counts the same); reading and deciding is for the Admin. Supabase's own public sign-up stays off. Without the migration the form says that registration is not switched on yet.

## v6.306

**New look for the whole app: colours, fonts, start-up and log in screens, smoother motion**

- `src/look.css` (loaded last) is now the one home of the colour, font, radius and shadow tokens: the owner's Magenta Dream palette for light and dark. Links, focus and tints are blue, so nothing clickable looks like a red Debit figure; rose appears in the gradient only.
- Fonts: Plus Jakarta Sans for English headings and big figures, Inter for text, Hind Siliguri for Bangla. Hind Siliguri's Bangla digits differ in width, so ০-৯ now come from a 4 KB subset of Noto Sans Bengali (`assets/fonts/bn-digits.woff2`, SIL OFL 1.1) and amounts line up.
- Logo: the green N without a box, with the NABIAD wordmark (white in dark mode). New app icon.
- Start-up screen from the first paint (`index.html`), new log in screen, page-shaped waiting picture, dialogs with a plain header and a short exit, messages at the top right, a sliding pill on the sidebar and tabs. All off with reduced motion.
- Top bar: the ADMIN badge is now the user's picture. It opens a menu with theme, language, the Settings sections, Admin, What's new, Install app, Lock now and Log out. On phones the language switch moved into this menu. The Settings link left the sidebar, because this menu opens it.
- App icons have new file names (`assets/icons/nabiad-n*`), so installed apps on phones and computers notice the change. The title bar of the installed app follows the page: white in light, dark in dark mode.
- README: new pictures, modules and design rules.
- Admin -> Brand: "NABIAD Magenta" is the built-in look; the earlier colours stay as "Classic Indigo".
- No database change.

## v6.305

**Tally changes reach an open page by themselves; a company renamed in Tally is renamed everywhere (Bridge 1.9.1)**

- An open Tally page (Business status, Profit & Loss, ROI, ratios, balance flow, Trial Balance, Balance Sheet, party ledgers, Tally Dashboard, Group Finance on the Dashboard) asks every 20 seconds, with one tiny read, when the last change came from Tally. Only when that moved are the page's own figures read again in the background, and the page is redrawn in place. It waits while somebody is typing, choosing or has a window open.
- A company renamed in Tally keeps its first name as the key in the database, the posting and saved filters, and is shown with its new name in the app, the exports and the Bridge.
- Bridge 1.9.1: names that differ only in capital letters are one company, so Cash & Bank is no longer read and kept twice; a renamed company is recognised by its Tally GUID and carries on; a company somebody is working in is asked every 5 seconds for two minutes; the Overview shows the live sync time and Settings shows how much of the last hour Tally was busy with it.
- Database: `schema_tally_company_names.sql` (order 62, names and the live mark) and `schema_tally_one_cash_bank.sql` (order 63, one-off removal of the second Cash & Bank copy, after the Bridge update). Without them the app works as before.

## v6.304

**Admin page: full-width section bar, an overview that says what to do, readable activity**

- The left-hand menu became one full-width bar (icons above short names on a phone), so every section uses the whole width. The second header, its status chips and the destination cards are gone: the same counts were shown up to four times.
- The overview has six tiles that open their page, a "Needs attention" list with a button per open item (incomplete accounts, late bank closing or Cash Book, backup, users without 2FA, unused sign-ins), the team with last sign-in and 2FA, and recent activity. A check whose data did not load is left out, not shown as fine.
- Audit entries use plain table names, dd-mm-yyyy dates and no repeated words, in the overview, the log and the recent deletions. Exports keep the original reference.
- Sub-pages and their action share one row; backup and status tiles fill their rows. No database change.

## v6.303

**Settings page: one profile card, full-width section bar, equal cards**

- The profile card holds photo, name and five states (connection, sync, notifications, 2-step verification, auto-lock); each state opens its section. The same facts are no longer repeated in App & data, and the photo is shown once.
- The section bar fills the row (icons above the names on a phone). Appearance and Alerts, Security and App & data stand side by side at the same height, so no empty space is left; one column below 1180 px.
- Choices with two or three options are visible as buttons (radio groups) instead of lists. The password moved to Security, push notifications to Alerts, What's new and Lock now to the page header. Every setting keeps its id and its behaviour. No database change.

## v6.302

**Dashboard: totals at the bottom of both lists, and the name of the place in the weather window**

- ASM-wise closing: the Total row comes after the "Show more" button. Pending delivery has the same total row (amount and cartons) and a note on the red days, and the two totals sit on one line while the lists are closed.
- Weather window: area and city instead of "Your location". The name comes from OpenStreetMap (`nominatim.openstreetmap.org`, ODbL, credited in the window). It is asked only when the window opens, receives only the place cut to two decimals (about 1 km) and the language, and is kept on the device, so the same place is not asked again. Without an answer the old text stays. The content security policy now allows `connect-src https://nominatim.openstreetmap.org`. No database change.

## v6.301

**Dashboard menu bar: full width, icons, no second search box**

- The section bar inside the Dashboard (Overview, Group, Trends, Banks & cheques, Action & system) shares the whole row equally and has icons. The search box in it opened the same window as the one in the top bar, so it is removed.
- On a phone the icon sits above the name, so all five fit without sliding. No database change.

## v6.299

**New Dashboard top panel, light hover everywhere, no duplicate book in the Tally explorers, no empty scroll space**

- Dashboard top panel redesigned as one card: greeting, date and the four work buttons beside total funds (bank and cash amounts, date of the closing), then one row for today's work and the attention line. The repeated task list and the "Live" labels are gone, and the "n of m done" figure is counted from the ticks shown.
- New in that panel: a running clock with AM/PM beside the greeting, the Bangla date (Bangladesh calendar) after the English one, a weather tile (see below); delivery, collection, cheques and net cash of today, each with the last earlier day that has an entry (cash: money in and out); the estimated collection by month end (this month's collection per working day so far, Fridays left out, times the working days of the month; shown from the fifth working day) with its share of last month's total; and a link to the first unfinished task. The Dashboard tiles that said "Today" now show all of last month and the change since the last cash closing. `dash.js` budget raised to 11,000 B.
- Weather tile (`src/weather.js`, new): animated picture and temperature in °C from MET Norway (`api.met.no`, CC BY 4.0, credited in the details window with humidity, wind and the next hours); refreshed every 30 minutes. The browser asks for the location once; only the place cut to two decimals (about 1 km) is sent. Without it the tile shows Dhaka and says so. The content security policy now allows `connect-src https://api.met.no`.
- Hover: the app-wide link rule drew a 3 px ring around every link, which looked like a thick border on cards and chips. No hover rule draws a ring any more; `polish-test.js` checks the stylesheets and the Dashboard chips.
- Ledger Explorer and Voucher Explorer: with all companies chosen, the second copy of a book that the Bridge sends twice is left out of the rows, the count, the pages and the Excel file (`tdNoCopy`). Choosing a company works as before.
- The page now ends where the app shell ends, so nothing outside it can add empty scroll space and carry the sidebar away.
- The robot parked over the sidebar moves to the nearest free gap instead of covering a menu row. Its saved place is unchanged.
- "Rows" box in the Tally tables: the arrow no longer covers the number. No database change.

## v6.298

**Dashboard: organised KPIs, Distribution delivery vs collection, compact Action & system**

- KPI board in two labelled rows. Money & cheques: bank balance, usable, cash closing, cheques this month. Distribution this month: delivery, collection, pending delivery, market due, each against last month. A saved bank or cash closing shows how old it is. The two coloured rows that repeated the same figures are gone.
- Trends: Distribution delivery vs collection (7 days, 6 months, 12 months), orders waiting for delivery (oldest first) and the closing of every ASM with its percent of last month's closing. Dues use the same rows as the "Order vs Delivery" page (`ovdRows`). The bank and cash trend cards show only when there is something to draw.
- Pending work, backup and Tally Bridge status sit in one compact card, in place of the latest cheque list; only a late or failed company is named, the rest open on demand.
- New `src/dash.js` and `tests/unit/dash-dist-test.js`. No database change.

## v6.297

**Correct figures on Ratio Analysis, Balance Flow, Balance Sheet and Trial Balance**

- Ledgers in the user's own Tally sub-groups are found under Tally's nearest standard group by walking `tally_groups`. Before, only ledgers directly under Sundry Debtors, Bank Accounts or Sundry Creditors counted, so dues, bank balance and every ratio built on them were far too low. If the group list cannot be read the page shows an error, never a zero.
- Profit of one company comes from its own ledger movement, exact to the day; `group_pl` always gives whole months. Stock is used only on month ends. Ratios that need a missing stock stay empty and say why.
- Books that start inside the period open with the stock their ledger openings leave out. Opening stock, earlier profit and this period's profit are separate lines instead of a "difference".
- Ratio Analysis: earlier-period column, plain-word summary, the rule of thumb behind each status, the part owed by the group's own companies, and a company comparison in the combined view.
- Default period "To last month end". Balance Flow shows why cash changed. No database change.

## v6.296

**Company ROI, redesigned**

- KPI tiles: all eight keep their full names (the small trend lines went in v6.294).
- New "ROI at a glance": profit ÷ average investment, what interest takes, and the last three months against the three before.
- One wide month chart with seven figures to choose from (ROI, net profit, sales, investment, dues, debtor days, stock), with highest, lowest, average and change under it. A month still opens on its own when tapped.
- New cards: where the investment is (dues, stock, the rest), what drives the ROI (margin × turnover, interest cover), and customer dues (highest, lowest, change, what collecting 10 days sooner brings in).
- "How the ROI is worked out" sits in two halves across the full width. The A4 sheet, the shared picture and Excel carry the new sections too.
- No change to the ROI formula and no database change.

## v6.294

**Business status section, Boss Reporting Suite & Company ROI polish**

- Added a dedicated collapsible **Business status** section in the sidebar (like Cheque and Bank) bringing all executive financial reports together: Business Overview (`#/boss`), Profit & Loss (`#/pl`), Company ROI (`#/roi`, kept Admin-only until verified against Tally), Ratio Analysis (`#/ratios`), Balance Flow (`#/bflow` with Cash Flow and Fund Flow tabs), Trial Balance (`#/tbal`) and Balance Sheet (`#/bsheet`).
- Built all four new read-only reports on top of the existing applied Tally mirror RPCs (`tally_ledger_balances`, `group_pl`, `tally_ledger_book`) with zero new SQL migrations: expandable Tally group → sub-group → ledger drill-down, voucher book modal on ledger click, transparent pending-stock notices, and Excel / Print A4 / Share exports.
- Polished Company ROI (`#/roi`): removed mini sparklines from the 8 KPI tiles, preserved full untruncated tile labels and company names, and reorganized the bottom three sections into a spacious full-width breakdown card above two wide equal-height monthly charts.
- Added unit tests (`tests/unit/boss-reports-test.js`) verifying Trial Balance, Balance Sheet, Cash Flow, Fund Flow, Ratio Analysis and DEMO double-entry identities, and updated UI regression tests (`tests/ui/boss-page-test.js`, `tests/ui/mis-dashboard-test.js`).

## v6.293

**Bank Branch Master: Islami Bank Kawranbazar Branch**

- Added the verified Kawranbazar Branch, Dhaka (routing 125262536, SWIFT IBBLBDDH222, branch code 222) and search aliases Kawran Bazar, Karwan Bazar and Kawranbazar.
- Deduplicated suggestions and retained manual branch entry. Selection fills only missing routing/SWIFT; correction of existing values remains explicit.
- Added focused unit and browser regression tests. No database migration or account data changes.

## v6.292

**Cards line up and no amount is cut off**

- Business status, Profit & Loss, Company ROI and Tally Dashboard: the KPI tiles always fill their rows. v6.290 left 5+1 and 5+3 on a laptop; now six tiles sit 3+3 (one row on a wide screen) and eight sit 4+4 (one row on a very wide screen).
- Distribution Orders and Niramoy Delivery: the three totals use the free space beside the date, so the "All open orders" amount and the labels show in full.
- Bank Summary: the account figures sit two to a row in the narrow side panel, so the Closing amount shows in full.
- Dark theme: the total row of a report sheet (Bank Summary, Status & Report and the others) is readable again; it keeps its light paper colour like the rest of the sheet.
- Tally Dashboard: the dates under the daily activity chart no longer overlap, and all 30 days fit.
- "What's new" in the app lists v6.290 to v6.292 (it had stopped at v6.289).
- `tests/ui/mis-dashboard-test.js` checks all of this (tile rows at 820, 1180, 1366, 1600 and 1920 px).

## v6.291

**Fixes for v6.290: no giant icon on Profit & Loss, no light ring in the sidebar**

- Profit & Loss: the info icon in the line "Tap a head to see it by company, Tally group and ledger" had no size of its own, so on a wide screen it filled the whole statement card. It is now 15 px. A safety net in `polish.css` keeps any icon that has no size rule from growing past 48 px.
- `tests/ui/mis-dashboard-test.js` now measures every visible icon on Profit & Loss (with rows opened), Business status, Company ROI, Tally Dashboard and phone P&L with that safety net switched off, and fails on any icon over 40 px.
- The UI smoke test now does the same check on every page, for every role, width, theme and language, and CI keeps a full-page screenshot of every page (Admin, phone and desktop, light, English) for review.

**Sidebar: no light ring around a hovered item**

- The app-wide link hover from v6.288 also drew a 3 px light ring outside the link. In the sidebar that ring reached the scrollbar (seen on "Accounts" under More). Menu rows now show only their own tint on hover, focus and press; the active row's shadow falls downwards, not sideways.
- `tests/ui/mis-dashboard-test.js` now counts any ring or outline around a hovered row when it measures the gap to the scrollbar.

## v6.290

**MIS dashboards: one tile size, no empty space, and every P&L head opens down to the ledger**

- Profit & Loss statement: Sales, Direct incomes, Opening and Closing stock, Purchase, Direct and Indirect expenses, Indirect incomes and own expense groups open with one tap. All companies: first the companies, then a company's Tally groups, then a group's ledgers (12 largest, "show more" for the rest). One company: straight to its Tally groups. Each line has the amount, its share of sales and, with a comparison, the earlier figure and the change. If the ledgers do not add up to the statement line, the difference is shown on its own line. Read-only, from `tally_ledger_balances` (the Parties page function, already applied); the grouping follows the same rule as `group_pl`. Stock has no group or item breakdown yet (the Bridge sends only the month-end total); the page says so.
- The Sales, Purchase and Total expenses tiles open those heads in the statement. On Business status, the Sales, Gross, Net, Total expenses and Margin tiles open the same months on Profit & Loss with that head open (month, quarter and year views).
- One KPI tile on Business status, Profit & Loss, Company ROI and Tally Dashboard: label, figure, then change and note on one line; the trend line top right. Tiles are about 100 px tall (were about 140), fill the row (all eight ROI tiles in one row on a wide screen) and are two to a row on a phone. Tally Dashboard notes stop at two lines.
- No empty space beside a shorter card: on Business status the chart and the attention list are equally tall (the list scrolls inside), on Company ROI the sum and both month charts sit side by side, equally tall. A ROI month column opens that month.
- Sidebar: a hovered or focused item stays inside the menu, 6 px clear of the scrollbar, and no longer slides sideways; the scrollbar keeps its own lane.
- Tally Dashboard Overview with a filter (for example All companies + Physical Stock + This month) stopped with "statement timeout". New `database/migrations/schema_tally_overview_fast.sql` (manifest order 61, not applied by this merge): the lifetime counts come from the 10-minute snapshot instead of being counted again on every call, plus two partial indexes. Same result fields; 16 times faster on a 1.5 million voucher test. Until it is applied, the page says what to do and offers Retry.

## v6.289

**One Cash & Bank in every company list, and values on the bars**

- `NABIAD-CASH & BANK` (capitals) is the same Tally book as `Nabiad-Cash & Bank`, read twice by the Bridge. It is no longer shown in Group Finance, Profit & Loss, Business status, Company ROI, Parties, the Dashboard's Bridge status or the Tally company pickers. It was never in a total, so no total changes. A saved filter on it falls back to the default. The Admin's technical Tally tables keep it, marked "same book, sent twice".
- Month and day charts write the value on each bar, with two decimals and the unit on the number: 0.00%, 0.00L, 0.00Cr. On a phone the chart is one line per month with the value at the end of the bar. On a wide screen the bars stand upright; with two series the second value is under the month. 
- One number rule for the whole app: short money is `0.00L` / `0.00Cr` (no space, same in Bangla and English); under one lakh the full amount is written, a percentage is `0.00%`. Full amounts in tables are unchanged. Progress meters (to-do, cheque completeness, photo reading, reconcile) stay whole.
- Debit is red and credit is green wherever they are shown: Parties and ledger statements, Sales group summary, Tally Dashboard, bank history, their PDF and print sheets. In Excel the Debit and Credit columns are coloured and a signed balance reads `1,234.00 Dr` or `1,234.00 Cr`; the cells stay real numbers. Credit is "1,234 Cr" in green after a space, crore is joined to its number (`1.23Cr`).
- The Dashboard's 14-day cash and 7-day collection charts are drawn the same way and follow the theme colours.

## v6.288

**One polish pass over the whole app: hover, headers, side gaps and paper margins**

- New `src/polish.css`, loaded last. Links and names get a soft tint on hover or tap instead of an underline, everywhere.
- Page headers: on phones every action sits in one row (icon above the label from four actions up); on tablets the actions stay beside the title.
- Period bars, filters, status chips and the Collection Entry week strip use the row they have instead of wrapping beside empty space.
- Wide tables (Business status, Profit & Loss): the first column stays flush with the edge, so nothing shows to its left while scrolling, and the hovered row is tinted as one piece.
- Smaller side gaps on phones and large screens. Print margin 6 mm (was 8). PDF pages always fill the page width; a full page used to be shrunk to about 90%. Printing from a phone no longer shrinks the sheet.
- `group_pulse` (order 59) recorded as applied.

## v6.287

**Every Tally Bridge company in the app, and company ROI**

- `GRP_CO` now lists all 18 companies the Bridge sends, in four groups: treasury, trading and distribution, factories, separate books. The pickers in Profit & Loss, Business status and ROI and the Group Finance card use the groups.
- CM Factory, RM Factory, Sub-Contact Cosmetics and EZ Trade Link are new and count in the combined figures (14 companies). The last three have books that start in late 2026, so an earlier period counts as zero, not as missing.
- The second copy of Cash & Bank, Dragon Mart, NZ Corporation and the personal book can be opened on their own and are never added to a total.
- A company that is not in the list yet is still named under the Group Finance cards.

- New page "কোম্পানির ROI" (More, Group Finance card, Tally Dashboard) for the Admin only, until the figures are matched with Tally: average investment, net profit, ROI after and before interest, debtor days, customer dues, stock and sales. One month, several months or any dates; one company, month by month, or companies side by side; Excel, Print A4 and Share.
- Investment = net balance of all group ledgers + accumulated profit, average of the month ends. The page shows the sum line by line, for the period and as a yearly rate.
- Only closed months (with a closing stock) count for profit and ROI. An open month is named, never shown as zero.
- Chawkbazar is set up first. Other companies say "Ledger যাচাই বাকি" until the owner confirms their ledgers. The Admin keeps the ledger list on the page; a listed ledger that is renamed in Tally is reported.
- Needs `database/migrations/schema_group_roi.sql` (manifest order 58): one small table and two functions, no change to existing data. Until it is applied the page says so.

## v6.286

**RAR-AI bot: RAR-AI gets the chat's context, never a figure**

- When the bot cannot answer and the user has agreed to ask RAR-AI, it now also sends the last lines of the chat that hold no number, amount, date or address, the user's role and what this app and its pages are. So a follow-up like "ওটা কোথায় রাখব?" makes sense to RAR-AI.
- The Edge Function `rar-ai-ask` reads the role from the database, drops any of those lines with an amount, a number, an address or a Distribution party's name, and sends at most 6 lines and 20 facts. A question with any of them still stays in the app.
- The Edge Function is not deployed by this merge; until it is, the old function ignores the extra lines.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.285

**Business status: one summary page for the Boss (Boss and Admin)**

- New page `src/boss.js`: one bar for the period (day, week, month, quarter, year), the comparison (previous period or same time last year) and the company. Key figures, 12-month sales, what needs attention, a table of every company and the state of every section.
- Whole months use the same functions as Profit & Loss, so both pages show the same profit. A running quarter or year counts closed months only. The page says when a profit is an estimate because a stock figure is missing.
- Snapshot (PNG), PDF, Excel, Print and Share.
- New read-only database function `group_pulse` (`schema_group_pulse.sql`, order 59) for days, weeks, the running month and customer dues. Without it the page still works for closed months.

## v6.284

**Group Finance: combined totals count each company once**

- The combined sales, purchase and expense add only the approved list of 10 group companies. Before, every company the Bridge synced was added, so a second copy of Cash & Bank was counted twice and companies outside the group were included.
- Companies that sync but are not counted are named under the cards.
- The Cash & Bank and Bhulta Gausia patterns now fit exactly one Tally company each. Profit & Loss uses the same list. No database change.

## v6.282

**RAR-AI bot: a clear button in the header, a shorter greeting, voice panel always in view**

- A clear button (↻) in the chat's header, before ✕. It asks first; the chat is deleted only after the press on "মুছে দিন", the same as writing "chat clear করুন".
- The greeting no longer says "আমি RAR-AI"; it says "আমি আপনার নিজের assistant।".
- In voice mode the panel moves above or below the robot when there is no room beside it, so the robot never covers "Chat দেখুন", "বাংলা → EN" or "Voice বন্ধ". The same rule places the chat and the tip.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.281

**RAR-AI bot: understands more everyday questions**

- Bangla in English letters ("ajker collection koto"), small typing mistakes, small talk, sums and dates, comparisons between periods, the largest and the missing parties, and how-to questions about the work.
- When it finds no answer it offers two questions it can answer.
- New file `src/rarbot-talk.js`, loaded just before `src/rarbot.js` for office users only. Rules only: no AI model, no database change, and no new data leaves the app.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.280

**RAR-AI bot: "say it now", clear the chat**

- "ekon bolen", "আবার বলো" and the like answer the last question again.
- "chat clear koren" / "চ্যাট মুছে দাও" offers to delete the user's own chat; it is deleted only after a press on "মুছে দিন" and cannot be brought back. Needs no database change: the table already allows a user to delete their own rows.
- The question before the first use of RAR-AI now says that later questions the bot cannot answer may go straight to an outside AI.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.279

**RAR-AI bot: names what needs a look**

- The greeting lists the items that need a look (three at most, then a count) instead of only saying how many there are.
- "কোন দুইটা বিষয়?", "kon dui ta bisoy?", "kon gulo?" and "which two things?" after such a message get the items from the app's own data; the question is not sent to RAR-AI.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.278

**RAR-AI bot: short notices**

- The microphone, AI and "I do not know" texts are one or two short lines. The list of what the bot can do now comes only when asked ("সাহায্য").
- The bot says so when RAR-AI is not switched on for the user yet, instead of "I do not know".
- Voice mode keeps the words already shown when the phone ends without a final result; a site that turns the microphone off is named as the reason.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.277

**RAR-AI bot: asks RAR-AI what its own rules cannot answer**

- New Edge Function `rar-ai-ask` (`supabase/functions/`): checks the session, 2FA and role, keeps amounts, numbers and party names in, holds the RAR-AI key and sends only the question. Not deployed by a merge; without it the bot answers as before. Steps: `docs/guides/rar-ai-ask.md`.
- The first time, the bot asks before a question goes to an AI. The note an answer came from is shown under it.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.276

**RAR-AI bot: answers in Bangla, more room for messages**

- Answers are in Bangla, with the usual English terms, whatever language the question or the app's menu is in. Asked in words ("English-এ বলো", "answer in English"), the bot answers in English until Bangla is asked for. Kept for each user on the device.
- The header and the dock with the text box are as wide as the chat window and lower (about 45 px more room for messages). Smaller suggestions, text box and message text; amounts are coloured.
- The minimise button is gone and the close button is a light red X. Voice mode starts with a tap on the mic of the empty text box; holding it still dictates.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`; comments on their own lines now stay in that source.

## v6.275

**RAR-AI bot: liquid glass chat, no ring round the robot**

- The header and the dock with the text box are two slabs of 3D glass; the messages scroll on under them. Plain surfaces where the browser has no blur or the user asks for less transparency.
- The text box has a one pixel border, also while typing (it was a thick outline).
- The blue ring round the robot is gone. With the keyboard, the focused robot is slightly bigger instead.
- Built from `ruhulaminrevens/RAR-AI` `integrations/bot`.

## v6.274

**RAR-AI bot: built from the RAR-AI repository**

- The bot's source, and its look shared with nabiad.com's bot (robot, faces, colour choice, chat screen), now live in `ruhulaminrevens/RAR-AI` under `integrations/bot`. `src/rarbot.js` here is the built copy; edit it there.
- A press on the bot's face in the header now changes its expression.
- Amounts written as "500 টাকা" are now bold too, like ৳ amounts.

## v6.273

**RAR-AI bot: one welcome a day**

- The full welcome was added to the chat at every new sign-in or app start, so the same lines piled up. It now comes once a day for each user, on whichever device the chat is opened first. Opening the bot again the same day goes on with the chat as it is.

## v6.272

**RAR-AI bot: a chat that reads like phone messages**

- Coloured bubbles with a tail, smaller text, messages of one sender kept together, and one time line after a pause of ten minutes instead of a time under every message. Amounts are bold and list lines are indented. The header shows the bot's face.
- A new message moves in, three dots show while an answer is worked out, and the list scrolls smoothly. A long answer is shown from its first line. An arrow brings you back to the last message. All still with reduced motion.
- Fixed: on a PC the suggested questions could not be moved with a mouse. Drag them, turn the wheel, or use the arrows.

## v6.271

**RAR-AI bot: facial expressions and your own colour**

- 16 faces drawn on the bot's screen. They follow what it does (thinking, listening, dragged, asleep after three quiet minutes) and what it answers (loving after thanks, worried when something needs attention, confused when it does not know, excited when a reminder is saved, angry when poked again and again). "Show an angry face" works too. Nothing extra is stored in the chat.
- Settings, Appearance: nine colours and a free colour picker for the bot, for Admin, Boss and Staff. The choice belongs to the signed-in user and stays on the device. The screen is darkened when needed so the eyes stay readable.
- With reduced motion the faces still change, without animation.

## v6.270

**RAR-AI bot: Cash Book answers, month names, plans become reminders**

- Cash questions: working days without a Cash Book, drafts not closed, and the dates when the counted cash is short or over, with the amount. Same sum as the Cash Review page. Days without receipt or payment lines are listed as "cannot be checked", not as a difference.
- A month by name ("নভেম্বর মাসে", "in November") now means that month, for every subject.
- "I will update the collection in the afternoon" is understood as a plan: the bot agrees and drafts a reminder, saved only on Approve.
- Fixed: turning on "reduce motion" on the phone or PC could let an icon that was already moving finish its animation.
- Before the first entry of the day the greeting shows yesterday's approved collection, not "৳ 0".

## v6.269

**RAR-AI bot: hold Send to talk, deposits by bank, clearer answers**

- Hold the **Send** button and speak: the words are written into the box. Let go and the mic stops; the text stays to be checked, and a tap sends it. Speech is never sent by itself. The button shows a mic while the box is empty.
- "Which bank got how much deposit?" lists the collection deposits by account. On Collection Entry a question without a date is about the day the page shows.
- A bank balance says which closing it comes from, and says so when no later closing is saved.
- A follow-up such as "only 11.12.2026" keeps the subject of the question before it.
- "Make a to-do list" gives a numbered list: due reminders, today's later reminders, then alerts.
- Fixed: one answer could mix Bangla and English (also alerts on the English interface).

## v6.268

**RAR-AI bot (beta) for Admin, Boss and Staff**

- A draggable robot: press for a small chat, minimise the chat for voice mode; every spoken line is written into the chat. It greets the signed-in user by name.
- Rule-based answers from the app's own data (bank closing, cheques, collections, reminders, alerts, the open page), with the user's own access. No AI model is connected and no figures leave the app. Voice typing uses the browser's speech service, which may send the audio to the browser maker.
- The only thing it can save is a reminder for the user, after a press on **Approve**.
- Each person's chat is stored in `bot_messages` and can be read only by that person; the Admin does not see it in the app. It is left out of the Full Data export.
- Database: `database/migrations/schema_bot_chat.sql` (order 57). Until it is applied the bot does not show and nothing else changes. Not shown to sales logins or in "view as user".

## v6.266

**Party requests: the office adds, edits and deletes parties there, and an approved party's ledger is made in Tally by itself**

- **New party** button on Collection → Party requests (Admin / Staff). The same smart form as the sales popup (business name, address, proprietor, phone, ledger name filled from name + address, Under group). **Save as Pending** keeps it for later; **Save & approve** makes the app party at once and queues the ledger, and the Bridge (1.8.0 or later, already on the Tally PC) creates it in *Nabiad Distribution Ltd.* within about a minute. A ledger that Tally already has is linked, never made twice.
- **Pending** rows: Edit, Approve, Reject, and now **Delete**. **Rejected** rows: **Edit and send again** (saved as a new Pending request; the rejected one is removed) and Delete. Approved rows stay locked as before (Send again on a Tally failure).
- After an approval the page **follows the Tally state by itself** (every 8 s while a ledger waits, only on this page) and shows a toast when the ledger is ready or failed.
- The office group list shows only **Sundry Debtors and its sub-groups**, as an indented tree (all groups if that branch is missing).
- No database change, no Bridge change: the rules in `schema_party_requests.sql` (54) already allow Admin / Staff to add, edit and delete Pending requests.

## v6.265

**New party collections post to Tally by themselves; a collection stuck in "Review needed" can be mapped, edited and deleted (Bridge 1.8.2, migration 56)**

- **Cause** (2026-12-20, a new party made on the Parties page): the Bridge knew a party's Distribution ledger only from `distribution_party_ledgers` in `config.json` on the Tally PC. A party made on the Parties page, or a New party request whose ledger was already in Tally, never got a line there, so its approved collection stopped with "A distinct Distribution party ledger mapping is required". In the app that row could not be edited (refused as "being sent to Tally" although nothing was sent), the cancelled copy had no Delete button, and approving it again kept the first approval's snapshot, so the Bridge could never reserve it.
- **Bridge 1.8.2**: when a party is not in `config.json`, the Bridge asks the app (`distribution_party_ledger_for`): the Admin's choice, else the one *Nabiad Distribution Ltd.* ledger with exactly the party's name (case and outer spaces ignored; never a guess between two). `config.json` still comes first, and the ledger is still checked in TallyPrime before anything is sent.
- **Map ledger** (Admin): a collection in review for the ledger mapping has a **Map ledger** button. Pick the party's ledger (the same-name ledger is filled in); Save clears the reason and the Bridge tries again within a minute. One ledger cannot be mapped to two parties.
- A collection **never sent to Tally** (waiting, in review, or pending / cancelled again) can be **edited**, and **deleted** once cancelled. Its posting snapshot follows the edit, and approving it again replaces the old snapshot and review reason. Posted rows keep every rule they had (Admin edit → Tally update approval; Cancel → Tally cancel).
- Pending or cancelled rows that were never sent no longer show a "Tally · Review needed" chip.
- Database: `database/migrations/schema_distribution_party_ledger_map.sql` (order 56). Run it in the SQL Editor after the merge, backup first. Until it runs the app works as before and Map ledger says the database update is needed.

## v6.264

**Apple-style smooth scrolling and screen transitions across the whole app**

- New `src/motion.js` + `src/motion.css` (loaded on every page; 2.8 KB + 1.3 KB gz, budgeted).
- **Page change**: the new page jumps to the top at once (before, a long page smooth-scrolled back up after the new page loaded), then its parts rise in one after another (opacity + transform only, about half a second).
- **Scroll reveal**: cards below the first screen fade and rise in as they come into view, like apple.com. Only on page open, never on a data refresh. Printing and picture / PDF export show everything at once.
- **Smooth mouse wheel** on desktop: a mouse wheel's big steps glide like a trackpad. Trackpads, touch, keyboard, inner scroll areas (tables, lists, sidebar, dialogs) keep the browser's own scrolling.
- **Polish**: soft shadow under the glass top bar while scrolled; dialogs, command palette and phone sheets open with a soft spring; theme switch spreads in a circle from the button (View Transitions, where supported).
- All of it is off with the device's Reduce motion or Settings → Motion & animations → Reduced motion. No database change, no change to numbers or posting.

## v6.263

**My parties: Tally group view (Group → party ledger with opening, debit, credit, closing) and New party as a tab**

- **My parties** opens on a new **Tally groups** tab, laid out like Tally's Group Summary: the login's Party groups and their sub-groups (SM → ASM / RSM / SO) with the party ledgers under them, and for each line **Opening | Debit | Credit | Closing** (Dr / Cr). Totals roll up to every group and a grand total. Default period: this month, 1st to today; the Prev / month / Next navigator changes it.
- Every group row opens and closes with a tap (remembered on this device); **Expand all** / **Collapse all**; search finds a group or a party and opens its groups; "Zero ledgers" shows ledgers with no balance and no movement (hidden by default, like Tally). Tapping a party opens its ledger with every voucher.
- **PDF** and **Excel** export exactly what is open on screen (expand all first for every ledger).
- The old list is the **Party list** tab (KPI cards, filters, sort as in v6.262). **New party** (request form and my requests) moved into My parties as the third tab; the separate sidebar link is gone and the old `#/snparty` link opens that tab.
- Same numbers as My ledgers / the Admin's Parties page (`sales_ledger_balances`); the group tree comes from `party_request_groups`. No database change.

## v6.262

**Sales pages polish: Prev / period / Next navigator, foldable Sales home sections, My parties filters, gaps between sections**

- **Gap between sections**: two cards placed one after another on a page now always have a 14 px gap (Ruhul: no part may touch the next). Fixes Sales home, and any other page that stacked cards without a margin. Inside the Order, Collection entry and New party lists the KPI cards no longer touch the table below, and the New party form's first section has the same gap under its header as the other forms.
- **Sales home**: every section (This month, Orders summary, Delivery status, Latest delivered, Order movement, By ASM, Top parties) has a **Hide / Show** button; a folded section stays folded on this device. Long lists show the first rows with **Show all (N)** (delivery status 10, latest delivered 5 of the last 30, months 6, ASM 8, top parties 8).
- Status tags: **Pending** is warning yellow, Delivered / Approved green, Cancelled red (the colour classes had no style and showed violet).
- **My parties**: 4 KPI cards (All, Active, Collected this month, No collection this month; tap one to filter), filters for ASM, district and status (active, inactive, collected, no collection, has phone), sort (name A-Z / Z-A, collection high-low / low-high, ASM, district), search also matches the phone, a Reset button, and the shown total.

- Sales **Order** and **Collection entry** lists: the two stacked date boxes are replaced by one navigator **[‹ Prev] [December 2026 ▾] [Next ›]** in the Cheque Posting colours. Prev / Next move by the shown period (month, year, day or the custom span); Next is off once the period reaches today. Tapping the period opens Prev month / This month / Next month / This year / Today and any From → To range. Order opens on this year, Collection on this month.
- Every KPI tile (`.dcx-stat`, used on Sales home, Order, Collection, New party, Party requests and the office Collection pages) carries the 3 px coloured bottom bar of the Cheque Posting / My ledgers tiles.
- Entry form headers: the line under the title wraps to two lines instead of being cut with "…".
- **Party requests** (office): the "Create approved parties as Tally ledgers" on/off card is removed (Ruhul: not needed; the Bridge config `party_ledger_create_enabled` still gates it, and the database switch stays as it is: on). While the switch is off, a one-line warning shows instead. The cards have a 14 px gap between them. Edit / Approve / Reject sit together in a right-aligned **Action** column (office and Sales "My requests").

## v6.261

**View as user: Sales preview no longer covered by a giant icon**

- The "Sales team" line in the view-as bar has an icon with no size of its own; with PulsoIcon SVGs it filled the page width. `.va-bar` icons are now 18 px (14 px on the scope line).
- The scope line no longer shows an empty name for a Sales login, and the role reads "Sales".
- No database change.

## v6.259

**Sales: no lost or doubled entry after a reload; unused slip photos cleaned up**

- Phase 2 of v6.258. When Save is pressed for a new Sales order or collection, what is being sent (with its id) stays on the phone (`localStorage`, per login, cleared on sign-out) until the server confirms it. If the page reloads, the app closes or the battery dies first, the next visit to the page checks that id:
  - saved already and nothing missing: the draft is dropped and the list says so;
  - collection saved but its slip not: the form opens on that collection with **Retry slip upload** (no new entry);
  - never reached the server: the form is filled again with the same id, so one Save finishes it.
- The id chosen on the phone is the submission id: the primary key already refuses a second row with it, so no new database column was needed.
- New `scripts/backup/slip-cleanup.sh`, run by the weekly off-site Storage backup **after** the encrypted copy is stored: removes slip files under `cheque-photos/slips/` that no slip row uses (deleted Pending collection, replaced photo, upload without a row), only when older than 2 days, and stops without deleting if more than 200 look unused. A failure there does not mark the backup failed.
- No database change; Office approval and Tally posting rules unchanged.

## v6.258

**Sales: one collection per save, even when the slip upload or the network fails**

- Before: a Sales collection was saved first and the deposit slip uploaded after it. When the slip upload failed, the form still looked unsaved, so a second Save created a second Pending collection for the same deposit. A lost server answer after Save had the same effect, for orders too.
- Now every new collection and order gets its id when the form opens and keeps it until it is saved. A retry sends the same id; the database already has that row (primary key), so the app updates it instead of adding another one.
- When only the slip fails, the form stays on the saved collection with the message "collection saved, slip not uploaded" and a **Retry slip upload** button that works on that collection only. Each picked photo keeps one file name, so retries do not leave extra copies in Storage.
- My collections marks a Pending bank collection that has no slip with **No slip**, so the slip is added to that entry from Edit instead of entering it again.
- No database change; Office approval and Tally posting rules are unchanged.

## v6.257

**Lighter database: slip photos in Storage, 7 backups in the database, old sessions cleared; Sales login security card spacing**

- Sales deposit slip photos are uploaded to Storage (`cheque-photos/slips/<collection>/…`, already in the nightly off-site Storage backup); `dist_collection_slips` keeps only the path and the note. Office Slip view and the Sales edit form open the photo through a one-hour signed link. Slips saved before still open.
- `make_backup()` keeps the newest 7 daily / manual backups inside the database plus the newest manual restore point (was up to 24); older copies stay in the off-site backup (30 daily + 13 monthly). Frees about 30 MB now and stops the table growing.
- `prune_auth_sessions()` + daily cron (03:30 UTC) remove the Tally Bridge's dead sign-in sessions (about 19,600 rows now, about 1,400 a day) and any session unused for 30 days. People's live sign-ins are not touched.
- **Bridge 1.8.1**: reuses its Supabase sign-in for up to an hour instead of signing in on every check.
- Database (migration 55, `schema_db_slim.sql`, owner runs it after the merge).
- Admin → Users & Security → Sign-ins & security: the Email, Phone and Google Authenticator option boxes of "Sales login security" no longer touch; they sit in a spaced list with room above the Sales login table. "Last change" no longer shows an empty name before the date.

## v6.256

**Compact Collection Entry form**

- Office **Collection Entry**: Party, Account and Amount now sit one under the other (Amount below Account instead of side by side), with slightly smaller fields and gaps.
- The **Add** and **Clear** buttons are normal button size and sit on the right of the footer instead of filling the whole width; on phones Add still takes the free space. No database change.

## v6.255

**Faster page and tab switching**

- The slowest page loads were server calls that ran again on every visit: Dashboard Group Finance (`group_bi`, about 1.5 s), Profit & Loss (`group_pl`, about 1.2 s), Reconcile (about 1 s) and the Parties ledger view. Tally figures only change when the Bridge syncs, so the app now keeps a good answer for 5 minutes (Group BI, P&L), 3 minutes (party ledgers) and 60 seconds (Reconcile reads). Going back to these pages or switching their tabs is instant. Errors are never kept.
- Tally Dashboard: overview kept for 2 minutes and sync health for 1 minute (were 30 s). The Tally Dashboard **Refresh** button renews all kept Tally answers, including Group BI, P&L and Reconcile.
- Your own saves renew what they affect straight away: bank closing and Cash Book saves renew Reconcile and the Dashboard cash card, every collection change (add, edit, delete, approve, correction, cancel) renews the Dashboard collection figures, and approving a New Party request renews the party ledgers. The Dashboard's bank, cash and collection trend data are kept for 2 minutes (were 60 s).
- Page change: the sidebar position check now runs on the next frame, so switching pages no longer forces an extra full layout.
- Same look, no database change.

## v6.252

**Sales collection form fixes**

- Sales **Collection entry**: the Date field now comes before the Party field.
- **Deposited into** is now a type-to-search picker like the office Collection entry (bank colour dot, code, holder and bank). After a pick the box shows `BBL-1001 (HOLDER)`; the saved value is still the plain account code.
- WhatsApp share text and share image show the account as `Account: BBL-1001 (NABIAD DISTRIBUTION LTD)` with the bank name (`BRAC Bank PLC`) on the next line. The office Deposit slip window shows the same account label.
- Office **Distribution Collection** list on phone: the Sales tag and the Slip button sit together on one line under the party name (no more split icon and label), and the stray orange bar next to the checkbox is gone. No database change.

## v6.251

**Sales Team module 3D: New Party requests, approved in the office, created in Tally by the Bridge**

- New Sales page **New party**, and a **New party** button at the top of the Sales Order and Collection entry forms that opens the same form as a popup: Business name, Address, Proprietor, Phone (11-digit Bangladeshi mobile, 013-019; +880 numbers are tidied), and the **Ledger** name filled by itself as "Business name-Zone, Thana/District" from the address, with other ideas as chips. **Under group** is picked by itself from the groups the Admin gave the login (the last one used first). A name already in the app or in Tally is refused. The salesperson sees their own requests and can edit or delete one while it is Pending.
- New Admin / Staff page **Party requests** (Distribution): KPI tiles, status chips, search; Edit, Approve and Reject (a reason is required). Approve adds the party to the app at once and queues it for Tally; a request whose ledger is already in Tally is only linked. The Admin can send a failed one again.
- Tally ledger creation is off by default and needs two switches: the Admin switch on the Party requests page and `party_ledger_create_enabled` in the Bridge `config.json`.
- **Bridge 1.8.0** (`party_ledger.py`): creates the ledger in Nabiad Distribution Ltd. under the requested group (opening 0, bill-wise on), reads it back to confirm, updates the app's Tally ledger list and adds the party to `distribution_party_ledgers`, so its collections can post. It never makes a second ledger with the same name.
- Database (migration 54, `schema_party_requests.sql`, owner runs it after the merge): tables `party_requests` and `party_ledger_settings`, guard trigger, `party_request_groups`, `party_request_decide`, `party_request_retry`, the Bridge RPCs, audit log, and the API gate allows Sales to use their own requests.

## v6.249

**Sales Team module, phase 3: Sales orders, collection entry with deposit slip, Sales dashboard**

- New Sales page **Order**: own parties only, items and rates from Items & rates (Distribution, active), qty in ctn, remarks. Saved orders land in the office's **Distribution Orders** as Pending, marked with a **Sales** tag. The salesperson can edit or delete an order only while it is Pending; the database locks it once the office sets Today, Delivered or Cancel. After saving, the order can be shared to WhatsApp as an image with a text summary.
- New Sales page **Collection entry**: party, date (today or up to 7 days back), amount, deposit account, remarks, and a deposit slip photo (camera or file, shrunk to a small JPEG) with a note. It lands in the office's **Distribution Collection** as Pending with a Sales tag and a **Slip** button that opens the photo and note; the office approves it as before. Approve, Hold or Cancel locks it for the salesperson. Share works the same way.
- Admin and Staff rules do not change: the new database checks run only for Sales logins.
- **Sales home**: orders summary for the month (orders, Pending, Today, Delivered), delivery status of orders not yet delivered, latest deliveries, and order movement by month since 01.01.2026, with New order / New collection buttons.
- **My ledgers** for Sales: export PDF and Image only (no Excel), Share to WhatsApp, current month by default.
- Database (migration 53, `schema_sales_entry.sql`, owner runs it after the merge): `sales_order_guard` and `sales_collection_guard` triggers, Sales insert/update/delete policies on `inv_orders` and `dist_collections`, `sales_deposit_accounts()`, new table `dist_collection_slips`, and the API gate allows these for Sales.

## v6.248

**Sales Team module, phase 2: My ledgers and Sales login security options**

- New Sales page **My ledgers**: the Tally ledger view of the Parties page, limited by the database to the ledgers under the login's Party groups (opening, debit, credit, closing, voucher lines, Excel, print and share). Same rules and figures as the Admin's Parties page.
- **Sales login security** (Admin → Users & Security → Sign-ins & security): three options for Sales logins, each switched on or off by the Admin, all off by default: email verification (6-digit code by email, once), phone verification (SMS code, once) and Google Authenticator 2FA (every sign-in). The card shows who has completed each and lets the Admin reset an email or phone verification. Email needs a custom SMTP sender and phone needs an SMS provider in Supabase Auth before they are turned on.
- Database (migration 52, `schema_sales_ledger_login.sql`, owner runs it after the merge): `sales_ledger_balances` / `sales_ledger_book`, `app_login_policy`, `login_verifications`, and the API gate refuses a Sales login's data requests while a switched-on option is not met. Nothing changes for Admin, Boss or Staff.
- Sales home: the long Party group list is folded into "N party groups"; the phone tab bar shows Home, Party and Ledger in English too.

## v6.247

**Sales Team module, phase 1: Sales login role**

- New role **Sales** for Nabiad Distribution SM / ASM / RSM. The Admin picks it in New user or Edit user, then gives the login its **Party groups** (Admin → Users → Party groups): Tally groups such as "Dhaka Parties". The login sees only parties whose name is a Tally ledger under those groups or their sub-groups.
- A Sales login sees only two pages: **Sales home** (my parties, this month's approved and pending collection, by ASM, top parties) and **My parties** (search, phone with call and WhatsApp links, this month's approved collection). Every other page sends it back to Sales home; nothing from cheques, bank or cash is loaded.
- Database (migration 51, `schema_sales_role.sql`, owner runs it after the merge): a restrictive row guard on every table, so a Sales login reads only its groups' parties and their collections, orders, opening and sales register; an API gate refuses every other table and function for Sales; nothing changes for Admin, Staff or Boss.
- Admin "view as user" for a Sales login shows the same Sales pages.

## v6.246

**Cheque Posting look on every page**

- Page header buttons get a colour automatically (soft tint, coloured icon, coloured border): Excel green, PDF / Print red, Image / Screenshot violet, Share cyan, the rest blue, amber, green, violet in turn. Buttons that already had their own look are unchanged. Collection header icons now also show on phones.
- Date navigator ‹ Prev / Next › is coloured on every page (Collection, Niramoy, Distribution, Cash Book, Bank Closing, ...).
- KPI tiles in colour: Collection / Niramoy / Distribution stat tiles take a tint of their own colour (icons visible on phones), and the plain stat rows on Cash Book, Cash Review, Cheque Register and Cheque Posting take blue, green, amber, violet.
- Collection Entry account list now looks like the Cheque Posting one: code and holder on one line, bank name once in the chip under it (it was shown twice).
- New stylesheet `src/tone.css`. No database change.

## v6.245

**Dashboard / Home redesigned (Finance Command Center)**

- One hero panel: greeting, Live/Offline badge, live clock, today's checklist (Bank closing, Cash Book, Reminders, Pending cheques, Backup for Admin) as pills that open the right page, the day's task score ring and **Total funds** (latest bank closing + latest cash closing, with the bank/cash split). The separate status strip under the hero is gone (it repeated the Today tiles).
- Quick actions sit in one row under the hero (2 x 2 on phone).
- New **Smart insights** card: up to six plain sentences worked out from the data already on the page (bank balance change since the previous closing and over ~30 days, blocked money, biggest bank share, cash receipts vs payments for 14 days, 7-day collection and entries waiting for approval, old pending cheques, missing closing days, closing streak). Each opens its page.
- Sections are numbered dividers (Action & system, Group finance, Trends, Banks & cheques, Collection, Latest). "Hide" folds a section; the choice is remembered on this device. The section bar still jumps and opens a folded section.
- Larger rounded cards, KPI values no longer wrap on phone, accent line on group company tiles.
- New stylesheet `src/dash.css`. No database change.

## v6.244

**Admin → Brand: colour themes and custom palette**

- 13 ready-made theme templates (NABIAD Indigo, Ocean Blue, Sky Cyan, Midnight Navy, Teal Mint, Emerald, Forest Green, Royal Purple, Rose Pink, Crimson Red, Sunset Orange, Amber Gold, Graphite), each shown as a small app preview.
- Custom palette: primary, secondary and accent colour pickers with hex boxes, 18 quick swatches, "Colours from logo" (reads the main colours of the uploaded logo), and sidebar in the brand colour or dark neutral.
- Picking a theme previews it on the whole app at once (sidebar, buttons, chips, links, table headers, hero cards) in light and dark mode; leaving without saving drops the preview. One Save stores the brand details and the theme for every device; Discard goes back.
- Readable-text check: the primary colour is darkened (light mode) or lightened (dark mode) until text on it meets WCAG AA, and the card shows the contrast ratios.
- The saved theme is cached on the device and painted before the first frame (no colour flash on start).
- Database: migration 50 `schema_app_brand_theme.sql` adds `app_brand.theme` and `app_brand_set_theme()` (Admin only, audit-logged). Until it runs, brand name/logo save as before and saving a theme says the migration is needed.

## v6.243

**Entry forms redesigned: Cheque Posting, Collection Entry, Niramoy Delivery, Distribution Orders, RM Factory**

- Cheque Posting: the "Recent" A/C chips and the remark suggestion chips were cut off at the bottom (a fixed 27 px row height from v6.142, older than the 32 px chip size). The row now fits the chip.
- All four entry forms share one look: an icon header with a one-line guide and key hints (Enter, Ctrl+Enter, /), a ৳ amount box, and a footer bar for Clear / Save.
- Collection Entry: the ASM / Salesman box is removed. The ASM is taken from the party (shown as a tag under the party name) and saved with the entry as before; it can still be changed in Edit. Account gets a full-size box beside Amount. Numbered steps 1-2-3 turn green when filled.
- Niramoy Delivery and Distribution Orders: the form has three sections: details (transport or party), items (item builder, line list and a live total in the section header) and status & remarks (full-width status buttons and a full-width remarks box, which used to be cut off). Placeholders added for transport and vehicle.
- RM Factory: laid out like Niramoy / Distribution: the entry card sits on the left (stock cards and the daily list on the right on wide screens). Combined "Daily stock entry" has numbered sections: Date & remarks, then one section per active product (Tamarind, Wood, any new one) with Ready / Delivery, the day-before stock in the section header and the live new stock under it. The per-product "Stock entry" has Date, Ready & delivery (with live new stock) and Remarks sections; Enter moves to the next box and saves at the end. Save logic unchanged.
- PulsoIcon: icons now move everywhere. When a page opens, each visible icon plays its motion once (a few at a time, then rests). Icons that are not inside a button (page header tile, KPI tiles, card headings, empty states: 120 icons across the app that never moved) now play when their card or heading is hovered or tapped. List re-renders (typing in a search box) do not replay. Reduce motion (Settings or the OS) still turns all motion off.
- New stylesheet `src/entry.css` (style.css is at its size budget). No database change.

## v6.242

**Admin reorganized**

- Users and Security are one page, "Users & Security", with two tabs: Users and Sign-ins & security.
- Backup & Restore moved into Setup, now "Setup & Backup", with two tabs: System status and Backup & Restore.
- Old links (`#/admin?tab=sec`, `#/admin?tab=backup`, Dashboard backup chip, Audit route memory) still open the right tab.
- Historical imports (old bank balance archive, 2026 restore, full history, Tally voucher history import) removed from Setup: one-time tools that are no longer needed. The saved data is not touched.
- Overview: five compact section tiles in one row with a live line each; the Team & access / Backup & health panels get a proper header strip and spacing.
- No database change.

## v6.241

**Settings and Admin redesigned**

- Admin: every section opens with a header (icon, section name, one-line description) and live status chips: active users, last backup age, offsite backup result, accounts with missing details. Chips link to the section.
- Admin side menu: coloured icon tiles and badges (incomplete accounts, number of users, backup age).
- KPI tiles with icon, hint and accent line on Overview, Accounts and Users. On Accounts and Users a tile is a filter: click "Active · incomplete" to see the accounts that need details, "Inactive" to see blocked users.
- Overview: destination cards with a live line each (active / incomplete accounts, users, last snapshot, last change, version).
- Users: one-click role filter with counts, a 2FA-on tile, user cards with a role-coloured accent, tidy tags, an Access box and the actions in a two-column grid at the bottom of every card.
- Setup: system check score ("8/8 checks OK"), checks in a grid, Historical imports always visible, Quick links as tiles.
- Brand: form on the left, live preview of the sidebar and the sign-in card on the right, "Unsaved changes" hint.
- Audit log, Backup and Security: their toolbar now sits as a plain action row under the section header.
- Settings: status tiles in the profile card (connection, look, notifications, sync, storage), a section bar that highlights the section you are reading, label | control rows with a short hint for every option, App & data tiles, a separate danger zone for "Clear cache & reload", Admin shortcuts as tiles.
- New stylesheet `src/admin.css` (style.css is at its size budget). No database change.

## v6.240

**Tally Dashboard redesigned**

- New status bar under the title on every tab: sync state (all syncing / stale / issue, tap for Sync Health), last successful sync, number of companies, Bridge version, and quick links to Profit & Loss, Ledger balances and Cash Ledger.
- Section tabs as a segmented bar; the Sync Health tab shows a red / amber badge when a company has a sync issue or is stale.
- KPI tiles in the lighter style of the P&L page (white tile, coloured icon and accent line, readable text in light and dark mode); calmer filter cards and zebra tables.
- Overview: the old "Financial reports: not available" card is replaced by links to the reports now built on the Tally mirror (Profit & Loss, Ledger balances, Cash Ledger, Tally reconcile).
- Companies: data range in one column, cancelled / deleted in one column, a new "Data age" pill (today / days since the latest voucher), and a "Balances" button that opens the company on the Parties ledger view.
- Reconciliation → Setup & readiness now reflects what the Bridge actually sends (opening balances, full group tree, month-end stock, same-sync ledger refresh) and links to the live reports; still missing: bill-wise allocations, item-wise stock, cheque reference rule, cash flow rules.
- The pre-2026 fallback summary (used only before `schema_tally_dashboard_v2.sql`) was removed. No database change.

## v6.239

**Profit & Loss page redesigned**

- New command bar: quick periods (this month, last month, this quarter, year to date, full year, last year; the active one is highlighted), year / months / compare / company in one row, and a summary line with the period, comparison, company count, how far Tally data has synced, and the last update.
- Six KPI tiles: sales, gross profit, net profit or loss, net margin, purchase and total expenses, each with the change against the comparison period (green = better, red = worse), the earlier value or share of sales, and a month trend line.
- Smart notes: why net profit moved (the biggest driver), Tally data not synced to the period end, no sales with costs, high indirect expenses, best and worst company, stock not included.
- Statement split into "Trading account" (sales to gross profit) and "Profit & Loss account" (gross to net), with a % of sales column with bars; heads with no ledger in any period are hidden.
- New charts: "Sales to net profit" waterfall, and "Where each ৳100 of sales goes".
- Companies view: ranking cards (net profit, sales, margin, change; sort by net, sales or margin; tap a card to open its statement) above the side-by-side table, with profit and loss cells tinted.
- Month view: separate sales and net profit charts, plus Average column and best / weakest month.
- Print A4 now prints a proper sheet with the logo, KPI row, statement and company list; new Share button (image). Excel unchanged.
- The page moved from `app.js` to the new file `src/pl.js`. No database change.

## v6.238

**Parties page: Tally ledger balances by company**

- Parties (Admin and Boss): a "Tally ledgers" view. Pick a connected Tally company and every ledger of it is listed with SL, Ledger, Group / Under, Opening, Debit, Credit, Closing and Status (Dr / Cr / Nil, entries in the period), by default for the current month up to today. Presets: this month, last month, this year, today, or any dates.
- Six live tiles for the filtered list: ledgers, opening, debit, credit, closing and the Dr / Cr balance totals. Filters: search, group or sub-group (Under), balance side, moved / idle; zero ledgers hidden unless asked; grouped by primary group with subtotals, or sorted by any column. Excel, Print A4 and Share (image).
- Ledger window: opening, every entry with the other ledgers, narration and a running balance, closing; Excel, Print A4 and Share. A ledger that matches an app party also opens the app collection ledger.
- App party list (the "App parties" tab, and the only view for other roles): division and district removed from the cards, filters and columns (still in the edit form and Excel). New "No phone" card.
- Party collection window: Share button; tiles fit large amounts; printed sheets wait for the logo, so the header no longer prints an empty box.
- Database migration 49 `schema_tally_ledger_balances.sql`: two read-only functions `tally_ledger_balances` and `tally_ledger_book` (Admin and Boss). Not applied; the owner runs it after a backup. Opening = Tally master opening + every mirrored entry before the start date.
- New file `src/parties.js` (the Parties page moved out of `collection.js`).

## v6.237

**Admin → Brand, new version style, round sidebar button**

- Admin → Brand: the Admin changes the company name, tagline and logo (PNG/JPG/WebP, shrunk to 256 px on the device) with a live preview. Shown in the sidebar, the login page and the window title; cached on each device so it shows at once. Saved through `app_brand_set()` (Admin only, audit-logged).
- Version shown as `v6.2.37` (internal `6.237`): under the name next to the logo, in the window title, Settings and What's new. Numbering rule: the last two digits run 01-99, then the middle digit goes up (6.299 is followed by 6.301).
- Sidebar collapse button: round and vertically centred; a pill under the logo when the sidebar is collapsed. The version badge moved out of the user card.
- Database migration 48 `schema_app_brand.sql` (not applied; the owner runs it after a backup). Until then the app keeps the built-in NABIAD brand.

## v6.236

**App version in the sidebar**

- The running app version shows under the user's name at the bottom of the sidebar (hidden when the sidebar is collapsed); it links to Settings.
- Migration manifest: 46 (security hardening v1) and 47 (Tally posting reliability v1) recorded as applied; the owner ran both in the SQL Editor on 2026-12-06.

## v6.235

**Safer offline entries, stricter browser security and database hardening** (part 2 of splitting PR #235)

- Offline queue: every saved-offline entry carries its owner and an id; only the signed-in owner's entries are sent, and sending stops if the session changes. Several open tabs take turns through a browser lock (Web Locks), so one entry is never sent twice. A failed device-storage write now shows an error instead of "saved". Rejected entries are kept for review first, then removed from the queue.
- Log out clears this user's cached data, drafts and photos from the device (a shared PC keeps nothing of the last user).
- Strict Content Security Policy: no inline script runs. The early theme and font code moved to `src/boot-theme.js`.
- Profile photos are accepted only as JPEG, PNG or WebP images; anything else is ignored.
- Names and filters shown in reports, the Collection screen and inventory are escaped; slow screens ignore an older answer that arrives after a newer one (Cash, Collection, Closing).
- Paged reads use the shared `fetchPaged` helper (Collection, Cash Tally).
- Database migration 46 `schema_security_hardening_v1.sql` (not applied; the owner runs it in the SQL Editor after a backup): same image rule for photos in the database, the old-import audit skip removed, deactivated users cannot list profiles or photos, audit log kept at least 90 days, tighter reminder and push-subscription rules.
- No Bridge change. Admin Engineering Command Center from PR #235 is not included.

## v6.234

**Animated icons, Reduce motion, clearer contrast and named form fields** (part 1 of splitting PR #235)

- PulsoIcon: the app's icons are drawn from a pinned copy of the open-source PulsoIcon set (70 icons, licence kept in `assets/pulsoicon/LICENSE`) and animate a little when their button is pointed at, focused or tapped (Web Animations API, no library). `ico()` falls back to the old icons if the script is missing.
- Settings → Motion & animations: "Reduced motion" keeps every icon still; the system "reduce motion" setting is respected too.
- Contrast: muted text, green and red tokens darkened to WCAG AA; inventory colours use the shared tokens (also right in dark mode).
- Every Settings, period bar, date navigator and inventory order field has a label or `aria-label`; inventory names in labels are escaped.
- No database change, no Bridge change.

## v6.233

**Inter-company map in one list**

- More → Cash Ledger has a new view **Inter-company map**: every Nabiad-Cash & Bank ledger with a Bridge inter-company hint or a map, with the unit company and ledger it maps to, who mapped it and when, and Mapped / Left tiles; unmapped first; a warning when the map's company differs from the Bridge's. The Admin maps, changes or removes a map from the row (same `cashbook_ledger_ic_set`, audit-logged); others see it read-only. Excel sheet "Inter-company". A map is per ledger, not per month.
- Production 2026-12-03 (owner OK on the card): 7 of 8 inter-company ledgers mapped to their unit's "NABIAD-CASH & BANK" ledger; backup `cashbook_ledgers_backup_20261203b`, audit rows written. "Nabiad Dertergent Factory" left for the owner (its Bridge hint points to Savar Coil Factory).
- Tally Reconcile → Bank Closing: the list heading reads "All differences (within ৳1,000 included)" and shows the count over ৳1,000, which is the "Different days" tile.
- No database change.

## v6.232

**Bank Closing drafts kept up to date from Tally; Cash Ledger compares bank lines**

- Migration 45 (`schema_bank_tally_draft_refresh.sql`, owner runs it in the SQL Editor): `bank_tally_refresh_drafts(p_to)` goes through every Nabiad-Cash & Bank Tally day after the last saved Bank Closing (at most 60 days back) and writes that day's draft = each mapped daily account's last saved closing + Tally movement up to the day. A day with a saved closing and a draft saved by a person are never touched; a stale "Tally sync" draft is rewritten and a discarded one is made again. Cron `bank_tally_drafts` runs it at :09 and :39; an audit row is written only when a draft changed. Backup `balance_drafts_backup_20261203b`. Drafts stay drafts until staff check the statement and Save.
- Cash Ledger → Day by day: bank deposit/withdrawal (memo) lines are now part of the app-vs-Tally comparison, because Tally posts them as cash Receipt/Payment vouchers against the Regular Bank A/C ledgers (owner screenshot 12.11: bank in 71,95,000 and bank out 27,20,000 were in Tally). Receipt/payment totals include them ("of which bank" shown below), and they pair voucher by voucher with a "Bank" tag.
- Closing cash = the counted cash in hand when the day has one; opening + receipts − payments shows below it only when it differs (the v6.231 closing left out the bank lines on Cash Review days and could go negative). Excel Days sheet: "Closing (cash in hand)" and "Computed closing".
- DB test `tests/db/bank-draft-refresh-test.sql` (17 checks).

## v6.231

**Cash Ledger: day reconcile and by-ledger views**

- More → Cash Ledger has one row of views: **Day by day** (new default), **By ledger** (new), **All lines** (the former App records), **Tally vouchers** and **Ledger list**. The last view is remembered.
- **Day by day**: for every day the opening cash, receipts, payments and closing cash from the app (the day's Cash Book, or the Cash Review totals when a day has no Cash Book), next to the Tally Receipt/Payment cash vouchers of Nabiad-Cash & Bank (`cash_tally_vouchers`). Each day is marked Matches, Differs, No Tally or Not in app; a cash-in-hand that differs from the closing is shown. Tiles: opening, total receipt, total payment, closing, days matching Tally, days to check (click to show only those). Tapping a day pairs its Cash Book lines with the Tally vouchers (voucher no + amount, ledger + amount, voucher no with another amount, amount only) and lists matched, amount differs, name differs, only in app and only in Tally. Bank deposit/withdrawal lines were shown but not compared (changed in v6.232).
- **By ledger**: each ledger's receipt and payment totals in the app against Tally for the Cash Book days, with the difference; differences first, filters for search, type, purpose and "differences only"; tapping a ledger lists its lines by date from both sides.
- **All lines**: each Cash Book line shows whether it is in Tally (or its mismatch).
- Excel: Days and Vouchers sheets for the day view, a Ledgers sheet for the by-ledger view.
- No database change. Migration 44 recorded as applied (owner ran it 2026-12-03).

## v6.230

**Inter-company reconcile: fast, filters, group links, narration-aware matching**

- **Speed**: the Inter-company tab timed out for 01.01.2026 to today. The voucher list now reads each side with an index-friendly query and joins `ic_links` on equal keys instead of an OR condition (about 4-7 s -> about 0.2 s).
- **Group links**: tick one or more vouchers on each side; a bar shows both totals and the difference, and "Link as group" saves them as one match (`ic_link_group`). A difference of 1 Taka or more needs a note. Reopening any voucher of a group reopens the whole group.
- **Smart suggestions** for the ticked vouchers: same amount on the other side within 7 days, sets of 2-6 vouchers within 3 days whose sum is the same, and narration / ledger-name matches; one click ticks them. When both sides are ticked and totals differ, vouchers that fill the difference are suggested.
- **Narration-aware auto match**: when several vouchers have the same date and amount, pairs are chosen by the same narration and shared words in the narration and party ledger (for example "Brother" <-> "Brothers Trade Center-..."), and only when the pair is the single best choice on both sides. Unclear ties are only suggested. Same amount within 3 days with the same narration is automatic, otherwise suggested. Automatic same-date pairs made earlier by voucher-number order are made again once with the new rules; links and marks made by the Admin are kept.
- **Filters**: search (narration, ledger, voucher no, amount), side, voucher type, amount range, status (not matched, suggested, marked, matched, everything) and sort. "Confirm all" confirms every suggested pair of the company in the period. The matched list shows each pair or group with how it was matched and a Reopen button. Excel export follows the filters.
- Demo mode shows synthetic inter-company vouchers so the screen can be tried.
- Perf budget for `reconcile.js` raised on purpose from 12,000 to 20,000 B gz (measured 10,192 -> 17,313 B gz for the new matching screen).
- New migration `schema_ic_reconcile_v2.sql` (order 44, not applied): backup `ic_links_backup_20261203` first, `grp` column and status `grouped`, `ic_words`, `ic_list`, `ic_link_group`, `ic_confirm_all`, faster `ic_vouchers` / `ic_summary` / `ic_unmatched`, new `ic_auto_match`. DB checks: `tests/db/ic-reconcile-v2-test.sql` (32).

## v6.229

**Cash Book ledger list from Tally, inter-company ledger map**

- **Particulars list**: the Cash Book Receipt/Payment dropdown offers only active ledgers: ledgers used with the Cash ledger in Nabiad-Cash & Bank Receipt/Payment vouchers from 01.01.2026 (marked "Tally") and ledgers the Admin added. Names from earlier entries are no longer offered, and a new or changed entry must use a ledger from the list (an unchanged old name can still be saved). New Tally ledgers are added every 15 minutes by the existing Cash Book sync job.
- Older names that Tally never used with Cash are switched off, not deleted; their group mapping stays and the Admin can switch them on again.
- **Admin only** adds a ledger, renames a non-Tally ledger and switches ledgers on or off (Cash Ledger page → Ledger list). Staff still set Receipt/Payment groups with Map Ledgers.
- **Inter-company**: a ledger whose Cash & Bank vouchers the Bridge marks with a unit company (Niramoy, ChawkBazar, Savar Coil, …) shows "↔ unit · not mapped" until the Admin maps it with the link button (Cash Book entry, Cash Ledger list or Ledger list) to the unit company and the unit's own ledger, picked from all Bridge companies' ledgers with the company name beside each. Mapped entries show "↔ company · ledger".
- The Cash Book's "Ledgers" button is replaced by a "Cash Ledger" button (More → Cash Ledger).
- New migration `schema_cashbook_ledger_tally.sql` (order 43, not applied): backup `cashbook_ledgers_backup_20261203` first, columns in_tally / origin / ic_hint / ic_company / ic_ledger, Admin-only insert, `cashbook_ledgers_tally_refresh()`, `cashbook_ledger_ic_set()`, cron `cash_tally_sync` also refreshes the list. DB checks: `tests/db/cashbook-ledger-tally-test.sql` (18).

## v6.228

**Fix: Bank Summary report sheet layout**

- The Daily Bank Closing Report sheet (Bank Summary, Bank Closing preview) lost its table layout since v6.221: the header row sat in a narrow column and the rows were pushed to the right. Cause: the dashboard's Group Finance company tile used the same class name (`grp-t`) as the report table. The tile style now applies only to tiles; Image / PDF / Share of the sheet look right again.
- UI smoke test now fails if any report table is not laid out as a table.

## v6.227

**Collection pages polish (Entry, Summary, Reports)**

- Collection Entry: the account code never wraps ("DBBL-017" stays on one line); row actions stay on one line on desktop, so rows are shorter; on wide screens the entry form is narrower and the day list gets more room.
- Last-7-days strip: taller bars with their amount on top (3.7L, 55K), a baseline, a highlighted selected day (also when it has no collection), keyboard focus ring.
- Posted status chips show only the voucher number: Tally `#3330` stays green, Cash & Bank `#5617` is now violet (no tick, no "Tally"/"C&B" word; the tooltip and screen readers still say which). Waiting/review chips are unchanged.
- New **Parties** button in the Collection Entry header: opens the party list (More → Parties).
- Collection Summary sheet: in the entry-wise Party Ledger the TxnDate and Bank columns are wide enough for their text and no longer run into Party; "Entry" and "Amount" headers in the side tables no longer touch.
- Report sheets (Summary, Reports, Collection Register) now head with the full company name **NABIAD DISTRIBUTION LTD**; the line under it is just "Collection Summary" / "Collection Report · <status>" (no "Distribution …" prefix).
- Phones: Collection page header buttons sit in one row (three) or a 2 × 2 grid (four) instead of leaving one full-width button.
- Layout and styling only: no change to data, posting or permissions.

## v6.226

**Tally reconcile for Nabiad-Cash & Bank (Bank Closing, Cash Book, inter-company)**

- New **Tally Reconcile** page (Cash menu, Admin and Boss). **Bank Closing** tab: per account, the app's daily change (closing − previous closing) against the Tally ledger movement of the mapped Nabiad-Cash & Bank bank ledger, with exact / within ৳1,000 / different counts, a list of the days that differ, and the Tally days after the last saved closing. The app closing stays the bank statement balance; absolute balances are not compared because of old opening differences.
- **Drafts from Tally** (Admin): for dates without a saved closing, one Bank Closing draft per date = last saved closing + Tally movement, for mapped daily accounts (marked "Tally draft", saved by "Tally sync"). Staff check the statement and Save on the Bank Closing page; a saved closing or an existing draft is never changed. Bank Closing shows "Tally ±x" under Expected for Admin and Boss.
- **Cash Book** tab: per day and side, the Cash Book's Tally vouchers against the mirror. The new `cash_tally_sync_from_mirror` copies new Cash-ledger Receipt/Payment vouchers (ref `(No. :<voucher no>)`) every 15 minutes for the last 14 days, and on the Admin's button; existing rows, party names and Cash Book edits are never touched, and a day side from the old Excel import is skipped.
- **Inter-company** tab: Cash & Bank vouchers paired with each unit's vouchers (Bridge `counter_company`): same GUID, then same date + amount (auto, every 30 minutes); a unique same-amount pair within 3 days is suggested for the Admin to confirm. The Admin links any two by hand, marks a voucher missing on the other side, or ignores it; per-company summary of open counts and amounts; Excel export on every tab.
- Admin **Tally ledger map** (app account → Cash & Bank bank ledger).
- New migration `schema_cashbank_reconcile.sql` (order 41, not applied): backups first, map table, comparison, draft, sync and inter-company functions, two cron jobs. Map rows with real ledger names are seeded from the project files, not this repository. DB checks: `tests/db/cashbank-reconcile-test.sql` (32).

## v6.224

**Post collections to Nabiad-Cash & Bank in Tally (Bridge 1.7.0)**

- The Bridge posts every bank-account collection from `cashbank_from_date` (owner: 2026-11-01) into **Nabiad-Cash & Bank**: Dr the bank ledger of the collection's account (Bridge config `cashbank_account_ledgers`), Cr `Nabiad Distribution Ltd.`, narration `<account> (<bank ledger>).......<party> #<code>`. Cash, bKash and NAGAD are never posted there. A collection in Distribution posting goes only after its Distribution Journal is verified, with its values.
- No doubles: before sending, the Bridge finds the collection's hand entry in that day's Cash & Bank Day Book (same amount, same bank ledger, bank charge line allowed) and links it instead (all exact hand entries of a batch are linked first, so one collection's entry never blocks another with the same date and amount); a hand entry on another bank ledger stops the collection for the Admin. Edits and cancels follow on posted vouchers; linked hand entries are left for the manual step. Each send, update and cancel is reserved once and read back from Tally.
- Collection Entry (Admin): a second status chip **C&B** with the Cash & Bank voucher number ("hand entry" for linked ones) or the reason it is waiting; "Mark Cash & Bank action complete" for a cancelled collection that needs it. Delete stays blocked while a Cash & Bank voucher is active (app and database).
- New migration `schema_cashbank_collection_posting.sql` (not applied). Off until the owner sets `cashbank_enabled` + `cashbank_from_date` in the database and `cashbank_posting_enabled` in the Bridge config. DB checks: 89. Bridge tests: 22 new.

## v6.223

**Profit & Loss page (Milestone 2, Command Center)**

- New **Profit & Loss** page for Admin and Boss (More → লাভ-ক্ষতি, and a button on the Dashboard's Group Finance card). Pick any year and any month or month range; quick buttons for this month, last month, year to date and full year. Filters are remembered.
- **Compare with** the previous period of the same length, the same months last year, or any custom range: each line shows both figures, the change and the change %.
- Three views: **Statement** (one company or all combined: sales, direct incomes, opening/closing stock, purchase, direct expenses, gross profit, indirect incomes, indirect expenses, net profit, net margin), **Companies side by side** (all 10 companies plus combined, with change % under each figure) and **Month by month** (monthly table and net-profit bars, current vs comparison). Excel export (statement for every company plus monthly rows) and PDF.
- Honest figures: a head with no ledger of that kind shows "—"; a period before a company's first mirrored voucher shows "no data", one that starts before it "partial"; until opening/closing stock comes from Tally, gross and net profit are labelled "before stock"; own expense sub-groups are marked approximate (*); combined figures do not eliminate inter-company trade.
- New SQL `database/migrations/schema_group_pl.sql` (not applied; owner runs it after `schema_group_bi.sql`): `group_pl(from, to, compare_from, compare_to)` for Admin and Boss, and the empty tables the coming Bridge update fills: `tally_groups` (Tally group tree, so own sub-groups land under the right primary group), `tally_stock` (month-end closing stock) and `tally_ledgers.opening`. Read-only for financial data. DB checks: `tests/db/group-pl-test.sql` (21).

## v6.222

**Group Finance review fixes (Milestone 2, Command Center)**

PR #214 was merged at v6.221 before these fixes; they ship here.

- The totals row is labelled **Combined** (internal sales/purchases not eliminated, so not group external sales); figures with no ledger of that kind in the mirror show "—" (not available), never 0; each tile shows the last voucher date and the last successful Bridge sync separately (a company with no new entries still syncs), old last-entry dates are highlighted; cash/bank are labelled movement, not balance; non-accounting voucher types (orders, stock journals, BoM, physical stock) are excluded, because the mirror holds old Sales Order vouchers that name sales ledgers.
- Phone 360/390 px: tile footer wraps, no sideways scroll. Company detail shows coverage start, last successful sync and last sync attempt.
- `schema_group_bi.sql` (still not applied) returns null for kinds with no ledger, excludes non-accounting voucher types and adds sync fields. DB checks: 21.

## v6.221

**Dashboard: Group Finance, one card per group company (Milestone 2, Command Center phase CC-2)**

- New **Group Finance** section on the Dashboard for Admin and Boss (jump bar: "Group"): group totals (sales, purchase, expense), the NABIAD CASH & BANK hub card (cash and bank in/out), then one tile per company in the owner's Company Master order with its category, sales, expense and last Tally entry (dot: last sync under 26 h green, under 3 days amber, older red). BHULTA GAUSIA FACTORY shows "Bridge pending" until it is added to the Bridge. Period: this month, last month or this year.
- A tile opens the company detail: sales, purchase, expense, sales − purchase − expense, cash and bank in/out, monthly sales vs expense bars and the biggest expense heads.
- New SQL `database/migrations/schema_group_bi.sql` (not applied; owner runs it): a monthly per-ledger summary of the Tally mirror (`tally_ledger_month`, no API access), rebuilt only when Tally data changed (same change signature as the Tally summary refresh), and `group_bi(from, to)` for Admin and Boss. Expense = Direct + Indirect Expenses (owner's choice); ledgers under a company's own expense sub-groups are counted by group name and marked approximate (*) until the Bridge sends the group tree. Checked against one company's Tally P&L: sales, purchase and indirect expenses match exactly.
- Until the SQL is applied the section says "not set up yet". No change to any existing calculation, permission or financial table. DB checks: `tests/db/group-bi-test.sql`.

## v6.220

**Dashboard: Action Center and System Health (Milestone 2, Command Center phase CC-1)**

- "Needs attention" is now the **Action Center** and sits right under the KPI row, in its own section (`#d-sec-ac`). The jump bar lists it second.
- Boss (read-only role) sees the Action Center items as plain rows, with no links or buttons, as decided by the owner.
- Admin gets a **System Health** card next to it: last backup age, and one row per Tally company with a status dot from the age of its last good sync (green under 26 h, amber under 3 days, red older or when the last run failed). It reads the existing admin-only `tally_sync_health` RPC (cached), so no new SQL. "Details" opens the Tally Dashboard.
- No change to any calculation, total, permission or data.

## v6.219

**Dashboard: one card header style, clearer empty states (Milestone 2, phase 2 start)**

- Six dashboard cards (bank balance trend, cash receipts vs payments, balance by bank, cheque pipeline, distribution collection, needs attention) had an inline `padding:0 0 10px` header, so the tinted header band sat tight against its text and looked cut off next to the full-width headers of the other cards. They now use `.ch.ch-in`, which runs edge to edge like the flush cards (owner's marked screenshot).
- Empty states (`.empty`) show an inbox icon instead of a blank tile; on the dashboard they take less height.
- No change to any calculation, total, permission or data.

## v6.218

**One button look on every page (Milestone 2, U3b)**

- Buttons use three heights from tokens: small 32 px, normal 40 px, large 46 px on desktop (36 / 44 / 48 px on phones), all with one 10 px corner radius. About 60 per-page height and radius values in `style.css`, `inv.css` and `cashbook.css` now read the tokens.
- Filter chips have one pill height (32 / 36 px); segmented tabs (period tabs, inventory and bank tabs) have one height (36 / 40 px) and one inner radius.
- Measured on the demo data (all pages): distinct looks (height, radius, font size) of buttons, chips and icon buttons went from 23 to 18 on desktop and from 27 to 19 on phones. Normal buttons were 38, 40 or 42 px tall and small ones 30 to 36 px depending on the page; corners were 9, 10, 11 or 12 px. Kept on purpose: the joined date navigator, the big two-line bottom bar, and form-row buttons that match their input height. Rules in `docs/design/UI_BUTTONS.md`.
- UI check: `btnKinds` now counts only action controls (`.btn`, `.chip`, `.sn-chip`, `.iconbtn`); card-buttons, chart columns and stat tiles are no longer counted. The baseline was refreshed with this change.
- No change to any calculation, total, permission or data.

## v6.217

**Accounts Grid fix, and faster CI**

- Fix (v6.216 regression): in Accounts → Grid, only the first card of each bank sat in the grid; the rest went full width, so Grid looked like List. The card template closed one `</div>` too many; harmless before grouping, it now closed each bank's grid after its first card. The UI smoke test now fails if any card sits outside its bank's grid.
- Fix: a mobile banking account with no number (e.g. Nagad) showed its phone icon at full card width (no size was set for that icon).
- Faster CI, no test removed: the 24 UI smoke runs go 4 at a time (about 6 min -> about 2 min on GitHub), the 4 UI-ratchet runs go side by side, and the browser tests are split into two jobs that run in parallel (`ui-smoke`, `ui-flows`). A newer push to the same PR cancels the older run, and changes only under `docs/` or `.rar-ai/` skip the app tests.
- UI ratchet runs with reduced motion and waits for entry animations, so a card still scaling in is not counted as a small tap target.
- No change to any calculation, total, permission or data.

## v6.216

**Accounts Grid grouped by bank, and a fix for overlapping filter chips**

- Accounts → Grid view is grouped by bank name A–Z with a heading and count per bank, the same groups as List view. Cards keep their bank colours. The count line shows "61 accounts · 14 groups · Bank name A–Z" in both views.
- Fix (v6.215 regression): the Accounts filter chips overlapped on phones when the row held more chips than fit. v6.215 had given text chips a 32 px minimum width, which let the scrolling row squeeze every chip to 32 px. Now only icon-only buttons get a minimum width, and they never shrink; text chips keep their natural width.
- Fix: Cheque posting scrolled sideways by 6 px on 360 px phones (a grid column could not shrink below its content).
- Fix: Cheque posting: on narrow phones with English labels the Purpose buttons pushed the page sideways; they now wrap below the label when they do not fit.
- UI check (`tests/ui/ui-audit-test.js`): new `overflow` count (labels spilling out of buttons, links and chips) and a 360 px English phone run. On v6.215 it counts 5 overflowing chip labels on the 390 px phone run and 9 on the 360 px run (chart columns not counted); now 0. Sideways scroll at 360 px: 6 -> 0.
- No change to any calculation, total, permission or data.

## v6.215

**Bigger tap targets** (Milestone 2, UI/UX foundation, step U3a)

- Every button and button-like link is now at least 32 x 32 px on phone and desktop. Measured on the demo build: small tap targets 69 -> 0 on phone and 92 -> 0 on desktop (chart columns, which are tall data marks, are not counted).
- Done with one block at the end of `style.css` (`min-height` / `min-width`), no forced rules. Text links inside rows keep the row height.
- No change to any calculation, total, permission or data.

## v6.214

**One type scale for the whole app** (Milestone 2, UI/UX foundation, step U2) and a UI quality check in CI (step U1)

- Every font size in `style.css`, `inv.css`, `cashbook.css` and `tally.css` now uses one of 11 size tokens (`--fs-2xs` 10 px ... `--fs-5xl` 32 px). About 630 sizes moved by at most 1.5 px (most by 0 or 0.5 px), for example 12.5 px to 13 px and 10.5 px to 11 px. Print layouts and chart labels keep their own sizes.
- New CI check `tests/ui/ui-audit-test.js` measures every demo page (desktop, phone, dark) and fails if a page gets worse: sideways scroll, unnamed controls, small tap targets, number of font sizes, button looks, low-contrast text, CSS colours and `!important`.
- No change to any calculation, total, permission or data.

## v6.213

**The app measures its own speed** (performance; owner's choice "Auto measure in app")

- For every page you open, the app notes how long it took until the page showed its content, and once per load how long start-up took. Every few pages it sends these numbers to the database, where only the Admin can read them (`select * from perf_summary(7);`).
- Only the page name, the time in milliseconds, how many database requests it made, desktop or mobile, and the network type are sent. No amounts, party names, record ids or passwords. Nothing is sent in demo mode, offline, or while the Admin uses "View as user".
- New database step `database/migrations/schema_perf_samples.sql` (one new table, kept 90 days). Until it is applied the app tries once, then stops sending; nothing else changes.

## v6.212

**Sales team groundwork: levels, managers and team scope in "View as user"** (phase 1 of the SM / ASM / RSM roles)

- Party list → ASM list: the Admin can give each sales person a level (SM, ASM or RSM) and a manager. Nobody can report to themself or to someone below them.
- Admin → Users: new "Sales person" button links a login to a sales person. The card shows the link.
- "View as user" for a linked login shows only the parties of that sales person and everyone below them (RSM → ASM → SM), with their collections, opening / sales ledger and distribution orders. The bar shows the team and party count.
- New database step `database/migrations/schema_sales_scope.sql` (two columns, one link column on profiles, a loop guard and the scope functions). It changes nobody's access. Until it is applied, the new buttons stay hidden.

No Sales Person login role yet (phase 2). No change to 2FA, posted-collection rules or Tally posting.

## v6.211

**Balance history loads in two round trips instead of one per 1,000 rows** (performance)

- The Dashboard trend (45 days), Cash pages, Bank reports and the 90-day history read the `balances` table in pages of 1,000 rows. These pages were requested one after another; they are now requested together after the first one. The whole history (about 13,000 rows) takes 2 round trips instead of 14; the Dashboard's 45 days take 2 instead of 3. Each round trip to the database (Tokyo) costs the full distance from Bangladesh.
- Same rows in the same order (test `tests/unit/fetch-paged-test.js` compares with the old loop). Rows saved while the pages load are still read.

## v6.210

**Admin can view the app as a selected user** (read-only preview)

- Admin Panel → Users: new "View as user" button on every Staff and Boss card. The app then shows that user's role and module access: the same menus, pages and buttons. An amber bar at the top says whose view it is, with "Exit preview".
- Read-only: while the preview is on, every save, edit, delete, approval, upload and password or 2FA change is refused in the browser. The Admin stays signed in as themself, so the database still checks every request as the Admin.
- Audit: a preview starts only after the database has written `view_as_start` to the audit log under the Admin's name; `view_as_end` is written when it ends. Reloading the page, logging out or the auto-lock ends the preview.
- Data is loaded with the Admin's account, so a few lists (such as reminders) can show more than the user sees. The bar and the start dialog say so.
- New database step `database/migrations/schema_view_as_audit.sql` (one function, `admin_log_view_as`). Until it is applied the button explains that and no preview starts.

No change to 2FA, posted-collection rules or Tally posting.

## v6.209

**A collection posted in Tally can be edited again, and the edit reaches Tally** (Tally posting, off until the owner turns it on)

- In Collection Entry, the Edit button is back for an approved collection that is posted in Tally. If the party, account, amount or date was wrong after approval, fix it in Nabiad.
- After saving, the Admin sees what is in Tally now and the new values, and authorizes the Tally update. The row then shows "Update queued" and Bridge 1.5.0 changes the same Journal in Tally (same voucher number, Master ID and GUID), reads it back, and only then records it. "Later" leaves the row as "Update needs approval" with a button to authorize it.
- Only the values the Admin approved are sent. If the collection is edited again, or the voucher was changed in Tally, the approval no longer applies and nothing is sent. An attempt Tally did not confirm is never sent again: the row shows "Action needed" with the reason.
- A collection that is queued, being verified, being updated in Tally or cancelled still cannot be edited. A posted collection must keep a party from the party list.
- Cancelling a posted collection now reaches Tally about 10 seconds after Cancel instead of 2 minutes.

New database step `database/migrations/schema_distribution_posting_correction_auto.sql` (owner applies it). Until it is applied and `automatic_correction_enabled` is on, approved edits wait and nothing is sent to Tally.

## v6.208

**Long Tally reasons no longer stretch the Collection Entry table**

- When the Bridge reports why a Tally step needs attention, the row now shows the short reason on at most two lines. Tally's full answer (counts and error text) is in the tooltip.
- The collection table no longer scrolls sideways because of a long reason.

No database, schema or Tally posting change.

## v6.207

**Admin can delete a cancelled collection once its Tally voucher is no longer active**

- In Collection Entry, the Admin delete button comes back for a cancelled collection whose Tally voucher has been cancelled (confirmed by the Bridge) or whose manual Tally action has been marked complete.
- A collection whose Tally voucher is still active (posted, queued, cancel pending or "Action needed") still cannot be deleted. Delete re-checks the status first and fails closed, as before.
- The Tally posting record is kept as the audit trail after the delete.

No database, schema or Tally posting change.

## v6.206

**A collection sent to Tally can no longer be edited** (financial integrity fix)

- In Collection Entry, the Edit button is hidden for a collection that is in Tally posting (queued, posted, in review, cancelled or awaiting manual action).
- Edit and Save both re-check the posting status first. If the collection was sent to Tally after the page loaded, or the status cannot be checked, the edit is refused with a message to cancel it and enter a new collection.
- Why: an edit after posting is not sent to Tally, so the amount or party in Nabiad and Tally could drift apart.

No database, schema or Tally posting change. Collections that were never sent to Tally can still be edited as before.

## v6.205

**Cancelling a posted collection can also cancel its Tally voucher** (Tally posting, off until the owner turns it on)

- New database step `database/migrations/schema_distribution_posting_cancel.sql` and Bridge 1.4.0. When the owner turns on `automatic_cancel_enabled`, the Bridge cancels the Journal in Tally for a posted Distribution collection that was cancelled in Nabiad at least 2 minutes earlier.
- The Bridge reads the voucher from Tally first. If it is already cancelled (done by hand), it only records that. Otherwise it reserves the cancel once, sends it, reads the voucher back and records it only when Tally shows it cancelled. An unconfirmed attempt is never sent again; it waits for the Admin.
- If anything does not match (voucher missing, Master ID or number changed, Tally error), the app shows "Action needed" with the reason, and "Mark Tally action complete" works as before.
- New chips in Collection Entry: "Cancel queued", "Verifying cancel", "Cancelled" (in Tally) and "Action needed" with the reason.
- A collection whose Tally voucher has been cancelled can no longer be approved again; enter a new collection instead.

Until the database step is applied and the switch is on, nothing changes: cancelled collections keep the manual Tally step.

## v6.204

**A collection sent to Tally can no longer be deleted** (financial integrity fix)

- In Collection Entry, the Admin delete button is hidden for a collection that is in Tally posting (queued, posted, in review or awaiting manual action).
- Delete re-checks the posting status first. If the collection was sent to Tally after the page loaded, or the status cannot be checked, delete is refused with a message to cancel instead. Cancelling keeps the "Manual Tally action pending" step visible.
- Why: on 2026-11-28 a posted test collection (৳1,000) was deleted, which left a verified posting with no record in Nabiad.

No database, schema or Tally posting change. Collections that were never sent to Tally can still be deleted as before.

## v6.203

**2FA check fails closed** (security fix)

- If the app cannot confirm two-step verification at start-up, it now stops on a screen with "Try again" and "Sign out" instead of opening, cached data included. Before, an error during the check let the app continue.
- A user who has 2FA must enter the code before anything is shown. Offline, the app reads the session saved on the device: if it was verified with 2FA (or the user has no 2FA and is not Admin or Boss), offline use works as before. Otherwise it asks to connect to the internet.
- Admin and Boss must finish 2FA setup. If setup cannot start, the app no longer opens with a "turn it on later" message.
- A 2FA factor added on another device is now asked for on this one too.
- Login, 2FA setup in Settings, and the Admin "reset 2FA" recovery are unchanged. Demo mode has no 2FA.

No database, schema, Tally posting or stored-data change. The database still refuses data to a session without 2FA for any user who has 2FA turned on.

## v6.202

**Audit and Security code split out of `app.js`** (code organization, no visible change)

- The audit log, the Audit & Security page with its Backup and Security tabs, backup restore, sessions and their API calls move unchanged from `src/app.js` into the new `src/audit.js`, loaded right after `app.js`. `app.js` shrinks by 592 lines.
- Permission checks are unchanged, and the database still enforces them.
- The service worker caches the new file for offline use; the performance budget covers it.

No database, schema, Tally posting or stored-data change.

## v6.201

**Bank and Cheque report code split out of `app.js`** (code organization, no visible change)

- The Bank and Cheque report page and its interactive dashboards move unchanged from `src/app.js` into the new `src/reports.js`, loaded after `cash.js`. `app.js` shrinks by 302 lines.
- The service worker caches the new file for offline use; the performance budget covers it.

No database, schema, Tally posting or stored-data change.

## v6.200

**Cash pages' code split out of `app.js`** (code organization, no visible change)

- The Cash daily record, summary board, category reports and the Cash Register with Tally cash vouchers, plus the shared amount parser, move unchanged from `src/app.js` into the new `src/cash.js`, loaded after `collection.js` and before `cashbook.js`. `app.js` shrinks by 661 lines.
- The service worker caches the new file for offline use; the performance budget covers it.

No database, schema, Tally posting or stored-data change.

## v6.199

**Distribution Collection code split out of `app.js`** (code organization, no visible change)

- The Distribution Collection module (daily record, approval, summary, report, parties) and the shared A4 report-sheet helpers move unchanged from `src/app.js` into the new `src/collection.js`, loaded right after `app.js`. `app.js` shrinks by 884 lines.
- The service worker caches the new file for offline use; the performance budget covers it.

No database, schema or stored-data change.

## v6.198

**App code moved to `src/`** (repository structure, no visible change)

- `app.js`, `i18n.js`, `inv.js`, `tally.js`, `cashbook.js`, `cheque-verification.js`, `style.css`, `inv.css`, `cashbook.css` and `tally.css` now live in `src/`. `index.html`, the service worker's offline list and install check, and the app's own version detection point at the new paths in the same release.
- `index.html`, `sw.js`, `config.js` and `manifest.json` stay at the root.
- The app looks and works the same; phones update to v6.198 the usual way.

No database, schema or stored-data change.

## v6.197

**App icons moved to `assets/icons/`** (repository structure, no visible change)

- `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `badge-96.png` and `favicon-32.png` now live in `assets/icons/`. Every reference moved with them: the page head, the PWA manifest, the service worker's offline list, notification icons, the sign-in and sidebar logo, and report headers.
- `favicon.ico` and `apple-touch-icon.png` stay at the root, because browsers and iOS request them there by default.
- The app looks and works the same. Installed apps pick up the new icon paths with this update.

No database, schema or stored-data change.

## v6.196

**Collection Entry list toolbar: wider search, fits any panel width** (frontend only)

- The search box now gets all the room left after the tabs, instead of being squeezed. Tabs are slightly more compact.
- The toolbar follows the width of the list panel, not the screen: wide panel = tabs, search and View / Export on one line; narrower panel = tabs on the first line, search and View / Export together on the second; phones keep their own layout.

No database, schema or stored-data change.

## v6.195

**Collection Entry polish** (frontend only)

- After you pick an Account, the box shows `CODE (HOLDER)`, e.g. `DBBL-017 (NABIAD DISTRIBUTION LTD)`. The saved account is still the plain code, so lists, chips and Tally mapping are unchanged.
- The list toolbar (All / Pending / Approved / Cancelled, search, View / Export) stays on one line on wide screens, with a smaller search box.

No database, schema or stored-data change.

## v6.194

**Editable item rates on inventory orders** (frontend only)

- In the Niramoy / Distribution order form every item line has a **carton rate** and a **piece rate**. Type either one: the other follows (pieces per carton come from the item name, e.g. `-30p`, `-144p`). Items without a pieces count keep the carton rate only.
- Use it for offer, slab or party rates. A rate that differs from the item's standard rate is highlighted, shows the standard rate under it, and **↺** puts the standard rate back.
- **Who can change a line rate:** anyone who can save that order, i.e. Admin, and Staff with Inventory *Entry* (new orders) or *Edit* (existing orders) access. Boss stays read-only. Month locks and the cancelled-order rule still apply. The standard rate in **Items & rates** stays Admin-only.
- The same applies to the rate box in Quick entry.
- Saved orders keep their line rates; order value is still calculated by the database from quantity × rate. Changes appear in the audit log as before.
- New `tools/inventory-rate-test.js` (runs in CI) and made-up inventory demo data.

No database, schema or stored-data change: the order line already stored its own rate.

## v6.193

**Release: What's new, system status and automated UI testing** (frontend only)

- **What's new panel.** Shown once after each release on the dashboard (never over a half-filled form). Reopen it any time from **Settings → App & data**, the Ctrl K search ("what's new") or **Shift N**.
- **Settings → App & data** shows the exact version and release date, and whether offline mode is ready on this device.
- **Ctrl K search** also finds *What's new* and *Keyboard shortcuts*.
- Includes v6.192: skip-to-content button, screen-reader announcements for page changes and messages, `?` keyboard shortcut help.
- **Automated UI smoke test** (`tools/ui-smoke-test.js`, runs in CI): demo mode with made-up sample data, every page for Admin, Staff and Boss, at phone (390 px) and desktop (1366 px) width, light and dark, বাংলা and English. It fails on any script error, failed request or sideways page scroll. 576 page views, 0 problems.
- **Release workflow**: a GitHub Release is created automatically for each new version on `main`; existing tags are never overwritten.
- README brought up to date (version, checks, releases).

Not changed: database schema, Supabase settings, Tally posting, the Windows Bridge, backups, and stored data. No migration is needed.

## v6.192

- Skip-to-content button and `main` landmark; route changes announced to screen readers.
- Toasts announce themselves (`role=alert` for errors, `status` otherwise).
- `?` opens a keyboard shortcut help dialog.

## v6.104 – v6.191

See the release notes table in the README and the merged pull requests (#94 – #174).
