/* Real accountModal and suggestion widget in Chromium, with synthetic accounts
 * and a mocked save API. No production database/network calls. */
const fs = require("fs"), path = require("path"), assert = require("assert/strict");
const { chromium } = require("playwright");
const source = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8");
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, "missing source section: " + start);
  return source.slice(a, b);
}
const script = [
  `const $ = (s,r=document) => r.querySelector(s), $$ = (s,r=document) => [...r.querySelectorAll(s)];
  const norm = s => String(s ?? "").trim().toLowerCase();
  const esc = s => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
  const bi = (bn,en) => en, ico = () => "", brandOf = () => ({c1:"",c2:"",s:""});
  const S = {accounts:[]}, API = {upsertAccount: async row => { window.saved = row; }};
  const toast = () => {}, ask = () => true, reload = async () => {};
  function modal(html, cb) {
    document.body.innerHTML = '<section id="fixture"><div class="modal">'+html+'</div></section>';
    cb($("#fixture"), () => {});
  }`,
  section("let suggestionId = 0;", "const acItems ="),
  section("const chequeDigits =", "function chequeNumber("),
  section("const BANKS =", "async function copyText("),
  section("function accountModal(", "/* ---------- account directory"),
  `window.openAccount = (accounts, account = null) => { S.accounts = accounts; accountModal(account); };
   window.searchText = bankBranchSearchText;
   window.master = BANK_BRANCH_MASTER;`
].join("\n");

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath: process.env.CHROMIUM_EXECUTABLE_PATH} : {});
  try {
    const page = await browser.newPage();
    await page.setContent("<style>.hide{display:none}</style>");
    await page.addScriptTag({content:script});
    const ibbl = "Islami Bank Bangladesh PLC", canonical = "Kawranbazar Branch, Dhaka";
    const fixture = [
      {bank:ibbl, branch:"Kawran Bazar Branch", code:"IBBL-001"},
      {bank:ibbl, branch:"Karwan Bazar", code:"IBBL-002"},
      {bank:"BRAC Bank PLC", branch:"Gulshan Branch", code:"BBL-003"},
      {bank:"BRAC Bank PLC", branch:"Gulshan Branch", code:"BBL-004"}
    ];
    const open = async (accounts = [], account = null) => page.evaluate(([rows,a]) => window.openAccount(rows,a), [accounts,account]);
    const bank = page.locator("#a-b"), branch = page.locator("#a-br"), routing = page.locator("#a-r"), swift = page.locator("#a-w");
    const selectBank = async name => { await bank.fill(name); await bank.press("Enter"); };
    const branchList = page.locator("#a-br + .sg-list");
    for (const alias of ["Kawran Bazar", "Karwan Bazar", "Kawranbazar", "Karwan Bazar Branch", "125262536", "IBBLBDDH222", "222"]) {
      await open(alias === "Kawran Bazar" ? [] : fixture);
      await selectBank(ibbl); await branch.fill(alias);
      assert.equal(await branchList.locator("[data-i]").count(), 1, alias + " must find one canonical result");
      assert.match(await branchList.innerText(), /Kawranbazar Branch, Dhaka/);
      assert.match(await branchList.innerText(), /125262536/);
      assert.match(await branchList.innerText(), /IBBLBDDH222/);
      if (alias === "Karwan Bazar") await branchList.locator("[data-i]").click();
      else await branch.press("Enter");
      assert.equal(await branch.inputValue(), canonical);
      assert.equal(await routing.inputValue(), "125262536");
      assert.equal(await swift.inputValue(), "IBBLBDDH222");
    }
    console.log("PASS canonical branch, aliases, routing/SWIFT/code search, dedupe, empty account list, keyboard and pointer selection");
    // Existing user-entered financial fields survive selection until explicitly changed.
    await open(fixture); await selectBank(ibbl);
    await routing.fill("123456789"); await swift.fill("IBBLBDDH");
    await branch.fill("Karwan Bazar"); await branch.press("Enter");
    assert.equal(await routing.inputValue(), "123456789");
    assert.equal(await swift.inputValue(), "IBBLBDDH");
    await page.locator("#a-rs").click(); await page.locator("#a-ws").click();
    assert.equal(await routing.inputValue(), "125262536");
    assert.equal(await swift.inputValue(), "IBBLBDDH222");
    await page.locator("#a-h").fill("Synthetic holder");
    await page.locator("#a-n").fill("1234567012");
    assert.equal(await page.locator("#a-c").inputValue(), "IBBL-012");
    await page.locator("#a-ok").click(); 
    const saved = await page.evaluate(() => window.saved);
    assert.equal(saved.branch, canonical);
    assert.equal(saved.routing, "125262536"); assert.equal(saved.swift,"IBBLBDDH222");
    assert.equal(saved.code,"IBBL-012"); assert(!("branchCode" in saved));
    console.log("PASS existing values protected, explicit correction, existing account code/schema and mock save retained");
    await open(fixture); await selectBank("BRAC Bank PLC"); await branch.fill("Karwan Bazar");
    assert.equal(await branchList.locator("[data-i]").count(), 1); // existing account text remains manually selectable
    assert(!((await branchList.innerText()).includes("125262536")));
    await branch.press("Enter");
    assert.equal(await routing.inputValue(),""); assert.equal(await swift.inputValue(),"");
    await branch.fill("Gulshan"); assert.equal(await branchList.locator("[data-i]").count(),1);
    await branch.press("Tab"); assert.equal(await branch.inputValue(),"Gulshan");
    await branch.fill("New manual branch"); await branch.press("Tab");
    assert.equal(await branch.inputValue(),"New manual branch");
    console.log("PASS other banks, legacy branch dedupe, manual entry and Tab behavior");
    const texts = await page.evaluate(rows => rows.map(window.searchText), fixture);
    assert.match(texts[0], /Karwan Bazar/); assert.match(texts[1], /Kawranbazar Branch/);
    assert.equal(texts[2],"Gulshan Branch");
    assert.equal(await page.evaluate(() => window.master.length),1);
    console.log("PASS account finder alias text and single master record");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
