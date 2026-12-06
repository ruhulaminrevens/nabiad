#!/usr/bin/env node
/* Real Chromium, two same-origin tabs, actual Outbox source, synthetic rows only. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const http = require("http");
const { chromium } = require("playwright");
const src = fs.readFileSync(path.join(__dirname, "../../src/app.js"), "utf8");
const from = src.indexOf("function clearUserStorage()");
const to = src.indexOf("const DEAD_LABEL =");
assert(from >= 0 && to > from);
const snippet = src.slice(from, to);
const boot = [
  'const CACHE_KEY="fixture", DEMO=false, CUR="dash", S={me:{id:"A"},viewAs:null};',
  'const balCache=new Map(), DCACHE={};',
  'const bi=(bn,en)=>en, toast=()=>{}, syncBadge=()=>{}, reload=async()=>{}, refreshBadges=()=>{}, route=()=>{}, viewAsDenied=()=>new Error("viewAs");',
  'const posted=[]; const sb={auth:{getSession:async()=>({data:{session:{user:{id:S.me.id}}}}),refreshSession:async()=>({data:{session:null}})},from:()=>({insert:async p=>{posted.push(p.id);await new Promise(r=>setTimeout(r,15));return {error:null};}})};',
  snippet,
  'window.fixture={Outbox,S,posted};'
].join("\n");

(async()=>{
  const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html");res.end("<!doctype html><title>Outbox fixture</title>");});
  let browser;
  try {
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
    browser=await chromium.launch();
    const ctx=await browser.newContext({serviceWorkers:"block"});
    const a=await ctx.newPage(), b=await ctx.newPage();
    const base="http://127.0.0.1:"+server.address().port+"/";
    for(const page of [a,b]){
      await page.goto(base);
      await page.addScriptTag({content:boot});
      assert(await page.evaluate(()=>!!navigator.locks?.request));
    }
    await b.evaluate(()=>{fixture.S.me={id:"B"};});
    const enqueue=(page,prefix)=>page.evaluate(async prefix=>{
      await Promise.all(Array.from({length:20},(_,i)=>fixture.Outbox.add("dcol",{id:prefix+i})));
    },prefix);
    await Promise.all([enqueue(a,"a"),enqueue(b,"b")]);
    const snapshot=await a.evaluate(()=>fixture.Outbox.list().map(x=>[x.u,x.p.id]));
    assert.strictEqual(snapshot.length,40);
    assert.strictEqual(new Set(snapshot.map(x=>x[1])).size,40);
    assert.strictEqual(await a.evaluate(()=>fixture.Outbox.count()),20);
    assert.strictEqual(await b.evaluate(()=>fixture.Outbox.count()),20);
    console.log("PASS real multi-tab enqueue and owner isolation");
    await b.evaluate(()=>{fixture.S.me={id:"A"};});
    await Promise.all([
      a.evaluate(()=>fixture.Outbox.flush()),
      b.evaluate(()=>fixture.Outbox.flush())
    ]);
    const ids=(await a.evaluate(()=>fixture.posted)).concat(await b.evaluate(()=>fixture.posted));
    assert.strictEqual(ids.length,20);
    assert.strictEqual(new Set(ids).size,20);
    assert(ids.every(x=>x.startsWith("a")));
    assert.strictEqual(await a.evaluate(()=>fixture.Outbox.count()),0);
    await b.evaluate(()=>{fixture.S.me={id:"B"};});
    assert.strictEqual(await b.evaluate(()=>fixture.Outbox.count()),20);
    console.log("PASS real cross-tab flush exclusion; other owner queue retained");
    await ctx.close();
  } finally {
    if(browser)await browser.close();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
