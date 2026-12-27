/* Bank branch master and alias search: no browser, no live data, no network. */
const assert = require("assert/strict"), fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8");
function section(start,end) {
  const a = src.indexOf(start), b = src.indexOf(end,a);
  assert(a >= 0 && b > a, "missing " + start);
  return src.slice(a,b);
}
const ctx = vm.createContext({});
vm.runInContext(section("const chequeDigits =", "function chequeNumber(") +
  section("const BANKS =", "const isMFS =") +
  ";this.api = {BANK_BRANCH_MASTER,bankBranchMatch,bankBranchOptions,bankBranchSearchText,chequeSearchKey};", ctx);
const {BANK_BRANCH_MASTER,bankBranchMatch,bankBranchOptions,bankBranchSearchText,chequeSearchKey} = ctx.api;
const name = "Kawranbazar Branch, Dhaka", bank = "Islami Bank Bangladesh PLC";
const master = BANK_BRANCH_MASTER[0];
assert.equal(BANK_BRANCH_MASTER.length,1);
assert.equal(master.name,name); assert.equal(master.routing,"125262536");
assert.equal(master.swift,"IBBLBDDH222"); assert.equal(master.branchCode,"222");
for (const alias of ["Kawran Bazar","Karwan Bazar","Kawranbazar","KARWAN BAZAR BRANCH, DHAKA","kawran-bazar"]) {
  assert.equal(bankBranchMatch(bank,alias),master);
  assert.equal(bankBranchMatch("BRAC Bank PLC",alias),undefined);
}
assert.equal(bankBranchMatch("Islami Bank Bangladesh Ltd.","Karwan Bazar"),master);
assert.equal(bankBranchMatch("Islami Bank Bangladesh P.L.C.","Kawran Bazar"),master);
assert.equal(bankBranchMatch(bank,"Kawran Bazar Sub-branch"),undefined);
assert.equal(bankBranchOptions(bank,[]).length,1);
assert.equal(bankBranchOptions("BRAC Bank PLC",[]).length,0);
const rows = [{bank,branch:"Karwan Bazar"}, {bank,branch:"Kawran Bazar Branch"}, {bank,branch:name},
  {bank:"BRAC Bank PLC",branch:" GULSHAN Branch "}, {bank:"BRAC Bank PLC",branch:"Gulshan Branch"}, {branch:""}];
const options = bankBranchOptions(bank,rows);
assert.equal(options.length,2); assert.equal(options[0].value,name); assert.equal(options[0].branch,master);
for (const query of ["Kawran Bazar","Karwan Bazar","Kawranbazar","Karwan Bazar Branch","125262536","IBBLBDDH222","222"]) {
  const q = chequeSearchKey(query);
  const matched = options.filter(it => [it.value,it.label,it.sub,...(it.aliases||[])].some(f => chequeSearchKey(f).includes(q)));
  assert.equal(matched.length,1,query); assert.equal(matched[0].value,name,query);
}
assert.equal(bankBranchOptions("BRAC Bank PLC",rows).filter(it => it.branch).length,0);
assert(chequeSearchKey(bankBranchSearchText(rows[0])).includes(chequeSearchKey("Kawranbazar Branch")));
assert(chequeSearchKey(bankBranchSearchText(rows[1])).includes(chequeSearchKey("Karwan Bazar Branch")));
assert.equal(bankBranchSearchText({bank:"BRAC Bank PLC",branch:"Kawran Bazar"}),"Kawran Bazar");
console.log("PASS verified single master record, aliases, branch-code/routing/SWIFT search, bank isolation, dedupe, legacy options & directory search");
