#!/usr/bin/env node
/* v6.258: a Sales collection / order is saved once, even when Save is sent again (failed slip, lost answer).
 * Runs seSaveOnce from src/sales-entry.js against a fake Supabase table with a primary key. node tests/unit/save-once-test.js */
"use strict";
const fs = require("fs"), assert = require("assert");
const src = fs.readFileSync(require("path").join(__dirname, "../../src/sales-entry.js"), "utf8");
const m = src.match(/async function seSaveOnce\(table, id, newId, row\) \{[\s\S]*?\n\}/);
assert(m, "seSaveOnce not found");
const rows = new Map(); let calls = [];
const sb = { from: t => ({
  insert: r => ({ select: async () => { calls.push("insert"); if (rows.has(r.id)) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } }; rows.set(r.id, { ...r }); return { data: [{ ...r }], error: null }; } }),
  update: r => ({ eq: (k, v) => ({ select: async () => { calls.push("update"); const o = rows.get(v); if (!o) return { data: [], error: null }; Object.assign(o, r); return { data: [{ ...o }], error: null }; } }) }) }) };
const seSaveOnce = eval("(" + m[0] + ")");
(async () => {
  const a = await seSaveOnce("dist_collections", null, "n1", { amount: 100 });
  assert.deepStrictEqual([a.id, rows.size, calls], ["n1", 1, ["insert"]]); console.log("ok   first save inserts with the form's id");
  calls = []; const b = await seSaveOnce("dist_collections", null, "n1", { amount: 120 });
  assert.deepStrictEqual([b.id, b.amount, rows.size, calls], ["n1", 120, 1, ["insert", "update"]]); console.log("ok   Save again with the same id (answer was lost): no second row, the first is updated");
  calls = []; await seSaveOnce("dist_collections", "n1", "n2", { amount: 130 });
  assert.deepStrictEqual([rows.size, rows.get("n1").amount, calls], [1, 130, ["update"]]); console.log("ok   edit of an existing row updates it");
  calls = []; await seSaveOnce("dist_collections", null, "n2", { amount: 100 });
  assert.strictEqual(rows.size, 2); console.log("ok   a new form id (after Clear) is a new collection, even with the same amount");
  await assert.rejects(seSaveOnce("dist_collections", "gone", null, { amount: 1 }), /policy/); console.log("ok   update the office already locked (no row back) still errors");
  console.log("\nall save-once checks passed");
})().catch(e => { console.error(e); process.exit(1); });
