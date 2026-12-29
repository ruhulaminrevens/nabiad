/* NABIAD — new figures from Tally reach an open page by themselves, and a company renamed in Tally shows its new name (v6.305).
   Loaded right after app.js; pl.js, roi.js, boss.js, boss-reports.js, parties.js, tally.js and dash register their loader with tlPage().
   How: every 20 seconds an open Tally page asks tally_live_mark() (one tiny read) when the last change came. Only when that moved
   are this page's own figures read again, in the background; the page is redrawn when they differ and nobody is typing in it. */
const TL = { names: {}, at: null, page: null, tok: 0, since: 0, quiet: false, asked: 0, done: 0, due: false, changed: false, redraw: 0, moved: {}, busy: false, wait: 20000, touch: 0 };
const TL_ASK = 20000, TL_GAP = 45000, TL_IDLE = 4000;

/* the name Tally uses now; the first name stays the key for every request, filter and saved choice */
const tco = n => TL.names[n] || n;
/* a page hands over its loader. free = it also shows lists that are not kept in the cache, so it is reloaded on every change */
function tlPage(load, free, tok = ROUTE_TOK) { if (tok === ROUTE_TOK) TL.page = { load, free, tok }; }
/* the grey placeholder, but not over figures that are only being renewed */
const tlSkel = (el, html) => { if (!TL.quiet) el.innerHTML = html; };

const TL_LBL = GRP_CO.map(r => r[1]);
function tlNames(names) {
  if (JSON.stringify(names) === JSON.stringify(TL.names)) return false;
  const was = TL.names, lbl = GRP_CO.map(r => r[1]); TL.names = names; TL.moved = {};      // moved: shown until now -> to show
  GRP_CO.forEach((r, i) => { const k = Object.keys(names).find(n => r[0].test(n)), now = k && names[k]; r[1] = now && now.toLowerCase() !== k.toLowerCase() ? now : TL_LBL[i]; });
  Object.keys({ ...was, ...names }).forEach(k => { TL.moved[was[k] || k] = tco(k); }); GRP_CO.forEach((r, i) => { TL.moved[lbl[i]] = r[1]; });
  return true;
}

const tlKept = () => typeof PT_CACHE === "undefined" || typeof tdMem === "undefined" ? [] : [
  ...Object.keys(DCACHE).filter(k => /^(gbi|gpl|roi|rc|tgrp):|^tlopen$/.test(k)).map(k => ({ e: DCACHE[k], drop: () => delete DCACHE[k], ask: () => DCACHE[k].fn().then(v => ({ v, t: v?.data })), old: DCACHE[k].v?.data })),
  ...[...PT_CACHE.entries()].map(([k, e]) => ({ e, drop: () => PT_CACHE.delete(k), ask: async () => { const { data, error } = await sb.rpc(e.name, e.args); if (error) throw error; return { data, t: data }; }, old: e.data })),
  ...[...tdMem.entries()].filter(([k]) => k.split("|")[1] !== "tally_voucher_filters").map(([k, e]) => { const [, name, ...a] = k.split("|");
    return { e, drop: () => tdMem.delete(k), ask: async () => { const { data, error } = await sb.rpc(name, JSON.parse(a.join("|"))); if (error) throw error; return { v: { data, error: null, missing: false }, t: data }; }, old: e.v?.data }; })];

/* read this page's figures again (others are simply forgotten). TL.changed = something is different; TL.due = one read failed, try again */
async function tlRenew(since) {
  await Promise.allSettled(tlKept().map(async x => {
    if ((x.e.u || x.e.t) < since) return x.drop();
    const was = x.e.s ?? JSON.stringify(x.old), { t, ...n } = await x.ask(), s = JSON.stringify(t);
    Object.assign(x.e, n, { t: Date.now(), s }); if (s !== was) TL.changed = true;      // stays set until the page is redrawn, also when another read fails
  })).then(r => { if (r.some(x => x.status === "rejected")) TL.due = true; });
}
const tlBusyUser = () => Date.now() - TL.touch < TL_IDLE || !!$("#modal-root")?.firstElementChild || !!document.activeElement?.closest?.("#view input:not([type=date], [type=month], [type=checkbox], [type=radio]), #view textarea, #view [contenteditable]")
  || !!String(getSelection?.() || "") || matchMedia("print").matches || !!$("#view .td-vx");
function tlRedraw() {
  const v = $("#view"), y = window.scrollY, p = TL.page; if (!v || !p) return;
  v.style.minHeight = v.offsetHeight + "px"; v.classList.add("tl-quiet"); TL.quiet = true;
  let r; try { r = p.load(); } catch (e) { console.warn(e); } finally { TL.quiet = false; }
  Promise.resolve(r).catch(() => { }).then(() => requestAnimationFrame(() => { v.style.minHeight = ""; if (p.tok === ROUTE_TOK && Math.abs(window.scrollY - y) > 2) window.scrollTo({ top: y, behavior: "instant" }); setTimeout(() => v.classList.remove("tl-quiet"), 700); }));
}
async function tlTick() {
  if (DEMO && !TL.test || TL.busy || document.hidden || !navigator.onLine || !S.me || isSales() || !sb) return;
  const here = TL.page && TL.page.tok === ROUTE_TOK ? TL.page : null, now = Date.now(), tok = ROUTE_TOK;
  TL.busy = true;
  try {
    if (now - TL.asked >= TL.wait && (here || !TL.asked)) {
      TL.asked = now; const { data, error } = await sb.rpc("tally_live_mark");
      if (error) { TL.wait = /^(PGRST202|42501|42883)$/.test(error.code) ? 600000 : TL_ASK; return; }          // not set up yet, or no access: the pages work as before
      TL.wait = TL_ASK;
      const renamed = tlNames(data?.names || {});
      if (TL.at && data?.at !== TL.at) TL.due = true;
      TL.at = data?.at || TL.at;
      if (renamed && here) { tlOptions(); TL.redraw = tok; }
    }
    if (!TL.due || !here || tok !== ROUTE_TOK || Date.now() - TL.done < TL_GAP || tlBusyUser()) return;
    TL.due = false; TL.done = Date.now();
    TL.changed = false; await tlRenew(TL.since);
    if (tok === ROUTE_TOK && (TL.changed || here.free)) TL.redraw = tok;
    tlDraw();
  } catch (e) { console.warn("tally live", e); } finally { TL.busy = false; }
}
const tlDraw = () => { if (TL.redraw && TL.redraw !== ROUTE_TOK) TL.redraw = 0; if (TL.redraw && !tlBusyUser()) { TL.redraw = 0; tlRedraw(); } };
/* company pickers stand outside a page's loader: give their options the new names */
function tlOptions() { $$("#view select option").forEach(o => { const now = TL.moved[o.text]; if (now) { o.value = o.value; o.text = now; } }); }
setInterval(() => { tlDraw(); tlTick(); }, 3000);
["pointerdown", "keydown", "wheel", "touchmove"].forEach(e => document.addEventListener(e, () => { TL.touch = Date.now(); }, { capture: true, passive: true }));
