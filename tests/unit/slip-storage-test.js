#!/usr/bin/env node
/* v6.254: deposit slip photos go to Storage (cheque-photos/slips/<collection>/…); the row keeps only the path.
 * Runs SbAPI.seSlipSave from src/sales-entry.js against a fake Supabase client. node tests/unit/slip-storage-test.js */
"use strict";
const fs = require("fs"), assert = require("assert");
const src = fs.readFileSync(require("path").join(__dirname, "../../src/sales-entry.js"), "utf8");
const m = src.match(/async seSlipSave\(id, img, note, key\) \{[\s\S]*?\n    const \{ error \} = await sb\.from\("dist_collection_slips"\)\.upsert\(row\); if \(error\) throw error; \},/);
assert(m, "seSlipSave not found");
const calls = []; let upErr = null;
const seExists = eval(src.match(/const seExists = (e => [^\n]+);/)[1]);
const sb = { storage: { from: b => ({ upload: async (p, blob, o) => { calls.push({ up: b, p, size: blob.size, type: o.contentType, upsert: o.upsert }); return upErr ? { error: upErr } : {}; } }) },
  from: t => ({ upsert: async r => { calls.push({ t, r }); return {}; } }) };
const api = eval("({" + m[0] + "})");
(async () => {
  await api.seSlipSave("c1", "data:image/png;base64," + Buffer.from("hello").toString("base64"), "n");
  assert.deepStrictEqual([calls[0].up, calls[0].size, calls[0].type, calls[0].upsert], ["cheque-photos", 5, "image/png", false]);
  assert.match(calls[0].p, /^slips\/c1\/\d+\.png$/);
  assert.strictEqual(calls[1].r.img, null); assert.strictEqual(calls[1].r.path, calls[0].p); console.log("ok   new photo: uploaded to Storage, row has the path and no image");
  calls.length = 0; await api.seSlipSave("c1", "https://x.supabase.co/storage/v1/object/sign/a", "n2");
  assert.strictEqual(calls.length, 1); assert(!("path" in calls[0].r) && !("img" in calls[0].r)); console.log("ok   edit without a new photo keeps the saved file");
  calls.length = 0; await api.seSlipSave("c1", null, "n3");
  assert.deepStrictEqual([calls.length, calls[0].r.path, calls[0].r.img], [1, null, null]); console.log("ok   note only: no upload");
  await assert.rejects(api.seSlipSave("c1", "javascript:alert(1)", "x"), /slip_image_bad/); console.log("ok   non-image refused");
  /* v6.258: one file name per picked photo, so a retry reuses it; "already exists" from the first try is fine */
  const png = "data:image/png;base64," + Buffer.from("hello").toString("base64");
  calls.length = 0; await api.seSlipSave("c1", png, "n", "k1abcdef"); await api.seSlipSave("c1", png, "n", "k1abcdef");
  assert.strictEqual(calls[0].p, "slips/c1/k1abcdef.png"); assert.strictEqual(calls[2].p, calls[0].p); console.log("ok   retry of the same photo uses the same file path");
  calls.length = 0; upErr = { statusCode: "409", message: "The resource already exists" }; await api.seSlipSave("c1", png, "n", "k1abcdef");
  assert.strictEqual(calls[1].r.path, "slips/c1/k1abcdef.png"); console.log("ok   file already uploaded by the first try: the slip row is still written");
  upErr = { statusCode: "403", message: "new row violates row-level security policy" }; await assert.rejects(api.seSlipSave("c1", png, "n", "k1abcdef"), e => /row-level security/.test(e.message)); upErr = null; console.log("ok   any other upload error still stops the save");
  calls.length = 0; await api.seSlipSave("c1", png, "n", "../evil"); assert.match(calls[0].p, /^slips\/c1\/\d+\.png$/); console.log("ok   a bad key falls back to a time name");
  console.log("\nall slip storage checks passed");
})().catch(e => { console.error(e); process.exit(1); });
