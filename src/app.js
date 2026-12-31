/* NABIAD Smart Finance Suite  (single-page app, no build step) */
"use strict";
const CFG = window.NABIAD_CONFIG || {};
const DEMO = !CFG.SUPABASE_URL;
const STATUSES = ["Pending","Cleared","Bounced","Returned-Cash","Cancelled","Stopped"];
const PURPOSES = ["Cash Withdrawal (ক্যাশ উত্তোলন)","Own A/C Transfer (নিজ অ্যাকাউন্টে জমা)","Supplier Payment (সাপ্লায়ার পেমেন্ট)","Rent (ভাড়া)","Loan/EMI (লোন কিস্তি)","Inter-company (সহযোগী প্রতিষ্ঠান)","Zakat/Donation (যাকাত/দান)","Cancelled/Spoiled (বাতিল/নষ্ট পাতা)"];
/* v6.24 — user-added purposes (shared in DB table cheque_purposes, cached per device) */
let PURP_X = []; try { PURP_X = JSON.parse(localStorage.getItem("nb_purp_v2") || "[]"); } catch (e) {}
const pKey = p => String(p || "").split(" (")[0].trim().toLowerCase();
/* v6.55 — a used purpose is added only if no listed purpose has the same key (e.g. "Cancelled/Spoiled" vs "Cancelled/Spoiled (বাতিল/নষ্ট পাতা)") */
const allPurposes = (withUsed) => { const l = [...(PURP_X.length ? PURP_X : PURPOSES)]; if (withUsed) { const ks = new Set(l.map(pKey)); (S.cheques || []).forEach(c => { if (c.purpose && !ks.has(pKey(c.purpose))) { ks.add(pKey(c.purpose)); l.push(c.purpose); } }); } return l; };
async function loadPurposes() { try { const x = await API.purposes(); PURP_X = x; if (!DEMO) localStorage.setItem("nb_purp_v2", JSON.stringify(x)); } catch (e) {} }
const TAKERS = ["Foysal","Sourov","Sadik","Tushar","Sohan","Omi","Aslam","Boss","Others"];
const BN_M = ["জানু","ফেব্রু","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টে","অক্টো","নভে","ডিসে"];

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => (n === null || n === undefined || n === "" || isNaN(n)) ? "" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const money0 = n => (n === null || n === undefined || isNaN(n)) ? "0" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const dmy = s => s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : "";
const dmy2 = s => s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(2, 4)}` : "";
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5);
const num = v => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return isNaN(n) ? 0 : n; };
/* typed arithmetic in money cells: "4,93,582+500", "1,20,000-10000", "5000*2", brackets ok. evalExpr → number or null (not valid yet) */
function evalExpr(src) {
  const s = String(src ?? "").replace(/[,\s৳]/g, "").replace(/[−–—]/g, "-").replace(/[×xX]/g, "*").replace(/÷/g, "/");
  if (!s || !/^[0-9.+\-*/()]+$/.test(s)) return null;
  let i = 0;
  const factor = () => {
    if (s[i] === "+" || s[i] === "-") { const sg = s[i++] === "-" ? -1 : 1, f = factor(); return f === null ? null : sg * f; }
    if (s[i] === "(") { i++; const v = expr(); if (v === null || s[i] !== ")") return null; i++; return v; }
    const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) return null; i += m[0].length; return parseFloat(m[0]);
  };
  const term = () => { let v = factor(); while (v !== null && (s[i] === "*" || s[i] === "/")) { const op = s[i++], r = factor(); if (r === null || (op === "/" && r === 0)) return null; v = op === "*" ? v * r : v / r; } return v; };
  const expr = () => { let v = term(); while (v !== null && (s[i] === "+" || s[i] === "-")) { const op = s[i++], r = term(); if (r === null) return null; v = op === "+" ? v + r : v - r; } return v; };
  const out = expr(); return out !== null && i === s.length && Number.isFinite(out) ? Math.round(out * 100) / 100 : null;
}
const exprTail = s => String(s ?? "").replace(/[\s+\-*/×÷xX−.(]+$/, "");
const ev = s => { const t = evalExpr(s); if (t !== null) return t; const u = evalExpr(exprTail(s)); return u === null ? 0 : u; };
const exprOk = s => evalExpr(s) !== null || evalExpr(exprTail(s)) !== null;
const hasOp = s => /[0-9).]\s*[+\-*/×÷−xX]/.test(String(s ?? "").replace(/,/g, ""));
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const purposeKey = p => { const s = String(p || "").toLowerCase(); return s.startsWith("cash") ? "cash" : s.startsWith("own") ? "own" : (s.startsWith("cancel") || s.startsWith("blank")) ? "cancel" : s.startsWith("supplier") ? "supplier" : "other"; };
function toast(msg, kind = "ok") { const t = document.createElement("div"); t.className = "toast " + kind; t.setAttribute("role", kind === "err" ? "alert" : "status"); t.innerHTML = `<i>${kind === "err" ? "!" : kind === "info" ? "i" : "✓"}</i><span></span>`; t.lastChild.textContent = tr(String(msg)).replace(/^✔\s*/, ""); $("#toasts").appendChild(t); setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 260); }, kind === "err" ? 6000 : 2800); return t; }
const ask = m => confirm(tr(m));
function overlayKeys(panel, close) {
  panel.addEventListener("keydown", e => {
    if (e.defaultPrevented) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const controls = $$('a[href],button,input,select,textarea,summary,[tabindex]', panel)
      .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (!first || (e.shiftKey ? e.target === first || e.target === panel : e.target === last)) {
      e.preventDefault(); (e.shiftKey ? last || panel : first || panel).focus();
    }
  });
}
function modal(html, onMount) {
  const root = $("#modal-root"), opener = document.activeElement;
  root.innerHTML = `<div class="mback"><div class="modal" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  const panel = $(".modal", root), title = $("h2", panel);
  if (title) { title.id ||= "modal-title"; panel.setAttribute("aria-labelledby", title.id); }
  const actions = $(".modal-actions", panel);
  if (actions && title && !$(".modal-body", panel)) {
    const body = document.createElement("div");
    body.className = "modal-body";
    actions.remove();
    title.remove();
    body.append(...panel.childNodes);
    panel.append(title, body, actions);
  }
  const close = () => {
    if (!panel.isConnected) return;
    window.NMotion?.modalOut?.(root.firstElementChild);
    root.replaceChildren();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  overlayKeys(panel, close);
  $(".mback", root).addEventListener("mousedown", e => { if (e.target.classList.contains("mback")) close(); });
  panel.focus({ preventScroll: true });
  onMount && onMount(root, close); return close;
}
function loadScript(src) { if (/html2canvas/.test(src)) window.NMotion?.settle(); return new Promise((res, rej) => { if (document.querySelector(`script[data-s="${src}"]`)) return res(); const s = document.createElement("script"); s.src = src; s.dataset.s = src; s.onload = res; s.onerror = () => rej(new Error("Load failed: " + src)); document.head.appendChild(s); }); }
/* ---------- v6.41: profile pictures ---------- */
const AVA_RX = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
/* v6.237: brand (logo, name, tagline) set by the Admin; cached on the device so it shows at once */
const BRAND_DEF = { name: "NABIAD", tagline: "Smart Finance Suite", logo: null, theme: null };
let APP_BRAND = (() => { try { const b = JSON.parse(localStorage.getItem("nabiad_brand") || "null"); if (b && typeof b.name === "string") return { ...BRAND_DEF, ...b }; } catch { } return { ...BRAND_DEF }; })();
/* 6.236 -> 6.2.36 (internal versions keep one dot; the last two digits run 01-99, then the middle digit goes up: 6.299 -> 6.301) */
const vFmt = v => { const m = String(v || "").match(/^(\d+)\.(\d)(\d{2})$/); return m ? `${m[1]}.${m[2]}.${m[3]}` : String(v || ""); };
const brandLogo = () => (typeof APP_BRAND.logo === "string" && APP_BRAND.logo.length <= 262144 && AVA_RX.test(APP_BRAND.logo)) ? APP_BRAND.logo : "assets/icons/nabiad-n.svg";
const brandFull = () => [APP_BRAND.name, APP_BRAND.tagline].filter(Boolean).join(" ");
const appVer = () => "v" + vFmt(RUN_V || RELEASE_NOTES[0].v);
const brandMark = () => APP_BRAND.logo ? `<div class="logo"><img src="${esc(brandLogo())}" alt="${esc(APP_BRAND.name)}"></div>` : `<div class="logo nb" role="img" aria-label="${esc(APP_BRAND.name)}"><i class="nb-mark"></i></div>`;
/* start-up screen: the same markup as #app in index.html, so the picture does not jump when the app takes over */
const splashHTML = text => `<div class="boot sp" role="status"><div><div class="sp-logo"><i class="nb-mark"></i><svg class="sp-orb" viewBox="0 0 240 240" aria-hidden="true"><defs><linearGradient id="spg" x2="1"><stop offset="0" class="s1"/><stop offset=".55" class="s2"/><stop offset="1" class="s3"/></linearGradient></defs><circle class="sp-tr" cx="120" cy="120" r="108"/><circle class="sp-rg" cx="120" cy="120" r="108" pathLength="100"/></svg></div><i class="nb-word" role="img" aria-label="NABIAD"></i><div class="sp-t">${esc(text)}</div></div></div>`;
const brandHTML = (opts = {}) => `${brandMark()}<div class="brand-t">${APP_BRAND.logo || APP_BRAND.name !== BRAND_DEF.name ? `<b${opts.dark ? ' style="color:var(--txt)"' : ""}>${esc(APP_BRAND.name)}</b>` : `<i class="nb-word" role="img" aria-label="NABIAD"></i>`}${APP_BRAND.tagline ? `<span${opts.dark ? ' class="mut"' : ""}>${esc(APP_BRAND.tagline)}</span>` : ""}${opts.ver ? `<a class="brand-v" href="#/settings" title="${bi("অ্যাপ সংস্করণ", "App version")}">${esc(appVer())}</a>` : ""}</div>`;
const loginBrand = () => `${APP_BRAND.logo ? brandMark() : `<i class="nb-mark"></i>`}${APP_BRAND.logo || APP_BRAND.name !== BRAND_DEF.name ? `<b>${esc(APP_BRAND.name)}</b>` : `<i class="nb-word" role="img" aria-label="NABIAD"></i>`}<span>${esc(APP_BRAND.tagline || "")}</span>`;
function applyBrand() {
  $$(".side .brand").forEach(el => { const t = el.querySelector(".sbtog"); el.innerHTML = brandHTML({ ver: true }); if (t) el.appendChild(t); });
  $$(".lx-logo").forEach(el => { el.innerHTML = loginBrand(); });
  const parts = document.title.split(" · ");
  document.title = (parts.length > 1 ? parts[0] + " · " : "") + brandFull() + " " + appVer();
}
async function loadBrand() {
  if (DEMO || !sb) return;
  try {
    /* "*" so the app works before and after migration 50 (theme column) */
    const { data, error } = await sb.from("app_brand").select("*").eq("id", 1).maybeSingle();
    if (error || !data) return;
    APP_BRAND = { ...BRAND_DEF, name: data.name || BRAND_DEF.name, tagline: data.tagline ?? BRAND_DEF.tagline, logo: data.logo || null, theme: btClean(data.theme) };
    try { localStorage.setItem("nabiad_brand", JSON.stringify(APP_BRAND)); } catch { }
    applyBrand();
    btApply(APP_BRAND.theme, true);
  } catch { }
}
/* v6.244: brand theme (colour templates + custom palette). The Admin picks it on Admin -> Brand; it is saved in app_brand.theme
   and cached on the device (nabiad_bt) so boot-theme.js paints it before the first frame. Only #rrggbb values are accepted. */
const BT_PRESETS = [
  /* "nabiad" = the built-in look (src/look.css): saved as "no theme"; its gradient starts in rose, links stay blue */
  { k: "nabiad", n: "NABIAD Magenta", p: "#216892", s: "#723c70", a: "#0091ad", g: "#b7094c" },
  { k: "indigo", n: "Classic Indigo", p: "#4f46e5", s: "#7c3aed", a: "#0ea5e9" },
  { k: "ocean", n: "Ocean Blue", p: "#2563eb", s: "#0891b2", a: "#22d3ee" },
  { k: "sky", n: "Sky Cyan", p: "#0284c7", s: "#0ea5e9", a: "#67e8f9" },
  { k: "midnight", n: "Midnight Navy", p: "#1e3a8a", s: "#3730a3", a: "#38bdf8" },
  { k: "teal", n: "Teal Mint", p: "#0f766e", s: "#0891b2", a: "#5eead4" },
  { k: "emerald", n: "Emerald", p: "#059669", s: "#0d9488", a: "#a3e635" },
  { k: "forest", n: "Forest Green", p: "#15803d", s: "#166534", a: "#eab308" },
  { k: "royal", n: "Royal Purple", p: "#7c3aed", s: "#a21caf", a: "#f472b6" },
  { k: "rose", n: "Rose Pink", p: "#e11d48", s: "#db2777", a: "#fb923c" },
  { k: "crimson", n: "Crimson Red", p: "#b91c1c", s: "#9f1239", a: "#f97316" },
  { k: "sunset", n: "Sunset Orange", p: "#ea580c", s: "#dc2626", a: "#facc15" },
  { k: "gold", n: "Amber Gold", p: "#b45309", s: "#d97706", a: "#fde047" },
  { k: "graphite", n: "Graphite", p: "#334155", s: "#475569", a: "#38bdf8", side: "dark" }
];
const BT_SWATCH = ["#4f46e5", "#2563eb", "#0284c7", "#0891b2", "#0d9488", "#059669", "#16a34a", "#65a30d", "#ca8a04", "#d97706", "#ea580c", "#dc2626", "#e11d48", "#db2777", "#c026d3", "#9333ea", "#7c3aed", "#475569"];
const btHex = v => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v.toLowerCase() : null;
const btRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const btTo = c => "#" + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
const btMix = (a, b, t) => { const x = btRgb(a), y = btRgb(b); return btTo(x.map((v, i) => v + (y[i] - v) * t)); };
const btA = (h, a) => `rgba(${btRgb(h).join(",")},${a})`;
const btLum = h => { const [r, g, b] = btRgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const btCon = (a, b) => { const x = btLum(a), y = btLum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
/* move c toward `to` until it reaches the contrast `min` against bg (keeps text readable whatever colour is picked) */
const btFit = (c, bg, to, min) => { let t = 0, o = c; while (btCon(o, bg) < min && t < 1) { t = Math.min(1, t + .03); o = btMix(c, to, t); } return o; };
function btClean(t) {
  if (!t || typeof t !== "object") return null;
  const p = btHex(t.p); if (!p) return null;
  const k = t.k === "nabiad" && p === "#4f46e5" ? "indigo" : BT_PRESETS.some(x => x.k === t.k) ? t.k : "custom";   /* before v6.306 "nabiad" was the indigo template */
  return { k, p, s: btHex(t.s) || p, a: btHex(t.a) || btHex(t.s) || p, side: t.side === "dark" ? "dark" : "brand" };
}
const BT_KEYS = ["--pri", "--pri2", "--pri-soft", "--pri-ink", "--grad", "--grad-soft", "--side-bg", "--sh-pri"];
function btVars(t) {
  t = btClean(t); if (!t) return null;
  const { p, s, a } = t, W = "#ffffff", K = "#000000", DS = "#121a31", soft = btMix(p, W, .92), dark = t.side === "dark";
  const lp = btFit(p, W, K, 5), ls = btFit(s, W, K, 3.2), dp = btFit(p, DS, W, 5.2);
  const P0 = BT_PRESETS[0], own = t.k === P0.k && p === P0.p;   // the built-in look, shown as a template or with the dark sidebar
  const grad = own ? `linear-gradient(120deg,${P0.g} 0%,${s} 55%,#007e98 100%)` : `linear-gradient(135deg,${lp} 0%,${ls} 55%,${a} 120%)`;
  const l = {
    "--pri": lp, "--pri2": btMix(lp, K, .14), "--pri-soft": soft, "--pri-ink": btFit(btMix(lp, K, .3), soft, K, 7), "--grad": grad,
    "--grad-soft": `linear-gradient(135deg,${soft},${btMix(s, W, .93)} 60%,${btMix(a, W, .92)})`,
    "--side-bg": own && !dark ? "#ffffff" : dark ? `linear-gradient(185deg,#0f172a 0%,#1e293b 60%,${btMix(p, "#1e293b", .78)} 100%)` : `linear-gradient(185deg,${btMix(p, K, .74)} 0%,${btMix(p, K, .56)} 55%,${btMix(s, K, .5)} 100%)`,
    "--sh-pri": `0 6px 18px ${btA(lp, .32)}`
  };
  const d = {
    "--pri": dp, "--pri2": btMix(dp, W, .25), "--pri-soft": btA(dp, .14), "--pri-ink": btFit(btMix(p, W, .72), DS, W, 9), "--grad": grad,
    "--grad-soft": `linear-gradient(135deg,${btA(p, .18)},${btA(s, .13)} 60%,${btA(a, .12)})`,
    "--side-bg": own && !dark ? "#131622" : dark ? `linear-gradient(185deg,#070b16 0%,#0f172a 60%,${btMix(p, "#0f172a", .82)} 100%)` : `linear-gradient(185deg,${btMix(p, K, .86)} 0%,${btMix(p, K, .72)} 55%,${btMix(s, K, .68)} 100%)`,
    "--sh-pri": `0 6px 18px ${btA(dp, .35)}`
  };
  return { l, d, m: lp };
}
let BT_ON = btClean(APP_BRAND.theme); /* theme painted right now (saved theme, or the Admin's unsaved preview) */
function btApply(theme, save) {
  const r = document.documentElement, v = btVars(theme), set = v ? v[r.dataset.theme === "dark" ? "d" : "l"] : null;
  BT_ON = v ? btClean(theme) : null;
  BT_KEYS.forEach(k => set ? r.style.setProperty(k, set[k]) : r.style.removeProperty(k));
  v ? r.setAttribute("data-brand", BT_ON.k) : r.removeAttribute("data-brand");
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = v ? v.m : r.dataset.theme === "dark" ? "#131622" : "#ffffff";
  if (save) try { v ? localStorage.setItem("nabiad_bt", JSON.stringify(v)) : localStorage.removeItem("nabiad_bt"); } catch { }
}
/* suggest a palette from the logo: the two most common clear colours (grey, white and black pixels are ignored) */
function btFromLogo(src) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      try {
        const N = 48, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"); x.drawImage(im, 0, 0, N, N);
        const d = x.getImageData(0, 0, N, N).data, bins = new Map();
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 200) continue;
          const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (mx - mn < 50 || mx < 50 || mn > 225) continue;
          const key = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5), e = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += r; e.g += g; e.b += b; bins.set(key, e);
        }
        const top = [...bins.values()].sort((p, q) => q.n - p.n).map(e => btTo([e.r / e.n, e.g / e.n, e.b / e.n]));
        if (!top.length) return res(null);
        const p = top[0], s = top.find(h => btCon(h, p) > 1.25 && Math.abs(btLum(h) - btLum(p)) < .35) || btMix(p, "#000000", .2);
        res({ k: "custom", p, s, a: btMix(s, "#ffffff", .35), side: "brand" });
      } catch { res(null); }
    };
    im.onerror = () => res(null);
    im.src = src;
  });
}
const safeAvatarSrc = v => (typeof v === "string" && v.length <= 262144 && AVA_RX.test(v)) ? v : "";
const avaMap = () => (S.ava ||= {});
const avaInit = (n, e) => esc((n || e || "?").trim().slice(0, 1).toUpperCase());
const avaIn = (id, n, e) => { const im = safeAvatarSrc(avaMap()[id]); return im ? `<img src="${esc(im)}" alt="">` : avaInit(n, e); };
const avaEl = (id, n, e, cls = "") => `<div class="ava ${cls}" data-uid="${esc(id)}" data-n="${esc(n || "")}" data-e="${esc(e || "")}">${avaIn(id, n, e)}</div>`;
function refreshAvatars() { $$(".ava[data-uid]").forEach(a => { a.innerHTML = avaIn(a.dataset.uid, a.dataset.n, a.dataset.e); a.classList.toggle("has", !!safeAvatarSrc(avaMap()[a.dataset.uid])); }); }
async function loadAvatars() {
  try { if (S.me) { const c = safeAvatarSrc(localStorage.getItem("nabiad_ava_" + S.me.id)); if (c) avaMap()[S.me.id] = c; } } catch { }
  try { const raw = await API.avatars(); S.ava = Object.fromEntries(Object.entries(raw || {}).filter(([, v]) => safeAvatarSrc(v))); try { const m = safeAvatarSrc(S.ava[S.me.id]); m ? localStorage.setItem("nabiad_ava_" + S.me.id, m) : localStorage.removeItem("nabiad_ava_" + S.me.id); } catch { } refreshAvatars(); } catch { }
}
function imgToAvatar(file, size = 256) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type || "image/")) return rej(new Error(LANG === "en" ? "Choose an image file" : "ছবির ফাইল বাছুন"));
    if (file.size > 15 * 1024 * 1024) return rej(new Error(LANG === "en" ? "Image is too large (max 15 MB)" : "ছবি অনেক বড় (সর্বোচ্চ ১৫ MB)"));
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { try { const w = im.naturalWidth, h = im.naturalHeight, m = Math.min(w, h), c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.drawImage(im, (w - m) / 2, (h - m) / 2, m, m, 0, 0, size, size); res(c.toDataURL("image/jpeg", 0.86)); } catch (e) { rej(e); } URL.revokeObjectURL(url); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error(LANG === "en" ? "Could not read this image (try JPG or PNG)" : "এই ছবি পড়া যায়নি (JPG বা PNG দিন)")); };
    im.src = url;
  });
}
/* ---------- v6.42: image crop (manual + auto-suggest) — used by every photo upload/capture ---------- */
const crClamp = (v, a, b) => Math.max(a, Math.min(b, v));
function crFit(b, a, W, H) { let w = b.w, h = b.h; const cx = b.x + w / 2, cy = b.y + h / 2; if (w / h > a) h = w / a; else w = h * a; if (w > W) { w = W; h = w / a; } if (h > H) { h = H; w = h * a; } return { x: crClamp(cx - w / 2, 0, W - w), y: crClamp(cy - h / 2, 0, H - h), w, h }; }
async function crAuto(src, aspect, face) {
  const W = src.width, H = src.height;
  if (face && "FaceDetector" in window) { try { const f = await new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 }).detect(src); if (f.length) { const b = f.map(x => x.boundingBox).sort((p, q) => q.width * q.height - p.width * p.height)[0], sz = Math.max(b.width, b.height) * 2.6; return crFit({ x: b.x + b.width / 2 - sz / 2, y: b.y + b.height / 2 - sz * .46, w: sz, h: sz }, aspect || 1, W, H); } } catch { } }
  const k = 180 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
  const col = new Float32Array(w), row = new Float32Array(h); let tot = 0, mx = 0, my = 0;
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i, e = Math.abs(g[p + 1] - g[p - 1]) + Math.abs(g[p + w] - g[p - w]); col[i] += e; row[j] += e; tot += e; mx += e * i; my += e * j; }
  if (!tot) return crFit({ x: 0, y: 0, w: W, h: H }, aspect || W / H, W, H);
  const edge = (p, fr) => { const T = p.reduce((a, b) => a + b, 0); let s = 0, lo = 0, hi = p.length - 1; for (let i = 0; i < p.length; i++) { s += p[i]; if (s >= T * fr) { lo = i; break; } } s = 0; for (let i = p.length - 1; i >= 0; i--) { s += p[i]; if (s >= T * fr) { hi = i; break; } } return [lo, hi]; };
  let [x0, x1] = edge(col, .012), [y0, y1] = edge(row, .012); const padX = (x1 - x0) * .03 + 1, padY = (y1 - y0) * .03 + 1;
  let b = { x: crClamp(x0 - padX, 0, w) / k, y: crClamp(y0 - padY, 0, h) / k, w: 0, h: 0 }; b.w = Math.min(W - b.x, (x1 - x0 + 2 * padX) / k); b.h = Math.min(H - b.y, (y1 - y0 + 2 * padY) / k);
  if (aspect === 1 && face) { const sz = Math.min(W, H) * .86; return crFit({ x: mx / tot / k - sz / 2, y: my / tot / k - sz / 2, w: sz, h: sz }, 1, W, H); }
  if (b.w * b.h > W * H * .94) b = { x: W * .02, y: H * .02, w: W * .96, h: H * .96 };
  return aspect ? crFit(b, aspect, W, H) : b;
}
const crLoad = blob => new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error("img")); }; i.src = u; });
/* cropModal(file, {title, aspect:null|number, aspects:[…], circle, face, maxSide, allowFull}) → Promise<Blob|File|null>  (null = cancelled) */
async function cropModal(file, o = {}) {
  const en = LANG === "en"; let im; try { im = await crLoad(file); } catch { return file; }
  const k0 = Math.min(1, 2800 / Math.max(im.naturalWidth, im.naturalHeight)); let src = document.createElement("canvas"); src.width = Math.round(im.naturalWidth * k0); src.height = Math.round(im.naturalHeight * k0); src.getContext("2d").drawImage(im, 0, 0, src.width, src.height);
  const ASP = o.aspects === undefined ? [null, 1, 4 / 3, 3 / 4, 16 / 9] : o.aspects, nm = a => a == null ? (en ? "Free" : "ফ্রি") : a === 1 ? "1:1" : a === 4 / 3 ? "4:3" : a === 3 / 4 ? "3:4" : a === 16 / 9 ? "16:9" : a.toFixed(2);
  return new Promise(async resolve => {
    const host = document.createElement("div"); host.className = "crhost";
    host.innerHTML = `<div class="mback" style="z-index:95"><div class="modal crop"><h2>✂️ <span>${esc(o.title || (en ? "Crop photo" : "ছবি ক্রপ করুন"))}</span><button class="shclose" id="cr-x" type="button">✕ ${en ? "Close" : "বন্ধ"}</button></h2>
      <div class="crwrap"><div class="crstage" id="cr-st"><canvas id="cr-cv"></canvas><div class="crbox ${o.circle ? "circ" : ""}" id="cr-bx"><i class="crh" data-h="nw"></i><i class="crh" data-h="ne"></i><i class="crh" data-h="sw"></i><i class="crh" data-h="se"></i></div></div></div>
      <div class="crtools"><button class="btn sm" id="cr-auto" type="button">✨ ${en ? "Auto crop" : "অটো ক্রপ"}</button><button class="btn sm" id="cr-l" type="button" title="${en ? "Rotate left" : "বাঁয়ে ঘোরান"}">↺</button><button class="btn sm" id="cr-r" type="button" title="${en ? "Rotate right" : "ডানে ঘোরান"}">↻</button><button class="btn sm" id="cr-rs" type="button">${en ? "Reset" : "রিসেট"}</button>${ASP.length > 1 ? `<div class="seg" id="cr-as">${ASP.map(a => `<span class="chip" data-a="${a == null ? "" : a}">${nm(a)}</span>`).join("")}</div>` : ""}</div>
      <div class="mut xs" id="cr-info" style="margin:8px 0 0"></div>
      <div class="crbar"><button class="btn" id="cr-full" type="button">↺ ${en ? "Retake" : "আবার তুলুন"}</button><button class="btn pri" id="cr-ok" type="button"></button></div></div></div>`;
    document.body.appendChild(host);
    const q = id => host.querySelector("#" + id), cv = q("cr-cv"), st = q("cr-st"), bx = q("cr-bx"); let aspect = o.aspect === undefined ? (ASP.length ? ASP[0] : null) : o.aspect, box, s = 1;
    const fin = v => { document.removeEventListener("keydown", key); host.remove(); resolve(v); };
    const info = () => { q("cr-info").textContent = `${Math.round(box.w)} × ${Math.round(box.h)} px`; const full = box.w >= src.width * .985 && box.h >= src.height * .985; q("cr-ok").textContent = full ? `✔ ${en ? "Save now" : "এখনই সেভ"}` : `✔ ${en ? "Save cropped" : "ক্রপ সেভ"}`; };
    const paint = () => { bx.style.left = box.x * s + "px"; bx.style.top = box.y * s + "px"; bx.style.width = box.w * s + "px"; bx.style.height = box.h * s + "px"; info(); };
    const chips = () => host.querySelectorAll("#cr-as .chip").forEach(c => c.classList.toggle("on", (c.dataset.a === "" ? null : +c.dataset.a) === aspect));
    const layout = () => { const aw = Math.max(120, st.parentElement.clientWidth - 2), ah = Math.min(innerHeight * .42, 460); s = Math.min(aw / src.width, ah / src.height); cv.width = Math.round(src.width * s); cv.height = Math.round(src.height * s); st.style.width = cv.width + "px"; st.style.height = cv.height + "px"; cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height); paint(); };
    const initBox = () => { const W = src.width, H = src.height; box = aspect ? crFit({ x: W * .05, y: H * .05, w: W * .9, h: H * .9 }, aspect, W, H) : { x: W * .04, y: H * .04, w: W * .92, h: H * .92 }; };
    const setAuto = async () => { const b = q("cr-auto"); b.disabled = true; try { box = await crAuto(src, aspect, !!o.face); } catch { initBox(); } b.disabled = false; paint(); };
    const rot = d => { const n = document.createElement("canvas"); n.width = src.height; n.height = src.width; const x = n.getContext("2d"); x.translate(n.width / 2, n.height / 2); x.rotate(d * Math.PI / 2); x.drawImage(src, -src.width / 2, -src.height / 2); src = n; initBox(); layout(); };
    let drag = null; const MIN = 24;
    bx.addEventListener("pointerdown", e => { drag = { h: e.target.dataset?.h || "", sx: e.clientX, sy: e.clientY, b: { ...box } }; bx.setPointerCapture(e.pointerId); e.preventDefault(); });
    bx.addEventListener("pointermove", e => {
      if (!drag) return; const W = src.width, H = src.height, dx = (e.clientX - drag.sx) / s, dy = (e.clientY - drag.sy) / s, b0 = drag.b, h = drag.h;
      if (!h) { box = { ...b0, x: crClamp(b0.x + dx, 0, W - b0.w), y: crClamp(b0.y + dy, 0, H - b0.h) }; return paint(); }
      const hw = h.includes("w"), hn = h.includes("n"), r0 = b0.x + b0.w, bt0 = b0.y + b0.h; let l, r, t, bt;
      if (aspect) { let w = b0.w + (hw ? -dx : dx), hh; const maxW = hw ? r0 : W - b0.x, maxH = hn ? bt0 : H - b0.y; w = Math.max(MIN, Math.min(w, maxW, maxH * aspect)); hh = w / aspect; l = hw ? r0 - w : b0.x; r = l + w; t = hn ? bt0 - hh : b0.y; bt = t + hh; }
      else { l = hw ? crClamp(b0.x + dx, 0, r0 - MIN) : b0.x; r = hw ? r0 : crClamp(r0 + dx, b0.x + MIN, W); t = hn ? crClamp(b0.y + dy, 0, bt0 - MIN) : b0.y; bt = hn ? bt0 : crClamp(bt0 + dy, b0.y + MIN, H); }
      box = { x: l, y: t, w: r - l, h: bt - t }; paint();
    });
    const up = () => { drag = null; }; bx.addEventListener("pointerup", up); bx.addEventListener("pointercancel", up);
    const apply = async () => {
      const mx = o.maxSide || 2000, k = Math.min(1, mx / Math.max(box.w, box.h)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(box.w * k)); c.height = Math.max(1, Math.round(box.h * k));
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .92)); fin(blob);
    };
    function key(e) { if (e.key === "Escape") fin(null); else if (e.key === "Enter" && !(e.target.tagName === "BUTTON")) apply(); }
    document.addEventListener("keydown", key);
    q("cr-x").onclick = () => fin(null); q("cr-ok").onclick = apply; q("cr-full").onclick = () => fin(CR_RETAKE);
    q("cr-auto").onclick = setAuto; q("cr-l").onclick = () => rot(-1); q("cr-r").onclick = () => rot(1); q("cr-rs").onclick = () => { initBox(); paint(); };
    host.querySelectorAll("#cr-as .chip").forEach(c => c.onclick = () => { aspect = c.dataset.a === "" ? null : +c.dataset.a; chips(); if (aspect) { box = crFit(box, aspect, src.width, src.height); paint(); } });
    host.querySelector(".mback").addEventListener("mousedown", e => { if (e.target.classList.contains("mback")) fin(null); });
    initBox(); chips(); requestAnimationFrame(async () => { layout(); await setAuto(); });
  });
}
/* ask for a crop, then return the blob to upload (null = user cancelled) */
const CR_RETAKE = { retake: 1 };
async function pickImage(file, o, again) { if (!file) return null; const r = await cropModal(file, o); if (r === CR_RETAKE) { again && again.click(); return null; } return r; }

function userErr(e) {
  const m = String(e?.message || e), en = LANG === "en";
  const T = { admin_only: ["শুধু Admin এই কাজ করতে পারেন", "Only an admin can do this"], bad_email: ["ইমেইল ঠিক নয়", "Invalid email address"], weak_password: ["পাসওয়ার্ড কমপক্ষে ১০ অক্ষর হতে হবে", "Password must be at least 10 characters"], profiles_role_check: ["Sales role এর জন্য আগে schema_sales_role.sql চালাতে হবে", "The Sales role needs schema_sales_role.sql first"], bad_role: ["Role ঠিক নয় (Sales role এর জন্য আগে schema_sales_role.sql চালাতে হবে)", "Invalid role (the Sales role needs schema_sales_role.sql first)"], email_exists: ["এই ইমেইলে আগেই ব্যবহারকারী আছে", "A user with this email already exists"], no_user: ["ব্যবহারকারী পাওয়া যায়নি", "User not found"], edit_window_closed: ["এডিটের সময় শেষ বা বন্ধ — ছবি বদলানো যায়নি", "Your edit window is closed or off — photo not changed"], purpose_exists: ["এই খাত আগেই আছে", "This purpose already exists"], no_purpose: ["খাত পাওয়া যায়নি", "Purpose not found"], bad_name: ["নাম লিখুন", "Enter a name"], cannot_delete_self: ["নিজেকে মোছা যাবে না", "You cannot delete yourself"], deactivate_first: ["আগে ব্যবহারকারীকে নিষ্ক্রিয় করুন, তারপর মুছুন", "Deactivate the user first, then delete"], bad_phone: ["সঠিক মোবাইল নম্বর দিন", "Enter a valid mobile number"], too_many_requests: ["এখন অনেক অনুরোধ জমা আছে। কিছুক্ষণ পরে চেষ্টা করুন বা Admin-কে বলুন।", "Too many requests right now. Try again later or tell the Admin."], request_closed: ["এই অনুরোধের সিদ্ধান্ত আগেই হয়েছে", "This request was already decided"], "request_account(": ["নিবন্ধন এখনো চালু হয়নি। Admin-কে বলুন।", "Registration is not switched on yet. Tell the Admin."], too_many_attempts: ["অনেকবার ভুল হয়েছে — ১০ মিনিট পরে চেষ্টা করুন", "Too many wrong attempts — try again in 10 minutes"] };
  for (const k in T) if (m.includes(k)) return new Error(T[k][en ? 1 : 0]);
  return e instanceof Error ? e : new Error(m);
}
function genPassword() { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ", a = "abcdefghijkmnpqrstuvwxyz", d = "23456789", all = A + a + d, r = n => crypto.getRandomValues(new Uint32Array(n)); const pick = (set, x) => set[x % set.length]; const x = r(12); let o = [pick(A, x[0]), pick(a, x[1]), pick(d, x[2])]; for (let i = 3; i < 12; i++) o.push(pick(all, x[i])); const y = r(12); for (let i = o.length - 1; i > 0; i--) { const j = y[i] % (i + 1);[o[i], o[j]] = [o[j], o[i]]; } return o.join(""); }
function pwField(id, val = "") { const en = LANG === "en"; return `<div class="pwf"><input class="in" id="${id}" type="text" autocomplete="off" spellcheck="false" value="${esc(val)}" placeholder="${en ? "At least 10 characters" : "কমপক্ষে ১০ অক্ষর"}"><button type="button" class="btn sm" data-gen="${id}" title="${en ? "Generate a strong password" : "শক্তিশালী পাসওয়ার্ড বানান"}">${ico("key")} ${en ? "Generate" : "জেনারেট"}</button><button type="button" class="btn sm" data-cp="${id}" title="${en ? "Copy" : "কপি"}">${ico("copy")}</button></div>`; }
function pwBind(root) { $$("[data-gen]", root).forEach(b => b.onclick = () => { $("#" + b.dataset.gen, root).value = genPassword(); }); $$("[data-cp]", root).forEach(b => b.onclick = () => { const v = $("#" + b.dataset.cp, root).value; v ? copyText(v, LANG === "en" ? "Password copied" : "পাসওয়ার্ড কপি হয়েছে") : toast(LANG === "en" ? "Nothing to copy" : "কপি করার মতো কিছু নেই", "err"); }); }
/* rq = a registration request: the same form, filled in; saving approves the request */
function newUserModal(after, rq) {
  const en = LANG === "en";
  modal(`<h2>${rq ? `${ico("users")} ${bi("অনুরোধ অনুমোদন", "Approve request")}` : `➕ ${en ? "New user" : "নতুন ব্যবহারকারী"}`}</h2>${rq ? `<p class="mut sm" style="margin:0 0 4px">${bi("মোবাইল", "Mobile")}: <b>${esc(rq.phone)}</b> · ${esc(relTime(rq.created_at))}</p>` : ""}
    <div class="ug2"><div><label class="f">${en ? "Name" : "নাম"}</label><input class="in" id="nu-n" autocomplete="off" value="${esc(rq?.name || "")}" placeholder="${en ? "Full name" : "পুরো নাম"}"></div>
    <div><label class="f">${en ? "Email (used to sign in)" : "ইমেইল (লগইনে ব্যবহার হবে)"}</label><input class="in" id="nu-e" type="email" value="${esc(rq?.email || "")}"${rq ? " readonly" : ""} autocomplete="off" inputmode="email" placeholder="name@company.com"></div>
    <div><label class="f">Role</label><div class="seg rl" id="nu-r" style="display:flex;width:100%">${[["staff", "Staff"], ["boss", "Boss"], ["sales", "Sales"], ["admin", "Admin"]].map(([r, l], i) => `<span class="chip ${i === 0 ? "on" : ""}" data-r="${r}" style="flex:1;text-align:center">${l}</span>`).join("")}</div>
    <div class="mut xs" style="margin-top:6px">${en ? "Staff: daily entry · Boss: view & reports · Sales: only the parties of their Tally groups (give Party groups after creating) · Admin: everything incl. this page" : "Staff: দৈনিক এন্ট্রি · Boss: দেখা ও রিপোর্ট · Sales: শুধু দেওয়া Tally group এর পার্টি (তৈরির পর পার্টি গ্রুপ দিন) · Admin: সব কিছু, এই পাতাসহ"}</div></div>
    <div><label class="f">${en ? "Password" : "পাসওয়ার্ড"}</label>${pwField("nu-p", genPassword())}</div></div>
    <div class="alert" style="margin-top:12px">${en ? "Copy the password and give it to the user. It is not shown again — you can always reset it from the user's card." : "পাসওয়ার্ড কপি করে ব্যবহারকারীকে দিন। এটা আর দেখানো হবে না — দরকার হলে ব্যবহারকারীর কার্ড থেকে নতুন বানাতে পারবেন।"}</div>
    <div class="modal-actions"><button class="btn" id="nu-x">${en ? "Cancel" : "বাতিল"}</button><button class="btn pri" id="nu-ok">${ico(rq ? "check" : "save")} ${rq ? bi("অনুমোদন করুন", "Approve") : en ? "Create user" : "তৈরি করুন"}</button></div>`, (root, close) => {
    pwBind(root); $$("#nu-r .chip", root).forEach(c => c.onclick = () => $$("#nu-r .chip", root).forEach(x => x.classList.toggle("on", x === c)));
    $("#nu-x", root).onclick = close; setTimeout(() => $("#nu-n", root)?.focus(), 50);
    $("#nu-ok", root).onclick = async e => {
      const name = $("#nu-n", root).value.trim(), email = $("#nu-e", root).value.trim().toLowerCase(), pw = $("#nu-p", root).value, role = $("#nu-r .chip.on", root).dataset.r;
      if (!name) return toast(en ? "Enter a name" : "নাম লিখুন", "err");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast(en ? "Enter a valid email" : "সঠিক ইমেইল দিন", "err");
      if (pw.length < 10) return toast(en ? "Password must be at least 10 characters" : "পাসওয়ার্ড কমপক্ষে ১০ অক্ষর", "err");
      e.target.disabled = true;
      try { await (rq ? API.decideAccount(rq.id, true, pw, role, name) : API.createUser(email, pw, name, role)); close(); toast(en ? "✔ User created" : "✔ ব্যবহারকারী তৈরি হয়েছে"); credModal(email, pw, name); after && after(); }
      catch (er) { toast(er.message, "err"); e.target.disabled = false; }
    };
  });
}
function credModal(email, pw, name, reset) {
  const en = LANG === "en", url = location.origin + "/", txt = `Nabiad\n${url}\n${en ? "Email" : "ইমেইল"}: ${email}\n${en ? "Password" : "পাসওয়ার্ড"}: ${pw}`;
  modal(`<h2>🔑 ${reset ? (en ? "Password changed" : "পাসওয়ার্ড বদলানো হয়েছে") : (en ? "User ready" : "ব্যবহারকারী প্রস্তুত")}</h2>
    <div class="card cred" data-nt><div><span class="mut xs">${en ? "Name" : "নাম"}</span><b>${esc(name || "—")}</b></div><div><span class="mut xs">${en ? "Email" : "ইমেইল"}</span><b>${esc(email)}</b></div><div><span class="mut xs">${en ? "Password" : "পাসওয়ার্ড"}</span><b class="mono">${esc(pw)}</b></div><div><span class="mut xs">${en ? "Sign in at" : "লগইন লিংক"}</span><b>${esc(url)}</b></div></div>
    <div class="mut xs" style="margin:10px 0">${en ? "This password is shown only now. Copy it before closing." : "এই পাসওয়ার্ড শুধু এখনই দেখা যাবে। বন্ধ করার আগে কপি করে নিন।"}</div>
    <div class="modal-actions"><button class="btn pri" id="cr-cp">${ico("copy")} ${en ? "Copy details" : "সব কপি করুন"}</button><button class="btn" id="cr-x">${en ? "Done" : "হয়েছে"}</button></div>`, (root, close) => { $("#cr-cp", root).onclick = () => copyText(txt, en ? "Details copied" : "তথ্য কপি হয়েছে"); $("#cr-x", root).onclick = close; });
}
function editUserModal(u, after) {
  const en = LANG === "en", me = u.id === S.me.id, st = { av: undefined };
  const cur = () => st.av === undefined ? avaMap()[u.id] : st.av;
  modal(`<h2>✏️ ${en ? "Edit user" : "ব্যবহারকারী এডিট"}</h2>
    <div class="pfp"><div class="ava xl" id="eu-av"></div><div class="pfb"><b style="word-break:break-all">${esc(u.email)}</b>${me ? `<div class="mut xs">${en ? "This is you" : "এটা আপনি"}</div>` : ""}<div class="row" style="margin-top:8px"><button class="btn sm pri fix" id="eu-up" type="button">${ico("cam")} ${en ? "Photo" : "ছবি"}</button><button class="btn sm fix" id="eu-rm" type="button">${ico("trash")} ${en ? "Remove" : "মুছুন"}</button><input type="file" id="eu-f" accept="image/*" hidden></div></div></div>
    <div class="ug2" style="margin-top:14px"><div><label class="f">${en ? "Name" : "নাম"}</label><input class="in" id="eu-n" value="${esc(u.name || "")}" autocomplete="off"></div>
    <div><label class="f">Role</label><div class="seg rl" id="eu-r" style="display:flex;width:100%">${[["admin", "Admin"], ["staff", "Staff"], ["boss", "Boss"], ["sales", "Sales"]].map(([r, l]) => `<span class="chip ${r === u.role ? "on" : ""}" data-r="${r}" style="flex:1;text-align:center">${l}</span>`).join("")}</div></div>
    <div class="euac" id="eu-edw" style="display:${u.role === "staff" ? "" : "none"}"><div style="flex:1"><b>${en ? "Edit window (own entries)" : "নিজের এন্ট্রি এডিটের সময়"}</b><div class="mut xs">${en ? "Lets this staff edit their own cheque and Cash Book entries, for up to N days after posting. Staff can never delete anything." : "এই staff নিজের চেক ও ক্যাশ খাতার এন্ট্রি পোস্টের পর সর্বোচ্চ N দিন এডিট করতে পারবেন। কোনো staff কখনোই কিছু মুছতে পারেন না।"}</div></div><select class="in" id="eu-ed" style="width:auto">${[0, 1, 2, 3, 4, 5, 6, 7].map(d => `<option value="${d}" ${(u.edit_days || 0) === d ? "selected" : ""}>${d === 0 ? (en ? "OFF" : "বন্ধ") : d + (en ? " day" : " দিন")}</option>`).join("")}</select></div>
    <div class="euac"><div><b>${en ? "Active" : "সক্রিয়"}</b><div class="mut xs">${en ? "Inactive users cannot sign in or see any data." : "নিষ্ক্রিয় ইউজার লগইন করতে বা কোনো ডাটা দেখতে পারেন না।"}</div></div><label class="sw"><input type="checkbox" id="eu-ac" ${u.active ? "checked" : ""}><i></i></label></div></div>
    <div class="modal-actions"><button class="btn" id="eu-x" type="button">${en ? "Cancel" : "বাতিল"}</button><button class="btn pri" id="eu-ok" type="button">${ico("save")} ${en ? "Save changes" : "সেভ করুন"}</button></div>`, (root, close) => {
    const g = id => $("#" + id, root), paint = () => { const im = safeAvatarSrc(cur()); g("eu-av").innerHTML = im ? `<img src="${esc(im)}" alt="">` : avaInit(g("eu-n").value || u.name, u.email); g("eu-av").classList.toggle("has", !!im); g("eu-rm").classList.toggle("hide", !im); };
    paint(); g("eu-n").oninput = paint; $$("#eu-r .chip", root).forEach(c => c.onclick = () => { $$("#eu-r .chip", root).forEach(x => x.classList.toggle("on", x === c)); g("eu-edw").style.display = c.dataset.r === "staff" ? "" : "none"; });
    g("eu-up").onclick = () => g("eu-f").click(); g("eu-x").onclick = close;
    g("eu-f").onchange = async () => { const f0 = g("eu-f").files[0]; g("eu-f").value = ""; if (!f0) return; const f = await pickImage(f0, { title: en ? "Crop profile picture" : "প্রোফাইল ছবি ক্রপ", aspect: 1, aspects: [], circle: true, face: true, allowFull: false, maxSide: 512 }, g("eu-f")); if (!f) return; try { st.av = await imgToAvatar(f); paint(); } catch (e) { toast(e.message, "err"); } };
    g("eu-rm").onclick = () => { st.av = null; paint(); };
    g("eu-ok").onclick = async e => {
      const name = g("eu-n").value.trim(), role = $("#eu-r .chip.on", root).dataset.r, active = g("eu-ac").checked;
      if (!name) return toast(en ? "Enter a name" : "নাম লিখুন", "err");
      if (me && (role !== "admin" || !active) && !ask(en ? "Removing your own Admin access will lock you out of the admin pages. Sure?" : "নিজের Admin অধিকার সরিয়ে দিলে আর অ্যাডমিন পাতায় আসতে পারবেন না। নিশ্চিত?")) return;
      e.target.disabled = true;
      try {
        await API.updateProfile(u.id, { name, role, active, edit_days: role === "staff" ? +g("eu-ed").value : 0 });
        if (st.av !== undefined) { await API.setUserAvatar(u.id, st.av); st.av ? avaMap()[u.id] = st.av : delete avaMap()[u.id]; if (me) try { st.av ? localStorage.setItem("nabiad_ava_" + u.id, st.av) : localStorage.removeItem("nabiad_ava_" + u.id); } catch { } }
        close(); toast(en ? "✔ Saved" : "✔ সেভ হয়েছে");
        if (me) { S.me.name = name; saveCache(); shell(); route(); } else { refreshAvatars(); after && after(); }
      } catch (er) { toast(er.message, "err"); e.target.disabled = false; }
    };
  });
}
function resetPwModal(u) {
  const en = LANG === "en", me = u.id === S.me.id;
  modal(`<h2>🔑 ${en ? "Reset password" : "পাসওয়ার্ড রিসেট"}</h2>
    <div class="uh2">${avaEl(u.id, u.name, u.email)}<div><b>${esc(u.name || "—")}</b><div class="mut xs">${esc(u.email)}</div></div></div>
    <label class="f" style="margin-top:14px">${en ? "New password" : "নতুন পাসওয়ার্ড"}</label>${pwField("rp-p", genPassword())}
    <div class="mut xs" style="margin-top:8px">${me ? (en ? "This is your own account — you stay signed in." : "এটা আপনার নিজের অ্যাকাউন্ট — আপনি সাইন-ইন থাকবেন।") : (en ? "The user is signed out from all devices and must sign in with this password." : "ব্যবহারকারী সব device থেকে সাইন-আউট হবেন এবং এই পাসওয়ার্ড দিয়ে নতুন করে লগইন করতে হবে।")}</div>
    <div class="modal-actions"><button class="btn" id="rp-x">${en ? "Cancel" : "বাতিল"}</button><button class="btn pri" id="rp-ok">${ico("save")} ${en ? "Set password" : "পাসওয়ার্ড সেট করুন"}</button></div>`, (root, close) => {
    pwBind(root); $("#rp-x", root).onclick = close;
    $("#rp-ok", root).onclick = async e => {
      const pw = $("#rp-p", root).value; if (pw.length < 10) return toast(en ? "Password must be at least 10 characters" : "পাসওয়ার্ড কমপক্ষে ১০ অক্ষর", "err");
      e.target.disabled = true;
      try { await API.setUserPassword(u.id, pw); close(); toast(en ? "✔ Password changed" : "✔ পাসওয়ার্ড বদলানো হয়েছে"); credModal(u.email, pw, u.name, true); }
      catch (er) { toast(er.message, "err"); e.target.disabled = false; }
    };
  });
}
const ICON = {
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-4 4 3 3-2 6 5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  book: '<path d="M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h12"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  chev: '<path d="M15 6l-6 6 6 6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  dl: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/>',
  save: '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v5h8M7 21v-7h10v7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14h.01"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  copyt: '<path d="M8 4h8M8 4a2 2 0 0 0-2 2v14h12V6a2 2 0 0 0-2-2M9 10h6M9 14h6"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  ledger: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  coins: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  pie: '<path d="M12 3v9h9a9 9 0 1 1-9-9z"/><path d="M16 3.5A9 9 0 0 1 20.5 8H16z"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  sliders: '<path d="M4 6h10M20 6h0M4 12h4M14 12h6M4 18h11M20 18h0"/><circle cx="17" cy="6" r="2"/><circle cx="11" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  chq: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h6M6 14h4M15 14l1.6 1.6L20 11.5"/>',
  vault: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5v1M12 14.5v1M8.5 12h1M14.5 12h1"/>',
  note: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5h.01M18 14.5h.01"/>',
  net: '<circle cx="12" cy="5.5" r="2.5"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/><path d="M11 8l-4 7.5M13 8l4 7.5M8 18h8"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'
};
Object.assign(ICON, {
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 5v4h4M4 13a8 8 0 0 0 14.9 3M20 19v-4h-4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  dash: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'
});
const ico = n => (window.PulsoIcon && window.PulsoIcon.render(n)) || `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ICON.info}</svg>`;

/* ---------- state ---------- */
const markFrom = r => ({ id: r.id, code: r.code, no: Number(r.leaf_no), kind: r.kind, note: r.note, photo: r.photo || null, resolved: !!r.resolved, rnote: r.resolved_note, rby: r.resolved_by, rat: r.resolved_at, by: r.entered_by, uid: r.user_id, at: r.created_at });
const S = { me: null, accounts: [], cheques: [], books: [], marks: [], reminders: [], loaded: false, lastBal: null };
const accMap = () => Object.fromEntries(S.accounts.map(a => [a.code, a]));
let _alc = { src: null, map: null };
const acLabel = code => { if (_alc.src !== S.accounts) _alc = { src: S.accounts, map: accMap() }; const h = (_alc.map[code] || {}).holder; return h ? `${code} · ${h}` : `${code}`; };
function derive(c) {
  const k = purposeKey(c.purpose);
  let st = "Pending", sd = null;
  if (k === "cash" || k === "own") { st = "Cleared"; sd = c.date; } else if (k === "cancel") { st = "Cancelled"; sd = c.date; }
  const ev = c.events || [];
  if (ev.length) { const l = ev[ev.length - 1]; st = l.status; sd = l.status === "Pending" ? null : l.date; }
  c.status = st; c.sdate = sd; return c;
}
const isLive = c => !["Cancelled", "Bounced", "Stopped"].includes(c.status);

/* ---------- data layer: Supabase ---------- */
let sb = null;
async function fetchAll(table, order = "id", columns = "*") {
  const step = 1000, mk = (from, count) => { let q = sb.from(table).select(columns, count ? { count: "exact" } : undefined); for (const col of [].concat(order)) q = q.order(col); return q.range(from, from + step - 1); };
  const first = await mk(0, true); if (first.error) throw first.error;
  let out = first.data || []; if (out.length < step) return out;
  const total = first.count;
  if (Number.isFinite(total) && total > step) {   // v6.175: remaining pages in parallel (one round trip instead of N, matters on a far-away server)
    const pages = []; for (let f = step; f < total; f += step) pages.push(mk(f));
    const rest = await Promise.all(pages); for (const r of rest) { if (r.error) throw r.error; out = out.concat(r.data); }
    return out;
  }
  for (let from = step; ; from += step) { const { data, error } = await mk(from); if (error) throw error; out = out.concat(data); if (data.length < step) break; }
  return out;
}
/* v6.211: pages of a filtered query with a full, unique order. The first page carries the exact count; the remaining pages are requested
   together (2 round trips instead of one per 1,000 rows). If rows were added after the count, the tail is read page by page as before. */
async function fetchPaged(build, step = 1000) {
  const first = await build(true).range(0, step - 1); if (first.error) throw first.error;
  let out = first.data || []; if (out.length < step) return out;
  const total = first.count;
  if (Number.isFinite(total) && total > step) {
    const pages = []; for (let f = step; f < total; f += step) pages.push(build(false).range(f, f + step - 1));
    const rest = await Promise.all(pages); for (const r of rest) { if (r.error) throw r.error; out = out.concat(r.data || []); }
    if ((rest.at(-1)?.data || []).length < step) return out;
  }
  for (let from = out.length; ; from += step) { const { data, error } = await build(false).range(from, from + step - 1); if (error) throw error; out = out.concat(data || []); if (!data || data.length < step) break; }
  return out;
}
const balRangeQ = (from, to) => count => sb.from("balances").select("date,code,total,block", count ? { count: "exact" } : undefined).gte("date", from).lte("date", to).order("date").order("code");
/* BACKUP_TABLES:start - table -> stable order column(s). Keep equal to public.nabiad_restore_tables() + profiles, leaf_marks (run scripts/check-backup-tables.py) */
const BACKUP_TABLES = {
  accounts: "code", dist_asms: "id", dist_parties: "id", inv_items: "id", rm_products: "code", cheque_purposes: "id",
  cheques: "id", cheque_status: "id", cheque_statement_verifications: "cheque_id", books: "id", balances: ["date", "code"],
  balance_drafts: "date", reminders: "id", cash_records: "date", cashbook_days: "date", cashbook_ledgers: "id",
  cash_group_names: "group_key", cash_tally_vouchers: ["date", "type", "ref"], dist_collections: "id", dist_opening: "id",
  dist_sales_reg: "id", inv_demand: ["ch", "month"], inv_orders: "id", rm_daily: ["date", "product"], rm_ledger: "id",
  inv_locks: "month", profiles: "id", leaf_marks: "id"
};
/* BACKUP_TABLES:end */
const SbAPI = {
  async init() { await loadScript("vendor/supabase.js"); sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY); },
  async session() {
    if (!navigator.onLine) return readCache()?.me || null;
    const { data } = await sb.auth.getSession(); const u = data.session?.user;
    if (!u) return null;
    const { data: p, error } = await sb.from("profiles").select("*").eq("id", u.id).maybeSingle();
    if (error && isNetErr(error)) { const c = readCache(); if (c?.me?.id === u.id) return c.me; }
    if (error || !p || !p.active) return null; return { id: u.id, email: p.email, name: p.name, role: p.role, edit_days: p.edit_days || 0, module_access: p.module_access ?? null, sales_person_id: p.sales_person_id ?? null };
  },
  async login(email, pw) { const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw error; return this.session(); },
  async logout() {
    clearTimeout(saveT); saveT = 0; clearUserStorage();
    await sb.auth.signOut();
  },
  async loadAll() {
    const [acc, ch, ev, bk, verifications] = await Promise.all([fetchAll("accounts", "sort"), fetchAll("cheques", "created_at"), fetchAll("cheque_status", "created_at"), fetchAll("books", "code"), fetchAll("cheque_statement_verifications", "cheque_id").catch(() => null)]);
    const verified = new Map((verifications || []).map(r => [r.cheque_id, r]));
    const by = {}; ev.forEach(e => (by[e.cheque_id] ||= []).push({ id: e.id, status: e.new_status, date: e.status_date, remarks: e.remarks, by: e.entered_by, at: e.created_at }));
    return {
      accounts: acc, statementReady: verifications !== null, books: bk.map(b => ({ id: b.id, code: b.code, series: b.series, first: Number(b.first_leaf), last: b.last_leaf == null ? null : Number(b.last_leaf), track: b.track_from == null ? null : Number(b.track_from), status: b.status, note: b.note })),
      cheques: ch.map(r => ({ id: r.id, date: r.chq_date, code: r.code, no: Number(r.chq_no), amount: Number(r.amount), purpose: r.purpose, taker: r.cash_taker, party: r.party, toac: r.to_ac, remarks: r.remarks, photo: r.photo || null, by: r.entered_by, uid: r.user_id || null, at: r.created_at, events: by[r.id] || [], statementVerification: verified.get(r.id) || null }))
    };
  },
  async addCheque(c) {
    const owner = S.me?.id;
    const row = { id: c.id || crypto.randomUUID(), chq_date: c.date, code: c.code, chq_no: c.no, amount: c.amount, purpose: c.purpose, cash_taker: c.taker || null, party: c.party || null, to_ac: c.toac || null, remarks: c.remarks || null, entered_by: S.me.name };
    if (c.photo) row.photo = c.photo;
    const local = () => ({ id: row.id, date: c.date, code: c.code, no: c.no, amount: c.amount, purpose: c.purpose, taker: row.cash_taker, party: row.party, toac: row.to_ac, remarks: row.remarks, by: S.me.name, uid: S.me.id, at: new Date().toISOString(), events: [], pending: true });
    if (!navigator.onLine) { await Outbox.add("cheque", row, owner); return local(); }
    const { data, error } = await sb.from("cheques").insert(row).select().single();
    if (error && isNetErr(error)) { await Outbox.add("cheque", row, owner); return local(); }
    if (error) { if (error.code === "23505") throw new Error("এই চেক নম্বর এই অ্যাকাউন্টে আগেই এন্ট্রি আছে"); throw error; }
    return { id: data.id, date: data.chq_date, code: data.code, no: Number(data.chq_no), amount: Number(data.amount), purpose: data.purpose, taker: data.cash_taker, party: data.party, toac: data.to_ac, remarks: data.remarks, photo: data.photo || null, by: data.entered_by, uid: data.user_id || null, at: data.created_at, events: [] };
  },
  async addStatus(chequeId, status, date, remarks) {
    const owner = S.me?.id;
    const row = { id: crypto.randomUUID(), cheque_id: chequeId, new_status: status, status_date: date, remarks: remarks || null, entered_by: S.me.name };
    const local = () => ({ id: row.id, status, date, remarks: row.remarks, by: S.me.name, at: new Date().toISOString(), pending: true });
    if (!navigator.onLine || Outbox.has(chequeId)) { await Outbox.add("status", row, owner); return local(); }
    const { data, error } = await sb.from("cheque_status").insert(row).select().single();
    if (error && isNetErr(error)) { await Outbox.add("status", row, owner); return local(); }
    if (error) throw error; return { id: data.id, status: data.new_status, date: data.status_date, remarks: data.remarks, by: data.entered_by, at: data.created_at };
  },
  async updateCheque(id, p) {
    const m = { date: "chq_date", code: "code", no: "chq_no", amount: "amount", purpose: "purpose", taker: "cash_taker", party: "party", toac: "to_ac", remarks: "remarks" }; const row = {};
    for (const k in p) row[m[k]] = p[k] === "" ? null : p[k];
    const { data, error } = await sb.from("cheques").update(row).eq("id", id).select("id"); if (error) throw error; if (!data || !data.length) throw new Error(LANG === "en" ? "Edit not allowed — your edit window is closed or switched off" : "এডিট করা যাবে না — আপনার এডিটের সময় শেষ বা বন্ধ আছে");
  },
  async deleteCheque(id) {
    const {data,error} = await sb.from("cheques").delete().eq("id",id).select("id");
    if (error) throw /in_use/.test(error.message || "") ? new Error(bi("এই চেকের স্ট্যাটাস রেকর্ড আছে — ভুল এন্ট্রি হলে Cancelled দিন।", "This cheque has status records. Set the status to Cancelled to correct a mistaken entry.")) : error;
    if (!data?.length) throw new Error(bi("চেক মুছে ফেলার অ্যাক্সেস নেই অথবা রেকর্ডটি পাওয়া যায়নি।","Cheque deletion is not allowed or the record no longer exists."));
  },
  async deleteStatus(id) { const { error } = await sb.from("cheque_status").delete().eq("id", id); if (error) throw error; },
  async lastBalDate() { const { data } = await sb.from("balances").select("date").order("date", { ascending: false }).limit(1); return data?.[0]?.date || null; },
  async balancesOn(d) { const { data, error } = await sb.from("balances").select("*").eq("date", d).limit(2000); if (error) throw error; return Object.fromEntries(data.map(r => [r.code, { total: r.total == null ? null : Number(r.total), block: r.block == null ? null : Number(r.block), remark: r.remark, od: r.other_debit, odp: r.other_deposit, by: r.entered_by }])); },
  async prevBalances(d) {
    const { data, error } = await sb.from("balances").select("date").lt("date", d).order("date", { ascending: false }).limit(1);
    if (error) throw error;
    if (!data?.length) return { date: null, map: {} }; return { date: data[0].date, map: await this.balancesOn(data[0].date) };
  },
  async saveBalances(d, rows, overwrite) {
    const owner = S.me?.id;
    const payload = rows.map(r => ({ date: d, code: r.code, total: r.total, block: r.block, remark: r.remark || null, other_debit: r.od || null, other_deposit: r.odp || null, entered_by: S.me.name }));
    balCache.delete(d); dropCache("bal"); dropCache("br:"); dropCache("rc:");
    if (!navigator.onLine && !overwrite) { await Outbox.add("bal", payload, owner); return; }
    const q = overwrite ? sb.from("balances").upsert(payload, { onConflict: "date,code" }) : sb.from("balances").insert(payload);
    const { error } = await q; dropCache("rc:"); if (error && isNetErr(error) && !overwrite) { await Outbox.add("bal", payload, owner); return; }
    if (error) { if (error.code === "23505") throw new Error("এই তারিখের ব্যালেন্স আগেই সেভ করা আছে — শুধু Admin বদলাতে পারবে"); throw error; }
  },
  async historyAll(from, to) { return (await fetchPaged(balRangeQ(from, to))).map(r => ({ date: r.date, code: r.code, total: r.total == null ? null : Number(r.total), block: r.block == null ? null : Number(r.block) })); },
  async history(code, from, to) {
    const rows = await fetchPaged(count => sb.from("balances").select("date,total,block,remark", count ? { count: "exact" } : undefined).eq("code", code).gte("date", from).lte("date", to).order("date"));
    return rows.map(r => ({ date: r.date, total: Number(r.total), block: r.block == null ? null : Number(r.block), remark: r.remark }));
  },
  async balanceCount() { const { count } = await sb.from("balances").select("date", { count: "exact", head: true }); return count || 0; },
  async balanceStats() {
    const one = async asc => (await sb.from("balances").select("date").order("date", { ascending: asc }).limit(1)).data?.[0]?.date || null;
    const [first, last, n] = await Promise.all([one(true), one(false), this.balanceCount()]);
    return { first, last, n };
  },
  async importBalances(rows, onProg) {
    for (let i = 0; i < rows.length; i += 1000) {
      const part = rows.slice(i, i + 1000).map(r => ({ date: r[0], code: r[1], total: r[2], block: r[3], remark: r[4], entered_by: "Old file (Foysal)" }));
      /* only fills MISSING rows — never overwrites a balance that was entered/edited in the app */
      const { error } = await sb.from("balances").upsert(part, { onConflict: "date,code", ignoreDuplicates: true }); if (error) throw error; onProg && onProg(Math.min(i + 1000, rows.length), rows.length);
    }
  },
  async upsertAccount(a) { const { error } = await sb.from("accounts").upsert(a, { onConflict: "code" }); if (error) throw error; },
  async upsertBook(b) {
    const row = { code: b.code, series: b.series || null, first_leaf: b.first, last_leaf: b.last, track_from: b.track, status: b.status, note: b.note || null }; if (b.id) row.id = b.id;
    const q = sb.from("books"), { data, error } = await (b.id ? q.upsert(row) : q.insert(row)).select().single(); if (error) throw error; return data.id;
  },
  async marks() { const { data, error } = await sb.from("leaf_marks").select("*").order("created_at", { ascending: false }).limit(5000); if (error) throw error; return data.map(markFrom); },
  async addMarks(rows) { const { error } = await sb.from("leaf_marks").insert(rows.map(r => ({ code: r.code, leaf_no: r.no, kind: r.kind, note: r.note || null, photo: r.photo || null, entered_by: S.me.name, user_id: S.me.id }))); if (error) throw error; },
  async resolveMark(id, note) { const { data, error } = await sb.from("leaf_marks").update({ resolved: true, resolved_note: note || null, resolved_by: S.me.name, resolved_at: new Date().toISOString() }).eq("id", id).select("id"); if (error) throw error; if (!data || !data.length) throw new Error("admin_only"); },
  async reopenMark(id) { const { data, error } = await sb.from("leaf_marks").update({ resolved: false, resolved_note: null, resolved_by: null, resolved_at: null }).eq("id", id).select("id"); if (error) throw error; if (!data || !data.length) throw new Error("admin_only"); },
  async deleteMark(id) { const { data, error } = await sb.from("leaf_marks").delete().eq("id", id).select("id"); if (error) throw error; if (!data || !data.length) throw new Error("admin_only"); },
  async deleteBook(id) { const { error } = await sb.from("books").delete().eq("id", id); if (error) throw /in_use/.test(error.message || "") ? new Error(bi("এই বইয়ের পাতায় চেক এন্ট্রি আছে — মুছা যাবে না। স্ট্যাটাস Finished বা Lost দিন", "This book has cheque entries — it cannot be deleted. Set the status to Finished or Lost instead.")) : error; },
  async dataKey() { const { data, error } = await sb.from("app_secrets").select("v").eq("k", "data_key").maybeSingle(); if (error || !data) throw new Error("ডাটা কী পাওয়া যায়নি"); return data.v; },
  async setModuleAccess(id, config) { const { error } = await sb.rpc("admin_set_module_access", {target_id:id, config}); if (error) throw error; },
  async users() { const { data, error } = await sb.from("profiles").select("*").order("role"); if (error) throw error; return data; },
  async updateProfile(id, p) { const { error } = await sb.from("profiles").update(p).eq("id", id); if (error) throw userErr(error); },
  async createUser(email, password, name, role) { const { data, error } = await sb.rpc("admin_create_user", { p_email: email, p_password: password, p_name: name, p_role: role }); if (error) throw userErr(error); return data; },
  /* v6.307 registration requests (schema_account_requests.sql) */
  async requestAccount(name, email, phone) { const { error } = await sb.rpc("request_account", { p_name: name, p_email: email, p_phone: phone }); if (error) throw userErr(error); },
  async accountRequests() { const { data, error } = await sb.from("account_requests").select("id,name,email,phone,created_at").eq("status", "pending").order("created_at"); if (error) throw error; return data; },
  async decideAccount(id, ok, password, role, name) { const { error } = await sb.rpc("account_request_decide", { p_id: id, p_approve: ok, p_password: password || null, p_role: role || null, p_name: name || null }); if (error) throw userErr(error); },
  async setUserPassword(id, password) { const { error } = await sb.rpc("admin_set_password", { p_user: id, p_password: password }); if (error) throw userErr(error); },
  async avatars() { const { data, error } = await sb.from("user_avatars").select("user_id,img"); if (error) throw error; return Object.fromEntries((data || []).map(r => [r.user_id, r.img])); },
  async setAvatar(img) { const { error } = await sb.rpc("set_my_avatar", { a: img || null }); if (error) throw error; },
  async setUserAvatar(id, img) { const { error } = await sb.rpc("admin_set_avatar", { p_user: id, a: img || null }); if (error) throw userErr(error); },
  /* v2: drafts, reminders, audit log, cheque photos (need schema_v2.sql) */
  async getDraft(d) { const { data, error } = await sb.from("balance_drafts").select("*").eq("date", d).maybeSingle(); if (error) throw error; return data ? { rows: data.data, at: data.updated_at, by: data.updated_by } : null; },
  async saveDraft(d, rows) { const { error } = await sb.from("balance_drafts").upsert({ date: d, data: rows, updated_by: S.me.name, updated_at: new Date().toISOString() }); if (error) throw error; },
  async deleteDraft(d) { const { error } = await sb.from("balance_drafts").delete().eq("date", d); if (error) throw error; },
  async reminders() { const since = new Date(Date.now() - 30 * 864e5).toISOString(); const { data, error } = await sb.from("reminders").select("*").or(`done.eq.false,done_at.gte.${since}`).order("due_at").limit(1000); if (error) throw error; return data; },
  async addReminder(r) { const row = { id: crypto.randomUUID(), title: r.title, note: r.note || null, due_at: r.due_at, repeat: r.repeat || "none", for_role: r.for_role || "me", kind: r.kind || "custom", cheque_id: r.cheque_id || null, created_by: S.me.name }; const { data, error } = await sb.from("reminders").insert(row).select().single(); if (error) throw error; return data; },
  async updateReminder(id, p) { const { error } = await sb.from("reminders").update(p).eq("id", id); if (error) throw error; },
  async deleteReminder(id) { const { error } = await sb.from("reminders").delete().eq("id", id); if (error) throw error; },
  async audit(f) { let q = sb.from("audit_log").select("*").order("at", { ascending: false }).limit(500); if (f.tbl) q = q.eq("tbl", f.tbl); if (f.act) q = q.eq("action", f.act); if (f.from) q = q.gte("at", new Date(f.from + "T00:00:00").toISOString()); if (f.to) q = q.lt("at", new Date(addDays(f.to, 1) + "T00:00:00").toISOString()); const { data, error } = await q; if (error) throw error; return data; },
  async uploadPhoto(path, blob) { const { error } = await sb.storage.from("cheque-photos").upload(path, blob, { contentType: "image/jpeg", upsert: false }); if (error) throw error; },
  async photoUrl(path) { const { data, error } = await sb.storage.from("cheque-photos").createSignedUrl(path, 3600); if (error) throw error; return data.signedUrl; },
  async setPhoto(id, path) { const { error } = await sb.rpc("set_cheque_photo", { cid: id, p: path }); if (error) throw error; }
};

/* ---------- data layer: Demo (in-memory + localStorage) ---------- */
const DEMO_KEY = "nabiad_demo_v1";
let demoHist = null, demoStore = null;
const DemoAPI = {
  async init() {
    demoStore = JSON.parse(localStorage.getItem(DEMO_KEY) || "null") || { cheques: [], events: [], balances: {}, books: [], accounts: null };
    demoStore.drafts ||= {}; demoStore.reminders ||= []; demoStore.audit ||= []; demoStore.photos ||= {};
    S.demoAccounts = await (await fetch("dev/accounts.json")).json();
    if (!demoStore.accounts) demoStore.accounts = S.demoAccounts;
  },
  save() { if (S.viewAs) throw viewAsDenied(); localStorage.setItem(DEMO_KEY, JSON.stringify(demoStore)); },
  async session() {
    const s = sessionStorage.getItem("nabiad_demo_user");
    if (!s) return null;
    const user = JSON.parse(s), saved = (demoStore?.users || []).find(u => u.id === user.id);
    return saved ? (saved.active ? { ...user, ...saved } : null) : user;
  },
  async login(role, name) { const u = { id: "demo-" + role, email: role + "@demo", name, role }; sessionStorage.setItem("nabiad_demo_user", JSON.stringify(u)); return u; },
  async logout() { try { localStorage.removeItem("nabiad_locked"); } catch { } sessionStorage.removeItem("nabiad_demo_user"); },
  async loadAll() {
    const ev = {}; demoStore.events.forEach(e => (ev[e.cheque_id] ||= []).push(e));
    return { accounts: demoStore.accounts, books: demoStore.books, statementReady: true, cheques: demoStore.cheques.map(c => ({ ...c, events: ev[c.id] || [], statementVerification: demoStore.statementVerifications?.[c.id] || null })) };
  },
  async addCheque(c) {
    if (demoStore.cheques.some(x => x.code === c.code && x.no === c.no)) throw new Error("এই চেক নম্বর এই অ্যাকাউন্টে আগেই এন্ট্রি আছে");
    const row = { ...c, id: crypto.randomUUID(), uid: S.me.id, by: S.me.name, at: new Date().toISOString() }; demoStore.cheques.push(row); this.save(); return { ...row, events: [] };
  },
  async addStatus(chequeId, status, date, remarks) { const e = { id: crypto.randomUUID(), cheque_id: chequeId, status, date, remarks, by: S.me.name, at: new Date().toISOString() }; demoStore.events.push(e); this.save(); return e; },
  async updateCheque(id, p) { const c = demoStore.cheques.find(c => c.id === id); this.aud("cheques", "update", `${c.code} · ${c.no}`, { ...c }, { ...c, ...p }); Object.assign(c, p); this.save(); },
  async deleteCheque(id) { const c = demoStore.cheques.find(c => c.id === id); c && this.aud("cheques", "delete", `${c.code} · ${c.no}`, c, null); demoStore.cheques = demoStore.cheques.filter(c => c.id !== id); demoStore.events = demoStore.events.filter(e => e.cheque_id !== id); this.save(); },
  async deleteStatus(id) { demoStore.events = demoStore.events.filter(e => e.id !== id); this.save(); },
  async hist() {
    if (!demoHist) {
      demoHist = new Map(); const rows = await (await fetch("dev/history.json")).json();
      for (const r of rows) { let m = demoHist.get(r[0]); if (!m) demoHist.set(r[0], m = {}); m[r[1]] = { total: r[2], block: r[3], remark: r[4] }; }
      for (const k in demoStore.balances) { const [d, code] = k.split("|"); let m = demoHist.get(d); if (!m) demoHist.set(d, m = {}); m[code] = demoStore.balances[k]; }
    } return demoHist;
  },
  async lastBalDate() { const h = await this.hist(); return [...h.keys()].sort().pop() || null; },
  async balancesOn(d) { const h = await this.hist(); return h.get(d) || {}; },
  async prevBalances(d) { const h = await this.hist(); const ks = [...h.keys()].filter(k => k < d).sort(); const k = ks.pop(); return k ? { date: k, map: h.get(k) } : { date: null, map: {} }; },
  async saveBalances(d, rows, overwrite) {
    const h = await this.hist(); if (h.has(d) && !overwrite && Object.keys(h.get(d)).length) throw new Error("এই তারিখের ব্যালেন্স আগেই সেভ করা আছে — শুধু Admin বদলাতে পারবে");
    if (overwrite) rows.forEach(r => { const o = h.get(d)?.[r.code]; if (o && (o.total !== r.total || (o.block || 0) !== (r.block || 0))) this.aud("balances", "update", `${d} · ${r.code}`, { total: o.total, block: o.block }, { total: r.total, block: r.block }); });
    const m = {}; rows.forEach(r => { m[r.code] = { total: r.total, block: r.block, remark: r.remark, od: r.od, odp: r.odp, by: S.me.name }; demoStore.balances[d + "|" + r.code] = m[r.code]; }); h.set(d, { ...(h.get(d) || {}), ...m }); this.save();
  },
  async historyAll(from, to) { const h = await this.hist(), out = []; for (const [d, m] of [...h.entries()].sort()) if (d >= from && d <= to) for (const c in m) out.push({ date: d, code: c, total: m[c].total, block: m[c].block }); return out; },
  async history(code, from, to) { const h = await this.hist(); const out = []; for (const [d, m] of [...h.entries()].sort()) if (d >= from && d <= to && m[code]) out.push({ date: d, total: m[code].total, block: m[code].block, remark: m[code].remark }); return out; },
  async balanceCount() { const h = await this.hist(); let n = 0; h.forEach(m => n += Object.keys(m).length); return n; },
  async balanceStats() { const h = await this.hist(), ds = [...h.keys()].sort(); return { first: ds[0] || null, last: ds.at(-1) || null, n: await this.balanceCount() }; },
  async importBalances() { }, 
  async upsertAccount(a) { const i = demoStore.accounts.findIndex(x => x.code === a.code); if (i >= 0) demoStore.accounts[i] = { ...demoStore.accounts[i], ...a }; else demoStore.accounts.push(a); this.save(); },
  async upsertBook(b) { if (b.id) { Object.assign(demoStore.books.find(x => x.id === b.id), b); } else { b.id = crypto.randomUUID(); demoStore.books.push(b); } this.save(); return b.id; },
  async deleteBook(id) { demoStore.books = demoStore.books.filter(b => b.id !== id); this.save(); },
  async marks() { return (demoStore.marks ||= []).map(m => ({ ...m })); },
  async addMarks(rows) { const ms = (demoStore.marks ||= []); for (const r of rows) { if (demoStore.cheques.some(c => c.code === r.code && c.no === r.no)) throw new Error("leaf_in_use"); if (ms.some(m => m.code === r.code && m.no === r.no)) throw new Error("duplicate key value"); const auto = r.kind === "cancelled" || r.kind === "unused"; ms.push({ id: crypto.randomUUID(), code: r.code, no: r.no, kind: r.kind, note: r.note || null, photo: r.photo || null, resolved: auto, rnote: null, rby: auto ? "System" : null, rat: auto ? new Date().toISOString() : null, by: S.me.name, uid: S.me.id, at: new Date().toISOString() }); } this.save(); },
  async resolveMark(id, note) { const m = demoStore.marks.find(x => x.id === id); Object.assign(m, { resolved: true, rnote: note || null, rby: S.me.name, rat: new Date().toISOString() }); this.save(); },
  async reopenMark(id) { const m = demoStore.marks.find(x => x.id === id); Object.assign(m, { resolved: false, rnote: null, rby: null, rat: null }); this.save(); },
  async deleteMark(id) { demoStore.marks = demoStore.marks.filter(x => x.id !== id); this.save(); },
  async setModuleAccess(id, config) { const user = (demoStore.users || []).find(u => u.id === id); if (S.me.role !== "admin" || !user || user.role === "admin") throw writeDenied(); user.module_access = config; this.save(); },
  async users() { return [{ id: S.me?.id || "1", email: "admin@demo", name: "Admin", role: "admin", active: true }, ...(demoStore.users || [])]; },
  async updateProfile() { },
  async createUser(email, password, name, role) { if (demoStore.users?.some(u => u.email === email)) throw userErr({ message: "email_exists" }); (demoStore.users ||= []).push({ id: "d" + Date.now(), email, name: name || email.split("@")[0], role, active: true }); this.aud("users", "insert", email, null, { role, event: "user_created" }); this.save(); },
  async requestAccount(name, email, phone) { const all = demoStore.account_requests ||= []; if (all.filter(x => Date.now() - Date.parse(x.created_at) < 36e5).length >= 10) throw userErr("too_many_requests"); const known = all.some(x => x.email === email && x.status === "pending") || (demoStore.users || []).some(u => u.email === email); all.push({ id: crypto.randomUUID(), name, email, phone, status: known ? "known" : "pending", created_at: new Date().toISOString() }); this.save(); },
  async accountRequests() { return (demoStore.account_requests || []).filter(x => x.status === "pending"); },
  async decideAccount(id, ok, password, role, name) { const x = (demoStore.account_requests || []).find(y => y.id === id && y.status === "pending"); if (!x) throw userErr("request_closed"); if (ok) await this.createUser(x.email, password, name, role); x.status = ok ? "approved" : "rejected"; this.aud("account_requests", "update", x.email, { status: "pending" }, { status: x.status, name: x.name }); this.save(); },
  async avatars() { return { ...(demoStore.avatars || {}) }; },
  async setUserAvatar(id, img) { (demoStore.avatars ||= {}); if (img) demoStore.avatars[id] = img; else delete demoStore.avatars[id]; this.save(); },
  async setAvatar(img) { (demoStore.avatars ||= {}); if (img) demoStore.avatars[S.me.id] = img; else delete demoStore.avatars[S.me.id]; this.save(); },
  async setUserPassword(id) { this.aud("users", "update", (demoStore.users || []).find(u => u.id === id)?.email || "admin@demo", null, { event: "password_reset" }); this.save(); },
  aud(tbl, action, key, o, n) { demoStore.audit.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), user_name: S.me?.name, tbl, action, row_key: key, old: o || null, new: n || null }); demoStore.audit.length > 2000 && (demoStore.audit.length = 2000); },
  async getDraft(d) { return demoStore.drafts[d] || null; },
  async saveDraft(d, rows) { demoStore.drafts[d] = { rows, at: new Date().toISOString(), by: S.me.name }; this.save(); },
  async deleteDraft(d) { delete demoStore.drafts[d]; this.save(); },
  async reminders() { return demoStore.reminders.map(r => ({ ...r })); },
  async addReminder(r) { const row = { id: crypto.randomUUID(), ...r, created_by: S.me.name, done: false, created_at: new Date().toISOString() }; demoStore.reminders.push(row); this.save(); return { ...row }; },
  async updateReminder(id, p) { Object.assign(demoStore.reminders.find(r => r.id === id) || {}, p); this.save(); },
  async deleteReminder(id) { demoStore.reminders = demoStore.reminders.filter(r => r.id !== id); this.save(); },
  async audit(f) { return demoStore.audit.filter(r => (!f.tbl || r.tbl === f.tbl) && (!f.act || r.action === f.act) && (!f.from || r.at.slice(0, 10) >= f.from) && (!f.to || r.at.slice(0, 10) <= f.to)).slice(0, 500); },
  async uploadPhoto(path, blob) { demoStore.photos[path] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); this.save(); },
  async photoUrl(path) { return demoStore.photos[path] || ""; },
  async setPhoto(id, path) { const c = demoStore.cheques.find(c => c.id === id); this.aud("cheques", "update", `${c.code} · ${c.no}`, { photo: c.photo || null }, { photo: path }); c.photo = path; this.save(); }
};
const API = DEMO ? DemoAPI : SbAPI;

/* local cache: app opens instantly with last known data, then refreshes in background */
const CACHE_KEY = "nabiad_cache_v2";
/* v6.176: the offline cache is written once, shortly after the last change (it used to re-read and re-serialise every cheque on every change), and always before the page is hidden or closed. */
let saveT = 0;
function saveCache() { if (DEMO || S.viewAs) return; clearTimeout(saveT); saveT = setTimeout(saveCacheNow, 400); }
function flushCache() { if (saveT) { clearTimeout(saveT); saveCacheNow(); } }
window.addEventListener("pagehide", flushCache); document.addEventListener("visibilitychange", () => { if (document.hidden) flushCache(); });
function saveCacheNow() { saveT = 0; if (DEMO || !S.me || S.viewAs) return;   /* v6.210: never cache a "view as user" preview as this device's user */ try { const old = readCache() || {}; localStorage.setItem(CACHE_KEY, JSON.stringify({ u: S.me?.id, me: S.me, t: Date.now(), accounts: S.accounts, books: S.books, marks: S.marks, cheques: S.cheques.filter(c => !c.pending), reminders: S.reminders, lastBal: S.lastBal, lastCash: S.lastCash, snap: S.snap || (old.u === S.me?.id ? old.snap : null) }));
  window.dispatchEvent(new Event("pwa-state"));
} catch { } }
function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch { return null; } }
function clearUserStorage() {
  try {
    const rmKeys = [CACHE_KEY, "nabiad_locked", "nabiad_dparty_v1", "nabiad_rem_seen", "nb_purp_v2", "nabiad_recon", "nabiad_td_prefs"];
    rmKeys.forEach(k => localStorage.removeItem(k));
    const prefixes = ["nabiad_ava_", "nabiad_draft_", "nabiad_cb_draft_", "nabiad_cb_rec_", "nabiad_cb_entry_", "nabiad_se_"];
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && prefixes.some(p => k.startsWith(p))) drop.push(k);
    }
    drop.forEach(k => localStorage.removeItem(k));
  } catch { }
  try {
    const sdrop = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith("nabiad_")) sdrop.push(k);
    }
    sdrop.forEach(k => sessionStorage.removeItem(k));
  } catch { }
  try { balCache.clear(); } catch { }
  try { Object.keys(DCACHE).forEach(k => delete DCACHE[k]); } catch { }
}
const isNetErr = e => !navigator.onLine || /fetch|network|load failed|timed? ?out|ERR_/i.test(String(e?.message || e || ""));

/* ---------- offline outbox: entries made without internet are kept here and synced automatically ---------- */
const OB_KEY = "nabiad_outbox_v1", DEAD_KEY = "nabiad_outbox_dead_v1";
const obMatch = (a, b) => !!(a && b && a.u === b.u && (a.oid && b.oid ? a.oid === b.oid : a.at === b.at && a.k === b.k && JSON.stringify(a.p) === JSON.stringify(b.p)));
const Outbox = {
  isMine(x) { return !!(S.me?.id && x && x.u === S.me.id); },
  readRows(key) {
    const raw = localStorage.getItem(key), rows = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(rows) || rows.some(x => !x || typeof x !== "object" || Array.isArray(x))) throw new Error(bi("অফলাইন রেকর্ড যাচাই প্রয়োজন", "Offline records require review"));
    return rows;
  },
  list() { try { return this.readRows(OB_KEY); } catch { return []; } },
  mine() { return this.list().filter(x => this.isMine(x)); },
  persist(key, rows) {
    try { localStorage.setItem(key, JSON.stringify(rows)); }
    catch { throw new Error(bi("অফলাইন এন্ট্রি সেভ হয়নি — ডিভাইস স্টোরেজ পরীক্ষা করুন", "Offline entry NOT saved — check device storage")); }
    try { syncBadge(); } catch { /* Badge failure must not invalidate a durable write. */ }
  },
  save(a) { this.persist(OB_KEY, a); },
  async withWrite(fn) {
    if (!navigator.locks?.request) throw new Error(bi("নিরাপদ অফলাইন সেভের জন্য আপডেটেড ব্রাউজার ব্যবহার করুন", "Use an updated browser for safe offline saving"));
    return navigator.locks.request("nabiad-outbox-write", fn);
  },
  async add(kind, payload, owner = S.me?.id) {
    if (S.viewAs) throw viewAsDenied();
    const oid = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
    if (!owner || owner !== S.me?.id) throw new Error(bi("সেশন বদলেছে — এন্ট্রি সেভ হয়নি", "Session changed — entry not saved"));
    await this.withWrite(() => {
      if (S.viewAs || owner !== S.me?.id) throw new Error(bi("সেশন বদলেছে — এন্ট্রি সেভ হয়নি", "Session changed — entry not saved"));
      const a = this.readRows(OB_KEY); a.push({ oid, k: kind, p: payload, at: Date.now(), u: owner }); this.save(a);
    });
  },
  async removeItem(target) {
    await this.withWrite(() => this.save(this.readRows(OB_KEY).filter(x => !obMatch(x, target))));
  },
  has(chequeId) { return this.mine().some(x => x.k === "cheque" && x.p.id === chequeId); },
  count() { return this.mine().length; },
  /* dead-letter: entries the server refused are parked here (never silently dropped) until a person retries or discards them */
  dead() { try { return this.readRows(DEAD_KEY); } catch { return []; } },
  saveDead(a) { this.persist(DEAD_KEY, a); },
  async park(it, why, dependentWhy = "") {
    await this.withWrite(() => {
      const pending = this.readRows(OB_KEY), dead = this.readRows(DEAD_KEY);
      const selected = pending.filter(x => obMatch(x, it) || (dependentWhy && x.u === it.u && x.k === "status" && x.p.cheque_id === it.p.id));
      for (const x of selected) {
        if (!dead.some(d => obMatch(d, x))) dead.push({ ...x, why: String(obMatch(x, it) ? why : dependentWhy).slice(0, 300), dead_at: Date.now() });
      }
      // Persist rejected records before removing them from pending. If the second write fails,
      // the next flush detects the overlap and stops for explicit review.
      if (selected.length) { this.saveDead(dead); this.save(pending.filter(x => !selected.some(d => obMatch(d, x)))); }
    });
  },
  deadCount() { return this.dead().filter(x => this.isMine(x)).length; },
  currentDead(target) { return this.isMine(target) ? this.dead().find(x => this.isMine(x) && obMatch(x, target)) : undefined; },
  async retry(target) {
    await this.withWrite(() => {
      if (S.viewAs || !this.isMine(target)) return;
      const d = this.readRows(DEAD_KEY), it = d.find(x => this.isMine(x) && obMatch(x, target)); if (!it) return;
      const { why, dead_at, ...orig } = it, a = this.readRows(OB_KEY);
      if (!a.some(x => obMatch(x, orig))) { a.push(orig); this.save(a); }
      this.saveDead(d.filter(x => !obMatch(x, it)));
    });
  },
  async discard(target) {
    await this.withWrite(() => {
      if (S.viewAs || !this.isMine(target)) return;
      // Remove an interrupted-transfer pending copy before discarding the rejected copy.
      this.save(this.readRows(OB_KEY).filter(x => !obMatch(x, target)));
      this.saveDead(this.readRows(DEAD_KEY).filter(x => !obMatch(x, target)));
    });
  },
  busy: false,
  async flush() {
    if (DEMO || S.viewAs || this.busy || !navigator.onLine || !sb || !S.me?.id) return;
    if (!this.mine().length) return syncBadge();
    const owner = S.me.id;
    const run = async () => {
      if (this.busy || owner !== S.me?.id || S.viewAs) return;
      this.busy = true; syncBadge(); let done = 0, dropped = [], refreshed = false;
      try {
        for (let guard = 0; guard < 500; guard++) {
          if (owner !== S.me?.id || S.viewAs) break;
          const { data, error: sessionError } = await sb.auth.getSession();
          if (sessionError || data?.session?.user?.id !== owner || S.me?.id !== owner || S.viewAs) break;
          const mine = this.readRows(OB_KEY).filter(x => x.u === owner); if (!mine.length) break;
          const it = mine[0];
          if (this.readRows(DEAD_KEY).some(x => obMatch(x, it))) throw new Error(bi("অফলাইন এন্ট্রি যাচাই করুন", "Review interrupted offline queue transfer before syncing"));
          const tbl = { cheque: "cheques", status: "cheque_status", bal: "balances", dcol: "dist_collections" }[it.k];
          if (!tbl) { await this.park(it, "unknown outbox kind"); continue; }
          const { error } = await sb.from(tbl).insert(it.p);
          if (error && isNetErr(error)) break;
          if (error && error.code !== "23505" && !/foreign key/i.test(error.message)) {
            if (/JWT|token|expired|auth/i.test(error.message || "")) {
              if (!refreshed) { refreshed = true; try { const r = await sb.auth.refreshSession(); if (r?.data?.session) continue; } catch { } }
              break;
            }
            if (/permission|policy|row-level security/i.test(error.message || "")) {
              if (!refreshed) { refreshed = true; try { const r = await sb.auth.refreshSession(); if (r?.data?.session) continue; } catch { } }
              dropped.push(`${it.k}: ${error.message}`); await this.park(it, error.message); continue;
            }
            dropped.push(`${it.k}: ${error.message}`); await this.park(it, error.message); continue;
          } else if (error && error.code !== "23505") {
            dropped.push(`${it.k}: ${error.message}`); await this.park(it, error.message); continue;
          } else if (error) {
            if (it.k === "cheque") {
              dropped.push(`${it.p.code} · ${it.p.chq_no} — আগেই অন্য কেউ এন্ট্রি করেছে`);
              await this.park(it, "duplicate cheque (already entered by someone else)", "its cheque was a duplicate");
              continue;
            }
            else { await this.park(it, "Duplicate key — verify the existing server record before discarding"); continue; }
          } else done++;
          await this.removeItem(it);
        }
      } catch (e) { toast(bi("অফলাইন সিঙ্ক অসম্পূর্ণ: ", "Offline sync incomplete: ") + (e.message || e), "err"); }
      finally { this.busy = false; syncBadge(); }
      if (done && S.me?.id === owner && !S.viewAs) { toast(bi(`✔ ${done}টি অফলাইন এন্ট্রি সিঙ্ক হয়েছে`, `✔ ${done} offline ${done === 1 ? "entry" : "entries"} synced`)); balCache.clear(); try { await reload(); refreshBadges(); if (CUR === "dcol" && window.__dcolRefresh) window.__dcolRefresh(); else if (CUR !== "closing") route(); } catch { } }
      dropped.forEach(m => toast(bi("সিঙ্ক হয়নি: ", "Not synced: ") + m, "err"));
    };
    if (navigator.locks?.request) {
      await navigator.locks.request("nabiad-outbox-flush", { ifAvailable: true }, async lock => { if (lock) await run(); });
      return;
    }
    toast(bi("অফলাইন সিঙ্কের জন্য আপডেটেড ব্রাউজার ব্যবহার করুন", "Use an updated browser for safe offline sync"), "err");
  }
};
const DEAD_LABEL = { cheque: ["চেক", "Cheque"], status: ["স্ট্যাটাস", "Status"], bal: ["ব্যালেন্স", "Balance"], dcol: ["কালেকশন", "Collection"] };
function deadTitle(it) {
  const p = it.p || {};
  return it.k === "cheque" ? `${p.code || ""} · ${p.chq_no || ""}` : it.k === "bal" ? `${p[0]?.date || ""}` : it.k === "dcol" ? `${p.party || ""} · ${p.amount ?? ""}` : `${p.status || ""} · ${p.date || ""}`;
}
function deadModal() {
  const html = snapshot => {
    const list = snapshot.map((it, i) => ({ it, i })).filter(({ it }) => Outbox.isMine(it));
    return `<h2>${bi("সার্ভার যেসব এন্ট্রি নেয়নি", "Entries the server rejected")}</h2>
      <div class="mut xs">${bi("এগুলো হারায়নি — এই ডিভাইসে রাখা আছে। কারণ ঠিক করে আবার চেষ্টা করুন, নয়তো কপি করে রেখে বাদ দিন।", "These were not lost — they are kept on this device. Fix the cause and retry, or copy them and discard.")}</div>
      ${list.length ? list.map(({ it, i }) => `<div class="card" style="margin:8px 0"><b>${esc((DEAD_LABEL[it.k] || [it.k, it.k])[LANG === "en" ? 1 : 0])}</b> · ${esc(deadTitle(it))}
        <div class="mut xs">${esc(new Date(it.at).toLocaleString())} — ${esc(it.why || "")}</div>
        <div class="row" style="margin-top:6px"><button class="btn fix" data-r="${i}">↻ ${bi("আবার চেষ্টা", "Retry")}</button><button class="btn fix" data-c="${i}">${bi("কপি", "Copy")}</button><button class="btn fix" data-d="${i}">${bi("বাদ দিন", "Discard")}</button></div></div>`).join("") : `<div class="mut" style="margin:12px 0">${bi("কিছু নেই ✔", "Nothing here ✔")}</div>`}
      <div class="modal-actions"><button class="btn" data-x="close">${bi("বন্ধ করুন", "Close")}</button></div>`;
  };
  const open = () => {
    const snapshot = Outbox.dead();
    modal(html(snapshot), (root, close) => {
      $("[data-x=close]", root).onclick = close;
      $$("[data-r]", root).forEach(b => b.onclick = async () => {
        try { await Outbox.retry(snapshot[+b.dataset.r]); open(); await Outbox.flush(); open(); }
        catch (e) { toast(e.message || String(e), "err"); }
      });
      $$("[data-c]", root).forEach(b => b.onclick = () => {
        const it = Outbox.currentDead(snapshot[+b.dataset.c]);
        if (it) copyText(JSON.stringify(it, null, 2), bi("কপি হয়েছে", "Copied"));
      });
      $$("[data-d]", root).forEach(b => b.onclick = async () => {
        if (!ask(bi("এই এন্ট্রি চিরতরে বাদ যাবে। নিশ্চিত?", "This entry will be permanently discarded. Sure?"))) return;
        try { await Outbox.discard(snapshot[+b.dataset.d]); open(); }
        catch (e) { toast(e.message || String(e), "err"); }
      });
    });
  };
  open();
}
function syncBadge() {
  const el = $("#sync"); if (!el) return; const n = Outbox.count(), on = navigator.onLine;
  el.className = "sync " + (!on ? "off" : n ? "wait" : "ok");
  el.innerHTML = `<i></i><span>${!on ? "অফলাইন" : Outbox.busy ? "সিঙ্ক হচ্ছে…" : n ? "সিঙ্ক বাকি" : "অনলাইন"}${n ? ` · ${n}` : ""}${Outbox.deadCount() ? ` · ⚠${Outbox.deadCount()}` : ""}</span>`;
  el.title = !on ? "ইন্টারনেট নেই — এন্ট্রি এই ডিভাইসে জমা থাকবে, নেট এলে নিজে থেকে সিঙ্ক হবে" : n ? `${n}টি এন্ট্রি সার্ভারে যাওয়া বাকি — চাপলে এখনই সিঙ্ক` : "সব ডাটা সার্ভারে সেভ আছে";
}
window.addEventListener("online", () => { syncBadge(); toast("ইন্টারনেট ফিরে এসেছে — সিঙ্ক হচ্ছে"); Outbox.flush(); });
window.addEventListener("offline", () => { syncBadge(); toast("ইন্টারনেট নেই — অফলাইনে এন্ট্রি চালিয়ে যান, পরে নিজে সিঙ্ক হবে", "err"); });
setInterval(() => { if (Outbox.count()) Outbox.flush(); }, 20000);
function mergeOutbox() {
  const ob = Outbox.mine(); const ids = new Set(S.cheques.map(c => c.id));
  ob.filter(x => x.k === "cheque" && !ids.has(x.p.id)).forEach(x => { const r = x.p; S.cheques.push(derive({ id: r.id, date: r.chq_date, code: r.code, no: Number(r.chq_no), amount: Number(r.amount), purpose: r.purpose, taker: r.cash_taker, party: r.party, toac: r.to_ac, remarks: r.remarks, by: r.entered_by, at: new Date(x.at).toISOString(), events: [], pending: true })); });
  ob.filter(x => x.k === "status").forEach(x => { const c = S.cheques.find(c => c.id === x.p.cheque_id); if (c && !c.events.some(e => e.id === x.p.id)) { c.events.push({ id: x.p.id, status: x.p.new_status, date: x.p.status_date, remarks: x.p.remarks, by: x.p.entered_by, at: new Date(x.at).toISOString(), pending: true }); derive(c); } });
}
function pendingBal(d) { const m = {}; Outbox.mine().filter(x => x.k === "bal" && x.p[0]?.date === d).forEach(x => x.p.forEach(r => m[r.code] = { total: r.total, block: r.block, remark: r.remark, od: r.other_debit, odp: r.other_deposit, by: r.entered_by, pending: true })); return m; }
function pendingBalDates() { return Outbox.mine().filter(x => x.k === "bal").map(x => x.p[0]?.date).filter(Boolean); }
function loadCache() { if (DEMO) return false; try { const c = readCache(); if (!c || c.u !== S.me?.id) return false; S.accounts = c.accounts; S.books = c.books; S.marks = c.marks || []; S.cheques = c.cheques.map(derive); S.reminders = c.reminders || []; S.lastBal = c.lastBal; S.lastCash = c.lastCash || null; S.snap = c.snap; S.loaded = true; mergeOutbox(); const pd = pendingBalDates().sort().pop(); if (pd && (!S.lastBal || pd > S.lastBal)) S.lastBal = pd; return true; } catch { return false; } }
const balCache = new Map();
async function balancesOn(d) {
  const pb = pendingBal(d);
  if (!navigator.onLine && !DEMO) return Object.keys(pb).length ? pb : (S.snap?.date === d ? S.snap.map : {});
  if (!balCache.has(d)) balCache.set(d, API.balancesOn(d).then(m => { if (!DEMO && d === S.lastBal) { S.snap = { date: d, map: m }; saveCache(); } return m; }).catch(e => { balCache.delete(d); throw e; }));
  const m = await balCache.get(d); return Object.keys(pb).length ? { ...m, ...pb } : m;
}
/* v6.175: background refresh used by the 30 s pollers. Skips while the user is typing in this page and redraws only when the data changed. */
const dataSig = () => (S.cheques || []).map(c => c.id + ":" + (c.events || []).length + ":" + c.status + ":" + (c.amount || 0) + ":" + (c.remarks || "")).join("|") + "#" + (S.books || []).length + "#" + (S.accounts || []).length + "#" + (S.reminders || []).length + "#" + (S.marks || []).length;
const userTyping = () => { const a = document.activeElement; return !!(a && a.closest && a.closest("#view") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
async function quietReload(redraw) { if (userTyping()) return; const before = dataSig(); await reload(); if (dataSig() !== before) redraw(); }

/* open registration requests for the Admin's bell; asked at most once in two minutes */
let regAt = 0;
function regCount(force) { if (S.me?.role !== "admin" || S.viewAs || (!force && Date.now() - regAt < 12e4)) return; regAt = Date.now(); API.accountRequests().then(x => { S.regReq = x; updateBell(); }).catch(() => { }); }
async function reload() {
  regCount();
  const [d, lb, lc, lbk, rm, mk] = await Promise.all([API.loadAll(), API.lastBalDate(), API.lastCashDate().then(x => { S.cashOff = false; return x; }).catch(() => { S.cashOff = true; return S.lastCash || null; }), API.lastBookDate().catch(() => S.lastBook || null), API.reminders().then(x => { S.remErr = null; return x; }).catch(e => { S.remErr = e.message || String(e); return null; }), API.marks().then(x => { S.marksOff = false; return x; }).catch(() => { S.marksOff = true; return null; })]);
  if (rm) S.reminders = rm; if (mk) S.marks = mk; S.lastCash = lc; S.lastBook = lbk;
  S.accounts = d.accounts; S.books = d.books; S.cheques = d.cheques.map(derive); S.statementReady = d.statementReady; S.lastBal = lb; S.loaded = true; saveCache(); setTimeout(() => typeof remTick === "function" && remTick(), 50);
  if (!DEMO) { mergeOutbox(); const pd = pendingBalDates().sort().pop(); if (pd && (!S.lastBal || pd > S.lastBal)) S.lastBal = pd; if (S.lastBal && S.snap?.date !== S.lastBal) balancesOn(S.lastBal).catch(() => { }); }
}

/* encrypted data files (repo is public; key lives in the database, readable only by signed-in users) */
async function loadEncrypted(path) {
  const keyB64 = await API.dataKey(); const raw = Uint8Array.from(atob(keyB64), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const buf = new Uint8Array(await (await fetch(path, { cache: "no-store" })).arrayBuffer());
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

/* ---------- derived stats ---------- */
const LK = {
  blank: { bn: "মুড়ি ফাঁকা", en: "Blank stub", ic: "✂️", d: ["পাতা ছেঁড়া হয়েছে কিন্তু মুড়িতে কিছু লেখা নেই — কোথায় গেছে জানা নেই (খুঁজে দেখতে হবে)", "Leaf is torn out but the stub is empty — usage unknown (needs tracing)"] },
  lost: { bn: "হারানো / চুরি", en: "Lost / stolen", ic: "🚨", d: ["পাতা পাওয়া যাচ্ছে না — প্রয়োজনে ব্যাংকে Stop Payment দিন", "Leaf cannot be found — give the bank a Stop Payment if needed"] },
  cancelled: { bn: "বাতিল / নষ্ট", en: "Cancelled / spoiled", ic: "✖", d: ["ভুল লেখা বা নষ্ট হওয়া পাতা, বাতিল করা হয়েছে", "Spoiled or mis-written leaf that was cancelled"] },
  unused: { bn: "অব্যবহৃত", en: "Unused (still in book)", ic: "📄", d: ["পাতা বইয়েই আছে, শুধু নম্বর বাদ পড়েছে", "Leaf is still in the book — the number was just skipped"] },
  other: { bn: "অন্য কারণ", en: "Other reason", ic: "•", d: ["অন্য কোনো কারণ — মন্তব্যে লিখুন", "Another reason — explain in the note"] }
};
const LK_ORD = ["blank", "lost", "cancelled", "unused", "other"];
const lkName = k => bi(LK[k].bn, LK[k].en);
const lkTag = k => `<span class="lk ${k}">${LK[k].ic} ${lkName(k)}</span>`;
const openMarks = () => S.marks.filter(m => !m.resolved);
const markOf = (code, no) => S.marks.find(m => m.code === code && m.no === no);
const _dupIdx = { ref: null, n: -1, map: null };
function findDup(code, no) {
  if (_dupIdx.ref !== S.cheques || _dupIdx.n !== S.cheques.length) { _dupIdx.map = new Map(S.cheques.map(c => [c.code + "|" + Number(c.no), c])); _dupIdx.ref = S.cheques; _dupIdx.n = S.cheques.length; }
  return _dupIdx.map.get(code + "|" + no) || null;
}
const _postCache = new WeakMap();
function postInfo(c) {
  let p = _postCache.get(c);
  if (!p || p.s !== c.at) { const at = Date.parse(c.at); p = { s: c.at, at, posted: Number.isFinite(at) ? iso(new Date(at)) : "" }; _postCache.set(c, p); }
  return p;
}
function bookForLeaf(code, no) {
  let latest = null;
  for (const b of S.books) {
    if (b.code === code && no >= b.first && (!latest || b.first > latest.first)) latest = b;
  }
  return latest && (latest.last == null || no <= latest.last) ? latest : null;
}
const canAddBook = () => S.me.role === "admin" || (S.me.role === "staff" && moduleCan("cheque", "entry"));
const noBookMsg = (code, no) => bi(`${code} · ${no} কোনো রেজিস্টার্ড চেক বইয়ে নেই — আগে চেক বই যোগ করুন।`, `${code} · ${no} is not in any registered cheque book — register the cheque book first.`);
const leafLabel = (code, no) => { const b = bookForLeaf(code, no); return (b?.series ? b.series + " " : "") + no; };
function bookLedger() {
  const accounts = new Map();
  const forCode = code => {
    if (!accounts.has(code)) accounts.set(code, { posted: [], marks: [], starts: [] });
    return accounts.get(code);
  };
  S.cheques.forEach(c => forCode(c.code).posted.push(c.no));
  S.marks.forEach(m => forCode(m.code).marks.push(m));
  S.books.forEach(b => forCode(b.code).starts.push(b.first));
  return accounts;
}
function bookStats(b, ledger = bookLedger()) {
  const account = ledger.get(b.code) || { posted: [], marks: [], starts: [] };
  const start = Math.max(b.first, b.track ?? b.first);
  // Open-ended legacy books stop before the next recorded range on the same account.
  const end = b.last ?? account.starts.reduce((limit, n) => n > b.first ? Math.min(limit, n - 1) : limit, Infinity);
  const within = n => Number.isSafeInteger(n) && n >= start && n <= end;
  const used = new Set(account.posted.filter(within));
  const marks = account.marks.filter(m => within(m.no) && !used.has(m.no)).sort((x, y) => x.no - y.no);
  const maxUsed = [...used].reduce((max, n) => max === null ? n : Math.max(max, n), null);
  const occupied = new Set([...used, ...marks.filter(m => maxUsed !== null && m.no <= maxUsed).map(m => m.no)]);
  const gaps = [];
  let next = start;
  for (const n of [...occupied].sort((x, y) => x - y)) {
    if (n > next) gaps.push([next, n - 1]);
    next = n + 1;
  }
  const missingCount = gaps.reduce((sum, [from, to]) => sum + to - from + 1, 0);
  const latest = maxUsed ?? start - 1;
  const reserved = marks.filter(m => m.no > latest && m.kind !== "unused").length;
  const remaining = b.last == null ? null : Math.max(0, b.last - latest - reserved);
  return { start, end, hasMarks: account.marks.some(m => m.no >= b.first && m.no <= end), used: used.size, maxUsed, gaps, missingCount, marks, remaining, capacity: b.last == null ? null : Math.max(0, b.last - start + 1) };
}
function gapPage(gaps, offset, limit) {
  const leaves = [];
  for (const [first, last] of gaps) {
    const size = last - first + 1;
    if (offset >= size) { offset -= size; continue; }
    const count = Math.min(limit - leaves.length, size - offset);
    for (let i = 0; i < count; i++) leaves.push(first + offset + i);
    if (leaves.length >= limit) break;
    offset = 0;
  }
  return leaves;
}
const allMissing = () => {
  const ledger = bookLedger();
  return S.books.filter(b => b.status === "Active").map(b => ({ b, st: bookStats(b, ledger) })).filter(x => x.st.missingCount);
};
function lastCheque(code) {
  let last = null;
  for (const cheque of S.cheques) {
    if (cheque.code === code && (!last || cheque.no > last.no)) last = cheque;
  }
  return last;
}
const nextNo = code => { const last = lastCheque(code), n = last ? Number(last.no) + 1 : NaN; return Number.isSafeInteger(n) ? n : ""; };
const pendingOld = () => S.cheques.filter(c => c.status === "Pending" && daysBetween(c.date, today()) > (CFG.PENDING_ALERT_DAYS ?? 3));
const activeAccounts = () => S.accounts.filter(a => a.status === "Active");
const sumAmt = a => a.reduce((s, c) => s + c.amount, 0);

/* ---------- searchable combobox ---------- */
let suggestionId = 0;
function suggest(input, getItems, onPick, opts = {}) {
  const wrap = input.parentElement; wrap.classList.add("suggest");
  const list = document.createElement("div"); list.className = "sg-list hide"; wrap.appendChild(list);
  list.id = "suggestions-" + ++suggestionId;
  list.setAttribute("role", "listbox");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  let items = [], idx = 0, picked = null, moved = false;
  const show = visible => {
    list.classList.toggle("hide", !visible);
    input.setAttribute("aria-expanded", String(visible));
    if (!visible) input.removeAttribute("aria-activedescendant");
  };
  const highlight = scroll => {
    const options = $$("[data-i]", list);
    options.forEach((option, i) => {
      option.classList.toggle("on", i === idx);
      option.setAttribute("aria-selected", String(i === idx));
    });
    const option = options[idx];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      if (scroll) option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  };
  show(false);
  const normalize = opts.normalize || norm;
  const fmt = it => opts.free ? it.value : `${it.value} (${it.label})`;
  const render = () => {
    const q = normalize(input.value);
    const rank = it => { if (it.last) return 9; const v = normalize(it.value); if (!q) return 0; if (v === q) return 0; if (v.startsWith(q)) return 1; if (v.includes(q)) return 2; return 3; };
    items = getItems().filter(it => !q || it.last || [it.value, it.label, it.sub, ...(Array.isArray(it.aliases) ? it.aliases : [])].some(f => normalize(f).includes(q)))
      .map(it => ({ it, r: rank(it) })).sort((a, b) => a.r - b.r).slice(0, opts.max || 40).map(x => x.it);
    idx = 0; moved = false; list.innerHTML = items.map((it, i) => `<div data-i="${i}" id="${list.id}-${i}" role="option">${it.html || `<span><b>${esc(it.value)}</b> ${esc(it.label)}</span>`}<small>${esc(it.sub || "")}</small></div>`).join("") || `<div class="mut" role="option" aria-disabled="true">${bi("কিছু পাওয়া যায়নি", "No matches")}</div>`;
    show(!!(items.length || input.value));
    highlight(false);
  };
  const pick = it => { picked = it; input.value = fmt(it); show(false); onPick && onPick(it); };
  input.addEventListener("input", () => { picked = null; onPick && onPick(null); render(); });
  input.addEventListener("focus", () => { input.select(); render(); });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.isComposing || e.keyCode === 229 || e.repeat)) return;
    if (list.classList.contains("hide") && ["ArrowDown", "ArrowUp"].includes(e.key)) render();
    if (e.key === "ArrowDown") { idx = Math.min(idx + 1, items.length - 1); moved = true; e.preventDefault(); } else if (e.key === "ArrowUp") { idx = Math.max(idx - 1, 0); moved = true; e.preventDefault(); }
    else if (e.key === "Enter" || e.key === "Tab") {
      if (e.key === "Tab" && opts.pickOnTab === false) { show(false); return; }
      const exact = items.find(it => !it.last && normalize(it.value) === normalize(input.value)), sel = items[idx];
      const cand = opts.free && !input.value.trim() ? null : (exact || (sel && (!sel.last || moved) ? sel : null));
      if (!picked && cand && !list.classList.contains("hide")) { pick(cand); if (e.key === "Enter") { e.preventDefault(); input.dispatchEvent(new CustomEvent("picked")); } }
      else if (picked && e.key === "Enter") { e.preventDefault(); input.dispatchEvent(new CustomEvent("picked")); }
      return;
    } else if (e.key === "Escape" && !list.classList.contains("hide")) {
      e.preventDefault(); e.stopPropagation(); show(false); return;
    } else return;
    highlight(true);
  });
  list.addEventListener("mousedown", e => { const d = e.target.closest("[data-i]"); if (d) { e.preventDefault(); pick(items[+d.dataset.i]); input.dispatchEvent(new CustomEvent("picked")); } });
  let bt = 0; input.addEventListener("blur", () => { clearTimeout(bt); bt = setTimeout(() => show(false), 120); });
  input.addEventListener("focus", () => clearTimeout(bt));
  return { get: () => picked, set: it => { if (it) pick(it); else { picked = null; input.value = ""; } }, setSilent: it => { picked = it; input.value = it ? fmt(it) : ""; } };
}
const acItems = (all = false) => (all ? S.accounts : activeAccounts()).map(a => ({ value: a.code, label: a.holder || "", sub: a.bank || "" }));

/* ---------- shell / router ---------- */
const ROUTES = {
  dash: { t: "ড্যাশবোর্ড", ic: "home", roles: "asb", sec: "top", f: () => vDash },
  boss: { t: "ব্যবসার সারসংক্ষেপ", ic: "pulse", roles: "ab", sec: "biz", f: () => vBoss },
  pl: { t: "লাভ-ক্ষতি", ic: "trend", roles: "ab", sec: "biz", f: () => vPl },
  roi: { t: "কোম্পানির ROI", ic: "coins", roles: "a", sec: "biz", f: () => vRoi },
  ratios: { t: "অনুপাত বিশ্লেষণ", ic: "chart", roles: "ab", sec: "biz", f: () => vRatios },
  bflow: { t: "ব্যালেন্স ফ্লো", ic: "wallet", roles: "ab", sec: "biz", f: () => vBflow },
  tbal: { t: "ট্রায়াল ব্যালেন্স", ic: "table", roles: "ab", sec: "biz", f: () => vTbal },
  bsheet: { t: "ব্যালেন্স শিট", ic: "list", roles: "ab", sec: "biz", f: () => vBsheet },
  entry: { t: "চেক পোস্টিং", ic: "plus", roles: "as", sec: "main", f: () => vEntry },
  status: { t: "চেক স্ট্যাটাস", ic: "flag", roles: "as", sec: "main", f: () => vStatus },
  cheques: { t: "চেক রেজিস্টার", ic: "list", roles: "asb", sec: "main", f: () => vCheques },
  closing: { t: "ব্যাংক ক্লোজিং", ic: "bank", roles: "as", sec: "bank", f: () => vClosing },
  crep: { t: "ব্যাংক সামারি", ic: "img", roles: "asb", sec: "bank", f: () => vCrep },
  reports: { t: "ব্যাংক বিবরণ", ic: "chart", roles: "asb", sec: "bank", f: () => vReports },
  cash: { t: "ক্যাশ খাতা", ic: "book", roles: "as", sec: "cash", f: () => vCashBook },
  cashchk: { t: "ক্যাশ যাচাই", ic: "check", roles: "as", sec: "cash", f: () => vCash },
  cashsum: { t: "ক্যাশ সামারি", ic: "pulse", roles: "asb", sec: "cash", f: () => vCashSum },
  cashrep: { t: "ক্যাশ রিপোর্ট", ic: "pie", roles: "asb", sec: "cash", f: () => vCashRep },
  dcol: { t: "কালেকশন এন্ট্রি", ic: "coins", roles: "as", sec: "dist", f: () => vDcol },
  dsum: { t: "কালেকশন সামারি", ic: "trend", roles: "asb", sec: "dist", f: () => vDsum },
  drep: { t: "কালেকশন রিপোর্ট", ic: "table", roles: "asb", sec: "dist", f: () => vDrep },
  books: { t: "চেক বই", ic: "book", roles: "asb", sec: "more", f: () => vBooks },
  accounts: { t: "অ্যাকাউন্টস", ic: "card", roles: "asb", sec: "more", f: () => vAccounts },
  register: { t: "ক্যাশ লেজার", ic: "ledger", roles: "asb", sec: "more", f: () => vRegister },
  dparty: { t: "পার্টি তালিকা", ic: "users", roles: "asb", sec: "more", f: () => vDparty },
  rem: { t: "রিমাইন্ডার", ic: "bell", roles: "asb", sec: "more", f: () => vRem },
  settings: { t: "সেটিংস", ic: "gear", roles: "asb", sec: "more", f: () => vSettings },
  recon: { t: "Tally মিলানো", ic: "check", roles: "ab", sec: "cash", f: () => vRecon },
  audit: { t: "অডিট ও সিকিউরিটি", ic: "shield", roles: "b", sec: "more", f: () => vSecurity },
  admin: { t: "অ্যাডমিন", ic: "sliders", roles: "a", sec: "more", f: () => vAdmin }
};
const SECS = { top: "", biz: "ব্যবসার অবস্থা", main: "চেক", bank: "ব্যাংক", cash: "ক্যাশ", dist: "ডিস্ট্রিবিউশন কালেকশন", sales: "সেলস টিম", more: "অন্যান্য" };
const roleKey = () => ({ admin: "a", staff: "s", boss: "b", sales: "r" }[S.me.role]);
const isSales = () => S.me?.role === "sales";
const WRITE_ROUTES = {
  entry: () => moduleCan("cheque", "entry"),
  status: () => moduleCan("cheque", "edit"),
  closing: () => moduleOpen("bank"),
  cash: () => moduleOpen("cash"),
  dcol: () => moduleOpen("collection")
};
const allowed = () => Object.keys(ROUTES).filter(k => WRITE_ROUTES[k] ? WRITE_ROUTES[k]() : ROUTES[k].roles.includes(roleKey()));
let cleanup = null;
const getTheme = () => document.documentElement.dataset.theme || "light";
function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem("nabiad_theme", t); } catch { } btApply(BT_ON); $$(".th-ic").forEach(e => e.innerHTML = ico(t === "dark" ? "sun" : "moon")); }
function badges() { return { status: pendingOld().length, books: allMissing().reduce((a, x) => a + x.st.missingCount, 0) + openMarks().length, rem: typeof dueList === "function" ? dueList().length : 0 }; }
function sideMin(on, save = true) { sideFlyClose(); document.documentElement.dataset.side = on ? "min" : ""; if (save) try { localStorage.setItem("nabiad_side", on ? "min" : "full"); } catch { } const b = $("#sbtog"); if (b) { const t = LANG === "en" ? (on ? "Expand sidebar" : "Minimize sidebar") : (on ? "সাইডবার বড় করুন" : "সাইডবার ছোট করুন"); b.title = t; b.setAttribute("aria-label", t); b.setAttribute("aria-expanded", on ? "false" : "true"); } }
function shell() {
  loadBot();
  const keys = allowed(), bd = badges();
  const link = k => { const r = ROUTES[k]; const n = bd[k]; return `<a href="#/${k}" data-k="${k}" title="${esc(r.t)}">${ico(r.ic)}<span>${r.t}</span>${n ? `<span class="badge">${n}</span>` : ""}</a>`; };
  /* v6.49: accordion sidebar — Dashboard · collapsible groups (v6.294 adds Business status) · pinned utilities */
  const UTIL = ["rem", "settings", "audit", "admin"], GR = [["biz", bi("ব্যবসার অবস্থা", "Business status"), "pulse", "#a78bfa"], ["main", bi("চেক", "Cheque"), "chq", "#5ebbdb"], ["bank", bi("ব্যাংক", "Bank"), "vault", "#38bdf8"], ["cash", bi("ক্যাশ", "Cash"), "note", "#34d399"], ["dist", bi("কালেকশন", "Collection"), "net", "#fbbf24"], ["inv", bi("ইনভেন্টরি", "Inventory"), "ivbox", "#38bdf8"], ["sales", bi("সেলস টিম", "Sales team"), "users", "#fbbf24"], ["more", bi("আরও", "More"), "grid", "#c4b5fd"]];
  const inGroup = g => keys.filter(k => ROUTES[k].sec === g && !UTIL.includes(k) && !ROUTES[k].hid);
  let nav = ["dash"].filter(k => keys.includes(k)).map(link).join("");
  GR.forEach(([g, lab, ic, col]) => { const ks = inGroup(g); if (!ks.length) return; const n = ks.reduce((a, k) => a + (bd[k] || 0), 0);
    nav += `<div class="ng" data-g="${g}" data-ks="${ks.join(",")}" style="--gc:${col}"><button type="button" class="ng-h" aria-expanded="false" title="${esc(lab)}"><span class="gi">${ico(ic)}</span><span class="gl">${lab}</span><span class="gb badge" ${n ? "" : "hidden"}>${n || ""}</span><span class="chv">${ico("chev")}</span></button><div class="ng-b"><div class="ng-bi">${ks.map(link).join("")}</div></div></div>`; });
  const ut = UTIL.filter(k => k !== "settings" && keys.includes(k)), navFix = ut.length ? `<div class="nsep"></div>` + ut.map(link).join("") : "";   /* Settings opens from the profile picture in the top bar */
  const TABS = [
    [["entry", "status", "cheques"], "main", "চেক"],
    [["closing", "crep"], "bank", "ব্যাংক"],
    [["cash", "cashsum"], "cash", "ক্যাশ"],
    [["dcol", "dsum"], "dist", "কালেকশন"],
    [["shome"], "sales", "হোম"],
    [["sorder"], "sales", "অর্ডার"],
    [["scol"], "sales", "কালেকশন"],
    [["sledger"], "sales", "লেজার"]
  ].map(([pages, sec, label]) => [pages.find(k => keys.includes(k)), sec, label]).filter(([k]) => k);
  const mob = TABS.map(t => t[0]);
  $("#app").innerHTML = `<button type="button" class="skip-link" id="skip">${bi("মূল অংশে যান", "Skip to content")}</button><div id="route-live" class="sr-only" role="status" aria-live="polite"></div><div class="shell">
    <aside class="side"><div class="brand">${brandHTML({ ver: true })}<button class="sbtog" id="sbtog" type="button">${ico("chev")}</button></div>
      <nav class="nav">${nav}</nav>
      ${navFix ? `<nav class="nav navfix" aria-label="Utilities">${navFix}</nav>` : ""}</aside>
    <div class="mainwrap">${S.viewAs ? viewAsBar() : ""}
      <header class="topbar"><div class="tb-brand">${brandMark()}${APP_BRAND.logo ? esc(APP_BRAND.name) : `<i class="nb-word" role="img" aria-label="NABIAD"></i>`}</div><div class="crumb" id="crumb"></div><div class="sp"></div>
        <button class="searchbtn" id="qs"${isSales() ? ' style="display:none"' : ""}>${ico("search").replace("<svg", '<svg width="16" height="16"')}<span class="lbl">চেক / অ্যাকাউন্ট খুঁজুন…</span><kbd>Ctrl K</kbd></button>
        <button class="iconbtn bell" id="bell" title="রিমাইন্ডার ও সতর্কতা">${ico("bell")}<span class="bb"></span></button>${DEMO ? "" : `<button class="sync" id="sync"></button>`}<button class="iconbtn th-ic" id="theme" title="থিম">${ico(getTheme() === "dark" ? "sun" : "moon")}</button>
        <button type="button" class="ub" id="ub" aria-haspopup="dialog" aria-expanded="false" title="${bi("প্রোফাইল ও সেটিংস", "Profile and settings")}" aria-label="${bi("প্রোফাইল ও সেটিংস", "Profile and settings")}">${avaEl(S.me.id, S.me.name, S.me.email, safeAvatarSrc(avaMap()[S.me.id]) ? "has" : "")}<b>${esc(S.me.role)}</b>${ico("chev")}</button></header>
      <main class="main" id="main" tabindex="-1"><div id="view"></div></main></div></div>
    <nav class="mnav">${TABS.map(([k, sec, lab]) => `<a href="#/${k}" data-tab="${k}" data-sec="${sec}"><span class="mi">${ico(ROUTES[k].ic)}</span><span class="ml">${lab}</span>${tabBadge(sec, bd)}</a>`).join("")}<button type="button" id="more" data-sec="more" aria-haspopup="dialog" aria-expanded="false"><span class="mi">${ico("more")}</span><span class="ml">আরও</span>${tabBadge("more", bd)}</button></nav>`;
  // Magic UI Magic Card, adapted for the static app: share one rAF-throttled pointer listener per view.
  if (matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
    let mpRaf = 0, mpCard = null, mpX = 0, mpY = 0;
    $("#view").addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse") return;
      const card = event.target.closest(".magic-card");
      if (!card) return;
      mpCard = card; mpX = event.clientX; mpY = event.clientY;
      if (!mpRaf) mpRaf = requestAnimationFrame(() => {
        mpRaf = 0;
        if (!mpCard?.isConnected) return;
        const { left, top } = mpCard.getBoundingClientRect();
        mpCard.style.setProperty("--magic-x", `${mpX - left}px`);
        mpCard.style.setProperty("--magic-y", `${mpY - top}px`);
      });
    }, { passive: true });
  }
  const lo = S.viewAs ? () => viewAsEnd() : async () => {
    if (!DEMO && Outbox.count() && !ask(bi(`${Outbox.count()}টি অফলাইন এন্ট্রি এখনো সিঙ্ক হয়নি। লগআউট করলে এই ডিভাইসে অন্য কেউ সেগুলো দেখতে পাবে না, তবে আবার লগইন করে সিঙ্ক করতে হবে। লগআউট করবেন?`, `${Outbox.count()} offline ${Outbox.count() === 1 ? "entry is" : "entries are"} not synced yet. They remain isolated to your account until you sign back in. Sign out now?`))) return;
    await API.logout(); location.hash = ""; location.reload();
  };   /* v6.210: in a preview, "log out" ends the preview */
  $("#ub").onclick = () => userMenu(lo); $("#va-exit") && ($("#va-exit").onclick = () => viewAsEnd());
  $("#sbtog").onclick = () => sideMin(document.documentElement.dataset.side !== "min");
  $$(".nav .ng-h").forEach(h => h.onclick = () => { const g = h.parentElement; if (document.documentElement.dataset.side === "min") return sideFly(g, h); const was = g.classList.contains("open"); sideGroup(was ? null : g.dataset.g); }); /* accordion: one group open at a time */
  { let m = false; try { m = localStorage.getItem("nabiad_side") === "min"; } catch { } sideMin(m, false); }
  $("#theme").onclick = e => { const t = getTheme() === "dark" ? "light" : "dark"; window.NMotion ? NMotion.theme(e, () => setTheme(t)) : setTheme(t); };
  $("#qs").onclick = palette; $("#bell").onclick = () => { const d = dueList(); if (d.length) dueModal(d); else location.hash = "#/rem"; }; updateBell();
  if ($("#sync")) { $("#sync").onclick = () => navigator.onLine ? Outbox.flush() : toast("ইন্টারনেট নেই — নেট এলে নিজে থেকে সিঙ্ক হবে", "err"); syncBadge(); }
  $("#more").onclick = e => { e.preventDefault(); openMore(keys, mob, bd, lo); };

}
const tabBadge = (sec, bd) => { const n = sec === "main" ? bd.status : sec === "more" ? (bd.books || 0) + (bd.rem || 0) : 0; return n ? `<span class="badge">${n}</span>` : ""; };
const secOf = k => { const x = ROUTES[k]?.sec; return !x || x === "top" ? "more" : x; };
function setTabActive(k) {
  $$(".mnav [data-sec]").forEach(tab => {
    const active = tab.dataset.sec === secOf(k);
    tab.classList.toggle("on", active);
    if (active && tab.matches("a")) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  });
}
/* open the group that holds route k (or only the named group); everything else folds away */
/* v6.58: minimized sidebar shows one icon per group; clicking it opens a small flyout with that group's pages */
/* v6.306: the picture at the right end of the top bar opens the profile and settings menu */
let userMenuClose = null;
const ST_SECS = [["sx-pf", "users", "প্রোফাইল", "Profile", "নাম ও ছবি", "Name and photo"], ["sx-ap", "sliders", "চেহারা", "Appearance", "লেখার আকার, টেবিল, শুরুর পাতা", "Text size, tables, start page"], ["sx-al", "bell", "সতর্কতা", "Alerts", "রিমাইন্ডার ও নোটিফিকেশন", "Reminders and notifications"], ["sx-sc", "shield", "নিরাপত্তা", "Security", "পাসওয়ার্ড, 2FA, অটো-লক", "Password, 2FA, auto-lock"], ["sx-dt", "save", "অ্যাপ ও ডাটা", "App & data", "সংস্করণ ও সিঙ্ক", "Version and sync"]];
function openSettings(id) {
  const b = $(`#view .st-nav [data-jump="${id}"]`); if (b) return b.click();
  S.stJump = id; location.hash = "#/settings";
}
function userMenu(lo) {
  if (userMenuClose) return userMenuClose();
  const ub = $("#ub"), keys = allowed(), el = document.createElement("div"), row = (x, ic, t, sub = "") => `<button type="button" class="um-r" data-u="${x}"><span class="um-i">${ico(ic)}</span><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span></button>`;
  const seg = (x, opts, val) => `<div class="um-s" role="group">${opts.map(([k, l]) => `<button type="button" data-u="${x}:${k}" aria-pressed="${k === val}">${l}</button>`).join("")}</div>`;
  el.className = "um"; el.id = "um"; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", bi("প্রোফাইল ও সেটিংস", "Profile and settings"));
  el.innerHTML = `<div class="um-h">${avaEl(S.me.id, S.me.name, S.me.email, safeAvatarSrc(avaMap()[S.me.id]) ? "has" : "")}<div><b>${esc(S.me.name || "")}</b><small>${esc(S.me.email || "")}</small></div><span class="pill">${esc(S.me.role)}</span></div>
    <div class="um-q"><span>${bi("ভাষা", "Language")}</span>${seg("lg", [["bn", "বাংলা"], ["en", "English"]], LANG)}</div>
    ${keys.includes("settings") ? `<div class="um-g">${ST_SECS.map(([id, ic, b, e, sb1, se]) => row("s:" + id, ic, bi(b, e), bi(sb1, se))).join("")}</div>` : ""}
    <div class="um-g two">${keys.includes("admin") ? row("admin", "gear", bi("অ্যাডমিন", "Admin")) : ""}${row("wn", "bulb", bi("কী নতুন", "What's new"))}${isStandalone() ? "" : row("ins", "dl", bi("অ্যাপ ইনস্টল", "Install app"))}${row("lock", "lock", bi("এখনই লক", "Lock now"))}<button type="button" class="um-r out" data-u="lo"><span class="um-i">${ico("out")}</span><span><b>${S.viewAs ? bi("প্রিভিউ শেষ", "End preview") : bi("লগআউট", "Log out")}</b></span></button></div>`;
  document.body.append(el); ub.setAttribute("aria-expanded", "true"); el.focus({ preventScroll: true });
  const down = e => { if (!el.contains(e.target) && !ub.contains(e.target)) close(false); };
  const nav = () => close(false);
  function close(back = true) {
    if (!userMenuClose) return; userMenuClose = null;
    document.removeEventListener("pointerdown", down, true); window.removeEventListener("hashchange", nav);
    el.inert = true; el.classList.add("out"); setTimeout(() => el.remove(), 160);
    if (ub.isConnected) { ub.setAttribute("aria-expanded", "false"); if (back) ub.focus({ preventScroll: true }); }
  }
  userMenuClose = close; overlayKeys(el, close);
  document.addEventListener("pointerdown", down, true); window.addEventListener("hashchange", nav);
  el.onclick = e => {
    const b = e.target.closest("[data-u]"); if (!b) return; const [x, val] = b.dataset.u.split(":");
    close(false);
    if (x === "lg") { if (val !== LANG) setLang(val); }
    else if (x === "s") openSettings(val);
    else if (x === "admin") location.hash = "#/admin";
    else if (x === "wn") whatsNew();
    else if (x === "ins") installModal();
    else if (x === "lock") lockNow();
    else if (x === "lo") lo();
  };
}
function sideFlyClose() { const f = $("#sidefly"); if (f) { f._off && f._off(); f.remove(); } }
function sideFly(g, h) {
  const old = $("#sidefly"), same = old && old.dataset.g === g.dataset.g; sideFlyClose(); if (same) return;
  const f = document.createElement("div"); f.id = "sidefly"; f.className = "sidefly"; f.dataset.g = g.dataset.g; f.style.setProperty("--gc", g.style.getPropertyValue("--gc"));
  f.innerHTML = `<div class="sf-t">${esc($(".gl", g).textContent)}</div>` + $(".ng-bi", g).innerHTML;
  document.body.appendChild(f);
  const r = h.getBoundingClientRect(); f.style.left = (r.right + 10) + "px"; f.style.top = Math.max(8, Math.min(r.top, innerHeight - f.offsetHeight - 10)) + "px";
  const down = e => { if (!f.contains(e.target) && !h.contains(e.target)) sideFlyClose(); }, key = e => { if (e.key === "Escape") sideFlyClose(); };
  f._off = () => { document.removeEventListener("mousedown", down, true); document.removeEventListener("keydown", key, true); };
  document.addEventListener("mousedown", down, true); document.addEventListener("keydown", key, true);
  f.addEventListener("click", e => { if (e.target.closest("a")) sideFlyClose(); });
}
function sideGroup(k, byRoute) {
  $$(".nav .ng").forEach(g => { const has = byRoute ? !!$(`[data-k="${k}"]`, g) : g.dataset.g === k; g.classList.toggle("open", has); if (byRoute) g.classList.toggle("has-on", has); $(".ng-h", g).setAttribute("aria-expanded", has ? "true" : "false"); });
}
function refreshBadges() {
  const bd = badges();
  $$(".nav .ng").forEach(g => { const n = g.dataset.ks.split(",").reduce((a, k) => a + (bd[k] || 0), 0), b = $(".gb", g); b.textContent = n || ""; b.hidden = !n; });
  $$("[data-k]").forEach(a => { const n = bd[a.dataset.k]; let b = $(".badge", a); if (n) { if (!b) { b = document.createElement("span"); b.className = "badge"; a.appendChild(b); } b.textContent = n; } else b && b.remove(); });
  $$(".mnav [data-sec]").forEach(a => { const t = tabBadge(a.dataset.sec, bd); let b = $(".badge", a); if (t) { if (!b) { b = document.createElement("span"); b.className = "badge"; a.appendChild(b); } b.textContent = (t.match(/>(\d+)</) || [])[1]; } else b && b.remove(); });
}
/* label table cells so they can become cards on phones */
function labelTables(root) {
  if (!root || (root.nodeType !== 1 && root.nodeType !== 9)) return;
  const tables = new Set();
  if (root.nodeType === 1) {
    if (root.tagName === "TABLE") tables.add(root);
    else { const p = root.closest("table"); if (p) tables.add(p); }
  }
  $$("table", root).forEach(t => tables.add(t));
  tables.forEach(t => { const hs = $$("thead th", t).map(th => th.textContent.trim()); if (!hs.length) return; $$("tbody tr", t).forEach(tr => [...tr.children].forEach((td, i) => { if (!td.hasAttribute("data-l")) td.setAttribute("data-l", hs[i] || ""); })); });
}
/* v6.306: the wait picture has the shape of a page: header, figure cards, table rows */
const pageSkel = `<div class="sk-pg" aria-hidden="true"><div class="card sk-h"><i class="skel"></i><span><i class="skel"></i><i class="skel"></i></span></div><div class="sk-k">${`<div class="card"><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>`.repeat(4)}</div><div class="card sk-t">${`<div><i class="skel"></i><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>`.repeat(7)}</div></div>`;
async function route() {
  const v = $("#view");
  if (!S.me || !v) return;
  if (updReady && navigator.onLine && !Outbox.busy) { location.reload(); return; }   // switching page = safe moment to load the new version
  DIRTY = false;
  let k = (location.hash.match(/^#\/(\w+)/) || [])[1];
  if (k === "audit" && S.me.role === "admin") {
    const old = sessionStorage.getItem("nabiad_sec_tab");
    const target = ["audit", "backup", "sec"].includes(old) ? old : "audit";
    history.replaceState(null, "", "#/admin?tab=" + target);
    k = "admin";
  }
  if (!allowed().includes(k)) k = allowed().includes("dash") ? "dash" : allowed()[0];
  CUR = k; document.body.classList.remove("print-rep");
  if (cleanup) { cleanup(); cleanup = null; }
  $$("[data-k]").forEach(a => a.classList.toggle("on", a.dataset.k === k)); setTabActive(k); sideGroup(k, true);
  /* v6.253 (speed): measure the sidebar on the next frame, after the page is drawn, so a page change does not force an extra full layout */
  requestAnimationFrame(() => { try { const on = $(".side .nav a.on"); if (on) { const n = on.closest(".nav"), r = on.getBoundingClientRect(), nr = n.getBoundingClientRect(); if (r.top < nr.top + 8 || r.bottom > nr.bottom - 16) n.scrollTop += (r.top < nr.top + 8 ? r.top - nr.top - 40 : r.bottom - nr.bottom + 40); } } catch { } });
  const cr = $("#crumb"); if (cr) cr.textContent = ROUTES[k].t;
  document.title = tr(ROUTES[k].t) + " · " + brandFull() + " " + appVer(); { const rl = $("#route-live"); if (rl) rl.textContent = tr(ROUTES[k].t); }
  window.NMotion?.pageStart();   /* v6.264: new page starts at the top at once (no long smooth scroll back up) */
  v.innerHTML = pageSkel;
  TL.page = null; TL.since = Date.now();
  const tok = ++ROUTE_TOK;   // v6.67: a slow page that finishes after the user moved on must never paint its error over the newer page
  perfWatch(k, v, tok);
  try { const c = await ROUTES[k].f()(v) || null; if (tok !== ROUTE_TOK) { try { c && c(); } catch { } return; } cleanup = c; }
  catch (e) { console.error(e); if (tok !== ROUTE_TOK) return; v.innerHTML = `<div class="alert rd">${bi("ত্রুটি", "Error")}: ${esc(e.message || e)}</div>`; }
  try { window.scrollTo({ top: 0, behavior: "instant" }); } catch { window.scrollTo(0, 0); }
  window.NMotion?.pageIn(v);   /* v6.264: Apple-style page entrance + scroll reveal (src/motion.js) */
}
let ROUTE_TOK = 0;
/* v6.213 speed samples (owner's choice 2026-12-01): time from a page change until the page shows content (no skeleton, next paint),
   plus the start-up time once per load. Sent in small batches to perf_samples (Admin-only read). Only page key, ms, request count,
   device class and network type are sent: no amounts, names, ids or query text. Off in demo, offline and Admin "view as user". */
const PERF = { q: [], seen: new Set(), sent: 0, off: false, started: false, timer: 0, touched: false };
["keydown", "pointerdown"].forEach(e => document.addEventListener(e, () => { PERF.touched = true; }, { once: true, capture: true, passive: true }));   // login / 2FA typed before the first page: no start-up sample
try { performance.setResourceTimingBufferSize?.(1500); } catch { }
function perfWatch(route, v, tok) {
  if (DEMO || PERF.off || typeof VA !== "undefined" && VA || PERF.sent + PERF.q.length >= 300) return;
  const cold = !PERF.started && !PERF.touched, kind = cold ? "start" : "page", t0 = cold ? 0 : performance.now(); PERF.started = true;
  const chk = () => {
    if (tok !== ROUTE_TOK || performance.now() - t0 > 20000) return;   // left the page, or never became ready: not a sample
    if (v.isConnected && v.children.length && !v.querySelector(".skel")) return requestAnimationFrame(() => perfAdd(kind, route, t0));
    setTimeout(chk, 25);
  };
  setTimeout(chk, 0);
}
function perfAdd(kind, route, t0) {
  const t1 = performance.now(); let requests = 0;
  try { requests = performance.getEntriesByType("resource").filter(e => e.startTime >= t0 && e.startTime <= t1 && /\.supabase\.co\//.test(e.name)).length; } catch { }
  const c = navigator.connection, mobile = matchMedia("(max-width: 760px)").matches;
  PERF.q.push({ app_version: String(RUN_V || "?").slice(0, 20), kind, route: String(route).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30) || "unknown",
    ms: Math.min(120000, Math.round(t1 - t0)), first_visit: !PERF.seen.has(route), requests: Math.min(500, requests),
    device: ((mobile ? "mobile" : "desktop") + (navigator.deviceMemory ? "-" + navigator.deviceMemory + "gb" : "")).slice(0, 40), net: c?.effectiveType ? String(c.effectiveType).slice(0, 10) : null });
  PERF.seen.add(route);
  if (!PERF.timer) PERF.timer = setTimeout(perfFlush, PERF.q.length >= 20 ? 0 : 60000);
}
async function perfFlush() {
  PERF.timer = 0;
  if (DEMO || PERF.off || !PERF.q.length || !sb || !S.me || typeof VA !== "undefined" && VA || !navigator.onLine) return;
  const rows = PERF.q.splice(0, 50);
  try {
    const { error } = await sb.from("perf_samples").insert(rows);
    if (error) { if (/perf_samples|PGRST205|42P01|42501|schema cache|does not exist|permission/i.test(`${error.code || ""} ${error.message || ""}`)) PERF.off = true; return; }   // table not there yet, or not allowed: stop quietly
    PERF.sent += rows.length;
    try { performance.clearResourceTimings(); } catch { }
  } catch { }
  if (PERF.q.length && !PERF.timer) PERF.timer = setTimeout(perfFlush, 60000);
}
document.addEventListener("visibilitychange", () => { if (document.hidden && PERF.q.length) { clearTimeout(PERF.timer); perfFlush(); } });
/* ---------- button roles: ONE look per purpose, everywhere (see .btn.s-* in style.css) ----------
   Close/Cancel, Save, Edit, View, Delete, Print, Share are recognised from the label (EN + BN) and given
   the same colour/pattern on every page. Add data-role="edit|view|del|close|print|share|save" to force one. */
(function () {
  const ROLE_RX = [
    ["close", /^(close|cancel|dismiss|বন্ধ|বন্ধ করুন|বাতিল|বাতিল করুন)$/i],
    ["del",   /^(delete|remove|মুছুন|মুছে ফেলুন|মুছবেন)(\s|$)/i],
    ["edit",  /^(edit|এডিট|সম্পাদনা)(\s|$)/i],
    ["view",  /^(view|দেখুন|বিস্তারিত)(\s|$)/i],
    ["print", /^(print|প্রিন্ট)(\s|$)/i],
    ["share", /^(share|শেয়ার)(\s|$)/i],
    ["photo", /^(add photo|replace photo|ছবি যোগ|ছবি বদলান)(\s|$)/i],
    ["remind", /^(reminders?|রিমাইন্ডার)(\s|$)/i],
    ["save",  /^(save|সেভ)(\s|$)/i]
  ];
  const VARIANT = /\b(pri|ok|bad|rdo|ghost|s-close|s-del|s-edit|s-view|s-print|s-share|s-photo|s-remind)\b/;
  const SKIP = ".dnav, .chips, .chip, .cp-header, .bk-tabs, .nav, .mnav, .sheet2, .topbar, .tabs";
  let queued = false, roots = [document.documentElement];   // v6.176: scan only newly added nodes, not the whole document, after each change
  const scan = sel => { const out = []; for (const r of roots) { if (r.nodeType !== 1) continue; if (r.matches(sel)) out.push(r); r.querySelectorAll(sel).forEach(e => out.push(e)); } return out; };
  const decorate = () => {
    queued = false;
    const jobs = [scan("button[title]:not([aria-label]),a[title]:not([aria-label])"), scan(".btn:not([data-role-done]):not(.iconbtn)")]; roots = [];
    jobs[0].forEach(el => { if (!el.textContent.trim()) el.setAttribute("aria-label", el.getAttribute("title")); });
    jobs[1].forEach(el => {
      el.setAttribute("data-role-done", "1");
      if (el.closest(SKIP)) return;
      let role = el.dataset.role;
      if (!role) {
        if (VARIANT.test(el.className)) return;
        const label = el.textContent.replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim();
        if (!label || label.split(" ").length > 3) return;
        role = (ROLE_RX.find(([, rx]) => rx.test(label)) || [])[0];
      }
      if (!role) return;
      el.classList.add(role === "save" ? "pri" : "s-" + role);
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(decorate); } };
  new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(x => { const e = x.nodeType === 1 ? x : x.parentElement; if (e) roots.push(e); }); queue(); }).observe(document.documentElement, { childList: true, subtree: true });
  queue();
})();

/* ---------- command palette (Ctrl+K) ---------- */
function palette() {
  if ($(".pal")) return;
  const el = document.createElement("div"); el.className = "pal";
  el.innerHTML = `<div class="box"><input placeholder="চেক নং, A/C কোড, হোল্ডার, পার্টি, টাকা বা পাতার নাম…" autocomplete="off"><div class="res"></div></div>`;
  document.body.appendChild(el);
  const inp = $("input", el), res = $(".res", el); let items = [], idx = 0;
  const close = () => el.remove();
  const draw = () => {
    const q = inp.value.trim(), n = norm(q); items = [];
    const pages = allowed().filter(k => !n || norm(ROUTES[k].t + k).includes(n)).map(k => ({ g: "পাতা", ic: ROUTES[k].ic, t: ROUTES[k].t, s: "", go: () => location.hash = "#/" + k }));
    let chq = [], acc = [];
    if (n) {
      acc = S.accounts.filter(a => norm(a.code + a.holder + a.bank + (a.acno || "")).includes(n)).slice(0, 6).map(a => ({ g: "অ্যাকাউন্ট", ic: "card", t: `<b>${esc(a.code)}</b> · ${esc(a.holder || "")}`, s: `${esc(a.bank || "")} ${a.acno ? "· " + esc(a.acno) : ""}`, go: () => { location.hash = "#/accounts"; setTimeout(() => { const i = $("#acf-q"); if (i) { i.value = a.code; i.dispatchEvent(new Event("input")); } }, 60); } }));
      const raw = q.replace(/,/g, "");
      chq = S.cheques.filter(c => String(c.no).includes(raw) || norm(c.code + c.no + (c.party || "") + (c.remarks || "")).includes(n) || String(c.amount) === raw).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10)
        .map(c => ({ g: "চেক", ic: "list", t: `<b>${esc(c.code)} · ${c.no}</b> &nbsp;<span class="num">৳ ${money(c.amount)}</span> &nbsp;${stTag(c.status)}`, s: `${dmy(c.date)} · ${esc(c.purpose.split(" (")[0])}${c.party ? " · " + esc(c.party) : ""}`, go: () => chequeModal(c, () => { }) }));
    }
    let extra = []; try { extra = typeof window.paletteExtra === "function" ? window.paletteExtra(q) || [] : []; } catch { }   // modules can add results (tally.js: Tally search)
    const help = n ? [["bulb", bi("কী নতুন (রিলিজ নোট)", "What's new (release notes)"), "whats new release notes changelog version কী নতুন সংস্করণ", () => setTimeout(whatsNew, 0)],
      ["info", bi("কীবোর্ড শর্টকাট", "Keyboard shortcuts"), "keyboard shortcuts help শর্টকাট সহায়িকা", () => setTimeout(shortcutsHelp, 0)]]
      .filter(h => norm(h[1] + " " + h[2]).includes(n)).map(([ic, t, , go]) => ({ g: bi("সহায়তা", "Help"), ic, t: esc(t), s: "", go })) : [];
    items = [...chq, ...acc, ...extra, ...pages.slice(0, n ? 4 : 10), ...help]; idx = 0; let g = "";
    res.innerHTML = items.map((it, i) => { const h = it.g !== g ? `<div class="grp">${(g = it.g)}</div>` : ""; return h + `<div class="it ${i === 0 ? "on" : ""}" data-i="${i}">${ico(it.ic).replace("<svg", '<svg width="18" height="18" style="color:var(--mut)"')}<div class="t"><div>${it.t}</div>${it.s ? `<div class="mut sm">${it.s}</div>` : ""}</div></div>`; }).join("") || `<div class="empty">কিছু পাওয়া যায়নি</div>`;
  };
  const pick = i => { const it = items[i]; if (!it) return; close(); it.go(); };
  inp.addEventListener("input", draw);
  inp.addEventListener("keydown", e => {
    if (e.key === "Escape") return close();
    if (e.key === "Enter") { e.preventDefault(); return pick(idx); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); idx = Math.max(0, Math.min(items.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1))); $$(".it", res).forEach((d, i) => d.classList.toggle("on", i === idx)); $$(".it", res)[idx]?.scrollIntoView({ block: "nearest" }); }
  });
  res.addEventListener("click", e => { const d = e.target.closest("[data-i]"); if (d) pick(+d.dataset.i); });
  el.addEventListener("mousedown", e => { if (e.target === el) close(); });
  draw(); inp.focus();
}
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && S.me) { e.preventDefault(); palette(); } });
/* ---------- keyboard shortcuts help (press ?) ---------- */
function shortcutsHelp() {
  if ($(".mback") || $(".pal")) return;
  const rows = [
    ["Ctrl K  /  ⌘ K", bi("সার্চ ও দ্রুত নেভিগেশন (চেক, অ্যাকাউন্ট, পাতা)", "Search and quick navigation (cheques, accounts, pages)")],
    ["Ctrl Shift L", bi("অ্যাপ এখনই লক করুন", "Lock the app now")],
    ["Ctrl Enter", bi("এন্ট্রি পাতায় সংরক্ষণ", "Save on the entry page")],
    ["/", bi("এন্ট্রি পাতায় খোঁজার ঘরে যান", "Jump to the search box on the entry page")],
    ["Esc", bi("খোলা ডায়ালগ বা সার্চ বন্ধ", "Close the open dialog or search")],
    ["?", bi("এই সহায়িকা", "This help")]
  ];
  rows.push(["Shift N", bi("কী নতুন (রিলিজ নোট)", "What's new (release notes)")]);
  modal(`<h2>${bi("কীবোর্ড শর্টকাট", "Keyboard shortcuts")}</h2><div class="modal-body"><table class="kbd-help"><tbody>${rows.map(([k, d]) => `<tr><td>${k.split("  /  ").map(x => `<kbd>${esc(x)}</kbd>`).join(" / ")}</td><td>${esc(d)}</td></tr>`).join("")}</tbody></table></div><div class="modal-actions"><button class="btn" id="kh-x" type="button">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => { $("#kh-x", root).onclick = close; });
}
/* ---------- v6.193: What's new (release notes, shown once per release) ---------- */
const RELEASE_NOTES = [
  { v: "6.311", d: "2026-12-31", items: [
    ["Admin → সেটআপ ও ব্যাকআপ → পুরনো Tally: কোন কোম্পানির কোন বছর archive এ এসেছে, কত voucher, আর closing Tally র সাথে মিলেছে কি না", "Admin → Setup & Backup → Older Tally: which years of each company are in the archive, how many vouchers, and whether the closing matches Tally"],
    ["ভাউচার খুঁজুন এ পুরনো বছরের voucher ও পাওয়া যাবে (archive চালু হলে)", "Voucher search also finds vouchers of older years (once the archive is switched on)"],
  ] },
  { v: "6.310", d: "2026-12-31", items: [
    ["ফোনে Trial Balance এর নামের কলাম চওড়া হয়েছে: group ও ledger এর নাম আর মাঝখানে ভাঙে না", "Trial Balance on a phone: the name column is wider, so group and ledger names no longer break in the middle of a word"],
  ] },
  { v: "6.309", d: "2026-12-31", items: [
    ["P&L আর period bar এর বছরের তালিকা এখন Tally তে থাকা প্রথম বছর থেকে শুরু হয় (পুরনো বছর আনা হলে সেগুলোও দেখা যাবে)", "P&L and period bar year lists now start at the first year the Tally mirror holds, so older years show once they are loaded"],
    ["Bridge 1.9.2: \"Find history in Tally\" প্রতিটা company র Books beginning তারিখের report বানায়, শুধু পড়ে, কিছু upload করে না", "Bridge 1.9.2: \"Find history in Tally\" reports each company's Books beginning date; read-only, nothing is uploaded"],
  ] },
  { v: "6.308", d: "2026-12-29", items: [
    ["লোগো নতুন করে আঁকা: ধার এখন মসৃণ ও স্পষ্ট; লগইন পেজে একটু বড়", "Logo redrawn: its edges are now smooth and sharp, and it is a little larger on the log in page"],
    ["টু-স্টেপ ভেরিফিকেশনের বক্স এখন বড় স্ক্রিনেও মাঝখানে", "The two-step verification box now stands in the middle on wide screens too"],
  ] },
  { v: "6.307", d: "2026-12-29", items: [
    ["Login পাতায় নিবন্ধন: নতুন লোক নাম, ইমেইল ও মোবাইল দিয়ে অনুরোধ পাঠাতে পারবেন। Admin অনুমোদন না দিলে লগইন চালু হবে না।", "Register on the log in screen: a new person sends name, email and mobile number. No login works until the Admin approves."],
    ["Admin → ব্যবহারকারী পাতায় অনুরোধগুলো থাকে: অনুমোদন দিয়ে Role ও পাসওয়ার্ড ঠিক করুন, অথবা বাতিল করুন। নতুন অনুরোধ এলে bell-এ জানাবে।", "Admin → Users lists the requests: approve with a role and a password, or reject. The bell tells the Admin about a new one."],
    ["উপরের ভাষার বোতাম আর sidebar-এর নিচের নাম ও লগআউট সরানো হয়েছে। দুটোই এখন উপরে ডানে আপনার ছবির menu-তে। থিমের বোতাম আগের মতো উপরেই আছে।", "The language switch in the top bar and the name and log out card in the sidebar are gone. Both are in the menu behind your picture at the top right. The theme button stays in the top bar."],
  ] },
  { v: "6.306", d: "2026-12-29", items: [
    ["পুরো app-এ নতুন রং ও font: সবুজ N logo, Magenta থেকে Cyan gradient, হালকা sidebar। বাংলা digits এখন সব সমান চওড়া, তাই টাকার column সোজা থাকে।", "New colours and fonts in the whole app: the green N logo, a magenta-to-cyan gradient and a light sidebar. Bangla digits now have equal width, so amounts line up in columns."],
    ["নতুন Loading ও Login পাতা, আর popup, পাতা ও tab বদলানো এখন আরও মসৃণ।", "New start-up and log in screens, and smoother windows, page changes and tabs."],
    ["উপরে ডানে আপনার ছবি: চাপলে থিম, ভাষা, সেটিংস, লক ও লগআউটের menu খোলে।", "Your picture at the top right opens a menu with theme, language, settings, lock and log out."],
    ["আগের বেগুনি রং ভালো লাগলে Admin → Brand-এ Classic Indigo বাছুন।", "If you prefer the earlier purple, the Admin can pick Classic Indigo in Admin → Brand."],
  ] },
  { v: "6.305", d: "2026-12-29", items: [
    ["Tally-তে কিছু বদলালে খোলা পাতার অঙ্ক এখন নিজে থেকেই বদলায় (লাভ-ক্ষতি, ব্যালেন্স শিট, লেজার, Tally ড্যাশবোর্ড), Refresh চাপতে হয় না।", "When something changes in Tally, the figures on an open page now renew by themselves (Profit & Loss, Balance Sheet, ledgers, Tally Dashboard); no Refresh needed."],
    ["Tally-তে কোম্পানির নাম বদলালে app-এও নতুন নাম দেখায়, পুরোনো হিসাব একই থাকে।", "A company renamed in Tally shows its new name in the app too; its earlier entries stay together."],
  ] },
  { v: "6.304", d: "2026-12-27", items: [
    ["অ্যাডমিন পাতা নতুন করে সাজানো: পুরো চওড়া menu bar, আর সারসংক্ষেপে কী কাজ বাকি, টিমের শেষ লগইন ও সাম্প্রতিক কাজ এক নজরে।", "The Admin page is newly arranged: a full-width menu bar, and an overview that shows what needs attention, the team's last sign-ins and recent activity at a glance."],
    ["অডিট লগে সহজ নাম ও দিন-মাস-বছর তারিখ, আর বিস্তারিত button এক সারিতে।", "The audit log uses plain names and day-month-year dates, with the Details button on the same row."],
  ] },
  { v: "6.303", d: "2026-12-27", items: [
    ["সেটিংস পাতা নতুন করে সাজানো: উপরে আপনার ছবি, নাম আর অ্যাপের অবস্থা এক কার্ডে, পুরো চওড়া menu bar, আর পাশাপাশি সমান কার্ড।", "The Settings page is newly arranged: your photo, name and the state of the app in one card at the top, a full-width menu bar, and equal cards side by side."],
    ["থিম, ভাষা, লেখার আকার, টেবিল, মোশন, শব্দ ও শুক্রবার এক চাপেই বদলায়। পাসওয়ার্ড এখন নিরাপত্তায়, Push নোটিফিকেশন সতর্কতায়।", "Theme, language, text size, tables, motion, sound and Friday change with one tap. The password is now under Security, push notifications under Alerts."],
  ] },
  { v: "6.302", d: "2026-12-27", items: [
    ["ড্যাশবোর্ডে ASM অনুযায়ী Closing আর ডেলিভারি বাকি: মোট এখন তালিকার একদম নিচে, দুই কার্ডে একই লাইনে; ডেলিভারি বাকির মোটে কার্টনও দেখা যায়।", "Dashboard, ASM-wise closing and Pending delivery: the total is now at the very bottom of the list, on the same line in both cards; the pending total also shows cartons."],
    ["আবহাওয়ার window-তে আপনার এলাকা ও শহরের নাম দেখা যায়।", "The weather window shows the name of your area and city."],
  ] },
  { v: "6.301", d: "2026-12-27", items: [
    ["Dashboard-এর মাঝের menu bar এখন পুরো চওড়ায়, icon সহ; বাড়তি search সরানো হয়েছে (উপরের search আগের মতোই আছে)। ফোনে পাশে না টেনেই সব কটি দেখা যায়।", "The menu bar inside the Dashboard now fills the row and has icons; its extra search box is gone (the search at the top stays). On a phone every item shows without sliding."]
  ] },
  { v: "6.299", d: "2026-12-27", items: [
    ["Dashboard-এর উপরের অংশ নতুন: এক পাশে শুভেচ্ছা ও চারটি কাজের button, অন্য পাশে মোট তহবিল; নিচে এক সারিতে আজকের কাজের অবস্থা আর কী বাকি।", "The top of the Dashboard is new: greeting and the four work buttons on one side, total funds on the other; below them one row shows the state of today's work and what needs attention."],
    ["ওই অংশে নতুন: AM/PM সহ চলতি ঘড়ি, বাংলা তারিখ, নিজের এলাকার আবহাওয়া, আজকের ডেলিভারি, কালেকশন, চেক ও ক্যাশ (আগের দিনের পাশে), মাস শেষে কালেকশনের অনুমান, আর পরের কাজের link।", "New in it: a running clock with AM/PM, the Bangla date, the weather where you are, today's delivery, collection, cheques and cash beside the previous entry, the estimated collection by month end, and a link to the next task."],
    ["Mouse রাখলে card বা link-এর চারপাশে আর মোটা border দেখায় না; শুধু হালকা রং বদলায়, পুরো app-এ।", "Hovering a card or link no longer draws a thick border around it; only a light tint changes, everywhere in the app."],
    ["Tally-র Ledger Explorer ও Voucher Explorer-এ একই Cash & Bank বই আর দুইবার আসে না; মোট সংখ্যা ও Excel-ও ঠিক।", "The Tally Ledger Explorer and Voucher Explorer no longer list the same Cash & Bank book twice; the totals and Excel match."],
    ["পাতার শেষের নিচে আর ফাঁকা জায়গায় scroll হয় না, আর robot sidebar-এর menu ঢেকে রাখে না।", "A page no longer scrolls into empty space below its end, and the robot no longer covers the sidebar menu."]
  ] },
  { v: "6.298", d: "2026-12-27", items: [
    ["ড্যাশবোর্ডের উপরের KPI নতুন করে সাজানো: এক সারিতে টাকা ও চেক, আরেক সারিতে এই মাসের Distribution (ডেলিভারি, কালেকশন, ডেলিভারি বাকি, মার্কেটে বাকি), সাথে গত মাসের তুলনা।", "The Dashboard KPIs are reorganised: one row for money and cheques, one for this month's Distribution (delivery, collection, pending delivery, market due), compared with last month."],
    ["ট্রেন্ড অংশে এখন Distribution-এর ডেলিভারি বনাম কালেকশন, ডেলিভারি বাকি অর্ডার আর ASM অনুযায়ী Closing, গত মাসের Closing-এর শতাংশসহ।", "Trends now shows Distribution delivery vs collection, orders waiting for delivery and the closing of every ASM as a percent of last month's closing."],
    ["কাজ বাকি, Backup ও Tally Bridge-এর অবস্থা এখন ছোট একটা কার্ডে; সর্বশেষ চেকের তালিকা সরানো হয়েছে।", "Pending work, backup and Tally Bridge status now sit in one compact card, in place of the latest cheque list."]
  ] },
  { v: "6.297", d: "2026-12-27", items: [
    ["অনুপাত বিশ্লেষণ, ব্যালেন্স ফ্লো ও ব্যালেন্স শিটের হিসাব ঠিক করা হয়েছে: Tally-র নিজের বানানো sub-group-এর ভেতরের customer, ব্যাংক ও supplier এখন ধরা হয়। আগে এগুলো বাদ পড়ত।", "Ratio Analysis, Balance Flow and Balance Sheet corrected: customers, banks and suppliers inside your own Tally sub-groups are now counted. They were left out before."],
    ["Stock না এলে stock লাগে এমন ratio আর দেখানো হয় না, 'Closing stock আসেনি' লেখা থাকে। শুরুর stock আর আগের সময়ের লাভ আলাদা লাইনে দেখা যায়।", "Ratios that need stock are not shown until the stock has come; the page says so. Opening stock and earlier profit have their own lines."],
    ["অনুপাত বিশ্লেষণে আগের সময়ের সাথে তুলনা, সহজ কথায় ব্যাখ্যা আর সব কোম্পানির পাশাপাশি তালিকা যোগ হয়েছে।", "Ratio Analysis now compares with the earlier period, explains the main figures in plain words and lists all companies side by side."]
  ] },
  { v: "6.296", d: "2026-12-27", items: [
    ["কোম্পানির ROI পাতা নতুন করে সাজানো: এক নজরে ROI, investment কোথায় আছে, ROI কীসে বাড়ে-কমে আর Customer বাকি, সব আলাদা ঘরে।", "Company ROI is redesigned: ROI at a glance, where the investment is, what drives the ROI and customer dues, each in its own card."],
    ["মাসভিত্তিক chart এখন একটাই বড়, উপরে চাপ দিয়ে ROI, লাভ, বিক্রি, investment, বাকি বা stock বেছে নেওয়া যায়।", "There is now one large month chart; tap above it to choose ROI, profit, sales, investment, dues or stock."]
  ] },
  { v: "6.294", d: "2026-12-26", items: [
    ["মেনুতে নতুন আলাদা 'ব্যবসার অবস্থা' (Business status) বিভাগ: এর ভেতরেই ব্যবসার সারসংক্ষেপ, লাভ-ক্ষতি, কোম্পানির ROI (শুধু Admin), অনুপাত বিশ্লেষণ, ব্যালেন্স ফ্লো (ক্যাশ ফ্লো ও ফান্ড ফ্লো), ট্রায়াল ব্যালেন্স আর ব্যালেন্স শিট।", "New 'Business status' section in the menu: Business Overview, Profit & Loss, Company ROI (Admin only), Ratio Analysis, Balance Flow (Cash Flow & Fund Flow), Trial Balance and Balance Sheet all live together."],
    ["কোম্পানির ROI পাতা আরও পরিষ্কার: উপরের কার্ড থেকে ছোট দাগের চার্ট বাদ, কাটা নামগুলো পুরো দেখা যায়, আর নিচের হিসাব ও দুটি মাসভিত্তিক চার্ট নতুন করে সাজানো হয়েছে।", "Cleaner Company ROI page: removed mini sparklines from top tiles, full untruncated labels and company names, and reorganized the breakdown and monthly charts below."]
  ] },
  { v: "6.293", d: "2026-12-26", items: [
    ["ইসলামী ব্যাংকের Kawranbazar Branch এখন Kawran Bazar, Karwan Bazar বা Kawranbazar লিখে খুঁজে পাওয়া যায়। শাখা বাছলে খালি Routing ও SWIFT পূরণ হয়।", "Find Islami Bank's Kawranbazar Branch using Kawran Bazar, Karwan Bazar or Kawranbazar. Selection fills missing routing and SWIFT details."]
  ] },
  { v: "6.292", d: "2026-12-26", items: [
    ["ব্যবসার অবস্থা, লাভ-ক্ষতি, কোম্পানির ROI আর Tally Dashboard-এর উপরের ঘরগুলো এখন সমান সারিতে বসে, পাশে ফাঁকা থাকে না।", "The figure tiles on Business status, Profit & Loss, Company ROI and Tally Dashboard now sit in even rows, with no gap beside them."],
    ["Distribution অর্ডার, Niramoy ডেলিভারি আর ব্যাংক সামারিতে টাকার অঙ্ক আর কেটে যায় না।", "Amounts are no longer cut off on Distribution Orders, Niramoy Delivery and Bank Summary."],
    ["Dark theme-এ রিপোর্টের মোট (Grand Total) সারি এখন পরিষ্কার পড়া যায়।", "The Grand Total row of a report is readable in the dark theme."]
  ] },
  { v: "6.291", d: "2026-12-26", items: [
    ["লাভ-ক্ষতির পাতার বিশাল icon আর মেনুর item-এর চারপাশের সাদা দাগ ঠিক করা হয়েছে।", "Fixed the giant icon on Profit & Loss and the light ring around menu items."]
  ] },
  { v: "6.290", d: "2026-12-26", items: [
    ["লাভ-ক্ষতির পাতায় খাতের নামে চাপ দিলে কোম্পানি, Tally group আর ledger অনুযায়ী ভাগ দেখা যায়।", "On Profit & Loss, tap a head to see it by company, Tally group and ledger."],
    ["ব্যবসার অবস্থার ঘরে চাপ দিলে একই মাসের লাভ-ক্ষতি খোলে; ROI-র মাসের bar-এ চাপ দিলে সেই মাস খোলে।", "A Business status tile opens Profit & Loss for the same months; a month bar on Company ROI opens that month."]
  ] },
  { v: "6.289", d: "2026-12-26", items: [
    ["Company-র তালিকায় Cash & Bank আর দুইবার আসে না। একই বই Tally থেকে দুই নামে আসছিল; এখন শুধু একটাই দেখা যায়।", "Cash & Bank no longer appears twice in the company lists. The same book was coming from Tally under two spellings; only one is shown now."],
    ["ছবির প্রতিটি bar-এ এখন অঙ্ক লেখা থাকে: কোম্পানির ROI, লাভ-ক্ষতি, ব্যবসার অবস্থা, Group Finance আর Dashboard-এ। সাথে unit: %, L বা Cr।", "Every bar now shows its value: Company ROI, Profit & Loss, Business status, Group Finance and the Dashboard. The unit is on the number: %, L or Cr."],
    ["পুরো app-এ একই নিয়ম: ছোট করে লেখা টাকা 0.00L বা 0.00Cr, শতকরা 0.00%। Debit (Dr) সবসময় লাল আর Credit (Cr) সবুজ: পাতা, PDF, print আর Excel-এ।", "One rule across the app: short money is 0.00L or 0.00Cr and a percentage is 0.00%. Debit (Dr) is always red and credit (Cr) green: on pages, PDF, print and Excel."]
  ] },
  { v: "6.288", d: "2026-12-26", items: [
    ["পুরো app-এর design গোছানো হয়েছে: লেখার ওপর চাপ দিলে বা mouse নিলে আর underline আসে না, হালকা রঙের ছোঁয়া আসে।", "Tidier design across the whole app: links and names no longer get an underline on tap or hover, they get a soft tint."],
    ["ফোনে পাতার উপরের সব button এক সারিতে; filter আর তথ্যের ঘর ফাঁকা জায়গা ফেলে নিচে নামে না। টেবিলের বাঁ পাশ দিয়ে আর লেখা বেরিয়ে থাকে না।", "On phones all header buttons sit in one row, and filters and info boxes no longer drop to a new line beside empty space. Wide tables no longer show text sliding past their left edge."],
    ["দুই পাশের বাড়তি ফাঁক কমেছে: পাতা, রিপোর্ট, PDF আর Print এখন পুরো চওড়া জায়গা ব্যবহার করে।", "Less empty space at the sides: pages, reports, PDF and Print now use the full width."]
  ] },
  { v: "6.287", d: "2026-12-26", items: [
    ["Tally Bridge-এর সব company এখন app-এ: লাভ-ক্ষতি, Group Finance, ব্যবসার অবস্থা আর ROI-তে ট্রেজারি, ট্রেডিং, ফ্যাক্টরি আর আলাদা বই ভাগ করে সাজানো। নতুন এসেছে CM Factory, RM Factory, Sub-Contact Cosmetics আর EZ Trade Link। Cash & Bank-এর ২য় কপি, পুরনো আর ব্যক্তিগত বই আলাদা দেখা যায়, মোটে ধরা হয় না।", "Every Tally Bridge company is now in the app: Profit & Loss, Group Finance, Business status and ROI list them as treasury, trading, factories and separate books. CM Factory, RM Factory, Sub-Contact Cosmetics and EZ Trade Link are new. The second copy of Cash & Bank, earlier businesses and the personal book are shown on their own and never added to the totals."],
    ["Admin-এর জন্য নতুন পাতা \"কোম্পানির ROI\": investment, নিট লাভ, ROI (interest-এর আগে আর পরে), বাকি কত দিনের আর stock। প্রথমে Chawkbazar।", "A new \"Company ROI\" page for the Admin: investment, net profit, ROI after and before interest, debtor days and stock. Chawkbazar comes first."]
  ] },
  { v: "6.286", d: "2026-12-26", items: [
    ["RAR-AI bot না জানলে RAR-AI এখন chat-এর শেষ কয়েকটা লাইন আর এই app-এর পেজগুলোর নাম জানে, তাই পরের প্রশ্নও বোঝে। টাকা, নম্বর, তারিখ বা party-র নাম থাকা কোনো লাইন app-এর বাইরে যায় না।", "When the bot asks RAR-AI, RAR-AI now also sees the chat's last lines and this app's pages, so a follow-up question makes sense. No line with an amount, a number, a date or a party's name leaves the app."],
  ] },
  { v: "6.285", d: "2026-12-26", items: [
    ["নতুন পাতা 'ব্যবসার অবস্থা' (Boss ও Admin): দিন, সপ্তাহ, মাস, কোয়ার্টার বা বছর বেছে বিক্রি, লাভ, খরচ, বাজারের বাকি আর কালেকশন এক জায়গায়; ঠিক আগের সময় বা গত বছরের সঙ্গে তুলনা।", "New page 'Business status' (Boss and Admin): pick a day, week, month, quarter or year and see sales, profit, expenses, customer dues and collection together, compared with the previous period or last year."],
    ["একই পাতায় আজ কোথায় নজর দিতে হবে, কোন section-এ কাজ কোথায় আছে আর কোন কোম্পানি কেমন করছে। Snapshot, PDF, Excel, Print আর Share এক চাপে।", "The same page shows what needs attention, the state of every section and how each company is doing. Snapshot, PDF, Excel, Print and Share in one tap."]
  ] },
  { v: "6.284", d: "2026-12-26", items: [
    ["Group Finance-এর মোট এখন শুধু Group-এর ১০ কোম্পানির যোগফল। Tally-তে Cash & Bank-এর দ্বিতীয় কপি বা বাইরের কোনো কোম্পানি sync হলেও মোটে যোগ হয় না; কোনগুলো বাদ, তা নিচে লেখা থাকে।", "Group Finance totals now add only the group's 10 companies. A second copy of Cash & Bank or an outside company synced from Tally is never counted; the ones left out are named below."]
  ] },
  { v: "6.282", d: "2026-12-25", items: [
    ["RAR-AI bot-এর উপরের দিকে ↻ button: চাপলে আগে জিজ্ঞেস করে, তারপর chat মুছে দেয়। Voice mode-এ bot আর panel-এর button ঢেকে দেয় না।", "The RAR-AI bot has a clear button (↻) in its header: it asks first, then clears the chat. In voice mode the bot no longer covers the panel's buttons."]
  ] },
  { v: "6.281", d: "2026-12-24", items: [
    ["RAR-AI bot এখন অনেক বেশি কথা বোঝে: ইংরেজি অক্ষরে লেখা বাংলা, ছোট বানান ভুল, হিসাব (যেমন 25000 + 12%), দুই মাসের তুলনা, আর \"কীভাবে করব\" ধরনের কাজের প্রশ্ন।", "The RAR-AI bot understands much more: Bangla in English letters, small typing mistakes, sums (like 25000 + 12%), comparing two months, and how-to questions about the work."]
  ] },
  { v: "6.280", d: "2026-12-24", items: [
    ["RAR-AI bot-কে \"এখন বলেন\" লিখলে আগের প্রশ্নের উত্তর দেয়, আর \"chat clear করেন\" লিখলে জিজ্ঞেস করে আপনার chat মুছে দেয়।", "The RAR-AI bot answers the last question again when you write \"say it now\", and clears your chat when you ask, after a confirmation."]
  ] },
  { v: "6.279", d: "2026-12-24", items: [
    ["RAR-AI bot এখন বলে দেয় কোন কোন বিষয় দেখা দরকার। \"কোন দুইটা?\" জিজ্ঞেস করলেও বুঝবে।", "The RAR-AI bot now names the things that need a look, and understands \"which two?\"."]
  ] },
  { v: "6.278", d: "2026-12-24", items: [
    ["RAR-AI bot-এর notice আর \"জানি না\" উত্তর এখন ছোট।", "The RAR-AI bot's notices and its \"I do not know\" answer are now short."]
  ] },
  { v: "6.277", d: "2026-12-24", items: [
    ["RAR-AI bot যা নিজে জানে না, এখন RAR-AI-কে জিজ্ঞেস করতে পারে। উত্তরের নিচে কোন note থেকে এসেছে তা লেখা থাকে। Admin চালু করলে কাজ করবে।", "What the RAR-AI bot does not know itself, it can now ask RAR-AI. The note an answer comes from is shown under it. It works once the Admin turns it on."],
    ["টাকা, নম্বর বা party-র নাম থাকলে প্রশ্ন app-এর বাইরে যায় না।", "A question with an amount, a number or a party name never leaves the app."]
  ] },
  { v: "6.276", d: "2026-12-23", items: [
    ["RAR-AI bot এখন সব সময় বাংলায় উত্তর দেয়, প্রশ্ন English-এ হলেও। \"English-এ বলো\" বললে সব English-এ বলবে, \"বাংলায় বলো\" বললে আবার বাংলায়।", "The RAR-AI bot now always answers in Bangla, also to a question in English. Say \"English-এ বলো\" for English, and \"বাংলায় বলো\" for Bangla again."],
    ["Chat-এর উপরের আর নিচের অংশ পুরো চওড়া আর নিচু, তাই message বেশি দেখা যায়।", "The chat's header and text box are full width and lower, so more of the messages shows."],
    ["ছোট করার (-) button নেই। Voice-এ কথা বলতে খালি লেখার box-এর mic-এ একবার চাপুন, চেপে ধরলে কথা লেখা হয়ে যায়।", "The minimise (-) button is gone. Tap the mic beside the empty text box to talk by voice; hold it to dictate."]
  ] },
  { v: "6.275", d: "2026-12-23", items: [
    ["RAR-AI bot-এর chat-এর উপরের আর নিচের অংশ এখন 3D liquid glass-এর মতো, message তার নিচ দিয়ে যায়। লেখার box-এর border চিকন।", "The header and the text box of the RAR-AI bot's chat are now 3D liquid glass, with the messages passing under them. The text box has a thin border."],
    ["Bot-এর চারপাশে যে নীল দাগ আসত সেটা আর আসে না।", "The blue ring that showed round the bot is gone."]
  ] },
  { v: "6.274", d: "2026-12-23", items: [
    ["RAR-AI bot-এর header-এ মুখে চাপ দিলে এখন তার expression বদলায়।", "Pressing the RAR-AI bot's face in its header now changes its expression."],
    ["\"500 টাকা\"-এর মতো লেখা অঙ্কও এখন ৳-এর মতো মোটা দেখায়।", "Amounts written as \"500 টাকা\" are now bold too, like ৳ amounts."]
  ] },
  { v: "6.273", d: "2026-12-23", items: [
    ["RAR-AI bot এখন দিনে একবারই পুরো স্বাগতম জানায়। দিনের মধ্যে আবার খুললে আগের chat যেখানে ছিল সেখান থেকেই চলে।", "The RAR-AI bot now gives its full welcome once a day. Open it again the same day and the chat simply goes on where it was."]
  ] },
  { v: "6.272", d: "2026-12-23", items: [
    ["RAR-AI bot-এর chat এখন phone-এর message-এর মতো: রঙিন bubble, গোছানো সময়, টাকার অঙ্ক মোটা, উত্তর লেখার সময় typing dots আর মসৃণ scroll।", "The RAR-AI bot's chat now looks like phone messages: coloured bubbles, tidy times, bold amounts, typing dots and smooth scrolling."],
    ["PC-তে নিচের প্রশ্নগুলো এখন mouse দিয়ে টেনে, চাকা ঘুরিয়ে বা তীর চেপে সরানো যায়।", "On a PC the suggested questions can be dragged with the mouse, moved with the wheel or with the arrows."]
  ] },
  { v: "6.271", d: "2026-12-23", items: [
    ["RAR-AI bot-এর মুখে এখন ১৬ রকম expression: খুশি, ভালোবাসা, রাগ, confused, উত্তেজিত, ঘুম ইত্যাদি। কাজ আর উত্তরের সাথে মুখ বদলায়।", "The RAR-AI bot now has 16 facial expressions: happy, loving, angry, confused, excited, sleepy and more. Its face follows what it is doing and what it answers."],
    ["সেটিংস → দেখতে কেমন: bot-এর রং নিজের পছন্দমতো বেছে নিন। Admin, Boss, Staff সবার আলাদা, এই ডিভাইসে থাকে।", "Settings → Appearance: pick the bot's colour. Admin, Boss and Staff each have their own, kept on this device."]
  ] },
  { v: "6.270", d: "2026-12-23", items: [
    ["RAR-AI bot এখন Cash খাতার কথা বলে: কোন দিনের খাতা বাকি, কোন তারিখে গোনা নগদ কত কম বা বেশি। মাসের নাম ধরেও জিজ্ঞেস করা যায়।", "The RAR-AI bot now answers about the Cash Book: which days are missing, and on which dates the counted cash is short or over. You can ask by month name."],
    ["\"কাজটা বিকেলে করবো\" বললে bot reminder-এর খসড়া দেয়, Approve চাপলে সেভ হয়।", "Tell the bot \"I will do it in the afternoon\" and it drafts a reminder, saved when you press Approve."]
  ] },
  { v: "6.269", d: "2026-12-23", items: [
    ["RAR-AI bot: chat-এর Send বাটন চেপে ধরে কথা বললে লেখা হয়ে আসে। ছেড়ে দিলে থামে, আবার চাপলে যায়।", "RAR-AI bot: hold the Send button in the chat and speak; your words are written in the box. Let go to stop, tap to send."],
    ["\"কোন ব্যাংকে কত deposit\" জিজ্ঞেস করলে bot কালেকশনের জমা অ্যাকাউন্ট ধরে বলে, আর ব্যাংক ব্যালেন্সের সাথে কোন তারিখের ক্লোজিং সেটাও বলে।", "Asked which bank got how much, the bot lists collection deposits by account; a bank balance now says which closing it is from."]
  ] },
  { v: "6.268", d: "2026-12-23", items: [
    ["RAR-AI bot (beta): টেনে যেকোনো জায়গায় নেওয়া যায়, চাপলে chat খোলে, ছোট করলে voice mode। ব্যাংক, চেক, কালেকশন আর রিমাইন্ডারের হিসাব বলে। প্রত্যেকের chat শুধু তার নিজের।", "RAR-AI bot (beta): drag it anywhere, press to chat, minimise for voice. It answers from bank, cheque, collection and reminder data. Each person's chat is private to them."]
  ] },
  { v: "6.267", d: "2026-12-21", items: [
    ["অ্যাডমিন সারসংক্ষেপ থেকে আলাদা ট্যাবে RAR-AI খুলুন।", "Admins can open RAR-AI in a separate tab from Overview."]
  ] },
  { v: "6.266", d: "2026-12-21", items: [
    ["Party requests পেজ থেকেই অফিস নতুন পার্টি যোগ করতে পারে: \"নতুন পার্টি\" → \"সেভ ও Approve\" দিলে পার্টি app এ তৈরি হয় আর Bridge এক মিনিটের মধ্যে Tally তে ledger বানায়। পেজ নিজেই Tally অবস্থা দেখায়।", "The office adds new parties right on Party requests: New party → Save & approve makes the party in the app, and the Bridge makes the Tally ledger within a minute. The page follows the Tally state by itself."],
    ["Pending রিকোয়েস্ট এডিট, Approve, বাতিল বা মুছে ফেলা যায়; বাতিল হওয়া রিকোয়েস্ট এডিট করে আবার পাঠানো যায়। গ্রুপ লিস্টে শুধু Sundry Debtors এর গ্রুপ, গাছের মতো সাজানো।", "Pending requests can be edited, approved, rejected or deleted; a rejected one can be edited and sent again. The group list shows only the Sundry Debtors branch, as a tree."]
  ] },
  { v: "6.265", d: "2026-12-21", items: [
    ["নতুন পার্টির কালেকশন আর \"Tally · যাচাই দরকার — party ledger mapping\" এ আটকে থাকবে না: Bridge 1.8.2 পার্টির হুবহু একই নামের Tally ledger নিজেই নেয়। নাম আলাদা হলে Admin \"Ledger map করুন\" বোতামে ledger বেছে দিতে পারেন।", "A new party's collection no longer stops at \"Tally · Review needed — party ledger mapping\": Bridge 1.8.2 takes the Tally ledger with exactly the party's name. If the names differ, the Admin picks the ledger with the \"Map ledger\" button."],
    ["Tally-তে এখনও না পাঠানো কালেকশন এডিট করা যায়, আর Cancel করার পর মুছে ফেলা যায়। আবার Approve করলে নতুন করে post হয়।", "A collection not yet sent to Tally can be edited, and deleted after Cancel. Approving it again posts it afresh."]
  ] },
  { v: "6.264", d: "2026-12-21", items: [
    ["পুরো অ্যাপে Apple-এর মতো মসৃণ অনুভূতি: পাতা বদলালে নতুন পাতা সাথে সাথে উপরে থেকে শুরু হয় আর অংশগুলো একটার পর একটা নরমভাবে ভেসে ওঠে। নিচের কার্ডগুলো স্ক্রল করে কাছে এলে ধীরে ফুটে ওঠে।", "Apple-style smoothness across the app: a new page starts at the top at once and its parts glide in one after another. Cards further down fade and rise in as you scroll to them."],
    ["কম্পিউটারে মাউসের চাকা দিয়ে স্ক্রল এখন ট্র্যাকপ্যাডের মতো মসৃণ। উপরের বার স্ক্রল করলে হালকা ছায়া পায়। ডায়ালগ ও শিট নরম স্প্রিং-এ খোলে, থিম বদলালে বোতাম থেকে গোল করে নতুন রং ছড়িয়ে পড়ে।", "On a computer the mouse wheel now scrolls as smoothly as a trackpad. The top bar gets a soft shadow while scrolling. Dialogs and sheets open with a soft spring, and switching theme spreads the new colours in a circle from the button."],
    ["Settings → মোশন ও অ্যানিমেশন → \"কম মোশন\" বা ফোনের Reduce motion চালু থাকলে এসব বন্ধ থাকে। কোনো হিসাব বা ডাটা বদলায়নি।", "All of it is off when Settings → Motion & animations → \"Reduced motion\" or the device's Reduce motion is on. No numbers or data changed."]
  ] },
  { v: "6.263", d: "2026-12-09", items: [
    ["আমার পার্টি: নতুন \"Tally গ্রুপ\" ভিউ, Tally র Group Summary র মতো: গ্রুপ → সাব-গ্রুপ → পার্টি লেজার, প্রতিটির Opening, Debit, Credit, Closing। চলতি মাসের ১ তারিখ থেকে আজ পর্যন্ত। প্রতিটি গ্রুপ চাপলে খোলে / বন্ধ হয়, \"সব খুলুন / সব বন্ধ\", খোঁজা, PDF ও Excel।", "My parties: new \"Tally groups\" view, like Tally's Group Summary: group → sub-group → party ledger, each with Opening, Debit, Credit, Closing, this month 1st to today. Tap a group to open / close it, \"Expand all / Collapse all\", search, PDF and Excel."],
    ["\"নতুন পার্টি\" এখন আমার পার্টি পাতার একটি ট্যাব (ফর্ম + আমার রিকোয়েস্ট)।", "\"New party\" is now a tab of My parties (form + my requests)."]
  ] },
  { v: "6.262", d: "2026-12-08", items: [
    ["Sales home: প্রতিটি অংশের পাশে \"লুকান / দেখান\" বোতাম (এই ডিভাইসে মনে রাখে), লম্বা তালিকায় \"সব দেখুন\"। দুই অংশের মাঝে এখন সবসময় ফাঁকা জায়গা। Pending ট্যাগ হলুদ।", "Sales home: every section has a \"Hide / Show\" button (remembered on this device), long lists have \"Show all\". Two sections never touch now. The Pending tag is yellow."],
    ["আমার পার্টি: KPI কার্ড (চাপলে ফিল্টার), ASM / জেলা / অবস্থা ফিল্টার, সাজানো (নাম, কালেকশন, ASM, জেলা), ফোন দিয়েও খোঁজা, রিসেট।", "My parties: KPI cards (tap to filter), ASM / district / status filters, sort (name, collection, ASM, district), search by phone too, Reset."],
    ["Sales অর্ডার ও কালেকশন তালিকা: তারিখের জায়গায় এখন [‹ আগের] [ডিসেম্বর ২০২৬ ▾] [পরের ›]। মাঝখানে চাপলে আগের মাস / এই মাস / পরের মাস / এই বছর / আজ, অথবা যেকোনো From → To তারিখ বাছা যায়।", "Sales order and collection lists: the dates are now [‹ Prev] [December 2026 ▾] [Next ›]. Tap the middle for Prev month / This month / Next month / This year / Today or any From → To range."],
    ["সব KPI কার্ডের নিচে রঙিন দাগ (Cheque Posting / My ledgers এর মতো)। ফর্মের উপরের ছোট লেখা আর কেটে যায় না।", "Every KPI card has the coloured bottom bar (as in Cheque Posting / My ledgers). The short line under form titles is no longer cut off."],
    ["Party requests: \"Tally তে ledger তৈরি\" চালু/বন্ধ কার্ডটি সরানো হয়েছে (বন্ধ থাকলে শুধু এক লাইনের সতর্কতা দেখায়); কার্ডগুলোর মাঝে ফাঁক; Approve / Reject বাটন \"কাজ\" কলামে।", "Party requests: the \"Create ledgers in Tally\" on/off card is gone (a one-line warning shows only while it is off); cards have space between them; Approve / Reject sit in an Action column."],
  ] },
  { v: "6.261", d: "2026-12-08", items: [
    ["Admin → \"ইউজার হিসেবে দেখুন\": Sales ইউজারের প্রিভিউতে উপরের বারের icon বিশাল হয়ে পুরো পেজ ঢেকে দিত। এখন ছোট icon, বার স্বাভাবিক।", "Admin → \"View as user\": in a Sales user's preview the top bar's icon grew to full page size and covered every page. It is a small icon again."]] },
  { v: "6.259", d: "2026-12-08", items: [
    ["Sales অর্ডার ও কালেকশন: Save চলার মধ্যে পেজ রিফ্রেশ হলে, app বন্ধ হলে বা নেট কেটে গেলেও এন্ট্রি হারায় না, দুবারও হয় না। আবার খুললে ফর্ম একই এন্ট্রি নিয়ে ফিরে আসে: সেভ হয়ে থাকলে শুধু স্লিপ পাঠাতে বলে, না হলে একবার Save চাপলেই হয়।", "Sales orders and collections: a reload, a closed app or a lost connection during Save no longer loses or doubles the entry. On the next visit the form comes back with the same entry: if it was saved you only send the slip, otherwise one Save finishes it."],
    ["মুছে ফেলা বা বদলানো স্লিপের পুরোনো ছবি প্রতি সপ্তাহের Storage backup-এর পর নিজে থেকে মুছে যায় (আগে backup-এ থেকে যায়)।", "Old photos of deleted or replaced slips are removed automatically after each weekly Storage backup (they stay in that backup)."],
  ] },
  { v: "6.258", d: "2026-12-08", items: [
    ["Sales কালেকশন: স্লিপ আপলোডে error হলে কালেকশন আর দুবার তৈরি হয় না। কালেকশন সেভ হলে ফর্ম ওই এন্ট্রিতেই থাকে আর \"স্লিপ আবার পাঠান\" বাটন শুধু স্লিপটা পাঠায়; নেট কেটে গিয়ে আবার Save দিলেও একই এন্ট্রি আপডেট হয়।", "Sales collection: a slip upload error no longer creates the collection twice. Once the collection is saved the form stays on that entry and \"Retry slip upload\" sends only the slip; Save again after a lost connection updates the same entry."],
    ["Sales অর্ডারও একইভাবে: নেট সমস্যায় আবার Save দিলে দুটো অর্ডার হয় না। Pending ব্যাংক কালেকশনে স্লিপ না থাকলে তালিকায় \"স্লিপ নেই\" দেখায়।", "Sales orders work the same way: Save again after a network problem never makes two orders. A Pending bank collection without a slip shows \"No slip\" in the list."],
  ] },
  { v: "6.257", d: "2026-12-07", items: [
    ["Database হালকা: Sales এর deposit slip এর ছবি এখন database এর বাইরে Storage এ জমা হয়; database এ শুধু শেষ ৭টা backup থাকে (বাকি off-site backup এ); Bridge এর পুরোনো sign-in session নিয়মিত মুছে যায়।", "Lighter database: Sales deposit slip photos are now kept in Storage, outside the database; only the newest 7 backups stay in the database (older ones are in the off-site backup); old Bridge sign-in sessions are cleared every day."],
    ["Admin → Users & Security → Sign-ins & security: \"Sales login security\" এর তিনটা অপশন box এখন আলাদা আলাদা, মাঝে ফাঁক রেখে।", "Admin → Users & Security → Sign-ins & security: the three \"Sales login security\" option boxes are now spaced apart."],
  ] },
  { v: "6.256", d: "2026-12-07", items: [
    ["কালেকশন এন্ট্রি ফর্ম এখন ছোট আর গোছানো: Account এর নিচে টাকা (পাশাপাশি না), আর \"যোগ করুন\" বাটন স্বাভাবিক সাইজে ডানে।", "Collection Entry form is now compact: Amount sits below Account (not side by side), and the Add button is normal size on the right."]
  ] },
  { v: "6.255", d: "2026-12-07", items: [
    ["অ্যাপ এখন আরও দ্রুত: ড্যাশবোর্ডের Group Finance, লাভ-ক্ষতি (P&L), Reconcile আর পার্টি লেজারের Tally হিসাব কয়েক মিনিট মনে রাখা হয়, তাই এক পাতা থেকে অন্য পাতায় বা ট্যাবে ফিরে গেলে আর অপেক্ষা করতে হয় না। Tally Dashboard-এর রিফ্রেশ বাটন সব নতুন করে আনে।", "The app feels faster: the Tally figures behind the Dashboard's Group Finance, Profit & Loss, Reconcile and party ledgers are kept for a few minutes, so going back to a page or tab no longer waits for the server. The Tally Dashboard's Refresh button renews everything."],
    ["নিজের কোনো সেভ (ব্যাংক ক্লোজিং, ক্যাশ খাতা, কালেকশন) সাথে সাথে সংশ্লিষ্ট হিসাব নতুন করে আনে।", "Your own saves (bank closing, Cash Book, collections) renew the related figures straight away."]
  ] },
  { v: "6.252", d: "2026-12-07", items: [
    ["Sales কালেকশন এন্ট্রি: তারিখ এখন পার্টির উপরে। \"কোন অ্যাকাউন্টে জমা\" এখন অফিসের Collection Entry এর মতো লিখে খোঁজা যায় (ব্যাংকের রঙের ডট, কোড, হোল্ডার)। WhatsApp শেয়ারে অ্যাকাউন্ট এভাবে যায়: BBL-1001 (হোল্ডার), নিচের লাইনে ব্যাংকের নাম।", "Sales Collection entry: the date now sits above the party. \"Deposited into\" is a type-to-search picker like the office Collection entry (bank colour dot, code, holder). The WhatsApp share shows the account as BBL-1001 (holder) with the bank name on the next line."],
    ["অফিসের Distribution Collection তালিকা (ফোন): Sales ট্যাগ আর Slip বাটন পার্টির নামের নিচে এক লাইনে, আর ভাঙে না।", "Office Distribution Collection list (phone): the Sales tag and Slip button sit on one line under the party name and no longer break apart."]
  ] },
  { v: "6.251", d: "2026-12-07", items: [
    ["Sales login এ \"নতুন পার্টি\": আলাদা পাতা আর অর্ডার ও কালেকশন ফর্মের উপরে popup button। ব্যবসার নাম, ঠিকানা, প্রোপ্রাইটর, ফোন (১১ অঙ্ক) দিলে লেজারের নাম আর Under group নিজেই বসে যায়।", "Sales \"New party\": its own page and a popup button at the top of the Order and Collection forms. Enter business name, address, proprietor and phone (11 digits); the ledger name and Under group fill themselves."],
    ["Admin/Staff এর নতুন পাতা \"পার্টি রিকোয়েস্ট\": এডিট, Approve (পার্টি সাথে সাথে app এ যোগ হয়) বা কারণ লিখে Reject।", "New Admin/Staff page \"Party requests\": edit, Approve (the party is added to the app at once) or Reject with a reason."],
    ["Admin সুইচ চালু করলে Bridge 1.8.0 approve হওয়া পার্টির লেজার Tally তে গ্রুপের নিচে তৈরি করে মিলিয়ে দেখে আর posting mapping এ যোগ করে। Default বন্ধ।", "When the Admin switches it on, Bridge 1.8.0 creates the approved party's ledger in Tally under its group, checks it, and adds it to the posting mapping. Off by default."],
  ] },
  { v: "6.249", d: "2026-12-07", items: [
    ["Sales login এ নতুন পাতা \"অর্ডার\": নিজের পার্টি বাছুন, Items & rates থেকে রেট সহ আইটেম আর ctn দিন, সেভ করলে অফিসের Distribution Orders এ Pending হয়ে যায়। Pending থাকা পর্যন্ত নিজে Edit / Delete করা যায়, অফিস Today, Delivered বা Cancel করলে lock। সেভের পর ছবি + লেখা সহ WhatsApp এ শেয়ার।", "New Sales page \"Order\": pick your party, items with the rate from Items & rates and ctn; saving puts it in the office's Distribution Orders as Pending. You can edit or delete it while it is Pending; once the office sets Today, Delivered or Cancel it is locked. Share to WhatsApp as an image with a text summary after saving."],
    ["নতুন পাতা \"কালেকশন এন্ট্রি\": পার্টি, টাকা, অ্যাকাউন্ট, ডিপোজিট স্লিপের ছবি (ক্যামেরা বা ফাইল) আর নোট। অফিসের Distribution Collection এ Pending হয়, অফিস আগের মতো Approve করে; Approve, Hold বা Cancel হলে lock। অফিস তালিকায় Sales ট্যাগ আর \"স্লিপ\" বোতামে ছবি ও নোট দেখা যায়।", "New page \"Collection entry\": party, amount, account, a deposit slip photo (camera or file) and a note. It lands in the office's Distribution Collection as Pending and the office approves it as before; Approve, Hold or Cancel locks it. The office list shows a Sales tag and a \"Slip\" button with the photo and note."],
    ["সেলস হোমে অর্ডার সারাংশ, ডেলিভারি অবস্থা আর মাস অনুযায়ী অর্ডার মুভমেন্ট (০১.০১.২০২৬ থেকে)। আমার লেজার: শুধু PDF আর ছবি এক্সপোর্ট, WhatsApp এ শেয়ার, ডিফল্ট চলতি মাস।", "Sales home shows an orders summary, delivery status and order movement by month (since 01.01.2026). My ledgers: export PDF and Image only, share to WhatsApp, current month by default."]
  ] },
  { v: "6.248", d: "2026-12-07", items: [
    ["Sales login এ নতুন পাতা \"আমার লেজার\": Admin যে পার্টি গ্রুপ দিয়েছেন শুধু সেই Tally লেজার, opening, debit, credit, closing আর প্রতিটি voucher, Admin এর Parties পাতার একই হিসাব। Sales home এ লম্বা গ্রুপ তালিকা এখন ভাঁজ করা।", "New page for Sales logins, \"My ledgers\": only the Tally ledgers of the Party groups the Admin gave, with opening, debit, credit, closing and every voucher, the same figures as the Admin's Parties page. The long group list on Sales home is now folded."],
    ["Admin → Users & Security → Sign-ins & security এ \"Sales login security\": ইমেইল ভেরিফাই, ফোন (SMS) ভেরিফাই, Google Authenticator 2FA, প্রতিটি আলাদা চালু / বন্ধ। সব এখন বন্ধ, দরকার হলে চালু করুন।", "Admin → Users & Security → Sign-ins & security has \"Sales login security\": email verification, phone (SMS) verification and Google Authenticator 2FA, each switched on or off on its own. All are off now; turn them on when needed."]] },
  { v: "6.247", d: "2026-12-07", items: [
    ["নতুন Sales role: Distribution এর SM / ASM / RSM নিজের login এ শুধু সেলস হোম আর আমার পার্টি দেখবেন — Admin যে Tally group দেবেন শুধু সেই পার্টি, এই মাসের কালেকশন।", "New Sales role: Distribution SM / ASM / RSM sign in and see only Sales home and My parties: the parties of the Tally groups the Admin gives them, and this month's collection."],
    ["Admin → Users এ Sales role বাছুন, তারপর \"পার্টি গ্রুপ\" দিন। চেক, ব্যাংক, ক্যাশ Sales login এ কখনো দেখা যায় না।", "In Admin → Users pick the Sales role, then give its Party groups. Cheques, bank and cash are never shown to a Sales login."]] },
  { v: "6.246", d: "2026-12-07", items: [
    ["চেক পোস্টিং-এর মতো সব পাতায়: উপরের বোতামগুলো রঙিন আইকনসহ (Excel সবুজ, PDF লাল, ছবি বেগুনি, শেয়ার সায়ান), তারিখের ‹ আগের / পরের › রঙিন।", "Every page now looks like Cheque Posting: header buttons in colour with coloured icons (Excel green, PDF red, Image violet, Share cyan) and coloured ‹ Prev / Next ›."],
    ["KPI কার্ড রঙিন: কালেকশন, নিরাময়, ডিস্ট্রিবিউশন, ক্যাশ খাতা, ক্যাশ যাচাই, চেক রেজিস্টার; ফোনেও আইকন দেখা যায়।", "KPI cards in colour on Collection, Niramoy, Distribution, Cash Book, Cash Review and Cheque Register; icons show on phones too."],
    ["কালেকশন এন্ট্রির A/C তালিকা এখন চেক পোস্টিং-এর মতো: কোড ও নাম এক লাইনে, ব্যাংকের নাম একবার নিচের chip-এ।", "The Collection Entry account list now looks like Cheque Posting: code and name on one line, bank name once in the chip below."]] },
  { v: "6.245", d: "2026-12-07", items: [
    ["ড্যাশবোর্ড নতুন করে সাজানো: উপরের অংশে শুভেচ্ছা, লাইভ ঘড়ি, আজকের চেকলিস্ট (ব্যাংক ক্লোজিং, ক্যাশ খাতা, রিমাইন্ডার, Pending চেক, Backup), আজকের কাজের স্কোর আর মোট তহবিল (ব্যাংক + ক্যাশ) এক জায়গায়।", "Dashboard redesigned: the top panel now shows the greeting, a live clock, today's checklist (bank closing, Cash Book, reminders, pending cheques, backup), the day's task score and total funds (bank + cash) in one place."],
    ["নতুন \"স্মার্ট ইনসাইট\": আপনার ডাটা থেকে সহজ বাক্যে কী বদলেছে আর কী দেখা দরকার (ব্যালেন্স বেড়েছে/কমেছে, ব্লক টাকা, পুরনো Pending চেক, Approve বাকি কালেকশন…)।", "New \"Smart insights\": plain sentences worked out from your data on what changed and what needs a look (balance up/down, blocked money, old pending cheques, collections waiting for approval…)."],
    ["প্রতিটি অংশ নম্বরসহ আলাদা করা; যে অংশ দরকার নেই সেটা \"লুকান\" চাপলে ভাঁজ হয়ে থাকে, এই ডিভাইসে মনে রাখে।", "Every section is numbered; press \"Hide\" to fold a section you do not need, remembered on this device."]] },
  { v: "6.244", d: "2026-12-07", items: [
    ["অ্যাডমিন → ব্র্যান্ড: ১৩টি তৈরি থিম (Ocean Blue, Emerald, Royal Purple, Graphite ইত্যাদি) আর নিজের রং (প্রধান, দ্বিতীয়, হাইলাইট); বাছাই করলেই পুরো app-এ সাথে সাথে দেখায়, সেভ করলে সবার জন্য।", "Admin → Brand: 13 ready-made themes (Ocean Blue, Emerald, Royal Purple, Graphite and more) and a custom palette (primary, secondary, accent); the whole app shows it at once, Save applies it for everyone."],
    ["লোগো থেকে রং নিন, সাইডবার ব্র্যান্ড রং বা গাঢ় নিউট্রাল, আর লেখা পড়া যায় কিনা তার light/dark contrast চেক; দরকার হলে রং নিজেই একটু গাঢ় হয়।", "Colours from logo, sidebar in brand colour or dark neutral, and a light/dark contrast check; a colour is darkened a little when text would be hard to read."]
  ] },
  { v: "6.243", d: "2026-12-07", items: [
    ["PulsoIcon এখন সব জায়গায় নড়ে: পাতা খুললে প্রতিটি icon একবার নড়ে ওঠে; কার্ড বা শিরোনামের উপর মাউস রাখলে বা ট্যাপ করলে তার icon নড়ে।", "PulsoIcon now moves everywhere: each icon plays once when a page opens, and icons in cards and headings play when you hover or tap them."],
    ["চেক পোস্টিং: Recent A/C আর মন্তব্যের সাজেশন চিপ আর নিচে কাটা দেখায় না; ফর্মে নতুন হেডার, ৳ টাকার ঘর, গোছানো ফুটার।", "Cheque Posting: Recent A/C and remark suggestion chips are no longer cut off at the bottom; the form gets a new header, a ৳ amount box and a tidy footer."],
    ["কালেকশন এন্ট্রি: ASM / Salesman ঘর সরানো হয়েছে (পার্টি থেকে নিজেই বসে), Account এখন বড় ঘরে; ধাপ ১-২-৩ পূরণ হলে সবুজ হয়।", "Collection Entry: the ASM / Salesman box is gone (it comes from the party), Account gets a full-size box; steps 1-2-3 turn green as you fill them."],
    ["নিরাময় ডেলিভারি ও ডিস্ট্রিবিউশন অর্ডার: ফর্ম তিন ভাগে (তথ্য, আইটেম, স্ট্যাটাস ও মন্তব্য), আইটেমের মোট উপরে দেখায়, মন্তব্যের ঘর পুরো চওড়া।", "Niramoy Delivery and Distribution Orders: the form has three sections (details, items, status & remarks), the item total shows on top, the remarks box is full width."],
    ["RM Factory: দৈনিক স্টক এন্ট্রি ও প্রতিটি পণ্যের স্টক এন্ট্রি নতুন ডিজাইনে; নতুন স্টক নিচে সাথে সাথে দেখায়, Enter দিয়ে পরের ঘরে যায়।", "RM Factory: the daily stock entry and each product's stock entry are redesigned; the new stock shows live in the footer and Enter moves to the next box."],
  ] },
  { v: "6.242", d: "2026-12-07", items: [
    ["Admin আরও গোছানো: Users ও Security এখন এক পাতায় (Users | Sign-ins & security), Backup & Restore এখন Setup-এর ভেতরে (System status | Backup & Restore)।", "Admin tidied up: Users and Security on one page (Users | Sign-ins & security), Backup & Restore inside Setup (System status | Backup & Restore)."],
    ["Setup থেকে পুরনো এককালীন ইমপোর্ট (Historical imports) সরানো হয়েছে।", "The old one-time Historical imports were removed from Setup."],
    ["Overview: পাঁচটি ছোট বিভাগ টাইল এক সারিতে, Team ও Backup প্যানেল ঠিক করা হয়েছে।", "Overview: five compact section tiles in one row; Team and Backup panels fixed."]
  ] },
  { v: "6.241", d: "2026-12-06", items: [
    ["Admin নতুন ডিজাইনে: প্রতিটি বিভাগে উপরে শিরোনাম, বিবরণ আর লাইভ অবস্থা (ব্যবহারকারী, ব্যাকআপ, অফসাইট, অসম্পূর্ণ অ্যাকাউন্ট); বাম মেনুতে ব্যাজ।", "Admin redesigned: every section has a header with a description and live status (users, backup, offsite, incomplete accounts); badges in the side menu."],
    ["অ্যাকাউন্ট ও ব্যবহারকারী পাতায় KPI টাইলে ক্লিক করলেই ফিল্টার; রোল বাছাই এক ক্লিকে; ব্যবহারকারী কার্ড আরও গোছানো।", "Click a KPI tile on Accounts or Users to filter; one-click role filter; tidier user cards."],
    ["Setup-এ সিস্টেম চেকের স্কোর, Brand-এ সাইডবার ও লগইন পেজের লাইভ প্রিভিউ।", "Setup shows a system check score; Brand shows a live sidebar and sign-in preview."],
    ["সেটিংস নতুন ডিজাইনে: উপরে অবস্থা, স্ক্রল করলে সাথে চলা বিভাগ বার, পরিষ্কার লেবেল ও কন্ট্রোল সারি, অ্যাপ ও ডাটা টাইল।", "Settings redesigned: status at the top, a section bar that follows the scroll, clear label and control rows, App & data tiles."]
  ] },
  { v: "6.240", d: "2026-12-06", items: [
    ["Tally ড্যাশবোর্ড নতুন ডিজাইনে: উপরে সিঙ্কের অবস্থা, শেষ সিঙ্ক, Bridge version আর P&L/লেজার ব্যালান্স/ক্যাশ লেজারের লিংক।", "Tally Dashboard redesigned: a status bar with sync state, last sync, Bridge version and links to P&L, Ledger balances and Cash Ledger."],
    ["সিঙ্কে সমস্যা হলে Sync Health ট্যাবে লাল ব্যাজ; হালকা নতুন KPI টাইল।", "A red badge on the Sync Health tab when a sync has a problem; lighter new KPI tiles."],
    ["কোম্পানি তালিকায় ডেটা কত পুরোনো আর এক চাপে লেজার ব্যালান্স; প্রস্তুতি তালিকা এখন আসল অবস্থা দেখায়।", "Companies show how old the data is and open ledger balances in one tap; the readiness list now shows the real state."]
  ] },
  { v: "6.239", d: "2026-12-06", items: [
    ["লাভ-ক্ষতি পেজ নতুন ডিজাইনে: দ্রুত সময় বাছাই, ছয়টি KPI টাইলে আগের সময়ের সাথে পরিবর্তন আর মাসের ট্রেন্ড।", "Profit & Loss redesigned: quick periods, six KPI tiles with the change against the comparison period and a month trend."],
    ["স্মার্ট নোট: নিট লাভ কেন বাড়ল/কমল, Tally data কতদূর এসেছে, সেরা ও দুর্বল কোম্পানি।", "Smart notes: why net profit moved, how far Tally data has synced, best and weakest company."],
    ["Statement দুই ভাগে (Trading ও Profit & Loss), বিক্রির % কলাম, বিক্রি থেকে নিট লাভের চার্ট আর প্রতি ৳১০০ বিক্রি কোথায় যায়।", "Statement in two parts (Trading and Profit & Loss), % of sales column, a sales-to-net-profit chart and where each ৳100 of sales goes."],
    ["কোম্পানি র‍্যাংকিং কার্ড, মাসভিত্তিক বিক্রি ও লাভের চার্ট; লোগোসহ প্রিন্ট A4 আর শেয়ার।", "Company ranking cards, monthly sales and profit charts; Print A4 with the logo, and Share."]
  ] },
  { v: "6.238", d: "2026-12-06", items: [
    ["পার্টি পেজ (Admin ও Boss): যেকোনো Tally কোম্পানি বেছে নিলে তার সব লেজার — SL, লেজার, গ্রুপ/Under, ওপেনিং, ডেবিট, ক্রেডিট, ক্লোজিং আর অবস্থা — চলতি মাসের আজকের তারিখ পর্যন্ত।", "Parties page (Admin and Boss): pick any Tally company to see all its ledgers — SL, ledger, group/under, opening, debit, credit, closing and status — for the current month up to today."],
    ["লেজারে চাপলে ছোট উইন্ডোতে ওপেনিং থেকে চলতি ব্যালান্সসহ সব এন্ট্রি; Excel, প্রিন্ট A4 আর শেয়ার।", "Tap a ledger for a window with every entry and a running balance from the opening; Excel, Print A4 and Share."],
    ["পার্টি খাতার উইন্ডোতে শেয়ার বাটন, বড় অঙ্কও এখন টাইলে পুরো দেখা যায়; প্রিন্টে লোগো আর ফাঁকা থাকে না।", "Party ledger window: a Share button, large amounts now fit in the tiles, and the printed header no longer shows an empty logo box."],
    ["বিভাগ ও জেলা পার্টি তালিকার কার্ড, ফিল্টার আর কলাম থেকে সরানো হয়েছে।", "Division and district were removed from the party list cards, filters and columns."]
  ] },
  { v: "6.237", d: "2026-12-06", items: [
    ["Admin → ব্র্যান্ড: লোগো, কোম্পানির নাম আর ট্যাগলাইন বদলানো যায়; sidebar, লগইন পেজ আর উইন্ডোর শিরোনামে দেখায়।", "Admin → Brand: change the logo, company name and tagline; shown in the sidebar, the login page and the window title."],
    ["Version নম্বর এখন লোগোর পাশে নামের নিচে, নতুন ধরনে: v6.2.37।", "The version now shows under the name next to the logo, in the new style: v6.2.37."],
    ["Sidebar ছোট/বড় করার বাটন গোল আর মাঝ বরাবর।", "The sidebar collapse button is round and centred."]
  ] },
  { v: "6.236", d: "2026-12-06", items: [
    ["Sidebar-এর নিচে, আপনার নামের নিচে এখন অ্যাপের version নম্বর দেখা যায়; চাপলে Settings খোলে।", "The app version now shows under your name at the bottom of the sidebar; tap it to open Settings."]
  ] },
  { v: "6.235", d: "2026-12-06", items: [
    ["অফলাইন এন্ট্রি আরও নিরাপদ: শুধু যিনি এন্ট্রি করেছেন তাঁর সেশন থেকেই পাঠানো হয়, একাধিক ট্যাব খোলা থাকলেও একটি এন্ট্রি দুবার যায় না, আর ডিভাইসে সেভ না হলে 'সেভ হয়েছে' দেখায় না।", "Safer offline entries: only the person who made an entry sends it, several open tabs never send one entry twice, and a failed device save is no longer shown as saved."],
    ["লগ আউট করলে এই ডিভাইস থেকে আপনার ক্যাশ ডাটা, ড্রাফট ও ছবি মুছে যায়।", "Logging out clears your cached data, drafts and photos from this device."],
    ["প্রোফাইল ছবি শুধু JPEG, PNG বা WebP; ব্রাউজার নিরাপত্তা আরও কড়া।", "Profile photos are JPEG, PNG or WebP only; stricter browser security."]
  ] },
  { v: "6.234", d: "2026-12-06", items: [
    ["নতুন অ্যানিমেটেড আইকন: বাটনে মাউস রাখলে বা ট্যাপ করলে আইকন হালকা নড়ে।", "New animated icons: an icon moves a little when you point at or tap its button."],
    ["সেটিংস → 'মোশন ও অ্যানিমেশন': 'কম মোশন' বেছে নিলে আইকন আর নড়বে না।", "Settings → 'Motion & animations': choose 'Reduced motion' to keep icons still."],
    ["লেখা ও রঙ আরও স্পষ্ট (কনট্রাস্ট), আর ফর্মের প্রতিটি ঘরের নাম স্ক্রিন রিডারে পড়া যায়।", "Clearer text and colours (contrast), and every form field has a name for screen readers."]
  ] },
  { v: "6.233", d: "2026-12-03", items: [
    ["More → ক্যাশ লেজার → 'ইন্টার-কোম্পানি ম্যাপ': Nabiad-Cash & Bank-এর সব ইন্টার-কোম্পানি লেজার এক তালিকায়: কোন unit-এর কোন লেজারের সাথে ম্যাপ, কে কখন করেছে, কতগুলো বাকি। Admin এখান থেকেই ম্যাপ করতে, বদলাতে বা মুছতে পারে; ম্যাপ প্রতি মাসে করতে হয় না।", "More → Cash Ledger → Inter-company map: every Nabiad-Cash & Bank inter-company ledger in one list: which unit ledger it maps to, who mapped it and when, how many are left. The Admin maps, changes or removes a map here; a map is not monthly."],
    ["Tally Reconcile → Bank Closing: নিচের তালিকার নাম এখন 'সব অমিল (৳১,০০০-এর কমসহ)', আর পাশে ৳১,০০০-এর বেশি অমিলের সংখ্যা, যাতে উপরের 'অমিল দিন'-এর সাথে মেলে।", "Tally Reconcile → Bank Closing: the list below is now called 'All differences (within ৳1,000 included)' with the count over ৳1,000 beside it, so it agrees with the 'Different days' tile."]
  ] },
  { v: "6.232", d: "2026-12-03", items: [
    ["Bank Closing: Tally-র নতুন বা বদলানো ভাউচার এলে প্রতিটি খোলা দিনের Tally draft প্রতি ৩০ মিনিটে নিজে থেকে update হয়; বাদ দেওয়া draft আবার তৈরি হয়। Save করা closing আর কারও নিজের draft কখনো বদলায় না।", "Bank Closing: every open day's Tally draft updates itself every 30 minutes when Tally vouchers are added or edited; a discarded draft is made again. Saved closings and a person's own draft are never changed."],
    ["ক্যাশ লেজার → দিনের হিসাব: ব্যাংক জমা/উত্তোলনও এখন Tally-র Cash ভাউচারের সাথে মেলানো হয় (Tally-তে এগুলো Regular Bank A/C লেজারে Receipt/Payment)। শেষ নগদ = হাতে গোনা নগদ; হিসাবের সাথে আলাদা হলে নিচে দেখায়।", "Cash Ledger → Day by day: bank deposits/withdrawals are now compared with the Tally cash vouchers too (Tally posts them as Receipt/Payment against the bank ledger). Closing = counted cash in hand; a different computed closing shows below it."]
  ] },
  { v: "6.231", d: "2026-12-03", items: [
    ["More → ক্যাশ লেজার নতুন করে সাজানো: 'দিনের হিসাব', 'লেজার অনুযায়ী', 'সব লাইন', 'Tally ভাউচার' আর 'লেজার তালিকা' এক সারিতে।", "More → Cash Ledger reorganised: Day by day, By ledger, All lines, Tally vouchers and Ledger list in one row."],
    ["দিনের হিসাব: প্রতিদিনের শুরুর নগদ → প্রাপ্তি → পরিশোধ → শেষ নগদ, আর অ্যাপ বনাম Tally-র Cash ভাউচার; অমিল দিন লাল, হাতে নগদ আলাদা হলে দেখায়। দিনের উপর চাপলে ভাউচার ধরে মিল (মিলেছে / টাকা আলাদা / শুধু অ্যাপে / শুধু Tally-তে)।", "Day by day: opening → receipts → payments → closing cash, app against the Tally cash vouchers; days that differ are red and a different cash-in-hand shows. Tap a day for the vouchers paired (matched / amount differs / only in app / only in Tally)."],
    ["লেজার অনুযায়ী: প্রতিটি লেজারের অ্যাপ বনাম Tally মোট আর পার্থক্য, অমিল আগে। সব লাইনে প্রতিটি Cash Book লাইনের পাশে Tally-তে আছে কি না দেখা যায়। Excel-এ দিন ও ভাউচার মিলের শিট।", "By ledger: each ledger's app vs Tally totals and difference, differences first. All lines shows whether each Cash Book line is in Tally. Excel has day and voucher sheets."]
  ] },
  { v: "6.230", d: "2026-12-03", items: [
    ["Tally মিলানো → ইন্টার-কোম্পানি এখন পুরো বছরের জন্যও দ্রুত খোলে (আগে timeout হতো)।", "Tally reconcile → Inter-company now opens fast even for a whole year (it used to time out)."],
    ["দুই দিকে একাধিক ভাউচার টিক দিয়ে একসাথে 'গ্রুপ লিংক' করা যায় (যেমন C&B-র ২,৫০,০০০ = ইউনিটের ৫টি receipt)। নিচে দুই দিকের মোট আর পার্থক্য দেখা যায়; পার্থক্য থাকলে নোট লাগে।", "Tick several vouchers on each side and link them as one group (e.g. one C&B 2,50,000 = five unit receipts). Totals and the difference show below; a difference needs a note."],
    ["স্মার্ট প্রস্তাব: একটি ভাউচার বাছাই করলে অন্য দিকে একই টাকা, যোগফল মেলে এমন কয়েকটি ভাউচার, আর narration/লেজারের নামে মিল দেখায়; এক ক্লিকে বাছাই।", "Smart suggestions: pick a voucher to see same-amount vouchers, sets that add up to it and narration/ledger-name matches on the other side; select them in one click."],
    ["একই দিনে একই টাকার কয়েকটি ভাউচার থাকলে এখন narration আর party লেজারের নাম দেখে জোড়া হয় (যেমন 'Brother' ↔ Brothers Trade Center); অস্পষ্ট হলে শুধু প্রস্তাব।", "Same-day vouchers with equal amounts are now paired by narration and party ledger name (e.g. 'Brother' ↔ Brothers Trade Center); unclear ones are only suggested."],
    ["খোঁজা, দিক, ভাউচারের ধরন, টাকার সীমা, অবস্থা (মেলেনি/প্রস্তাবিত/চিহ্নিত/মিলেছে/সব) আর সাজানোর filter; 'সব ঠিক আছে' দিয়ে সব প্রস্তাব একবারে নিশ্চিত; মিলেছে তালিকা থেকে ভুল জোড়া খোলা যায়।", "Filters for search, side, voucher type, amount range, status (not matched/suggested/marked/matched/all) and sort; 'Confirm all' for suggestions; wrong pairs can be reopened from the matched list."]
  ] },
  { v: "6.229", d: "2026-12-03", items: [
    ["ক্যাশ খাতার Particulars তালিকায় এখন শুধু সেই লেজার আসে, যেগুলো ০১.০১.২০২৬ থেকে Nabiad-Cash & Bank-এর Tally-তে Cash-এর সাথে এন্ট্রি হয়েছে, আর Admin যেগুলো যোগ করেছেন। তালিকার বাইরের নাম আর নেওয়া হয় না; নতুন Tally লেজার নিজে থেকে যোগ হয়।", "Cash Book Particulars now list only ledgers used with Cash in Nabiad-Cash & Bank Tally from 01.01.2026, plus ledgers the Admin added. Names outside the list are not accepted; new Tally ledgers are added by themselves."],
    ["ইন্টার-কোম্পানি লেজারে (Niramoy, ChawkBazar, Savar Coil…) Admin একটি Map বোতামে ঐ কোম্পানির নিজের লেজার বেছে দিতে পারেন; এন্ট্রিতে ছোট করে '↔ কোম্পানি · লেজার' দেখা যায়।", "On inter-company ledgers (Niramoy, ChawkBazar, Savar Coil…) the Admin picks the unit's own ledger with a Map button; entries show '↔ company · ledger'."],
    ["ক্যাশ খাতার উপরে 'Ledgers'-এর জায়গায় এখন 'ক্যাশ লেজার' পাতায় যাওয়ার বোতাম। সেখানে Admin লেজার যোগ, নাম বদল আর সক্রিয়/নিষ্ক্রিয় করেন।", "The Cash Book's 'Ledgers' button now opens the Cash Ledger page, where the Admin adds, renames and switches ledgers on or off."]
  ] },
  { v: "6.228", d: "2026-12-03", items: [
    ["Bank Summary-র Daily Bank Closing Report sheet আবার ঠিক: header আর সারিগুলো এক table-এ, Image / PDF / Share-ও ঠিক আসবে।", "Bank Summary's Daily Bank Closing Report sheet is fixed again: header and rows sit in one table, and Image / PDF / Share come out right."]
  ] },
  { v: "6.227", d: "2026-12-02", items: [
    ["Collection Entry: Account কোড আর দুই লাইনে ভাঙে না (DBBL-017), প্রতি সারির বাটন এক লাইনে, তালিকা বেশি জায়গা পায়। শেষ ৭ দিনের বারের উপর টাকার পরিমাণ (যেমন 3.7L), বাছাই করা দিন আলাদা রঙে।", "Collection Entry: account codes no longer break onto two lines (DBBL-017), row buttons sit on one line, and the list gets more room. The last-7-days bars show their amount on top (e.g. 3.7L) and the selected day is highlighted."],
    ["Post হওয়া chip-এ শুধু voucher নম্বর: Tally সবুজ (#3330), Cash & Bank বেগুনি (#5617)। Collection Entry-তে নতুন 'পার্টি' বাটন: সরাসরি পার্টি তালিকায় যায়। Collection Summary-র Party Ledger-এ TxnDate ও Bank কলাম আর Party-র সাথে মিশে যায় না। ফোনে হেডারের বাটন এক সারিতে।", "Posted chips show only the voucher number: Tally green (#3330), Cash & Bank violet (#5617). New Parties button on Collection Entry: opens the party list. In the Collection Summary party ledger, the TxnDate and Bank columns no longer run into Party. Header buttons sit in one row on phones."]
  ] },
  { v: "6.226", d: "2026-12-02", items: [
    ["নতুন 'Tally মিলানো' পাতা (ক্যাশ মেনু, Admin ও Boss): ব্যাংক ক্লোজিংয়ের দৈনিক পরিবর্তন বনাম Nabiad-Cash & Bank-এর Tally movement, ক্যাশ খাতা বনাম Tally, আর ইন্টার-কোম্পানি ভাউচার মিলানো (মিলেছে, প্রস্তাব, মেলেনি)।", "New 'Tally Reconcile' page (Cash menu, Admin and Boss): Bank Closing daily change vs Nabiad-Cash & Bank Tally movement, Cash Book vs Tally, and inter-company voucher matching (matched, suggested, open)."],
    ["ক্লোজিং নেই এমন দিনের জন্য Admin Tally থেকে Bank Closing ড্রাফট বানাতে পারেন; স্টাফ স্টেটমেন্ট দেখে Save করলে তবেই ফাইনাল। ব্যাংক ক্লোজিংয়ে 'হিসাব মতে'-র নিচে ছোট করে Tally movement দেখা যায় (Admin ও Boss)।", "For days without a closing the Admin can make Bank Closing drafts from Tally; they become final only when staff check the statement and Save. Bank Closing shows the Tally movement under 'Expected' (Admin and Boss)."],
    ["Tally-র নতুন ক্যাশ ভাউচার এখন প্রতি ১৫ মিনিটে ক্যাশ খাতায় আপনা-আপনি আসে; Excel import আর লাগবে না। চালু করতে একটি SQL লাগবে।", "New Tally cash vouchers now reach the Cash Book every 15 minutes by themselves; no Excel import needed. Needs one SQL to switch on."]
  ] },
  { v: "6.224", d: "2026-12-02", items: [
    ["Collection Entry-তে (Admin) এখন দ্বিতীয় চিপ 'C&B': collection-টি Tally-র Nabiad-Cash & Bank-এ post হয়েছে কি না, voucher নম্বরসহ ('হাতে এন্ট্রি' মানে staff আগেই দিয়েছিল)। Owner চালু করার পর Bridge 1.7.0 ০১.১১.২০২৬ থেকে bank account-এর collection সেখানে নিজে থেকে post করবে; Cash, bKash, NAGAD যাবে না।", "Collection Entry (Admin) now shows a second chip 'C&B': whether the collection is in Nabiad-Cash & Bank in Tally, with its voucher number ('hand entry' means staff entered it already). Once the owner turns it on, Bridge 1.7.0 posts bank-account collections from 01.11.2026 there itself; Cash, bKash and NAGAD are not posted."],
    ["Cash & Bank voucher চালু থাকলে collection মুছে ফেলা যাবে না; Cancel করলে Bridge সেটিও বাতিল করবে।", "A collection with an active Cash & Bank voucher cannot be deleted; on Cancel the Bridge cancels that voucher too."]
  ] },
  { v: "6.223", d: "2026-12-02", items: [
    ["নতুন 'লাভ-ক্ষতি' (Profit & Loss) পাতা (Admin ও Boss): যেকোনো বছরের যেকোনো মাস বা মাসের range, আগের সময় বা গত বছরের সাথে তুলনা, সব company পাশাপাশি আর মাসভিত্তিক। Excel ও PDF।", "New Profit & Loss page (Admin and Boss): any month or month range of any year, compared with the previous period or last year, all companies side by side and month by month. Excel and PDF."],
    ["Opening/Closing stock Tally থেকে না আসা পর্যন্ত লাভ 'stock ছাড়া' লেখা থাকবে; চালু করতে একটি read-only SQL লাগবে।", "Until opening/closing stock comes from Tally, profit is labelled 'before stock'; one read-only SQL file turns it on."]
  ] },
  { v: "6.222", d: "2026-12-02", items: [
    ["গ্রুপ ফাইন্যান্স আরো পরিষ্কার: যোগফল এখন 'Combined' (company-গুলোর যোগ, ভেতরের লেনদেন বাদ দেওয়া হয়নি); তথ্য না থাকলে '—' দেখায়, ০ নয়।", "Group Finance is clearer: totals are labelled 'Combined' (sum of companies, internal trades not removed); missing data shows '—', never 0."],
    ["প্রতিটি card-এ শেষ এন্ট্রির তারিখ আর শেষ সফল sync আলাদা দেখায়; cash/bank এখন 'মুভমেন্ট' হিসেবে লেখা।", "Each card shows the last entry date and the last successful sync separately; cash/bank are labelled as movement."]
  ] },
  { v: "6.221", d: "2026-12-02", items: [
    ["Dashboard-এ নতুন 'গ্রুপ ফাইন্যান্স' (Admin ও Boss): উপরে NABIAD CASH & BANK, নিচে প্রতিটি company-র card: বিক্রি, খরচ, শেষ এন্ট্রি। Card-এ চাপলে মাসভিত্তিক বিক্রি/খরচ আর বড় খরচের খাত দেখাবে। এই মাস / গত মাস / এই বছর বেছে নেওয়া যায়।", "New Group Finance on the Dashboard (Admin and Boss): NABIAD CASH & BANK on top and a card per company with sales, expense and last entry. Tap a card for monthly sales/expense and the biggest expense heads. Choose this month, last month or this year."],
    ["তথ্য Tally mirror থেকে; চালু করতে একটি read-only SQL লাগবে।", "Data comes from the Tally mirror; one read-only SQL file turns it on."]
  ] },
  { v: "6.220", d: "2026-12-02", items: [
    ["ড্যাশবোর্ড এখন Finance Command Center-এর দিকে: উপরে 'Action Center' (যা বাকি আছে) আর Admin-এর জন্য 'System Health' (শেষ ব্যাকআপ, প্রতিটি Tally company শেষ কবে sync হয়েছে, সবুজ/হলুদ/লাল)।", "Dashboard moves toward the Finance Command Center: an Action Center (what is pending) at the top and, for Admin, System Health (last backup and how fresh each Tally company's sync is, green/amber/red)."],
    ["Boss Action Center-এ শুধু তালিকা দেখবেন, কোনো বোতাম নেই।", "Boss sees the Action Center as a list only, without buttons."]
  ] },
  { v: "6.219", d: "2026-12-02", items: [
    ["ড্যাশবোর্ড: সব কার্ডের শিরোনাম এখন একই রকম, কার্ডের এক পাশ থেকে আরেক পাশ পর্যন্ত (আগে কিছু কার্ডে শিরোনামের রঙিন অংশ লেখার সাথে চেপে থাকত)", "Dashboard: every card header now looks the same and runs edge to edge (some headers were a tinted band squeezed against the text)"],
    ["খালি কার্ডে এখন ফাঁকা বাক্সের বদলে একটা ছোট icon, আর ড্যাশবোর্ডে খালি কার্ড কম জায়গা নেয়", "Empty cards show a small icon instead of a blank box, and take less space on the dashboard"]] },
  { v: "6.218", d: "2026-12-02", items: [
    ["সব পাতায় button এখন এক রকম: ছোট, সাধারণ আর বড় এই তিন মাপ, একই কোণার গোলভাব; filter chip আর tab-ও প্রতিটা এক মাপে", "Buttons look the same on every page: three sizes (small, normal, large) with one corner radius; filter chips and tabs each have one size too"]] },
  { v: "6.217", d: "2026-12-02", items: [
    ["অ্যাকাউন্টস Grid view: একই ব্যাংকের কার্ডগুলো আবার পাশাপাশি বসে (v6.216-এ প্রথম কার্ডের পরে বাকিগুলো পুরো চওড়া হয়ে যাচ্ছিল)", "Accounts Grid view: cards of the same bank sit side by side again (in v6.216 every card after the first went full width)"],
    ["নম্বর ছাড়া মোবাইল ব্যাংকিং অ্যাকাউন্টের (যেমন Nagad) কার্ডে ফোনের ছবিটা আর বিশাল হয় না", "Mobile banking accounts without a number (e.g. Nagad) no longer show a huge phone icon on their card"]] },
  { v: "6.216", d: "2026-12-02", items: [
    ["অ্যাকাউন্টস: Grid view-এও এখন List view-এর মতো ব্যাংকের নাম অনুযায়ী A–Z গ্রুপ করা, প্রতিটা ব্যাংকের কার্ড নিজের রঙেই থাকে", "Accounts: Grid view is now grouped by bank name A–Z like List view; every bank keeps its own card colours"],
    ["অ্যাকাউন্টস ফিল্টারের চিপগুলো (সব, তথ্য অসম্পূর্ণ, Routing নেই …) আর একটার উপর আরেকটা ওঠে না (v6.215-এর ভুল ঠিক করা হলো)", "Accounts filter chips (All, Incomplete, No routing …) no longer overlap (fixes a v6.215 mistake)"],
    ["৩৬০ px চওড়া ফোনে চেক পোস্টিং পাতা আর পাশে সরে না", "Cheque posting no longer scrolls sideways on 360 px wide phones"]] },
  { v: "6.215", d: "2026-12-02", items: [
    ["ফোনে ছোট button আর লিংক এখন অন্তত ৩২ px, তাই আঙুলে চাপ দেওয়া সহজ, ভুল জায়গায় চাপ কম পড়বে (অ্যাকাউন্টস, ইনভেন্টরি, Tally Dashboard, চেক রেজিস্টার সহ সব পাতায়)। হিসাব বা ডেটায় কোনো বদল নেই", "Small buttons and links are now at least 32 px, so they are easier to tap on a phone (Accounts, Inventory, Tally Dashboard, Cheque register and every other page). No change to any figure or data"]] },
  { v: "6.214", d: "2026-12-02", items: [
    ["সব পাতায় লেখার মাপ এখন এক নিয়মে (১১টা নির্দিষ্ট মাপ); আধা-পিক্সেলের এলোমেলো মাপ আর নেই, তাই লেখা একটু বেশি পরিষ্কার ও সমান দেখায়। হিসাব বা ডেটায় কোনো বদল নেই", "Text sizes now follow one scale on every page (11 fixed sizes) instead of many half-pixel sizes, so text looks cleaner and more even. No change to any figure or data"]] },
  { v: "6.212", d: "2026-12-01", items: [
    ["সেলস টিম: ASM তালিকায় প্রত্যেকের লেভেল (SM / ASM / RSM) ও ম্যানেজার; Admin → Users-এ লগইনকে সেলস পার্সনের সাথে যুক্ত করুন; \"ইউজার হিসেবে দেখুন\" তখন শুধু তার টিমের পার্টি ও কালেকশন দেখায়", "Sales team: each person in the ASM list gets a level (SM / ASM / RSM) and a manager; link a login to a sales person in Admin → Users; \"View as user\" then shows only that team's parties and collections"]] },
  { v: "6.210", d: "2026-12-01", items: [
    ["Admin → Users: \"ইউজার হিসেবে দেখুন\" — কোনো Staff বা Boss অ্যাপ কেমন দেখেন তা শুধু-দেখার প্রিভিউতে দেখুন; কিছু সেভ হয় না, শুরু ও শেষ অডিট লগে লেখা থাকে", "Admin → Users: \"View as user\" shows the app the way a Staff or Boss user sees it, as a read-only preview; nothing is saved, and the start and end are written to the audit log"]] },
  { v: "6.196", d: "2026-11-30", items: [
    ["কালেকশন তালিকার সার্চ বক্স আবার বড়; প্যানেলের প্রস্থ অনুযায়ী ট্যাব, সার্চ ও View / Export নিজে সাজে", "Collection list search box is wider again; tabs, search and View / Export adapt to the panel width"]] },
  { v: "6.195", d: "2026-11-30", items: [
    ["কালেকশন এন্ট্রিতে Account বাছলে কোডের সঙ্গে হোল্ডারের নামও দেখায়", "Collection Entry shows the account holder next to the code after you pick an account"],
    ["তালিকার ট্যাব, সার্চ ও View / Export এক লাইনে; সার্চ বক্স ছোট", "List tabs, search and View / Export on one line with a smaller search box"]] },
  { v: "6.194", d: "2026-11-30", items: [
    ["ইনভেন্টরি অর্ডারে প্রতিটি আইটেমের রেট বদলানো যায় (অফার / স্ল্যাব / পার্টি রেট) — কার্টন রেট বা পিস রেট, যেটা সুবিধা", "Inventory orders: change each item's rate per order (offer, slab or party rate) as a carton rate or a piece rate"],
    ["স্ট্যান্ডার্ড রেট থেকে আলাদা রেট হলুদ দেখায়, ↺ চাপলে স্ট্যান্ডার্ড রেটে ফেরে", "A rate that differs from the standard rate is highlighted; ↺ puts the standard rate back"],
    ["অর্ডার সেভ করার অধিকার যার আছে সে-ই রেট বদলাতে পারে; স্ট্যান্ডার্ড রেট বদলানো শুধু Admin-এর", "Anyone who can save the order can change its rates; only Admin changes the standard rates"]] },
  { v: "6.193", d: "2026-11-30", items: [
    ["নতুন \"কী নতুন\" প্যানেল: প্রতিটি রিলিজের পর একবার দেখায়, সেটিংস ও সার্চ থেকেও খোলা যায়", "New \"What's new\" panel: shown once after each release, also opens from Settings and search"],
    ["সেটিংসে অ্যাপ সংস্করণ, রিলিজ তারিখ ও সিস্টেম অবস্থা এক নজরে", "Settings shows the app version, release date and system status at a glance"],
    ["স্বয়ংক্রিয় UI পরীক্ষা: প্রতিটি পাতা, ফোন ও ডেস্কটপ, লাইট ও ডার্ক, বাংলা ও English, তিনটি রোলে", "Automated UI test: every page, phone and desktop, light and dark, Bangla and English, all three roles"],
    ["GitHub Release স্বয়ংক্রিয়ভাবে তৈরি হয় নতুন সংস্করণ main-এ গেলে", "A GitHub Release is created automatically when a new version reaches main"]] },
  { v: "6.192", d: "2026-11-30", items: [
    ["\"মূল অংশে যান\" বাটন এবং স্ক্রিন রিডারে পাতা ও বার্তার ঘোষণা", "\"Skip to content\" button, and pages and messages announced to screen readers"],
    ["? চাপলে কীবোর্ড শর্টকাটের তালিকা", "Press ? for the keyboard shortcut list"]] },
  { v: "6.180–6.191", d: "2026-11", items: [
    ["Tally Dashboard v3, Distribution কালেকশনের Tally পোস্টিং পাইলট ও অবস্থা", "Tally Dashboard v3, Distribution collection Tally posting pilot and status"],
    ["কালেকশন টেবিল, ন্যারেশন ও রেজিস্টার লেআউট উন্নত", "Collection table, narration and register layout improved"]] },
  { v: "6.155–6.179", d: "2026-11", items: [
    ["পারফরম্যান্স: দ্রুত লোড, ক্যাশ, সার্চ বাতিল, CI-তে পারফরম্যান্স বাজেট", "Performance: faster loading, caching, cancelled stale searches, performance budget in CI"],
    ["ড্যাশবোর্ড v3, কালেকশন v2, ক্যাশ রেজিস্টার v2, রিমাইন্ডার v2, ইনভেন্টরি পাতা v2", "Dashboard v3, Collection v2, Cash Register v2, Reminders v2, Inventory pages v2"]] }
];
const WN_KEY = "nabiad_seen_release";
function whatsNew() {
  if ($(".mback") || $(".pal")) return;
  try { localStorage.setItem(WN_KEY, RELEASE_NOTES[0].v); } catch { }
  const sec = (r, i) => `<section class="wn-rel${i ? "" : " now"}"><div class="wn-h"><b>v${esc(vFmt(r.v))}</b><span class="mut xs">${esc(r.d)}</span>${i ? "" : `<span class="pill">${bi("বর্তমান", "Current")}</span>`}</div><ul>${r.items.map(([bn, en]) => `<li>${esc(bi(bn, en))}</li>`).join("")}</ul></section>`;
  modal(`<h2>${bi("কী নতুন", "What's new")}</h2><div class="modal-body wn">${RELEASE_NOTES.map(sec).join("")}<p class="mut xs">${bi("পুরো তালিকা: README ও CHANGELOG", "Full list: README and CHANGELOG")}</p></div><div class="modal-actions"><button class="btn" id="wn-x" type="button">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => { $("#wn-x", root).onclick = close; });
}
function maybeWhatsNew() {   /* v6.264: never pops up inside an Admin "view as" preview (it belongs to the Admin, and it covered the Exit button) */
  let seen = null; try { seen = localStorage.getItem(WN_KEY); } catch { return; }
  if (seen === RELEASE_NOTES[0].v || S.viewAs || DIRTY || CUR !== "dash" || document.activeElement?.matches("input,select,textarea")) return;
  whatsNew();
}
document.addEventListener("keydown", e => {
  if (!S.me || e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault(); shortcutsHelp();
});
document.addEventListener("keydown", e => {
  if (!S.me || e.key !== "N" || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault(); whatsNew();
});
document.addEventListener("click", e => { if (e.target.closest && e.target.closest("#skip")) { const m = $("#main"); if (m) m.focus({ preventScroll: false }); } });
let CUR = "dash";
/* v6.66 — one page header for every page: section-coloured icon, breadcrumb, title, one-line purpose, actions */
const PH_SEC = { top: ["", ""], biz: ["ব্যবসার অবস্থা", "Business status"], main: ["চেক", "Cheque"], bank: ["ব্যাংক", "Bank"], cash: ["ক্যাশ", "Cash"], dist: ["কালেকশন", "Collection"], sales: ["সেলস টিম", "Sales team"], more: ["আরও", "More"] };
/* v6.243 entry-card header shared by Cheque Posting, Collection Entry and Inventory entry: icon, title, one-line guide, key hints */
const entHead = (ic, title, sub, keys = [], id = "", tag = "h3") => `<div class="ent-h"><span class="ent-ic">${ico(ic)}</span><div class="ent-ht"><${tag}${id ? ` id="${id}"` : ""}>${title}</${tag}><p>${sub}</p></div>${keys.length ? `<div class="ent-keys" aria-hidden="true">${keys.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join("")}</div>` : ""}</div>`;
const entN = n => `<i class="ent-n" aria-hidden="true">${n}</i>`;
const head = (title, extra = "", cls = "") => {
  const r = ROUTES[CUR] || {}, sec = r.sec || "top", sc = (PH_SEC[sec] || PH_SEC.top).map((x, i) => i ? x : x)[LANG === "en" ? 1 : 0];
  return `<div class="top ph s-${sec}${cls ? " " + cls : ""}"><div class="ph-l"><div class="pic">${ico(r.ic || "home")}</div><div class="ph-t">${sc ? `<div class="ph-bc"><i></i>${sc}</div>` : ""}<h1>${title}</h1></div></div>${extra ? `<div class="acts">${phTone(extra)}</div>` : ""}</div>`;
};
/* v6.246: header buttons get a colour like Cheque Posting (soft tint + coloured icon). Excel green, PDF/Print red, Image/Screenshot violet, Share cyan,
   the rest take blue, amber, green, violet in turn. Buttons that already have a look (pri, cqh, ok, bad, ghost) are left alone. */
function phTone(html) {
  let n = 0; const cyc = ["pri", "am", "gr", "vi"];
  return html.replace(/(<(?:a|button)\b[^>]*\bclass=")btn((?:\s[^"]*)?)("[^>]*>)([\s\S]*?)(<\/(?:a|button)>)/g, (m, a, c, b, body, end) => {
    if (/\b(pri|cqh|ok|bad|ghost|hide)\b/.test(c)) return m;
    const t = body.replace(/<[^>]+>/g, " ");
    const tone = /excel/i.test(t) ? "gr" : /pdf|print|প্রিন্ট/i.test(t) ? "rd" : /screenshot|image|ছবি|স্ক্রিনশট/i.test(t) ? "vi" : /share|শেয়ার/i.test(t) ? "cy" : cyc[n++ % cyc.length];
    return `${a}btn cqh ${tone}${c}${b}${body}${end}`;
  });
}
const stTag = s => `<span class="st ${s}">${s}</span>`;
const pendTag = c => c.pending || c.events?.some(e => e.pending) ? ` <span class="tag" style="background:var(--am-soft);color:var(--am)" title="সার্ভারে যাওয়া বাকি">⏳ সিঙ্ক বাকি</span>` : "";
const chqIcons = c => `${c.photo ? ` <span class="ci" title="ছবি আছে">📷</span>` : ""}${(S.reminders || []).some(r => r.cheque_id === c.id && !r.done) ? ` <span class="ci" title="রিমাইন্ডার আছে">⏰</span>` : ""}`;

/* ---------- v6.37: install-the-app helper (Android / iOS / Windows / Mac) ---------- */
let installEvt = null; window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; });
window.addEventListener("appinstalled", () => { installEvt = null; });
const isStandalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
function osKey() {
  const u = navigator.userAgent, p = navigator.platform || "";
  if (/iPhone|iPad|iPod/.test(u) || (p === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(u)) return "android"; if (/Win/.test(p)) return "win"; if (/Mac/.test(p)) return "mac"; return "win";
}
function installModal() {
  const en = LANG === "en", url = location.origin + "/", me = osKey();
  const T = {
    android: [en ? "Android" : "অ্যান্ড্রয়েড", en ? ["Open this site in <b>Chrome</b>", "Tap <b>⋮</b> (top right) → <b>Install app</b> (or <b>Add to Home screen</b>)", "Tap <b>Install</b> — the Nabiad icon appears on your home screen"] : ["এই সাইট <b>Chrome</b>-এ খুলুন", "উপরে ডানের <b>⋮</b> চাপুন → <b>Install app</b> (বা <b>Add to Home screen</b>)", "<b>Install</b> চাপুন — হোম স্ক্রিনে Nabiad আইকন চলে আসবে"]],
    ios: ["iPhone / iPad", en ? ["Open this site in <b>Safari</b> (not Chrome)", "Tap the <b>Share</b> button (square with an arrow)", "Choose <b>Add to Home Screen</b> → <b>Add</b>"] : ["এই সাইট <b>Safari</b>-তে খুলুন (Chrome-এ নয়)", "নিচের <b>Share</b> বোতাম (তীর-সহ বক্স) চাপুন", "<b>Add to Home Screen</b> → <b>Add</b> চাপুন"]],
    win: ["Windows", en ? ["Open this site in <b>Chrome</b> or <b>Edge</b>", "Click the <b>install icon</b> at the right end of the address bar (or menu → <b>Install Nabiad</b>)", "Click <b>Install</b> — it opens as its own app window and gets a desktop/Start menu shortcut"] : ["এই সাইট <b>Chrome</b> বা <b>Edge</b>-এ খুলুন", "অ্যাড্রেস বারের ডান প্রান্তের <b>install আইকন</b> চাপুন (বা মেনু → <b>Install Nabiad</b>)", "<b>Install</b> চাপুন — আলাদা অ্যাপ উইন্ডোতে খুলবে, ডেস্কটপ/Start মেনুতে শর্টকাট হবে"]],
    mac: ["Mac", en ? ["Chrome / Edge: click the <b>install icon</b> in the address bar → <b>Install</b>", "Safari: <b>File → Add to Dock</b>"] : ["Chrome / Edge: অ্যাড্রেস বারের <b>install আইকন</b> → <b>Install</b>", "Safari: <b>File → Add to Dock</b>"]]
  };
  const tabs = Object.keys(T).map(k => `<span class="chip ${k === me ? "on" : ""}" data-os="${k}">${T[k][0]}</span>`).join("");
  const steps = k => `<ol class="inst-st">${T[k][1].map(x => `<li>${x}</li>`).join("")}</ol>`;
  modal(`<h2>📲 ${en ? "Install the Nabiad app" : "Nabiad অ্যাপ ইনস্টল করুন"}</h2>
    <p class="mut" style="margin:0 0 12px">${en ? "No store needed — it installs straight from this page and updates itself." : "স্টোর লাগবে না — এই পেজ থেকেই ইনস্টল হয়, নিজে নিজে আপডেট হয়।"}</p>
    ${isStandalone() ? `<div class="alert gr" style="margin-bottom:12px">✔ ${en ? "This device already runs the installed app." : "এই device-এ অ্যাপ ইনস্টল করাই আছে।"}</div>` : ""}
    ${installEvt && !isStandalone() ? `<button class="btn pri lg" style="width:100%;margin-bottom:12px" id="in-go">${ico("dl")} ${en ? "Install on this device" : "এই device-এ এখনই ইনস্টল করুন"}</button>` : ""}
    <div class="seg wrap inst-tabs" style="width:100%;display:grid;grid-template-columns:repeat(4,1fr)">${tabs}</div>
    <div id="in-steps">${steps(me)}</div>
    <label class="f">${en ? "App link (share with staff)" : "অ্যাপের লিংক (স্টাফদের পাঠান)"}</label>
    <div class="row" style="flex-wrap:nowrap"><input class="in" id="in-url" value="${url}" readonly><button class="btn" id="in-cp">${ico("copyt")} Copy</button>${navigator.share ? `<button class="btn" id="in-sh">${ico("share")}</button>` : ""}</div>
    <div class="modal-actions"><button class="btn" data-x="close">${en ? "Close" : "বন্ধ করুন"}</button></div>`, (root, close) => {
    $$("[data-os]", root).forEach(c => c.onclick = () => { $$("[data-os]", root).forEach(x => x.classList.toggle("on", x === c)); $("#in-steps", root).innerHTML = steps(c.dataset.os); });
    $("#in-go", root) && ($("#in-go", root).onclick = async () => { try { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome === "accepted") { toast("✔ " + (en ? "Installing…" : "ইনস্টল হচ্ছে…")); close(); } } catch { } });
    $("#in-cp", root).onclick = async () => { try { await navigator.clipboard.writeText(url); } catch { $("#in-url", root).select(); document.execCommand("copy"); } toast("✔ " + (en ? "Link copied" : "লিংক কপি হয়েছে")); };
    $("#in-sh", root) && ($("#in-sh", root).onclick = () => navigator.share({ title: "Nabiad", url }).catch(() => { }));
    $("[data-x=close]", root).onclick = close;
  });
}

/* ---------- login ---------- */
/* Log in / Register: the pill slides, the card grows or shrinks to the new form, the two forms cross over */
function loginTabs() {
  const box = $(".lx-h"), size = () => { box.style.height = $(".lx-p.on", box).offsetHeight + "px"; };
  const go = k => {
    $$("[data-lx]").forEach(b => { const on = b.dataset.lx === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    $(".lx-tabs").dataset.on = k; box.dataset.on = k;
    $$(".lx-p", box).forEach(p => { const on = p.dataset.p === k; p.classList.toggle("on", on); p.inert = !on; });
    size();
  };
  $$("[data-lx]").forEach(b => b.onclick = () => go(b.dataset.lx)); go("in");
  document.fonts?.ready.then(() => box.isConnected && size());
  const ro = new ResizeObserver(() => box.isConnected && size()); $$(".lx-p", box).forEach(p => ro.observe(p));
  $$("[data-eye]").forEach(b => b.onclick = () => { const i = b.parentElement.querySelector("input"), show = i.type === "password"; i.type = show ? "text" : "password"; b.setAttribute("aria-pressed", show); });
}
function loginView(language = "en") {
  LANG = language;
  document.documentElement.lang = language;
  const demoBox = DEMO ? `<div class="alert am" style="margin-top:14px"><span>⚠ <b>${bi("DEMO মোড", "DEMO mode")}</b> — ${bi("Supabase সেট করা হয়নি, ডাটা শুধু এই ব্রাউজারে থাকবে।", "Supabase is not configured; data stays in this browser only.")}</span></div>
    <div class="chips" style="margin-top:12px">${[["admin", "Ruhul"], ["staff", "Foysal"], ["boss", "Boss"], ["sales", "Selim"]].map(([r, n]) => `<span class="chip" data-demo="${r}|${n}">${r} (${n})</span>`).join("")}</div>` : "";
  const fld = (id, ic, label, attrs, extra = "") => `<div class="lx-f"><label for="${id}">${label}</label><div class="lx-in">${ico(ic)}<input id="${id}" ${attrs}>${extra}</div></div>`;
  const eye = `<button type="button" class="lx-eye" data-eye aria-pressed="false" aria-label="${bi("পাসওয়ার্ড দেখান", "Show password")}">${ico("eye")}</button>`;
  $("#app").innerHTML = `<div class="login lx"><div class="lx-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="tl-l"><button class="iconbtn th-ic" id="theme" title="Theme">${ico(getTheme() === "dark" ? "sun" : "moon")}</button></div><div class="tl">${langToggle()}</div>
    <main class="lx-c"><div class="lx-logo">${loginBrand()}</div>
    <div class="card lx-card"><div class="lx-tabs" role="tablist"><button type="button" role="tab" data-lx="in" aria-selected="true" class="on">${bi("লগইন", "Log in")}</button><button type="button" role="tab" data-lx="up" aria-selected="false">${bi("নিবন্ধন", "Register")}</button></div>
    <div class="lx-h"><div class="lx-p on" data-p="in"><h2>${bi("স্বাগতম", "Welcome back")}</h2><p class="mut">${bi("অফিস ইমেইল ও পাসওয়ার্ড দিয়ে ঢুকুন", "Sign in with your office email and password")}</p>
      <form id="lf" novalidate>${fld("em", "mail", bi("ইমেইল", "Email"), `type="email" autocomplete="username" placeholder="name@example.com" required`)}${fld("pw", "lock", bi("পাসওয়ার্ড", "Password"), `type="password" autocomplete="current-password" placeholder="••••••••" required`, eye)}
      <div class="hint" id="le" role="alert"></div><button class="btn pri lg lx-go" id="lb"><span>${bi("প্রবেশ করুন", "Sign in")}</span></button></form></div>
    <div class="lx-p" data-p="up" inert><h2>${bi("নতুন অ্যাকাউন্ট", "New account")}</h2><p class="mut">${bi("অনুরোধ পাঠান। Admin অনুমোদন দিলে লগইন চালু হবে।", "Send a request. You can sign in once the Admin approves it.")}</p>
      <form id="rf" novalidate>${fld("rn", "users", bi("পুরো নাম", "Full name"), `autocomplete="name" placeholder="${bi("আপনার নাম", "Your name")}"`)}${fld("re", "mail", bi("অফিস ইমেইল", "Office email"), `type="email" autocomplete="email" placeholder="name@example.com"`)}${fld("rp", "phone", bi("মোবাইল নম্বর", "Mobile number"), `type="tel" autocomplete="tel" placeholder="01XXXXXXXXX"`)}
      <div class="hint" id="rx" role="alert"></div><button class="btn pri lg lx-go" id="rb" type="submit"><span>${bi("অনুরোধ পাঠান", "Send request")}</span></button></form></div></div></div>
    ${demoBox ? `<div class="lx-demo">${demoBox}</div>` : ""}${isStandalone() ? "" : `<button class="inst-link" id="lg-inst" type="button">${ico("dl")} ${bi("অ্যাপ ইনস্টল করুন", "Install the app")}</button>`}</main></div>`;
  loginTabs();
  $("#theme").onclick = e => { const t = getTheme() === "dark" ? "light" : "dark"; window.NMotion ? NMotion.theme(e, () => setTheme(t)) : setTheme(t); }; $("#lg-inst") && ($("#lg-inst").onclick = installModal);
  $("#lang").onclick = () => loginView(LANG === "bn" ? "en" : "bn");
  const done = async u => {
    LANG = savedAppLanguage();
    document.documentElement.lang = LANG;
    S.me = u;
    await boot();
  };
  const bad = i => { const f = i.closest(".lx-f"); f.classList.remove("bad"); void f.offsetWidth; f.classList.add("bad"); i.addEventListener("input", () => f.classList.remove("bad"), { once: true }); };
  const check = form => { const miss = $$("input", form).filter(i => !i.value.trim() || !i.checkValidity()); miss.forEach(bad); miss[0]?.focus(); return !miss.length; };
  $("#rf").onsubmit = async e => {
    e.preventDefault(); if (!check(e.target)) return;
    const name = $("#rn").value.trim(), email = $("#re").value.trim().toLowerCase(), phone = chequeDigits($("#rp").value).replace(/[\s().-]/g, ""), b = $("#rb"), x = $("#rx");
    if (name.length < 2) return bad($("#rn")); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad($("#re")); if (!/^\+?\d{8,15}$/.test(phone)) return bad($("#rp"));
    b.disabled = true; b.classList.add("busy"); x.textContent = "";
    try {
      await API.requestAccount(name, email, phone);
      const p = $(".lx-p[data-p=up]"); if (!p) return;
      p.innerHTML = `<div class="lx-ok" role="status" tabindex="-1"><i>${ico("check")}</i><h2>${bi("অনুরোধ পাঠানো হয়েছে", "Request sent")}</h2><p class="mut">${bi("Admin অনুমোদন দিলে আপনাকে পাসওয়ার্ড জানাবেন। তারপর এই ইমেইল দিয়ে লগইন করুন:", "Once the Admin approves, they will give you a password. Then sign in with:")}<br><b>${esc(email)}</b></p><button class="btn lg" type="button">${bi("লগইনে ফিরুন", "Back to log in")}</button></div>`;
      $("button", p).onclick = () => $("[data-lx=in]").click(); $(".lx-ok", p).focus({ preventScroll: true });
    } catch (er) { x.textContent = navigator.onLine ? er.message || er : bi("ইন্টারনেট নেই। সংযোগ এলে আবার পাঠান।", "You are offline. Send again when connected."); x.className = "hint rd"; b.disabled = false; b.classList.remove("busy"); }
  };
  if (DEMO) $("#lf").onsubmit = e => { e.preventDefault(); if (check(e.target)) toast(bi("Demo: নিচের একটি ভূমিকা বেছে নিন", "Demo: pick a role below")); };
  if (DEMO) $$("[data-demo]").forEach(c => c.onclick = async () => { const [r, n] = c.dataset.demo.split("|"); await done(await API.login(r, n)); });
  else $("#lf").onsubmit = async e => { e.preventDefault(); if (!check(e.target)) return; $("#lb").disabled = true; $("#lb").classList.add("busy"); try { const u = await API.login($("#em").value.trim(), $("#pw").value); if (!u) throw new Error("প্রোফাইল পাওয়া যায়নি বা নিষ্ক্রিয়"); await done(u); } catch (er) { $("#le").textContent = "লগইন হয়নি: " + (er.message || er); $("#le").className = "hint rd"; $("#lb").disabled = false; $("#lb").classList.remove("busy"); bad($("#pw")); } };
}

/* ---------- dashboard ---------- */

/* ---------- cheque entry ---------- */
const chequeDigits = value => String(value ?? "").trim().replace(/[০-৯]/g, digit => digit.charCodeAt(0) - 2534);
const chequeSearchKey = value => chequeDigits(value).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
function chequeNumber(value) {
  const text = chequeDigits(value);
  const number = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(number) && number > 0 ? number : NaN;
}
function chequeAmount(value) {
  const text = chequeDigits(value).replace(/^৳\s*/, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(text)) return NaN;
  const amount = Number(text.replace(/,/g, ""));
  return Number.isSafeInteger(Math.round(amount * 100)) ? amount : NaN;
}
function validChequeDate(value) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function chequeMatcher(query, accounts) {
  const terms = chequeDigits(query).split(/\s+/).map(chequeSearchKey).filter(Boolean);
  const amount = chequeAmount(query);
  return c => {
    if (!terms.length) return true;
    if (c.amount === amount) return true;
    const a = accounts[c.code];
    const text = chequeSearchKey([c.code, c.no, c.purpose, c.party, c.remarks, c.taker, c.toac, a?.holder, a?.bank].join(" "));
    return terms.every(term => text.includes(term));
  };
}
const statusWrites = new Set();
async function setStatus(c, status, date, remarks) {
  if (!moduleCan("cheque", "edit")) throw writeDenied();
  if (!validChequeDate(date) || date > today()) throw new Error(bi("আজকের বা আগের একটি তারিখ দিন।", "Choose today or an earlier date."));
  if (!STATUSES.includes(status)) throw new Error(bi("স্ট্যাটাস বাছুন।", "Choose a status."));
  if (statusWrites.has(c.id)) throw new Error(bi("স্ট্যাটাস সেভ হচ্ছে।", "A status update is in progress."));
  statusWrites.add(c.id);
  try {
    const event = await API.addStatus(c.id, status, date, remarks);
    const current = S.cheques.find(row => row.id === c.id) || c;
    if (!current.events.some(e => e.id === event.id)) current.events.push(event);
    derive(current); saveCache(); refreshBadges();
    return current;
  } finally { statusWrites.delete(c.id); }
}
/* v6.136: Cheque Posting — amount shorthand + words */
const _w1 = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const _w10 = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const _w2 = n => n < 20 ? _w1[n] : _w10[Math.floor(n / 10)] + (n % 10 ? "-" + _w1[n % 10] : "");
const _w3 = n => (n >= 100 ? _w1[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " : "") : "") + (n % 100 ? _w2(n % 100) : "");
function takaWords(amount) {
  if (!(amount > 0) || amount >= 1e12) return "";
  let n = Math.floor(amount); const paisa = Math.round((amount - n) * 100), parts = [];
  for (const [d, label] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]]) { const q = Math.floor(n / d); if (q) { parts.push(_w3(q) + " " + label); n %= d; } }
  if (n) parts.push(_w3(n));
  return "Taka " + [parts.join(" "), paisa ? (parts.length ? "and " : "") + _w2(paisa) + " Paisa" : ""].filter(Boolean).join(" ") + " Only";
}
function expandAmt(value) {
  const m = chequeDigits(value).replace(/^৳\s*/, "").match(/^(\d+(?:\.\d{1,2})?)\s*(k|l|lac|lakh|lakhs|lk|cr|crore)$/i);
  if (!m) return value;
  const mult = { k: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, lk: 1e5, cr: 1e7, crore: 1e7 }[m[2].toLowerCase()];
  return String(Math.round(Number(m[1]) * mult * 100) / 100);
}
async function vEntry(v) {
  const st = { purpose: null, photo: null };
  const activityPageSize = 12;
  let activityMode = "today", activityStatus = "", activityLimit = activityPageSize;
  const dateLabel = bi("চেকের তারিখ", "Cheque date");
  const postedLabel = bi("পোস্ট করা হয়েছে", "Posted");
  const activitySearchLabel = bi("এই তালিকায় চেক খুঁজুন", "Search this activity");
  v.innerHTML = head("চেক পোস্টিং", `<a class="btn cqh pri" href="#/books">${ico("book")} ${bi("চেক বই", "Cheque Book")}</a>${moduleCan("cheque", "edit") ? `<a class="btn cqh am" href="#/status">${ico("flag")} ${bi("স্ট্যাটাস", "Status")}</a>` : ""}<a class="btn cqh gr" href="#/cheques">${ico("list")} ${bi("রেজিস্টার", "Register")}</a>`, "tc cp-header") + `
  <div class="split cq-posting">
   <div class="card tbar navcard cp-date-card"><div class="dnav cp-dnav"><button type="button" class="btn" id="e-dprev" title="${bi("আগের দিন (শুক্রবার বাদ)", "Previous day (skips Friday)")}">${bi("‹ আগের", "‹ Prev")}</button><input class="in big" type="date" id="e-activity-date" value="${today()}" aria-label="${dateLabel}"><button type="button" class="btn" id="e-dnext" title="${bi("পরের দিন (শুক্রবার বাদ)", "Next day (skips Friday)")}">${bi("পরের ›", "Next ›")}</button></div>
    <dl class="cp-activity-stats">
         <div><dt>${bi("এন্ট্রি", "Entries")}</dt><dd id="e-cnt" class="num"></dd></div>
         <div><dt>${bi("কার্যকর মোট", "Live amount")}</dt><dd id="e-total" class="num"></dd></div>
         <div><dt>${bi("অপেক্ষমাণ অঙ্ক", "Pending amount")}</dt><dd id="e-pending-total" class="num"></dd></div>
       </dl></div>
   <section class="card efc ent" aria-labelledby="e-title">
    ${entHead("plus", bi("নতুন চেক এন্ট্রি", "New cheque entry"), bi("A/C → চেক নং → টাকা → খাত → মন্তব্য", "A/C → cheque no → amount → purpose → remarks"), [["↵", bi("পরের ঘর", "next field")], ["Ctrl ↵", bi("সেভ", "save")]], "e-title", "h2")}
    <ol class="cp-flow" id="e-flow" aria-label="${bi("এন্ট্রির ধাপ", "Entry steps")}">${[["e-date", bi("তারিখ", "Date")], ["e-ac", "A/C"], ["e-no", bi("চেক নং", "Cheque no")], ["e-amt", bi("টাকা", "Amount")], ["e-purp", bi("খাত", "Purpose")], ["e-rem", bi("মন্তব্য", "Remarks")]].map(([id, label], i) => `<li><button type="button" tabindex="-1" data-step="${id}"><i>${i + 1}</i><span>${label}</span></button></li>`).join("")}</ol>
    <div class="fgrid ef">
     <div class="s2"><label class="f" for="e-date">${dateLabel}</label><input class="in" type="date" id="e-date" value="${today()}"></div>
     <div class="s2"><label class="f" for="e-ac">A/C Code</label><div><input class="in" id="e-ac" autocomplete="off" placeholder="${bi("কোড বা নাম", "Code or name")}"></div></div>
     <div class="s4 cp-recent hide" id="e-recent-ac" aria-label="${bi("সাম্প্রতিক A/C", "Recent accounts")}"></div>
     <div class="s2"><label class="f" for="e-no">${bi("চেক নং", "Cheque no")} <span class="cp-auto hide" id="e-auto">${bi("অটো", "auto")}</span></label><input class="in" id="e-no" inputmode="numeric" autocomplete="off" aria-describedby="e-nohint e-nberr"><div class="hint cp-hint" id="e-nohint"></div></div>
     <div class="s2"><label class="f" for="e-amt">${bi("টাকা", "Amount")}</label><div class="ent-amt"><input class="in num" id="e-amt" inputmode="decimal" autocomplete="off" aria-describedby="e-amthint" placeholder="${bi("যেমন 50000 বা 5l", "e.g. 50000 or 5l")}"></div><div class="hint num cp-hint" id="e-amthint"></div></div>
     <div class="s4 cp-nberr" id="e-nberr" role="alert" hidden></div>
     <div class="s4 cp-purpose"><div class="cp-section-head"><span class="f" id="e-purpose-label">${bi("খাত", "Purpose")}</span><div class="cp-purpose-tools">
       <button class="btn sm" type="button" id="e-padd">${ico("plus")} ${bi("নতুন খাত যোগ করুন", "New purpose")}</button>
       ${S.me.role === "admin" ? `<button class="btn sm" type="button" id="e-pmg">${ico("edit")} ${bi("খাত সম্পাদনা", "Edit purposes")}</button>` : ""}
     </div></div><div class="chips" id="e-purp" role="radiogroup" aria-labelledby="e-purpose-label"></div></div>
     <div class="s4" id="x-cash" style="display:none"><label class="f">${bi("কে তুলেছে *", "Withdrawn by *")}</label><input type="hidden" id="e-taker"><div class="chips takers" id="e-takers" role="radiogroup" aria-label="${bi("কে তুলেছে", "Withdrawn by")}">${TAKERS.map(t => `<button class="chip" type="button" role="radio" data-t="${esc(t)}" aria-checked="false" tabindex="-1">${esc(t)}</button>`).join("")}</div></div>
     <div class="s4" id="x-own" style="display:none"><label class="f" for="e-toac">কোন A/C তে জমা * <span class="mut">(${bi("শুধু রেকর্ড", "record only")})</span></label><div><input class="in" id="e-toac" autocomplete="off" placeholder="${bi("যে অ্যাকাউন্টে টাকা গেছে — কোড বা নাম টাইপ করুন", "Receiving account — type code or name")}"></div></div>
     <div class="s4 cbm" id="e-cashlink" style="display:none"></div>
     <div class="s4"><label class="f" for="e-rem">${bi("মন্তব্য", "Remarks")} <span class="mut xs">${bi("(↓ দিয়ে সাজেশন বাছুন)", "(↓ to pick a suggestion)")}</span></label><input class="in" id="e-rem" autocomplete="off" placeholder="${bi("যেমন: সাপ্লায়ারের নাম — বিলের বিবরণ", "e.g. supplier name — bill details")}"><div class="cp-recent cp-remchips hide" id="e-remchips" aria-label="${bi("মন্তব্যের সাজেশন", "Remark suggestions")}"></div></div>
     <details class="s4 cp-attachment" id="e-attach"><summary>${ico("cam")} <span>${bi("চেকের ছবি", "Cheque photo")}</span> <span class="mut sm" id="e-photo-state">${bi("ঐচ্ছিক", "Optional")}</span></summary>
       <div class="photo-in"><button type="button" class="btn" id="e-camera">${ico("cam")} ${bi("ক্যামেরা", "Camera")}</button><button type="button" class="btn" id="e-gallery">${ico("img")} ${bi("গ্যালারি", "Gallery")}</button>
       <input type="file" id="e-ph-c" accept="image/*" capture="environment" hidden><input type="file" id="e-ph" accept="image/*" hidden><img id="e-phv" class="hide" alt="${bi("চেকের ছবির প্রিভিউ", "Cheque photo preview")}"><button type="button" class="btn sm ghost hide" id="e-phx" aria-label="${bi("ছবি বাদ দিন", "Remove photo")}">✕</button></div>
       <div id="e-ocrw" class="hide noprint"><button type="button" class="btn sm" id="e-ocr">${ico("search")} ${bi("ছবি স্ক্যান", "Scan Photo")}</button><div id="e-ocro"></div></div>
     </details>
     <div class="s4" id="e-sum" style="display:none"></div>
    </div>
    <div class="fbar cp-footer ent-f">
      <div class="hint rd" id="e-err" role="alert"></div>
      <label class="keep"><input type="checkbox" id="keep" checked> <span>${bi("A/C ও খাত ধরে রাখুন", "Keep A/C & purpose")}</span></label>
      <div class="entry-actions"><button type="button" class="btn lg" id="e-clear">${bi("পরিষ্কার", "Clear")}</button><button type="button" class="btn pri lg" id="e-save">${ico("save")} ${bi("সেভ", "Save")}</button></div>
    </div>
   </section>
   <section class="card flush cp-activity" aria-labelledby="e-activity-title">
     <div class="ch"><h3 id="e-activity-title">${bi("চেক এন্ট্রি", "Cheque activity")}</h3></div>
     <div class="cp-activity-controls">
       <div id="e-review-tools">
         <label class="cp-search"><span aria-hidden="true">${ico("search")}</span><input class="in" type="search" id="e-find" aria-label="${activitySearchLabel}" placeholder="${bi("চেক নং, A/C বা অঙ্ক", "Cheque no, A/C or amount")}" autocomplete="off"></label>
         <div class="chips cp-status" id="e-activity-filters" role="group" aria-label="${bi("স্ট্যাটাস ফিল্টার", "Status filter")}" aria-controls="e-list"></div>
         <select class="in cp-sel" id="e-period-sel" aria-label="${bi("এন্ট্রির সময়", "Activity period")}" aria-controls="e-list"><option value="today">${bi("আজ পোস্ট করা", "Posted today")}</option><option value="date">${bi("চেকের তারিখে", "By cheque date")}</option></select>
       </div>
     </div>
     <div id="e-list"></div>
     <div class="cp-activity-footer"><span class="mut sm" id="e-visible" role="status"></span><button type="button" class="btn sm cp-more" id="e-more" aria-controls="e-list" hidden>${bi("আরও দেখুন", "Show more")}</button></div>
   </section>
  </div>`;
  const posting = $(".cq-posting", v);
  const $e = id => $("#" + id, posting);
  let autoNo = "", remIdx = -1, flashId = "";
  const radios = g => $$("[role=radio]", g);
  const checkedOf = g => radios(g).find(b => b.getAttribute("aria-checked") === "true");
  const rove = g => { const on = checkedOf(g) || radios(g)[0]; radios(g).forEach(b => { b.tabIndex = b === on ? 0 : -1; }); return on; };
  const shake = el => { if (!el) return; el.classList.remove("cp-shake"); void el.offsetWidth; el.classList.add("cp-shake"); };
  const autoTag = () => $e("e-auto").classList.toggle("hide", !autoNo || $e("e-no").value !== autoNo);
  const noHint = code => { const last = lastCheque(code); $e("e-nohint").textContent = last ? bi(`শেষ এন্ট্রি: ${last.no} (${dmy(last.date)})`, `Last entry: ${last.no} (${dmy(last.date)})`) : bi("এই অ্যাকাউন্টে এখনো এন্ট্রি নেই", "No entries for this account yet"); };
  const setAutoNo = code => { const n = nextNo(code); autoNo = n === "" ? "" : String(n); $e("e-no").value = autoNo; noHint(code); autoTag(); };
  const ac = suggest($e("e-ac"), () => acItems(), it => {
    const a = it && accMap()[it.value]; 
    if (it) setAutoNo(it.value);
    sum(); drawRem(); flow();
  });
  const toac = suggest($e("e-toac"), () => acItems(true).filter(i => i.value !== ac.get()?.value), () => sum());
  const clearPhoto = photoPicker(v, st, { inp: "e-ph", cam: "e-ph-c", img: "e-phv", x: "e-phx" }, () => { $e("e-ocrw").classList.toggle("hide", !st.photo); $e("e-ocro").innerHTML = ""; $e("e-photo-state").textContent = st.photo ? bi("ছবি যুক্ত হয়েছে", "Attached") : bi("ঐচ্ছিক", "Optional"); });
  $e("e-camera").onclick = () => $e("e-ph-c").click();
  $e("e-gallery").onclick = () => $e("e-ph").click();
  $e("e-ocr").onclick = () => runOcr(st, $e("e-ocro"), val => { $e("e-no").value = val; $e("e-no").dispatchEvent(new Event("input")); }, val => { $e("e-amt").value = val; $e("e-amt").dispatchEvent(new Event("input")); });
  const purpKey = () => st.purpose ? purposeKey(st.purpose) : "";
  let clTok = 0, clT = 0;
  const setTaker = t => { $e("e-taker").value = t || ""; const g = $e("e-takers"); radios(g).forEach(c => { const on = c.classList.toggle("on", c.dataset.t === t); c.setAttribute("aria-checked", on); }); rove(g); draw(); flow(); };
  $$("#e-takers .chip", v).forEach(c => c.onclick = ev => { setTaker($e("e-taker").value === c.dataset.t ? "" : c.dataset.t); $e("e-err").textContent = ""; if (ev.detail && !matchMedia("(pointer:coarse)").matches) $e("e-rem").focus(); });
  function drawPurp() {
    if (!posting.isConnected) return;
    $e("e-purp").innerHTML = allPurposes().map(p => `<button class="chip" type="button" role="radio" data-p="${esc(p)}" aria-checked="false" tabindex="-1">${esc(p.split(" (")[0])}</button>`).join("");
    if ($e("e-pmg")) $e("e-pmg").onclick = () => purposeManage(() => { if (st.purpose && !allPurposes().includes(st.purpose)) st.purpose = ""; drawPurp(); });
    $$(".chip[data-p]", v).forEach(c => c.onclick = ev => { st.purpose = c.dataset.p; $e("e-err").textContent = ""; applyPurpose(); if (!ev.detail) return; if (purpKey() === "cash") $e("x-cash").scrollIntoView({ block: "nearest" }); else if (purpKey() === "own") $e("e-toac").focus(); else if (!matchMedia("(pointer:coarse)").matches) $e("e-rem").focus(); });
    $e("e-padd").onclick = () => askText("নতুন খাত (Purpose)", "খাতের নাম লিখুন (যেমন: Salary)", "", async n => {
      if (allPurposes(true).some(p => p.split(" (")[0].trim().toLowerCase() === n.split(" (")[0].trim().toLowerCase())) throw new Error("এই খাত আগেই আছে");
      await API.purposeAdd(n); PURP_X = [...allPurposes(), n]; if (!DEMO) localStorage.setItem("nb_purp_v2", JSON.stringify(PURP_X));
      st.purpose = n; drawPurp(); toast("✔ নতুন খাত যোগ হয়েছে");
    });
    applyPurpose();
  }
  function applyPurpose() {
    $$(".chip[data-p]", v).forEach(c => { const on = c.classList.toggle("on", c.dataset.p === st.purpose); c.setAttribute("aria-checked", on); });
    rove($e("e-purp"));
    const k = purpKey(); $e("x-cash").style.display = k === "cash" ? "" : "none"; $e("x-own").style.display = k === "own" ? "" : "none"; sum(); drawRem(); flow();
  }
  drawPurp(); loadPurposes().then(drawPurp);
  /* Cheque Posting (Cash Withdrawal) ↔ Cash Review "Total Bank" link */
  async function cashLink() {
    const el = $e("e-cashlink"), tok = ++clTok; if (!el) return;
    const code = ac.get()?.value, date = $e("e-date").value;
    if (purpKey() !== "cash" || !code || !date) { el.style.display = "none"; return; }
    const { src, ok } = await cashEff(date);
    if (tok !== clTok || !el.isConnected) return;
    const entered = cashAccSum(src, "bank_in")[code] || 0;
    const posted = S.cheques.filter(c => c.date === date && c.code === code && purposeKey(c.purpose) === "cash" && isLive(c)).reduce((q, c) => q + c.amount, 0), cur = chequeAmount($e("e-amt").value) || 0;
    el.style.display = ""; el.className = "s4 cbm";
    el.innerHTML = `<div class="cbm-h"><span>${ico("link")} Cash Review (${dmy(date)}) · Receipt › Bank · <b>${esc(code)}</b>: <b class="num">${src ? "৳ " + money0(entered) : ok ? bi("এখনো এন্ট্রি নেই", "no entry yet") : "—"}</b> · ${bi("চেক পোস্টিং", "Cheque Posting")}: <b class="num">৳ ${money0(posted)}</b>${cur ? ` <span class="mut xs">(+ ৳ ${money0(cur)} ${bi("এই চেক", "this cheque")})</span>` : ""}</span><a class="btn sm" href="#/cashchk" id="e-cashgo">${bi("ক্যাশ যাচাই", "Cash Review")}</a></div>`;
    $("#e-cashgo", el).onclick = () => sessionStorage.setItem("nabiad_cash_date", date);
  }
  function amtVal() { return expandAmt($e("e-amt").value); }
  function commitAmt() { const x = expandAmt($e("e-amt").value); if (x !== $e("e-amt").value) { $e("e-amt").value = x; sum(); } }
  function sum() { clearTimeout(clT); clT = setTimeout(cashLink, 350); draw(); }
  function draw() {
    const code = ac.get()?.value, no = chequeNumber($e("e-no").value), amt = chequeAmount(amtVal()), k = purpKey();
    $e("e-amthint").textContent = amt ? "৳ " + money(amt) : ""; const el = $e("e-sum");
    const nb = $e("e-nberr"), setErr = msg => { nb.hidden = !msg; if (nb.innerHTML !== msg) nb.innerHTML = msg; $e("e-no").setAttribute("aria-invalid", msg ? "true" : "false"); };
    if (!code) { el.style.display = "none"; setErr(""); return; }
    const a = accMap()[code], dup = no ? findDup(code, +no) : null, bk = no ? bookForLeaf(code, +no) : null, nobk = !!no && !dup && !bk;
    if (dup) { setErr(`⛔ <b>${no}</b> ${bi("আগেই এন্ট্রি আছে", "is already entered")} (${dmy(dup.date)}, ৳ ${money(dup.amount)}, ${esc(dup.status)})`); el.style.display = "none"; return; }
    if (nobk) { setErr(`⛔ ${bi("কোনো চেক বইয়ে নেই —", "Not in any cheque book —")} ` + (canAddBook() ? `<button type="button" class="cp-nblink" data-newbook>${bi("যোগ করুন", "register it")} ➜</button>` : bi("Admin-কে চেক বই যোগ করতে বলুন", "ask an admin to add the book"))); el.style.display = "none"; return; }
    setErr(""); el.style.display = ""; el.className = "s4 sumbox cp-tk";
    const date = $e("e-date").value, extra = k === "cash" ? $e("e-taker").value : k === "own" ? toac.get()?.value || "" : "", rem = $e("e-rem").value.trim();
    const words = amt ? takaWords(amt) : "", leaf = bk && bk.last != null ? bi(`পাতা ${no - bk.first + 1}/${bk.last - bk.first + 1}`, `Leaf ${no - bk.first + 1} of ${bk.last - bk.first + 1}`) : "";
    const pills = [validChequeDate(date) ? `${ico("clock")} ${dmy(date)}` : "", `<b>${esc((st.purpose || bi("খাত বাছুন", "Choose purpose")).split(" (")[0])}</b>`, extra ? esc(extra) : "", bk ? `${esc(bk.series || "")} ${leaf}`.trim() : "", rem ? `“${esc(rem.length > 46 ? rem.slice(0, 46) + "…" : rem)}”` : ""].filter(Boolean);
    el.innerHTML = `<div class="cp-tk-top"><span class="tag">${esc(code)}</span><b>${esc(a?.holder || "")}</b><span class="mut">${esc(a?.bank || "")}</span></div>
      <div class="cp-tk-main"><span class="cp-tk-no">${bi("চেক নং", "Cheque no")} <b>${no || "—"}</b></span><span class="big num">৳ ${amt ? money(amt) : "—"}</span></div>
      ${words ? `<div class="cp-tk-words">${esc(words)}</div>` : ""}
      <div class="cp-tk-meta">${pills.map(x => `<span>${x}</span>`).join("")}</div>`;
  }
  /* step indicator (follows focus + progress) */
  function flow() {
    const k = purpKey(), amt = chequeAmount(amtVal());
    const done = {
      "e-date": validChequeDate($e("e-date").value), "e-ac": !!ac.get(), "e-no": !!chequeNumber($e("e-no").value),
      "e-amt": k === "cancel" || amt > 0,
      "e-purp": !!st.purpose && (k !== "cash" || !!$e("e-taker").value) && (k !== "own" || !!toac.get()),
      "e-rem": $e("e-rem").value.trim() !== ""
    };
    const f = document.activeElement; let act = "";
    if (f && posting.contains(f)) act = f.id === "e-rem" ? "e-rem" : ["e-date", "e-ac", "e-no", "e-amt"].includes(f.id) ? f.id : f.closest("#e-purp,#e-takers,#x-cash,#x-own") ? "e-purp" : "";
    $$("#e-flow [data-step]", posting).forEach(b => { const id = b.dataset.step; b.classList.toggle("done", !!done[id]); b.classList.toggle("on", id === act); b.parentElement.classList.toggle("on", id === act); });
  }
  const focusPurpose = () => { const b = rove($e("e-purp")); (b || $e("e-rem")).focus(); };
  const afterPurpose = () => { const k = purpKey(); if (k === "cash") (rove($e("e-takers")) || $e("e-rem")).focus(); else if (k === "own") $e("e-toac").focus(); else $e("e-rem").focus(); };
  function radioNav(group, choose, advance) {
    group.addEventListener("keydown", e => {
      const items = radios(group), cur = items.indexOf(document.activeElement);
      if (cur < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
      const chk = items.indexOf(checkedOf(group)); let to = -1;
      if (e.key === "ArrowRight") to = chk >= 0 ? (chk + 1) % items.length : cur;
      else if (e.key === "ArrowLeft") to = chk >= 0 ? (chk - 1 + items.length) % items.length : cur;
      else if (e.key === "Home") to = 0; else if (e.key === "End") to = items.length - 1;
      else if (e.key === "Enter") { e.preventDefault(); if (chk < 0) { shake(group); $e("e-err").textContent = bi("← → চেপে বাছুন", "Use ← → to choose"); } else { $e("e-err").textContent = ""; advance(); } return; }
      else return;
      e.preventDefault(); $e("e-err").textContent = choose(items[to]) || ""; items[to].focus();
    });
  }
  radioNav($e("e-purp"), chip => { st.purpose = chip.dataset.p; applyPurpose(); }, afterPurpose);
  $e("e-purp").addEventListener("click", e => { const b = e.target.closest(".chip"); if (b) b.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); });
  radioNav($e("e-takers"), chip => { setTaker(chip.dataset.t); }, () => $e("e-rem").focus());
  rove($e("e-takers"));
  /* recent accounts + remark suggestions */
  function drawRecent() {
    const box = $e("e-recent-ac"), seen = new Set(), out = [];
    for (const c of [...S.cheques].sort((x, y) => (Date.parse(y.at) || 0) - (Date.parse(x.at) || 0))) {
      if (seen.has(c.code)) continue; seen.add(c.code);
      const a = accMap()[c.code]; if (a && a.status === "Active") out.push(a);
      if (out.length >= 5) break;
    }
    const html = out.length ? `<span class="cp-recent-l">${bi("সাম্প্রতিক", "Recent")}</span>` + out.map(a => `<button type="button" tabindex="-1" class="chip sm${ac.get()?.value === a.code ? " on" : ""}" data-ac="${esc(a.code)}" title="${esc([a.holder, a.bank].filter(Boolean).join(" · "))}">${esc(a.code)}</button>`).join("") : "";
    if (box.innerHTML !== html) box.innerHTML = html;
    box.classList.toggle("hide", !out.length);
  }
  $e("e-recent-ac").onmousedown = e => e.preventDefault();
  $e("e-recent-ac").onclick = e => {
    const b = e.target.closest("[data-ac]"); if (!b) return;
    const it = acItems().find(i => i.value === b.dataset.ac); if (!it) return;
    ac.set(it); drawRecent(); $e("e-ac").dispatchEvent(new CustomEvent("picked"));
  };
  function remPool() {
    const code = ac.get()?.value, k = purpKey(), map = new Map(), rows = [...S.cheques].sort((x, y) => (Date.parse(y.at) || 0) - (Date.parse(x.at) || 0)).slice(0, 800);
    rows.forEach((c, i) => {
      for (const text of [c.remarks, c.party].map(x => String(x || "").trim()).filter(Boolean)) {
        const key = text.toLowerCase(), cur = map.get(key) || { text, score: 0, at: i };
        cur.score += 1 + (code && c.code === code ? 3 : 0) + (k && purposeKey(c.purpose) === k ? 2 : 0); map.set(key, cur);
      }
    });
    return [...map.values()].sort((x, y) => y.score - x.score || x.at - y.at);
  }
  function drawRem() {
    const box = $e("e-remchips"), q = $e("e-rem").value.trim().toLowerCase();
    const list = remPool().filter(x => x.text.toLowerCase() !== q && (!q || x.text.toLowerCase().includes(q))).slice(0, 6);
    remIdx = Math.min(remIdx, list.length - 1);
    box.innerHTML = list.map((x, i) => `<button type="button" tabindex="-1" class="chip sm${i === remIdx ? " hl" : ""}" data-rem="${esc(x.text)}">${esc(x.text.length > 34 ? x.text.slice(0, 34) + "…" : x.text)}</button>`).join("");
    box.classList.toggle("hide", !list.length);
  }
  function applyRem(text) { $e("e-rem").value = text; remIdx = -1; drawRem(); draw(); flow(); }
  $e("e-remchips").onmousedown = e => e.preventDefault();
  $e("e-remchips").onclick = e => { const b = e.target.closest("[data-rem]"); if (b) { applyRem(b.dataset.rem); $e("e-rem").focus(); } };
  $e("e-rem").addEventListener("input", () => { remIdx = -1; drawRem(); draw(); flow(); });
  $e("e-rem").addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey) return;
    const chips = $$("[data-rem]", $e("e-remchips"));
    if (e.key === "ArrowDown" && chips.length) { e.preventDefault(); remIdx = (remIdx + 1) % chips.length; drawRem(); }
    else if (e.key === "ArrowUp" && chips.length) { e.preventDefault(); remIdx = remIdx <= 0 ? chips.length - 1 : remIdx - 1; drawRem(); }
    else if (e.key === "Enter") { e.preventDefault(); if (remIdx >= 0 && chips[remIdx]) applyRem(chips[remIdx].dataset.rem); else save(); }
    else if (e.key === "Escape" && remIdx >= 0) { e.preventDefault(); e.stopPropagation(); remIdx = -1; drawRem(); }
  });
  /* keyboard flow: Date → A/C → Cheque no → Amount → Purpose (← →) → Remarks → Enter saves, then back to Date */
  ["e-no", "e-amt"].forEach(i => $e(i).addEventListener("input", sum));
  $e("e-no").addEventListener("input", autoTag);
  $e("e-date").addEventListener("input", () => { draw(); flow(); });
  $e("e-date").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $e("e-ac").focus(); } });
  $e("e-ac").addEventListener("picked", () => { $e("e-no").focus(); $e("e-no").select(); });
  $e("e-no").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $e("e-amt").focus(); } });
  $e("e-amt").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); commitAmt(); focusPurpose(); } });
  $e("e-amt").addEventListener("blur", commitAmt);
  $e("e-toac").addEventListener("picked", () => $e("e-rem").focus());
  $e("e-date").addEventListener("change", () => { clearTimeout(clT); clT = setTimeout(cashLink, 100); });
  posting.addEventListener("input", flow); posting.addEventListener("change", flow);
  posting.addEventListener("focusin", flow); posting.addEventListener("focusout", () => setTimeout(flow, 0));
  posting.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); } });
  $e("e-flow").onclick = e => { const b = e.target.closest("[data-step]"); if (!b) return; if (b.dataset.step === "e-purp") focusPurpose(); else $e(b.dataset.step).focus(); };
  const onSlash = e => {
    if (!posting.isConnected || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".mback")) return;
    const t = document.activeElement; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    e.preventDefault(); $e("e-find").focus();
  };
  document.addEventListener("keydown", onSlash);
  /* animated numbers */
  const tween = (el, to, fmt) => {
    const from = Number(el.dataset.v ?? to); el.dataset.v = to; cancelAnimationFrame(+el.dataset.raf || 0);
    if (from === to || matchMedia("(prefers-reduced-motion:reduce)").matches) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), step = now => { const p = Math.min(1, (now - t0) / 380); el.textContent = fmt(p < 1 ? Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))) : to); if (p < 1) el.dataset.raf = requestAnimationFrame(step); };
    el.dataset.raf = requestAnimationFrame(step);
  };
  function clearAll(full) {
    $e("e-err").textContent = "";
    $e("e-attach").open = false;
    if (full || !$("#keep", v).checked) { ac.set(null); st.purpose = null; setTaker(""); $e("e-nohint").textContent = ""; }
    toac.set(null);
    if (ac.get()) setAutoNo(ac.get().value); else { autoNo = ""; $e("e-no").value = ""; autoTag(); }
    $e("e-amt").value = ""; $e("e-rem").value = ""; remIdx = -1; clearPhoto(); applyPurpose(); drawRecent(); flow();
  }
  let renderedActivity = "", renderedFilters = "";
  function list() {
    if (!posting.isConnected) return;
    const t = today(), byDate = activityMode === "date", date = $e("e-activity-date").value;
    const counts = new Map(), matches = chequeMatcher($e("e-find").value, accMap());
    const records = [];
    let liveTotal = 0, pendingTotal = 0;
    for (const c of S.cheques) {
      if (byDate && c.date !== date) continue;
      const { at, posted } = postInfo(c);
      if (!byDate && posted !== t) continue;
      if (isLive(c)) liveTotal += c.amount;
      if (c.status === "Pending") pendingTotal += c.amount;
      counts.set(c.status, (counts.get(c.status) || 0) + 1);
      records.push({c, at, posted});
    }
    const filtered = records.filter(({c}) => (!activityStatus || c.status === activityStatus) && matches(c));
    filtered.sort((a, b) => (b.at || 0) - (a.at || 0) || b.c.no - a.c.no);
    const visible = filtered.slice(0, activityLimit);
    tween($e("e-cnt"), records.length, String);
    tween($e("e-total"), liveTotal, n => "৳ " + money(n));
    tween($e("e-pending-total"), pendingTotal, n => "৳ " + money(n));
    const toolsVisible = records.length > 0 || !!activityStatus || $e("e-find").value !== "";
    $e("e-review-tools").hidden = false;
    $e("e-find").closest(".cp-search").hidden = $e("e-activity-filters").hidden = !toolsVisible;
    const filters = [["", records.length], ...STATUSES.filter(status => counts.has(status) || status === activityStatus).map(status => [status, counts.get(status) || 0])];
    const filtersHtml = filters.map(([status, count]) => `<button type="button" class="chip sm${status === activityStatus ? " on" : ""}" data-st="${esc(status)}" aria-pressed="${status === activityStatus}">${status ? esc(status) : bi("সব", "All")} <b>${count}</b></button>`).join("");
    if (filtersHtml !== renderedFilters) $e("e-activity-filters").innerHTML = renderedFilters = filtersHtml;
    $e("e-more").hidden = visible.length >= filtered.length;
    const countText = records.length ? bi(`${filtered.length}টির মধ্যে ${visible.length}টি দেখানো হয়েছে`, `Showing ${visible.length} of ${filtered.length} matches`) : "";
    if ($e("e-visible").textContent !== countText) $e("e-visible").textContent = countText;
    const html = visible.length ? `<div class="tw cards cp-activity-table"><table><thead><tr><th scope="col">A/C · ${bi("চেক", "Cheque")}</th><th scope="col" class="r">${bi("অঙ্ক", "Amount")}</th><th scope="col">${bi("স্ট্যাটাস", "Status")}</th><th scope="col">${bi("তারিখ ও অপারেটর", "Date & operator")}</th><th scope="col">${bi("অ্যাকশন","Action")}</th></tr></thead><tbody>
      ${visible.map(({c, posted}) => `<tr${c.id === flashId ? ' class="cp-new"' : ""}><td data-l=""><button type="button" class="cq-link" data-recent="${esc(c.id)}" data-activity-action="reference">${esc(acLabel(c.code))} · ${c.no}</button>${chqIcons(c)}<div class="mut sm">${esc([c.purpose?.split(" (")[0], c.party].filter(Boolean).join(" · "))}</div></td>
        <td class="r num"><strong>৳ ${money(c.amount)}</strong></td>
        <td><div class="stc">${stTag(c.status)}${statementBadge(c)}${pendTag(c)}</div></td>
        <td><div class="cp-row-date mut sm"><span>${byDate ? postedLabel : dateLabel} ${dmy(byDate ? posted : c.date) || "—"}</span><span>${esc(c.by || "—")}</span></div></td>
        <td><div class="cp-row-actions">
          <button type="button" class="iconbtn sm cpi pri" data-recent="${esc(c.id)}" data-activity-action="view" title="${bi("দেখুন","View")}" aria-label="${bi("দেখুন","View")}">${ico("eye")}</button>
          ${canEditChq(c) ? `<button type="button" class="iconbtn sm cpi am" data-recent="${esc(c.id)}" data-activity-action="edit" title="${bi("এডিট","Edit")}" aria-label="${bi("এডিট","Edit")}">${ico("edit")}</button>` : ""}
          ${canDeleteChq(c) ? `<button type="button" class="iconbtn sm cpi rd" data-recent="${esc(c.id)}" data-activity-action="delete" title="${bi("মুছুন","Delete")}" aria-label="${bi("মুছুন","Delete")}">${ico("trash")}</button>` : ""}
        </div></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty cp-empty"><strong>${records.length ? bi("ফিল্টারে কোনো চেক মেলেনি", "No cheques match these filters") : byDate ? bi("এই তারিখে কোনো চেক নেই", "No cheques for this date") : bi("আজ কোনো চেক পোস্ট হয়নি", "No cheques posted today")}</strong>${records.length ? `<button class="btn sm" type="button" id="e-reset-activity">${bi("ফিল্টার মুছুন", "Clear filters")}</button>` : ""}</div>`;
    if (html !== renderedActivity) {
      const listEl = $e("e-list"), focused = listEl.contains(document.activeElement) ? document.activeElement : null;
      listEl.innerHTML = renderedActivity = html;
      if (focused?.dataset.recent) {
        ($$("[data-recent]", listEl).find(btn => btn.dataset.recent === focused.dataset.recent && btn.dataset.activityAction === focused.dataset.activityAction) || $e("e-find")).focus({preventScroll: true});
      }
    }
  }
  function choosePurpose() {
    $e("e-err").textContent = bi("খাত বাছুন", "Choose a purpose.");
    shake($e("e-purp")); focusPurpose();
  }
  function resetActivity(mode) {
    activityMode = mode;
    if (mode === "today") $e("e-activity-date").value = today();
    resetActivityFilters();
    $e("e-period-sel").value = mode;
    list();
  }
  function resetActivityFilters() {
    activityStatus = "";
    activityLimit = activityPageSize;
    $e("e-find").value = "";
  }
  $e("e-period-sel").onchange = () => resetActivity($e("e-period-sel").value);
  $e("e-activity-date").onchange = () => {
    if (!validChequeDate($e("e-activity-date").value)) $e("e-activity-date").value = today();
    resetActivity("date");
  };
  const stepActivityDate = dir => {
    const d = $e("e-activity-date"), next = stepDay(d.value || today(), dir);
    if (!validChequeDate(next)) return;
    d.value = next; resetActivity("date");
  };
  $e("e-dprev").onclick = () => stepActivityDate(-1);
  $e("e-dnext").onclick = () => stepActivityDate(1);
  $e("e-nberr").onclick = e => {
    if (!e.target.closest("[data-newbook]")) return;
    const code = ac.get()?.value; if (!code) return;
    bookModal({ code, series: "", first: "", last: "", track: "", status: "Active", note: "" }, () => { sum(); $e("e-no").focus(); });
  };
  let findT = 0;
  $e("e-find").oninput = () => { activityLimit = activityPageSize; clearTimeout(findT); findT = setTimeout(list, 120); };
  $e("e-activity-filters").onclick = e => {
    const b = e.target.closest("[data-st]"); if (!b) return;
    activityStatus = activityStatus === b.dataset.st ? "" : b.dataset.st;
    activityLimit = activityPageSize;
    list();
  };
  $e("e-more").onclick = () => {
    const previous = activityLimit;
    activityLimit += activityPageSize;
    list();
    $$('[data-activity-action="reference"]', $e("e-list"))[previous]?.focus();
  };
  $e("e-list").onclick = event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    if (btn.id === "e-reset-activity") { resetActivityFilters(); list(); $e("e-find").focus(); return; }
    const row = S.cheques.find(c => c.id === btn.dataset.recent);
    if (!row) return;
    if (btn.dataset.activityAction === "edit") editChequeModal(row,list);
    else if (btn.dataset.activityAction === "delete") deleteChequeEntry(row,list);
    else chequeModal(row,list);
  };
  let busy = false;
  async function save() {
    if (busy) return; const err = $e("e-err"); err.textContent = ""; err.className = "hint rd"; commitAmt();
    const code = ac.get()?.value, no = chequeNumber($e("e-no").value), amount = chequeAmount(amtVal()), date = $e("e-date").value, k = purpKey();
    if (!code) return err.textContent = "A/C Code বাছুন", $e("e-ac").focus();
    if (!no) return err.textContent = bi("সঠিক চেক নম্বর দিন।", "Enter a valid cheque number."), $e("e-no").focus();
    if (!st.purpose) return choosePurpose();
    if (!validChequeDate(date)) return err.textContent = bi("সঠিক তারিখ দিন।", "Enter a valid cheque date."), $e("e-date").focus();
    if (k !== "cancel" && !(amount > 0)) return err.textContent = bi("সঠিক টাকার অঙ্ক দিন।", "Enter a valid amount greater than zero."), $e("e-amt").focus();
    if (k === "cancel" && $e("e-amt").value.trim() && amount !== 0) return err.textContent = bi("বাতিল পাতার অঙ্ক ০ দিন।", "Use a zero amount for a cancelled leaf."), $e("e-amt").focus();
    if (k === "cash" && !$e("e-taker").value) return err.textContent = bi("কে তুলেছে — বাছুন", "Select who withdrew"), $e("x-cash").scrollIntoView({ block: "nearest" });
    if (k === "own" && !toac.get()) return err.textContent = "কোন A/C তে জমা — বাছুন", $e("e-toac").focus();
    if (k === "own" && toac.get().value === code) return err.textContent = "From ও To একই A/C হতে পারে না";
    if (S.cheques.some(c => c.code === code && c.no === no)) return err.textContent = "এই চেক আগেই এন্ট্রি আছে";
    if (!bookForLeaf(code, no)) {
      err.textContent = noBookMsg(code, no) + (canAddBook() ? "" : bi(" Admin-কে চেক বই যোগ করতে বলুন।", " Ask an admin to add the book."));
      if (canAddBook() && ask(bi("এখনই নতুন চেক বই যোগ করবেন?", "Register a new cheque book now?"))) bookModal({ code, series: "", first: "", last: "", track: "", status: "Active", note: "" }, () => sum());
      return;
    }
    const diff = daysBetween(date, today());
    if ((diff > 7 || diff < 0) && !ask(bi(`তারিখ ${dmy(date)} — আজ থেকে ${Math.abs(diff)} দিন ${diff > 0 ? "আগের" : "পরের"}। ঠিক আছে?`, `Date ${dmy(date)} is ${Math.abs(diff)} day(s) ${diff > 0 ? "before" : "after"} today. Is that right?`))) return;
    if (amount >= 1000000 && !ask(bi(`৳ ${money(amount)} — অঙ্ক ঠিক আছে?`, `৳ ${money(amount)} — is the amount right?`))) return;
    const fields = { date, code, no, amount: k === "cancel" ? 0 : amount, purpose: st.purpose, taker: k === "cash" ? $e("e-taker").value : "", party: "", toac: k === "own" ? toac.get().value : "", remarks: $e("e-rem").value.trim() };
    const saveButton = $e("e-save"), clearButton = $e("e-clear");
    const saveLabel = saveButton.innerHTML;
    busy = true; saveButton.disabled = clearButton.disabled = true;
    saveButton.textContent = bi("সেভ হচ্ছে…", "Saving…");
    try {
      const id = crypto.randomUUID(); let photo = null, warn = "";
      if (st.photo) {
        if (!navigator.onLine && !DEMO) warn = " · ইন্টারনেট নেই, তাই ছবি সেভ হয়নি (পরে চেকের পাতা থেকে যোগ করুন)";
        else { try { const p = photoPath(id, code, no, date); await API.uploadPhoto(p, st.photo); photo = p; } catch (e) { if (!ask(bi("ছবি আপলোড হয়নি (", "Photo upload failed (") + (e.message || e) + bi(")।\nছবি ছাড়া চেক সেভ করবেন?", ").\nSave the cheque without a photo?"))) throw new Error(bi("ছবি আপলোড হয়নি — আবার চেষ্টা করুন", "Photo upload failed — try again")); warn = bi(" · ছবি সেভ হয়নি", " · photo not saved"); } }
      }
      const row = await API.addCheque({ id, photo, ...fields });
      if (!S.cheques.some(c => c.id === row.id)) S.cheques.push(derive(row));
      saveCache(); refreshBadges(); cashLink();
      if (warn) toast(warn.slice(3), /হয়নি/.test(warn) ? "err" : "ok"); toast(row.pending ? `✔ অফলাইনে জমা হয়েছে: ${code} · ${no} · ৳ ${money(row.amount)} — নেট এলে সিঙ্ক হবে` : `✔ সেভ হয়েছে: ${code} · ${no} · ৳ ${money(row.amount)}`);
      if (!posting.isConnected) return;
      flashId = row.id; clearAll(false); list(); setTimeout(() => { flashId = ""; }, 2800);
      saveButton.classList.add("cp-saved"); setTimeout(() => saveButton.classList.remove("cp-saved"), 1200);
      $e("e-date").focus();
    } catch (e) { err.textContent = e.message || String(e); toast(e.message || String(e), "err"); }
    finally { busy = false; saveButton.disabled = clearButton.disabled = false; saveButton.innerHTML = saveLabel; }
  }
  $e("e-save").onclick = save; $e("e-clear").onclick = () => { clearAll(true); $e("e-ac").focus(); };
  list();
  let refreshing = false;
  const poll = setInterval(async () => {
    if (document.hidden || refreshing || busy) return;
    refreshing = true;
    try { await quietReload(() => { list(); drawRecent(); }); } catch { } finally { refreshing = false; }
  }, 30000);
  drawRecent(); drawRem(); flow();
  return () => { clearInterval(poll); clearTimeout(clT); document.removeEventListener("keydown", onSlash); };
}

/* ---------- status update ---------- */
function statusModal(c, after, initialDate = today(), initialStatus = c.status) {
  const events = c.events || [];
  const canEditEntry = canEditChq(c), canDeleteEntry = canDeleteChq(c);
  const reasonLabels = [
    bi("অপর্যাপ্ত তহবিল", "Insufficient funds"),
    bi("স্বাক্ষর মেলেনি", "Signature differs"),
    bi("তারিখে সমস্যা", "Date issue"),
    bi("কথায় ও অঙ্কে অমিল", "Amount mismatch")
  ];
  modal(`<h2>${esc(acLabel(c.code))} · ${c.no}</h2><div class="cq-meta"><strong class="num">৳ ${money(c.amount)}</strong> ${stTag(c.status)} <span class="mut">${dmy(c.date)} · ${esc(c.purpose.split(" (")[0])}</span></div>
    <form id="cq-status-form">
      <div class="cq-status-fields"><div><label class="f" for="m-st">${bi("নতুন স্ট্যাটাস", "New status")}</label><select class="in" id="m-st">${STATUSES.map(s => `<option ${s === initialStatus ? "selected" : ""}>${s}</option>`).join("")}</select></div>
      <div><label class="f" for="m-d">${bi("স্ট্যাটাসের তারিখ", "Status date")}</label><input class="in" type="date" id="m-d" value="${esc(initialDate)}" max="${today()}" aria-describedby="m-err" required></div></div>
      <label class="f" for="m-r">${bi("মন্তব্য (ঐচ্ছিক)", "Remarks (optional)")}</label><input class="in" id="m-r">
      <div class="chips cq-reasons" id="cq-reasons" hidden>${reasonLabels.map((label, i) => `<button class="chip" type="button" data-reason="${i}">${esc(label)}</button>`).join("")}</div>
      <div class="hint rd" id="m-err" role="alert"></div>
    </form>
    ${canEditEntry || canDeleteEntry ? `<div class="cq-events">
      <div class="chips" role="group" aria-label="${bi("চেক এন্ট্রির কাজ", "Cheque entry actions")}">
        ${canEditEntry ? `<button class="btn" id="m-edit-entry" type="button">${bi("চেক এডিট", "Edit cheque")}</button>` : ""}
        ${canDeleteEntry ? `<button class="btn bad" id="m-delete-entry" type="button"${events.length ? ' disabled aria-describedby="m-delete-note"' : ""}>${bi("চেক মুছুন", "Delete cheque")}</button>` : ""}
      </div>
      ${canDeleteEntry && events.length ? `<p class="mut sm" id="m-delete-note">${bi("স্ট্যাটাস ইতিহাস থাকা চেক মুছতে পারবেন না। ভুল এন্ট্রি সংশোধনে Cancelled স্ট্যাটাস দিন।", "This cheque has status history. Set the status to Cancelled to correct a mistaken entry.")}</p>` : ""}
    </div>` : ""}
    ${events.length ? `<details class="cq-events"><summary>${bi("স্ট্যাটাসের ইতিহাস", "Status history")} · ${events.length}</summary><ul>${events.slice().reverse().map(e => `<li><strong>${esc(e.status)}</strong> · ${dmy(e.date)}${e.by ? " · " + esc(e.by) : ""}${e.remarks ? `<div class="mut">${esc(e.remarks)}</div>` : ""}</li>`).join("")}</ul></details>` : ""}
    <div class="modal-actions"><button class="btn" type="button" id="m-x">${bi("বাতিল", "Cancel")}</button><button class="btn pri" type="submit" form="cq-status-form" id="m-ok">${bi("সেভ", "Save")}</button></div>`, (root, close) => {
    const form = $("#cq-status-form", root), select = $("#m-st", root), date = $("#m-d", root);
    const remarks = $("#m-r", root), reasons = $("#cq-reasons", root), error = $("#m-err", root);
    const save = $("#m-ok", root), cancel = $("#m-x", root);
    const editEntry = $("#m-edit-entry", root), deleteEntry = $("#m-delete-entry", root);
    const controls = [save, cancel, editEntry, deleteEntry].filter(button => button && !button.disabled);
    const setBusy = busy => controls.forEach(button => { button.disabled = busy; });
    if (editEntry) editEntry.onclick = () => {
      if (save.disabled) return;
      if (!canEditChq(c)) { error.textContent = chequeEditDenied(); return; }
      close();
      editChequeModal(c, after);
    };
    if (deleteEntry && !deleteEntry.disabled) deleteEntry.onclick = async () => {
      if (save.disabled) return;
      setBusy(true);
      try { await deleteChequeEntry(c, () => { close(); after?.(); }); }
      finally { setBusy(false); }
    };
    const showReasons = () => { reasons.hidden = select.value !== "Bounced"; };
    showReasons(); select.onchange = showReasons;
    $$("[data-reason]", reasons).forEach(btn => btn.onclick = () => {
      const reason = reasonLabels[Number(btn.dataset.reason)];
      if (!remarks.value.includes(reason)) remarks.value = [remarks.value.trim(), reason].filter(Boolean).join(" · ");
      remarks.focus();
    });
    cancel.onclick = close;
    form.onsubmit = async e => {
      e.preventDefault();
      if (save.disabled) return;
      error.textContent = "";
      setBusy(true);
      try {
        const updated = await setStatus(c, select.value, date.value, remarks.value.trim());
        toast(`✔ ${updated.code} · ${updated.no} → ${updated.status}`);
        close();
        after?.();
      } catch (err) { error.textContent = err.message || String(err); }
      finally { setBusy(false); }
    };
  });
}
/* v6.138: Cheque Status — smart queue (live filters, age buckets, keyboard, bulk clear, inline timeline) */
function tweenNum(el, to, fmt) {
  const from = Number(el.dataset.v ?? to); el.dataset.v = to; cancelAnimationFrame(+el.dataset.raf || 0);
  if (from === to || matchMedia("(prefers-reduced-motion:reduce)").matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), step = now => { const p = Math.min(1, (now - t0) / 380); el.textContent = fmt(p < 1 ? Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))) : to); if (p < 1) el.dataset.raf = requestAnimationFrame(step); };
  el.dataset.raf = requestAnimationFrame(step);
}
async function vStatus(v) {
  const alertDays = CFG.PENDING_ALERT_DAYS ?? 3, canEdit = moduleCan("cheque", "edit");
  const filters = [
    ["pending", bi("অপেক্ষমাণ", "Pending"), bi("ব্যাংকে ক্লিয়ারের অপেক্ষায়", "Waiting for the bank to clear"), "clock", c => c.status === "Pending"],
    ["older", bi("পুরনো অপেক্ষমাণ", "Older pending"), bi(`${alertDays} দিনের বেশি পুরনো`, `Pending for more than ${alertDays} days`), "bell", (c, t) => c.status === "Pending" && daysBetween(c.date, t) > alertDays],
    ["review", bi("ফেরত / স্থগিত", "Bounced / stopped"), bi("ফেরত বা স্থগিত — ব্যবস্থা দরকার", "Needs follow-up"), "flag", c => c.status === "Bounced" || c.status === "Stopped"],
    ["all", bi("সব চেক", "All cheques"), bi("রেকর্ডে থাকা সব চেক", "Every cheque on record"), "list", () => true]
  ];
  const buckets = [["", bi("সব বয়স", "Any age")], ["0", bi(`≤ ${alertDays} দিন`, `≤ ${alertDays} days`)], ["1", bi("৪–৭ দিন", "4–7 days")], ["2", bi("৮–১৫ দিন", "8–15 days")], ["3", bi("১৫+ দিন", "15+ days")]];
  const bucketOf = d => d <= alertDays ? "0" : d <= 7 ? "1" : d <= 15 ? "2" : "3";
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem("nabiad_status_view") || "{}"); } catch { }
  let mode = filters.some(f => f[0] === saved.mode) ? saved.mode : "pending", page = 0, ageF = saved.age || "", acF = "", grp = ["bank", "ac", "day"].includes(saved.grp) ? saved.grp : saved.group ? "day" : "", dateBy = ["year", "month", "week"].includes(saved.dateBy) ? saved.dateBy : ["year", "month", "week"].includes(saved.grp) ? saved.grp : "", activeId = "", bulkBusy = false, lastQueue = [];
  const sel = new Set(), open = new Set();
  v.innerHTML = head("চেক স্ট্যাটাস", `<button class="btn" type="button" id="s-xl">${ico("dl")} ${bi("এক্সেল", "Excel")}</button>${moduleCan("cheque", "entry") ? `<a class="btn" href="#/entry">${ico("plus")} ${bi("চেক পোস্টিং", "Cheque Posting")}</a>` : ""}<a class="btn" href="#/cheques">${ico("list")} ${bi("চেক তালিকা", "Register")}</a>`) + `
    <section class="card cq-tools cq-workspace" aria-label="${bi("চেক স্ট্যাটাস তালিকা", "Cheque status queue")}">
      <div class="cq-filters" role="group" aria-label="${bi("স্ট্যাটাস ফিল্টার", "Status filters")}">${filters.map(([id, label, desc, ic]) => `<button type="button" class="btn" data-cq-filter="${id}" aria-pressed="false" aria-controls="s-list"><span class="cq-tl-t"><i>${ico(ic)}</i>${label}</span><strong class="num"></strong><small class="num"></small><em>${desc}</em></button>`).join("")}</div>
      <div class="cq-pulse" id="s-pulse"></div>
      <div class="cq-queue-controls">
        <div><label class="f" for="s-ac">${bi("অ্যাকাউন্ট", "Account")}</label><select class="in" id="s-ac"></select></div>
        <div><label class="f" for="s-sort">${bi("সাজানোর ক্রম", "Sort by")}</label><select class="in" id="s-sort"><option value="">${bi("তালিকার ডিফল্ট ক্রম", "Queue default")}</option><option value="old">${bi("পুরনো চেক আগে", "Oldest cheque first")}</option><option value="new">${bi("নতুন চেক আগে", "Newest cheque first")}</option><option value="amount">${bi("বেশি অঙ্ক আগে", "Highest amount first")}</option></select></div>
        <div class="cq-grp-s"><label class="f" for="s-group">${bi("গ্রুপ করুন", "Group by")}</label><select class="in" id="s-group"><option value="">${bi("গ্রুপ ছাড়া", "No grouping")}</option><option value="bank">${bi("ব্যাংকের নাম", "Bank name")}</option><option value="ac">${bi("অ্যাকাউন্টের নাম", "Account name")}</option><option value="day">${bi("চেকের তারিখ", "Cheque date")}</option></select></div>
        <div class="cq-grp-s"><label class="f" for="s-dateby">${bi("তারিখ অনুযায়ী", "Date by")}</label><select class="in" id="s-dateby"><option value="">—</option><option value="year">${bi("বছর", "Year")}</option><option value="month">${bi("মাস", "Month")}</option><option value="week">${bi("সপ্তাহ", "Week")}</option></select></div>
        <div class="cq-clear"><button type="button" class="btn sm" id="s-clearall" disabled>${bi("সব মুছুন", "Clear all")}</button></div>
      </div>
      <div class="cq-chiprow"><div class="chips" id="s-age" role="group" aria-label="${bi("চেকের বয়স", "Cheque age")}"></div></div>
    </section>
    <div class="cq-queue-head">
      <div><h2 class="cq-queue-title" id="s-title"></h2><p id="s-info" class="cq-info mut sm" role="status"></p></div>
      <div class="cq-head-r"><div class="cq-qsearch"><div class="cq-qw"><span aria-hidden="true">${ico("search")}</span><input class="in" id="s-q" type="search" autocomplete="off" aria-label="${bi("চেক খুঁজুন", "Search cheques")}" placeholder="${bi("চেক নং, A/C বা অঙ্ক", "Cheque no, A/C or amount")}"><kbd aria-hidden="true">/</kbd></div></div><label class="cq-selall" id="s-allw" hidden><input type="checkbox" id="s-all"> <span id="s-alll"></span></label>
      <div class="cq-action-date"><label class="f" for="s-d">${bi("আপডেটের তারিখ", "Update date")}</label><input class="in" type="date" id="s-d" value="${today()}" max="${today()}" required></div></div>
    </div>
    <div id="s-list" class="cq-list" role="region" aria-labelledby="s-title"></div>
    <div class="cq-keys" aria-hidden="true"><span><kbd>J</kbd><kbd>K</kbd> ${bi("ওঠানামা", "move")}</span><span><kbd>C</kbd> ${bi("ক্লিয়ার", "clear")}</span><span><kbd>S</kbd> ${bi("স্ট্যাটাস", "status")}</span><span><kbd>X</kbd> ${bi("বাছাই", "select")}</span><span><kbd>E</kbd> ${bi("বিস্তারিত", "details")}</span><span><kbd>/</kbd> ${bi("খুঁজুন", "search")}</span></div>
    <div class="cq-pager" id="s-pager" hidden><button class="btn" type="button" id="s-prev">‹ ${bi("আগের", "Previous")}</button><span class="mut sm" id="s-page"></span><button class="btn" type="button" id="s-next">${bi("পরের", "Next")} ›</button></div>
    <div class="cq-bulk" id="s-bulk" hidden role="region" aria-label="${bi("বাছাই করা চেক", "Selected cheques")}"><div><strong id="s-bn" class="num"></strong><span class="mut sm" id="s-bt"></span></div><div class="cq-bulk-a"><button type="button" class="btn" id="s-bx">${bi("বাতিল", "Deselect")}</button><button type="button" class="btn ok" id="s-bc">${ico("check")} ${bi("সব ক্লিয়ার", "Clear All")}</button></div></div>`;
  const q = $("#s-q", v), date = $("#s-d", v), list = $("#s-list", v), info = $("#s-info", v);
  const pager = $("#s-pager", v), prev = $("#s-prev", v), next = $("#s-next", v), sort = $("#s-sort", v), title = $("#s-title", v);
  const acSel = $("#s-ac", v), ageBox = $("#s-age", v), tiles = $$("[data-cq-filter]", v), pageSize = 40;
  sort.value = saved.sort || ""; $("#s-group", v).value = grp; $("#s-dateby", v).value = dateBy;
  let lastHtml = "", lastAc = "", lastAge = "";
  const persist = () => { try { sessionStorage.setItem("nabiad_status_view", JSON.stringify({ mode, age: ageF, grp, dateBy, sort: sort.value })); } catch { } };
  const refOf = c => `${acLabel(c.code)} · ${c.no}`;
  function draw() {
    if (!list.isConnected) return;
    const t = today(), accounts = accMap(), matches = chequeMatcher(q.value, accounts), base = [];
    const totals = filters.map(() => ({ count: 0, amount: 0 }));
    let oldest = null, largest = null, clearedN = 0, clearedAmt = 0;
    for (const c of S.cheques) {
      if (c.status === "Pending") { if (!oldest || c.date < oldest.date) oldest = c; if (!largest || c.amount > largest.amount) largest = c; }
      if (c.status === "Cleared" && c.sdate === t) { clearedN++; clearedAmt += c.amount; }
      if (!matches(c)) continue;
      for (const [i, f] of filters.entries()) {
        if (!f[4](c, t)) continue;
        totals[i].count++; totals[i].amount += c.amount;
        if (f[0] === mode) base.push(c);
      }
    }
    const showAge = mode === "pending" || mode === "older";
    if (acF && !base.some(c => c.code === acF)) acF = "";
    const inAge = c => !showAge || !ageF || bucketOf(daysBetween(c.date, t)) === ageF;
    const queue = base.filter(c => (!acF || c.code === acF) && inAge(c));
    tiles.forEach((btn, i) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.cqFilter === mode));
      tweenNum($("strong", btn), totals[i].count, String);
      $("small", btn).textContent = "৳ " + money(totals[i].amount);
    });
    /* pulse insights */
    const ageOld = oldest ? daysBetween(oldest.date, t) : 0;
    const pulse = [
      oldest ? `<button type="button" class="cq-p warn" data-act="oldest" data-id="${esc(oldest.id)}"><span>${bi("সবচেয়ে পুরনো অপেক্ষমাণ", "Oldest pending")}</span><b>${esc(refOf(oldest))}</b><em>${bi(`${ageOld} দিন · ৳ ${money(oldest.amount)}`, `${ageOld} day(s) · ৳ ${money(oldest.amount)}`)}</em></button>` : `<div class="cq-p ok"><span>${bi("সবচেয়ে পুরনো অপেক্ষমাণ", "Oldest pending")}</span><b>${bi("কোনো অপেক্ষমাণ চেক নেই", "Nothing pending")}</b><em>${bi("সব হালনাগাদ ✓", "All caught up ✓")}</em></div>`,
      largest ? `<button type="button" class="cq-p" data-act="largest" data-id="${esc(largest.id)}"><span>${bi("সবচেয়ে বড় অপেক্ষমাণ অঙ্ক", "Largest pending amount")}</span><b class="num">৳ ${money(largest.amount)}</b><em>${esc(refOf(largest))}</em></button>` : "",
      `<div class="cq-p ok"><span>${bi("আজ ক্লিয়ার হয়েছে", "Cleared today")}</span><b class="num">${clearedN}</b><em class="num">৳ ${money(clearedAmt)}</em></div>`
    ].join("");
    if ($("#s-pulse", v).innerHTML !== pulse) $("#s-pulse", v).innerHTML = pulse;
    /* A/C + age facets */
    const acCount = new Map(); base.filter(inAge).forEach(c => acCount.set(c.code, (acCount.get(c.code) || 0) + 1));
    const acHtml = `<option value="">${bi("সব অ্যাকাউন্ট", "All accounts")} (${[...acCount.values()].reduce((a, b) => a + b, 0)})</option>` + [...acCount].sort((a, b) => b[1] - a[1]).map(([code, n]) => `<option value="${esc(code)}">${esc(acLabel(code))} (${n})</option>`).join("");
    if (acHtml !== lastAc) acSel.innerHTML = lastAc = acHtml; acSel.value = acF;
    const ageCount = {}; base.filter(c => !acF || c.code === acF).forEach(c => { const b = bucketOf(daysBetween(c.date, t)); ageCount[b] = (ageCount[b] || 0) + 1; });
    const ageOn = showAge && base.length > 0, ageHtml = ageOn ? buckets.map(([id, label]) => `<button type="button" class="chip sm${id === ageF ? " on" : ""}" data-age="${id}" aria-pressed="${id === ageF}">${label} <b>${id ? ageCount[id] || 0 : Object.values(ageCount).reduce((a, b) => a + b, 0)}</b></button>`).join("") : "";
    if (ageHtml !== lastAge) ageBox.innerHTML = lastAge = ageHtml; ageBox.hidden = !ageOn;
    const order = sort.value;
    queue.sort((a, b) => {
      if (order === "amount") return b.amount - a.amount || b.date.localeCompare(a.date);
      if (order === "old" || (!order && (mode === "pending" || mode === "older"))) return a.date.localeCompare(b.date) || a.no - b.no;
      if (order === "new") return b.date.localeCompare(a.date) || b.no - a.no;
      return (b.sdate || b.date).localeCompare(a.sdate || a.date) || b.no - a.no;
    });
    const desc = !(order === "old" || (!order && (mode === "pending" || mode === "older")));
    const dKey = c => dateBy === "year" ? c.date.slice(0, 4) : dateBy === "month" ? c.date.slice(0, 7) : dateBy === "week" ? pbWeek(c.date)[0] : c.date;
    const MN = [bi("জানুয়ারি", "January"), bi("ফেব্রুয়ারি", "February"), bi("মার্চ", "March"), bi("এপ্রিল", "April"), bi("মে", "May"), bi("জুন", "June"), bi("জুলাই", "July"), bi("আগস্ট", "August"), bi("সেপ্টেম্বর", "September"), bi("অক্টোবর", "October"), bi("নভেম্বর", "November"), bi("ডিসেম্বর", "December")];
    const levels = [];
    if (grp === "bank" || grp === "ac") levels.push({ key: c => grp === "bank" ? (accounts[c.code]?.bank || "—") : c.code, label: (k, c) => grp === "ac" ? acLabel(c.code) : k, desc: false });
    if (grp === "day" || dateBy) levels.push({ key: dKey, desc, label: k => dateBy === "month" ? `${MN[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : dateBy === "week" ? `${dmy(k)} – ${dmy(pbWeek(k)[1])}` : dateBy === "year" ? k : dmy(k) });
    const gk = new Map(), gagg = new Map();
    if (levels.length) {
      for (const c of queue) {
        let pre = ""; const raw = levels.map(L => L.key(c)), comp = raw.map(k => pre = pre + "\u0001" + k);
        gk.set(c, { raw, comp });
        for (const k of comp) { const o = gagg.get(k) || { n: 0, amt: 0 }; o.n++; o.amt += c.amount; gagg.set(k, o); }
      }
      queue.sort((a, b) => { const x = gk.get(a).raw, y = gk.get(b).raw; for (let i = 0; i < levels.length; i++) if (x[i] !== y[i]) return levels[i].desc ? y[i].localeCompare(x[i]) : x[i].localeCompare(y[i]); return 0; });
    }
    lastQueue = queue;
    const pages = Math.max(1, Math.ceil(queue.length / pageSize));
    page = Math.min(page, pages - 1);
    const start = page * pageSize, end = Math.min(start + pageSize, queue.length), visible = queue.slice(start, end);
    const nAct = [q.value.trim(), acF, ageF, sort.value, grp, dateBy].filter(Boolean).length;
    clearAll.disabled = !nAct; clearAll.textContent = bi("সব মুছুন", "Clear all") + (nAct ? ` (${nAct})` : "");
    title.textContent = filters.find(f => f[0] === mode)[1];
    info.textContent = queue.length ? bi(`${queue.length}টির মধ্যে ${start + 1}–${end} · চেকের মোট অঙ্ক ৳ ${money(sumAmt(queue))}`, `${start + 1}–${end} of ${queue.length} · Face value ৳ ${money(sumAmt(queue))}`) : bi("০ চেক", "0 cheques");
    pager.hidden = pages <= 1; prev.disabled = page === 0; next.disabled = page + 1 >= pages;
    $("#s-page", pager).textContent = `${page + 1} / ${pages}`;
    const selectable = c => canEdit && c.status === "Pending" && !c.pending;
    for (const id of [...sel]) { const c = S.cheques.find(r => r.id === id); if (!c || !selectable(c)) sel.delete(id); }
    const pageSel = visible.filter(selectable);
    $("#s-allw", v).hidden = !pageSel.length;
    $("#s-all", v).checked = pageSel.length > 0 && pageSel.every(c => sel.has(c.id));
    $("#s-alll", v).textContent = bi(`পাতার সব বাছুন (${pageSel.length})`, `Select all on page (${pageSel.length})`);
    if (activeId && !visible.some(c => c.id === activeId)) activeId = "";
    const card = c => {
      const age = daysBetween(c.date, t), isPend = c.status === "Pending", old = isPend && age > alertDays, rev = c.status === "Bounced" || c.status === "Stopped";
      const a = accounts[c.code], can = selectable(c), on = sel.has(c.id), isOpen = open.has(c.id), lvl = age <= alertDays ? "ok" : age <= alertDays * 3 ? "warn" : "bad";
      const evs = [...(c.events || [])].sort((x, y) => (x.date || "").localeCompare(y.date || ""));
      const at = Date.parse(c.at), posted = Number.isFinite(at) ? iso(new Date(at)) : "";
      const book = bookForLeaf(c.code, c.no);
      const detail = isOpen ? `<div class="cq-xd"><ol class="cq-tl"><li><b>${bi("পোস্ট হয়েছে", "Posted")}</b> ${posted ? dmy(posted) : "—"} · ${esc(c.by || "—")}</li>${evs.map(e => `<li><b>${esc(e.status)}</b> ${dmy(e.date)}${e.by ? " · " + esc(e.by) : ""}${e.remarks ? ` <span class="mut">— ${esc(e.remarks)}</span>` : ""}</li>`).join("")}</ol>
        <dl class="cq-facts">${c.taker ? `<div><dt>${bi("তুলেছেন", "Withdrawn by")}</dt><dd>${esc(c.taker)}</dd></div>` : ""}${c.toac ? `<div><dt>${bi("জমা A/C", "To A/C")}</dt><dd>${esc(c.toac)}</dd></div>` : ""}${c.remarks ? `<div><dt>${bi("মন্তব্য", "Remarks")}</dt><dd>${esc(c.remarks)}</dd></div>` : ""}${book ? `<div><dt>${bi("চেক বই", "Cheque book")}</dt><dd>${esc(book.series || "")} ${book.first}–${book.last ?? "…"}</dd></div>` : ""}${a?.acno ? `<div><dt>${bi("অ্যাকাউন্ট নং", "Account no")}</dt><dd class="num">${esc(a.acno)}</dd></div>` : ""}</dl></div>` : "";
      return `<article class="card cq-item${can ? " has-sel" : ""}${on ? " sel" : ""}${c.id === activeId ? " act" : ""}" data-id="${esc(c.id)}" ${old ? 'data-priority="older"' : rev ? 'data-priority="review"' : ""}>
        ${can ? `<label class="cqs-chk"><input type="checkbox" data-act="sel" data-id="${esc(c.id)}" data-k="sel:${esc(c.id)}" ${on ? "checked" : ""} aria-label="${bi("বাছুন", "Select")} ${esc(refOf(c))}"></label>` : ""}
        <div class="cq-ref"><button type="button" class="cq-link" data-act="open" data-id="${esc(c.id)}" data-k="open:${esc(c.id)}">${esc(refOf(c))}</button>
        <div class="mut sm">${esc([a?.holder, a?.bank].filter(Boolean).join(" · "))}</div>
        <div class="mut sm">${bi("চেকের তারিখ", "Cheque date")} ${dmy(c.date)}</div>
        <div class="cq-purpose sm">${esc(c.purpose.split(" (")[0])}${c.party || c.remarks ? " · " + esc(c.party || c.remarks) : ""}</div>
        </div><div class="cq-value"><strong class="num">৳ ${money(c.amount)}</strong>
        <div class="cq-state">${stTag(c.status)}${statementBadge(c)}${pendTag(c)}${old ? `<span class="cq-aged">${bi(`${age} দিন অপেক্ষমাণ`, `Pending ${age} days`)}</span>` : ""}${c.sdate ? `<span class="mut sm">${bi("স্ট্যাটাসের তারিখ", "Status date")} ${dmy(c.sdate)}</span>` : ""}</div>
        ${isPend ? `<div class="cqs-age ${lvl}" title="${bi(`${age} দিন আগের চেক`, `${age} day(s) old`)}"><i style="width:${Math.min(100, Math.max(6, Math.round(age / (alertDays * 4) * 100)))}%"></i></div>` : ""}</div>
        <div class="cq-actions">${isPend ? `<button class="btn ok" type="button" data-act="clear" data-id="${esc(c.id)}" data-k="clear:${esc(c.id)}">${bi("ক্লিয়ার করুন", "Mark cleared")}</button>` : ""}<button class="btn" type="button" data-act="status" data-id="${esc(c.id)}" data-k="status:${esc(c.id)}">${bi("স্ট্যাটাস বদলান", "Update status")}</button><button class="btn ghost sm cq-xbtn" type="button" data-act="xd" data-id="${esc(c.id)}" data-k="xd:${esc(c.id)}" aria-expanded="${isOpen}">${isOpen ? bi("লুকান", "Hide details") : bi("বিস্তারিত", "Details")} <i>${ico("chev")}</i></button></div>
        ${detail}</article>`;
    };
    let html = "";
    if (visible.length) {
      let last = [];
      for (const c of visible) {
        const g = gk.get(c);
        if (g) {
          const from = levels.findIndex((_, i) => last[i] !== g.comp[i]);
          if (from >= 0) for (let i = from; i < levels.length; i++) { last[i] = g.comp[i]; const t = gagg.get(g.comp[i]); html += `<div class="cq-grp${i > 0 ? " l2" : ""}"><b>${esc(levels[i].label(g.raw[i], c))}</b><span>${bi(`${t.n}টি চেক`, `${t.n} cheque(s)`)} · ৳ ${money(t.amt)}</span></div>`; }
        }
        html += card(c);
      }
    } else html = `<div class="card empty cp-empty"><strong>${q.value.trim() || acF || ageF ? bi("ফিল্টারে কোনো চেক মেলেনি", "No cheques match these filters") : mode === "pending" ? bi("সব চেক হালনাগাদ ✓ — কোনো অপেক্ষমাণ চেক নেই", "All caught up ✓ — no pending cheques") : bi("এই তালিকায় কোনো চেক নেই", "No cheques in this queue")}</strong>${q.value.trim() || acF || ageF ? `<button type="button" class="btn sm" id="s-reset-q">${bi("ফিল্টার মুছুন", "Clear filters")}</button>` : mode === "pending" ? `<button type="button" class="btn sm" data-cq-go="all">${bi("সব দেখুন", "View All")}</button>` : ""}</div>`;
    if (html !== lastHtml) {
      const f = document.activeElement, key = list.contains(f) ? f.dataset.k : "";
      list.innerHTML = lastHtml = html;
      if (key) $(`[data-k="${key}"]`, list)?.focus({ preventScroll: true });
    }
    /* bulk bar */
    const rows = [...sel].map(id => S.cheques.find(r => r.id === id)).filter(Boolean);
    $("#s-bulk", v).hidden = !rows.length;
    $("#s-bn", v).textContent = bi(`${rows.length}টি বাছাই`, `${rows.length} selected`);
    $("#s-bt", v).textContent = " · ৳ " + money(sumAmt(rows));
    persist();
  }
  const resetPage = () => { page = 0; draw(); };
  tiles.forEach(btn => btn.onclick = () => { mode = btn.dataset.cqFilter; ageF = ""; acF = ""; sel.clear(); resetPage(); });
  const clearAll = $("#s-clearall", v);
  clearAll.onclick = () => { q.value = ""; acF = ""; ageF = ""; sort.value = ""; grp = dateBy = ""; $("#s-group", v).value = ""; $("#s-dateby", v).value = ""; sel.clear(); resetPage(); q.focus(); };
  let qT = 0; q.oninput = () => { clearTimeout(qT); qT = setTimeout(resetPage, 120); }; sort.onchange = resetPage;
  acSel.onchange = () => { acF = acSel.value; resetPage(); };
  ageBox.onclick = e => { const b = e.target.closest("[data-age]"); if (!b) return; ageF = ageF === b.dataset.age ? "" : b.dataset.age; resetPage(); };
  $("#s-group", v).onchange = e => { grp = e.target.value; page = 0; persist(); draw(); };
  $("#s-dateby", v).onchange = e => { dateBy = e.target.value; page = 0; persist(); draw(); };
  const changePage = delta => { page += delta; draw(); info.scrollIntoView({ block: "nearest" }); };
  prev.onclick = () => changePage(-1); next.onclick = () => changePage(1);
  $("#s-all", v).onchange = e => { const on = e.target.checked; lastQueue.slice(page * pageSize, page * pageSize + pageSize).filter(c => canEdit && c.status === "Pending" && !c.pending).forEach(c => on ? sel.add(c.id) : sel.delete(c.id)); draw(); };
  $("#s-bx", v).onclick = () => { sel.clear(); draw(); };
  $("#s-xl", v).onclick = () => lastQueue.length ? exportXlsx({ Cheques: [CHQ_HEAD, ...lastQueue.map(chqRow)] }, `cheque-status-${mode}-${today()}.xlsx`) : toast(bi("ডাটা নেই", "No data"), "err");
  const byId = id => S.cheques.find(row => row.id === id);
  function act(kind, id) {
    const c = byId(id); if (!c) return;
    if (kind === "open") chequeModal(c, draw);
    else if (kind === "xd") { open.has(id) ? open.delete(id) : open.add(id); draw(); }
    else if (kind === "sel") { sel.has(id) ? sel.delete(id) : sel.add(id); draw(); }
    else if ((kind === "clear" || kind === "status") && date.reportValidity()) statusModal(c, draw, date.value, kind === "clear" ? "Cleared" : c.status);
  }
  list.onclick = e => {
    const go = e.target.closest("[data-cq-go]"); if (go) { mode = go.dataset.cqGo; resetPage(); return; }
    const btn = e.target.closest("button, input[data-act]");
    if (!btn) return;
    if (btn.id === "s-reset-q") { q.value = ""; ageF = ""; acF = ""; resetPage(); q.focus(); return; }
    if (btn.dataset.act) act(btn.dataset.act, btn.dataset.id);
  };
  $("#s-pulse", v).onclick = e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const c = byId(b.dataset.id); if (!c) return;
    mode = "pending"; ageF = ""; acF = ""; q.value = ""; sort.value = b.dataset.act === "oldest" ? "old" : "amount"; page = 0; activeId = c.id; draw();
    const idx = lastQueue.findIndex(x => x.id === c.id); if (idx >= pageSize) { page = Math.floor(idx / pageSize); draw(); }
    $(`[data-id="${CSS.escape(c.id)}"].cq-item`, list)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  async function bulkClear() {
    if (bulkBusy) return;
    const rows = [...sel].map(byId).filter(c => c && c.status === "Pending");
    if (!rows.length || !date.reportValidity()) return;
    if (!ask(bi(`${rows.length}টি চেক ক্লিয়ার করবেন?\nমোট ৳ ${money(sumAmt(rows))} · স্ট্যাটাসের তারিখ ${dmy(date.value)}`, `Mark ${rows.length} cheque(s) as cleared?\nTotal ৳ ${money(sumAmt(rows))} · status date ${dmy(date.value)}`))) return;
    bulkBusy = true; const btn = $("#s-bc", v), label = btn.innerHTML; btn.disabled = true; let ok = 0; const fails = [];
    for (const c of rows) {
      btn.textContent = `${ok + fails.length + 1}/${rows.length}…`;
      try { await setStatus(c, "Cleared", date.value, ""); ok++; sel.delete(c.id); } catch (er) { fails.push(`${refOf(c)}: ${er.message || er}`); }
    }
    bulkBusy = false; btn.disabled = false; btn.innerHTML = label;
    if (ok) toast(bi(`✔ ${ok}টি চেক ক্লিয়ার হয়েছে`, `✔ ${ok} cheque(s) cleared`));
    if (fails.length) toast(fails.slice(0, 2).join(" | ") + (fails.length > 2 ? ` (+${fails.length - 2})` : ""), "err");
    draw();
  }
  $("#s-bc", v).onclick = bulkClear;
  /* keyboard: J/K move, C clear, S status, X select, E details, / search */
  const onKey = e => {
    if (!list.isConnected || e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".mback")) return;
    const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) && !(t.type === "checkbox" && t.dataset.act)) return;
    const key = e.key.toLowerCase(), cards = $$(".cq-item", list), idx = cards.findIndex(el => el.dataset.id === activeId);
    const move = d => { if (!cards.length) return; const n = idx < 0 ? (d > 0 ? 0 : cards.length - 1) : Math.max(0, Math.min(cards.length - 1, idx + d)); activeId = cards[n].dataset.id; cards.forEach(el => el.classList.toggle("act", el.dataset.id === activeId)); cards[n].scrollIntoView({ block: "nearest" }); };
    if (key === "/") { e.preventDefault(); q.focus(); q.select(); }
    else if (key === "j" || key === "arrowdown") { if (key === "arrowdown" && t.tagName === "BUTTON") return; e.preventDefault(); move(1); }
    else if (key === "k" || key === "arrowup") { if (key === "arrowup" && t.tagName === "BUTTON") return; e.preventDefault(); move(-1); }
    else if (key === "escape") { if (sel.size) { sel.clear(); draw(); } }
    else if (activeId && ["c", "s", "x", "e", "o"].includes(key)) { e.preventDefault(); const c = byId(activeId); if (!c) return; act(key === "c" ? (c.status === "Pending" ? "clear" : "status") : key === "s" ? "status" : key === "x" ? "sel" : key === "e" ? "xd" : "open", activeId); }
  };
  document.addEventListener("keydown", onKey);
  list.addEventListener("mouseover", e => { const el = e.target.closest(".cq-item"); if (el && el.dataset.id !== activeId) { activeId = el.dataset.id; $$(".cq-item", list).forEach(x => x.classList.toggle("act", x === el)); } });
  draw();
  let refreshing = false;
  const poll = setInterval(async () => {
    if (document.hidden || refreshing || bulkBusy || document.querySelector(".mback")) return;
    refreshing = true;
    try { await quietReload(draw); } catch { } finally { refreshing = false; }
  }, 30000);
  return () => { clearInterval(poll); document.removeEventListener("keydown", onKey); };
}

/* ---------- export helpers ---------- */
/* debit columns red, credit columns green, and a signed balance written as Dr or Cr. Cells stay real numbers */
function xlDrCr(ws, rows) {
  const D = '[Red]#,##0.00" Dr"', C = '[Color10]#,##0.00" Cr"';
  const h = rows.findIndex(r => r.some(x => /^(debit|credit)$/i.test(x))); if (h < 0) return;
  const f = rows[h].map(x => /^debit$/i.test(x) ? "[Red]#,##0.00;[Red]-#,##0.00;0.00" : /^credit$/i.test(x) ? "[Color10]#,##0.00;[Color10]-#,##0.00;0.00" : /\(Dr-\/Cr\+\)/.test(x) ? `${C};${D};0.00` : /\(Dr\+\/Cr-\)/.test(x) ? `${D};${C};0.00` : "");
  for (let r = h + 1; r < rows.length; r++) f.forEach((z, c) => { const cell = z && ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === "n") cell.z = z; });
}
async function exportXlsx(sheets, filename) {
  await loadScript("vendor/xlsx.min.js"); const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) { const ws = XLSX.utils.aoa_to_sheet(rows); xlDrCr(ws, rows); ws["!cols"] = (rows[0] || []).map((_, i) => ({ wch: Math.min(40, Math.max(10, ...rows.slice(0, 60).map(r => String(r[i] ?? "").length + 2))) })); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)); }
  XLSX.writeFile(wb, filename);
}
/* Excel with the uploaded cheque photos embedded (ExcelJS, loaded on demand) */
async function photoThumb(path, maxW = 520) {
  const u = await API.photoUrl(path); let blob; if (/^data:/.test(u)) { const [h, d] = u.split(","); blob = new Blob([Uint8Array.from(atob(d), ch => ch.charCodeAt(0))], { type: h.slice(5).split(";")[0] }); } else { const r = await fetch(u); if (!r.ok) throw new Error("photo " + r.status); blob = await r.blob(); }
  const bm = await createImageBitmap(blob), k = Math.min(1, maxW / bm.width), w = Math.round(bm.width * k), h = Math.round(bm.height * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(bm, 0, 0, w, h); bm.close && bm.close();
  return { b64: cv.toDataURL("image/jpeg", 0.72).split(",")[1], w, h };
}
async function exportChequesXlsx(rows, filename, btn) {
  if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err");
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  const lbl = btn && btn.innerHTML; const prog = t => { if (btn) btn.innerHTML = t; };
  try { prog("⏳ …"); await loadScript("vendor/exceljs.min.js");
    const wb = new ExcelJS.Workbook(); wb.creator = "Nabiad"; const ws = wb.addWorksheet("Cheques", { views: [{ state: "frozen", ySplit: 1 }] });
    const head = [...CHQ_HEAD, "Photo"], widths = [12, 12, 28, 12, 14, 26, 12, 18, 12, 11, 12, 26, 12, 23, 15, 22, 28, 34];
    ws.columns = head.map((h, i) => ({ header: h, key: "c" + i, width: widths[i] }));
    const hr = ws.getRow(1); hr.height = 22; hr.eachCell(c => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } }; c.alignment = { vertical: "middle" }; });
    rows.forEach(c => { const r = ws.addRow(chqRow(c)); r.alignment = { vertical: "middle", wrapText: true }; r.getCell(5).numFmt = "#,##0.##"; });
    const withPh = rows.map((c, i) => [c, i]).filter(([c]) => c.photo); let done = 0;
    const work = async ([c, i]) => { try { const t = await photoThumb(c.photo), w = 230, h = Math.round(t.h * w / t.w), id = wb.addImage({ base64: t.b64, extension: "jpeg" }); ws.getRow(i + 2).height = Math.max(20, h * 0.75 + 4); ws.addImage(id, { tl: { col: head.length - 1, row: i + 1 + 0.04 }, ext: { width: w, height: h } }); } catch { ws.getCell(i + 2, head.length).value = bi("(ছবি আনা যায়নি)", "(photo unavailable)"); } prog(`⏳ ${++done}/${withPh.length}`); };
    const q = [...withPh]; await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) await work(q.shift()); }));
    const buf = await wb.xlsx.writeBuffer(); dlBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
    toast(bi(`✔ Excel তৈরি — ${rows.length}টি চেক, ${withPh.length}টি ছবিসহ`, `✔ Excel ready — ${rows.length} cheque(s), ${withPh.length} with photo`));
  } catch (e) { console.error(e); toast(bi("Excel তৈরি হয়নি: ", "Excel failed: ") + (e.message || e), "err"); }
  finally { if (btn) { btn.innerHTML = lbl; btn.disabled = false; } }
}
const chqRow = c => [dmy(c.date), c.code, (accMap()[c.code] || {}).holder || "", c.no, c.amount, c.purpose, c.taker || "", c.party || "", c.toac || "", c.status, c.sdate ? dmy(c.sdate) : "", c.remarks || "", c.by || "", ...statementExport(c)];
const CHQ_HEAD = ["Date", "A/C Code", "Holder", "Cheque No", "Amount", "Purpose", "Cash Taker", "Party", "To A/C", "Status", "Status Date", "Remarks", "Entered By", "Statement Verification", "Statement Date", "Verified By", "Verified At"];

/* ---------- cheque list / enquiry ---------- */
const canDeleteChq = c => S.me.role === "admin" && !c.pending;
async function deleteChequeEntry(c, after) {
  if (!canDeleteChq(c)) return;
  if (c.events.length) return toast(bi(
    `এই চেকের ${c.events.length}টি স্ট্যাটাস রেকর্ড আছে। ভুল এন্ট্রি হলে "Cancelled" স্ট্যাটাস দিন।`,
    `This cheque has ${c.events.length} status record(s). If it was entered by mistake, set the status to "Cancelled".`), "err");
  if (!ask(bi(`চেক ${c.code} · ${c.no} স্থায়ীভাবে মুছবেন? (ফেরানো যাবে না)`,
    `Permanently delete cheque ${c.code} · ${c.no}? (cannot be undone)`))) return;
  try {
    await API.deleteCheque(c.id);
  } catch (error) {
    return toast(error.message || String(error),"err");
  }
  S.cheques = S.cheques.filter(row => row.id !== c.id);
  S.reminders = (S.reminders || []).map(row => row.cheque_id === c.id ? {...row,cheque_id:null} : row);
  saveCache(); refreshBadges();
  after?.();
  toast(bi("চেক মুছে ফেলা হয়েছে","Cheque deleted"));
}
function chequeModal(c, after) {
  const admin = S.me.role === "admin"; const a = accMap()[c.code] || {};
  modal(`<h2><span class="cq-detail-ref">${esc(acLabel(c.code))} · ${c.no}</span> ${stTag(c.status)} ${statementBadge(c)}</h2>
   <div class="grid g2 cq-detail" style="gap:8px;font-size:14px"><div><span class="mut sm">তারিখ</span><br>${dmy(c.date)}</div><div><span class="mut sm">টাকা</span><br><b class="num">৳ ${money(c.amount)}</b></div>
   <div><span class="mut sm">A/C</span><br>${esc(a.holder || "")}<div class="mut sm">${esc(a.bank || "")}</div></div><div><span class="mut sm">খাত</span><br>${esc(c.purpose)}</div>
   ${c.taker ? `<div><span class="mut sm">কে তুলেছে</span><br>${esc(c.taker)}</div>` : ""}${c.toac ? `<div><span class="mut sm">To A/C</span><br>${esc(c.toac)}</div>` : ""}${c.party ? `<div><span class="mut sm">পার্টি</span><br>${esc(c.party)}</div>` : ""}${c.remarks ? `<div><span class="mut sm">মন্তব্য</span><br>${esc(c.remarks)}</div>` : ""}
   <div><span class="mut sm">এন্ট্রি</span><br>${esc(c.by || "")} <span class="mut sm">${c.at ? new Date(c.at).toLocaleString("en-GB") : ""}</span></div></div>
   ${statementDetail(c)}
   <div id="c-ph" style="margin-top:12px"></div>
   ${(S.reminders || []).filter(r => r.cheque_id === c.id && !r.done).map(r => `<div class="alert vi" style="margin-top:10px">⏰ <span>${esc(r.title)} — ${new Date(remDue(r)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span></div>`).join("")}
   <h3 style="margin:16px 0 8px;font-size:13px;color:var(--mut)">স্ট্যাটাস ইতিহাস</h3>
   ${c.events.length ? c.events.map(e => `<div style="display:flex;gap:8px;align-items:center;padding:4px 0">${stTag(e.status)} <span>${dmy(e.date)}</span> <span class="mut sm">${esc(e.by || "")} ${esc(e.remarks || "")}</span>${admin ? `<button class="btn ghost sm evdel" style="margin-left:auto" data-de="${e.id}" type="button" title="${bi("এই স্ট্যাটাস এন্ট্রি মুছুন", "Delete this status entry")}" aria-label="${bi("স্ট্যাটাস এন্ট্রি মুছুন", "Delete status entry")}">${ico("x")}</button>` : ""}</div>`).join("") : `<div class="mut sm">কোনো আপডেট নেই (ডিফল্ট: ${c.status})</div>`}
   <div class="modal-actions cq-va"><div class="cq-va-top">${moduleCan("cheque", "edit") ? `<button class="btn pri" id="c-st">স্ট্যাটাস দিন</button>` : ""}<button class="btn" id="c-rm">${ico("bell")} রিমাইন্ডার</button>${moduleCan("cheque", "edit", S.me.role === "staff" && (!c.photo || canEditChq(c))) ? `<button class="btn" id="c-ap">${ico("cam")} ${c.photo ? "ছবি বদলান" : "ছবি যোগ"}</button>` : ""}</div><div class="cq-va-bot">${canEditChq(c) ? `<button class="btn" id="c-ed">✎ ${bi("এডিট","Edit")}</button>` : ""}${canDeleteChq(c) ? `<button class="btn bad" id="c-dl">${ico("trash")} ${bi("মুছুন", "Delete")}</button>` : ""}<button class="btn s-close" id="c-x" type="button">✕ ${bi("বন্ধ", "Close")}</button></div></div>${!admin && canEditChq(c) ? `<div class="mut xs" style="margin-top:8px">⏳ ${LANG === "en" ? "You can edit this entry for another " : "এই এন্ট্রি আরও এডিট করতে পারবেন: "}${leftTxt(chqEditLeft(c))}</div>` : ""}`, (root, close) => {
    $("#c-x", root).onclick = close; showPhoto($("#c-ph", root), c);
    $("#c-rm", root).onclick = () => { close(); reminderModal(null, { title: bi(`চেক ${c.code} · ${c.no} পাস হয়েছে কি না দেখুন`, `Check whether cheque ${c.code} · ${c.no} has cleared`), note: `৳ ${money(c.amount)}${c.party ? " · " + c.party : ""} · ${bi("চেকের তারিখ", "Cheque date")} ${dmy(c.date)}`, due: (() => { const d = new Date(addDays(c.date < today() ? today() : c.date, 3) + "T10:00"); return d; })(), kind: "cheque", cheque_id: c.id, for_role: "all" }, after); };
    $("#c-ap", root) && ($("#c-ap", root).onclick = () => { close(); addPhotoModal(c, after); });
    $("#c-st", root) && ($("#c-st", root).onclick = () => { close(); statusModal(c, after); });
    $$("[data-de]", root).forEach(b => b.onclick = async () => { if (!ask("এই স্ট্যাটাস এন্ট্রি স্থায়ীভাবে মুছবেন?")) return; await API.deleteStatus(b.dataset.de); await reload(); close(); after && after(); toast("মুছে ফেলা হয়েছে"); });
    const deleteButton = $("#c-dl",root);
    if (deleteButton) deleteButton.onclick = () => deleteChequeEntry(c,() => { close(); after?.(); });
    $("#c-ed", root) && ($("#c-ed", root).onclick = () => { close(); editChequeModal(c, after); });
  });
}
const chequeEditDenied = () => bi("এই চেক এডিটের অনুমোদিত সময় বা অ্যাক্সেস নেই।", "The edit window is closed or you do not have permission to edit this cheque.");
function editChequeModal(c, after) {
  if (!canEditChq(c)) { after?.(); return toast(chequeEditDenied(),"err"); }
  modal(`<h2>${bi("চেক এডিট","Edit cheque")} · ${esc(acLabel(c.code))} · ${c.no}</h2><div class="grid" style="gap:10px">
   <div class="cq-edit-row"><div><label class="f" for="x-d">তারিখ</label><input class="in" type="date" id="x-d" value="${c.date}"></div><div><label class="f" for="x-c">A/C Code</label><select class="in" id="x-c">${S.accounts.map(a => `<option ${a.code === c.code ? "selected" : ""}>${esc(a.code)}</option>`).join("")}</select></div></div>
   <div class="cq-edit-row"><div><label class="f" for="x-n">চেক নং</label><input class="in" id="x-n" inputmode="numeric" value="${c.no}"></div><div><label class="f" for="x-a">টাকা</label><input class="in" id="x-a" inputmode="decimal" value="${c.amount}"></div></div>
   <div><label class="f" for="x-p">খাত</label><select class="in" id="x-p">${allPurposes(true).map(p => `<option ${pKey(p) === pKey(c.purpose) ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></div>
   <div class="cq-edit-row"><div><label class="f" for="x-t">কে তুলেছে</label><input class="in" id="x-t" value="${esc(c.taker || "")}"></div><div><label class="f" for="x-o">To A/C</label><input class="in" id="x-o" value="${esc(c.toac || "")}"></div></div>
   <div class="cq-edit-row"><div><label class="f" for="x-y">পার্টি</label><input class="in" id="x-y" value="${esc(c.party || "")}"></div><div><label class="f" for="x-r">মন্তব্য</label><input class="in" id="x-r" value="${esc(c.remarks || "")}"></div></div>
   <div class="hint rd" id="x-err" role="alert"></div></div><div class="modal-actions"><button class="btn" id="x-x">${bi("বাতিল", "Cancel")}</button><button class="btn pri" id="x-ok">${bi("সেভ", "Save")}</button></div>`, (root, close) => {
    const get = id => $("#x-" + id, root), save = get("ok"), cancel = get("x"), error = get("err");
    cancel.onclick = close;
    save.onclick = async () => {
      if (save.disabled) return;
      if (!canEditChq(c)) { error.textContent = chequeEditDenied(); return; }
      const date = get("d").value, code = get("c").value, no = chequeNumber(get("n").value);
      const purpose = get("p").value, kind = purposeKey(purpose), rawAmount = get("a").value.trim();
      const amount = kind === "cancel" && !rawAmount ? 0 : chequeAmount(rawAmount);
      const taker = get("t").value.trim(), toac = get("o").value.trim();
      if ((code !== c.code || no !== c.no) && !bookForLeaf(code, no)) { error.textContent = noBookMsg(code, no); return; }
      const fail = (field, message) => { error.textContent = message; get(field).focus(); };
      if (!validChequeDate(date)) return fail("d", bi("সঠিক তারিখ দিন।", "Enter a valid cheque date."));
      if (!code) return fail("c", bi("A/C Code বাছুন।", "Choose an A/C code."));
      if (!no) return fail("n", bi("সঠিক চেক নম্বর দিন।", "Enter a valid cheque number."));
      if (S.cheques.some(other => other.id !== c.id && other.code === code && other.no === no)) return fail("n", bi("এই চেক আগেই এন্ট্রি আছে।", "This cheque is already registered."));
      if (!(amount === c.amount && purpose === c.purpose)) {
        if (kind === "cancel" && amount !== 0) return fail("a", bi("বাতিল পাতার অঙ্ক ০ দিন।", "Use a zero amount for a cancelled leaf."));
        if (kind !== "cancel" && !(amount > 0)) return fail("a", bi("সঠিক টাকার অঙ্ক দিন।", "Enter a valid amount greater than zero."));
      }
      if (kind === "cash" && !taker && purpose !== c.purpose) return fail("t", bi("কে তুলেছে লিখুন।", "Enter who withdrew the cash."));
      if (kind === "own" && (!toac || code === toac) && (purpose !== c.purpose || code !== c.code || toac !== (c.toac || ""))) return fail("o", bi("ভিন্ন একটি To A/C দিন।", "Enter a different receiving A/C."));
      error.textContent = "";
      save.disabled = cancel.disabled = true;
      try {
        const fields = { date, code, no, amount, purpose, taker, toac, party: get("y").value.trim(), remarks: get("r").value.trim() };
        await API.updateCheque(c.id, fields);
        const updated = S.cheques.find(row => row.id === c.id) || c;
        if (updated.code !== code || updated.no !== no || updated.amount !== amount) {
          updated.statementVerification = null;
          if (DEMO && demoStore.statementVerifications) { delete demoStore.statementVerifications[c.id]; DemoAPI.save(); }
        }
        derive(Object.assign(updated, fields)); saveCache(); refreshBadges();
        close(); after?.(); toast(bi("আপডেট হয়েছে", "Cheque updated"));
      } catch (err) { error.textContent = err.message || String(err); }
      finally { save.disabled = cancel.disabled = false; }
    };
  });
}
async function vCheques(v) {
  const F = { q: "", code: "", status: "", purpose: "", verification: "", sort: "newest", page: 0 }, PF = pbInit("month"), PS = 100, PBO = { all: true };
  const filterFields = { "k-q": "q", "k-c": "code", "k-s": "status", "k-u": "purpose", "k-vf": "verification" };
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem("nabiad_reg_view") || "{}"); } catch { }
  let grp = ["bank", "ac", "day"].includes(saved.grp) ? saved.grp : saved.group ? "day" : "", dateBy = ["year", "month", "week"].includes(saved.dateBy) ? saved.dateBy : "", dens = saved.dens || "", activeRow = "", quickActs = [];
  if (["newest", "oldest", "highest", "lowest"].includes(saved.sort)) F.sort = saved.sort;
  const columns = [
    bi("তারিখ", "Date"), bi("A/C · চেক", "A/C · Cheque"), bi("হোল্ডার", "Holder"), bi("টাকা", "Amount"),
    bi("খাত / বিবরণ", "Purpose / Details"), bi("স্ট্যাটাস", "Status"), bi("কে", "Entered by")
  ];
  v.innerHTML = head("চেক রেজিস্টার", `<button class="btn" id="k-x">${ico("dl")} Excel</button><button class="btn" id="k-p">${ico("print")} প্রিন্ট</button>${S.me.role !== "boss" && moduleCan("cheque", "edit") ? `<button class="btn" id="k-verify">${ico("check")} ${bi("স্টেটমেন্ট যাচাই", "Verify statement")}</button>` : ""}`) + `<div class="card tbar noprint">${pbBar("k", PF, PBO)}<div class="row cflt" style="margin-top:12px">
   <div class="k-sw" style="flex:2 1 220px"><label class="f" for="k-q">${bi("চেক খুঁজুন", "Search cheques")} <kbd>/</kbd></label><input class="in" id="k-q" type="search" autocomplete="off" placeholder="${bi("চেক নং, A/C, নাম… বা >50000 status:pending", "Cheque no, A/C, name… or >50000 status:pending")}"><div class="k-tips" id="k-tips" aria-hidden="true"><span>${bi("স্মার্ট সার্চ:", "Smart search:")}</span>${[[">=1l", bi("≥ ১ লাখ", "≥ 1 lakh")], ["<10k", bi("< ১০ হাজার", "< 10k")], ["status:pending", "status:pending"], ["status:bounced", "status:bounced"], ["by:", "by:name"], ["ac:", "ac:code"]].map(([t, l]) => `<button type="button" tabindex="-1" data-tip="${t}">${l}</button>`).join("")}</div></div>
   <button type="button" class="btn sm k-more" id="k-more" aria-expanded="false" aria-controls="k-c">${ico("sliders")}<span>${bi("আরও ফিল্টার", "More filters")}</span><b id="k-moren"></b></button>
   <div style="flex:1 1 220px"><label class="f" for="k-c">A/C</label><select class="in" id="k-c"><option value="">সব</option>${S.accounts.map(a => `<option value="${esc(a.code)}">${esc(a.code)}${a.holder ? " · " + esc(a.holder) : ""}${a.bank ? " · " + esc(a.bank) : ""}</option>`).join("")}</select></div>
   <div><label class="f" for="k-s">স্ট্যাটাস</label><select class="in" id="k-s"></select></div>
   <div><label class="f" for="k-u">খাত</label><select class="in" id="k-u"><option value="">সব</option>${allPurposes(true).map(p => `<option value="${esc(p)}">${esc(p.split(" (")[0])}</option>`).join("")}</select></div>
   ${S.statementReady ? `<div><label class="f" for="k-vf">${bi("স্টেটমেন্ট যাচাই", "Statement verification")}</label><select class="in" id="k-vf"><option value="">${bi("সব", "All")}</option><option value="yes">Verified</option><option value="no">Unverified</option></select></div>` : ""}</div><div class="k-quick" id="k-quick" role="group" aria-label="${bi("দ্রুত ফিল্টার", "Quick views")}"></div><div class="k-chips" id="k-chips"></div></div>
   <div id="k-sum" class="ksum enquiry-summary" role="region" tabindex="0" aria-label="${bi("চেকের সারাংশ", "Cheque summary")}"></div>
   <div class="cq-pulse k-pulse" id="k-pulse"></div>
   <section class="card flush enquiry-results" aria-label="${bi("চেকের ফলাফল", "Cheque results")}">
     <div class="enquiry-toolbar noprint">
       <div id="k-count" class="mut sm" role="status" tabindex="-1"></div>
       <div class="enquiry-actions">
         <label for="k-group" class="mut sm">${bi("গ্রুপ করুন", "Group by")}</label>
         <select class="in" id="k-group"><option value="">${bi("গ্রুপ ছাড়া", "No grouping")}</option><option value="bank">${bi("ব্যাংকের নাম", "Bank name")}</option><option value="ac">${bi("অ্যাকাউন্টের নাম", "Account name")}</option><option value="day">${bi("চেকের তারিখ", "Cheque date")}</option></select>
         <label for="k-dateby" class="mut sm">${bi("তারিখ অনুযায়ী", "Date by")}</label>
         <select class="in" id="k-dateby"><option value="">—</option><option value="year">${bi("বছর", "Year")}</option><option value="month">${bi("মাস", "Month")}</option><option value="week">${bi("সপ্তাহ", "Week")}</option></select>
         <div class="chips k-dens" role="group" aria-label="${bi("ঘনত্ব", "Density")}"><button type="button" class="chip sm" data-dens="" aria-pressed="true">${bi("স্বাভাবিক", "Comfortable")}</button><button type="button" class="chip sm" data-dens="compact" aria-pressed="false">${bi("কমপ্যাক্ট", "Compact")}</button></div>
         <button type="button" class="btn sm" id="k-reset">${bi("সব মুছুন", "Clear all")}</button>
         <label for="k-sort" class="mut sm">${bi("সাজান", "Sort by")}</label>
         <select class="in" id="k-sort"><option value="newest">${bi("নতুন চেক আগে", "Newest date")}</option>
           <option value="oldest">${bi("পুরোনো চেক আগে", "Oldest date")}</option>
           <option value="highest">${bi("বেশি টাকা আগে", "Highest amount")}</option>
           <option value="lowest">${bi("কম টাকা আগে", "Lowest amount")}</option></select>
       </div>
     </div>
     <div id="k-tab"></div><div id="k-pg" class="row noprint enquiry-pager" hidden>
       <button type="button" class="btn sm fix" id="k-prev">‹ ${bi("আগের", "Previous")}</button>
       <span id="k-page" class="mut sm fix"></span>
       <button type="button" class="btn sm fix" id="k-next">${bi("পরের", "Next")} ›</button>
     </div>
   </section>`;
  /* smart search: >50000  <10k  >=1l  status:pending  by:name  ac:code  — everything else is plain text */
  function parseQ(raw) {
    const P = { text: [], min: null, max: null, status: "", ac: "", by: "", chips: [] };
    for (const tok of String(raw || "").trim().split(/\s+/).filter(Boolean)) {
      let m;
      if (/^[a-z]+:$/i.test(tok)) continue;
      if ((m = tok.match(/^(>=|<=|>|<)(.+)$/)) && Number.isFinite(chequeAmount(expandAmt(m[2])))) {
        const n = chequeAmount(expandAmt(m[2])), op = m[1];
        if (op[0] === ">") P.min = Math.max(P.min ?? 0, op === ">" ? n + 0.005 : n); else P.max = Math.min(P.max ?? Infinity, op === "<" ? n - 0.005 : n);
        P.chips.push([tok, bi(`অঙ্ক ${op} ৳ ${money(n)}`, `Amount ${op} ৳ ${money(n)}`)]);
      } else if ((m = tok.match(/^(?:status|st):(.+)$/i)) && STATUSES.find(x => x.toLowerCase().startsWith(m[1].toLowerCase()))) {
        P.status = STATUSES.find(x => x.toLowerCase().startsWith(m[1].toLowerCase())); P.chips.push([tok, bi("স্ট্যাটাস: ", "Status: ") + P.status]);
      } else if ((m = tok.match(/^ac:(.+)$/i))) { P.ac = m[1].toLowerCase(); P.chips.push([tok, "A/C: " + m[1]]); }
      else if ((m = tok.match(/^by:(.+)$/i))) { P.by = m[1].toLowerCase(); P.chips.push([tok, bi("এন্ট্রি: ", "By: ") + m[1]]); }
      else P.text.push(tok);
    }
    return P;
  }
  const filt = (accounts = accMap()) => {
    const [from, to] = pbRange(PF), P = parseQ(F.q), matches = chequeMatcher(P.text.join(" "), accounts);
    return S.cheques.filter(c => c.date >= from && c.date <= to && (!F.code || c.code === F.code) && (!F.purpose || pKey(c.purpose) === pKey(F.purpose))
      && (P.min == null || c.amount >= P.min) && (P.max == null || c.amount <= P.max) && (!P.status || c.status === P.status)
      && (!P.ac || c.code.toLowerCase().includes(P.ac)) && (!P.by || String(c.by || "").toLowerCase().includes(P.by)) && matches(c));
  };
  const withStatus = rows => rows.filter(c => (!F.status || c.status === F.status) && (!F.verification || (F.verification === "yes") === Boolean(statementVerification(c))));
  const newest = (a, b) => b.date.localeCompare(a.date) || b.no - a.no;
  const comparators = {
    newest,
    oldest: (a, b) => newest(b, a),
    highest: (a, b) => b.amount - a.amount || newest(a, b),
    lowest: (a, b) => a.amount - b.amount || newest(a, b)
  };
  const sorted = rows => rows.sort(comparators[F.sort]);
  const stOpts = base => {
    const counts = {};
    base.forEach(c => { counts[c.status] = (counts[c.status] || 0) + 1; });
    const sel = $("#k-s", v);
    sel.innerHTML = `<option value="">${bi("সব", "All")} (${base.length})</option>` + STATUSES.map(status => `<option value="${status}">${status} (${counts[status] || 0})</option>`).join("");
    sel.value = F.status;
  };
  const draw = () => {
    if (!$("#k-tab", v)) return;
    const accounts = accMap(), base = filt(accounts);
    stOpts(base);
    const arr = sorted(withStatus(base)), pages = Math.max(1, Math.ceil(arr.length / PS));
    const MN = [bi("জানুয়ারি", "January"), bi("ফেব্রুয়ারি", "February"), bi("মার্চ", "March"), bi("এপ্রিল", "April"), bi("মে", "May"), bi("জুন", "June"), bi("জুলাই", "July"), bi("আগস্ট", "August"), bi("সেপ্টেম্বর", "September"), bi("অক্টোবর", "October"), bi("নভেম্বর", "November"), bi("ডিসেম্বর", "December")];
    const dKey = c => dateBy === "year" ? c.date.slice(0, 4) : dateBy === "month" ? c.date.slice(0, 7) : dateBy === "week" ? pbWeek(c.date)[0] : c.date;
    const levels = [];
    if (grp === "bank" || grp === "ac") levels.push({ key: c => grp === "bank" ? (accounts[c.code]?.bank || "—") : c.code, label: (k, c) => grp === "ac" ? acLabel(c.code) : k, desc: false });
    if (grp === "day" || dateBy) levels.push({ key: dKey, desc: F.sort !== "oldest", label: k => dateBy === "month" ? `${MN[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : dateBy === "week" ? `${dmy(k)} – ${dmy(pbWeek(k)[1])}` : dateBy === "year" ? k : dmy(k) });
    const gk = new Map(), gagg = new Map();
    if (levels.length) {
      for (const c of arr) {
        let pre = ""; const raw = levels.map(L => L.key(c)), comp = raw.map(k => pre = pre + "\u0001" + k);
        gk.set(c, { raw, comp });
        for (const k of comp) { const o = gagg.get(k) || { n: 0, amt: 0 }; o.n++; if (isLive(c)) o.amt += c.amount; gagg.set(k, o); }
      }
      arr.sort((a, b) => { const x = gk.get(a).raw, y = gk.get(b).raw; for (let i = 0; i < levels.length; i++) if (x[i] !== y[i]) return levels[i].desc ? y[i].localeCompare(x[i]) : x[i].localeCompare(y[i]); return 0; });
    }
    F.page = Math.min(F.page, pages - 1);
    const offset = F.page * PS, part = arr.slice(offset, offset + PS);
    const live = arr.filter(isLive);
    const statusTotals = new Map(group(arr, c => c.status).map(total => [total.k, total]));
    const kc = (label, count, amount, cls = "", st = "") => `<div class="kc ${cls}${st && F.status === st ? " on" : ""}"${st ? ` data-st="${st}" role="button" tabindex="0" aria-pressed="${F.status === st}"` : ""}><span>${label}</span><div class="kv"><b>${count}</b>${amount != null ? `<small class="num">৳ ${money(amount)}</small>` : ""}</div></div>`;
    let summary = kc(bi("মোট চেক", "Cheques"), arr.length, null) + kc(bi("কার্যকর মোট", "Live total"), live.length, sumAmt(live), "main");
    if (S.statementReady) {
      const verified = statementSummary(arr);
      summary += kc(bi("যাচাইকৃত", "Verified"), verified.count, verified.amount) + kc(bi("অযাচাইকৃত", "Unverified"), verified.rest, null);
    }
    for (const status of STATUSES) {
      const total = statusTotals.get(status);
      if (total) summary += kc(stTag(status), total.n, total.amt, "st-" + status.toLowerCase(), status);
    }
    $("#k-sum", v).innerHTML = summary;
    const P = parseQ(F.q), terms = P.text.filter(Boolean);
    const topAc = group(live, c => c.code).sort((a, b) => b.amt - a.amt)[0], topP = group(live, c => pKey(c.purpose)).sort((a, b) => b.amt - a.amt)[0];
    const largest = live.reduce((m, c) => !m || c.amount > m.amount ? c : m, null), sampleP = topP && live.find(c => pKey(c.purpose) === topP.k)?.purpose;
    const pulse = live.length ? [
      `<button type="button" class="cq-p" data-kact="open" data-id="${esc(largest.id)}"><span>${bi("সবচেয়ে বড় চেক", "Largest cheque")}</span><b class="num">৳ ${money(largest.amount)}</b><em>${esc(acLabel(largest.code))} · ${largest.no}</em></button>`,
      topAc ? `<button type="button" class="cq-p" data-kact="ac" data-v="${esc(topAc.k)}"><span>${bi("শীর্ষ A/C", "Top account")}</span><b>${esc(acLabel(topAc.k))}</b><em class="num">৳ ${money(topAc.amt)} · ${topAc.n}${bi("টি", "")}</em></button>` : "",
      topP ? `<button type="button" class="cq-p" data-kact="purpose" data-v="${esc(sampleP)}"><span>${bi("শীর্ষ খাত", "Top purpose")}</span><b>${esc(sampleP.split(" (")[0])}</b><em class="num">৳ ${money(topP.amt)} · ${topP.n}${bi("টি", "")}</em></button>` : "",
      `<div class="cq-p ok"><span>${bi("গড় অঙ্ক", "Average amount")}</span><b class="num">৳ ${money(Math.round(sumAmt(live) / live.length))}</b><em>${live.length} ${bi("কার্যকর চেক", "live cheques")}</em></div>`
    ].join("") : "";
    if ($("#k-pulse", v).innerHTML !== pulse) $("#k-pulse", v).innerHTML = pulse; $("#k-pulse", v).hidden = !pulse;
    const chipsList = [...P.chips.map(([tok, label]) => ["q:" + tok, label]), F.code && ["code", "A/C: " + acLabel(F.code)], F.status && ["status", bi("স্ট্যাটাস: ", "Status: ") + F.status], F.purpose && ["purpose", bi("খাত: ", "Purpose: ") + F.purpose.split(" (")[0]], F.verification && ["verification", F.verification === "yes" ? "Verified" : "Unverified"]].filter(Boolean);
    const chipsHtml = chipsList.map(([k, label]) => `<button type="button" class="chip sm on" data-rm="${esc(k)}" title="${bi("সরান", "Remove")}">${esc(label)} <b>✕</b></button>`).join("");
    if ($("#k-chips", v).innerHTML !== chipsHtml) $("#k-chips", v).innerHTML = chipsHtml; $("#k-chips", v).hidden = !chipsList.length;
    const cashP = allPurposes(true).find(p => purposeKey(p) === "cash"), hvRe = /(^|\s)>=100000(?=\s|$)/;
    const quick = [
      [bi("সব", "All"), !F.status && !F.purpose && !F.verification && !hvRe.test(F.q), () => { F.status = F.purpose = F.verification = ""; F.q = F.q.replace(hvRe, "").trim(); }],
      ["Pending", F.status === "Pending", () => { F.status = F.status === "Pending" ? "" : "Pending"; }],
      ["Cleared", F.status === "Cleared", () => { F.status = F.status === "Cleared" ? "" : "Cleared"; }],
      ["Bounced", F.status === "Bounced", () => { F.status = F.status === "Bounced" ? "" : "Bounced"; }],
      cashP ? [bi("ক্যাশ উত্তোলন", "Cash withdrawal"), pKey(F.purpose) === pKey(cashP) && !!F.purpose, () => { F.purpose = F.purpose && pKey(F.purpose) === pKey(cashP) ? "" : cashP; }] : null,
      [bi("বড় অঙ্ক ≥ ১ লাখ", "High value ≥ 1 lakh"), hvRe.test(F.q), () => { F.q = hvRe.test(F.q) ? F.q.replace(hvRe, "").trim() : (F.q.trim() + " >=100000").trim(); }],
      S.statementReady ? [bi("অযাচাইকৃত", "Unverified"), F.verification === "no", () => { F.verification = F.verification === "no" ? "" : "no"; }] : null
    ].filter(Boolean);
    quickActs = quick.map(x => x[2]);
    const quickHtml = `<span class="k-quick-l">${bi("দ্রুত ভিউ", "Quick views")}</span>` + quick.map(([label, on], i) => `<button type="button" class="chip sm${on ? " on" : ""}" data-q="${i}" aria-pressed="${on}">${label}</button>`).join("");
    if ($("#k-quick", v).innerHTML !== quickHtml) $("#k-quick", v).innerHTML = quickHtml;
    const activeCount = Object.values(filterFields).filter(key => F[key].trim()).length;
    const reset = $("#k-reset", v);
    const allCount = activeCount + (grp ? 1 : 0) + (dateBy ? 1 : 0) + (F.sort !== "newest" ? 1 : 0);
    reset.disabled = allCount === 0;
    reset.textContent = bi("সব মুছুন", "Clear all") + (allCount ? ` (${allCount})` : "");
    $("#k-count", v).textContent = part.length
      ? bi(`${money(offset + 1)}–${money(offset + part.length)} দেখাচ্ছে · মোট ${money(arr.length)} চেক`, `Showing ${money(offset + 1)}–${money(offset + part.length)} of ${money(arr.length)} cheques`)
      : bi("০টি চেক", "0 cheques");
    const cell = (index, content, cls = "") => `<td class="${cls}" data-l="${columns[index]}"><div>${content}</div></td>`;
    const hl = t => { t = String(t ?? ""); if (!terms.length) return esc(t); const re = new RegExp("(" + terms.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi"); return t.split(re).map((x, i) => i % 2 ? `<mark>${esc(x)}</mark>` : esc(x)).join(""); };
    const th = (i, col) => {
      const k = i === 0 ? ["newest", "oldest"] : i === 3 ? ["highest", "lowest"] : null, r = i === 3 ? " r" : "";
      if (!k) return `<th scope="col" class="${r.trim()}">${col}</th>`;
      const on = k.includes(F.sort);
      return `<th scope="col" class="k-th${r}${on ? " on" : ""}" data-ksort="${on && F.sort === k[0] ? k[1] : k[0]}" tabindex="0" role="button" aria-sort="${on ? (F.sort === k[0] ? "descending" : "ascending") : "none"}">${col} <i>${on ? (F.sort === k[0] ? "↓" : "↑") : "↕"}</i></th>`;
    };
    const last = [];
    $("#k-tab", v).className = dens ? "k-" + dens : "";
    $("#k-tab", v).innerHTML = part.length ? `<div class="tw cards"><table><thead><tr>${columns.map((column, i) => th(i, column)).join("")}</tr></thead><tbody>${part.map(c => {
      let g = "";
      if (levels.length) {
        const k = gk.get(c), from = levels.findIndex((_, i) => last[i] !== k.comp[i]);
        if (from >= 0) for (let i = from; i < levels.length; i++) { last[i] = k.comp[i]; const t = gagg.get(k.comp[i]); g += `<tr class="k-grp${i > 0 ? " l2" : ""}"><td colspan="7"><b>${esc(levels[i].label(k.raw[i], c))}</b><span>${bi(`${t.n}টি চেক`, `${t.n} cheque(s)`)} · ৳ ${money(t.amt)}</span></td></tr>`; }
      }
      return g + `<tr data-register-id="${esc(c.id)}"${c.id === activeRow ? ' class="k-act"' : ""}>
      ${cell(0, dmy(c.date))}
      ${cell(1, `<button type="button" class="cq-link" data-register-id="${esc(c.id)}">${hl(acLabel(c.code) + " · " + c.no)}</button>${chqIcons(c)}`)}
      ${cell(2, hl(accounts[c.code]?.holder || "—"), "mut sm")}
      ${cell(3, money(c.amount), "r num")}
      ${cell(4, `${hl(c.purpose.split(" (")[0])}<div class="mut sm">${hl([c.taker, c.party, c.toac && "→ " + c.toac, c.remarks].filter(Boolean).join(" · "))}</div>`)}
      ${cell(5, `<span class="stc">${stTag(c.status)}${statementBadge(c)}${pendTag(c)}${c.sdate && c.status !== "Pending" ? `<span class="mut sm stc-d">${dmy(c.sdate)}</span>` : ""}</span>`)}
      ${cell(6, hl(c.by || "—"), "mut sm")}
    </tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">${activeCount || chipsList.length
      ? bi("কোনো চেক মেলেনি। ফিল্টার পরিবর্তন করে দেখুন।", "No cheques match these filters.")
      : bi("এই সময়সীমায় কোনো চেক নেই।", "No cheques in this period.")}</div>`;
    try { sessionStorage.setItem("nabiad_reg_view", JSON.stringify({ grp, dateBy, dens, sort: F.sort })); } catch { }
    const pager = $("#k-pg", v);
    pager.hidden = pages <= 1;
    $("#k-prev", v).disabled = F.page === 0;
    $("#k-next", v).disabled = F.page >= pages - 1;
    $("#k-page", v).textContent = bi(`পাতা ${F.page + 1} / ${pages}`, `Page ${F.page + 1} of ${pages}`);
  };
  const syncInputs = () => { for (const [id, key] of Object.entries(filterFields)) { const f = $("#" + id, v); if (f) f.value = F[key]; } $("#k-sort", v).value = F.sort; F.page = 0; };
  const openRow = id => { const row = S.cheques.find(c => c.id === id); if (row) chequeModal(row, draw); };
  $("#k-tab", v).onclick = event => {
    const th = event.target.closest("[data-ksort]");
    if (th) { F.sort = th.dataset.ksort; $("#k-sort", v).value = F.sort; F.page = 0; draw(); return; }
    if (event.target.closest("a,input") || String(getSelection()).trim()) return;
    const id = event.target.closest("[data-register-id]")?.dataset.registerId;
    if (id) { activeRow = id; openRow(id); }
  };
  $("#k-tab", v).onkeydown = e => { const th = e.target.closest?.("[data-ksort]"); if (th && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); th.click(); } };
  const kcToggle = el => { const st = el?.dataset.st; if (!st) return; F.status = F.status === st ? "" : st; syncInputs(); draw(); };
  $("#k-sum", v).onclick = e => kcToggle(e.target.closest("[data-st]"));
  $("#k-sum", v).onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset?.st) { e.preventDefault(); kcToggle(e.target); } };
  $("#k-pulse", v).onclick = e => {
    const b = e.target.closest("[data-kact]"); if (!b) return;
    if (b.dataset.kact === "open") openRow(b.dataset.id);
    else { F[b.dataset.kact === "ac" ? "code" : "purpose"] = b.dataset.v; syncInputs(); draw(); }
  };
  $("#k-quick", v).onclick = e => { const b = e.target.closest("[data-q]"); if (!b) return; quickActs[+b.dataset.q](); syncInputs(); draw(); };
  $("#k-chips", v).onclick = e => {
    const b = e.target.closest("[data-rm]"); if (!b) return; const k = b.dataset.rm;
    if (k.startsWith("q:")) { const tok = k.slice(2), parts = F.q.trim().split(/\s+/); const i = parts.indexOf(tok); if (i >= 0) parts.splice(i, 1); F.q = parts.join(" "); } else F[k] = "";
    syncInputs(); draw();
  };
  $("#k-tips", v).onmousedown = e => e.preventDefault();
  $("#k-tips", v).onclick = e => {
    const b = e.target.closest("[data-tip]"); if (!b) return; const q = $("#k-q", v), tip = b.dataset.tip;
    q.value = (q.value.trim() + " " + tip).trim() + (tip.endsWith(":") ? "" : " "); F.q = q.value; F.page = 0; draw(); q.focus();
  };
  $("#k-group", v).value = grp; $("#k-dateby", v).value = dateBy;
  $("#k-group", v).onchange = e => { grp = e.target.value; F.page = 0; draw(); };
  $("#k-dateby", v).onchange = e => { dateBy = e.target.value; F.page = 0; draw(); };
  $$("[data-dens]", v).forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.dens === dens)); b.classList.toggle("on", b.dataset.dens === dens); b.onclick = () => { dens = b.dataset.dens; $$("[data-dens]", v).forEach(x => { x.setAttribute("aria-pressed", String(x.dataset.dens === dens)); x.classList.toggle("on", x.dataset.dens === dens); }); draw(); }; });
  $("#k-sort", v).value = F.sort;
  const bind = (id, k) => { const el = $("#" + id, v); el.addEventListener("input", () => { F[k] = el.value; F.page = 0; draw(); }); };
  const pre = sessionStorage.getItem("nabiad_chq_ac"); if (pre) { sessionStorage.removeItem("nabiad_chq_ac"); F.code = pre; $("#k-c", v).value = pre; }
  pbBind(v, "k", PF, () => { F.page = 0; draw(); }, PBO);
  for (const [id, key] of Object.entries(filterFields)) {
    if ($("#" + id, v)) bind(id, key);
  }
  bind("k-sort", "sort");
  $("#k-reset", v).onclick = () => {
    for (const [id, key] of Object.entries(filterFields)) {
      F[key] = "";
      const field = $("#" + id, v);
      if (field) field.value = "";
    }
    F.page = 0; F.sort = "newest"; grp = dateBy = "";
    $("#k-sort", v).value = "newest"; $("#k-group", v).value = ""; $("#k-dateby", v).value = "";
    $("#k-q", v).focus();
    draw();
  };
  const turnPage = step => {
    F.page += step;
    draw();
    $("#k-count", v).focus();
  };
  $("#k-prev", v).onclick = () => turnPage(-1);
  $("#k-next", v).onclick = () => turnPage(1);
  if ($("#k-verify", v)) $("#k-verify", v).onclick = () => S.statementReady
    ? statementModal(draw)
    : toast(bi("স্টেটমেন্ট যাচাই চালু নেই। ডাটাবেস সেটআপ ও সংযোগ দেখুন।", "Statement verification is unavailable. Check the database setup and connection."), "err");
  let chipMo = null;
  { const flt = $(".cflt", v), more = $("#k-more", v), cnt = () => { const n = ["k-c", "k-s", "k-u", "k-vf"].filter(id => { const el = $("#" + id, v); return el && el.value; }).length; $("#k-moren", v).textContent = n || ""; };
    more.onclick = () => { const on = !flt.classList.contains("k-open"); flt.classList.toggle("k-open", on); more.setAttribute("aria-expanded", String(on)); };
    flt.addEventListener("change", cnt); chipMo = new MutationObserver(cnt); chipMo.observe($("#k-chips", v), { childList: true }); cnt(); }
  $("#k-x", v).onclick = () => exportChequesXlsx(sorted(withStatus(filt())), `Cheques_${PF.m === "all" ? today() : pbRange(PF).join("_to_")}.xlsx`, $("#k-x", v));
  $("#k-p", v).onclick = () => {
    const arr = withStatus(filt()).sort((x, y) => x.date.localeCompare(y.date) || x.code.localeCompare(y.code)), live = arr.filter(isLive), am = accMap(); if (!arr.length) return toast("ডাটা নেই", "err");
    const [pa, pb] = pbRange(PF), f = PF.m === "all" ? arr[0].date : pa, t = PF.m === "all" ? arr[arr.length - 1].date : pb, flt = [F.code && esc(F.code), F.status && esc(F.status), F.purpose && esc(F.purpose.split(" (")[0]), F.verification === "yes" ? "Verified" : F.verification === "no" ? "Unverified" : "", F.q && `"${esc(F.q)}"`].filter(Boolean).join(" · ");
    printSheet(repSheet("k-sheet", "Cheque List · চেক তালিকা" + (flt ? " · " + flt : ""), f, t,
      repKpi([[`Cheques · live`, `${live.length} <small>/ ${arr.length}</small>`, "k1"], ["Live Amount", "৳ " + money(sumAmt(live)), "k3"], ["Pending", `${arr.filter(c => c.status === "Pending").length} · ৳ ${money(sumAmt(arr.filter(c => c.status === "Pending")))}`, ""], ["Cleared", `${arr.filter(c => c.status === "Cleared").length} · ৳ ${money(sumAmt(arr.filter(c => c.status === "Cleared")))}`, ""]]),
      repOne(repBox(`Cheques (${arr.length})`, ["~Date", "~A/C · Cheque", "~Holder", "Amount", "~Purpose / Detail", "Status", "~Statement"], arr.map(c => `<tr><td class="cd">${dmy(c.date)}</td><td><b>${esc(c.code)}</b> #${esc(c.no)}</td><td>${esc((am[c.code] || {}).holder || "")}</td><td class="r num b">${money(c.amount)}</td><td>${esc(c.purpose.split(" (")[0])}${c.party || c.taker || c.remarks ? `<div class="mut" style="font-size:10px">${esc([c.party, c.taker, c.remarks].filter(Boolean).join(" · "))}</div>` : ""}</td><td class="r">${esc(c.status)}</td><td>${statementLabel(c)}</td></tr>`).join(""), `<tr class="tot"><td colspan="3">TOTAL (live)</td><td class="r num">${money(sumAmt(live))}</td><td colspan="3"></td></tr>`)) + statementReportBlock(arr)), `Cheque_List_${f}_${t}`);
  };
  draw();
  const onKey = e => {
    if (!$("#k-tab", v)?.isConnected || e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".mback")) return;
    const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    const key = e.key.toLowerCase(), rows = $$("#k-tab tbody tr[data-register-id]", v), idx = rows.findIndex(r => r.dataset.registerId === activeRow);
    const move = d => { if (!rows.length) return; const n = idx < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, idx + d)); activeRow = rows[n].dataset.registerId; rows.forEach(r => r.classList.toggle("k-act", r.dataset.registerId === activeRow)); rows[n].scrollIntoView({ block: "nearest" }); };
    if (key === "/") { e.preventDefault(); $("#k-q", v).focus(); $("#k-q", v).select(); }
    else if (key === "j" || (key === "arrowdown" && t.tagName !== "BUTTON")) { e.preventDefault(); move(1); }
    else if (key === "k" || (key === "arrowup" && t.tagName !== "BUTTON")) { e.preventDefault(); move(-1); }
    else if ((key === "enter" || key === "o") && activeRow && t.tagName !== "BUTTON" && t.tagName !== "A") { e.preventDefault(); openRow(activeRow); }
  };
  document.addEventListener("keydown", onKey);
  let refreshing = false;
  const poll = setInterval(async () => {
    if (document.hidden || refreshing || document.querySelector(".mback") || document.activeElement === $("#k-q", v)) return;
    refreshing = true; try { await quietReload(draw); } catch { } finally { refreshing = false; }
  }, 30000);
  return () => { clearInterval(poll); chipMo?.disconnect(); document.removeEventListener("keydown", onKey); };
}

/* ---------- daily closing ---------- */
const isFri = d => new Date(d + "T00:00:00").getDay() === 5;
const stepDay = (d, n) => { let x = addDays(d, n); if (CFG.SKIP_FRIDAY !== false && isFri(x)) x = addDays(x, n); return x; };
const workGap = (a, b) => { let n = 0; for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (!isFri(d)) n++; return n; };
const fmtIn = n => n === null || n === undefined || n === "" || isNaN(n) ? "" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const same = (a, b) => Math.abs(num(a) - num(b)) < 0.005;
/* Previous | Date | Next on one line */
function dateNav(id, date) {
  return `<div class="dnav"><button class="btn" id="${id}-p" title="আগের দিন (শুক্রবার বাদ)">‹ আগের</button><input class="in big" type="date" id="${id}-d" value="${date}" aria-label="${bi("তারিখ", "Date")}"><button class="btn" id="${id}-n" title="পরের দিন (শুক্রবার বাদ)">পরের ›</button></div>`;
}
function bindDateNav(v, id, draw) {
  const d = $(`#${id}-d`, v); d.onchange = draw;
  $(`#${id}-p`, v).onclick = () => { d.value = stepDay(d.value, -1); draw(); };
  $(`#${id}-n`, v).onclick = () => { d.value = stepDay(d.value, 1); draw(); };
}
const searchBox = (id, ph, extra = "") => `<div class="srch"><label class="si">${ico("search")}<input class="in" id="${id}" placeholder="${ph}" autocomplete="off" type="search"></label>${extra}</div>`;
const accHay = a => norm([a.code, a.holder, a.bank, a.branch, a.acno, a.type].join(" "));

/* drafts: kept on this device automatically, and on the server when "ড্রাফট সেভ" is pressed */
const DRAFT_KEY = d => "nabiad_draft_" + d;
const Draft = {
  local(d) { try { return JSON.parse(localStorage.getItem(DRAFT_KEY(d)) || "null"); } catch { return null; } },
  saveLocal(d, rows) {
    try {
      localStorage.setItem(DRAFT_KEY(d), JSON.stringify({ rows, at: new Date().toISOString(), by: S.me.name, local: true }));
      return true;
    } catch { return false; }
  },
  dropLocal(d) { try { localStorage.removeItem(DRAFT_KEY(d)); } catch { } },
  localDates() { const o = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("nabiad_draft_")) o.push(k.slice(13)); } return o.sort(); },
  async get(d) {
    const l = this.local(d); let s = null;
    if (navigator.onLine || DEMO) { try { s = await API.getDraft(d); } catch (e) { console.warn("draft", e); } }
    if (l && s) return new Date(l.at) > new Date(s.at) ? l : s; return l || s;
  },
  async drop(d) { this.dropLocal(d); try { await API.deleteDraft(d); } catch { } }
};

async function vClosing(v) {
  const t = today(); let date = S.lastBal && S.lastBal < t ? stepDay(S.lastBal, 1) : t;
  if (date > t) date = t;
  const searchLabel = bi("ব্যাংক অ্যাকাউন্ট খুঁজুন", "Search bank accounts");
  const reviews = [["all", bi("সব A/C", "All accounts")], ["mv", bi("লেনদেন", "Activity")], ["diff", bi("অমিল", "Differences")], ["remarks", bi("মন্তব্য বাকি", "Remarks needed")]];
  v.innerHTML = head("ব্যাংক ক্লোজিং", `<a class="btn cb-action cb-account-link" id="c-account-link" href="#/accounts">${ico("card")}<span class="lb">${bi("অ্যাকাউন্ট", "Account")}</span></a><a class="btn cb-action" id="c-report-link" href="#/reports">${ico("chart")}<span class="lb">${bi("রিপোর্ট", "Report")}</span></a><a class="btn cb-action cb-summary-link" id="c-summary-link" href="#/cashchk">${ico("list")}<span class="lb">${bi("সামারি", "Summary")}</span></a>`, "bc-head") + `<div class="card tbar navcard bc-controls">${dateNav("c", date)}
    ${searchBox("c-q", bi("কোড, হোল্ডার, ব্যাংক, A/C নং…", "Code, holder, bank, A/C no…"))}
    <div class="bc-filters" role="group" aria-label="${bi("অ্যাকাউন্ট ফিল্টার", "Account filters")}" hidden>${reviews.map(([key, label]) => `<button type="button" class="btn sm" data-review="${key}" aria-pressed="${key === "all"}">${label} <span class="bc-count"></span></button>`).join("")}</div>
    <div class="bc-context" hidden><div id="c-msg" role="status" hidden></div><div id="c-linked"></div></div></div>
    <div id="c-body" class="bc-workspace"><div class="card empty">${bi("লোড হচ্ছে…", "Loading…")}</div></div>`;
  const body = $("#c-body", v), query = $("#c-q", v), msg = $("#c-msg", v);
  const context = $(".bc-context", v), linked = $("#c-linked", context), filters = $(".bc-filters", v);
  const reviewButtons = $$("[data-review]", filters);
  $("#c-report-link", v).onclick = () => sessionStorage.setItem("nabiad_bank_report_date", date);
  $("#c-summary-link", v).onclick = () => sessionStorage.setItem("nabiad_cash_date", date);
  query.setAttribute("aria-label", searchLabel);
  $("#c-d", v).setAttribute("aria-label", bi("ক্লোজিংয়ের তারিখ", "Closing date"));
  const dateControls = ["#c-p", "#c-d", "#c-n"].map(s => $(s, v));
  let autoT, pendingDraft, revision = 0, saving = false, review = "all";
  let statusToast, draftState, gapToastKey;
  const notifyStatus = (message, kind = "info") => {
    statusToast?.remove();
    statusToast = toast(message, kind);
    statusToast.setAttribute("role", kind === "err" ? "alert" : "status");
  };
  const setDraftState = (state, message, kind) => {
    if (draftState === state && !message) return;
    draftState = state;
    notifyStatus(message || (state === "local"
      ? bi("ড্রাফট · এই ডিভাইস", "Draft · This device")
      : bi("ড্রাফট · সার্ভারে সেভ", "Draft · Saved online")), kind);
  };
  function flushDraft() {
    clearTimeout(autoT);
    if (!pendingDraft) return;
    const stored = Draft.saveLocal(pendingDraft.date, pendingDraft.rows);
    pendingDraft = null;
    return stored;
  }
  async function draw(saved = false) {
    if (saving) return;
    const date = $("#c-d", v).value;
    if (!date) return;
    flushDraft();
    const id = ++revision, current = () => id === revision && body.isConnected;
    statusToast?.remove();
    draftState = null;
    query.oninput = null;
    context.hidden = filters.hidden = true;
    body.innerHTML = `<div class="card empty">${bi("লোড হচ্ছে…", "Loading…")}</div>`;
    let prev, ex;
    try { if (!navigator.onLine && !DEMO) throw new Error("offline"); [prev, ex] = await Promise.all([API.prevBalances(date), API.balancesOn(date)]); ex = { ...ex, ...pendingBal(date) }; }
    catch (e) {
      if (!current()) return;
      if (!isNetErr(e) && e.message !== "offline") {
        body.innerHTML = `<div class="card"><div class="alert rd">${bi("ব্যালেন্স লোড হয়নি।", "Could not load balances.")} ${esc(e.message || "")}</div><button class="btn" id="c-retry">${bi("আবার চেষ্টা করুন", "Retry")}</button></div>`;
        $("#c-retry", body).onclick = () => draw();
        return;
      }
      const pds = pendingBalDates().filter(x => x < date).sort(), pd = pds.pop();
      prev = pd && (!S.snap || pd > S.snap.date) ? { date: pd, map: pendingBal(pd) } : S.snap && S.snap.date < date ? { date: S.snap.date, map: S.snap.map } : { date: null, map: {} };
      ex = pendingBal(date);
      if (!prev.date) { body.innerHTML = `<div class="alert am">ইন্টারনেট নেই এবং আগের দিনের ব্যালেন্স এই ডিভাইসে জমা নেই। একবার অনলাইনে ক্লোজিং পাতা খুললে পরে অফলাইনেও চলবে।</div>`; return; }
    }
    if (!current()) return;
    const has = Object.values(ex).some(r => r.total != null);
    const canEdit = moduleCan("bank", "edit", false), canEntry = moduleCan("bank", "entry");
    const accs = S.accounts.filter(a => a.daily && (a.status === "Active" || ex[a.code]) && (!has || canEntry || ex[a.code]?.total != null)).sort((a, b) => String(a.bank || "~").localeCompare(String(b.bank || "~"), "en", { sensitivity: "base" }) || String(a.code).localeCompare(String(b.code), "en", { numeric: true, sensitivity: "base" })); /* bank A–Z, then A/C code A–Z */
    const locked = has ? !canEdit || Object.values(ex).some(r => r.pending) : !canEntry;
    const draft = has ? null : await Draft.get(date); const dr = draft?.rows || {};
    /* Debit/Withdraw ← Cash Review "Total Bank" · Credit/Deposit ← approved Collection + Cash Review "Bank" (per A/C, this date) */
    const [ce, colRows] = await Promise.all([cashEff(date), API.dcolRange(date, date).catch(() => null)]);
    if (!current()) return;
    const srcOk = ce.ok && colRows !== null, aDr = cashAccSum(ce.src, "bank_in"), aCb = cashAccSum(ce.src, "bank_out"), aCc = {};
    (colRows || []).forEach(r => { if (r.date === date && r.status === "approved" && r.account) aCc[r.account] = (aCc[r.account] || 0) + (+r.amount || 0); });
    const gap = prev.date ? workGap(prev.date, date) : 0;
    const queued = Object.values(ex).some(r => r.pending);
    if (draft) draftState = DEMO || draft.local ? "local" : "online"; /* passive: no popup on page open */
    else if (queued) notifyStatus(bi("ফাইনাল · সিঙ্ক বাকি", "Final · Pending sync"));
    else if (saved) notifyStatus(bi("ক্লোজিং সেভ হয়েছে", "Closing saved"), "ok");
    const msgs = [];
    if (saved) msgs.push(`<div class="alert gr bc-notice"><span>${queued ? bi("এই ডিভাইসে সেভ হয়েছে", "Saved on this device") : bi("ক্লোজিং সেভ হয়েছে", "Closing saved")}</span>${queued ? "" : `<a class="btn sm" href="#/crep" data-go="crep">${ico("img")} ${bi("ব্যালেন্স স্ন্যাপশট", "Balance Snapshot")}</a>`}</div>`);
    if (has && !queued) msgs.push(`<div class="alert ${locked ? "rd" : "am"}">${locked ? "🔒 " + bi("এই তারিখের ব্যালেন্স ফাইনাল সেভ হয়েছে। বদলাতে Admin কে বলুন।", "This date is finalized. Ask an Admin to change it.") : "⚠ " + bi("এই তারিখ ফাইনাল সেভ আছে। সেভ করলে নতুন মান বসবে।", "This date is already finalized. Saving will replace the values.")}</div>`);
    if (statusToast?.dataset.gap) statusToast.remove();
    if (!has && prev.date && gap && gapToastKey !== date) {
      gapToastKey = date; /* once per opened date, replaces the previous popup: a short popup instead of a permanent line */
      notifyStatus(`${bi("আগের ডাটা:", "Previous data:")} ${dmy(prev.date)} · ${bi("মাঝে " + gap + " কর্মদিবসের ডাটা নেই", gap + " working days of data missing in between")}`, "err");
      statusToast.dataset.gap = "1";
    }
    if (draft && !locked) msgs.push(`<div class="alert vi bc-notice"><span>${bi("ড্রাফট লোড হয়েছে", "Draft loaded")} · ${esc(draft.by || "")} · ${new Date(draft.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span><button type="button" class="btn sm" id="c-dd">${bi("ড্রাফট বাদ দিন", "Discard draft")}</button></div>`);
    if (isFri(date) && !has) msgs.push(`<div class="alert am">${bi("শুক্রবার — সাধারণত ব্যাংক বন্ধ থাকে। দরকার না হলে \"পরের ›\" চাপুন।", "Friday — banks are usually closed. Press \"Next ›\" if you do not need this day.")}</div>`);
    if (!srcOk) msgs.push(`<div class="alert am">⚠ ${bi("লিংক করা ডাটা পুরোপুরি লোড হয়নি। ফাইনাল সেভের আগে হিসাব মতে ব্যালেন্স যাচাই করুন।", "Some linked data could not load. Review the expected balance before finalizing.")}</div>`);
    msg.innerHTML = msgs.join("");
    msg.hidden = !msgs.length;
    const discard = $("#c-dd", msg);
    if (discard) discard.onclick = async () => {
      if (saving || !ask("এই তারিখের ড্রাফট মুছে আগের দিনের ক্লোজিং থেকে নতুন করে শুরু করবেন?")) return;
      setBusy(true);
      try {
        await API.deleteDraft(date);
        pendingDraft = null;
        clearTimeout(autoT);
        Draft.dropLocal(date);
      } catch (e) {
        if (current()) toast(bi("ড্রাফট বাদ দেওয়া যায়নি। আবার চেষ্টা করুন।", "Could not discard the draft. Try again."), "err");
        return;
      } finally { setBusy(false); }
      if (current()) draw();
    };
    const rows = accs.map(a => {
      const p = prev.map[a.code] || {}, e = ex[a.code] || {}, d = dr[a.code] || {};
      const src = has ? e : d;
      return { a, code: a.code, holder: a.holder, prevT: p.total || 0, prevB: p.block || 0, adr: aDr[a.code] || 0, acc: aCc[a.code] || 0, acb: aCb[a.code] || 0, od: src.od || 0, odp: src.odp || 0,
        total: has ? e.total : (d.tot ?? null), block: has ? (e.block ?? 0) : (d.blk ?? p.block ?? 0), remark: src.remark ?? src.rem ?? "" };
    });
    const B = a => brandOf(a);
    const mapped = new Set(accs.map(a => a.code)), lost = (m, skip) => Object.entries(m).filter(([c]) => !mapped.has(c) && !(skip && skip(c))).reduce((q, [, x]) => q + x, 0);
    const lostDr = lost(aDr), lostCb = lost(aCb), lostCc = lost(aCc, c => String(c).trim().toLowerCase() === "cash");
    const linkedTotal = field => rows.reduce((sum, row) => sum + row[field], 0);
    const amount = (ok, field) => ok ? "৳ " + money(linkedTotal(field)) : "—";
    const stTxt = !ce.ok ? (ce.src ? bi("এই ডিভাইসের ড্রাফট", "Local draft") : bi("ডাটা পাওয়া যায়নি", "Unavailable")) : ce.state === "final" ? bi("ফাইনাল", "Final") : ce.state === "draft" ? bi("ড্রাফট", "Draft") : bi("এন্ট্রি নেই", "No entry");
    const linkBox = `<div class="clink"><div class="cl-h"><b>${bi("লিংক করা লেনদেন", "Linked transactions")}</b></div>
      <div class="cl-g"><span class="c-dr"><i>${bi("ডেবিট", "Debit")}</i><em>${bi("ক্যাশ যাচাই", "Cash Review")} · ${stTxt}</em><b class="num">${amount(ce.ok || ce.src, "adr")}</b></span><span class="c-cr"><i>${bi("ক্রেডিট", "Credit")}</i><em>${bi("অনুমোদিত কালেকশন", "Approved Collection")}</em><b class="num">${amount(colRows !== null, "acc")}</b></span><span class="c-cr"><i>${bi("ক্রেডিট", "Credit")}</i><em>${bi("ক্যাশ যাচাই", "Cash Review")}</em><b class="num">${amount(ce.ok || ce.src, "acb")}</b></span></div>
      ${lostDr || lostCb || lostCc ? `<div class="cl-w">${bi("দৈনিক ক্লোজিংয়ের A/C-তে লিংক হয়নি", "Unlinked to a daily-closing account")} · ${[lostDr ? `Cash Review debit ৳ ${money(lostDr)}` : "", lostCb ? `Cash Review credit ৳ ${money(lostCb)}` : "", lostCc ? `Collection ৳ ${money(lostCc)}` : ""].filter(Boolean).join(" · ")}</div>` : ""}</div>`;
    linked.innerHTML = linkBox;
    context.hidden = false;
    const tiles = [[4, bi("মোট ক্লোজিং", "Closing total")], [3, bi("হিসাব মতে", "Expected balance")], [5, bi("ব্লক / লিয়েন", "Blocked / lien")], [6, bi("ব্যবহারযোগ্য", "Usable balance")]];
    const autoDr = r => r.adr ? `<span><em>${bi("ক্যাশ যাচাই", "Cash Review")}</em> <b class="num">${money(r.adr)}</b></span>` : `<span class="mut">—</span>`;
    const autoCr = r => (r.acc || r.acb) ? `${r.acc ? `<span><em>${bi("কালেকশন", "Collection")}</em> <b class="num">${money(r.acc)}</b></span>` : ""}${r.acb ? `<span><em>${bi("ক্যাশ জমা", "Cash Deposit")}</em> <b class="num">${money(r.acb)}</b></span>` : ""}` : `<span class="mut">—</span>`;
    body.innerHTML = `<div class="bc-summary" aria-label="${bi("দিনের মোট", "Daily totals")}">${tiles.map(([i, label]) => `<div class="card bc-kpi" data-kpi="${i}"><span>${label}</span><strong class="num"></strong></div>`).join("")}</div>
    <section class="card bc-register" aria-label="${bi("অ্যাকাউন্ট পর্যালোচনা", "Account review")}">
    <div class="bc-review">${locked ? "" : `<button type="button" class="bc-info" id="c-tip" aria-expanded="false" aria-controls="c-extra-help">${ico("info")}<span>${bi("টিপ", "Tip")}</span></button>`}<span class="bc-dt" id="c-dt">${new Date(date + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span><span class="mut sm" id="c-shown" role="status"></span>${locked ? "" : `<div class="bc-tip" id="c-extra-help" role="tooltip" hidden><p>${bi("অতিরিক্ত ডেবিট বা ক্রেডিট দিতে আগে ওই A/C-এর ব্যাংক ক্লোজিং লিখুন।", "Enter the account’s Bank Closing amount to enable extra debit and credit.")}</p><p>${bi("সরাসরি হিসাব লেখা যায়: 4,93,582+500 বা 1,20,000-10000", "You can type a sum directly: 4,93,582+500 or 1,20,000-10000")}</p></div>`}</div>
    <div id="c-empty" class="empty" hidden>${bi("এই ফিল্টারে কোনো অ্যাকাউন্ট নেই", "No accounts match these filters")}</div>
    <div class="tw cards closing bc-table"><table id="ct"><thead><tr><th>#</th><th>A/C</th><th class="r">আগের ক্লোজিং</th><th class="r c-dr">${bi("ডেবিট / উত্তোলন", "Debit / Withdraw")}</th><th class="r c-cr">${bi("ক্রেডিট / জমা", "Credit / Deposit")}</th><th class="r">হিসাব মতে</th><th class="r c-bk">ব্যাংক ক্লোজিং</th><th class="r">${bi("ব্লক", "Block")}</th><th class="r">${bi("ব্যবহারযোগ্য", "Usable")}</th><th class="r">${bi("অমিল", "Variance")}</th><th>মন্তব্য</th></tr></thead><tbody>
    ${rows.map((r, i) => { const b = B(r.a); const bk = r.a.bank || bi("অন্যান্য", "Other"), first = i === 0 || (rows[i - 1].a.bank || "") !== (r.a.bank || ""); const gh = first ? `<tr class="gh"><td colspan="11" data-l=""><b>${esc(bk)}</b> <span class="gn">${rows.filter(y => (y.a.bank || "") === (r.a.bank || "")).length}</span></td></tr>` : ""; return gh + `<tr data-i="${i}" style="--b1:${b.c1}"><td class="mut">${i + 1}</td><td class="acc-c" style="--b1:${b.c1}"><b>${esc(r.code)}</b> <span class="mvdot" aria-label="${bi("লেনদেন", "Activity")}" hidden>●</span><div class="mut sm">${esc(r.holder)}</div></td><td class="r num">${money(r.prevT)}</td>
     <td class="c-dr"><div class="au">${autoDr(r)}</div><input class="cell od" ${locked ? "" : 'aria-describedby="c-extra-help"'} aria-label="${esc(r.code)} · ${bi("অতিরিক্ত ডেবিট", "Additional debit")}" value="${fmtIn(r.od || "")}" inputmode="decimal" placeholder="${bi("অতিরিক্ত", "Extra")}" ${locked ? "disabled" : ""}><div class="eff num"></div></td>
     <td class="c-cr"><div class="au">${autoCr(r)}</div><input class="cell odp" ${locked ? "" : 'aria-describedby="c-extra-help"'} aria-label="${esc(r.code)} · ${bi("অতিরিক্ত ক্রেডিট", "Additional credit")}" value="${fmtIn(r.odp || "")}" inputmode="decimal" placeholder="${bi("অতিরিক্ত", "Extra")}" ${locked ? "disabled" : ""}><div class="eff num"></div></td>
     <td class="r num exp"></td><td class="c-bk"><input class="cell tot" aria-label="${esc(r.code)} · ${bi("ব্যাংক ক্লোজিং", "Bank closing")}" value="${r.total == null ? "" : fmtIn(r.total)}" data-dirty="${r.total == null ? "" : "1"}" inputmode="decimal" ${locked ? "disabled" : ""}></td><td><input class="cell blk" aria-label="${esc(r.code)} · ${bi("ব্লক", "Blocked amount")}" value="${fmtIn(r.block || "")}" inputmode="decimal" ${locked ? "disabled" : ""}></td>
     <td class="r num usa b"></td><td class="r num dif"></td><td><input class="cell t rem" aria-label="${esc(r.code)} · ${bi("মন্তব্য", "Remarks")}" value="${esc(r.remark)}" ${locked ? "disabled" : ""}></td></tr>`; }).join("")}
    <tr class="tot"><td></td><td>মোট <span class="mut sm" id="T-n"></span></td><td class="r num" id="T0"></td><td class="r num c-dr" id="T1"></td><td class="r num c-cr" id="T2"></td><td class="r num" id="T3"></td><td class="r num c-bk t-bank" id="T4"></td><td class="r num" id="T5"></td><td class="r num t-usa" id="T6"></td><td class="r num t-diff" id="T7"></td><td></td></tr></tbody></table></div>
    ${locked || !rows.length ? "" : `<div class="cbar entry-actions"><label class="bc-bsrch">${ico("search")}<input id="c-bq" type="search" autocomplete="off" placeholder="${bi("খুঁজুন — কোড, হোল্ডার, ব্যাংক", "Search code, holder, bank")}" aria-label="${bi("অ্যাকাউন্ট খুঁজুন", "Search accounts")}"></label><div class="bc-bartot" id="c-bartot" aria-live="off"><span class="bt-n">${bi("মোট", "Total")} <b id="bt-n"></b></span><span>${bi("ক্লোজিং", "Closing")} <b id="bt-4" class="num"></b></span><span>${bi("ব্যবহারযোগ্য", "Usable")} <b id="bt-6" class="num bt-usa"></b></span><span>${bi("অমিল", "Variance")} <b id="bt-7" class="num"></b></span></div><button type="button" class="btn lg fix" id="c-preview">${ico("eye")} <span>${bi("প্রিভিউ", "Preview")}</span></button>${has ? "" : `<button type="button" class="btn lg fix" id="c-draft">${ico("edit")} <span data-save-label>${bi("ড্রাফট সেভ", "Save draft")}</span></button>`}<button type="button" class="btn pri lg fix" id="c-save">${ico("save")} <span data-save-label>${bi("সেভ", "Save")}</span></button><div class="hint" id="c-err" role="alert"></div></div>`}
    </section>`;
    [...$$("[data-go]", body), ...$$("[data-go]", msg)].forEach(a => a.onclick = () => {
      const key = {crep: "nabiad_crep_date"}[a.dataset.go];
      if (key) sessionStorage.setItem(key, date);
    });
    const trs = $$("#ct tbody tr[data-i]", body);
    const stats = $$("[data-kpi]", body);
    const cells = trs.map(tr => ({
      tr, r: rows[+tr.dataset.i], odI: $(".od", tr), odpI: $(".odp", tr), ti: $(".tot", tr),
      blkI: $(".blk", tr), remI: $(".rem", tr), eff: $$(".eff", tr), expO: $(".exp", tr),
      usaO: $(".usa", tr), difO: $(".dif", tr), dot: $(".mvdot", tr)
    }));
    const accountKeys = rows.map(({a}) => [a.code, a.holder, a.bank, a.branch, a.acno, a.type].map(chequeSearchKey));
    const needsRemark = r => r._chg && !r._rem;
    const filter = (keepFocus = false) => {
      const q = chequeSearchKey(query.value);
      let visible = 0;
      cells.forEach(({tr, r}, i) => {
        const ok = (!q || accountKeys[i].some(key => key.includes(q))) &&
          (review === "all" || (review === "diff" && r._chg) || (review === "remarks" && needsRemark(r)) || (review === "mv" && r._mv));
        const show = ok || (keepFocus && tr.contains(document.activeElement));
        tr.style.display = show ? "" : "none";
        if (show) visible++;
      });
      $$("#ct tbody tr.gh", body).forEach(gh => { let n = gh.nextElementSibling, any = false; while (n && !n.classList.contains("gh") && !n.classList.contains("tot")) { if (n.style.display !== "none") any = true; n = n.nextElementSibling; } gh.style.display = any ? "" : "none"; });
      $("#c-shown", body).textContent = bi(`${rows.length}টির মধ্যে ${visible}টি`, `${visible} of ${rows.length} accounts`);
      $("#c-empty", body).hidden = visible > 0;
      reviewButtons.forEach(btn => btn.setAttribute("aria-pressed", btn.dataset.review === review));
    };
    const actions = $(".bc-register .cbar", body);
    const validClosing = input => {
      return !!input.dataset.dirty && exprOk(input.value);
    };
    const setExtraInputs = ({odI, odpI, ti}) => {
      odI.disabled = odpI.disabled = saving || locked || !validClosing(ti) || (has && !ti.dataset.edited);
    };
    const setBusy = (busy, button) => {
      saving = busy;
      [...dateControls, ...$$("#c-draft, #c-save, #ct input", body), ...(discard ? [discard] : [])].forEach(el => { el.disabled = busy || (locked && el.matches("#ct input")); });
      cells.forEach(setExtraInputs);
      if (actions) actions.setAttribute("aria-busy", String(busy));
      const label = button && $("[data-save-label]", button);
      if (label) {
        label.dataset.idle ||= label.textContent;
        label.textContent = busy ? bi("সেভ হচ্ছে…", "Saving…") : label.dataset.idle;
      }
    };
    const calc = (keepFocus = false) => {
      const T = Array(8).fill(0), counts = {all: rows.length, mv: 0, diff: 0, remarks: 0};
      cells.forEach(cell => {
        const {tr, r, odI, odpI, ti, blkI, remI, eff, expO, usaO, difO, dot} = cell;
        const closingSet = validClosing(ti);
        const draftDebit = ev(odI.value), draftCredit = ev(odpI.value);
        const od = closingSet ? draftDebit : 0, odp = closingSet ? draftCredit : 0, blk = ev(blkI.value);
        const dr = r.adr + od, cr = r.acc + r.acb + odp, exp = r.prevT - dr + cr;
        if (!ti.dataset.dirty && document.activeElement !== ti) ti.value = fmtIn(exp);
        const tot = closingSet ? ev(ti.value) : exp;
        setExtraInputs(cell);
        const diff = tot - exp, usa = tot - blk, chg = Math.abs(diff) > 0.001;
        const mv = !!(r.adr || r.acc || r.acb || od || odp);
        ti.classList.toggle("chg", chg); blkI.classList.toggle("chg", !same(blk, r.prevB));
        odI.classList.toggle("chg", od !== 0); odpI.classList.toggle("chg", odp !== 0);
        eff[0].textContent = r.adr && od ? "= " + money(dr) : "";
        eff[1].textContent = (r.acc || r.acb) && odp ? "= " + money(cr) : "";
        tr.classList.toggle("chgrow", chg);
        dot.hidden = !mv;
        expO.textContent = money(exp);
        usaO.textContent = money(usa);
        difO.textContent = chg ? money(diff) : "0";
        difO.className = "r num dif " + (chg ? "diffx" : "diff0");
        [r.prevT, dr, cr, exp, tot, blk, usa, diff].forEach((n, i) => T[i] += n);
        Object.assign(r, { _od: od, _odp: odp, _draftDebit: draftDebit, _draftCredit: draftCredit, _tot: tot, _blk: blk, _rem: remI.value.trim(), _chg: chg, _mv: mv, _dirty: closingSet });
        remI.required = chg && !locked;
        remI.setAttribute("aria-invalid", String(needsRemark(r) && !locked));
        counts.mv += Number(mv);
        counts.diff += Number(chg);
        counts.remarks += Number(needsRemark(r));
      });
      T.forEach((n, i) => $("#T" + i, body).textContent = money(n));
      stats.forEach(el => $("strong", el).textContent = "৳ " + money(T[Number(el.dataset.kpi)]));
      $("#T-n", body).textContent = `(${rows.length})`;
      const bt = $("#c-bartot", body); if (bt) { $("#bt-n", bt).textContent = `(${rows.length})`; [4, 6, 7].forEach(i => { $("#bt-" + i, bt).textContent = money(T[i]); }); $("#bt-7", bt).className = "num " + (Math.abs(T[7]) > 0.001 ? "bt-bad" : ""); }
      reviewButtons.forEach(btn => $(".bc-count", btn).textContent = counts[btn.dataset.review]);
      filter(keepFocus);
    };
    const collect = () => Object.fromEntries(rows.map(r => [r.code, { od: r._draftDebit, odp: r._draftCredit, tot: r._dirty ? r._tot : null, blk: r._blk || 0, rem: r._rem || "" }]));
    const autosave = () => {
      if (has || saving) return;
      pendingDraft = {date, rows: collect()};
      clearTimeout(autoT);
      autoT = setTimeout(() => {
        const stored = flushDraft();
        if (!current()) return;
        if (stored) draftState = "local"; /* silent autosave; only failures are announced */
        else if (draftState !== "failed") setDraftState("failed",
          bi("ডিভাইসে ড্রাফট সেভ হয়নি। Save draft চাপুন।", "Could not save on this device. Use Save draft to retry."), "err");
      }, 700);
    };
    /* "= 4,058" under a cell while an expression such as 3,558+500 is being typed */
    const xhint = inp => {
      if (inp.classList.contains("rem")) return;
      let h = inp.parentElement.querySelector(".xr"); const on = document.activeElement === inp && hasOp(inp.value) && exprOk(inp.value);
      if (!on) { h && h.remove(); return; }
      if (!h) { h = document.createElement("div"); h.className = "xr num"; inp.after(h); }
      h.textContent = "= " + money(ev(inp.value));
    };
    $$("#ct input", body).forEach(input => input.addEventListener("input", () => {
      if (input.classList.contains("tot")) {
        input.dataset.dirty = input.value.trim() === "" ? "" : "1";
        input.dataset.edited = "1";
      }
      calc(true);
      xhint(input);
      autosave();
    }));
    $$("#ct .rem", body).forEach(input => input.addEventListener("blur", event => {
      if (!actions?.contains(event.relatedTarget)) filter();
    }));
    $$("#ct input.cell:not(.rem)", body).forEach(inp => {
      inp.addEventListener("focus", () => inp.select());
      inp.addEventListener("blur", event => {
        if (inp.value.trim() !== "" && (!inp.classList.contains("tot") || validClosing(inp))) inp.value = fmtIn(ev(inp.value)); xhint(inp);
        if (!actions?.contains(event.relatedTarget)) calc();
      });
      inp.addEventListener("keydown", e => { if (e.key !== "Enter") return; e.preventDefault(); let tr = inp.closest("tr").nextElementSibling; while (tr && tr.style.display === "none") tr = tr.nextElementSibling; const cls = [...inp.classList].find(c => ["od", "odp", "tot", "blk"].includes(c)); const nx = tr && $("." + cls, tr); if (nx) nx.focus(); });
    });
    body._tipAc?.abort();
    const tipB = $("#c-tip", body), tipP = $("#c-extra-help", body);
    if (tipB && tipP) {
      const tipAc = new AbortController(); body._tipAc = tipAc;
      const show = on => { tipP.hidden = !on; tipB.setAttribute("aria-expanded", String(on)); };
      const hov = matchMedia("(hover:hover)").matches;
      tipB.onclick = e => { e.stopPropagation(); show(hov ? true : tipP.hidden); };
      if (hov) { tipB.onmouseenter = () => show(true); tipB.onmouseleave = () => show(false); }
      body.addEventListener("click", e => { if (!tipP.hidden && !tipP.contains(e.target)) show(false); }, { signal: tipAc.signal });
      body.addEventListener("keydown", e => { if (e.key === "Escape" && !tipP.hidden) { show(false); tipB.focus(); } }, { signal: tipAc.signal });
    }
    const bq = $("#c-bq", body);
    query.oninput = () => { if (bq) bq.value = query.value; filter(); };
    if (bq) { bq.value = query.value; bq.oninput = () => { query.value = bq.value; filter(); }; }
    reviewButtons.forEach(btn => btn.onclick = () => { review = btn.dataset.review; filter(); });
    calc();
    filters.hidden = false;
    if (locked || !rows.length) return;
    const previewBtn = $("#c-preview", body);
    if (previewBtn) previewBtn.onclick = () => {
      calc(); /* refresh so the report shows exactly what is typed right now (saved or not) */
      const list = rows.map(r => ({ a: r.a, total: r._tot || 0, block: r._blk || 0, remark: r._rem || "" }));
      const name = `Bank_Closing_${date}`, canShare = !!navigator.share;
      modal(`<div class="sn-pv"><div class="sn-pvh noprint"><h2>${bi("ডেইলি ব্যাংক ক্লোজিং রিপোর্ট", "Daily Bank Closing Report")}</h2><button type="button" class="btn sm" data-role="close" aria-label="${bi("বন্ধ", "Close")}">${ico("xmark")}</button></div>
        <div class="sn-pvn noprint">${has ? "" : bi("সেভ না করা মান দিয়ে প্রিভিউ — সেভ করলে এটাই ফাইনাল হবে।", "Preview of the values typed now — not saved yet.")}</div>
        <div class="rep-wrap sn-pvb"><div class="rep-scroll"><div id="pv-wrap">${bankRepHtml("pv-rep", date, list, null, null)}</div></div></div>
        <div class="sn-pva noprint"><button type="button" class="btn cb-action sn-png" id="pv-png">${ico("img")}<span>${bi("ছবি", "Image")}</span></button><button type="button" class="btn cb-action sn-pdf" id="pv-pdf">${ico("print")}<span>${bi("প্রিন্ট PDF", "Print PDF")}</span></button>${canShare ? `<button type="button" class="btn cb-action sn-sh" id="pv-sh">${ico("share")}<span>${bi("শেয়ার", "Share")}</span></button>` : ""}</div></div>`, (root, close) => {
        const rep = () => $("#pv-rep", root), T = list.reduce((q, r) => ({ t: q.t + r.total, b: q.b + r.block }), { t: 0, b: 0 });
        $$('[data-role="close"]', root).forEach(b => b.onclick = close);
        const fit = () => dcFit(root, "pv-rep"); fit(); window.addEventListener("resize", fit);
        const pvMo = new MutationObserver(() => { if (!root.isConnected || !rep()) { window.removeEventListener("resize", fit); pvMo.disconnect(); } });
        pvMo.observe(root, { childList: true });
        $("#pv-png", root).onclick = () => dcPng(rep(), name);
        $("#pv-pdf", root).onclick = () => dcPdf(rep(), name);
        const sh = $("#pv-sh", root); if (sh) sh.onclick = () => dcShare(rep(), name, `${dmy(date)} Bank Closing — Total ৳ ${money0(T.t)} · Block ${money0(T.b)} · Usable ${money0(T.t - T.b)}`);
      });
    };
    if (typeof rcClosingHint === "function") rcClosingHint(body, date, prev.date, rows);
    const saveDraft = $("#c-draft", body), saveFinal = $("#c-save", body);
    if (saveDraft) saveDraft.onclick = async () => {
      if (saving) return;
      calc();
      const draftRows = collect();
      pendingDraft = null;
      clearTimeout(autoT);
      const stored = Draft.saveLocal(date, draftRows);
      statusToast?.remove();
      setBusy(true, saveDraft);
      try {
        await API.saveDraft(date, draftRows);
        if (!current()) return;
        setDraftState(DEMO ? "local" : "online", DEMO
          ? bi("ডিভাইসে ড্রাফট সেভ হয়েছে", "Draft saved on this device")
          : bi("সার্ভারে ড্রাফট সেভ হয়েছে", "Draft saved online"), "ok");
      } catch (e) {
        if (!current()) return;
        setDraftState(stored ? "local" : "failed", stored
          ? bi("অনলাইনে সেভ হয়নি। ড্রাফট এই ডিভাইসে সেভ হয়েছে।", "Online save failed. Draft saved on this device.")
          : bi("ড্রাফট সেভ হয়নি। আবার চেষ্টা করুন।", "Draft could not be saved. Try again."), "err");
      } finally { setBusy(false, saveDraft); }
    };
    saveFinal.onclick = async () => {
      if (saving) return;
      calc(); const err = $("#c-err", body); err.className = "hint rd"; err.textContent = "";
      const missing = cells.filter(({r, ti}) => !r._dirty && (ti.dataset.dirty || r._draftDebit || r._draftCredit));
      if (missing.length) {
        err.textContent = bi("সঠিক ব্যাংক ক্লোজিং লিখুন", "Enter a valid Bank Closing amount") + " · " + missing.map(({r}) => r.code).join(", ");
        query.value = ""; review = "all"; filter();
        const closing = missing[0].ti;
        closing.scrollIntoView({block: "center"}); closing.focus();
        return;
      }
      const bad = rows.filter(needsRemark);
      if (bad.length) {
        err.textContent = bi(`অমিলের মন্তব্য দিন · ${bad.map(r => r.code).join(", ")}`, `Add remarks for differences · ${bad.map(r => r.code).join(", ")}`);
        query.value = ""; review = "remarks"; filter();
        const rem = cells[rows.indexOf(bad[0])].remI;
        rem.scrollIntoView({block: "center"}); rem.focus();
        return;
      }
      const tot = rows.reduce((sum, r) => sum + r._tot, 0), blk = rows.reduce((sum, r) => sum + r._blk, 0);
      const nDiff = rows.filter(r => r._chg).length;
      if (!ask(bi(`${dmy(date)} · ফাইনাল সেভ\nক্লোজিং ৳ ${money(tot)} · ব্লক ৳ ${money(blk)} · ব্যবহারযোগ্য ৳ ${money(tot - blk)}\nঅমিল: ${nDiff} / ${rows.length}${!canEdit ? "\nফাইনাল সেভের পর সম্পাদনার অনুমতি লাগবে।" : ""}`, `${dmy(date)} · Final save\nClosing ৳ ${money(tot)} · Blocked ৳ ${money(blk)} · Usable ৳ ${money(tot - blk)}\nDifferences: ${nDiff} / ${rows.length}${!canEdit ? "\nEditing after final save requires Edit access." : ""}`))) return;
      flushDraft();
      statusToast?.remove();
      setBusy(true, saveFinal);
      try {
        await API.saveBalances(date, rows.map(r => ({ code: r.code, total: r._tot, block: r._blk || null, remark: r._rem, od: r._od, odp: r._odp })), has && canEdit);
      } catch (e) {
        err.textContent = e.message || String(e);
        if (current()) toast(e.message || String(e), "err");
        setBusy(false, saveFinal);
        return;
      }
      if (!S.lastBal || date > S.lastBal) S.lastBal = date;
      await Draft.drop(date);
      refreshBadges();
      setBusy(false, saveFinal);
      if (current()) await draw(true);
    };
  }
  bindDateNav(v, "c", () => { review = "all"; return draw(); });
  await draw();
  return () => { ++revision; body._tipAc?.abort(); statusToast?.remove(); flushDraft(); };
}

/* ---------- closing report + account history ---------- */
/* Daily Bank Closing Report card — shared by Balance Snapshot and the Bank Closing preview */
function bankRepHtml(id, date, rows, by, filteredOf) {
  const T = rows.reduce((q, r) => ({ t: q.t + r.total, b: q.b + r.block }), { t: 0, b: 0 }), usaN = rows.filter(r => r.total - r.block > 0).length, filtered = filteredOf != null && filteredOf !== rows.length, all = filteredOf;
  rows.forEach((r, i) => r.n = i + 1);
  return `<div class="rep" id="${id}">
      ${dcHead("Daily Bank Closing Report · ব্যাংক ক্লোজিং রিপোর্ট" + (filtered ? ` · Filtered ${rows.length}/${all}` : ""), date, date)}
      <div class="rep-kpi"><div><span>Accounts</span><b>${rows.length}</b></div><div class="k1"><span>Total Balance</span><b>৳ ${money0(T.t)}</b></div><div class="k2"><span>Block / Lien</span><b>৳ ${money0(T.b)}</b></div><div class="k3"><span>Usable (${usaN} A/C)</span><b>৳ ${money0(T.t - T.b)}</b></div></div>
      <table class="rep-t grp-t"><thead><tr><th class="r">#</th><th>A/C Code</th><th>Account Holder</th><th class="r">Total</th><th class="r bk">Block</th><th class="r us">Usable</th><th>Remarks</th></tr></thead><tbody>
      ${rows.map((r, k) => { const u = r.total - r.block; const bk = r.a.bank || bi("অন্যান্য", "Other"), first = k === 0 || (rows[k - 1].a.bank || "") !== (r.a.bank || ""); const grp = first ? (g => `<tr class="gh"><td></td><td colspan="2"><b>${esc(bk)}</b> <span class="gn">${g.length}</span></td><td class="r num">${money0(g.reduce((x, y) => x + y.total, 0))}</td><td class="r num">${money0(g.reduce((x, y) => x + y.block, 0))}</td><td class="r num">${money0(g.reduce((x, y) => x + y.total - y.block, 0))}</td><td></td></tr>`)(rows.filter(y => (y.a.bank || "") === (r.a.bank || ""))) : ""; return grp + `<tr><td class="n">${r.n}</td><td class="cd"><i class="bdot" style="background:${brandOf(r.a).c1}"></i>${esc(r.a.code)}</td><td class="ho">${esc(r.a.holder)}</td><td class="r num">${money0(r.total)}</td><td class="r num ${r.block ? "bk" : "z"}">${r.block ? money0(r.block) : "—"}</td><td class="r num ${u > 0 ? "us" : "z"}">${u > 0 ? money0(u) : u < 0 ? money0(u) : "0"}</td><td class="rm">${esc(r.remark)}</td></tr>`; }).join("")}
      <tr class="tot"><td></td><td colspan="2">GRAND TOTAL</td><td class="r num">${money0(T.t)}</td><td class="r num">${money0(T.b)}</td><td class="r num">${money0(T.t - T.b)}</td><td></td></tr></tbody></table>
      ${dcFoot(by ? " · Entered by " + esc(by) : "")}</div>`;
}
/* ---------- Account history helpers (period grouping, KPIs, chart) ---------- */
const H_MODES = [["daily", "দৈনিক", "Daily"], ["weekly", "সাপ্তাহিক", "Weekly"], ["monthly", "মাসিক", "Monthly"], ["yearly", "বার্ষিক", "Yearly"], ["fy", "অর্থবছর", "Financial Year"]];
const fyStart = d => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 7 ? y : y - 1; };   /* Bangladesh financial year: 1 Jul – 30 Jun */
const hKey = (m, d) => m === "daily" ? d : m === "weekly" ? addDays(d, -((new Date(d + "T00:00:00").getDay() + 1) % 7)) : m === "monthly" ? d.slice(0, 7) : m === "yearly" ? d.slice(0, 4) : String(fyStart(d));   /* weeks run Sat–Fri */
function hRange(m) {
  const t = today(), y = +t.slice(0, 4);
  const from = m === "daily" ? addDays(t, -29) : m === "weekly" ? hKey("weekly", addDays(t, -77)) : m === "monthly" ? (() => { const d = new Date(t + "T00:00:00"); d.setMonth(d.getMonth() - 11, 1); return iso(d); })() : m === "yearly" ? `${y - 4}-01-01` : `${fyStart(t) - 4}-07-01`;
  return { from, to: t };
}
const mon3 = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { month: "short" }), dm3 = d => `${d.slice(8, 10)} ${mon3(d)}`;
function hLabel(m, k) {
  if (m === "daily") return `${dmy(k)} <i>${new Date(k + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short" })}</i>`;
  if (m === "weekly") return `${dm3(k)} – ${dm3(addDays(k, 6))}`;
  if (m === "monthly") return `${mon3(k + "-01")} ${k.slice(0, 4)}`;
  if (m === "yearly") return k;
  return `FY ${k}-${String(+k + 1).slice(2)}`;
}
const compactN = n => barVal(n);
/* rows: [{date,total,block,remark}] ascending → grouped periods + overall stats. A "txn" = a saved day on which the balance moved. */
function hGroup(rows, m) {
  const gs = [], map = new Map(); let prev = null, moves = 0, deb = 0, cre = 0;
  rows.forEach(r => {
    const k = hKey(m, r.date); let g = map.get(k);
    if (!g) { g = { k, rows: [], moves: 0, deb: 0, cre: 0, hi: -Infinity, lo: Infinity, sum: 0 }; map.set(k, g); gs.push(g); }
    const mv = prev !== null && r.total !== prev ? 1 : 0, df = prev === null ? 0 : r.total - prev; g.moves += mv; moves += mv; if (df > 0) { g.cre += df; cre += df; } else if (df < 0) { g.deb -= df; deb -= df; } prev = r.total;
    g.rows.push(r); g.hi = Math.max(g.hi, r.total); g.lo = Math.min(g.lo, r.total); g.sum += r.total;
  });
  gs.forEach((g, i) => { const last = g.rows[g.rows.length - 1]; g.date = last.date; g.total = last.total; g.block = last.block || 0; g.remark = last.remark || ""; g.avg = g.sum / g.rows.length; g.chg = g.total - (i ? gs[i - 1].total : g.rows[0].total); });
  const tot = rows.map(r => r.total), hi = Math.max(...tot), lo = Math.min(...tot), first = rows[0], last = rows[rows.length - 1];
  return { gs, moves, deb, cre, hi, lo, hiD: rows.find(r => r.total === hi).date, loD: rows.find(r => r.total === lo).date, avg: tot.reduce((a, b) => a + b, 0) / tot.length, first, last, chg: last.total - first.total, pct: first.total ? (last.total - first.total) / Math.abs(first.total) * 100 : null, days: rows.length };
}
const H_G = { W: 640, H: 210, L: 46, R: 12, T: 12, B: 26 };
/* inline SVG area chart over the grouped closings; hover tooltip is wired by hChartBind */
function hChart(gs, m) {
  const { W, H, L, R, T, B } = H_G, n = gs.length, vals = gs.map(g => g.total), use = gs.map(g => g.total - g.block), showUse = false, all = vals;
  let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .1 || Math.abs(hi) * .05 || 1; hi += pad; lo -= pad; if (lo < 0 && Math.min(...all) >= 0) lo = 0;
  const X = i => L + (n === 1 ? (W - L - R) / 2 : i / (n - 1) * (W - L - R)), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = a => a.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
  const grid = [0, .25, .5, .75, 1].map(f => { const v = lo + (hi - lo) * f, y = Y(v).toFixed(1); return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="hg"/><text x="${L - 6}" y="${(+y + 3.5).toFixed(1)}" class="ht" text-anchor="end">${compactN(v)}</text>`; }).join("");
  const xl = [...new Set([0, Math.floor((n - 1) / 2), n - 1])].map(i => `<text x="${X(i).toFixed(1)}" y="${H - 7}" class="ht" text-anchor="${n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"}">${esc(m === "daily" ? dm3(gs[i].k) : hLabel(m, gs[i].k).replace(/<[^>]+>/g, ""))}</text>`).join("");
  const iHi = vals.indexOf(Math.max(...vals)), iLo = vals.indexOf(Math.min(...vals));
  const dots = n > 1 && iHi !== iLo ? `<circle cx="${X(iHi).toFixed(1)}" cy="${Y(vals[iHi]).toFixed(1)}" r="4" class="hdh"/><circle cx="${X(iLo).toFixed(1)}" cy="${Y(vals[iLo]).toFixed(1)}" r="4" class="hdl"/>` : "";
  const area = n > 1 ? `<path d="${line(vals)}L${X(n - 1).toFixed(1)},${H - B}L${X(0).toFixed(1)},${H - B}Z" fill="url(#hga)"/>` : "";
  return `<div class="sn-chart" data-lo="${lo}" data-hi="${hi}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${bi("ব্যালেন্সের গ্রাফ", "Balance chart")}"><defs><linearGradient id="hga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#803474" stop-opacity=".28"/><stop offset="1" stop-color="#803474" stop-opacity="0"/></linearGradient><linearGradient id="hgl" x1="0" x2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a8508f"/></linearGradient></defs>${grid}${area}${n > 1 ? `<path d="${line(vals)}" class="hl"/>` : ""}${showUse && n > 1 ? `<path d="${line(use)}" class="hu"/>` : ""}${dots}${n === 1 ? `<circle cx="${X(0)}" cy="${Y(vals[0]).toFixed(1)}" r="5" class="hdh"/>` : ""}${xl}<line class="hcur" x1="0" x2="0" y1="${T}" y2="${H - B}"/><circle class="hcd" r="5" cx="0" cy="0"/><rect class="hov" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/></svg><div class="hq" hidden></div>${showUse ? `<div class="hlg"><span><i class="l1"></i>${bi("টোটাল", "Total")}</span><span><i class="l2"></i>${bi("ব্যবহারযোগ্য", "Usable")}</span></div>` : ""}</div>`;
}
function hChartBind(root, gs, m, lbl, pre) {
  const box = $(".sn-chart", root); if (!box) return;
  const svg = $("svg", box), tip = $(".hq", box), cur = $(".hcur", svg), cd = $(".hcd", svg), { W, H, L, R, T, B } = H_G, n = gs.length, lo = +box.dataset.lo, hi = +box.dataset.hi;
  const move = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, i = n === 1 ? 0 : Math.round(Math.min(1, Math.max(0, (x - L) / (W - L - R))) * (n - 1)), g = gs[i];
    const cx = L + (n === 1 ? (W - L - R) / 2 : i / (n - 1) * (W - L - R)), cy = T + (1 - (g.total - lo) / (hi - lo)) * (H - T - B);
    cur.setAttribute("x1", cx); cur.setAttribute("x2", cx); cd.setAttribute("cx", cx); cd.setAttribute("cy", cy); cur.style.opacity = cd.style.opacity = 1;
    tip.hidden = false; tip.innerHTML = `<b>${hLabel(m, g.k)}</b><span>${lbl || bi("ব্যালেন্স", "Balance")} <strong>${pre ?? "৳ "}${money0(g.total)}</strong></span>${g.deb ? `<span>${bi("ডেবিট", "Debit")} ${drH(money0(g.deb))}</span>` : ""}${g.cre ? `<span>${bi("ক্রেডিট", "Credit")} ${crH(money0(g.cre))}</span>` : ""}`;
    const tw = tip.offsetWidth; tip.style.left = Math.min(r.width - tw - 4, Math.max(4, cx / W * r.width - tw / 2)) + "px";
  };
  const out = () => { tip.hidden = true; cur.style.opacity = cd.style.opacity = 0; };
  const ov = $(".hov", svg); ov.addEventListener("pointermove", move); ov.addEventListener("pointerdown", move); ov.addEventListener("pointerleave", out);
}

async function vCrep(v) {
  let date = sessionStorage.getItem("nabiad_crep_date") || S.lastBal || today(); sessionStorage.removeItem("nabiad_crep_date");
  const canShare = !!navigator.share;
  v.innerHTML = head("ব্যাংক সামারি", `<button class="btn cb-action sn-png" id="r-png">${ico("img")}<span class="lb">${bi("ছবি", "Image")}</span></button><button class="btn cb-action sn-pdf" id="r-pdf">${ico("print")}<span class="lb">PDF</span></button><button class="btn cb-action sn-xl" id="r-xl">${ico("dl")}<span class="lb">Excel</span></button>${canShare ? `<button class="btn cb-action sn-sh" id="r-sh">${ico("share")}<span class="lb">${bi("শেয়ার", "Share")}</span></button>` : ""}`, "sn-head") + `
   <div class="sn-split">
   <div class="card noprint sn-hist"><div class="sn-hh"><div><h3>${bi("অ্যাকাউন্ট ইতিহাস", "Account history")}</h3><p class="mut sm">${bi("যেকোনো অ্যাকাউন্টের ব্যালেন্সের ধারা", "Balance trend of any account")}</p></div><button type="button" class="btn sm sn-hx" id="h-xl" title="Excel">${ico("dl")}<span>Excel</span></button></div>
    <div class="sn-acw">${ico("search")}<input class="in" id="h-ac" autocomplete="off" placeholder="${bi("A/C কোড, হোল্ডার বা ব্যাংক খুঁজুন", "Search A/C code, holder or bank")}"><button type="button" class="sn-clr" id="h-clr" hidden aria-label="${bi("মুছুন", "Clear")}">${ico("xmark")}</button></div>
    <div class="sn-top" id="h-top"></div>
    <div class="sn-hrow"><div class="sn-hp"><label class="f" for="h-m">${bi("সময়কাল", "Period")}</label><select class="in" id="h-m">${H_MODES.map(([k, b, e]) => `<option value="${k}">${bi(b, e)}</option>`).join("")}</select></div><div><label class="f" for="h-f">${bi("থেকে", "From")}</label><input class="in" type="date" id="h-f" value="${hRange("daily").from}"></div><div><label class="f" for="h-t">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="h-t" value="${today()}"></div></div>
    <div id="h-out" class="sn-hout"></div></div>
   <div class="card rep-wrap"><div class="sn-pc noprint"><div class="sn-ph">${bi("অ্যাকাউন্ট প্রিভিউ", "Account Preview")}</div><div class="sn-ctl">${dateNav("r", date)}${searchBox("r-q", bi("খুঁজুন — কোড, হোল্ডার, ব্যাংক…", "Search code, holder, bank"))}</div></div><div class="rep-scroll"><div id="crep"></div></div></div></div>`;
  let data = null, bm = {}, loadSeq = 0;
  async function load() {
    const seq = ++loadSeq, reqDate = $("#r-d", v).value;
    const next = await balancesOn(reqDate);
    if (seq !== loadSeq || !$("#crep", v)) return;
    date = reqDate; bm = next; draw();
  }
  function draw() {
    if (!$("#crep", v)) return;   // page already replaced (user navigated away)
    const q = norm($("#r-q", v).value);
    const all = S.accounts.filter(a => a.daily && bm[a.code] && bm[a.code].total != null).sort((a, b) => { const A = String(a.bank || "~"), B = String(b.bank || "~"); return A.localeCompare(B, "en", { sensitivity: "base" }) || String(a.code).localeCompare(String(b.code), "en", { numeric: true, sensitivity: "base" }); }); /* grouped by bank A–Z, then A/C code A–Z (natural order: 2 before 10) */
    const rows = all.filter(a => !q || accHay(a).includes(q)).map(a => ({ n: 0, a, total: bm[a.code].total, block: bm[a.code].block || 0, remark: bm[a.code].remark || "" }));
    rows.forEach((r, i) => r.n = i + 1); const T = rows.reduce((s, r) => ({ t: s.t + r.total, b: s.b + r.block }), { t: 0, b: 0 }); data = { rows, T, filtered: rows.length !== all.length, all: all.length };
    const wd = new Date(date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long" }), dl = new Date(date + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    const usaN = rows.filter(r => r.total - r.block > 0).length, by = (bm[all[0]?.code] || {}).by;
    $("#crep", v).innerHTML = rows.length ? bankRepHtml("crep-in", date, rows, by, all.length) : `<div class="empty">${all.length ? "খোঁজার সাথে কিছু মেলেনি" : "এই তারিখে কোনো ব্যালেন্স সেভ নেই"}</div>`;
    fitRep();
  }
  function fitRep() { const el = $("#crep-in", v); if (!el) return; el.style.zoom = ""; const w = el.parentElement.clientWidth - 8; if (w < 794) el.style.zoom = (w / 794).toFixed(3); }
  async function canvas() { const el = $("#crep-in", v); if (!el) { toast("ডাটা নেই", "err"); return null; } await loadScript("vendor/html2canvas.min.js"); const z = el.style.zoom; el.style.zoom = ""; try { return await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", width: el.offsetWidth, windowWidth: 1200 }); } finally { el.style.zoom = z; } }
  const onRs = () => fitRep(); window.addEventListener("resize", onRs);
  bindDateNav(v, "r", load); $("#r-q", v).oninput = draw;
  $("#r-pdf", v).onclick = () => { if (!$("#crep-in", v)) return toast("ডাটা নেই", "err"); document.body.classList.add("print-rep"); const t = document.title; document.title = `Bank_Closing_${date}`; window.print(); document.title = t; setTimeout(() => document.body.classList.remove("print-rep"), 500); };
  $("#r-png", v).onclick = async () => { const cv = await canvas(); if (!cv) return; const a = document.createElement("a"); a.download = `Bank_Closing_${date}.png`; a.href = cv.toDataURL("image/png"); a.click(); };
  $("#r-sh", v) && ($("#r-sh", v).onclick = async () => {
    const cv = await canvas(); if (!cv) return; const blob = await new Promise(r => cv.toBlob(r, "image/png")); const file = new File([blob], `Bank_Closing_${date}.png`, { type: "image/png" });
    const T = data.T, txt = `${dmy(date)} Bank Closing — Total ৳ ${money0(T.t)} · Block ${money0(T.b)} · Usable ${money0(T.t - T.b)}`;
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: `Bank Closing ${dmy(date)}`, text: txt }); else await navigator.share({ title: `Bank Closing ${dmy(date)}`, text: txt }); } catch (e) { if (e.name !== "AbortError") toast("শেয়ার করা যায়নি: " + e.message, "err"); }
  });
  $("#r-xl", v).onclick = () => data?.rows.length ? exportXlsx({ Closing: [[dmy2(date), "A/C", "Code", "TOTAL", "BLOCK", "USABLE", "REMARKS"], ...data.rows.map(r => [r.n, r.a.holder, r.a.code, r.total, r.block, r.total - r.block, r.remark]), ["", "TOTAL", "", data.T.t, data.T.b, data.T.t - data.T.b, ""]] }, `Closing_${date}.xlsx`) : toast("ডাটা নেই", "err");
  let hSeq = 0, hData = null, topList = null;
  const hAcItems = () => acItems(true).map(it => { const a = S.accounts.find(x => x.code === it.value), br = brandOf(a); return { ...it, html: `<span class="sgb" style="background:linear-gradient(135deg,${br.c1},${br.c2})"></span><span class="sgn"><b>${esc(it.value)}</b><em>${esc(it.label)}</em></span>` }; });
  const hAc = suggest($("#h-ac", v), hAcItems, it => { if (it) hist(); });
  const hOut = () => $("#h-out", v), mode = () => $("#h-m", v).value;
  async function loadTop() {
    try {
      const rows = await API.historyAll(addDays(today(), -90), today()), by = new Map();
      rows.forEach(r => { if (r.total == null) return; let o = by.get(r.code); if (!o) by.set(r.code, o = { code: r.code, prev: null, moves: 0, flow: 0 }); if (o.prev !== null && r.total !== o.prev) { o.moves++; o.flow += Math.abs(r.total - o.prev); } o.prev = r.total; });
      topList = [...by.values()].filter(o => o.moves > 0 && S.accounts.some(a => a.code === o.code)).sort((a, b) => b.moves - a.moves || b.flow - a.flow).slice(0, 5);
    } catch { topList = []; }
  }
  function renderTop() {
    const box = $("#h-top", v); if (!box) return; const cur = hAc.get()?.value;
    box.innerHTML = topList && topList.length ? `<span class="sn-tl">${ico("trend")}${bi("সবচেয়ে সক্রিয় ৫টি · ৯০ দিন", "Top 5 most active · 90 days")}</span>${topList.map(o => { const br = brandOf(S.accounts.find(a => a.code === o.code)); return `<button type="button" class="sn-chip${o.code === cur ? " on" : ""}" data-c="${esc(o.code)}" aria-pressed="${o.code === cur}" title="${o.moves} ${bi("বার ব্যালেন্স বদলেছে", "balance changes")}"><i style="background:linear-gradient(135deg,${br.c1},${br.c2})"></i><b>${esc(o.code)}</b><em>${o.moves}</em></button>`; }).join("")}` : "";
  }
  function pickAcc(code) { const a = S.accounts.find(x => x.code === code); if (a) hAc.set({ value: a.code, label: a.holder || "", sub: a.bank || "" }); }
  const hMsg = (cls, html) => { hOut().innerHTML = `<div class="sn-hmsg ${cls}">${html}</div>`; };
  async function hist() {
    const my = ++hSeq, it = hAc.get(); $("#h-clr", v).hidden = !$("#h-ac", v).value; renderTop();
    if (!it) { hData = null; return hMsg("", `${ico("search")}<b>${bi("একটি অ্যাকাউন্ট বেছে নিন", "Pick an account")}</b><span>${bi("কোড, হোল্ডার বা ব্যাংকের নাম লিখে খুঁজুন", "Search by code, holder or bank")}</span>`); }
    const a = S.accounts.find(x => x.code === it.value) || { code: it.value }, br = brandOf(a), m = mode();
    hMsg("load", bi("লোড হচ্ছে…", "Loading…"));
    let rows; try { rows = await API.history(a.code, $("#h-f", v).value, $("#h-t", v).value); } catch (e) { if (my === hSeq && hOut()) hMsg("err", esc(e.message || String(e))); return; }
    if (my !== hSeq || !hOut()) return;
    rows = rows.filter(r => r.total != null);
    const strip = `<div class="sn-sel"><span class="sn-bd" style="background:linear-gradient(135deg,${br.c1},${br.c2})">${esc(br.s)}</span><div class="sn-si"><b>${esc(a.code)}</b><span>${esc(a.holder || "")}</span><em>${esc([a.bank, a.branch, a.type].filter(Boolean).join(" · "))}</em></div></div>`;
    if (!rows.length) { hData = null; hOut().innerHTML = strip + `<div class="sn-hmsg">${bi("এই সময়ে কোনো ডাটা নেই", "No data in this period")}</div>`; return; }
    const G = hGroup(rows, m), up = G.chg > 0 ? "up" : G.chg < 0 ? "dn" : "", sg = n => n > 0 ? "+" + money0(n) : n < 0 ? "−" + money0(-n) : "—";
    const kp = [["sn-k1", bi("সর্বশেষ ব্যালেন্স", "Closing"), "৳ " + money0(G.last.total), dmy(G.last.date), ""], ["sn-k2", bi("পরিবর্তন", "Change"), sg(G.chg), (G.pct == null ? "" : (G.pct > 0 ? "+" : "") + G.pct.toFixed(2) + "% · ") + bi("শুরু থেকে", "since start"), up], ["sn-k3", bi("সর্বোচ্চ", "Highest"), money0(G.hi), dmy(G.hiD), "up"], ["sn-k4", bi("সর্বনিম্ন", "Lowest"), money0(G.lo), dmy(G.loD), "dn"], ["sn-k5", bi("গড়", "Average"), money0(G.avg), `${G.days} ${bi("দিন", "days")}`, ""], ["sn-k6", bi("লেনদেন", "Txns"), String(G.moves), bi("ব্যালেন্স বদলেছে", "balance moved"), ""], ["sn-k7", bi("মোট ডেবিট", "Total debit"), drH(money0(G.deb)), bi("ব্যালেন্স কমেছে", "balance went down"), "dn"], ["sn-k8", bi("মোট ক্রেডিট", "Total credit"), crH(money0(G.cre)), bi("ব্যালেন্স বেড়েছে", "balance went up"), "up"]];
    const mx = Math.max(...G.gs.map(g => g.total), 1), list = [...G.gs].reverse();
    hData = { a, m, G };
    hOut().innerHTML = strip + `<div class="sn-kpis">${kp.map(([c, l, val, sub, t]) => `<div class="sn-kp ${c} ${t}"><span>${l}</span><b>${val}</b><em>${sub}</em></div>`).join("")}</div>` + hChart(G.gs, m) +
      `<div class="tw sn-ht"><table><thead><tr><th>${bi("সময়", "Period")}</th><th class="r">${bi("ক্লোজিং", "Closing")}</th><th class="r">${drH(bi("ডেবিট", "Debit"))}</th><th class="r">${crH(bi("ক্রেডিট", "Credit"))}</th><th class="r" title="${bi("যতবার ব্যালেন্স বদলেছে", "How many times the balance changed")}">${bi("লেনদেন", "Txns")}</th></tr></thead><tbody>${list.map(g => `<tr><td class="sn-pd">${hLabel(m, g.k)}${m === "daily" && g.remark ? `<small>${esc(g.remark)}</small>` : ""}</td><td class="r num sn-cb" style="--w:${Math.max(2, Math.round(Math.max(0, g.total) / mx * 100))}%">${money0(g.total)}</td><td class="r num ${g.deb ? "dn" : "z"}">${g.deb ? money0(g.deb) : "—"}</td><td class="r num ${g.cre ? "up" : "z"}">${g.cre ? money0(g.cre) : "—"}</td><td class="r num">${g.moves || "—"}</td></tr>`).join("")}</tbody></table></div>`;
    hChartBind(hOut(), G.gs, m);
  }
  $("#h-m", v).onchange = () => { const r = hRange(mode()); $("#h-f", v).value = r.from; $("#h-t", v).value = r.to; hist(); };
  $("#h-f", v).onchange = hist; $("#h-t", v).onchange = hist;
  $("#h-clr", v).onclick = () => { hAc.set(null); $("#h-ac", v).focus(); hist(); };
  $("#h-ac", v).addEventListener("input", () => { $("#h-clr", v).hidden = !$("#h-ac", v).value; });
  $("#h-top", v).onclick = e => { const b = e.target.closest("[data-c]"); if (b) pickAcc(b.dataset.c); };
  $("#h-xl", v).onclick = () => { if (!hData) return toast(bi("আগে একটি অ্যাকাউন্ট বেছে নিন", "Pick an account first"), "err"); const { a, m, G } = hData; exportXlsx({ History: [[a.code + " · " + (a.holder || ""), "Closing", "Debit", "Credit", "Txns"], ...G.gs.map(g => [hLabel(m, g.k).replace(/<[^>]+>/g, ""), g.total, g.deb, g.cre, g.moves]), ["TOTAL / LATEST", G.last.total, G.deb, G.cre, G.moves]] }, `History_${a.code}_${$("#h-f", v).value}_${$("#h-t", v).value}.xlsx`); };
  await load();
  hist();   /* empty prompt first, then default to the most active account */
  loadTop().then(() => { if (!$("#h-top", v)) return; renderTop(); if (!hAc.get() && topList.length) pickAcc(topList[0].code); });
  return () => window.removeEventListener("resize", onRs);
}

/* ---------- reports ---------- */
function periodRange(p) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  if (p === "today") return [today(), today()];
  if (p === "month") return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (p === "last") return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (p === "year") return [`${y}-01-01`, `${y}-12-31`];
  return null;
}
/* ---------- v6.35: ONE period picker for every report / summary ----------
   Daily / Weekly / Monthly / Yearly each have  ‹ Prev | running period | Next ›
   Custom = any From → To calendar range. State lives in F: { m, d, f, t }. */
const PB_M = () => [["day", LANG === "en" ? "Daily" : "দৈনিক"], ["week", LANG === "en" ? "Weekly" : "সাপ্তাহিক"], ["month", LANG === "en" ? "Monthly" : "মাসিক"], ["year", LANG === "en" ? "Yearly" : "বার্ষিক"], ["custom", LANG === "en" ? "Custom" : "কাস্টম"]];
const pbInit = (m = "month") => ({ m, d: today(), f: addDays(today(), -29), t: today() });
const pbWeek = d => { const x = new Date(d + "T00:00:00"), off = (x.getDay() + 1) % 7, a = addDays(d, -off); return [a, addDays(a, 6)]; }; /* Sat → Fri */
function pbRange(F) {
  const d = F.d || today();
  if (F.m === "all") return ["0000-01-01", "9999-12-31"];
  if (F.m === "day") return [d, d];
  if (F.m === "week") return pbWeek(d);
  if (F.m === "month") { const y = +d.slice(0, 4), mo = +d.slice(5, 7) - 1; return [iso(new Date(y, mo, 1)), iso(new Date(y, mo + 1, 0))]; }
  if (F.m === "year") return [`${d.slice(0, 4)}-01-01`, `${d.slice(0, 4)}-12-31`];
  const a = F.f || addDays(today(), -29), b = F.t || today(); return a <= b ? [a, b] : [b, a];
}
function pbShift(F, n) {
  const d = F.d || today();
  if (F.m === "day") F.d = addDays(d, n); else if (F.m === "week") F.d = addDays(d, 7 * n);
  else if (F.m === "month") { const x = new Date(d.slice(0, 7) + "-01T00:00:00"); x.setMonth(x.getMonth() + n); F.d = iso(x); }
  else if (F.m === "year") F.d = `${+d.slice(0, 4) + n}-${d.slice(5, 7)}-01`;
}
const pbFmt = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
/* v6.309: the first year of the Tally mirror (earliest first voucher date of any company, remembered from the last
   Group P&L answer). Year pickers start there, so older history shows once it is loaded. 2023 until a report has said. */
const TALLY_Y0_KEY = "nabiad_tally_y0";
function tallyY0() { const y = parseInt(localStorage.getItem(TALLY_Y0_KEY) || "", 10); return y >= 1990 && y <= +today().slice(0, 4) ? y : 2023; }
function tallyY0Seen(cos) {
  const ys = (cos || []).map(c => parseInt(String(c && c.first_vdate || "").slice(0, 4), 10)).filter(y => y >= 1990 && y <= +today().slice(0, 4));
  if (!ys.length) return false;
  const y = Math.min(...ys); if (y === tallyY0()) return false;
  try { localStorage.setItem(TALLY_Y0_KEY, String(y)); } catch { } return true;
}
function pbBar(id, F, o = {}) {
  const [a, b] = pbRange(F), yr = +today().slice(0, 4), ys = []; for (let y = yr + 1; y >= Math.min(tallyY0(), 2023); y--) ys.push(y);
  const chips = (o.all ? [["all", bi("সব", "All")]] : []).concat(PB_M()).map(([k, l]) => `<span class="chip ${k === F.m ? "on" : ""}" data-m="${k}">${l}</span>`).join("");
  let mid = "";
  if (F.m === "day") mid = `<input class="in big" type="date" id="${id}pb-d" value="${F.d}" aria-label="${bi("তারিখ", "Date")}">`;
  else if (F.m === "month") mid = `<input class="in big" type="month" id="${id}pb-d" value="${F.d.slice(0, 7)}" aria-label="${bi("মাস", "Month")}">`;
  else if (F.m === "year") mid = `<select class="in big" id="${id}pb-d" aria-label="${bi("বছর", "Year")}">${ys.map(y => `<option ${y === +F.d.slice(0, 4) ? "selected" : ""}>${y}</option>`).join("")}</select>`;
  else if (F.m === "week") mid = `<label class="pbw in big"><span>${pbFmt(a)} – ${pbFmt(b)} ${b.slice(0, 4)}</span><input type="date" id="${id}pb-d" value="${F.d}" aria-label="${bi("সপ্তাহের তারিখ", "Week date")}"></label>`;
  const nav = F.m === "all" ? "" : F.m === "custom"
    ? `<div class="pbcu"><div><label class="f" for="${id}pb-f">From</label><input class="in" type="date" id="${id}pb-f" value="${F.f}"></div><div><label class="f" for="${id}pb-t">To</label><input class="in" type="date" id="${id}pb-t" value="${F.t}"></div></div>`
    : `<div class="dnav pbnav"><button class="btn" id="${id}pb-p">‹ ${LANG === "en" ? "Prev" : "আগের"}</button>${mid}<button class="btn" id="${id}pb-n">${LANG === "en" ? "Next" : "পরের"} ›</button></div>`;
  return `<div class="pb${o.all ? " pb6" : ""}" id="${id}"><div class="pbm">${chips}</div>${nav}</div>`;
}
function pbBind(v, id, F, draw, o = {}) {
  const redraw = () => { const h = $(`#${id}`, v); h.outerHTML = pbBar(id, F, o); pbBind(v, id, F, draw, o); draw(); };
  $$(`#${id} .chip`, v).forEach(c => c.onclick = () => {
    const k = c.dataset.m;
    if (k === "all") { F.m = "all"; return redraw(); }
    if (k === F.m) { F.d = today(); if (k === "custom") { F.f = addDays(today(), -29); F.t = today(); } return redraw(); } /* tap the active tab = jump back to the running period */
    if (k === "custom" && F.m === "all") { F.f = addDays(today(), -29); F.t = today(); }
    else if (k === "custom") { const [a, b] = pbRange(F); F.f = a; F.t = b > today() ? today() : b; }
    else if (F.m === "custom") F.d = F.t || today();
    F.m = k; redraw();
  });
  const d = $(`#${id}pb-d`, v);
  if (d) {
    d.onchange = () => { const x = d.value; if (!x) return; F.d = F.m === "month" ? x + "-01" : F.m === "year" ? x + "-01-01" : x; redraw(); };
    $(`#${id}pb-p`, v).onclick = () => { pbShift(F, -1); redraw(); }; $(`#${id}pb-n`, v).onclick = () => { pbShift(F, 1); redraw(); };
  }
  [`${id}pb-f`, `${id}pb-t`].forEach(x => { const e = $("#" + x, v); if (e) e.onchange = () => { F.f = $(`#${id}pb-f`, v).value || F.f; F.t = $(`#${id}pb-t`, v).value || F.t; if (F.f > F.t) { toast(LANG === "en" ? "From date cannot be after To" : "From তারিখ To-এর পরে হতে পারে না", "err"); return; } draw(); }; });
}
function group(arr, kf) { const m = new Map(); arr.forEach(c => { const k = kf(c); if (k === "" || k == null) return; const o = m.get(k) || { k, n: 0, amt: 0 }; o.n++; o.amt += c.amount; m.set(k, o); }); return [...m.values()]; }

/* ---------- cheque books / missing leaves ---------- */
/* parse the printed cover of a cheque book:  "No. IDF 5291201 to No. IDF 5291300"  +  Account Number */
function parseBookCover(text) {
  const T = String(text || "").toUpperCase().replace(/[|,]/g, " ");
  const pairs = [...T.matchAll(/\b([A-Z]{2,5})[\s.:-]*(\d{5,9})\b/g)].map(m => [m[1], +m[2]]);
  let series = "", first = null, last = null;
  if (pairs.length) { series = pairs[0][0]; const same = pairs.filter(x => x[0] === series).map(x => x[1]).sort((x, y) => x - y); first = same[0]; if (same.length > 1 && same[same.length - 1] - first <= 1000) last = same[same.length - 1]; }
  const nums = [...T.matchAll(/\b\d{10,20}\b/g)].map(m => m[0]);
  const acc = S.accounts.find(a => a.acno && nums.includes(String(a.acno).replace(/\D/g, "")));
  return { series, first, last, code: acc ? acc.code : "" };
}
function bookModal(b, after) {
  b = b || { code: "", series: "", first: "", last: "", track: "", status: "Active", note: "" };
  const am = accMap();
  modal(`<h2>${b.id ? bi("বই এডিট", "Edit cheque book") : bi("নতুন চেক বই", "New cheque book")}</h2><div class="modal-body grid book-fields">
   <div><label class="f" for="b-c">A/C Code <span class="mut">(${bi("টাইপ করুন: ibbl, 905, nabiad…", "type: ibbl, 905, nabiad…")})</span></label><div><input class="in big" id="b-c" autocomplete="off" placeholder="IBBL-905"></div><div class="hint" id="b-ach"></div></div>
   <div class="noprint"><label class="btn sm" for="b-ph">${ico("cam")} ${bi("বইয়ের কভার স্ক্যান করে ভরুন", "Scan book cover to auto-fill")}</label><input type="file" id="b-ph" accept="image/*" hidden><div class="mut xs" id="b-ocro" style="margin-top:4px"></div></div>
   <div class="row"><div><label class="f" for="b-s">${bi("সিরিজ (CD/SB…)", "Series (CD/SB…)")}</label><input class="in" id="b-s" value="${esc(b.series || "")}" autocomplete="off" style="text-transform:uppercase"></div><div><label class="f" for="b-st">Status</label><select class="in" id="b-st">${["Active", "Finished", "Lost"].map(s => `<option ${s === b.status ? "selected" : ""}>${s}</option>`).join("")}</select></div></div>
   <div class="row"><div><label class="f" for="b-f">${bi("প্রথম পাতা", "First leaf")}</label><input class="in" id="b-f" value="${b.first ?? ""}" inputmode="numeric" autocomplete="off"></div><div><label class="f" for="b-l">${bi("শেষ পাতা", "Last leaf")}</label><input class="in" id="b-l" value="${b.last ?? ""}" inputmode="numeric" autocomplete="off"></div></div>
   <div class="chips" id="b-q"><span class="mut xs" style="align-self:center">${bi("পাতার সংখ্যা:", "Leaves:")}</span>${[10, 25, 50, 100].map(n => `<button type="button" class="chip" data-n="${n}" aria-pressed="false">${n}</button>`).join("")}</div>
   <div><label class="f" for="b-t">${bi("ট্র্যাক শুরু — পাতা নং (ঐচ্ছিক)", "Track from — leaf no. (optional)")}</label><div class="row" style="gap:8px"><input class="in" id="b-t" value="${b.track ?? ""}" inputmode="numeric" autocomplete="off" placeholder="${bi("ফাঁকা = প্রথম পাতা থেকে", "empty = from first leaf")}"><button type="button" class="btn sm fix" id="b-t1">${bi("= প্রথম পাতা", "= first leaf")}</button></div>
    <div class="mut xs" style="margin-top:4px">${bi("সিস্টেম চালুর আগে যে পাতাগুলো এন্ট্রি হয়নি সেগুলো মিসিং ধরা এড়াতে এখানে পাতার নম্বর (তারিখ নয়) দিন। ফাঁকা রাখলে প্রথম পাতা থেকেই গোনা হবে।", "To avoid flagging leaves used before go-live as missing, enter a leaf number here (not a date). Leave empty to count from the first leaf.")}</div></div>
   <div id="b-ex" class="mut xs"></div>
   <div id="b-info" class="hint" style="min-height:18px"></div>
   <div><label class="f" for="b-n">${bi("নোট", "Note")}</label><input class="in" id="b-n" value="${esc(b.note || "")}"></div>
   </div><div class="modal-actions"><button class="btn pri" id="b-ok">${bi("সেভ", "Save")}</button>${b.id ? `<button class="btn bad" id="b-dl">${bi("মুছুন", "Delete")}</button>` : ""}<button class="btn" id="b-x">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    const g = id => $("#" + id, root), digits = x => chequeDigits(x).replace(/[,\s]/g, "");
    const item = a => ({ value: a.code, label: a.holder || "", sub: [a.bank, a.acno].filter(Boolean).join(" · ") });
    const acc = suggest(g("b-c"), () => S.accounts.map(item), it => { hint(); if (it && !b.id) autoNext(it.value); check(); });
    const codeNow = () => { const p = acc.get(); if (p) return p.value; const t = g("b-c").value.trim().toUpperCase().split(/[\s(]/)[0]; return am[t] ? t : ""; };
    function hint() { const a = am[codeNow()]; g("b-ach").innerHTML = a ? `${esc(a.holder || "")} · ${esc(a.bank || "")}${a.branch ? " · " + esc(a.branch) : ""}${a.acno ? " · <b>" + esc(a.acno) + "</b>" : ""}` : ""; const bk = a ? S.books.filter(x => x.code === a.code && x.id !== b.id).sort((x, y) => y.first - x.first) : []; g("b-ex").innerHTML = bk.length ? `${bi("এই অ্যাকাউন্টের বই:", "Books of this account:")} ${bk.map(x => `${esc(x.series || "")} ${x.first}–${x.last ?? "?"} (${x.status})`).join(" · ")}` : ""; }
    function autoNext(code) { /* next book usually continues the previous one */
      const prev = S.books.filter(x => x.code === code && x.last != null).sort((x, y) => y.last - x.last)[0];
      if (prev && !digits(g("b-f").value)) { g("b-s").value = prev.series || ""; g("b-f").value = prev.last + 1; g("b-l").value = prev.last + (prev.last - prev.first + 1); }
    }
    function check() {
      const code = codeNow(), fs = digits(g("b-f").value), ls = digits(g("b-l").value), ts = digits(g("b-t").value), ser = g("b-s").value.trim().toUpperCase();
      const out = (err, msg) => { g("b-info").className = "hint " + (err === 2 ? "rd" : err === 1 ? "am" : "gr"); g("b-info").textContent = msg; g("b-ok").disabled = err === 2; return { err }; };
      if (!code) return out(2, bi("A/C Code বাছুন", "Pick an A/C code"));
      if (!fs) return out(2, bi("প্রথম পাতা দিন", "Enter the first leaf"));
      if (!chequeNumber(fs) || (ls && !chequeNumber(ls))) return out(2, bi("সঠিক পাতার নম্বর দিন", "Enter a valid leaf number"));
      const f = +fs, l = ls ? +ls : null;
      if (l !== null && l < f) return out(2, bi("শেষ পাতা প্রথম পাতার চেয়ে ছোট হতে পারে না", "Last leaf cannot be before the first leaf"));
      if (ts) { if (!/^\d+$/.test(ts)) return out(2, bi("ট্র্যাক শুরুতে পাতার নম্বর দিন — তারিখ নয়", "Track-from needs a leaf number — not a date")); if (+ts < f || (l !== null && +ts > l)) return out(2, bi(`ট্র্যাক শুরু ${f}–${l ?? "?"}-এর মধ্যে হতে হবে`, `Track-from must be between ${f} and ${l ?? "?"}`)); }
      const clash = S.books.find(x => x.code === code && x.id !== b.id && (x.series || "").toUpperCase() === ser && f <= (x.last ?? Infinity) && (l ?? f) >= x.first);
      if (clash) return out(2, bi(`এই অ্যাকাউন্টের আরেকটি বইয়ের সাথে মিলে যাচ্ছে: ${clash.series || ""} ${clash.first}–${clash.last ?? "?"}`, `Overlaps another book of this account: ${clash.series || ""} ${clash.first}–${clash.last ?? "?"}`));
      const n = l !== null ? l - f + 1 : null, used = S.cheques.filter(c => c.code === code && c.no >= f && (l === null || c.no <= l)).length;
      const warn = l !== null && (n > 500 || (fs.length !== ls.length)) ? bi(" · ⚠ সংখ্যা অস্বাভাবিক — মিলিয়ে নিন", " · ⚠ unusual range — please verify") : "";
      $$("#b-q .chip", root).forEach(c => {
        const active = n === +c.dataset.n;
        c.classList.toggle("on", active);
        c.setAttribute("aria-pressed", String(active));
      });
      return out(warn ? 1 : 0, `✔ ${ser ? ser + " " : ""}${f}${l !== null ? "–" + l : ""}${n !== null ? ` · ${n} ${bi("পাতা", "leaves")}` : ""}${used ? ` · ${used} ${bi("টি চেক এই সীমায় আগেই এন্ট্রি আছে", "cheque(s) already posted in this range")}` : ""}${warn}`);
    }
    if (b.code && am[b.code]) acc.setSilent(item(am[b.code])); hint();
    ["b-s", "b-f", "b-l", "b-t"].forEach(id => g(id).addEventListener("input", () => { if (id === "b-s") g(id).value = g(id).value.toUpperCase(); check(); }));
    g("b-c").addEventListener("input", () => { hint(); check(); });
    $$("#b-q .chip", root).forEach(c => c.onclick = () => { const f = +digits(g("b-f").value); if (!f) return toast(bi("আগে প্রথম পাতা দিন", "Enter the first leaf first"), "err"); g("b-l").value = f + +c.dataset.n - 1; check(); });
    g("b-t1").onclick = () => { g("b-t").value = digits(g("b-f").value); check(); };
    g("b-ph").onchange = async function () {
      const f0 = this.files[0]; this.value = ""; if (!f0) return; const box = g("b-ocro"); box.textContent = "🔍 " + bi("পড়া হচ্ছে… (প্রথমবার ~১০ MB ডাউনলোড হতে পারে)", "Reading… (first run downloads ~10 MB)");
      try { const r = parseBookCover((await ocrCheque(f0, p => { box.textContent = "🔍 " + Math.round(p * 100) + "%"; })).text);
        if (r.code) { acc.set(item(am[r.code])); } if (r.series) g("b-s").value = r.series; if (r.first) g("b-f").value = r.first; if (r.last) g("b-l").value = r.last; hint(); check();
        box.textContent = r.first ? bi("পড়া হয়েছে — নিজে মিলিয়ে নিন" + (r.code ? "" : " (A/C নিজে বাছুন)"), "Filled from the photo — please verify" + (r.code ? "" : " (pick the A/C yourself)")) : bi("ছবি থেকে পাতার নম্বর পড়া যায়নি — স্পষ্ট ছবি দিন বা নিজে লিখুন", "Could not read leaf numbers — use a clearer photo or type them");
      } catch (e) { box.textContent = "OCR: " + (e.message || e); }
    };
    g("b-x").onclick = close;
    g("b-ok").onclick = async () => { if (check().err === 2) return; const first = parseInt(digits(g("b-f").value)); try { await API.upsertBook({ id: b.id, code: codeNow(), series: g("b-s").value.trim().toUpperCase(), first, last: parseInt(digits(g("b-l").value)) || null, track: parseInt(digits(g("b-t").value)) || null, status: g("b-st").value, note: g("b-n").value.trim() }); await reload(); close(); after(); toast(bi("সেভ হয়েছে", "Saved")); } catch (e) { toast(e.message, "err"); } };
    g("b-dl") && (g("b-dl").onclick = async () => { const u = bookStats(b).used; if (u) return toast(bi(`এই বইয়ের ${u}টি পাতায় চেক এন্ট্রি আছে — মুছা যাবে না। এর বদলে বইয়ের স্ট্যাটাস Finished বা Lost দিন`, `${u} leaf(s) of this book have cheque entries — it cannot be deleted. Set the book status to Finished or Lost instead.`), "err"); if (!ask(bi("এই বই মুছবেন?", "Delete this book?"))) return; try { await API.deleteBook(b.id); await reload(); close(); after(); } catch (e) { toast(e.message || bi("মোছা যায়নি", "Could not delete"), "err"); } });
    check();
  });
}
let BK_TAB = "books";
const markErr = e => { const m = String(e && e.message || e); return /leaf_in_use/.test(m) ? bi("এই পাতার চেক ইতিমধ্যে এন্ট্রি আছে — মার্ক করা যাবে না", "This leaf already has a cheque entry — it cannot be marked") : /duplicate|23505|unique/i.test(m) ? bi("এই পাতা আগেই মার্ক করা আছে", "This leaf is already marked") : /admin_only|row-level|permission/i.test(m) ? bi("এই কাজের অনুমতি নেই", "Not allowed") : m; };
async function vBooks(v) {
  const admin = S.me.role === "admin";
  const filters = { mode: "all", query: "", sort: "priority", page: 0 };
  const draw = () => {
    if (CUR !== "books") return;
    const canMark = !S.marksOff && (admin || S.me.role === "staff");
    const ledger = bookLedger(), accounts = accMap();
    const rows = S.books.map(b => ({ b, st: bookStats(b, ledger), account: accounts[b.code] }));
    const active = rows.filter(({ b }) => b.status === "Active");
    const open = openMarks().length;
    const groups = [
      ["all", bi("সব বই", "All books"), rows.length],
      ["active", bi("সক্রিয়", "Active"), active.length],
      ["low", bi("পাতা কম", "Low stock"), active.filter(lowBook).length],
      ["missing", bi("হিসাবহীন পাতা", "Missing leaves"), active.reduce((n, r) => n + r.st.missingCount, 0)],
      ["open", bi("ফলো-আপ বাকি", "Open follow-ups"), open]
    ];
    const current = BK_TAB === "books" ? filters.mode : LF_F.st === "open" ? "open" : "";
    v.innerHTML = head(bi("চেক বই", "Cheque Books"), (canMark ? `<button class="btn ${admin ? "" : "pri"}" id="bk-mk">${ico("flag")} ${bi("পাতা মার্ক করুন", "Mark leaves")}</button>` : "") + (canAddBook() ? `<button class="btn pri" id="bk-add">${ico("plus")} ${bi("নতুন বই", "New book")}</button>` : "")) +
      `<div class="bk-overview" aria-label="${bi("চেক বইয়ের সারাংশ", "Cheque book overview")}">${groups.map(([id, label, n]) => `<button type="button" class="bk-stat" data-bk-mode="${id}" aria-pressed="${id === current}" ${S.marksOff && ["low", "missing", "open"].includes(id) ? "disabled" : ""}><span>${label}</span><strong class="num">${["open", "missing", "low"].includes(id) && S.marksOff ? "—" : money0(n)}</strong></button>`).join("")}</div>
      <div class="pbm bk-tabs"><button type="button" class="chip ${BK_TAB === "books" ? "on" : ""}" data-t="books" aria-pressed="${BK_TAB === "books"}">${bi("চেক বই", "Books")}</button><button type="button" class="chip ${BK_TAB === "leaves" ? "on" : ""}" data-t="leaves" aria-pressed="${BK_TAB === "leaves"}">${bi("পাতার রেজিস্টার", "Leaf register")}</button></div><div id="bk-body"></div>`;
    const show = (tab, focus) => { BK_TAB = tab; draw(); $(focus, v)?.focus({ preventScroll: true }); };
    $$(".bk-tabs .chip", v).forEach(c => c.onclick = () => show(c.dataset.t, `.bk-tabs [data-t="${c.dataset.t}"]`));
    $$("[data-bk-mode]", v).forEach(btn => btn.onclick = () => {
      const mode = btn.dataset.bkMode;
      if (mode === "open") {
        Object.assign(LF_F, { code: "", book: null, kind: "", st: "open", q: "" });
        LF_PF.m = "all";
      } else {
        Object.assign(filters, { mode, page: 0, query: "" });
      }
      show(mode === "open" ? "leaves" : "books", `[data-bk-mode="${mode}"]`);
    });
    if ($("#bk-add", v)) $("#bk-add", v).onclick = () => bookModal(null, draw);
    if ($("#bk-mk", v)) $("#bk-mk", v).onclick = () => leafMarkModal(null, draw);
    if (BK_TAB === "leaves") leafRegister($("#bk-body", v), draw);
    else booksTab($("#bk-body", v), rows, filters, { admin, canMark, draw, show });
  };
  draw();
}
const lowBook = ({ b, st }) => b.status === "Active" && st.remaining !== null && st.remaining <= 10;
const bookRisk = row => row.b.status !== "Active" ? 4 : row.st.missingCount ? 0 : lowBook(row) ? 1 : row.st.remaining === null ? 2 : 3;
function booksTab(host, rows, F, { admin, canMark, draw, show }) {
  const size = 24;
  host.innerHTML = `${S.marksOff ? `<div class="alert am">${bi("পাতার রেজিস্টার লোড হয়নি। বাকি ও হিসাবহীন পাতার সংখ্যা যাচাই করা যায়নি।", "The leaf register could not load. Remaining and missing counts are unavailable.")}</div>` : ""}<div class="card bk-search"><div><label class="f" for="bk-search">${bi("চেক বই খুঁজুন", "Search cheque books")}</label><input class="in" id="bk-search" type="search" value="${esc(F.query)}" placeholder="${bi("A/C, ব্যাংক, সিরিজ বা পাতা নং", "A/C, bank, series or leaf number")}"></div>
    <div><label class="f" for="bk-sort">${bi("সাজান", "Sort by")}</label><select class="in" id="bk-sort"><option value="priority">${bi("অগ্রাধিকার", "Priority")}</option><option value="account">A/C</option><option value="remaining">${bi("কম পাতা আগে", "Fewest leaves left")}</option></select></div></div>
    <p class="mut sm bk-count" id="bk-count" aria-live="polite"></p><div class="bk-cards" id="bk-cards"></div>
    <div class="cq-pager" id="bk-pages" hidden><button class="btn" id="bk-prev" type="button">‹ ${bi("আগের", "Previous")}</button><span class="mut sm" id="bk-page"></span><button class="btn" id="bk-next" type="button">${bi("পরের", "Next")} ›</button></div>`;
  const q = $("#bk-search", host), sort = $("#bk-sort", host), list = $("#bk-cards", host), count = $("#bk-count", host);
  const pager = $("#bk-pages", host), prev = $("#bk-prev", host), next = $("#bk-next", host);
  const byAccount = (a, b) => a.b.code.localeCompare(b.b.code) || b.b.first - a.b.first;
  const byPriority = (a, b) => bookRisk(a) - bookRisk(b) || b.st.missingCount - a.st.missingCount || byAccount(a, b);
  const byRemaining = (a, b) => Number(b.b.status === "Active") - Number(a.b.status === "Active") || (a.st.remaining ?? Infinity) - (b.st.remaining ?? Infinity) || byAccount(a, b);
  const meta = (l, val) => `<div><dt>${l}</dt><dd>${val}</dd></div>`;
  const filtered = () => {
    const key = chequeSearchKey(F.query), tokens = chequeDigits(F.query).split(/\s+/).map(chequeSearchKey).filter(Boolean), serial = chequeNumber(F.query);
    return rows.filter(r => {
      const { b, st, account } = r;
      if (F.mode === "active" && b.status !== "Active" || F.mode === "low" && !lowBook(r) ||
          F.mode === "missing" && (b.status !== "Active" || !st.missingCount)) return false;
      if (!key || (serial >= b.first && serial <= st.end)) return true;
      const hay = chequeSearchKey([b.code, b.series, b.first, b.last, b.status, account?.holder, account?.bank].join(" "));
      return tokens.every(term => { const n = chequeNumber(term); return hay.includes(term) || (n >= b.first && n <= st.end); });
    }).sort(F.sort === "account" ? byAccount : F.sort === "remaining" ? byRemaining : byPriority);
  };
  const paint = () => {
    const visible = filtered(), pages = Math.max(1, Math.ceil(visible.length / size));
    F.page = Math.min(F.page, pages - 1);
    const start = F.page * size, end = Math.min(start + size, visible.length);
    count.textContent = visible.length ? bi(`${visible.length}টির মধ্যে ${start + 1}–${end}টি বই`, `${start + 1}–${end} of ${visible.length} books`) : "";
    pager.hidden = pages <= 1;
    prev.disabled = !F.page; next.disabled = F.page >= pages - 1;
    $("#bk-page", pager).textContent = `${F.page + 1} / ${pages}`;
    list.innerHTML = visible.length ? visible.slice(start, end).map(row => {
      const { b, st, account } = row, id = esc(b.id), active = b.status === "Active";
      const marks = st.hasMarks;
      const missingPreview = st.gaps.slice(0, 4).map(([a, z]) => a === z ? a : `${a}–${z}`).join(", ");
      const left = active && !S.marksOff ? st.remaining : null;
      return `<article class="card bk-card ${S.marksOff ? "" : active && st.missingCount ? "has-gap" : lowBook(row) ? "has-low" : ""}">
        <div class="bk-card-head"><div><h3>${esc(b.code)}${b.series ? ` <span class="mut">· ${esc(b.series)}</span>` : ""}</h3><div class="mut sm">${esc([account?.holder, account?.bank].filter(Boolean).join(" · "))}</div></div>
        <span class="tag ${active ? "ok" : ""}">${esc(b.status)}</span></div>
        <div class="bk-range"><span class="num">${b.first}–${b.last ?? "?"}</span>${!S.marksOff && lowBook(row) ? `<span class="tag bk-low">${bi("পাতা কম", "Low stock")}</span>` : ""}</div>
        <dl class="bk-metrics">${meta(bi("ব্যবহৃত", "Posted"), money0(st.used))}${meta(bi("বাকি", "Left"), left === null ? "—" : money0(left))}${meta(bi("হিসাবহীন", "Missing"), S.marksOff ? "—" : money0(st.missingCount))}</dl>
        ${active && left !== null && st.capacity > 0 ? `<progress class="bk-meter" aria-label="${bi("বাকি পাতা", "Leaves left")}" value="${left}" max="${st.capacity}"></progress>` : ""}
        ${!S.marksOff && st.missingCount ? `<div class="bk-gap sm"><b>${bi("হিসাবহীন পাতা", "Missing leaves")}</b><span class="num">${missingPreview}${st.gaps.length > 4 ? "…" : ""}</span></div>` : ""}
        <details class="bk-details"><summary>${bi("বইয়ের তথ্য", "Book details")}</summary>
          <dl>${meta(bi("ট্র্যাক শুরু", "Tracking from"), st.start)}${meta(bi("সর্বশেষ পোস্ট", "Latest posted"), st.maxUsed ?? "—")}${meta(bi("ট্র্যাক করা মার্ক", "Marks in tracking range"), st.marks.length)}</dl>
          ${b.note ? `<p class="sm">${esc(b.note)}</p>` : ""}
          ${active && b.last == null ? `<p class="mut sm">${bi("শেষ পাতা সেট করলে বাকি পাতার সংখ্যা দেখা যাবে।", "Set the last leaf to display the remaining count.")}</p>` : ""}
        </details>
        ${(admin || marks || (canMark && active && st.missingCount)) ? `<div class="bk-actions">
          ${canMark && active && st.missingCount ? `<button class="btn sm" type="button" data-mk="${id}">${ico("flag")} ${bi("পাতা মার্ক করুন", "Mark missing")}</button>` : ""}
          ${marks ? `<button class="btn sm" type="button" data-lf="${id}">${bi("পাতার রেজিস্টার", "Leaf register")}</button>` : ""}
          ${admin ? `<button class="btn sm" type="button" data-e="${id}">${bi("এডিট", "Edit book")}</button>` : ""}</div>` : ""}
      </article>`;
    }).join("") : `<div class="card empty">${rows.length ? bi("এই ফিল্টারে কোনো বই নেই", "No books match this filter") : bi("এখনো কোনো চেক বই যোগ করা হয়নি", "No cheque books added")}</div>`;
  };
  q.oninput = () => { F.query = q.value; F.page = 0; paint(); };
  sort.value = F.sort;
  sort.onchange = () => { F.sort = sort.value; F.page = 0; paint(); };
  const turn = n => { F.page += n; paint(); count.scrollIntoView({ block: "nearest" }); };
  prev.onclick = () => turn(-1); next.onclick = () => turn(1);
  list.onclick = e => {
    const btn = e.target.closest("button");
    const row = rows.find(r => r.b.id === (btn?.dataset.e || btn?.dataset.mk || btn?.dataset.lf));
    if (!row) return;
    if (btn.dataset.e) bookModal(row.b, draw);
    if (btn.dataset.mk) leafMarkModal(row.b, draw);
    if (btn.dataset.lf) {
      Object.assign(LF_F, { code: row.b.code, book: { first: row.b.first, end: row.st.end }, kind: "", st: "all", q: "" });
      LF_PF.m = "all";
      show("leaves", '.bk-tabs [data-t="leaves"]');
    }
  };
  paint();
}

/* mark leaves: one or many leaves of a book → blank stub / lost / cancelled / unused / other, optional stub photo */
function parseLeafList(txt) {
  const out = new Set(), bad = []; chequeDigits(txt).split(/[,\s;]+/).filter(Boolean).forEach(t => {
    const m = t.match(/^(\d+)(?:[-–](\d+))?$/); if (!m) return bad.push(t);
    const a = +m[1], z = m[2] ? +m[2] : a; if (!Number.isSafeInteger(a) || !Number.isSafeInteger(z) || a < 1 || z < a || z - a > 400) return bad.push(t);
    for (let n = a; n <= z; n++) out.add(n);
  }); return { nos: [...out], bad };
}
function leafMarkModal(book0, after) {
  const books = S.books.filter(b => b.status === "Active"); if (!books.length) return toast(bi("আগে একটি চেক বই যোগ করুন (Admin)", "Add a cheque book first (Admin)"), "err");
  const am = accMap(), st = { photo: null }, sel = new Set(); let kind = "blank";
  modal(`<h2>✂️ ${bi("পাতা মার্ক করুন", "Mark leaves")}</h2>
   <label class="f" for="lm-b">${bi("চেক বই", "Cheque book")}</label><select class="in" id="lm-b">${books.map(b => `<option value="${b.id}" ${book0 && book0.id === b.id ? "selected" : ""}>${esc(b.code)} · ${esc(b.series || "")} ${b.first}–${b.last ?? "?"} · ${esc((am[b.code] || {}).holder || "")}</option>`).join("")}</select>
   <div id="lm-info" class="mut sm" style="margin:6px 0 10px"></div>
   <label class="f">${bi("পাতা বাছুন (ট্যাপ করুন)", "Pick leaves (tap)")}</label><div class="row" style="gap:6px;margin-bottom:6px"><button class="btn sm" style="flex:none" id="lm-all">${bi("পাতা বাছুন", "Select Page")}</button><button class="btn sm" style="flex:none" id="lm-none">${bi("কিছু না", "None")}</button></div>
   <div class="lm-chips" id="lm-ch"></div><div class="cq-pager" id="lm-pager" hidden><button type="button" class="btn sm" id="lm-prev" aria-label="${bi("আগের পাতা", "Previous page")}">‹</button><span id="lm-page" class="mut sm"></span><button type="button" class="btn sm" id="lm-next" aria-label="${bi("পরের পাতা", "Next page")}">›</button></div>
   <label class="f" for="lm-x" style="margin-top:10px">${bi("অন্য পাতা (নম্বর বা রেঞ্জ, যেমন 1223, 1230-1235)", "Other leaves (numbers or ranges, e.g. 1223, 1230-1235)")}</label><input class="in" id="lm-x" inputmode="numeric" autocomplete="off" placeholder="5291222, 5291230-5291235">
   <div id="lm-sum" class="b" style="margin:8px 0"></div>
   <label class="f">${bi("কারণ", "Reason")}</label><div class="rsn" id="lm-k">${LK_ORD.map(k => `<button type="button" class="rc ${k === kind ? "on" : ""}" data-k="${k}"><b>${LK[k].ic} ${lkName(k)}</b></button>`).join("")}</div>
   <label class="f" for="lm-n" style="margin-top:10px">${bi("মন্তব্য (ঐচ্ছিক)", "Note (optional)")}</label><input class="in" id="lm-n" placeholder="${bi("যেমন: মুড়ি ফাঁকা, কে নিয়েছে জানা নেই", "e.g. stub is blank, nobody knows who took it")}">
   <label class="f" style="margin-top:10px">${bi("মুড়ির ছবি (ঐচ্ছিক — সব পাতার জন্য একটি)", "Stub photo (optional — one photo for all selected leaves)")}</label>
   <div class="photo-in"><label class="btn" for="lm-pc">${ico("cam")} ${bi("ছবি তুলুন", "Camera")}</label><label class="btn" for="lm-pg">${ico("img")} ${bi("গ্যালারি", "Gallery")}</label><input type="file" id="lm-pc" accept="image/*" capture="environment" hidden><input type="file" id="lm-pg" accept="image/*" hidden><img id="lm-img" class="hide"><button class="btn sm ghost hide" id="lm-px">✕</button></div>
   <div class="modal-actions"><button class="btn pri" id="lm-ok">${ico("save")} ${bi("সেভ", "Save")}</button><button class="btn" id="lm-c">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    const bk = () => S.books.find(b => b.id === $("#lm-b", root).value), manual = () => parseLeafList($("#lm-x", root).value);
    const get = id => $("#lm-" + id, root), size = 36, limit = 400;
    let page = 0, stats = bookStats(bk());
    const all = () => new Set([...sel, ...manual().nos]);
    const selectedText = () => {
      const n = all().size, m = manual();
      get("sum").textContent = bi(`${n}টি পাতা নির্বাচিত`, `${n} leaves selected`) +
        (m.bad.length ? bi(" · নম্বর বা রেঞ্জ ঠিক করুন", " · Check the number or range format") : "");
    };
    const visible = () => gapPage(stats.gaps, page * size, size);
    const chips = () => {
      const pages = Math.max(1, Math.ceil(stats.missingCount / size));
      get("info").textContent = bi(`${stats.missingCount}টি হিসাবহীন পাতা`, `${stats.missingCount} unaccounted leaves`);
      get("pager").hidden = pages === 1;
      get("prev").disabled = page === 0;
      get("next").disabled = page >= pages - 1;
      get("page").textContent = `${page + 1} / ${pages}`;
      get("all").disabled = !stats.missingCount;
      get("ch").innerHTML = visible().map(n => `<button type="button" class="chip ${sel.has(n) ? "on" : ""}" aria-pressed="${sel.has(n)}" data-n="${n}">${n}</button>`).join("");
      selectedText();
    };
    const add = n => {
      if (sel.size >= limit) return toast(bi("একবারে সর্বোচ্চ ৪০০টি পাতা বাছুন।", "Select up to 400 leaves at a time."), "err");
      sel.add(n);
    };
    get("ch").onclick = e => {
      const chip = e.target.closest("button[data-n]");
      if (!chip) return;
      const n = Number(chip.dataset.n);
      if (sel.has(n)) sel.delete(n); else add(n);
      chip.classList.toggle("on", sel.has(n));
      chip.setAttribute("aria-pressed", sel.has(n));
      selectedText();
    };
    get("b").onchange = () => { sel.clear(); get("x").value = ""; page = 0; stats = bookStats(bk()); chips(); };
    get("x").oninput = selectedText;
    get("prev").onclick = () => { page--; chips(); };
    get("next").onclick = () => { page++; chips(); };
    get("all").onclick = () => {
      const leaves = visible().filter(n => !sel.has(n));
      if (sel.size + leaves.length > limit) return toast(bi("একবারে সর্বোচ্চ ৪০০টি পাতা বাছুন।", "Select up to 400 leaves at a time."), "err");
      leaves.forEach(n => sel.add(n)); chips();
    };
    get("none").onclick = () => { sel.clear(); chips(); };
    chips();
    $$("#lm-k .rc", root).forEach(b => b.onclick = () => { kind = b.dataset.k; $$("#lm-k .rc", root).forEach(x => x.classList.toggle("on", x === b)); });
    photoPicker(root, st, { inp: "lm-pg", cam: "lm-pc", img: "lm-img", x: "lm-px" }); $("#lm-c", root).onclick = close;
    $("#lm-ok", root).onclick = async () => {
      const b = bk(), nos = [...all()].sort((x, y) => x - y), btn = get("ok");
      if (btn.disabled) return;
      const m = manual(); if (m.bad.length) return toast(bi("ভুল ফরম্যাট: ", "Bad format: ") + m.bad.join(", "), "err");
      const bound = bookStats(b).end;
      const out = nos.filter(n => n < b.first || n > bound); if (out.length) return toast(bi(`এই নম্বরগুলো এই বইয়ের বাইরে: ${out.slice(0, 6).join(", ")}`, `These numbers are outside this book: ${out.slice(0, 6).join(", ")}`), "err");
      if (!nos.length) return toast(bi("অন্তত একটি পাতা বাছুন", "Pick at least one leaf"), "err");
      if (nos.length > limit) return toast(bi("একবারে সর্বোচ্চ ৪০০টি পাতা বাছুন।", "Select up to 400 leaves at a time."), "err");
      const posted = new Set(S.cheques.filter(c => c.code === b.code).map(c => c.no));
      const used = nos.filter(n => posted.has(n)); if (used.length) return toast(bi(`এই পাতাগুলোর চেক এন্ট্রি আছে: ${used.slice(0, 6).join(", ")}`, `These leaves already have cheque entries: ${used.slice(0, 6).join(", ")}`), "err");
      const dup = nos.filter(n => markOf(b.code, n)); if (dup.length) return toast(bi(`আগেই মার্ক করা আছে: ${dup.slice(0, 6).join(", ")}`, `Already marked: ${dup.slice(0, 6).join(", ")}`), "err");
      if (nos.length > 20 && !ask(bi(`${nos.length}টি পাতা "${LK[kind].bn}" হিসেবে মার্ক করবেন?`, `Mark ${nos.length} leaves as "${LK[kind].en}"?`))) return;
      btn.disabled = true;
      try {
        let ph = null; if (st.photo) { if (!navigator.onLine && !DEMO) throw new Error(bi("ছবি সেভ করতে ইন্টারনেট লাগবে", "Internet is needed to save the photo")); ph = `leaf/${norm(b.code)}_${nos[0]}_${Date.now().toString(36)}.jpg`; await API.uploadPhoto(ph, st.photo); }
        await API.addMarks(nos.map(no => ({ code: b.code, no, kind, note: $("#lm-n", root).value.trim(), photo: ph })));
        await reload(); close(); Object.assign(LF_F, { code: b.code, book: { first: b.first, end: bookStats(b).end }, kind: "", st: "all", q: "" }); LF_PF.m = "all"; BK_TAB = "leaves"; after?.(); toast(bi(`✔ ${nos.length}টি পাতা মার্ক হয়েছে (${LK[kind].bn})`, `✔ ${nos.length} leaf(s) marked (${LK[kind].en})`));
      } catch (e) { toast(markErr(e), "err"); btn.disabled = false; }
    };
  });
}
function leafResolveModal(m, after) {
  const Q = [["ব্যাংক নিশ্চিত করেছে: উপস্থাপন হয়নি", "Bank confirmed: not presented"], ["Stop Payment দেওয়া হয়েছে", "Stop payment given"], ["খুঁজে পাওয়া গেছে", "Found"], ["ভুলে মুড়ি লেখা হয়নি, চেকটি ব্যবহৃত", "Used, stub was just not filled"]];
  modal(`<h2>${bi("নিষ্পত্তি করুন", "Close this trace")} · ${esc(acLabel(m.code))} · ${esc(leafLabel(m.code, m.no))}</h2><div style="margin-bottom:10px">${lkTag(m.kind)}</div>
   <label class="f">${bi("কীভাবে নিষ্পত্তি হলো?", "How was it settled?")}</label><input class="in" id="lr-n" autocomplete="off"><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${Q.map((q, i) => `<span class="chip" data-i="${i}">${bi(q[0], q[1])}</span>`).join("")}</div>
   <div class="modal-actions"><button class="btn pri" id="lr-ok">${bi("নিষ্পত্তি", "Close trace")}</button><button class="btn" id="lr-c">${bi("বাতিল", "Cancel")}</button></div>`, (root, close) => {
    $$(".chip", root).forEach(c => c.onclick = () => { $("#lr-n", root).value = bi(Q[+c.dataset.i][0], Q[+c.dataset.i][1]); }); $("#lr-c", root).onclick = close;
    $("#lr-ok", root).onclick = async () => { try { await API.resolveMark(m.id, $("#lr-n", root).value.trim()); await reload(); close(); after && after(); toast(bi("✔ নিষ্পত্তি হয়েছে", "✔ Trace closed")); } catch (e) { toast(markErr(e), "err"); } };
  });
}
function leafPhotoModal(m) {
  modal(`<h2>${esc(acLabel(m.code))} · ${esc(leafLabel(m.code, m.no))}</h2><div style="margin-bottom:8px">${lkTag(m.kind)}</div><div id="lp-i" class="mut">…</div><div class="modal-actions"><button class="btn" id="lp-c">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
    $("#lp-c", root).onclick = close;
    API.photoUrl(m.photo).then(u => $("#lp-i", root).innerHTML = `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="stub" style="width:100%;border-radius:12px;border:1px solid var(--line)"></a>`).catch(e => $("#lp-i", root).textContent = bi("ছবি লোড হয়নি: ", "Photo failed to load: ") + (e.message || e));
  });
}
const LF_F = { code: "", book: null, kind: "", st: "all", q: "" }, LF_PF = pbInit("all"), LF_PBO = { all: true };
function leafRegister(host, redraw) {
  const admin = S.me.role === "admin", am = accMap(), F = LF_F, PF = LF_PF;
  const codes = [...new Set([...S.marks.map(m => m.code), F.code].filter(Boolean))].sort();
  let page = 0;
  const size = 40;
  host.innerHTML = `<div class="card tbar noprint">${pbBar("lf", PF, LF_PBO)}<div class="grid g3" style="margin-top:10px;gap:10px">
     <div><label class="f" for="lf-c">A/C</label><select class="in" id="lf-c"><option value="">${bi("সব", "All")}</option>${codes.map(c => `<option ${c === F.code ? "selected" : ""} value="${esc(c)}">${esc(c)} · ${esc((am[c] || {}).holder || "")}</option>`).join("")}</select></div>
     <div><label class="f" for="lf-k">${bi("কারণ", "Reason")}</label><select class="in" id="lf-k"><option value="">${bi("সব", "All")}</option>${LK_ORD.map(k => `<option value="${k}" ${k === F.kind ? "selected" : ""}>${lkName(k)}</option>`).join("")}</select></div>
     <div><label class="f" for="lf-s">${bi("অবস্থা", "State")}</label><select class="in" id="lf-s"><option value="all" ${F.st === "all" ? "selected" : ""}>${bi("সব", "All")}</option><option value="open" ${F.st === "open" ? "selected" : ""}>${bi("খোলা (খুঁজতে হবে)", "Open (to trace)")}</option><option value="done" ${F.st === "done" ? "selected" : ""}>${bi("নিষ্পত্তি", "Closed")}</option></select></div></div>
     <div style="margin-top:10px"><input type="search" class="in" id="lf-q" aria-label="${bi("পাতা খুঁজুন", "Search leaves")}" placeholder="${bi("পাতার নম্বর / মন্তব্য খুঁজুন", "Search leaf no. / note")}" value="${esc(F.q)}"></div></div>
   <div id="lf-scope" class="bk-scope" ${F.book ? "" : "hidden"}><span>${F.book ? bi("বইয়ের সীমা", "Book range") + " · " + F.book.first + "–" + (Number.isFinite(F.book.end) ? F.book.end : "?") : ""}</span><button class="btn sm" type="button" id="lf-unscope">${bi("সব বই দেখুন", "All books")}</button></div>
   <div class="ksum" id="lf-sum"></div><div class="tb-act noprint"><button class="btn" id="lf-x">${ico("dl")} Excel</button><button class="btn" id="lf-p">${ico("print")} ${bi("প্রিন্ট", "Print")}</button></div>
   <p class="mut sm bk-count" id="lf-count" aria-live="polite"></p><div class="bk-cards" id="lf-list"></div>
   <div class="cq-pager" id="lf-pager" hidden><button class="btn" type="button" id="lf-prev">‹ ${bi("আগের", "Previous")}</button><span class="mut sm" id="lf-page"></span><button class="btn" type="button" id="lf-next">${bi("পরের", "Next")} ›</button></div>`;
  const filt = () => { const [a, b] = pbRange(PF), q = chequeDigits(F.q).toLowerCase(); return S.marks.filter(m => (!F.code || m.code === F.code) && (!F.book || (m.no >= F.book.first && m.no <= F.book.end)) && (!F.kind || m.kind === F.kind) && (F.st === "all" || (F.st === "open") === !m.resolved) && (PF.m === "all" || (m.at && m.at.slice(0, 10) >= a && m.at.slice(0, 10) <= b)) && (!q || String(m.no).includes(q) || (m.note || "").toLowerCase().includes(q) || m.code.toLowerCase().includes(q))).sort((x, y) => (y.at || "").localeCompare(x.at || "") || x.no - y.no); };
  const draw = () => {
    const arr = filt(), kc = (l, n, cls = "") => `<div class="kc ${cls}"><span>${l}</span><div class="kv"><b>${n}</b></div></div>`, c = k => arr.filter(m => m.kind === k).length;
    $("#lf-sum", host).innerHTML = kc(bi("খোলা (খুঁজতে হবে)", "Open (to trace)"), arr.filter(m => !m.resolved).length, "main") + kc(bi("মোট মার্ক", "Total marked"), arr.length) + LK_ORD.filter(k => c(k)).map(k => kc(`${LK[k].ic} ${lkName(k)}`, c(k))).join("") + kc(bi("নিষ্পত্তি", "Closed"), arr.filter(m => m.resolved).length, "st-cleared");
    const pages = Math.max(1, Math.ceil(arr.length / size));
    page = Math.min(page, pages - 1);
    const start = page * size, end = Math.min(start + size, arr.length);
    $("#lf-count", host).textContent = arr.length ? bi(`${arr.length}টির মধ্যে ${start + 1}–${end}টি পাতা`, `${start + 1}–${end} of ${arr.length} leaves`) : "";
    $("#lf-pager", host).hidden = pages <= 1;
    $("#lf-prev", host).disabled = !page;
    $("#lf-next", host).disabled = page >= pages - 1;
    $("#lf-page", host).textContent = `${page + 1} / ${pages}`;
    $("#lf-list", host).innerHTML = arr.length ? arr.slice(start, end).map(m => `<article class="card bk-card">
      <div class="bk-card-head"><div><h3>${esc(leafLabel(m.code, m.no))}</h3><div class="mut sm">${esc([m.code, am[m.code]?.holder].filter(Boolean).join(" · "))}</div></div><span class="tag ${m.resolved ? "ok" : "bk-low"}">${m.resolved ? bi("নিষ্পত্তি", "Closed") : bi("খোলা", "Open")}</span></div>
      <div class="bk-range">${lkTag(m.kind)}<span class="mut sm">${m.at ? dmy(m.at.slice(0, 10)) : "—"}${m.by ? " · " + esc(m.by) : ""}</span></div>
      ${m.note ? `<p class="bk-note sm">${esc(m.note)}</p>` : ""}
      ${m.resolved && (m.rnote || m.rby) ? `<p class="bk-note mut sm">✓ ${esc([m.rnote, m.rby, m.rat && dmy(m.rat.slice(0, 10))].filter(Boolean).join(" · "))}</p>` : ""}
      ${admin || m.photo ? `<div class="bk-actions">
        ${m.photo ? `<button class="btn sm" type="button" data-ph="${esc(m.id)}">${ico("img")} ${bi("মুড়ির ছবি", "Stub photo")}</button>` : ""}
        ${admin ? `${m.resolved ? `<button class="btn sm" type="button" data-ro="${esc(m.id)}">${bi("আবার খুলুন", "Reopen")}</button>` : `<button class="btn ok sm" type="button" data-rs="${esc(m.id)}">${bi("নিষ্পত্তি", "Close follow-up")}</button>`}<button class="btn bad sm" type="button" data-dl="${esc(m.id)}">${bi("মার্ক মুছুন", "Delete mark")}</button>` : ""}
      </div>` : ""}
    </article>`).join("") : `<div class="card empty">${S.marksOff ? bi("পাতার রেজিস্টার লোড হয়নি", "The leaf register could not load") : S.marks.length ? bi("এই ফিল্টারে কিছু নেই", "Nothing matches this filter") : bi("এখনো কোনো পাতা মার্ক করা হয়নি", "No leaves marked yet")}</div>`;
    const by = id => S.marks.find(m => m.id === id);
    $$("[data-ph]", host).forEach(b => b.onclick = () => leafPhotoModal(by(b.dataset.ph)));
    $$("[data-rs]", host).forEach(b => b.onclick = () => leafResolveModal(by(b.dataset.rs), redraw));
    $$("[data-ro]", host).forEach(b => b.onclick = async () => { try { await API.reopenMark(b.dataset.ro); await reload(); redraw(); } catch (e) { toast(markErr(e), "err"); } });
    $$("[data-dl]", host).forEach(b => b.onclick = async () => { const m = by(b.dataset.dl); if (!ask(bi(`${m.code} · ${leafLabel(m.code, m.no)}-এর মার্ক মুছবেন? (চেক পাতা মুছে যাবে না, শুধু এই রেকর্ড)`, `Delete the mark for ${m.code} · ${leafLabel(m.code, m.no)}? (only this record is removed)`))) return; try { await API.deleteMark(m.id); await reload(); redraw(); toast(bi("মুছে ফেলা হয়েছে", "Deleted")); } catch (e) { toast(markErr(e), "err"); } });
  };
  const turn = delta => { page += delta; draw(); $("#lf-count", host).scrollIntoView({ block: "nearest" }); };
  $("#lf-prev", host).onclick = () => turn(-1);
  $("#lf-next", host).onclick = () => turn(1);
  $("#lf-unscope", host).onclick = () => { F.book = null; F.code = ""; redraw(); };
  pbBind(host, "lf", PF, () => { page = 0; draw(); }, LF_PBO);
  [["lf-c", "code"], ["lf-k", "kind"], ["lf-s", "st"], ["lf-q", "q"]].forEach(([id, k]) => $("#" + id, host).addEventListener(id === "lf-q" ? "input" : "change", e => { F[k] = e.target.value; page = 0; if (k === "code" && F.book) { F.book = null; $("#lf-scope", host).hidden = true; } draw(); }));
  $("#lf-x", host).onclick = () => exportLeavesXlsx(filt(), `Leaf_Register_${PF.m === "all" ? today() : pbRange(PF).join("_to_")}.xlsx`, $("#lf-x", host));
  $("#lf-p", host).onclick = () => {
    const arr = filt().sort((x, y) => x.code.localeCompare(y.code) || x.no - y.no); if (!arr.length) return toast(bi("ডাটা নেই", "No data"), "err");
    const [pa, pb] = pbRange(PF), f = PF.m === "all" ? (arr.map(m => m.at?.slice(0, 10)).filter(Boolean).sort()[0] || today()) : pa, t = PF.m === "all" ? today() : pb, c = k => arr.filter(m => m.kind === k).length;
    printSheet(repSheet("lf-sheet", "Leaf Register · Missing / Blank-stub Cheque Leaves", f, t,
      repKpi([["Open (to trace)", arr.filter(m => !m.resolved).length, "k2"], ["Blank stub", c("blank"), ""], ["Lost / stolen", c("lost"), ""], ["Cancelled / Unused / Other", `${c("cancelled")} / ${c("unused")} / ${c("other")}`, ""]]),
      repOne(repBox(`Leaves (${arr.length})`, ["~A/C", "~Holder", "~Leaf no.", "~Reason", "~State", "~Note / settlement", "~Marked"], arr.map(m => `<tr><td><b>${esc(m.code)}</b></td><td>${esc((am[m.code] || {}).holder || "")}</td><td class="b">${esc(leafLabel(m.code, m.no))}</td><td>${esc(LK[m.kind].en)}</td><td>${m.resolved ? "Closed" : "<b>OPEN</b>"}</td><td>${esc(m.note || "")}${m.resolved && (m.rnote || m.rby) ? `<div class="mut" style="font-size:10px">${esc([m.rnote, m.rby && "by " + m.rby].filter(Boolean).join(" · "))}</div>` : ""}</td><td class="cd">${m.at ? dmy(m.at.slice(0, 10)) : "—"}<div class="mut" style="font-size:10px">${esc(m.by || "")}</div></td></tr>`).join(""))), ""), "Leaf_Register");
  };
  draw();
}
async function exportLeavesXlsx(rows, filename, btn) {
  if (!rows.length) return toast(bi("ডাটা নেই", "No data"), "err");
  const lbl = btn && btn.innerHTML, prog = t => { if (btn) btn.innerHTML = t; }, am = accMap();
  try { prog("⏳ …"); await loadScript("vendor/exceljs.min.js");
    const wb = new ExcelJS.Workbook(); wb.creator = "Nabiad"; const ws = wb.addWorksheet("Leaf register", { views: [{ state: "frozen", ySplit: 1 }] });
    const head = ["Marked on", "A/C Code", "Holder", "Bank", "Series", "Leaf No", "Reason", "State", "Note", "Marked by", "Settled by", "Settled on", "Settlement note", "Stub photo"], widths = [12, 12, 26, 22, 9, 12, 20, 9, 30, 16, 16, 12, 30, 34];
    ws.columns = head.map((h, i) => ({ header: h, key: "c" + i, width: widths[i] }));
    const hr = ws.getRow(1); hr.height = 22; hr.eachCell(c => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } }; c.alignment = { vertical: "middle" }; });
    const bkOf = m => bookForLeaf(m.code, m.no);
    rows.forEach(m => { const a = am[m.code] || {}, b = bkOf(m), r = ws.addRow([m.at ? dmy(m.at.slice(0, 10)) : "", m.code, a.holder || "", a.bank || "", b && b.series || "", m.no, LK[m.kind].en, m.resolved ? "Closed" : "OPEN", m.note || "", m.by || "", m.rby || "", m.rat ? dmy(m.rat.slice(0, 10)) : "", m.rnote || ""]); r.alignment = { vertical: "middle", wrapText: true }; if (!m.resolved) r.getCell(8).font = { bold: true, color: { argb: "FFDC2626" } }; });
    const withPh = rows.map((m, i) => [m, i]).filter(([m]) => m.photo); let done = 0, cache = {};
    const work = async ([m, i]) => { try { const t = await (cache[m.photo] ||= photoThumb(m.photo)), w = 230, h = Math.round(t.h * w / t.w), id = (t.id ??= wb.addImage({ base64: t.b64, extension: "jpeg" })); ws.getRow(i + 2).height = Math.max(20, h * 0.75 + 4); ws.addImage(id, { tl: { col: head.length - 1, row: i + 1 + 0.04 }, ext: { width: w, height: h } }); } catch { ws.getCell(i + 2, head.length).value = bi("(ছবি আনা যায়নি)", "(photo unavailable)"); } prog(`⏳ ${++done}/${withPh.length}`); };
    const q = [...withPh]; await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) await work(q.shift()); }));
    const buf = await wb.xlsx.writeBuffer(); dlBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
    toast(bi(`✔ Excel তৈরি — ${rows.length}টি পাতা, ${withPh.length}টি ছবিসহ`, `✔ Excel ready — ${rows.length} leaf(s), ${withPh.length} with photo`));
  } catch (e) { console.error(e); toast(bi("Excel তৈরি হয়নি: ", "Excel failed: ") + (e.message || e), "err"); }
  finally { if (btn) btn.innerHTML = lbl; }
}

/* ---------- admin ---------- */
const BANKS = ["United Commercial Bank PLC|UCB", "BRAC Bank PLC|BBL", "Dutch-Bangla Bank PLC|DBBL", "Pubali Bank PLC|PBL", "Eastern Bank PLC|EBL", "National Bank PLC|NBL", "Islami Bank Bangladesh PLC|IBBL", "Standard Bank PLC|SBL", "IFIC Bank PLC|IFIC", "Mercantile Bank PLC|MBL", "Agrani Bank PLC|ABL", "Sonali Bank PLC|SONALI", "Janata Bank PLC|JANATA", "Rupali Bank PLC|RUPALI", "The City Bank PLC|CITY", "Prime Bank PLC|PRIME", "Bank Asia PLC|BAL", "Dhaka Bank PLC|DHAKA", "Jamuna Bank PLC|JBL", "Mutual Trust Bank PLC|MTBL", "Southeast Bank PLC|SEBL", "ONE Bank PLC|ONE", "Trust Bank PLC|TBL", "Uttara Bank PLC|UBL", "AB Bank PLC|AB", "NCC Bank PLC|NCC", "The Premier Bank PLC|PREMIER", "EXIM Bank PLC|EXIM", "Al-Arafah Islami Bank PLC|AIBL", "Shahjalal Islami Bank PLC|SJIBL", "First Security Islami Bank PLC|FSIBL", "Social Islami Bank PLC|SIBL", "Standard Chartered Bank|SCB", "HSBC|HSBC", "Bangladesh Krishi Bank|BKB", "Nagad (MFS)|NAGAD", "bKash (MFS)|BKASH"];
const AC_TYPES = ["Current", "Savings", "Al-Wadeeah Current (AWCA)", "Mudaraba Savings (MSA)", "Mudaraba Short Notice (MSNA)", "SND / Short Notice", "Current (VIP Banking)", "Savings (Imperial Priority)", "Savings (Islamic)", "OD", "CC / COD", "Term Loan", "FDR", "Credit Card Cheque", "MFS", "Other"];
function datalist(id, values) { const u = [...new Set(values.filter(Boolean).map(x => String(x).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)).slice(0, 400); return `<datalist id="${id}">${u.map(x => `<option value="${esc(x)}">`).join("")}</datalist>`; }
/* ---------- bank details helpers: routing / SWIFT / completeness / share ---------- */
// commonly published SWIFT/BIC codes — only offered as a suggestion, always confirm with the bank
const SWIFT = { BBL: "BRAKBDDH", DBBL: "DBBLBDDH", IBBL: "IBBLBDDH", PBL: "PUBABDDH", EBL: "EBLDBDDH", UCB: "UCBLBDDH", CITY: "CIBLBDDH", PRIME: "PRBLBDDH", SCB: "SCBLBDDX", HSBC: "HSBCBDDH", SONALI: "BSONBDDH", JANATA: "JANBBDDH", ABL: "AGBKBDDH", RUPALI: "RUPBBDDH", NBL: "NBLBBDDH", SBL: "SDBLBDDH", IFIC: "IFICBDDH", MBL: "MBLBBDDH", BAL: "BALBBDDH", DHAKA: "DHBLBDDH", JBL: "JAMUBDDH", MTBL: "MTBLBDDH", SEBL: "SEBDBDDH", ONE: "ONEBBDDH", TBL: "TTBLBDDH", UBL: "UTBLBDDH", AB: "ABBLBDDH", NCC: "NCCLBDDH", PREMIER: "PRMRBDDH", EXIM: "EXBKBDDH", AIBL: "ALARBDDH", SJIBL: "SJBLBDDH", FSIBL: "FSEBBDDH", SIBL: "SOIVBDDH", BKB: "BKBABDDH" };
const bankPrefix = name => { const bk = BANKS.find(b => b.split("|")[0].toLowerCase() === String(name || "").trim().toLowerCase()); return bk ? bk.split("|")[1] : ""; };
// Verified branch metadata, independent of the company's saved bank accounts.
const BANK_BRANCH_MASTER = [
  { bank: "IBBL", name: "Kawranbazar Branch, Dhaka", district: "Dhaka", routing: "125262536", swift: "IBBLBDDH222", branchCode: "222",
    aliases: ["Kawran Bazar", "Karwan Bazar", "Kawranbazar"],
    source: "https://www.islamibankbd.com/index.php/branch/kawranbazar-branch" }
];
const branchBankPrefix = bank => bankPrefix(bank) ||
  (/^(?:ibbl|islamibankbangladesh(?:plc|ltd|limited)?)$/.test(chequeSearchKey(bank)) ? "IBBL" : "");
const branchNameKey = name => chequeSearchKey(name).replace(/(?:branch(?:dhaka)?|dhaka)$/, "");
function bankBranchMatch(bank, name) {
  const key = branchNameKey(name);
  return key && BANK_BRANCH_MASTER.find(b => b.bank === branchBankPrefix(bank) &&
    [b.name, ...b.aliases].some(alias => branchNameKey(alias) === key));
}
const branchSearchAliases = b => b.aliases.flatMap(name => [name, `${name} Branch`, `${name} Branch, Dhaka`]);
function bankBranchOptions(bank, accounts) {
  const master = BANK_BRANCH_MASTER.filter(b => b.bank === branchBankPrefix(bank));
  const items = master.map(b => ({ value: b.name, label: "", sub: [b.aliases.join(" / "), b.routing, b.swift, b.branchCode].join(" · "), aliases: branchSearchAliases(b), branch: b }));
  const seen = new Set(items.map(it => chequeSearchKey(it.value)));
  for (const a of accounts) {
    const name = String(a.branch || "").trim(), key = chequeSearchKey(name);
    if (!key || seen.has(key) || bankBranchMatch(bank, name)) continue;
    seen.add(key); items.push({ value: name, label: "", sub: "" });
  }
  return items.sort((a, b) => Number(!!b.branch) - Number(!!a.branch) || a.value.localeCompare(b.value));
}
function bankBranchSearchText(a) {
  const b = bankBranchMatch(a.bank, a.branch);
  return b ? [a.branch, b.name, ...branchSearchAliases(b), b.routing, b.swift, b.branchCode].join(" ") : a.branch;
}
const isMFS = a => /\bMFS\b|bkash|nagad|rocket/i.test(`${a.bank} ${a.type}`);
const ACC_FIELDS = [["holder", "হোল্ডারের নাম"], ["bank", "ব্যাংক"], ["acno", "A/C নং"], ["branch", "শাখা"], ["routing", "Routing নং"], ["type", "ধরন"]];
const accNeed = a => ACC_FIELDS.filter(([k]) => !(isMFS(a) && ["branch", "routing", "acno", "type"].includes(k)));
function accMissing(a) { return accNeed(a).filter(([k]) => !String(a[k] || "").trim()).map(([k, l]) => ({ k, l })); }
const accPct = a => { const need = accNeed(a).length; return Math.round((need - accMissing(a).length) / need * 100); };
const fmtAcno = s => String(s || "").replace(/\s+/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
function accText(list, opt = {}) {
  return list.map((a, i) => [list.length > 1 ? `${i + 1})` : "", a.bank && `Bank: ${a.bank}`, a.branch && `Branch: ${a.branch}`, !opt.cheque && a.routing && `Routing No: ${a.routing}`, !opt.cheque && a.swift && `SWIFT: ${a.swift}`, a.holder && `A/C Name: ${a.holder}`, a.acno && `A/C No: ${a.acno}`].filter(Boolean).join("\n")).join("\n\n");
}
async function copyText(t, msg = "কপি হয়েছে") { try { await navigator.clipboard.writeText(t); toast(msg); } catch { const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch { toast("কপি করা যায়নি", "err"); } ta.remove(); } }
const bookBlob = async a => { const u = await API.photoUrl(a.book_photo); const r = await fetch(u); return await r.blob(); };
const pngOf = async blob => { const bm = await createImageBitmap(blob), cv = document.createElement("canvas"); cv.width = bm.width; cv.height = bm.height; cv.getContext("2d").drawImage(bm, 0, 0); return await new Promise(r => cv.toBlob(r, "image/png")); };
const dlBlob = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
function viewBookPhoto(a) {
  modal(`<h2>${ico("img")} Cheque book · ${esc(a.code)}</h2><div class="mut sm">${esc(a.holder || "")} · ${esc(a.bank || "")}</div><div id="bk-i" style="margin-top:10px"><div class="skel" style="height:200px"></div></div><div class="modal-actions"><button class="btn pri" id="bk-s">${ico("share")} শেয়ার</button><button class="btn fix" id="bk-x">বন্ধ</button></div>`, (root, close) => {
    API.photoUrl(a.book_photo).then(u => $("#bk-i", root).innerHTML = `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="cheque book" style="width:100%;border-radius:12px;border:1px solid var(--line)"></a>`).catch(e => $("#bk-i", root).innerHTML = `<div class="mut">${bi("ছবি লোড হয়নি: ", "Photo failed to load: ")}${esc(e.message || e)}</div>`);
    $("#bk-x", root).onclick = close; $("#bk-s", root).onclick = () => { close(); shareAccounts([a], "chq"); };
  });
}
function shareAccounts(list, startMode) {
  if (!list.length) return; let mode = startMode || "full", blobs = null;
  const withPh = () => list.filter(a => a.book_photo);
  const getBlobs = async () => blobs || (blobs = await Promise.all(withPh().map(async a => ({ a, blob: await bookBlob(a) }))));
  const cardHtml = () => `<div class="shc" id="sh-card">${list.map(a => { const b = brandOf(a); return `<div class="shc-i" style="--b1:${b.c1};--b2:${b.c2}"><div class="shc-h"><span class="blogo">${esc(b.s)}</span><b>${esc(a.bank || "")}</b></div><div class="shc-b"><div class="shc-n">${esc(a.holder || "")}</div><div class="shc-a">${esc(fmtAcno(a.acno) || "—")}</div><div class="shc-m">${[a.branch, a.routing && "Routing " + a.routing].filter(Boolean).map(esc).join(" · ")}</div></div></div>`; }).join("")}<div class="shc-f">NABIAD GROUP</div></div>`;
  modal(`<h2>${ico("share")} ব্যাংক তথ্য শেয়ার <span class="tag">${list.length}</span></h2>
   <div class="seg" id="sh-mode" style="margin-bottom:10px"><span class="chip" data-m="full">সব তথ্য</span><span class="chip" data-m="chq">A/C with Cheque</span></div>
   <label class="f">যা পাঠানো হবে <span class="mut">(চাইলে বদলাতে পারেন)</span></label><textarea class="in" id="sh-t" rows="${Math.min(14, list.length * 6 + 1)}" style="height:auto;font-family:ui-monospace,Menlo,monospace;font-size:13px;line-height:1.5"></textarea>
   <div id="sh-ph"></div><div id="sh-warn"></div>
   <div class="shgrid" id="sh-btns"></div>
   <div id="sh-prev" style="position:absolute;left:-9999px;top:0"></div>
   `, (root, close) => {
    const ta = $("#sh-t", root), btns = $("#sh-btns", root);
    const warn = () => {
      const miss = list.filter(a => accMissing(a).some(m => ["bank", "acno", "holder"].includes(m.k) || (mode === "full" && ["branch", "routing"].includes(m.k))));
      const nop = mode === "chq" ? list.filter(a => !a.book_photo) : [];
      $("#sh-warn", root).innerHTML = (miss.length ? `<div class="alert am" style="margin-top:8px">⚠ <span>কিছু তথ্য বাকি আছে: ${miss.map(a => `<b>${esc(a.code)}</b> (${accMissing(a).filter(m => ["bank", "acno", "holder", ...(mode === "full" ? ["branch", "routing"] : [])].includes(m.k)).map(m => `<span>${m.l}</span>`).join(", ")})`).join(" · ")}</span></div>` : "") + (nop.length ? `<div class="alert am" style="margin-top:8px">📷 <span>Cheque book-এর ছবি নেই: ${nop.map(a => `<b>${esc(a.code)}</b>`).join(", ")} — অ্যাকাউন্ট এডিটে ছবি যোগ করুন</span></div>` : "");
    };
    const phStrip = async () => {
      const box = $("#sh-ph", root); if (mode !== "chq") return box.innerHTML = ""; const w = withPh(); if (!w.length) return box.innerHTML = "";
      box.innerHTML = `<div class="phstrip ${w.length === 1 ? "one" : ""}">${w.map(a => `<div class="phi" data-v="${esc(a.code)}" title="বড় করে দেখুন"><img data-c="${esc(a.code)}" alt=""><span>${esc(a.code)}${w.length === 1 ? " · Cheque book" : ""}</span></div>`).join("")}</div>`;
      $$("[data-v]", box).forEach(el => el.onclick = () => { const a = list.find(x => x.code === el.dataset.v); if (a) viewBookPhoto(a); });
      for (const a of w) { try { const u = await API.photoUrl(a.book_photo); const im = $(`img[data-c="${CSS.escape(a.code)}"]`, box); if (im) im.src = u; } catch { } }
    };
    const draw = () => {
      $$("#sh-mode .chip", root).forEach(x => x.classList.toggle("on", x.dataset.m === mode));
      ta.value = accText(list, { cheque: mode === "chq" }); ta.rows = Math.max(4, Math.min(14, list.length * (mode === "chq" ? 5 : 6) - 1));
      const chq = mode === "chq", hasPh = withPh().length > 0;
      btns.innerHTML = (chq && hasPh ? `<button class="btn pri" data-s="withph">${ico("share")} ছবিসহ শেয়ার</button>` : "") +
        `<button class="btn sh-cp" data-s="copy">${ico("copy")} কপি</button>` +
        `<button class="btn wa" data-s="wa">${ico("share")} WhatsApp</button>` +
        (chq && hasPh ? `<button class="btn sh-im" data-s="cpimg">${ico("img")} ছবি কপি</button><button class="btn sh-im" data-s="dlimg">${ico("img")} ছবি ডাউনলোড</button>` : "") +
        (!chq && navigator.share ? `<button class="btn sh-ot" data-s="native">${ico("share")} অন্য অ্যাপে</button>` : "") +
        `<button class="btn sh-ml" data-s="mail">${ico("mail")} ইমেইল</button>` + (!chq ? `<button class="btn sh-im" data-s="img">${ico("img")} কার্ড ছবি</button>` : "") + `<button class="btn shclose" id="sh-x" type="button">✕ বন্ধ</button>`;
      warn(); phStrip();
    };
    draw();
    $$("#sh-mode .chip", root).forEach(c => c.onclick = () => { mode = c.dataset.m; draw(); });
    
    btns.onclick = async e => {
      if (e.target.closest("#sh-x")) return close();
      const b = e.target.closest("[data-s]"); if (!b) return; const t = ta.value.trim(), k = b.dataset.s;
      if (k === "copy") return copyText(t, "✔ কপি হয়েছে — যেখানে খুশি paste করুন");
      if (k === "wa") return window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
      if (k === "mail") return location.href = `mailto:?subject=${encodeURIComponent("Bank details — " + (list[0].holder || ""))}&body=${encodeURIComponent(t)}`;
      if (k === "native") { try { await navigator.share({ title: "Bank details", text: t }); } catch (e) { if (e.name !== "AbortError") toast(e.message, "err"); } return; }
      b.disabled = true;
      try {
        if (k === "withph" || k === "dlimg" || k === "cpimg") {
          const bl = await getBlobs(), files = bl.map(x => new File([x.blob], `${x.a.code}_cheque.jpg`, { type: "image/jpeg" }));
          if (k === "withph") {
            if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, text: t, title: "Bank details" }); } catch (e) { if (e.name !== "AbortError") throw e; } }
            else { await copyText(t, "✔ টেক্সট কপি হয়েছে"); files.forEach(f => dlBlob(f, f.name)); toast("ছবি ডাউনলোড হয়েছে — WhatsApp-এ ছবি attach করে টেক্সট paste করুন"); }
          } else if (k === "dlimg") { files.forEach(f => dlBlob(f, f.name)); toast("ছবি ডাউনলোড হয়েছে"); }
          else { await navigator.clipboard.write([new ClipboardItem({ "image/png": await pngOf(bl[0].blob) })]); toast(bl.length > 1 ? "✔ প্রথম ছবিটি কপি হয়েছে (বাকিগুলো ডাউনলোড করুন)" : "✔ ছবি কপি হয়েছে — chat-এ paste করুন"); }
        } else if (k === "img") {
          const host = $("#sh-prev", root); host.innerHTML = cardHtml();
          await loadScript("vendor/html2canvas.min.js"); const cv = await html2canvas($("#sh-card", host), { scale: 2, backgroundColor: null }); const blob = await new Promise(r => cv.toBlob(r, "image/png")); const file = new File([blob], `Bank_details_${list[0].code}.png`, { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Bank details" }); } catch (e) { if (e.name !== "AbortError") throw e; } }
          else { dlBlob(blob, file.name); toast("ছবি ডাউনলোড হয়েছে"); }
        }
      } catch (e) { toast(bi("ব্যর্থ: ", "Failed: ") + (e.message || e), "err"); }
      b.disabled = false;
    };
  });
}

/* ---------- account form (new / edit) with live preview ---------- */
function accountModal(a, after) {
  const isNew = !a; a = { code: "", holder: "", bank: "", branch: "", acno: "", type: "", routing: "", swift: "", note: "", daily: true, status: "Active", sort: Math.max(0, ...S.accounts.map(x => x.sort || 0)) + 1, ...(a || {}) };
  const banks = [...new Set([...BANKS.map(b => b.split("|")[0]), ...S.accounts.map(x => x.bank).filter(Boolean)])].sort();
  const quickTypes = ["Current", "Savings", "SND / Short Notice", "OD", "CC / COD", "MFS"];
  modal(`<div class="accf"><h2>${isNew ? "➕ নতুন অ্যাকাউন্ট" : "✏️ অ্যাকাউন্ট এডিট"}${isNew ? "" : ` <span class="tag" style="background:rgba(255,255,255,.22);color:#fff;border-color:rgba(255,255,255,.3)">${esc(a.code)}</span>`}</h2>
   <div class="accf-g"><div class="accf-form">
    <div class="fsec"><div class="fst"><i>1</i>ব্যাংক</div>
     <div class="fr2"><div><label class="f">ব্যাংক *</label><div><input class="in" id="a-b" value="${esc(a.bank || "")}" placeholder="টাইপ করুন: brac, dbbl, pubali…" autocomplete="off"></div></div>
     <div><label class="f">শাখা</label><div><input class="in" id="a-br" value="${esc(a.branch || "")}" placeholder="যেমন: Gulshan Branch, Dhaka" autocomplete="off"></div></div></div>
     <div class="fr2"><div><label class="f">Routing নং <span class="mut">(৯ ডিজিট)</span></label><input class="in num" id="a-r" value="${esc(a.routing || "")}" inputmode="numeric" maxlength="9" placeholder="চেকের নিচে / স্টেটমেন্টে থাকে" autocomplete="off"><div class="hint" id="a-rh"></div></div>
     <div><label class="f">SWIFT <span class="mut">(বিদেশি লেনদেনে)</span></label><input class="in" id="a-w" value="${esc(a.swift || "")}" placeholder="${bi("যেমন: ", "e.g. ")}BRAKBDDH" autocomplete="off" style="text-transform:uppercase"><div class="hint" id="a-wh"></div></div></div></div>
    <div class="fsec"><div class="fst"><i>2</i>অ্যাকাউন্ট</div>
     <div><label class="f">হোল্ডার (অ্যাকাউন্টের নাম) *</label><input class="in" id="a-h" list="dl-holder" value="${esc(a.holder || "")}" autocomplete="off"></div>
     <div class="fr2"><div><label class="f">A/C নং *</label><input class="in num" id="a-n" value="${esc(a.acno || "")}" inputmode="numeric" autocomplete="off"><div class="hint" id="a-nh"></div></div>
     <div><label class="f">Code <span class="mut">(BANK-শেষ ৩ ডিজিট)</span></label><input class="in" id="a-c" value="${esc(a.code)}" ${isNew ? "" : "disabled"} autocomplete="off" style="text-transform:uppercase"><div class="hint" id="a-ch"></div></div></div>
     <div><label class="f">ধরন</label><div class="chips" id="a-tq">${quickTypes.map(t => `<span class="chip" data-ty="${esc(t)}">${esc(t)}</span>`).join("")}</div><input class="in" id="a-t" list="dl-type" value="${esc(a.type || "")}" placeholder="অথবা লিখুন" autocomplete="off" style="margin-top:6px"></div></div>
    <div class="fsec"><div class="fst"><i>3</i>সেটিংস</div>
     <div class="fr3"><div><label class="f">দৈনিক ক্লোজিং-এ</label><label class="sw2"><input type="checkbox" id="a-d" ${a.daily ? "checked" : ""}><i></i><span>আসবে</span></label></div><div><label class="f">Status</label><div class="seg" id="a-s">${["Active", "Closed"].map(s => `<span class="chip ${s === a.status ? "on" : ""}" data-st="${s}">${s}</span>`).join("")}</div></div><div><label class="f">ক্রম</label><input class="in" id="a-o" value="${a.sort}" inputmode="numeric"></div></div>
     <div><label class="f">Cheque book-এর ছবি <span class="mut">(পার্টিকে পাঠানোর জন্য)</span></label><div class="bph"><div id="a-bphw" class="bph-w hide"><img id="a-bphi" alt=""></div><div class="row" style="gap:8px"><label class="btn sm" for="a-bpin">${ico("cam")} ছবি তুলুন / বাছুন</label><input type="file" id="a-bpin" accept="image/*" hidden><button class="btn sm ghost hide" id="a-bpx" type="button">মুছুন</button></div></div></div>
     <div><label class="f">নোট <span class="mut">(ঐচ্ছিক)</span></label><input class="in" id="a-note" value="${esc(a.note || "")}" placeholder="যেমন: OD limit 1.5 Cr, signatory…" autocomplete="off"></div></div>
   </div>
   <aside class="accf-side"><div class="mut xs" style="margin-bottom:6px">প্রিভিউ</div><div id="a-prev"></div><div id="a-comp" style="margin-top:12px"></div></aside></div>
   <div class="modal-actions"><button class="btn pri fix" id="a-ok">${ico("save")} সেভ</button><button class="btn fix" id="a-x">বাতিল</button>${isNew ? "" : `<button class="btn fix" id="a-sh">${ico("share")} শেয়ার</button>`}</div></div>
   ${datalist("dl-holder", S.accounts.map(x => x.holder))}${datalist("dl-type", [...AC_TYPES, ...S.accounts.map(x => x.type)])}`, (root, close) => {
    root.querySelector(".modal").classList.add("wide");
    const g = id => $("#" + id, root); let touched = !isNew, status = a.status;
    suggest(g("a-b"), () => banks.map(b => ({ value: b, label: "", sub: bankPrefix(b) })), it => { if (it) { g("a-b").value = it.value; upd(); g("a-br").focus(); } });
    suggest(g("a-br"), () => bankBranchOptions(g("a-b").value, S.accounts), it => {
      if (!it) return;
      if (it.branch) {
        // A branch selection may fill missing details, but never silently overwrite entered values.
        if (!g("a-r").value.trim()) g("a-r").value = it.branch.routing;
        if (!g("a-w").value.trim()) g("a-w").value = it.branch.swift;
      }
      upd();
    }, { free: true, normalize: chequeSearchKey, pickOnTab: false });
    g("a-b").addEventListener("blur", () => setTimeout(() => { g("a-b").value = g("a-b").value.replace(/\s*\(\)\s*$/, ""); upd(); }, 150));
    g("a-c").addEventListener("input", () => touched = true);
    $$("#a-tq .chip", root).forEach(c => c.onclick = () => { g("a-t").value = c.dataset.ty; upd(); });
    $$("#a-s .chip", root).forEach(c => c.onclick = () => { status = c.dataset.st; $$("#a-s .chip", root).forEach(x => x.classList.toggle("on", x === c)); upd(); });
    const cur = () => ({ code: g("a-c").value.trim().toUpperCase(), holder: g("a-h").value.trim(), bank: g("a-b").value.replace(/\s*\(\)\s*$/, "").trim(), branch: g("a-br").value.trim(), acno: g("a-n").value.replace(/\s+/g, "").trim(), type: g("a-t").value.trim(), routing: g("a-r").value.replace(/\D/g, ""), swift: g("a-w").value.trim().toUpperCase(), note: g("a-note").value.trim(), daily: g("a-d").checked, status, sort: parseInt(g("a-o").value) || 0 });
    function upd() {
      const c = cur(), pre = bankPrefix(c.bank) || (S.accounts.find(x => x.bank === c.bank)?.code.split("-")[0] || ""), d = c.acno.replace(/\D/g, "");
      if (isNew && !touched && pre && d.length >= 3) { g("a-c").value = `${pre}-${d.slice(-3)}`; c.code = g("a-c").value; }
      const dup = isNew && c.code && S.accounts.find(x => x.code === c.code), dupNo = d && S.accounts.find(x => x.code !== a.code && (x.acno || "").replace(/\D/g, "") === d);
      g("a-ch").innerHTML = dup ? `<span class="rd">এই Code আগেই আছে (${esc(dup.holder)})</span>` : "";
      g("a-nh").innerHTML = dupNo ? `<span class="am">⚠ এই A/C নং আগেই আছে: ${esc(dupNo.code)}</span>` : d ? `<span class="mut">${esc(fmtAcno(d))} · ${d.length} ডিজিট</span>` : "";
      const branch = bankBranchMatch(c.bank, c.branch);
      g("a-rh").innerHTML = (!c.routing ? "" : branch && c.routing !== branch.routing ? `<span class="am">${bi("শাখার Routing-এর সঙ্গে মিলছে না", "Does not match branch routing")}</span>` : c.routing.length === 9 ? `<span class="gr">✓ ঠিক আছে</span>` : `<span class="am">${c.routing.length}/9 ডিজিট</span>`) +
        (branch && c.routing !== branch.routing ? ` <button type="button" class="btn sm ghost" id="a-rs">${bi(branch.routing + " বসান", "Use " + branch.routing)}</button>` : "");
      $("#a-rs", root) && ($("#a-rs", root).onclick = e => { e.preventDefault(); g("a-r").value = branch.routing; upd(); });
      const sw = branch?.swift || SWIFT[pre]; g("a-wh").innerHTML = sw && c.swift !== sw ? `<button class="btn sm ghost" id="a-ws">${ico("bulb")} ${bi(sw + " বসান", "Use " + sw)}</button> <span class="mut xs">${bi("ব্যাংক থেকে নিশ্চিত হয়ে নিন", "Confirm with the bank")}</span>` : "";
      $("#a-ws", root) && ($("#a-ws", root).onclick = e => { e.preventDefault(); g("a-w").value = sw; upd(); });
      $$("#a-tq .chip", root).forEach(x => x.classList.toggle("on", x.dataset.ty === c.type));
      const b = brandOf(c.code ? c : { bank: c.bank }), miss = accMissing(c), pct = accPct(c);
      g("a-prev").innerHTML = `<div class="card acc" style="--b1:${b.c1};--b2:${b.c2};margin:0"><div class="hd"><span class="blogo">${esc(b.s)}</span><span class="code">${esc(c.code || "CODE")}</span>${c.type ? `<span class="tag">${esc(c.type)}</span>` : ""}</div><div class="bd"><div class="b">${esc(c.holder || "হোল্ডারের নাম")}</div><div class="bk">${esc(c.bank || "ব্যাংক")}${c.branch ? " · " + esc(c.branch) : ""}</div><div class="no"><span>${esc(fmtAcno(c.acno) || "A/C নং")}</span></div><div class="mut xs">${[c.routing && "Routing " + c.routing, c.swift && "SWIFT " + c.swift].filter(Boolean).map(esc).join(" · ") || "&nbsp;"}</div></div></div>`;
      g("a-comp").innerHTML = `<div class="cmp"><div class="cmp-t"><b>${bi("তথ্য " + pct + "% সম্পূর্ণ", "Details " + pct + "% complete")}</b></div><div class="bar"><i style="width:${pct}%;background:${pct === 100 ? "var(--g-green)" : pct >= 60 ? "var(--g-amber)" : "var(--g-red)"}"></i></div>${miss.length ? `<div class="mut xs" style="margin-top:6px">বাকি: ${miss.map(m => `<span>${m.l}</span>`).join(", ")}</div>` : `<div class="gr xs" style="margin-top:6px">✓ পার্টিকে শেয়ার করার জন্য প্রস্তুত</div>`}</div>`;
    }
    $$("input", root).forEach(i => i.addEventListener("input", upd)); g("a-d").addEventListener("change", upd); upd();
    const ph = { blob: null, remove: false }, showPh = src => { g("a-bphi").src = src; g("a-bphw").classList.remove("hide"); g("a-bpx").classList.remove("hide"); }, hidePh = () => { g("a-bphw").classList.add("hide"); g("a-bpx").classList.add("hide"); g("a-bphi").removeAttribute("src"); };
    if (a.book_photo) API.photoUrl(a.book_photo).then(showPh).catch(() => { });
    g("a-bpin").onchange = async () => { const f0 = g("a-bpin").files[0]; g("a-bpin").value = ""; if (!f0) return; const f = await pickImage(f0, { title: LANG === "en" ? "Crop cheque book photo" : "Cheque book-এর ছবি ক্রপ", aspect: null }, g("a-bpin")); if (!f) return; try { ph.blob = await compressImage(f); ph.remove = false; showPh(URL.createObjectURL(ph.blob)); } catch (e) { toast(e.message, "err"); } g("a-bpin").value = ""; };
    g("a-bpx").onclick = () => { ph.blob = null; ph.remove = true; hidePh(); };
    g("a-x").onclick = close;
    g("a-sh") && (g("a-sh").onclick = () => { close(); shareAccounts([{ ...a, ...cur(), code: a.code }]); });
    g("a-ok").onclick = async () => {
      const c = cur(); if (!c.bank) return toast("ব্যাংক বাছুন", "err"), g("a-b").focus(); if (!c.code) return toast("Code দিন", "err"), g("a-c").focus();
      if (isNew && S.accounts.some(x => x.code === c.code)) return toast("এই Code আগেই আছে", "err");
      if (c.routing && c.routing.length !== 9 && !ask("Routing নং ৯ ডিজিট নয়। তবুও সেভ করবেন?")) return;
      const b = g("a-ok"); b.disabled = true;
      try { const row = { ...c }; if (!isNew) row.code = a.code; if (ph.blob) { const pth = `books/${norm(row.code)}_${Date.now()}.jpg`; await API.uploadPhoto(pth, ph.blob); row.book_photo = pth; } else if (ph.remove && a.book_photo) row.book_photo = null; await API.upsertAccount(row); await reload(); close(); after && after(); toast("✔ সেভ হয়েছে"); }
      catch (e) { toast(/routing|swift|note|book_photo|column/i.test(e.message || "") ? "নতুন ঘর (Routing/SWIFT/নোট/ছবি) সেভ করতে schema_v5.sql চালাতে হবে" : e.message, "err"); b.disabled = false; }
    };
    g(isNew ? "a-b" : "a-h").focus();
  });
}

/* ---------- account directory: search · missing-info filter · select & share ---------- */
/* ---------- bulk import of cheque-book photos: file name  BANK-BRANCH-HOLDER-LAST3.jpg  →  account ---------- */
const FILE_PFX = { AGRANI: "ABL", BRAC: "BBL", DBBL: "DBBL", EBL: "EBL", IBBL: "IBBL", IFIC: "IFIC", MBL: "MBL", NBL: "NBL", PUBALI: "PBL", SIBPLC: "SBL", UCB: "UCB", ABL: "ABL", BBL: "BBL", PBL: "PBL", SBL: "SBL" };
function matchBookFile(fname) {
  const base = fname.replace(/\.[a-z0-9]+$/i, "").trim();
  if (/\(\d+\)\s*$/.test(base)) return { st: "dup" };
  const p = base.split("-").map(x => x.trim()); if (p.length < 3) return { st: "bad" };
  const pfx = FILE_PFX[p[0].toUpperCase()], last = p[p.length - 1].replace(/\D/g, ""), hold = norm(p.slice(2, -1).join(" "));
  if (!pfx || !last) return { st: "bad" };
  let c = S.accounts.filter(a => a.code.split("-")[0] === pfx && String(a.acno || "").replace(/\D/g, "").endsWith(last));
  if (c.length > 1) { const ex = c.filter(a => norm(a.holder) === hold); if (ex.length === 1) c = ex; else { const h1 = c.filter(a => norm(a.holder).includes(hold)); if (h1.length === 1) c = h1; else { const h2 = c.filter(a => hold.includes(norm(a.holder))); if (h2.length === 1) c = h2; } } }
  return c.length === 1 ? { st: "ok", a: c[0] } : { st: c.length ? "amb" : "none" };
}
function bookImportModal(after) {
  let items = [];
  modal(`<h2>${ico("cam")} Cheque book ছবি ইমপোর্ট</h2>
   <div class="mut sm" style="margin-bottom:10px">ফাইলের নাম <b>${bi("BANK-BRANCH-HOLDER-শেষ৩ডিজিট.jpg", "BANK-BRANCH-HOLDER-last3digits.jpg")}</b> ${bi("ধরনের হলে নিজে নিজে অ্যাকাউন্ট খুঁজে নেবে। একসাথে অনেক ছবি বাছুন।", "style names are matched to the account automatically. Select many photos at once.")}</div>
   <label class="btn" for="bi-f">${ico("cam")} ছবি বাছুন (একাধিক)</label><input type="file" id="bi-f" accept="image/*" multiple hidden>
   <div id="bi-l" style="margin-top:12px;max-height:48vh;overflow:auto"></div>
   <label class="sw2 hide" id="bi-rw" style="margin-top:8px"><input type="checkbox" id="bi-r"><i></i><span>যাদের ছবি আছে তাদেরটাও বদলান</span></label>
   <div class="modal-actions"><button class="btn pri fix hide" id="bi-ok">আপলোড</button><button class="btn fix" id="bi-x">বন্ধ</button></div>`, (root, close) => {
    const g = id => $("#" + id, root); g("bi-x").onclick = close;
    const list = () => {
      const ok = items.filter(x => x.m.st === "ok" && (g("bi-r").checked || !x.m.a.book_photo));
      g("bi-l").innerHTML = `<table class="tbl"><tbody>${items.map(x => `<tr><td class="sm">${esc(x.f.name.slice(0, 44))}</td><td>${x.m.st === "ok" ? `<b>${esc(x.m.a.code)}</b> <span class="mut xs">${esc(x.m.a.holder)}</span>${x.m.a.book_photo ? ` <span class="am xs">(ছবি আছে)</span>` : ""}` : x.m.st === "dup" ? `<span class="mut xs">ডুপ্লিকেট — বাদ</span>` : `<span class="rd xs">${x.m.st === "amb" ? "একাধিক মিলেছে" : "অ্যাকাউন্ট মেলেনি"}</span>`}</td><td>${x.done ? "✅" : x.err ? "❌" : ""}</td></tr>`).join("")}</tbody></table>`;
      g("bi-rw").classList.toggle("hide", !items.some(x => x.m.st === "ok" && x.m.a.book_photo)); g("bi-ok").classList.toggle("hide", !items.length);
      g("bi-ok").textContent = bi(`আপলোড (${ok.length}টি)`, `Upload (${ok.length})`); g("bi-ok").disabled = !ok.length; return ok;
    };
    g("bi-f").onchange = () => { items = [...g("bi-f").files].map(f => ({ f, m: matchBookFile(f.name) })); list(); };
    g("bi-r").onchange = list;
    g("bi-ok").onclick = async () => {
      const ok = list(); if (!ok.length) return; g("bi-ok").disabled = true; let n = 0;
      for (const x of ok) {
        try { const blob = await compressImage(x.f), pth = `books/${norm(x.m.a.code)}_${Date.now()}.jpg`; await API.uploadPhoto(pth, blob); await API.upsertAccount({ ...x.m.a, book_photo: pth }); x.done = true; n++; }
        catch (e) { x.err = true; console.warn(e); if (/book_photo|column/i.test(e.message || "")) { toast("schema_v5.sql চালাতে হবে", "err"); break; } }
        g("bi-ok").textContent = bi(`আপলোড হচ্ছে… ${n}/${ok.length}`, `Uploading… ${n}/${ok.length}`); list();
      }
      await reload(); toast(bi(`✔ ${n}টি ছবি যোগ হয়েছে`, `✔ ${n} photo(s) added`)); after && after(); g("bi-ok").textContent = "হয়ে গেছে"; 
    };
  });
}
async function vAccounts(v, F = { q: "", b: "", h: "", st: "Active", miss: "", view: "grid" }, sel = new Set()) {
  const admin = S.me.role === "admin";
  const compare = new Intl.Collator(LANG === "bn" ? "bn-BD" : "en", { sensitivity: "base", numeric: true }).compare;
  const bankName = a => String(a.bank || "").trim();
  const views = [["grid", "grid", bi("গ্রিড", "Grid")], ["list", "list", bi("তালিকা", "List")]];
  const selected = (value, active) => value === active ? " selected" : "";
  const banks = [...new Set(S.accounts.map(a => a.bank).filter(Boolean))].sort(compare), holders = [...new Set(S.accounts.map(a => a.holder).filter(Boolean))].sort(compare);
  if (!banks.includes(F.b)) F.b = "";
  if (!holders.includes(F.h)) F.h = "";
  v.innerHTML = head("অ্যাকাউন্টস", admin ? `<button class="btn" id="acf-imp">${ico("cam")} ছবি ইমপোর্ট</button><button class="btn pri" id="acf-add">${ico("plus")} নতুন অ্যাকাউন্ট</button>` : "") + `<div class="card tbar noprint">
    ${searchBox("acf-q", "কোড, নাম, ব্যাংক, শাখা, A/C বা Routing নং — যেমন: 483, pubali")}
    <div class="acf-filters">
      <select class="in" id="acf-b" aria-label="${bi("ব্যাংক", "Bank")}"><option value="">সব ব্যাংক</option>${banks.map(b => `<option${selected(b, F.b)}>${esc(b)}</option>`).join("")}</select>
      <select class="in" id="acf-h" aria-label="${bi("অ্যাকাউন্ট হোল্ডার", "Account holder")}"><option value="">সব হোল্ডার</option>${holders.map(h => `<option${selected(h, F.h)}>${esc(h)}</option>`).join("")}</select>
      <select class="in" id="acf-s" aria-label="${bi("অ্যাকাউন্টের অবস্থা", "Account status")}"><option value="Active"${selected("Active", F.st)}>Active</option><option value=""${selected("", F.st)}>সব</option><option value="Closed"${selected("Closed", F.st)}>Closed</option></select>
      <div class="acf-view" role="group" aria-label="${bi("অ্যাকাউন্ট দেখার ধরন", "Account view")}">${views.map(([key, icon, label]) => `<button type="button" class="btn" data-acf-view="${key}" aria-controls="acf-out" aria-pressed="${F.view === key}"><span aria-hidden="true">${ico(icon)}</span>${label}</button>`).join("")}</div>
    </div>
    <div class="mchips" id="acf-m"></div></div>
   <div class="acf-results"><span class="mut sm" id="acf-n" role="status"></span><button type="button" class="lnkb" id="acf-all">${bi("দেখানো সব নির্বাচন", "Select all shown")}</button></div>
   <div id="acf-out"></div><div id="acf-selbar" class="selbar hide"></div>`;
  const out = $("#acf-out", v), query = $("#acf-q", v), selectAll = $("#acf-all", v);
  query.value = F.q;
  query.setAttribute("aria-label", bi("অ্যাকাউন্ট খুঁজুন", "Search accounts"));
  const refresh = () => { if (out.isConnected) vAccounts(v, F, sel); };
  const base = () => S.accounts.filter(a => (!F.b || a.bank === F.b) && (!F.h || a.holder === F.h) && (!F.st || a.status === F.st));
  const mf = { mfs: a => isMFS(a), inc: a => !isMFS(a) && accMissing(a).length > 0, ok: a => !isMFS(a) && !accMissing(a).length, acno: a => accMissing(a).some(m => m.k === "acno"), routing: a => accMissing(a).some(m => m.k === "routing"), branch: a => accMissing(a).some(m => m.k === "branch"), type: a => accMissing(a).some(m => m.k === "type"), nophoto: a => !isMFS(a) && !a.book_photo };
  const selbar = () => { const el = $("#acf-selbar", v); if (!sel.size) return el.classList.add("hide"); el.classList.remove("hide"); el.innerHTML = `<b>${sel.size}</b> <span>টি নির্বাচিত</span><button class="btn sm pri" id="sb-sh">${ico("share")} শেয়ার</button><button class="btn sm" id="sb-cp">${ico("copy")} কপি</button><button class="btn sm ghost" id="sb-x">✕</button>`;
    const list = () => S.accounts.filter(a => sel.has(a.code)); $("#sb-sh", el).onclick = () => shareAccounts(list()); $("#sb-cp", el).onclick = () => copyText(accText(list()), "✔ নির্বাচিত অ্যাকাউন্টের তথ্য কপি হয়েছে"); $("#sb-x", el).onclick = () => { sel.clear(); draw(); }; };
  const draw = () => {
    const q = chequeSearchKey(F.q), b0 = base(), cnt = k => b0.filter(mf[k]).length;
    $("#acf-m", v).innerHTML = [["", "সব", b0.length], ["inc", ico("flag") + " তথ্য অসম্পূর্ণ", cnt("inc")], ["ok", ico("check") + " সম্পূর্ণ", cnt("ok")], ["acno", "A/C নং নেই", cnt("acno")], ["routing", "Routing নেই", cnt("routing")], ["branch", "শাখা নেই", cnt("branch")], ["type", "ধরন নেই", cnt("type")], ["nophoto", ico("cam") + " ছবি নেই", cnt("nophoto")], ["mfs", ico("phone") + " মোবাইল ব্যাংকিং", cnt("mfs")]].filter(([k, , n]) => !k || n || F.miss === k).map(([k, l, n]) => `<span class="chip ${F.miss === k ? "on" : ""} ${k && k !== "ok" ? "warn" : ""}" data-mf="${k}"><span>${l}</span> <b>${n}</b></span>`).join("");
    $$("#acf-m [data-mf]", v).forEach(c => c.onclick = () => { F.miss = c.dataset.mf; draw(); });
    const arr = b0.filter(a => (!F.miss || mf[F.miss](a)) && (!q || chequeSearchKey([a.code, a.holder, a.bank, bankBranchSearchText(a), a.acno, a.type, a.routing, a.swift].join(" ")).includes(q)));
    const listView = F.view === "list", byBank = new Map(), chequeCounts = new Map();
    {   /* v6.216: Grid view is grouped by bank A–Z too, like List view (owner's request) */
      for (const account of arr) {
        const name = bankName(account);
        const key = name.toLowerCase();
        if (!byBank.has(key)) byBank.set(key, { name, accounts: [] });
        byBank.get(key).accounts.push(account);
      }
    }
    for (const c of S.cheques) chequeCounts.set(c.code, (chequeCounts.get(c.code) || 0) + 1);
    $("#acf-n", v).textContent = arr.length
      ? bi(`${arr.length}টি অ্যাকাউন্ট · ${byBank.size}টি গ্রুপ · নাম অনুযায়ী A–Z`, `${arr.length} accounts · ${byBank.size} groups · Bank name A–Z`)
      : bi(`${arr.length}টি অ্যাকাউন্ট`, `${arr.length} accounts`);
    selectAll.hidden = !arr.length;
    const renderAccount = a => {
      const n = chequeCounts.get(a.code) || 0, br = brandOf(a), miss = accMissing(a), pct = accPct(a);
      return `<div class="card acc ${sel.has(a.code) ? "picked" : ""}" style="--b1:${br.c1};--b2:${br.c2}"><div class="hd"><label class="pick" title="নির্বাচন"><input type="checkbox" aria-label="${bi("নির্বাচন", "Select")} ${esc(a.code)}" data-sel="${esc(a.code)}" ${sel.has(a.code) ? "checked" : ""}><i></i></label><span class="blogo">${esc(br.s)}</span><span class="code">${esc(a.code)}</span>${a.status !== "Active" ? `<span class="tag cl">${esc(a.status)}</span>` : ""}<span style="flex:1"></span><span class="hacts">${a.book_photo ? `<button class="btn sm ghost" data-ph="${esc(a.code)}" title="Cheque ছবি">${ico("img")}</button>` : ""}<button class="btn sm ghost" data-sh="${esc(a.code)}" title="শেয়ার">${ico("share")}</button>${admin ? `<button class="btn sm ghost" data-e="${esc(a.code)}" title="এডিট">${ico("edit")}</button>` : ""}</span></div><div class="bd">
      <div class="acf-id"><div class="b">${esc(a.holder || "")}${a.type ? ` <span class="tag typ">${esc(a.type)}</span>` : ""}</div><div class="bk">${esc(a.bank || "")}${a.branch ? " · " + esc(a.branch) : ""}</div></div><div class="acf-details">
      ${a.acno ? `<div class="no"><span>${esc(fmtAcno(a.acno))}</span><button class="btn sm ghost" data-cp="${esc(a.acno)}" title="কপি">${ico("copy")} কপি</button></div>` : isMFS(a) ? `<div class="nomiss" style="color:var(--mut,#8b93a7)">${ico("phone")} মোবাইল ব্যাংকিং (শাখা/Routing/SWIFT প্রযোজ্য নয়)</div>` : `<div class="nomiss">A/C নং দেওয়া নেই</div>`}
      ${a.routing || a.swift ? `<div class="rt">${a.routing ? `<span>Routing <b>${esc(a.routing)}</b> <button class="lnkb" data-cp="${esc(a.routing)}">কপি</button></span>` : ""}${a.swift ? `<span>SWIFT <b>${esc(a.swift)}</b></span>` : ""}</div>` : ""}
      </div><div class="acf-meta">${miss.length ? `<div class="cmpl"><div class="bar"><i style="width:${pct}%"></i></div><div class="cmpl-t"><span class="am xs">${pct}% · <span>বাকি:</span> ${miss.map(m => `<span>${m.l}</span>`).join(", ")}</span>${admin ? `<button class="lnkb" data-e="${esc(a.code)}">পূরণ করুন</button>` : ""}</div></div>` : ""}
      <div class="mut sm">${n ? `${n}টি চেক · <a href="#/cheques" data-go="${esc(a.code)}">দেখুন</a>` : "এখনো চেক নেই"}${a.daily ? " · দৈনিক ক্লোজিং" : ""}${a.note ? ` · <span title="${esc(a.note)}">📝 ${esc(a.note.slice(0, 30))}</span>` : ""}</div></div></div></div>`;
    };
    const groups = [...byBank.values()].sort((a, b) => Number(!a.name) - Number(!b.name) || compare(a.name, b.name));
    out.className = listView ? "acf-list" : "acf-groups";
    out.innerHTML = !arr.length ? `<div class="card empty acf-empty">${bi("ফিল্টারে কোনো অ্যাকাউন্ট মেলেনি", "No accounts match these filters")}</div>` :
      groups.map(({name, accounts}) => { const cards = accounts.sort((a, b) => compare(a.code || "", b.code || "")).map(renderAccount).join("");
        return `<section class="acf-bank"><h2>${esc(name || bi("ব্যাংকের নাম নেই", "Bank name missing"))} <span class="tag num" aria-label="${bi(`${accounts.length}টি অ্যাকাউন্ট`, `${accounts.length} accounts`)}">${accounts.length}</span></h2>${listView ? cards : `<div class="acc-grid acf-grid">${cards}</div>`}</section>`; }).join("");
    $$("[data-cp]", v).forEach(x => x.onclick = () => copyText(x.dataset.cp, "✔ কপি হয়েছে"));
    $$("[data-e]", v).forEach(x => x.onclick = () => accountModal(S.accounts.find(a => a.code === x.dataset.e), refresh));
    $$("[data-ph]", v).forEach(x => x.onclick = () => viewBookPhoto(S.accounts.find(a => a.code === x.dataset.ph)));
    $$("[data-sh]", v).forEach(x => x.onclick = () => shareAccounts([S.accounts.find(a => a.code === x.dataset.sh)]));
    $$("[data-go]", v).forEach(x => x.onclick = () => sessionStorage.setItem("nabiad_chq_ac", x.dataset.go));
    $$("[data-sel]", v).forEach(x => x.onchange = () => { x.checked ? sel.add(x.dataset.sel) : sel.delete(x.dataset.sel); x.closest(".acc").classList.toggle("picked", x.checked); selbar(); });
    selectAll.onclick = () => { arr.forEach(a => sel.add(a.code)); draw(); };
    selbar();
  };
  const viewButtons = $$("[data-acf-view]", v);
  viewButtons.forEach(btn => btn.onclick = () => {
    if (btn.dataset.acfView === F.view) return;
    F.view = btn.dataset.acfView;
    viewButtons.forEach(item => item.setAttribute("aria-pressed", String(item.dataset.acfView === F.view)));
    draw();
  });
  query.oninput = e => { F.q = e.target.value; draw(); }; $("#acf-b", v).onchange = e => { F.b = e.target.value; draw(); }; $("#acf-h", v).onchange = e => { F.h = e.target.value; draw(); }; $("#acf-s", v).onchange = e => { F.st = e.target.value; draw(); };
  $("#acf-imp", v) && ($("#acf-imp", v).onclick = () => bookImportModal(refresh));
  $("#acf-add", v) && ($("#acf-add", v).onclick = () => accountModal(null, refresh));
  draw();
}
const MODULE_ACCESS = [
  ["cheque", "চেক", "Cheque", "chq"],
  ["bank", "ব্যাংক", "Bank", "bank"],
  ["cash", "ক্যাশ", "Cash", "book"],
  ["collection", "কালেকশন", "Collection", "coins"],
  ["inventory", "ইনভেন্টরি", "Inventory", "grid"]
];
function moduleCan(key, action, fallback = S.me.role === "staff") {
  if (S.me.role === "admin") return true;
  return S.me.module_access == null ? fallback : S.me.module_access[key]?.[action] === true;
}
const moduleOpen = key => moduleCan(key, "entry") || moduleCan(key, "edit");
const writeDenied = () => new Error(bi("এই কাজের জন্য আপনার অনুমতি নেই।", "You do not have permission for this action."));
function moduleAccessModal(user, after) {
  const entryLabel = bi("এন্ট্রি", "Entry"), editLabel = bi("এডিট", "Edit");
  modal(`<h2>${bi("মডিউল অ্যাক্সেস", "Module access")} · ${esc(user.name || user.email || "")}</h2>
    <div class="adm-mode"><label class="f" for="ma-mode">${bi("অনুমতির ধরন", "Access mode")}</label><select class="in" id="ma-mode"><option value="default">${bi("রোলের ডিফল্ট", "Role defaults")}</option><option value="custom">${bi("মডিউল বেছে দিন", "Custom module access")}</option></select></div>
    <div id="ma-custom" hidden>
      <div class="adm-actions"><button class="btn sm" type="button" id="ma-all">${bi("সব অনুমতি দিন", "Allow all")}</button><button class="btn sm" type="button" id="ma-none">${bi("সব বন্ধ করুন", "Clear all")}</button></div>
      <div class="adm-access"><strong>${bi("মডিউল", "Module")}</strong><strong>${entryLabel}</strong><strong>${editLabel}</strong>
      ${MODULE_ACCESS.map(([key, bn, en, icon]) => {
        const name = bi(bn, en);
        return `<span>${ico(icon)} ${name}</span>${["entry", "edit"].map(action => `<label><input type="checkbox" data-module="${key}" data-action="${action}" aria-label="${name} · ${action === "entry" ? entryLabel : editLabel}" ${user.module_access?.[key]?.[action] === true ? "checked" : ""}></label>`).join("")}`;
      }).join("")}</div>
    </div>
    <p class="mut sm">${bi("রিপোর্ট দেখার অনুমতি রোল অনুযায়ী থাকে। ডিলিট, সেটআপ ও ব্যবহারকারী ব্যবস্থাপনা Admin-এর কাজ।", "Report visibility follows the role. Deletion, setup and user management remain Admin actions.")}</p>
    <div id="ma-error" class="hint rd" role="alert"></div>
    <div class="modal-actions"><button class="btn" type="button" id="ma-close">${bi("বাতিল", "Cancel")}</button><button class="btn pri" type="button" id="ma-save">${bi("সেভ", "Save")}</button></div>`, (root, close) => {
    const mode = $("#ma-mode", root), custom = $("#ma-custom", root), controls = $$("[data-module][data-action]", root);
    mode.value = user.module_access == null ? "default" : "custom";
    const sync = () => { custom.hidden = mode.value !== "custom"; };
    mode.onchange = sync; sync();
    $("#ma-all", root).onclick = () => controls.forEach(c => { c.checked = true; });
    $("#ma-none", root).onclick = () => controls.forEach(c => { c.checked = false; });
    const cancel = $("#ma-close", root), save = $("#ma-save", root), err = $("#ma-error", root);
    cancel.onclick = close;
    save.onclick = async () => {
      if (save.disabled) return;
      let config = null;
      if (mode.value === "custom") {
        config = Object.fromEntries(MODULE_ACCESS.map(([key]) => [key, {entry:false, edit:false}]));
        controls.forEach(c => { config[c.dataset.module][c.dataset.action] = c.checked; });
      }
      save.disabled = cancel.disabled = true;
      err.textContent = "";
      try {
        await API.setModuleAccess(user.id, config);
        close(); after(); toast(bi("অ্যাক্সেস সেভ হয়েছে", "Access saved"));
      } catch (e) { err.textContent = e.message || String(e); }
      finally { save.disabled = cancel.disabled = false; }
    };
  });
}

/* v6.237: Admin → Brand: logo, company name and tagline (table app_brand, migration 48) */
function logoToDataURL(file) {
  return new Promise((res, rej) => {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type || "")) return rej(new Error(bi("PNG, JPG বা WebP ছবি দিন", "Choose a PNG, JPG or WebP image")));
    if (file.size > 8 * 1024 * 1024) return rej(new Error(bi("ছবি অনেক বড় (সর্বোচ্চ ৮ MB)", "Image is too large (max 8 MB)")));
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      try {
        const S2 = 256, c = document.createElement("canvas"); c.width = c.height = S2;
        const k = Math.min(S2 / im.naturalWidth, S2 / im.naturalHeight), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
        c.getContext("2d").drawImage(im, (S2 - w) / 2, (S2 - h) / 2, w, h);
        let d = c.toDataURL("image/png"); if (d.length > 190000) d = c.toDataURL("image/webp", 0.9);
        if (d.length > 190000 || !AVA_RX.test(d)) throw new Error(bi("লোগো ছোট করা যায়নি", "Could not shrink the logo"));
        res(d);
      } catch (e) { rej(e); }
      URL.revokeObjectURL(url);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error(bi("এই ছবি পড়া যায়নি", "Could not read this image"))); };
    im.src = url;
  });
}
async function vBrand(out) {
  let logo = APP_BRAND.logo || null, clear = false, changed = false, theme = btClean(APP_BRAND.theme);
  const P0 = BT_PRESETS[0], shown = () => theme || { ...P0, side: "brand" };
  const tKey = t => JSON.stringify(btClean(t));
  const themeDirty = () => tKey(theme) !== tKey(APP_BRAND.theme);
  const prev = () => `<div class="brand">${(() => { const keep = APP_BRAND; APP_BRAND = { ...APP_BRAND, name: $("#br-n", out)?.value.trim() || keep.name, tagline: $("#br-t", out) ? $("#br-t", out).value.trim() : keep.tagline, logo: clear ? null : logo }; const h = brandHTML({ ver: true }); APP_BRAND = keep; return h; })()}</div>`;
  const mini = t => { const v = btVars(t); return `<span class="bt-mini" aria-hidden="true" style="--m1:${v.l["--side-bg"]};--m2:${v.l["--grad"]};--m3:${v.l["--pri-soft"]};--m4:${v.l["--pri"]}"><i></i><b></b><u></u><s></s></span>`; };
  const card = t => `<button type="button" class="bt-card" data-bt="${t.k}" aria-pressed="false">${mini(t)}<span class="bt-n">${esc(t.n)}</span><span class="bt-dots" aria-hidden="true"><i style="background:${t.p}"></i><i style="background:${t.s}"></i><i style="background:${t.a}"></i></span><em aria-hidden="true">${ico("check")}</em></button>`;
  const colorRow = (id, label) => `<div class="bt-cr"><label class="f" for="bt-${id}h">${label}</label><div class="bt-ci"><input type="color" id="bt-${id}" aria-label="${label}"><input class="in" id="bt-${id}h" maxlength="7" spellcheck="false" autocomplete="off"></div></div>`;
  /* v6.241 layout kept: form on the left, live previews on the right. v6.244 adds Theme & colours and one Save for both cards */
  out.innerHTML = `<div class="adm-brand-grid"><div class="adm-bcol"><section class="card adm-bf"><div class="adm-setup-head"><h3>${ico("edit")} ${bi("ব্র্যান্ড তথ্য", "Brand details")}</h3></div>
    <p class="mut sm">${bi("Sidebar, লগইন পেজ আর উইন্ডোর শিরোনামে দেখায়। সবার ডিভাইসে পরের বার app খুললেই বদলে যাবে।", "Shown in the sidebar, the login page and the window title. Every device picks it up the next time the app opens.")}</p>
    <div class="grid" style="gap:14px">
      <div><label class="f" for="br-n">${bi("কোম্পানির নাম", "Company name")}</label><input class="in" id="br-n" maxlength="40" value="${esc(APP_BRAND.name)}"></div>
      <div><label class="f" for="br-t">${bi("ট্যাগলাইন", "Tagline")}</label><input class="in" id="br-t" maxlength="60" value="${esc(APP_BRAND.tagline || "")}"></div>
      <div><label class="f" for="br-f">${bi("লোগো (PNG, JPG বা WebP; বর্গাকার হলে ভালো)", "Logo (PNG, JPG or WebP; square works best)")}</label>
        <div class="st-btns"><button class="btn" id="br-up" type="button">${ico("img")}<span>${bi("লোগো বাছুন", "Choose logo")}</span></button><button class="btn" id="br-rm" type="button">${ico("refresh")}<span>${bi("আগের NABIAD লোগো", "Default NABIAD logo")}</span></button></div>
        <input type="file" id="br-f" accept="image/png,image/jpeg,image/webp" hidden></div>
    </div></section>
    <section class="card adm-bt"><div class="adm-setup-head"><h3>${ico("layers")} ${bi("থিম ও রং", "Theme & colours")}</h3></div>
      <p class="mut sm">${bi("একটা থিম বাছুন বা নিজের রং দিন। বাছাই করলেই পুরো app-এ সাথে সাথে দেখাবে; সেভ করলে সবার জন্য, light ও dark দুই mode-এই।", "Pick a template or set your own colours. The whole app shows it at once; Save applies it for everyone, in light and dark mode.")}</p>
      <span class="f">${bi("থিম টেমপ্লেট", "Theme templates")}</span>
      <div class="bt-grid" id="bt-grid">${BT_PRESETS.map(card).join("")}<button type="button" class="bt-card bt-cus" data-bt="custom" aria-pressed="false"><span class="bt-mini" id="bt-cmini" aria-hidden="true"><i></i><b></b><u></u><s></s></span><span class="bt-n">${bi("নিজের রং", "Custom")}</span><span class="bt-dots" id="bt-cdots" aria-hidden="true"></span><em aria-hidden="true">${ico("check")}</em></button></div>
      <div class="bt-sec"><span class="f">${bi("কাস্টম প্যালেট", "Custom palette")}</span>
        <div class="bt-cols">${colorRow("p", bi("প্রধান রং", "Primary"))}${colorRow("s", bi("দ্বিতীয় রং", "Secondary"))}${colorRow("a", bi("হাইলাইট", "Accent"))}</div>
        <div class="bt-sw" id="bt-sw" role="group" aria-label="${bi("দ্রুত প্রধান রং", "Quick primary colours")}">${BT_SWATCH.map(h => `<button type="button" data-sw="${h}" style="--sw:${h}" title="${h}" aria-label="${h}"></button>`).join("")}</div>
      </div>
      <div class="bt-opts"><div><span class="f">${bi("সাইডবার", "Sidebar")}</span><div class="seg" id="bt-side" role="group"><button type="button" class="chip" data-side="brand">${bi("ব্র্যান্ড রং", "Brand colour")}</button><button type="button" class="chip" data-side="dark">${bi("গাঢ় নিউট্রাল", "Dark neutral")}</button></div></div>
        <button class="btn" id="bt-logo" type="button">${ico("bulb")}<span>${bi("লোগো থেকে রং নিন", "Colours from logo")}</span></button></div>
      <div class="bt-chk" id="bt-chk" role="status"></div>
    </section>
    <div class="card adm-bsave"><button class="btn pri" id="br-save" type="button">${ico("save")}<span>${bi("সেভ করুন", "Save")}</span></button><button class="btn" id="br-undo" type="button" hidden>${ico("x")}<span>${bi("বাতিল", "Discard")}</span></button><span class="mut xs" id="br-state" role="status"></span></div></div>
    <section class="card adm-bp"><div class="adm-setup-head"><h3>${ico("eye")} ${bi("লাইভ প্রিভিউ", "Live preview")}</h3></div>
      <span class="f">${bi("সাইডবার", "Sidebar")}</span><div id="br-pv" class="adm-bpv"></div>
      <span class="f">${bi("লগইন পেজ", "Sign-in page")}</span><div class="adm-blogin" id="br-lg"></div>
      <span class="f">${bi("বাটন, ট্যাগ ও টেবিল", "Buttons, tags and tables")}</span>
      <div class="bt-demo" aria-hidden="true"><div class="bt-hero"><small>${bi("আজকের মোট", "Today's total")}</small><b>৳ 12,45,000</b></div>
        <div class="bt-row"><span class="btn pri">${ico("save")}<span>${bi("সেভ", "Save")}</span></span><span class="btn">${bi("বাতিল", "Cancel")}</span><span class="chip on">${bi("চালু", "Active")}</span><span class="tag">${bi("নতুন", "New")}</span><span class="bt-lnk">${bi("বিস্তারিত", "Details")}</span></div>
        <table class="bt-tb"><thead><tr><th>${bi("অ্যাকাউন্ট", "Account")}</th><th class="num">${bi("ব্যালেন্স", "Balance")}</th></tr></thead><tbody><tr><td>Main A/C</td><td class="num">1,20,000</td></tr><tr><td>Cash</td><td class="num">45,500</td></tr></tbody></table></div></section></div>`;
  const draw = () => {
    $("#br-pv", out).innerHTML = prev();
    const name = $("#br-n", out).value.trim() || APP_BRAND.name, tag = $("#br-t", out).value.trim(), src = clear ? null : logo;
    $("#br-lg", out).innerHTML = `<div class="adm-blc"><img src="${esc(src || "assets/icons/nabiad-n.svg")}" alt=""><b>${esc(name)}</b>${tag ? `<small>${esc(tag)}</small>` : ""}<i></i><i></i><em>${bi("লগইন", "Sign in")}</em></div>`;
    const dirty = changed || themeDirty(), st = $("#br-state", out);
    if (st) st.textContent = dirty ? (themeDirty() ? bi("থিম প্রিভিউ চলছে: সেভ না করলে বাতিল হবে", "Previewing: not saved yet") : bi("সেভ করা হয়নি এমন পরিবর্তন আছে", "Unsaved changes")) : "";
    $("#br-undo", out).hidden = !dirty;
  };
  const drawTheme = () => {
    const t = shown(), k = theme ? theme.k : "nabiad", v = btVars(t);
    $$("#bt-grid .bt-card", out).forEach(b => { const on = b.dataset.bt === k; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    const cm = $("#bt-cmini", out); cm.style.cssText = `--m1:${v.l["--side-bg"]};--m2:${v.l["--grad"]};--m3:${v.l["--pri-soft"]};--m4:${v.l["--pri"]}`;
    $("#bt-cdots", out).innerHTML = [t.p, t.s, t.a].map(h => `<i style="background:${h}"></i>`).join("");
    ["p", "s", "a"].forEach(x => { const c = $("#bt-" + x, out), h = $("#bt-" + x + "h", out); c.value = t[x]; if (document.activeElement !== h) { h.value = t[x]; h.classList.remove("bad"); } });
    $$("#bt-sw button", out).forEach(b => b.classList.toggle("on", b.dataset.sw === t.p));
    $$("#bt-side .chip", out).forEach(b => { const on = b.dataset.side === t.side; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    const lc = btCon(v.l["--pri"], "#ffffff"), dc = btCon(v.d["--pri"], "#121a31"), fixed = v.l["--pri"] !== t.p;
    $("#bt-chk", out).innerHTML = `<span class="bt-ok">${ico("check")}${bi("লেখা পড়া যাবে", "Readable text")} · Light ${lc.toFixed(1)}:1 · Dark ${dc.toFixed(1)}:1 (AA)</span>${fixed ? `<span class="mut xs">${bi("লেখা স্পষ্ট রাখতে প্রধান রং একটু গাঢ় করা হয়েছে।", "The primary colour was darkened a little so text stays readable.")}</span>` : ""}`;
  };
  const setT = t => { theme = t && !(t.k === "nabiad" && t.side !== "dark") ? btClean(t) : null; btApply(theme); drawTheme(); draw(); };
  const custom = () => { const t = shown(), g = x => btHex($("#bt-" + x + "h", out).value.trim().replace(/^([0-9a-f]{6})$/i, "#$1")) || t[x]; return { k: "custom", p: g("p"), s: g("s"), a: g("a"), side: t.side }; };
  draw(); drawTheme();
  ["br-n", "br-t"].forEach(id => $("#" + id, out).oninput = () => { changed = true; draw(); });
  $("#br-up", out).onclick = () => $("#br-f", out).click();
  $("#br-f", out).onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { logo = await logoToDataURL(f); clear = false; changed = true; draw(); } catch (err) { toast(err.message, "err"); } };
  $("#br-rm", out).onclick = () => { logo = null; clear = true; changed = true; draw(); };
  $("#bt-grid", out).onclick = e => { const b = e.target.closest(".bt-card"); if (!b) return; if (b.dataset.bt === "custom") return setT({ ...shown(), k: "custom" }); const p = BT_PRESETS.find(x => x.k === b.dataset.bt); setT({ ...p, side: p.side || "brand" }); };
  ["p", "s", "a"].forEach(x => {
    $("#bt-" + x, out).oninput = e => { $("#bt-" + x + "h", out).value = e.target.value; setT(custom()); };
    $("#bt-" + x + "h", out).oninput = e => { const ok = /^#?[0-9a-f]{6}$/i.test(e.target.value.trim()); e.target.classList.toggle("bad", !ok); if (ok) setT(custom()); };
  });
  $("#bt-sw", out).onclick = e => { const b = e.target.closest("[data-sw]"); if (b) { const c = b.dataset.sw; setT({ ...shown(), k: "custom", p: c, s: btMix(c, "#000000", .28), a: btMix(c, "#ffffff", .45) }); } };
  $("#bt-side", out).onclick = e => { const b = e.target.closest("[data-side]"); if (b) setT({ ...shown(), side: b.dataset.side }); };
  $("#bt-logo", out).onclick = async () => { const t = await btFromLogo(clear ? "assets/icons/nabiad-n.svg" : (logo || brandLogo())); if (!t) return toast(bi("লোগোতে স্পষ্ট কোনো রং পাওয়া যায়নি", "No clear colour found in the logo"), "err"); setT({ ...t, side: shown().side }); toast(bi("লোগো থেকে রং নেওয়া হয়েছে", "Colours taken from the logo")); };
  $("#br-undo", out).onclick = () => { logo = APP_BRAND.logo || null; clear = false; changed = false; $("#br-n", out).value = APP_BRAND.name; $("#br-t", out).value = APP_BRAND.tagline || ""; setT(btClean(APP_BRAND.theme)); };
  $("#br-save", out).onclick = async () => {
    const name = $("#br-n", out).value.trim(), tagline = $("#br-t", out).value.trim(), tDirty = themeDirty();
    if (!name) return toast(bi("কোম্পানির নাম দিন", "Enter the company name"), "err");
    if (!changed && !tDirty) return toast(bi("নতুন কোনো পরিবর্তন নেই", "Nothing new to save"));
    const done = () => { try { localStorage.setItem("nabiad_brand", JSON.stringify(APP_BRAND)); } catch { } applyBrand(); btApply(APP_BRAND.theme, true); changed = false; clear = false; logo = APP_BRAND.logo; theme = btClean(APP_BRAND.theme); drawTheme(); draw(); };
    if (DEMO) { APP_BRAND = { ...APP_BRAND, name, tagline, logo: clear ? null : logo, theme }; done(); return toast(bi("DEMO: শুধু এই ডিভাইসে", "DEMO: this device only")); }
    const btn = $("#br-save", out); btn.disabled = true;
    try {
      if (changed) {
        const { data, error } = await sb.rpc("app_brand_set", { p_name: name, p_tagline: tagline, p_logo: clear ? null : (logo !== APP_BRAND.logo ? logo : null), p_clear_logo: clear });
        if (error) throw error;
        const r = Array.isArray(data) ? data[0] : data;
        APP_BRAND = { ...APP_BRAND, name: r?.name || name, tagline: r?.tagline ?? tagline, logo: r?.logo || null };
        changed = false; clear = false;
      }
      if (tDirty) {
        const { data, error } = await sb.rpc("app_brand_set_theme", { p_theme: theme });
        if (error) throw Object.assign(error, { theme: true });
        const r = Array.isArray(data) ? data[0] : data;
        APP_BRAND = { ...APP_BRAND, theme: btClean(r ? r.theme : theme) };
      }
      done();
      toast(bi("ব্র্যান্ড সেভ হয়েছে", "Brand saved"));
    } catch (e) {
      const miss = /app_brand|function .* does not exist|schema cache|column .*theme/i.test(e.message || "");
      toast(miss ? (e.theme ? bi("থিম সেভ করতে migration schema_app_brand_theme.sql চালাতে হবে", "Saving a theme needs migration schema_app_brand_theme.sql") : bi("ডাটাবেসে ব্র্যান্ড টেবিল নেই: migration schema_app_brand.sql চালাতে হবে", "Brand table missing: run migration schema_app_brand.sql")) : (e.message || String(e)), "err");
      draw();
    } finally { btn.disabled = false; }
  };
  /* leaving the page without saving drops the preview */
  return () => { btApply(APP_BRAND.theme); };
}
/* v6.304: Admin overview. Tiles state the facts, "Needs attention" lists what to do with a button, Team and Recent activity follow. d: see "live" in vAdmin */
function adminHome(d, { metrics, ageDays, ageText, incomplete, backupIssue }) {
  const go = tab => ({ href: "#/admin?tab=" + tab, tab }), page = key => ({ href: "#/" + key });
  const act = S.accounts.filter(a => a.status === "Active"), miss = act.filter(a => !isMFS(a) && accMissing(a).length);
  const us = d.users || [], on = us.filter(u => u.active !== false), sec = new Map((d.sec || []).map(x => [x.user_id, x]));
  const seen = new Map((d.logins || []).flatMap(u => [[u.id, u.last_sign_in_at], [u.email, u.last_sign_in_at]])), lastIn = u => seen.get(u.id) || seen.get(u.email) || sec.get(u.id)?.last_sign_in_at || "";
  const no2fa = on.filter(u => sec.has(u.id) && !sec.get(u.id).has_2fa), idle = on.filter(u => lastIn(u) && ageDays(lastIn(u)) > 30);
  const names = list => list.slice(0, 3).map(u => u.name || u.email || u.code).join(", ") + (list.length > 3 ? ` +${list.length - 3}` : "");
  const snap = d.backups?.[0], last = d.feed?.[0], wait = value => value === undefined ? "…" : "—", days = [ageDays(S.lastBal), ageDays(S.lastBook)];
  const tiles = metrics([
    [bi("সক্রিয় অ্যাকাউন্ট", "Active accounts"), `${act.length}<em>/${S.accounts.length}</em>`, { icon: "bank", tone: "bl", hint: bi(`${S.accounts.length - act.length}টি বন্ধ`, `${S.accounts.length - act.length} closed`), ...go("acc") }],
    [bi("সক্রিয় ব্যবহারকারী", "Active users"), d.users ? `${on.length}<em>/${us.length}</em>` : wait(d.users), { icon: "users", tone: "vi", hint: d.users ? bi(`${us.length - on.length} জন নিষ্ক্রিয়`, `${us.length - on.length} inactive`) : "", ...go("usr") }],
    [bi("শেষ ব্যাংক ক্লোজিং", "Bank closing"), dmy(S.lastBal) || "—", { icon: "cal", tone: "gr", hint: ageText(days[0]), ...page("closing") }],
    [bi("শেষ ক্যাশ খাতা", "Cash Book"), dmy(S.lastBook) || "—", { icon: "book", tone: "am", hint: ageText(days[1]), ...page("cash") }],
    [bi("শেষ ব্যাকআপ", "Latest backup"), snap ? esc(ageText(ageDays(snap.at))) : wait(d.backups), { icon: "save", tone: "gr", hint: snap ? esc(auditStamp(snap.at)) : "", ...go("backup") }],
    [bi("শেষ পরিবর্তন", "Last change"), last ? esc(relTime(last.at)) : wait(d.feed), { icon: "edit", tone: "bl", hint: last ? esc(auditActor(last)) : "", ...go("audit") }]
  ]);
  /* [needs attention?, icon, title, detail when it does, detail when fine, button, link]; a check whose data did not load is left out */
  const checks = [
    d.reqs?.length && [1, "users", bi("নিবন্ধনের অনুরোধ", "Registration requests"), bi(`${d.reqs.length} জন অপেক্ষায়: `, `${d.reqs.length} waiting: `) + names(d.reqs), "", bi("দেখুন", "Review"), go("usr")],
    [miss.length, "bank", bi("অ্যাকাউন্টের তথ্য", "Account details"), bi(`${miss.length}টি অ্যাকাউন্টে তথ্য বাকি: `, `${miss.length} incomplete: `) + names(miss), bi("সব সম্পূর্ণ", "All complete"), bi("ঠিক করুন", "Fix"), { ...go("acc"), missing: 1 }],
    ...[["cal", bi("ব্যাংক ক্লোজিং", "Bank closing"), "closing"], ["book", bi("ক্যাশ খাতা", "Cash Book"), "cash"]].map(([icon, name, key], i) => [days[i] == null || days[i] > 2, icon, name, days[i] == null ? bi("এখনো কোনো এন্ট্রি নেই", "No entry yet") : bi(`শেষ এন্ট্রি ${days[i]} দিন আগে`, `Last entry ${days[i]} days ago`), bi("সময়মতো চলছে", "Up to date"), bi("এন্ট্রি দিন", "Add entry"), page(key)]),
    d.backups && d.offsite !== undefined && [backupIssue(), "save", bi("ব্যাকআপ", "Backup"), backupIssue(), d.offsite ? bi("App ও off-site দুটোই ঠিক আছে", "In the app and off-site, both fine") : bi("সময়মতো হচ্ছে", "On schedule"), bi("ব্যাকআপ দেখুন", "Open backup"), go("backup")],
    d.users && sec.size && [no2fa.length, "shield", bi("দুই ধাপের লগইন (2FA)", "Two-factor sign-in (2FA)"), bi(`${no2fa.length} জনের বন্ধ: `, `Off for ${no2fa.length}: `) + names(no2fa), bi("সবার চালু", "On for everyone"), bi("দেখুন", "Review"), go("sec")],
    d.users && d.logins && [idle.length, "clock", bi("লগইন ব্যবহার", "Sign-in use"), bi(`৩০ দিনে লগইন করেননি: `, `No sign-in for 30 days: `) + names(idle), bi("সবাই নিয়মিত ব্যবহার করছেন", "Everyone signs in regularly"), bi("দেখুন", "Review"), go("usr")]
  ].filter(Boolean).sort((a, b) => !!b[0] - !!a[0]);
  const todo = checks.filter(c => c[0]).length, link = o => `href="${o.href}"${o.tab ? ` data-admin-tab="${o.tab}"` : ""}${o.missing ? ' data-missing="1"' : ""}`;
  const card = (icon, title, right, body, cls = "") => `<section class="card adm-card ${cls}"><header>${ico(icon)}<h3>${title}</h3>${right}</header>${body}</section>`;
  const skel = `<div class="skel adm-sk"></div>`, none = text => `<p class="mut sm adm-none">${text}</p>`;
  const team = [...us].sort((a, b) => (b.active !== false) - (a.active !== false) || String(lastIn(b)).localeCompare(String(lastIn(a)))), shown = team.length > 6 ? team.slice(0, 5) : team;
  const more = (tab, text) => `<a class="adm-more" ${link(go(tab))}>${text}</a>`;
  return tiles + `<div class="adm-duo">${card("alert", bi("যা দেখা দরকার", "Needs attention"), `<span class="adm-score ${todo ? "am" : "gr"}">${todo ? bi(`${todo}টি কাজ`, `${todo} to do`) : bi("সব ঠিক আছে", "All fine")}</span>`,
    `<ul class="adm-rows">${checks.map(([bad, icon, name, text, fine, label, to]) => `<li class="${bad ? "t-am" : "t-gr ok"}"><i class="adm-ri">${ico(bad ? icon : "check")}</i><div><b>${name}</b><small>${esc(bad ? text : fine)}</small></div>${bad ? `<a class="adm-fix" ${link(to)}>${label}</a>` : ""}</li>`).join("")}</ul>`)}
    ${card("users", bi("টিম", "Team"), more("usr", bi("সবাইকে দেখুন", "Manage users")), d.users === undefined ? skel : !team.length ? none(bi("ব্যবহারকারীর তালিকা লোড হয়নি", "Users could not load")) :
    `<ul class="adm-rows">${shown.map(u => { const s = sec.get(u.id); return `<li>${avaEl(u.id, u.name, u.email)}<div><b>${esc(u.name || u.email || "—")}</b><small>${esc(u.role[0].toUpperCase() + u.role.slice(1))}${u.id === S.me.id ? " · " + bi("আপনি", "You") : ""}</small></div><span class="adm-seen">${u.active === false ? `<span class="tag off">${bi("নিষ্ক্রিয়", "Inactive")}</span>` : lastIn(u) ? `<b>${esc(relTime(lastIn(u)))}</b><small>${bi("শেষ লগইন", "Last sign-in")}</small>` : ""}</span>${s ? `<span class="tag ${s.has_2fa ? "ok" : "off"}">2FA ${s.has_2fa ? bi("চালু", "on") : bi("বন্ধ", "off")}</span>` : ""}</li>`; }).join("")}${team.length > shown.length ? `<li class="adm-rest"><i class="adm-ri">${ico("users")}</i><div><b>${bi(`আরও ${team.length - shown.length} জন`, `${team.length - shown.length} more`)}</b><small>${esc(names(team.slice(shown.length)))}</small></div></li>` : ""}</ul>`)}</div>
    ${card("list", bi("সাম্প্রতিক কাজ", "Recent activity"), more("audit", bi("পুরো লগ দেখুন", "Full log")), d.feed === undefined ? skel : !d.feed?.length ? none(d.feed ? bi("এখনো কোনো কাজের রেকর্ড নেই", "No activity yet") : bi("লগ লোড হয়নি", "The log could not load")) :
    `<ul class="adm-feed">${d.feed.map(r => { const a = AU_A[r.action] ? r.action : "update", diff = auditChange(r); return `<li><span class="tag au-${a}">${auditAct(a)}</span><b>${esc(auditTable(r.tbl))}</b><span class="adm-what" title="${esc([auditKey(r), diff].filter(Boolean).join(" · "))}">${esc(auditKey(r))}${diff ? ` <small>${esc(diff)}</small>` : ""}</span><span class="adm-who">${esc(auditActor(r))}</span><time title="${esc(auditStamp(r.at))}">${esc(relTime(r.at))}</time></li>`; }).join("")}</ul>`)}`;
}
async function vAdmin(v) {
  /* v6.304: one section bar over the full width (long name, short name for phones); old ?tab=sec / ?tab=backup links still open their page */
  const sections = [["home", "grid", bi("সারসংক্ষেপ", "Overview"), bi("সারাংশ", "Overview")], ["acc", "bank", bi("অ্যাকাউন্ট", "Accounts"), bi("ব্যাংক", "Accounts")],
    ["usr", "users", bi("ব্যবহারকারী ও সিকিউরিটি", "Users & Security"), bi("ইউজার", "Users")], ["brand", "img", bi("ব্র্যান্ড", "Brand"), bi("ব্র্যান্ড", "Brand")],
    ["help", "save", bi("সেটআপ ও ব্যাকআপ", "Setup & Backup"), bi("সেটআপ", "Setup")], ["audit", "list", bi("অডিট লগ", "Audit log"), bi("লগ", "Log")]];
  const VIEWS = { brand: vBrand, audit: vAudit, sec: vSec, backup: vBackup, oldtally: vOldTally };
  const SUBS = { usr: [["usr", "users", bi("ব্যবহারকারী", "Users")], ["sec", "shield", bi("সাইন-ইন ও সিকিউরিটি", "Sign-ins & security")]], help: [["help", "pulse", bi("সিস্টেম অবস্থা", "System status")], ["backup", "save", bi("ব্যাকআপ ও রিস্টোর", "Backup & Restore")], ["oldtally", "book", bi("পুরনো Tally", "Older Tally")]] };
  const PARENT = { sec: "usr", backup: "help", oldtally: "help" };
  const pages = new Set([...sections.map(([key]) => key), "sec", "backup", "oldtally"]);
  const navOf = key => PARENT[key] || key;
  const requested = new URLSearchParams(location.hash.split("?")[1]).get("tab");
  let tab = pages.has(requested) ? requested : "home";
  let childCleanup, focusSection = false;
  const accountFilters = { q:"", status:"Active", bank:"", daily:"", sort:"order" };
  const userFilters = { q:"", role:"", status:"" };
  /* v6.241: KPI tiles: [label, value, {icon, tone, hint, go, on}]; a tile with "go" is a filter button */
  const metrics = rows => `<div class="adm-metrics">${rows.map(([name, value, o = {}]) => {
    const inner = `<span class="adm-k-l">${name}</span><strong class="num">${value}</strong>${o.hint ? `<small>${o.hint}</small>` : ""}${o.icon ? `<i class="adm-k-i">${ico(o.icon)}</i>` : ""}`;
    return o.href ? `<a class="card adm-kpi t-${o.tone}" href="${o.href}"${o.tab ? ` data-admin-tab="${o.tab}"` : ""}>${inner}</a>` : o.go ? `<button type="button" class="card adm-kpi t-${o.tone || "bl"}${o.on ? " on" : ""}" data-kpi="${o.go}" aria-pressed="${!!o.on}">${inner}</button>` : `<div class="card adm-kpi t-${o.tone || "bl"}">${inner}</div>`;
  }).join("")}</div>`;
  /* one live snapshot per Admin visit for the overview and the menu badges: undefined = loading, null = could not load */
  const live = {};
  const liveJobs = { users: API.users(), sec: API.userSec(), logins: API.userLogins(), backups: API.backups(), offsite: API.offsiteRuns(), feed: API.audit({ limit: 8 }), reqs: API.accountRequests() };
  let onLive = null;
  Object.entries(liveJobs).forEach(([key, job]) => job.catch(() => null).then(value => { live[key] = value === undefined ? null : value; onLive?.(); }));
  const ageDays = at => at ? Math.floor((Date.now() - new Date(at)) / 864e5) : null;
  const ageText = d => d == null ? "—" : d === 0 ? bi("আজ", "Today") : d === 1 ? bi("গতকাল", "Yesterday") : bi(`${d} দিন আগে`, `${d}d ago`);
  const incomplete = () => S.accounts.filter(a => a.status === "Active" && !isMFS(a) && accMissing(a).length).length;
  /* the newest snapshot is older than 36 hours, or the off-site copy is late, failed or not set up */
  const backupIssue = () => {
    if (!live.backups) return "";
    const last = live.backups[0], off = offsiteStatus(live.offsite ?? undefined, "db").warn;
    return !last ? bi("এখনো কোনো ব্যাকআপ নেই", "No backup yet") : Date.now() - Date.parse(last.at) > 36 * 36e5 ? bi("শেষ ব্যাকআপ ", "Last backup ") + relTime(last.at) : off;
  };
  const all = bi("সব", "All");
  let setupEvents;
  const draw = async options => {
    setupEvents?.abort();
    childCleanup?.();
    childCleanup = null;
    setupEvents = new AbortController();
    const setupSignal = setupEvents.signal;
    const subs = SUBS[navOf(tab)] ? `<div class="adm-sub s-${navOf(tab)}" role="tablist">${SUBS[navOf(tab)].map(([id, icon, label]) => `<a href="#/admin?tab=${id}" role="tab"${id === tab ? ' class="on"' : ""} data-admin-tab="${id}" aria-selected="${id === tab}">${ico(icon)}<span>${esc(label)}</span></a>`).join("")}</div>` : "";
    const rarAi = tab === "home" && !DEMO && !S.viewAs && S.me?.id && S.me.active !== false && S.me.role === "admin" ? `<a class="btn" href="https://rar-ai.sunmark.workers.dev/chat#finance" target="_blank" rel="noopener noreferrer" title="${bi("আলাদা ট্যাবে খুলবে। আর্থিক তথ্য পাঠানো হবে না।", "Opens a separate tab. No financial data is shared.")}">${ico("bulb")} RAR-AI ↗</a>` : "";
    v.innerHTML = head("অ্যাডমিন", rarAi) + `<div class="adm-page"><nav class="st-nav adm-nav" aria-label="${bi("অ্যাডমিন বিভাগ", "Admin sections")}">${sections.map(([id, icon, name, short]) => `<a href="#/admin?tab=${id}" data-admin-tab="${id}" title="${esc(name)}"${id === navOf(tab) ? ' class="on" aria-current="page"' : ""}>${ico(icon)}<span class="adm-nl">${esc(name)}</span><span class="adm-ns" aria-hidden="true">${esc(short)}</span><em class="adm-nb" data-nb="${id}" hidden></em></a>`).join("")}</nav>
      ${subs}<div id="ad" class="adm-content" tabindex="-1"></div></div>`;
    const out = $("#ad", v);
    /* menu badges only where something needs attention */
    const badge = (id, text) => { const b = $(`[data-nb="${id}"]`, v); if (b) { b.textContent = text; b.hidden = !text; } };
    let paintHome = null;
    onLive = () => {
      if (!out.isConnected) return;
      badge("acc", incomplete() || ""); badge("usr", live.reqs?.length || "");
      badge("help", live.backups !== undefined && live.offsite !== undefined && backupIssue() ? "!" : "");
      paintHome?.();
    };
    onLive();
    const open = (key, options) => {
      if (!pages.has(key)) return;
      tab = key;
      focusSection = true;
      history.pushState(null, "", "#/admin?tab=" + key);
      window.scrollTo({top: 0, behavior: "smooth"});
      return draw(options);
    };
    $(".adm-page", v).onclick = event => {
      const link = event.target.closest("[data-admin-tab]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.dataset.missing) Object.assign(accountFilters, { q: "", status: "Active", bank: "", daily: "missing" });
      if (link.dataset.adminTab !== tab) open(link.dataset.adminTab);
    };
    if (focusSection) { out.focus({preventScroll: true}); focusSection = false; }
    const refresh = () => { if (out.isConnected) return draw(); };
    if (VIEWS[tab]) {
      const dispose = await VIEWS[tab](out, options, open);
      if (out.isConnected) childCleanup = dispose;
      else dispose?.();
      return;
    }
    if (tab === "home") {
      paintHome = () => { out.innerHTML = adminHome(live, { metrics, ageDays, ageText, incomplete, backupIssue }); };
      paintHome();
    } else if (tab === "acc") {
      const F = accountFilters;
      const compare = new Intl.Collator(LANG === "bn" ? "bn" : "en", {numeric:true, sensitivity:"base"}).compare;
      const banks = [...new Set(S.accounts.map(a => a.bank).filter(Boolean))].sort(compare);
      const kpiOf = () => !F.status && !F.daily ? "all" : F.status === "Active" && !F.daily ? "active" : F.status === "Active" && F.daily === "daily" ? "daily" : F.status === "Active" && F.daily === "missing" ? "missing" : "";
      const KPI_SET = { all: ["", ""], active: ["Active", ""], daily: ["Active", "daily"], missing: ["Active", "missing"] };
      const kpis = () => metrics([[bi("সব অ্যাকাউন্ট", "All accounts"), S.accounts.length, {icon: "bank", tone: "bl", go: "all", on: kpiOf() === "all", hint: bi("সব দেখুন", "Show all")}], [bi("সক্রিয়", "Active"), S.accounts.filter(a => a.status === "Active").length, {icon: "wallet", tone: "gr", go: "active", on: kpiOf() === "active", hint: bi("চালু অ্যাকাউন্ট", "Open accounts")}], [bi("সক্রিয় দৈনিক ক্লোজিং", "Active in daily closing"), S.accounts.filter(a => a.status === "Active" && a.daily).length, {icon: "cal", tone: "vi", go: "daily", on: kpiOf() === "daily", hint: bi("প্রতিদিনের ব্যালেন্সে", "In the daily balance")}], [bi("সক্রিয় · তথ্য অসম্পূর্ণ", "Active · incomplete"), incomplete(), {icon: "alert", tone: incomplete() ? "am" : "gr", go: "missing", on: kpiOf() === "missing", hint: incomplete() ? bi("ঠিক করতে ক্লিক করুন", "Click to fix") : bi("সব ঠিক আছে", "All good")}]]);
      out.innerHTML = `<div id="aa-kpi">${kpis()}</div>` +
        `<div class="card adm-tools">
          <div class="adm-toolbar">${searchBox("aa-q", bi("কোড, হোল্ডার, ব্যাংক, A/C বা Routing", "Code, holder, bank, A/C or routing"))}<button class="btn pri" id="ac-add">${ico("plus")} ${bi("নতুন অ্যাকাউন্ট", "New account")}</button></div>
          <div class="adm-filters">
            <label><span class="f">${bi("অবস্থা", "Status")}</span><select class="in" id="aa-s"><option value="">${all}</option><option>Active</option><option>Closed</option></select></label>
            <label><span class="f">${bi("ব্যাংক", "Bank")}</span><select class="in" id="aa-bank"><option value="">${all}</option>${banks.map(bank => `<option value="${esc(bank)}">${esc(bank)}</option>`).join("")}</select></label>
            <label><span class="f">${bi("রেকর্ডের ধরন", "Account scope")}</span><select class="in" id="aa-d"><option value="">${all}</option><option value="daily">${bi("দৈনিক ক্লোজিং", "Daily closing")}</option><option value="missing">${bi("অসম্পূর্ণ", "Incomplete")}</option></select></label>
            <label><span class="f">${bi("সাজান", "Sort by")}</span><select class="in" id="aa-sort"><option value="order">${bi("এন্ট্রি ক্রম", "Account order")}</option><option value="bank">${bi("ব্যাংক A–Z", "Bank A–Z")}</option><option value="code">A/C A–Z</option></select></label>
          </div></div><div class="mut sm adm-count" id="aa-n" role="status"></div><div class="card flush"><div id="aa-out"></div></div>`;
      const list = () => {
        const q = chequeSearchKey(F.q);
        const arr = S.accounts.filter(a => {
          if (F.status && a.status !== F.status || F.bank && a.bank !== F.bank) return false;
          if (F.daily === "daily" && !a.daily || F.daily === "missing" && (isMFS(a) || !accMissing(a).length)) return false;
          return !q || chequeSearchKey([a.code,a.holder,a.bank,a.acno,a.branch,a.routing].join(" ")).includes(q);
        }).sort((a,b) => F.sort === "bank" ? compare(a.bank || "", b.bank || "") || compare(a.code,b.code)
          : F.sort === "code" ? compare(a.code,b.code) : (a.sort || 0) - (b.sort || 0));
        $("#aa-n", out).textContent = bi(`${arr.length}টি অ্যাকাউন্ট`, `${arr.length} accounts shown`);
        $("#aa-out", out).innerHTML = arr.map(a => {
          const brand = brandOf(a), missing = accMissing(a);
          return `<div class="adm-account" style="--bank-color:${brand.c1}"><div class="adm-account-ref"><span class="adm-brand">${esc(brand.s)}</span><div><b>${esc(a.code)}</b><div>${esc(a.holder || "—")}</div></div></div>
            <div class="adm-account-detail"><b>${esc(a.bank || "—")}</b><div class="mut sm">${esc([a.branch, a.acno && fmtAcno(a.acno)].filter(Boolean).join(" · "))}</div></div>
            <div class="adm-actions"><span class="tag ${a.status === "Active" ? "ok" : "off"}">${esc(a.status || "—")}</span>${a.daily ? `<span class="tag t-chg">${bi("দৈনিক", "Daily")}</span>` : ""}${missing.length ? `<span class="tag adm-attention">${bi(`${missing.length} তথ্য বাকি`, `${missing.length} missing`)}</span>` : ""}</div>
            <button class="btn sm" type="button" data-a="${esc(a.code)}" aria-label="${bi("এডিট", "Edit")} ${esc(a.code)}">${ico("edit")} ${bi("এডিট", "Edit")}</button></div>`;
        }).join("") || `<div class="empty">${bi("কোনো অ্যাকাউন্ট মেলেনি", "No accounts match")}</div>`;
        $$("[data-a]", out).forEach(btn => btn.onclick = () => accountModal(S.accounts.find(a => a.code === btn.dataset.a), refresh));
        $("#aa-kpi", out).innerHTML = kpis();
        $$("[data-kpi]", out).forEach(btn => btn.onclick = () => { [F.status, F.daily] = KPI_SET[btn.dataset.kpi]; $("#aa-s", out).value = F.status; $("#aa-d", out).value = F.daily; list(); });
      };
      for (const [id, key] of [["aa-q","q"],["aa-s","status"],["aa-bank","bank"],["aa-d","daily"],["aa-sort","sort"]]) {
        const el = $("#" + id, out); el.value = F[key]; el.oninput = () => { F[key] = el.value; list(); };
      }
      $("#aa-q", out).setAttribute("aria-label", bi("অ্যাকাউন্ট খুঁজুন", "Search accounts"));
      $("#ac-add", out).onclick = () => accountModal(null, refresh); list();
    } else if (tab === "usr") {
      out.innerHTML = `<div class="card empty">লোড হচ্ছে…</div>`;
      let us, secM = {}, team = [], reqs = [];
      try {
        const [users, security, asms, rq] = await Promise.all([API.users(), API.userSec().catch(() => []), API.asms().catch(() => []), API.accountRequests().catch(() => [])]);
        if (!out.isConnected) return;
        us = users; team = asms; reqs = live.reqs = S.regReq = rq; onLive(); updateBell(); security.forEach(x => secM[x.user_id] = x);
      } catch (e) { if (out.isConnected) out.innerHTML = `<div class="alert rd">${esc(e.message)}</div>`; return; }
      const accessReady = DEMO || us.some(u => Object.hasOwn(u, "module_access"));
      const salesReady = DEMO || us.some(u => Object.hasOwn(u, "sales_person_id"));   /* v6.212: schema_sales_scope.sql applied */
      const salesOf = u => team.find(a => a.id === u.sales_person_id);
      const F = userFilters;
      /* v6.241: KPI tiles filter the list; role is a segmented control with counts; cards share one layout with the actions at the bottom */
      const roleN = r => us.filter(u => !r || u.role === r).length, twoFa = us.filter(u => secM[u.id]?.has_2fa).length;
      const kpis = () => metrics([
        [bi("ব্যবহারকারী", "Users"), us.length, {icon: "users", tone: "vi", go: "all", on: !F.status, hint: `${roleN("admin")} Admin · ${roleN("boss")} Boss · ${roleN("staff")} Staff${roleN("sales") ? ` · ${roleN("sales")} Sales` : ""}`}],
        [bi("সক্রিয়", "Active"), us.filter(u => u.active).length, {icon: "eye", tone: "gr", go: "active", on: F.status === "active", hint: bi("লগইন করতে পারেন", "Can sign in")}],
        [bi("নিষ্ক্রিয়", "Inactive"), us.filter(u => !u.active).length, {icon: "lock", tone: "am", go: "inactive", on: F.status === "inactive", hint: bi("লগইন বন্ধ", "Sign-in blocked")}],
        [bi("2FA চালু", "2FA on"), DEMO && !Object.keys(secM).length ? "—" : twoFa, {icon: "shield", tone: "bl", hint: bi(`কাস্টম অ্যাক্সেস: ${us.filter(u => u.role !== "admin" && u.module_access != null).length}`, `Custom access: ${us.filter(u => u.role !== "admin" && u.module_access != null).length}`)}]
      ]);
      const ROLES = [["", bi("সব রোল", "All roles")], ["admin", "Admin"], ["boss", "Boss"], ["staff", "Staff"], ["sales", "Sales"]];
      out.innerHTML = head("", `<button class="btn pri" id="u-new" type="button">${ico("plus")} ${bi("নতুন ব্যবহারকারী", "New user")}</button>`) + (reqs.length ? `<section class="card adm-card adm-req"><header>${ico("users")}<h3>${bi("নিবন্ধনের অনুরোধ", "Registration requests")}</h3><span class="adm-score am">${bi(`${reqs.length} জন অপেক্ষায়`, `${reqs.length} waiting`)}</span></header><ul class="adm-rows">${reqs.map(q => `<li><div class="ava">${avaInit(q.name, q.email)}</div><div><b>${esc(q.name)}</b><small>${esc(q.email)} · ${esc(q.phone)}</small><small>${esc(relTime(q.created_at))}</small></div><span class="adm-ra"><button type="button" class="btn sm" data-rj="${esc(q.id)}">${ico("x")} ${bi("বাতিল", "Reject")}</button><button type="button" class="btn sm pri" data-ap="${esc(q.id)}">${ico("check")} ${bi("অনুমোদন", "Approve")}</button></span></li>`).join("")}</ul></section>` : "") + `<div id="u-kpi">${kpis()}</div>` +
        `<div class="card adm-tools"><div class="adm-toolbar">${searchBox("u-find", bi("নাম বা ইমেইল", "Name or email"))}<select class="in" id="u-state" aria-label="${bi("অবস্থা", "Status")}"><option value="">${bi("সব অবস্থা", "Any status")}</option><option value="active">${bi("সক্রিয়", "Active")}</option><option value="inactive">${bi("নিষ্ক্রিয়", "Inactive")}</option></select></div>
          <div class="adm-ufilters"><div class="seg adm-seg" role="group" aria-label="${bi("রোল", "Role")}">${ROLES.map(([k, l]) => `<button type="button" class="chip${F.role === k ? " on" : ""}" data-role="${k}" aria-pressed="${F.role === k}">${l} <em>${roleN(k)}</em></button>`).join("")}</div></div></div>
          ${accessReady ? "" : `<div class="alert am adm-count">${bi("মডিউল অ্যাক্সেস চালু করতে schema_module_access.sql প্রয়োগ করুন।", "Apply schema_module_access.sql to enable module access.")}</div>`}
          <div class="mut sm adm-count" id="u-count" role="status"></div><div class="ulist" id="u-results"></div>`;
      const list = () => {
        const key = chequeSearchKey(F.q);
        const users = us.filter(u => (!F.role || u.role === F.role) && (!F.status || u.active === (F.status === "active")) &&
          (!key || chequeSearchKey([u.name,u.email].join(" ")).includes(key)));
        $("#u-count", out).textContent = bi(`${users.length} জন ব্যবহারকারী`, `${users.length} users shown`);
        $("#u-kpi", out).innerHTML = kpis();
        $$("[data-kpi]", out).forEach(b => b.onclick = () => { F.status = b.dataset.kpi === "all" ? "" : b.dataset.kpi; $("#u-state", out).value = F.status; list(); });
        $$("[data-role]", out).forEach(b => { const on = b.dataset.role === F.role; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
        const en = LANG === "en";
        $("#u-results", out).innerHTML = users.length ? `${users.map(u => { const sec = secM[u.id] || {}, sp = u.role !== "admin" && salesOf(u);
          return `<div class="card uc r-${esc(u.role)} ${u.active ? "" : "off"}" data-u="${u.id}">
        <div class="uh">${avaEl(u.id, u.name, u.email)}<div class="ue"><b>${esc(u.name || "—")}</b><div class="mut xs">${esc(u.email)}</div></div><span class="pill">${esc(u.role)}</span></div>
        <div class="uc-tags"><span class="tag ${u.active ? "ok" : "off"}">${u.active ? (en ? "Active" : "সক্রিয়") : (en ? "Inactive" : "নিষ্ক্রিয়")}</span>${sec.has_2fa ? `<span class="tag ok" title="2FA">${ico("lock")} 2FA</span>` : ""}${sec.sessions ? `<span class="tag" title="${en ? "Signed-in devices" : "লগইন ডিভাইস"}">${ico("phone")} ${sec.sessions}</span>` : ""}${u.role === "staff" ? `<span class="tag ${u.edit_days ? "ok" : "off"}" title="${en ? "Edit window for own entries" : "নিজের এন্ট্রি এডিটের সময়"}">✎ ${u.edit_days ? u.edit_days + (en ? " day" : " দিন") : (en ? "Edit off" : "এডিট বন্ধ")}</span>` : ""}${u.id === S.me.id ? `<span class="tag uc-you">${en ? "This is you" : "এটা আপনি"}</span>` : ""}</div>
        <div class="adm-user-access"><span class="uc-k">${bi("অ্যাক্সেস", "Access")}</span><div class="sm">${u.role === "admin" ? bi("পূর্ণ অ্যাডমিন অ্যাক্সেস", "Full Admin access") : u.module_access == null ? bi("রোলের ডিফল্ট", "Role defaults") :
          MODULE_ACCESS.filter(([key]) => u.module_access[key]?.entry || u.module_access[key]?.edit).map(([key,bn,en2]) => `<span class="uc-m"><b>${esc(bi(bn,en2))}</b> ${esc([u.module_access[key].entry && bi("এন্ট্রি","Entry"),u.module_access[key].edit && bi("এডিট","Edit")].filter(Boolean).join(" + "))}</span>`).join("") || bi("এন্ট্রি ও এডিট বন্ধ", "Entry and edit disabled")}</div></div>
        ${sp ? `<div class="adm-user-sales mut sm">${ico("users")} ${bi("সেলস", "Sales")}: <b>${esc(sp.name)}</b>${sp.level ? ` · ${esc(sp.level)}` : ""}</div>` : ""}
        <div class="adm-user-actions"><button class="btn pri sm fix" data-ed="${u.id}">${ico("edit")} ${en ? "Edit" : "এডিট"}</button><button class="btn sm fix" data-pw="${u.id}">${ico("key")} ${en ? "Reset password" : "পাসওয়ার্ড রিসেট"}</button><button class="btn sm fix" data-sc="${u.id}">${ico("shield")} ${en ? "Security" : "সিকিউরিটি"}</button>${accessReady && u.role !== "admin" ? `<button class="btn sm" data-ma="${esc(u.id)}">${ico("sliders")} ${bi("মডিউল অ্যাক্সেস", "Module access")}</button>` : ""}${salesReady && u.role !== "admin" ? `<button class="btn sm" data-sp="${esc(u.id)}">${ico("users")} ${bi("সেলস পার্সন", "Sales person")}</button>` : ""}${u.role === "sales" ? `<button class="btn sm" data-sg="${esc(u.id)}">${ico("net")} ${bi("পার্টি গ্রুপ", "Party groups")}</button>` : ""}${u.role !== "admin" && u.id !== S.me.id ? `<button class="btn sm uc-va" data-va="${esc(u.id)}" title="${bi("এই ইউজার অ্যাপ যেমন দেখেন তেমন দেখুন (শুধু দেখা)", "See the app as this user sees it (read-only)")}">${ico("eye")} ${bi("ইউজার হিসেবে দেখুন", "View as user")}</button>` : ""}</div></div>`; }).join("")}` : `<div class="card empty">${bi("কোনো ব্যবহারকারী মেলেনি", "No users match")}</div>`;
        $$("[data-ed]", out).forEach(b => b.onclick = () => editUserModal(us.find(u => u.id === b.dataset.ed), refresh));
        $$("[data-sc]", out).forEach(b => b.onclick = () => userSecModal(us.find(u => u.id === b.dataset.sc), refresh));
        $$("[data-pw]", out).forEach(b => b.onclick = () => resetPwModal(us.find(u => u.id === b.dataset.pw)));
        $$("[data-ma]", out).forEach(b => b.onclick = () => moduleAccessModal(us.find(u => u.id === b.dataset.ma), refresh));
        $$("[data-va]", out).forEach(b => b.onclick = () => viewAsStart(us.find(u => u.id === b.dataset.va)));
        $$("[data-sp]", out).forEach(b => b.onclick = () => salesPersonModal(us.find(u => u.id === b.dataset.sp), team, refresh));
        $$("[data-sg]", out).forEach(b => b.onclick = () => salesGroupsModal(us.find(u => u.id === b.dataset.sg)));
      };
      for (const [id,key] of [["u-find","q"],["u-state","status"]]) {
        const el = $("#" + id, out); el.value = F[key]; el.oninput = () => { F[key] = el.value; list(); };
      }
      $$("[data-role]", out).forEach(b => b.onclick = () => { F.role = b.dataset.role; list(); });
      $("#u-find", out).setAttribute("aria-label", bi("ব্যবহারকারী খুঁজুন","Search users"));
      $("#u-new", out).onclick = () => newUserModal(refresh);
      $$("[data-ap]", out).forEach(b => b.onclick = () => newUserModal(refresh, reqs.find(q => q.id === b.dataset.ap)));
      $$("[data-rj]", out).forEach(b => b.onclick = async () => {
        const q = reqs.find(x => x.id === b.dataset.rj);
        if (!ask(bi(`${q.name}-এর অনুরোধ বাতিল করবেন? লগইন তৈরি হবে না।`, `Reject the request from ${q.name}? No login will be created.`))) return;
        b.disabled = true; try { await API.decideAccount(q.id, false); toast(bi("✔ অনুরোধ বাতিল হয়েছে", "✔ Request rejected")); refresh(); } catch (e) { toast(e.message, "err"); b.disabled = false; }
      });
      list();
    } else {
      /* v6.242: Historical imports removed (one-time tools, no longer needed); Backup & Restore is the second tab of this page */
      out.innerHTML = head("", `<button type="button" class="btn" id="adm-recheck">${ico("refresh")} ${bi("আবার পরীক্ষা","Recheck status")}</button>`) + `<div class="adm-setup adm-setup1"><section class="card" id="adm-status" aria-labelledby="adm-status-title">
        <div class="adm-setup-head"><h3 id="adm-status-title">${ico("pulse")} ${bi("সিস্টেম অবস্থা","System status")}</h3><span class="adm-score" id="adm-score" hidden></span></div>
        <div id="adm-offline"></div><div class="hcl" id="adm-health"></div>
      </section>
      <section class="card adm-setup-links"><div class="adm-setup-head"><h3>${ico("link")} ${bi("দ্রুত লিংক", "Quick links")}</h3></div><div class="qlinks adm-ql">
        <a href="#/books"><span>${ico("book")}</span><b>${bi("চেক বই", "Cheque Books")}</b><small>${bi("চেক বই ও পাতা", "Books and leaves")}</small></a>
        <a href="#/settings"><span>${ico("gear")}</span><b>${bi("সেটিংস", "Settings")}</b><small>${bi("আপনার পছন্দ", "Your preferences")}</small></a>
        <a href="https://supabase.com/dashboard/project/mtzxcwuojiajsanearsz" target="_blank" rel="noopener"><span>${ico("bank")}</span><b>Supabase ↗</b><small>${bi("ডাটাবেস ড্যাশবোর্ড", "Database dashboard")}</small></a>
        <a href="https://github.com/ruhulaminrevens/nabiad" target="_blank" rel="noopener"><span>${ico("copyt")}</span><b>GitHub ↗</b><small>${bi("সোর্স কোড ও রিলিজ", "Source code and releases")}</small></a></div></section></div>`;
      const health = $("#adm-health",out), offline = $("#adm-offline",out), recheck = $("#adm-recheck",out);
      const row = (ok, l, sub) => `<div class="hc ${ok ? "ok" : "no"}"><i>${ok ? "✓" : "✗"}</i><div><b>${l}</b>${sub ? `<div class="mut xs">${sub}</div>` : ""}</div></div>`;
      const renderOffline = () => paintOfflineStatus(offline,row);
      const check = async () => {
        recheck.disabled = true;
        health.textContent = bi("পরীক্ষা হচ্ছে…","Checking…");
        renderOffline();
        const chk = navigator.onLine || DEMO ? await API.health().catch(() => ({})) : null;
        if (!health.isConnected) return;
        health.innerHTML = chk ? `
          ${row(chk.db, "ডাটাবেস সংযোগ", DEMO ? bi("DEMO মোড", "DEMO mode") : "Supabase")}${row(chk.v2, "v2: ড্রাফট · রিমাইন্ডার · Audit · ছবি", chk.v2 ? "চালু" : "schema_v2.sql চালাতে হবে")}
          ${row(chk.v3, "v3: ক্যাশ · Backup · নিজের নাম", chk.v3 ? "চালু" : "schema_v3.sql চালাতে হবে")}${row(chk.v6, "v6: ডিস্ট্রিবিউশন কালেকশন", chk.v6 ? "চালু" : "schema_v6.sql চালাতে হবে")}
          ${row(chk.modules, bi("মডিউল অ্যাক্সেস","Module access"), chk.modules ? bi("ডাটাবেসে সক্রিয়","Enabled in database") : "schema_module_access.sql")}
          ${row(chk.inventory,bi("ইনভেন্টরি","Inventory"),chk.inventory ? bi("সক্রিয়","Active") : bi("স্ট্যাটাস পাওয়া যায়নি","Unavailable"))}
          ${row(chk.backup,"রাত ১২টার Backup",chk.backupAt ? esc(auditStamp(chk.backupAt)) : "এখনো হয়নি")}
          ${row(window.isSecureContext,"HTTPS",esc(location.host))}` : `<p class="mut sm">${bi("সার্ভারের অবস্থা দেখতে ইন্টারনেট লাগবে।","Connect to the internet to check server status.")}</p>`;
        health.insertAdjacentHTML("beforeend", `<span class="mut xs adm-ver">${bi("সংস্করণ","Version")} · ${esc(RUN_V)}</span>`);
        { const score = $("#adm-score", out), all = $$(".hc", health).length, ok = $$(".hc.ok", health).length; if (score && all) { score.hidden = false; score.className = "adm-score " + (ok === all ? "gr" : ok >= all - 1 ? "am" : "rd"); score.textContent = bi(`${ok}/${all} ঠিক আছে`, `${ok}/${all} checks OK`); } }
        recheck.disabled = false;
      };
      for (const event of ["pwa-state","online","offline"]) window.addEventListener(event, renderOffline, {signal:setupSignal});
      recheck.onclick = () => { if (navigator.onLine) preparePwa(true); check(); };
      check();
    }
  };
  await draw();
  return () => { setupEvents?.abort(); childCleanup?.(); };
}
Object.assign(SbAPI, {
  async health() {
    const t = async (tbl, col = "*") => { const { error } = await sb.from(tbl).select(col, { count: "exact", head: true }); return !error; };
    const [db, v2, v3, v6, modules, inventory] = await Promise.all([t("accounts", "code"), t("reminders", "id"), t("cash_records", "date"), t("dist_collections", "id"), t("profiles", "module_access"), t("inv_orders", "id")]);
    let backupAt = null; try { backupAt = (await this.backups())[0]?.at || null; } catch { }
    return { db, v2, v3, v6, modules, inventory, backup: !!backupAt && Date.now() - new Date(backupAt) < 36 * 36e5, backupAt };
  }
});
Object.assign(DemoAPI, { async health() { const b = (demoStore.backups || [])[0]; return { db: true, v2: true, v3: true, v6: true, modules: true, inventory: true, backup: !!b, backupAt: b?.at }; } });

/* ---------- "More" sheet: grouped tiles, ✕ / tap outside / swipe down / phone Back all close it ---------- */
let moreClose = null;
function openMore(keys, mob, bd, lo) {
  if (moreClose) return moreClose();
  const cur = (location.hash.match(/^#\/(\w+)/) || [])[1], dark = getTheme() === "dark";
  const groups = []; keys.filter(k => !mob.includes(k)).forEach(k => { const s = secOf(k); let g = groups.find(x => x.s === s); if (!g) groups.push(g = { s, ks: [] }); g.ks.push(k); });
  groups.sort((a, b) => (a.s === "more" ? 0 : 1) - (b.s === "more" ? 0 : 1));
  const MORE_ORDER = ["dash", "accounts", "books", "register", "dparty", "rem", "settings", "audit", "admin"]; const mg = groups.find(g => g.s === "more"); if (mg) mg.ks.sort((a, b) => (MORE_ORDER.indexOf(a) + 1 || 99) - (MORE_ORDER.indexOf(b) + 1 || 99));
  const el = document.createElement("div"); el.className = "sheet sheet2";
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabindex="-1"><div class="sh-hd"><div class="grab"></div><b id="drawer-title">সব পাতা</b><button class="iconbtn sh-x" data-x="close" title="বন্ধ">✕</button></div><div class="sh-body">
    ${groups.map(g => `<div class="sh-sec">${g.s === "more" ? "আরও" : SECS[g.s] || "মেনু"}</div><div class="sh-grid">${g.ks.map(k => `<a href="#/${k}" class="${k === cur ? "on" : ""}"><span class="ti">${ico(ROUTES[k].ic)}${bd[k] ? `<span class="badge">${bd[k]}</span>` : ""}</span><span class="tl">${k === "dash" ? "হোম" : ROUTES[k].t}</span></a>`).join("")}</div>`).join("")}
    <div class="sh-foot"><button data-x="th">${ico(dark ? "sun" : "moon")}<span>${dark ? "লাইট থিম" : "ডার্ক থিম"}</span></button><button data-x="lg">${ico("copyt")}<span>${LANG === "bn" ? "English" : "বাংলা"}</span></button><button data-x="ins">${ico("dl")}<span>${LANG === "en" ? "Install app" : "অ্যাপ ইনস্টল"}</span></button><button data-x="lo" class="lo">${ico("out")}<span>লগআউট</span></button></div>
    <div class="mut xs c" style="margin-top:8px">${esc(S.me.name)} · ${esc(S.me.role)}</div></div></div>`;
  document.body.appendChild(el); document.body.classList.add("noscroll");
  const trigger = $("#more"), panel = $(".box", el);
  trigger.setAttribute("aria-expanded", "true");
  $(".sh-x", el).focus({ preventScroll: true });
  history.pushState({ more: 1 }, "");
  let closed = false;
  const close = viaPop => {
    if (closed) return; closed = true; moreClose = null; window.removeEventListener("popstate", onPop);
    el.inert = true;
    el.classList.add("out"); document.body.classList.remove("noscroll");
    trigger.setAttribute("aria-expanded", "false");
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
    setTimeout(() => el.remove(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
    if (!viaPop && history.state?.more) history.back();
  };
  const onPop = () => close(true);
  window.addEventListener("popstate", onPop);
  overlayKeys(panel, () => close());
  moreClose = () => close();
  el.addEventListener("click", ev => {
    if (ev.target === el) return close();
    const a = ev.target.closest("a[href^='#/']");
    if (a) { ev.preventDefault(); const h = a.getAttribute("href"); close(true); history.replaceState(null, "", h); route(); return; }
    const x = ev.target.closest("[data-x]"); if (!x) return;
    if (x.dataset.x === "close") close();
    else if (x.dataset.x === "th") { setTheme(dark ? "light" : "dark"); close(); }
    else if (x.dataset.x === "ins") { close(); setTimeout(installModal, 60); }
    else if (x.dataset.x === "lg") { close(); setTimeout(() => setLang(LANG === "bn" ? "en" : "bn"), 60); }
    else if (x.dataset.x === "lo") lo();
  });
  let y0 = null; const hd = $(".sh-hd", el);
  hd.addEventListener("touchstart", e => { y0 = e.touches[0].clientY; }, { passive: true });
  hd.addEventListener("touchend", e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 50) close(); y0 = null; });
}


/* ---------- bank brand colours (approximate brand palettes; edit here if a shade looks off) ---------- */
const BRAND = {
  ABL: ["#00843d", "#d71920", "Agrani"], BBL: ["#0067b1", "#1b365d", "BRAC"], DBBL: ["#00703c", "#c8102e", "DBBL"], IFIC: ["#0054a6", "#ed1c24", "IFIC"],
  IBBL: ["#00693c", "#c9a227", "IBBL"], PBL: ["#00508f", "#e31b23", "Pubali"], UCB: ["#c8102e", "#6d0f1f", "UCB"], EBL: ["#00427a", "#f7931d", "EBL"],
  NBL: ["#ce1126", "#003b73", "NBL"], SBL: ["#006b3f", "#e30613", "SBL"], MBL: ["#0e3d8c", "#e2231a", "MBL"], SONALI: ["#f39200", "#1d3f8c", "Sonali"],
  JANATA: ["#004b93", "#e31e24", "Janata"], RUPALI: ["#00529b", "#7a8c99", "Rupali"], CITY: ["#e2231a", "#1c1c1c", "City"], PRIME: ["#00539b", "#00a3e0", "Prime"],
  BAL: ["#005ba4", "#e31b23", "B.Asia"], DHAKA: ["#00539f", "#00a0df", "Dhaka"], JBL: ["#004b87", "#00a651", "Jamuna"], MTBL: ["#ab1e36", "#1b3a6b", "MTB"],
  SEBL: ["#006c35", "#8dc63f", "SEBL"], ONE: ["#00529c", "#ed1c24", "ONE"], TBL: ["#006838", "#c99a2e", "Trust"], UBL: ["#00468b", "#00a1e4", "Uttara"],
  AB: ["#e31b23", "#00427a", "AB"], NCC: ["#003d7c", "#e31e24", "NCC"], PREMIER: ["#d71921", "#231f20", "Premier"], EXIM: ["#004990", "#00a859", "EXIM"],
  AIBL: ["#00843d", "#004b2d", "AIBL"], SJIBL: ["#006837", "#f6a01a", "SJIBL"], FSIBL: ["#00843f", "#1f3f73", "FSIBL"], SIBL: ["#00843d", "#ed1c24", "SIBL"],
  SCB: ["#0473ea", "#38d200", "SC"], HSBC: ["#db0011", "#4d4d4d", "HSBC"], BKB: ["#008540", "#f7a600", "BKB"], NAGAD: ["#ec1c24", "#f6921e", "Nagad"], BKASH: ["#e2136e", "#9c0d4c", "bKash"]
};
function brandOf(a) {
  let p = String(a?.code || "").split("-")[0].toUpperCase();
  if (!BRAND[p]) { const bk = BANKS.find(b => b.split("|")[0].toLowerCase() === String(a?.bank || "").toLowerCase()); if (bk) p = bk.split("|")[1]; }
  const b = BRAND[p]; return b ? { c1: b[0], c2: b[1], s: b[2] } : { c1: "#216892", c2: "#803474", s: p || "BANK" };
}

/* ---------- cheque photos ---------- */
async function compressImage(file, max = 1600, q = 0.72) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("ছবি পড়া যায়নি")); i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(r => cv.toBlob(r, "image/jpeg", q));
  } finally { URL.revokeObjectURL(url); }
}
const photoPath = (id, code, no, date) => `${(date || today()).slice(0, 4)}/${norm(code)}_${no}_${id.slice(0, 8)}_${Date.now().toString(36)}.jpg`;
/* v6.43 — who may edit a cheque: admin always; staff only own entries inside the per-user window (profiles.edit_days, 0 = off) */
const chqEditLeft = c => { if (S.me.role === "admin") return Infinity; if (S.me.role !== "staff") return 0; const d = S.me.edit_days || 0; if (!d || !c.at) return 0; if (c.uid !== S.me.id && !(DEMO && !c.uid && c.by === S.me.name)) return 0; return new Date(c.at).getTime() + d * 864e5 - Date.now(); };
const canEditChq = c => !c.pending && chqEditLeft(c) > 0 && moduleCan("cheque", "edit", true);
const leftTxt = ms => { const h = Math.floor(ms / 36e5); return h >= 24 ? Math.floor(h / 24) + (LANG === "en" ? "d " : " দিন ") + (h % 24) + (LANG === "en" ? "h" : " ঘণ্টা") : Math.max(1, h) + (LANG === "en" ? "h" : " ঘণ্টা"); };
async function showPhoto(el, c) {
  if (!c.photo) return; el.innerHTML = `<div class="skel" style="height:120px"></div>`;
  try { const u = await API.photoUrl(c.photo); el.innerHTML = `<a href="${esc(u)}" target="_blank" rel="noopener" class="chq-ph"><img src="${esc(u)}" alt="cheque"></a>`; }
  catch (e) { el.innerHTML = `<div class="mut sm">${bi("ছবি লোড হয়নি: ", "Photo failed to load: ")}${esc(e.message || e)}</div>`; }
}
/* v6.43 — admin: rename / delete cheque purposes (staff can only add) */
function purposeManage(onChange) {
  const en = LANG === "en";
  const used = p => (S.cheques || []).filter(c => pKey(c.purpose) === pKey(p)).length;
  const save = () => { try { if (!DEMO) localStorage.setItem("nb_purp_v2", JSON.stringify(PURP_X)); } catch (e) { } };
  modal(`<h2>⚙ ${en ? "Cheque purposes" : "চেকের খাত (Purpose)"}</h2>
    <div class="mut xs" style="margin-bottom:10px">${en ? "Renaming also updates old cheques. Deleting only removes it from the list — old cheques keep their purpose. Names starting with Cash / Own / Cancel / Blank / Supplier trigger special handling." : "নাম বদলালে পুরনো চেকের খাতও বদলে যায়। মুছলে শুধু তালিকা থেকে সরে — পুরনো চেকে খাত লেখাই থাকে। Cash / Own / Cancel / Blank / Supplier দিয়ে শুরু নামে বিশেষ নিয়ম (ক্যাশ-টেকার, To A/C, বাতিল) কাজ করে।"}</div>
    <div class="pm-list">${allPurposes().map((p, i) => `<div class="pm-row"><div class="pm-n"><b>${esc(p)}</b><span class="mut xs">${used(p)} ${en ? "cheques" : "টি চেক"}</span></div><button class="btn sm ghost" data-pe="${i}" title="${en ? "Rename" : "নাম বদলান"}">${ico("edit")}</button><button class="btn sm ghost" data-pd="${i}" title="${en ? "Delete" : "মুছুন"}">${ico("trash")}</button></div>`).join("") || `<div class="mut">${en ? "No purposes" : "কোনো খাত নেই"}</div>`}</div>
    <div class="modal-actions"><button class="btn pri" id="pm-x" type="button">${en ? "Done" : "হয়েছে"}</button></div>`, (root, close) => {
    const list = allPurposes();
    $("#pm-x", root).onclick = () => { close(); onChange && onChange(); };
    $$("[data-pe]", root).forEach(b => b.onclick = () => { const old = list[+b.dataset.pe];
      askText(en ? "Rename purpose" : "খাতের নাম বদলান", en ? "New name" : "নতুন নাম", old, async n => {
        if (n === old) return;
        if (allPurposes(true).some(x => x !== old && x.split(" (")[0].trim().toLowerCase() === n.split(" (")[0].trim().toLowerCase())) throw new Error(en ? "This purpose already exists" : "এই খাত আগেই আছে");
        const k = await API.purposeRename(old, n); PURP_X = allPurposes().map(x => x === old ? n : x); save();
        (S.cheques || []).forEach(c => { if (c.purpose === old) c.purpose = n; }); saveCache(); toast(en ? `✔ Renamed${k ? " · " + k + " cheques updated" : ""}` : `✔ নাম বদলেছে${k ? " · " + k + "টি চেক আপডেট" : ""}`);
        setTimeout(() => purposeManage(onChange), 0);
      }); });
    $$("[data-pd]", root).forEach(b => b.onclick = async () => { const nm = list[+b.dataset.pd], u = used(nm);
      if (!ask(en ? `Delete purpose "${nm}"?${u ? `\n${u} existing cheques keep this purpose.` : ""}` : `"${nm}" খাতটি তালিকা থেকে মুছবেন?${u ? `\nপুরনো ${u}টি চেকে এই খাত লেখাই থাকবে।` : ""}`)) return;
      try { await API.purposeDelete(nm); PURP_X = allPurposes().filter(x => x !== nm); save(); toast(en ? "✔ Deleted" : "✔ মোছা হয়েছে"); purposeManage(onChange); } catch (e) { toast(userErr(e), "err"); } });
  });
}
/* ---------- v6.45: OCR (assistive) — Tesseract.js, runs fully in the browser ---------- */
let OCRW = null;
async function ocrCheque(blob, onProg) {
  if (!OCRW) { await loadScript("vendor/ocr/tesseract.min.js"); OCRW = await Tesseract.createWorker("eng", 1, { workerPath: "vendor/ocr/worker.min.js", corePath: "vendor/ocr/core", langPath: "vendor/ocr/lang", gzip: true, workerBlobURL: false, logger: m => { if (m.status === "recognizing text" && onProg) onProg(m.progress); } }); }
  const { data } = await OCRW.recognize(blob); const text = data.text || "";
  const nos = [...new Set((text.replace(/[\s-]/g, " ").match(/\b\d{6,8}\b/g) || []))].slice(0, 6);
  const amts = [...new Set((text.match(/\b\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?\b|\b\d{4,9}(?:\.\d{1,2})?\b/g) || []).map(x => x.replace(/,/g, "")).filter(x => !nos.includes(x) && +x >= 100))].slice(0, 6);
  return { text, nos, amts };
}
async function runOcr(st, box, onNo, onAmt) {
  if (!st.photo) return; box.innerHTML = `<span class="mut xs">🔍 ${bi("পড়া হচ্ছে… (প্রথমবার ~১০ MB ডাউনলোড হতে পারে)", "Reading… (first run downloads ~10 MB)")}</span>`;
  try { const r = await ocrCheque(st.photo, p => { box.firstChild.textContent = `🔍 ${Math.round(p * 100)}%`; });
    const chip = (t, k) => `<span class="chip" data-o="${k}" data-v="${esc(t)}">${k === "n" ? "#" : "৳"} ${esc(k === "a" ? money(+t) : t)}</span>`;
    box.innerHTML = r.nos.length || r.amts.length ? `<div class="mut xs">${bi("সাজেশন — ট্যাপ করে বসান, তারপর নিজে মিলিয়ে নিন:", "Suggestions — tap to fill, then verify yourself:")}</div><div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap">${r.nos.map(x => chip(x, "n")).join("")}${r.amts.map(x => chip(x, "a")).join("")}</div>` : `<span class="mut xs">${bi("ছবি থেকে কিছু পড়া যায়নি — স্পষ্ট ছবি দিয়ে চেষ্টা করুন", "Nothing readable — try a clearer photo")}</span>`;
    $$("[data-o]", box).forEach(c => c.onclick = () => (c.dataset.o === "n" ? onNo : onAmt)(c.dataset.v));
  } catch (e) { box.innerHTML = `<span class="rd xs">OCR: ${esc(e.message || e)}</span>`; }
}
function photoPicker(root, st, ids, onChange) {
  const inp = $("#" + ids.inp, root), img = $("#" + ids.img, root), x = $("#" + ids.x, root);
  const onPick = async function () { const f0 = this.files[0]; this.value = ""; if (!f0) return; const f = await pickImage(f0, { title: LANG === "en" ? "Crop cheque photo" : "চেকের ছবি ক্রপ", aspect: null }, this); if (!f) return; try { st.photo = await compressImage(f); img.src = URL.createObjectURL(st.photo); img.classList.remove("hide"); x.classList.remove("hide"); onChange && onChange(); } catch (e) { toast(e.message, "err"); } this.value = ""; };
  inp.onchange = onPick; const cam = ids.cam && $("#" + ids.cam, root); if (cam) cam.onchange = onPick;
  x.onclick = e => { e.preventDefault(); st.photo = null; img.classList.add("hide"); x.classList.add("hide"); img.removeAttribute("src"); onChange && onChange(); };
  return () => x.onclick(new Event("click"));
}
function addPhotoModal(c, after) {
  const st = { photo: null };
  modal(`<h2>📷 চেকের ছবি · ${esc(acLabel(c.code))} · ${c.no}</h2><div class="photo-in"><label class="btn" for="p-in-c">${ico("cam")} ছবি তুলুন</label><label class="btn" for="p-in">${ico("img")} গ্যালারি</label><input type="file" id="p-in-c" accept="image/*" capture="environment" hidden><input type="file" id="p-in" accept="image/*" hidden><img id="p-img" class="hide"><button class="btn sm ghost hide" id="p-x">✕</button></div>
   <div class="modal-actions"><button class="btn pri" id="p-ok">${ico("save")} সেভ</button><button class="btn" id="p-c">বাতিল</button></div>`, (root, close) => {
    photoPicker(root, st, { inp: "p-in", cam: "p-in-c", img: "p-img", x: "p-x" }); $("#p-c", root).onclick = close;
    $("#p-ok", root).onclick = async () => {
      if (!st.photo) return toast("ছবি বাছুন", "err"); const b = $("#p-ok", root); b.disabled = true;
      try { const p = photoPath(c.id, c.code, c.no, c.date); await API.uploadPhoto(p, st.photo); await API.setPhoto(c.id, p); c.photo = p; saveCache(); close(); toast("✔ ছবি সেভ হয়েছে"); after && after(); }
      catch (e) { toast("ছবি সেভ হয়নি: " + (/edit_window_closed/.test(e.message || "") ? userErr(e) : (e.message || e)), "err"); b.disabled = false; }
    };
  });
}

/* ---------- reminders ---------- */
const REPEATS = { none: "একবার", hourly: "প্রতি ঘণ্টা", daily: "প্রতিদিন", weekly: "প্রতি সপ্তাহ", monthly: "প্রতি মাস" };
const FOR_ROLE = { me: "শুধু আমি", all: "সবাই", admin: "শুধু Admin" };
const remDue = r => new Date(r.snooze_until || r.due_at);
const dueList = () => (S.reminders || []).filter(r => !r.done && remDue(r) <= new Date());
const localDT = d => { const x = new Date(d); return [iso(x), `${pad(x.getHours())}:${pad(x.getMinutes())}`]; };
function nextOcc(r) {
  const d = new Date(r.due_at), now = Date.now();
  const step = () => { if (r.repeat === "hourly") d.setHours(d.getHours() + 1); else if (r.repeat === "daily") d.setDate(d.getDate() + 1); else if (r.repeat === "weekly") d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1); };
  let i = 0; do step(); while (d.getTime() <= now && ++i < 100000); return d.toISOString();
}
function relTime(d) {
  const m = Math.round((new Date(d) - Date.now()) / 6e4), a = Math.abs(m);
  if (LANG === "en") { const e = a < 60 ? `${a} min` : a < 1440 ? `${Math.round(a / 60)} h` : `${Math.round(a / 1440)} day${Math.round(a / 1440) === 1 ? "" : "s"}`; return m < 0 ? `${e} ago` : m === 0 ? "now" : `in ${e}`; }
  const s = a < 60 ? `${a} ${bi("মিনিট", "min")}` : a < 1440 ? `${Math.round(a / 60)} ${bi("ঘণ্টা", "h")}` : `${Math.round(a / 1440)} ${bi("দিন", "days")}`;
  return m < 0 ? `${s} আগে` : m === 0 ? "এখন" : `${s} পরে`;
}
function sysAlerts() {
  const o = [], t = today(), h = new Date().getHours();
  if (S.me.role !== "boss") {
    if (!isFri(t) && h >= (CFG.CLOSING_REMIND_HOUR ?? 17) && (!S.lastBal || S.lastBal < t)) o.push({ id: "closing-" + t, k: "rd", ic: "bank", t: "আজকের দৈনিক ক্লোজিং এখনো সেভ হয়নি", go: "#/closing", notify: true });
    if (!isFri(t) && h >= (CFG.CASH_REMIND_HOUR ?? 19) && S.lastCash !== t && S.lastBook !== t && !S.cashOff) o.push({ id: "cash-" + t, k: "rd", ic: "wallet", t: bi("আজকের ক্যাশ খাতা এখনো সেভ হয়নি", "Today's Cash Book is not saved yet"), go: "#/cash", notify: true });
    if (S.lastBal) { const g = workGap(S.lastBal, t); if (g > 0) o.push({ k: "am", ic: "bank", t: LANG === "en" ? `${g} working day${g > 1 ? "s" : ""} of closing pending (last saved: ${dmy(S.lastBal)})` : `${g} কর্মদিবসের ক্লোজিং বাকি (শেষ সেভ: ${dmy(S.lastBal)})`, go: "#/closing" }); }
    const dd = Draft.localDates().filter(d => !S.lastBal || d > S.lastBal); if (dd.length) o.push({ k: "vi", ic: "edit", t: `ড্রাফট আছে, ফাইনাল সেভ বাকি: ${dd.map(dmy).join(", ")}`, go: "#/closing" });
    if (!DEMO && Outbox.count()) o.push({ k: "am", ic: "clock", t: `${Outbox.count()}টি অফলাইন এন্ট্রি সিঙ্ক বাকি`, go: "" });
    if (!DEMO && Outbox.deadCount()) o.push({ k: "rd", ic: "alert", t: bi(`${Outbox.deadCount()}টি অফলাইন এন্ট্রি সার্ভার নেয়নি — সেটিংস-এ দেখুন`, `${Outbox.deadCount()} offline ${Outbox.deadCount() === 1 ? "entry was" : "entries were"} rejected by the server — see Settings`), go: "#/settings" });
  }
  const rq = S.me.role === "admin" && !S.viewAs && S.regReq || []; if (rq.length) o.push({ id: "reg-" + rq.at(-1).id, k: "vi", ic: "users", t: bi(`${rq.length}টি নিবন্ধনের অনুরোধ অনুমোদনের অপেক্ষায়`, `${rq.length} registration request${rq.length > 1 ? "s" : ""} waiting for approval`), go: "#/admin?tab=usr", notify: true });
  const old = pendingOld(); if (old.length) o.push({ k: "am", ic: "clock", t: bi(`${old.length}টি চেক ${CFG.PENDING_ALERT_DAYS ?? 3} দিনের বেশি Pending`, `${old.length} cheques pending for more than ${CFG.PENDING_ALERT_DAYS ?? 3} days`), go: "#/status" });
  const miss = allMissing(); if (miss.length) o.push({ k: "am", ic: "book", t: bi(`মিসিং চেক পাতা আছে: ${miss.slice(0, 3).map(x => x.b.code).join(", ")}`, `Missing cheque leaves: ${miss.slice(0, 3).map(x => x.b.code).join(", ")}`), go: "#/books" });
  const om = openMarks(); if (om.length) o.push({ k: "am", ic: "book", t: bi(`${om.length}টি পাতা (মুড়ি ফাঁকা/হারানো) খুঁজে নিষ্পত্তি বাকি`, `${om.length} leaf(s) (blank stub / lost) still to be traced`), go: "#/books", pre: "leaves" });
  return o;
}
function updateBell() {
  const b = $("#bell"); if (!b || !S.me) return; const n = dueList().length, sys = sysAlerts();
  const bb = $(".bb", b); bb.textContent = n || ""; bb.className = "bb" + (n ? " on" : sys.length ? " dot" : "");
  b.title = bi(`${n}টি রিমাইন্ডার সময় হয়েছে · ${sys.length}টি সতর্কতা`, `${n} reminder(s) due · ${sys.length} alert(s)`);
}
function beep() { try { const C = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.22].forEach(t0 => { const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 880; o.connect(g); g.connect(C.destination); g.gain.setValueAtTime(0.0001, C.currentTime + t0); g.gain.exponentialRampToValueAtTime(0.25, C.currentTime + t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, C.currentTime + t0 + 0.18); o.start(C.currentTime + t0); o.stop(C.currentTime + t0 + 0.2); }); setTimeout(() => { try { C.close(); } catch { } }, 600); } catch { } }
async function sysNotify(title, body, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const opt = { body: body || "", icon: "assets/icons/nabiad-n-192.png", badge: "assets/icons/badge-96.png", tag, data: { url: "#/rem" } };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) return await reg.showNotification(title, opt); new Notification(title, opt); } catch { }
}
const SEEN_KEY = "nabiad_rem_seen";
function remTick() {
  if (!S.me || !$("#bell")) return; updateBell();
  let seen; try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); } catch { seen = {}; }
  const key = r => r.id + "|" + (r.snooze_until || r.due_at);
  const due = dueList().filter(r => !seen[key(r)]);
  const sysN = sysAlerts().filter(a => a.notify && !seen[a.id]);
  if (!due.length && !sysN.length) return;
  due.forEach(r => seen[key(r)] = Date.now()); sysN.forEach(a => seen[a.id] = Date.now());
  const cut = Date.now() - 60 * 864e5; for (const k in seen) if (seen[k] < cut) delete seen[k];
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { }
  if (PREFS.sound) beep();
  due.forEach(r => sysNotify("⏰ " + r.title, r.note || "Nabiad রিমাইন্ডার", "rem-" + r.id));
  sysN.forEach(a => sysNotify("⚠ " + a.t, "NABIAD Smart Finance Suite", a.id));
  if (due.length && !$(".mback")) dueModal(due); else if (sysN.length) toast(sysN[0].t, sysN[0].k === "rd" ? "err" : "info");
}
setInterval(remTick, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) remTick(); });
async function remDone(r) {
  const p = r.repeat && r.repeat !== "none" ? { due_at: nextOcc(r), snooze_until: null } : { done: true, done_at: new Date().toISOString(), snooze_until: null };
  await API.updateReminder(r.id, p); Object.assign(r, p); saveCache(); updateBell();
}
async function remSnooze(r, until) { const p = { snooze_until: until.toISOString() }; await API.updateReminder(r.id, p); Object.assign(r, p); saveCache(); updateBell(); }
const tomorrow10 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; };
function snoozeBtns(id) { return `<button class="btn sm" data-sz="${id}|10">১০ মিনিট</button><button class="btn sm" data-sz="${id}|60">১ ঘণ্টা</button><button class="btn sm" data-sz="${id}|tm">কাল ১০টা</button>`; }
function bindRemActions(root, after) {
  $$("[data-dn]", root).forEach(b => b.onclick = async () => { const r = S.reminders.find(x => x.id === b.dataset.dn); b.disabled = true; try { await remDone(r); toast(r.done ? "✔ সম্পন্ন" : `✔ পরের রিমাইন্ডার: ${new Date(r.due_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`); after(); } catch (e) { toast(e.message, "err"); b.disabled = false; } });
  $$("[data-sz]", root).forEach(b => b.onclick = async () => { const [id, m] = b.dataset.sz.split("|"); const r = S.reminders.find(x => x.id === id); try { await remSnooze(r, m === "tm" ? tomorrow10() : new Date(Date.now() + +m * 6e4)); toast("⏰ পরে মনে করিয়ে দেবে"); after(); } catch (e) { toast(e.message, "err"); } });
  $$("[data-oc]", root).forEach(b => b.onclick = () => { const c = S.cheques.find(x => x.id === b.dataset.oc); if (c) chequeModal(c, () => { }); else toast("চেক পাওয়া যায়নি", "err"); });
}
function dueModal(due) {
  modal(`<h2>⏰ রিমাইন্ডার <span class="tag">${due.length}</span></h2><div class="rem-list">${due.map(r => `<div class="rem due"><div class="rt"><b>${esc(r.title)}</b>${r.note ? `<div class="mut sm">${esc(r.note)}</div>` : ""}<div class="mut sm">${new Date(remDue(r)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · ${REPEATS[r.repeat] || ""}</div></div>
   <div class="ra"><button class="btn ok sm" data-dn="${r.id}">✓ সম্পন্ন</button>${snoozeBtns(r.id)}${r.cheque_id ? `<button class="btn sm" data-oc="${r.cheque_id}">চেক</button>` : ""}</div></div>`).join("")}</div>
   <div class="modal-actions"><a class="btn" href="#/rem" id="dm-all">সব রিমাইন্ডার</a><button class="btn" id="dm-x">বন্ধ</button></div>`, (root, close) => {
    $("#dm-x", root).onclick = close; $("#dm-all", root).onclick = close;
    bindRemActions(root, () => { const left = dueList(); if (!left.length) close(); else { close(); dueModal(left); } if (CUR === "rem") route(); });
  });
}
function icsFile(r) {
  const z = d => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const e = s => String(s || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const rr = { hourly: "HOURLY", daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY" }[r.repeat];
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nabiad//Reminder//BN", "BEGIN:VEVENT", `UID:${r.id}@nabiad`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(remDue(r))}`, `DTEND:${z(remDue(r).getTime() + 15 * 6e4)}`, `SUMMARY:${e(r.title)}`, `DESCRIPTION:${e((r.note || "") + "\nNABIAD Smart Finance Suite")}`, rr ? `RRULE:FREQ=${rr}` : "", "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", `DESCRIPTION:${e(r.title)}`, "END:VALARM", "END:VEVENT", "END:VCALENDAR"].filter(Boolean);
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([L.join("\r\n")], { type: "text/calendar" })); a.download = `reminder_${norm(r.title).slice(0, 20) || "nabiad"}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const remErrMsg = e => /relation|does not exist|schema cache|not find/i.test(e?.message || "") ? "রিমাইন্ডার টেবিল নেই — Supabase-এ schema_v2.sql চালাতে হবে" : (e?.message || String(e));

/* ---------- audit log ---------- */
const AU_T = { cheques: "চেক", cheque_status: "স্ট্যাটাস", balances: "ব্যালেন্স", accounts: "অ্যাকাউন্ট", books: "চেক বই", profiles: "ব্যবহারকারী", users: "ব্যবহারকারী" };
const AU_A = { insert: ["যোগ", "gr"], update: ["বদল", "am"], delete: ["মুছে ফেলা", "rd"] };
const AU_F = { chq_date: "তারিখ", code: "A/C", chq_no: "চেক নং", amount: "টাকা", purpose: "খাত", cash_taker: "কে তুলেছে", party: "পার্টি", to_ac: "To A/C", remarks: "মন্তব্য", new_status: "স্ট্যাটাস", status_date: "স্ট্যাটাস তারিখ", total: "ক্লোজিং", block: "Block", remark: "মন্তব্য", other_debit: "অন্য খরচ", other_deposit: "অন্য জমা", photo: "ছবি", holder: "হোল্ডার", bank: "ব্যাংক", acno: "A/C নং", status: "Status", role: "Role", active: "সক্রিয়", name: "নাম" };
const AU_SKIP = new Set(["created_at", "user_id", "id", "updated_at", "entered_by", "cheque_id"]);
const AU_IDENTIFIERS = new Set(["chq_no", "acno", "leaf_no", "routing", "first_leaf", "last_leaf", "track_from", "phone", "ref"]);
const auV = (value, key) => value == null || value === "" ? "—" : typeof value === "object" ? JSON.stringify(value) :
  typeof value === "number" && !AU_IDENTIFIERS.has(key) ? money(value) : String(value);

/* =================== v6: API extensions =================== */
Object.assign(SbAPI, {
  async balancesRange(from, to, { preserveMissing = false } = {}) {
    const out = await fetchPaged(balRangeQ(from, to));
    return out.map(r => ({ date: r.date, code: r.code, total: preserveMissing && r.total == null ? null : Number(r.total) || 0, block: Number(r.block) || 0 }));
  },
  async cashOn(d) { const { data, error } = await sb.from("cash_records").select("*").eq("date", d).maybeSingle(); if (error) throw error; return data; },
  async cashPrev(d) { const { data, error } = await sb.from("cash_records").select("*").lt("date", d).eq("status", "final").order("date", { ascending: false }).limit(1); if (error) throw error; return data?.[0] || null; },
  async cashSave(row) { const { error } = await sb.from("cash_records").upsert({ ...row, entered_by: S.me.name, updated_at: new Date().toISOString() }); dropCache("rc:"); dropCache("cash"); if (error) throw error; },
  async cashRange(from, to) { const { data, error } = await sb.from("cash_records").select("*").gte("date", from).lte("date", to).order("date").limit(3000); if (error) throw error; return data; },
  async lastCashDate() { const { data, error } = await sb.from("cash_records").select("date").eq("status", "final").order("date", { ascending: false }).limit(1); if (error) throw error; return data?.[0]?.date || null; },
  async cbOn(d) { const { data, error } = await sb.from("cashbook_days").select("*").eq("date", d).maybeSingle(); if (error) throw error; return data; },
  async cbPrev(d) { const { data, error } = await sb.from("cashbook_days").select("*").lt("date", d).eq("status", "final").order("date", { ascending: false }).limit(1); if (error) throw error; return data?.[0] || null; },
  async cbSave(row) { const { error } = await sb.from("cashbook_days").upsert({ ...row, entered_by: S.me.name, updated_at: new Date().toISOString() }); dropCache("rc:"); dropCache("cash"); if (error) throw error; },
  async cbRange(from, to) { const { data, error } = await sb.from("cashbook_days").select("*").gte("date", from).lte("date", to).order("date").limit(3000); if (error) throw error; return data; },
  async lastBookDate() { const { data, error } = await sb.from("cashbook_days").select("date").eq("status", "final").order("date", { ascending: false }).limit(1); if (error) throw error; return data?.[0]?.date || null; },
  async backups() { const { data, error } = await sb.from("backups").select("id,at,kind,size_rows").order("at", { ascending: false }).limit(60); if (error) throw error; return data; },
  async offsiteRuns() { const { data, error } = await sb.from("offsite_backup_runs").select("id,kind,ok,stamp,bytes,detail,at").order("at", { ascending: false }).limit(60); if (error) { if (tallySchemaMissing(error)) return null; throw error; } return data; },
  async backupData(id) { const { data, error } = await sb.from("backups").select("data").eq("id", id).single(); if (error) throw error; return data.data; },
  async restoreSnapshot(id, apply = false, tables = null) {
    const { data, error } = await sb.rpc("nabiad_restore_snapshot", {p_backup_id: id, p_apply: apply, p_tables: tables});
    if (error) throw error;
    return data;
  },
  async restoreUploadedBackup(backup, apply = false, tables = null) {
    const { data, error } = await sb.rpc("nabiad_restore_uploaded_backup", {p_data: backup, p_apply: apply, p_tables: tables});
    if (error) throw error;
    return data;
  },
  async backupNow() { const { data, error } = await sb.rpc("make_backup", { k: "manual" }); if (error) throw error; return data; },
  async setMyName(n) { const { error } = await sb.rpc("set_my_name", { n }); if (error) throw error; },
  async changePassword(p) { const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error; },
  async signOutOthers() { const { error } = await sb.auth.signOut({ scope: "others" }); if (error) throw error; },
  async dumpAll() { const o = {}; for (const [t, order] of Object.entries(BACKUP_TABLES)) { try { o[t] = await fetchAll(t, order); } catch (e) { o[t] = { error: e.message }; } } return o; }
});
Object.assign(DemoAPI, {
  async balancesRange(from, to, { preserveMissing = false } = {}) { const h = await this.hist(), out = []; for (const [d, m] of h) if (d >= from && d <= to) for (const c in m) out.push({ date: d, code: c, total: preserveMissing && m[c].total == null ? null : Number(m[c].total) || 0, block: Number(m[c].block) || 0 }); return out.sort((a, b) => a.date.localeCompare(b.date)); },
  async cashOn(d) { return (demoStore.cash ||= {})[d] || null; },
  async cashPrev(d) { const c = demoStore.cash ||= {}; const k = Object.keys(c).filter(x => x < d && c[x].status === "final").sort().pop(); return k ? c[k] : null; },
  async cashSave(row) { const c = demoStore.cash ||= {}; if (c[row.date]) this.aud("cash_records", "update", row.date, c[row.date], row); c[row.date] = { ...row, entered_by: S.me.name, updated_at: new Date().toISOString() }; this.save(); },
  async cashRange(from, to) { const c = demoStore.cash ||= {}; return Object.values(c).filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date)); },
  async lastCashDate() { const c = demoStore.cash ||= {}; return Object.keys(c).filter(k => c[k].status === "final").sort().pop() || null; },
  async cbOn(d) { return (demoStore.cb ||= {})[d] || null; },
  async cbPrev(d) { const c = demoStore.cb ||= {}; const k = Object.keys(c).filter(x => x < d && c[x].status === "final").sort().pop(); return k ? c[k] : null; },
  async cbSave(row) { const c = demoStore.cb ||= {}; if (c[row.date]) this.aud("cashbook_days", "update", row.date, c[row.date], row); c[row.date] = { ...row, entered_by: S.me.name, updated_at: new Date().toISOString() }; this.save(); },
  async cbRange(from, to) { const c = demoStore.cb ||= {}; return Object.values(c).filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date)); },
  async lastBookDate() { const c = demoStore.cb ||= {}; return Object.keys(c).filter(k => c[k].status === "final").sort().pop() || null; },
  async backups() { return (demoStore.backups ||= []).map(({ data, ...b }) => b); },
  async offsiteRuns() { return []; },
  async backupData(id) { return (demoStore.backups || []).find(b => b.id === id)?.data; },
  async backupNow() { const b = { id: Date.now(), at: new Date().toISOString(), kind: "manual", size_rows: demoStore.cheques.length, data: { cheques: demoStore.cheques, cash: demoStore.cash } }; (demoStore.backups ||= []).unshift(b); this.save(); return b.id; },
  async setMyName(n) { S.me.name = n; sessionStorage.setItem("nabiad_demo_user", JSON.stringify(S.me)); },
  async changePassword() { }, async signOutOthers() { },
  async dumpAll() { return { ...demoStore, photos: undefined }; }
});

/* =================== v6: per-device settings =================== */
const PREF_KEY = "nabiad_prefs";
const PREF_DEF = { start: "dash", font: "normal", compact: false, reduceMotion: false, sound: true, closingHour: CFG.CLOSING_REMIND_HOUR ?? 17, cashHour: 19, skipFri: CFG.SKIP_FRIDAY !== false, pendDays: CFG.PENDING_ALERT_DAYS ?? 3 };
let PREFS = (() => { try { return { ...PREF_DEF, ...JSON.parse(localStorage.getItem(PREF_KEY) || "{}") }; } catch { return { ...PREF_DEF }; } })();
function applyPrefs() {
  CFG.CLOSING_REMIND_HOUR = +PREFS.closingHour; CFG.CASH_REMIND_HOUR = +PREFS.cashHour; CFG.SKIP_FRIDAY = !!PREFS.skipFri; CFG.PENDING_ALERT_DAYS = +PREFS.pendDays;
  document.documentElement.dataset.font = PREFS.font; document.documentElement.classList.toggle("compact", !!PREFS.compact);
  document.documentElement.dataset.reducedMotion = PREFS.reduceMotion ? "true" : "false";
  window.dispatchEvent(new CustomEvent("nabiad:motion-change", { detail: { reduced: !!PREFS.reduceMotion } }));
}
function savePrefs(p) { PREFS = { ...PREFS, ...p }; try { localStorage.setItem(PREF_KEY, JSON.stringify(PREFS)); } catch { } applyPrefs(); }
applyPrefs();

/* =================== v6: small chart helpers =================== */
const DCACHE = {}, DFLY = new Map();
async function cached(key, ttl, fn) {
  const c = DCACHE[key]; if (c && Date.now() - c.t < ttl) { c.u = Date.now(); return c.v; }
  if (DFLY.has(key)) return DFLY.get(key);
  const p = Promise.resolve().then(fn).then(v => { DCACHE[key] = { t: Date.now(), u: Date.now(), v, fn }; return v; }).finally(() => DFLY.delete(key));
  DFLY.set(key, p); return p;
}
/* v6.253 (speed): Tally figures (Group BI, P&L, reconcile) change only when the Bridge syncs, and their RPCs take 1-1.5 s.
   Keep a good answer for 5 minutes so going back to the Dashboard or P&L is instant; errors are never kept. */
const TALLY_TTL = 300000;
const tallyCached = (key, call, ttl = TALLY_TTL) => cached(key, ttl, async () => { const r = await call(); if (r?.error) throw r.error; return r; });   // an open page renews these when Tally changes: tally-live.js
const dropCache = p => { Object.keys(DCACHE).forEach(k => k.startsWith(p) && delete DCACHE[k]); for (const k of DFLY.keys()) if (k.startsWith(p)) DFLY.delete(k); };
function spark(vals, color = "#2e6f95", h = 64) {
  if (vals.length < 2) return `<div class="mut sm" style="padding:18px 0">ট্রেন্ড দেখাতে আরও ডাটা লাগবে</div>`;
  const w = 300, mx = Math.max(...vals), mn = Math.min(...vals), rg = mx - mn || 1;
  const p = vals.map((v, i) => [i / (vals.length - 1) * w, h - 5 - (v - mn) / rg * (h - 10)]), d = p.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1)).join("");
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="spark" style="height:${h}px"><path d="${d}L${w},${h}L0,${h}Z" fill="${color}" opacity=".13"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle cx="${p[p.length - 1][0]}" cy="${p[p.length - 1][1]}" r="3.5" fill="${color}"/></svg>`;
}
/* Debit is red and credit green everywhere: screen, PDF, print and Excel (exportXlsx). A credit is always "1,234 Cr" in green after a space;
   crore is joined to its number and never green for that reason: 1.23Cr */
const drH = t => t ? `<span class="m-dr">${t}</span>` : "", crH = t => t ? `<span class="m-cr">${t}</span>` : "";
/* short money and percent for the whole app, bars included: always two decimals with the unit on the number: 0.00% · 0.00L · 0.00Cr. Under one lakh the full amount */
const barVal = (n, pc) => { if (n === null || n === undefined || isNaN(n)) return ""; const a = Math.abs(n), cr = a >= 9999500, l = a >= 99999.5, t = pc ? a.toFixed(2) : cr ? (a / 1e7).toFixed(2) : l ? (a / 1e5).toFixed(2) : money0(a);
  return (n < 0 && t !== "0" && t !== "0.00" ? "−" : "") + t + (pc ? "%" : cr ? "Cr" : l ? "L" : ""); };
/* month or day bars. cols: { l: label, v: main value, w: second value, t: tooltip, at: extra attributes }; null = no bar.
   o: { lab: name for screen readers, pc: percent, c: [class of main, class of second], btn: columns are buttons }.
   Wide: upright bars, main value on top, second under the label. Narrow (phone): one line per month, the value at the end of its bar */
function barChart(cols, o = {}) {
  const has = x => x !== null && x !== undefined && !isNaN(x), all = cols.flatMap(c => [c.v, c.w]).filter(has).map(x => Math.abs(x)), mx = Math.max(1e-9, ...all), h = x => has(x) ? Math.max(.012, Math.abs(x) / mx).toFixed(4) : 0;
  const [ca, cb] = o.c || ["a", "b"], two = cols.some(c => has(c.w)), T = o.btn ? "button" : "div";
  const one = (x, c, tag, top) => has(x) ? `<i class="${c}${x < 0 ? " neg" : ""}" style="--h:${h(x)}"></i><${tag} class="bv num ${c}${x < 0 ? " neg" : ""}" style="--h:${h(x)};--t:${top}">${barVal(x, o.pc)}</${tag}>` : "";
  return `<div class="bvw"><div class="pl-bars${two ? " two" : ""}" role="${o.btn ? "group" : "img"}" aria-label="${esc(o.lab || "")}">${cols.map(c => `<${T}${o.btn ? ` type="button"` : ""} class="pl-bc" title="${esc(c.t || "")}"${c.at || ""}>${one(c.v, ca, "b", Math.max(h(c.v), h(c.w)))}${one(c.w, cb, "em", 0)}<small>${c.l}</small></${T}>`).join("")}</div></div>`;
}
/* two bars a day */
function bars2(rows, names = ["Receipt", "Payment"]) {
  if (!rows.length) return `<div class="mut sm" style="padding:18px 0">এই সময়ে কোনো রেকর্ড নেই</div>`;
  const cols = rows.map(r => ({ l: r.l.slice(0, 2), v: r.a, w: r.b, t: `${r.l} · ${names[0]} ${money0(r.a)} · ${names[1]} ${money0(r.b)}` }));
  return barChart(cols, { c: ["g", "r"], lab: cols.map(c => c.t).join("; ") }) + `<div class="lgd"><span><i style="background:var(--gr)"></i>${names[0]}</span><span><i style="background:var(--rd)"></i>${names[1]}</span></div>`;
}
const delta = (a, b) => { if (b == null || a == null) return ""; const d = a - b; if (Math.abs(d) < 1) return `<span class="dl0">— আগের মতো</span>`; return `<span class="${d > 0 ? "dlu" : "dld"}">${d > 0 ? "▲" : "▼"} ${money0(Math.abs(d))}</span>`; };
function balSeries(rows) {
  const am = accMap(), by = new Map();
  rows.forEach(r => { const a = am[r.code]; if (!a || !a.daily) return; const o = by.get(r.date) || { date: r.date, t: 0, b: 0, n: 0 }; o.t += r.total; o.b += r.block; o.n++; by.set(r.date, o); });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/* =================== v6: dashboard =================== */
const greet = () => { const h = new Date().getHours(); return h < 12 ? "শুভ সকাল" : h < 17 ? "শুভ দুপুর" : "শুভ সন্ধ্যা"; };
/* ---- dashboard helpers (v6.31) ---- */
/* two lines on ONE scale + touch/hover tooltip */
function dashLine(el, rows) {
  if (rows.length < 2) { el.innerHTML = `<div class="mut sm" style="padding:22px 0">ট্রেন্ড দেখাতে আরও ডাটা লাগবে</div>`; return; }
  const w = 300, h = 110, all = rows.flatMap(r => [r.t, r.u]), mx = Math.max(...all), mn = Math.min(...all, 0) === 0 && Math.min(...all) > 0 ? Math.min(...all) * 0.92 : Math.min(...all), rg = mx - mn || 1;
  const X = i => i / (rows.length - 1) * w, Y = q => h - 6 - (q - mn) / rg * (h - 14);
  const path = k => rows.map((r, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(r[k]).toFixed(1)).join("");
  el.innerHTML = `<div class="dl-wrap"><div class="dl-tip hide"></div><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="spark dl-svg" style="height:${h}px">
    <path d="${path("t")}L${w},${h}L0,${h}Z" fill="#2e6f95" opacity=".12"/><path d="${path("u")}L${w},${h}L0,${h}Z" fill="#10b981" opacity=".10"/>
    <path d="${path("t")}" fill="none" stroke="#2e6f95" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <path d="${path("u")}" fill="none" stroke="#10b981" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
    <i class="dl-cur hide"></i><i class="dl-dot a hide"></i><i class="dl-dot b hide"></i></div>`;
  const wrap = $(".dl-wrap", el), tip = $(".dl-tip", el), cur = $(".dl-cur", el), da = $(".dl-dot.a", el), db = $(".dl-dot.b", el);
  const show = e => {
    const r0 = wrap.getBoundingClientRect(), px = Math.min(Math.max((e.clientX - r0.left) / r0.width, 0), 1), i = Math.round(px * (rows.length - 1)), r = rows[i], lx = i / (rows.length - 1) * r0.width;
    [tip, cur, da, db].forEach(n => n.classList.remove("hide")); cur.style.left = lx + "px";
    da.style.cssText = `left:${lx}px;top:${Y(r.t) / h * r0.height}px`; db.style.cssText = `left:${lx}px;top:${Y(r.u) / h * r0.height}px`;
    tip.innerHTML = `<b>${dmy(r.date)}</b><span><i style="background:#2e6f95"></i>Total ৳ ${money0(r.t)}</span><span><i style="background:#10b981"></i>Usable ৳ ${money0(r.u)}</span>`;
    tip.style.left = Math.min(Math.max(lx, 78), r0.width - 78) + "px";
  };
  const hide = () => [tip, cur, da, db].forEach(n => n.classList.add("hide"));
  wrap.addEventListener("pointermove", show); wrap.addEventListener("pointerdown", show); wrap.addEventListener("pointerleave", hide);
}
const SEG_C = { Pending: "#f59e0b", Cleared: "#10b981", Bounced: "#ef4444", Stopped: "#a8508f", Cancelled: "#94a3b8" };

/* =================== v6.221 Group Finance (Command Center CC-2): one card per group company from the Tally mirror; Admin + Boss =================== */
/* v6.284: the approved group list. Each pattern must fit exactly one Tally company: the Bridge also syncs a second copy of Cash & Bank
   (same name in capitals) and a second Vulta/Gausia factory, so those two patterns are strict. */
/* every Tally company the Bridge sends: [pattern (fits one Tally company), name, kind, group, count].
   count: 1 = added in the group's combined figures; "new" = added, and its books really start late, so an earlier period is zero, not missing;
   0 = shown on its own only (a closed business, a personal book). Group -1 = never listed: the capitals-only Cash & Bank is the same Tally book as row 0, read twice by the Bridge (v6.289).
   Saved filters keep the row number: add new rows at the end. */
const GRP_CO = [[/^Nabiad-Cash & Bank$/, "NABIAD CASH & BANK", ["কেন্দ্রীয় ট্রেজারি", "Central Treasury"], 0, 1], [/distribution ltd/i, "Distribution Ltd.", ["ডিস্ট্রিবিউশন", "Distribution"], 1, 1], [/niramoy/i, "Niramoy Traders", ["ট্রেডিং ও ডিস্ট্রিবিউশন", "Trading & Distribution"], 1, 1],
  [/chawk/i, "Chawkbazar", ["ট্রেডিং", "Trading"], 1, 1], [/zaman\s*ch/i, "N. Zaman Chem.", ["কেমিক্যাল", "Chemical Business"], 1, 1], [/zaman\s*veg/i, "N. Zaman Veg.", ["বিজনেস ইউনিট", "Business Unit"], 1, 1],
  [/savar/i, "Savar Coil Factory", ["ম্যানুফ্যাকচারিং", "Manufacturing"], 2, 1], [/detergent/i, "Detergent Factory", ["ম্যানুফ্যাকচারিং", "Manufacturing"], 2, 1], [/lalmatia/i, "Lalmatia Depo", ["ডিস্ট্রিবিউশন ডিপো", "Distribution Depot"], 1, 1],
  [/new factory|bhulta/i, "Bhulta Gausia Factory", ["ম্যানুফ্যাকচারিং", "Manufacturing"], 2, 1],
  [/\bcm factory/i, "CM Factory", ["ম্যানুফ্যাকচারিং", "Manufacturing"], 2, 1], [/\brm factory/i, "RM Factory (Bhulta)", ["কাঁচামাল তৈরি", "Raw material processing"], 2, "new"], [/sub-?\s*cont\w*\s+cosmetics/i, "Sub-Contact Cosmetics", ["কসমেটিকস", "Cosmetics"], 2, "new"],
  [/ez trade/i, "EZ Trade Link", ["কাঁচামাল আমদানি", "Raw material import"], 1, "new"],
  [/^NABIAD-CASH & BANK$/, "Cash & Bank (2nd copy)", ["একই বইয়ের কপি", "Copy of the same book"], -1, 0], [/dragon mart/i, "Dragon Mart Dubai", ["পুরনো ব্যবসা", "Earlier business"], 3, 0], [/nz corporation/i, "NZ Corporation", ["পুরনো ব্যবসা", "Earlier business"], 3, 0],
  [/^md\.?\s*nuruzzaman/i, "MD. Nuruzzaman", ["ব্যক্তিগত বই", "Personal book"], 3, 0]];
const grpSeen = i => !!GRP_CO[i] && GRP_CO[i][3] >= 0;   // may this row be shown and picked?
/* the same rule for lists that carry Tally's own names ({ company }) */
const tallyShown = L => (L || []).filter(c => !GRP_CO.some(([re, , , g]) => g < 0 && re.test(c.company)));
const tallyLbl = n => tallyShown([{ company: n }]).length ? tco(n) : `${n} (${bi("একই বই, দুইবার আসা", "same book, sent twice")})`;   // technical Tally tables keep it, but say what it is
const GRP_G = () => [bi("ট্রেজারি", "Treasury"), bi("ট্রেডিং ও ডিস্ট্রিবিউশন", "Trading & distribution"), bi("ফ্যাক্টরি", "Factories"), bi("আলাদা বই (মোটে ধরা হয় না)", "Separate books (not in the totals)")];
/* company picker options in groups; sel = chosen row number */
const grpOpts = sel => GRP_G().map((g, k) => `<optgroup label="${esc(g)}">${GRP_CO.map(([, n, , gi], i) => gi === k ? `<option value="${i}"${String(i) === String(sel) ? " selected" : ""}>${esc(n)}</option>` : "").join("")}</optgroup>`).join("");
/* one company's period (w = cur or cmp) for a combined sum: nothing for a company that is not counted. For a "new" company the time before its
   first entry is zero, not a gap; a period after its last entry stays a gap */
const grpEarly = (i, c, d) => GRP_CO[i][4] === "new" && !!c && !!c.first_vdate && !!d && d < c.first_vdate;
const grpPart = (i, c, w) => { const p = c && c[w]; if (!GRP_CO[i][4] || !p) return null; return p.cov === "full" || !grpEarly(i, c, p.from) ? p : grpEarly(i, c, p.to) ? null : { ...p, cov: "full" }; };
const tkS = n => { if (n === null || n === undefined) return `<span class="mut" title="${bi("Tally mirror-এ এই ধরনের ledger নেই", "No ledger of this kind in the Tally mirror")}">—</span>`; return "৳ " + barVal(n); };
function grpRange(k) {
  const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7), p2 = n => String(n).padStart(2, "0"), last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  if (k === "m") return [t.slice(0, 8) + "01", t];
  if (k === "pm") { const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; return [`${py}-${p2(pm)}-01`, last(py, pm)]; }
  return [`${y}-01-01`, t];
}
function grpDemo(from, to) {
  const ms = []; for (let d = new Date(from.slice(0, 7) + "-01T00:00:00Z"); d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) ms.push(d.toISOString().slice(0, 7));
  const co = [["Nabiad-Cash & Bank", 9, 0], ["Nabiad Distribution Ltd.", 6, 1], ["Niramoy Traders", 5, 0], ["Nabiad-ChawkBazar", 7, 1], ["N.Zaman Ch.", 3, 0], ["N.Zaman Veg.", 2, 0], ["Nabiad Savar Coil Factory", 8, 1], ["Nabiad Detergent Factory", 1, 0], ["Lalmatia Depo", 0.4, 0],
    ["Nabiad New Factory-Vulta, Gausia", 0.1, 0], ["Nabiad CM Factory", 1.4, 0], ["Nabiad-RM Factory-Vulta, Gausia", 0.05, 0], ["Nabiad Sub-Contact Cosmetics", 0.1, 0], ["EZ Trade Link", 0.8, 0], ["NABIAD-CASH & BANK", 3, 0], ["Dragon Mart-Dubai", 0, 0], ["NZ Corporation", 0, 0], ["MD. NURUZZAMAN", 0, 0]];
  return { from, to, refreshed_at: new Date().toISOString(), companies: co.map(([c, w, x], i) => { const months = ms.map((m, j) => { const f = 1 + Math.sin(i + j) * 0.18; return { m, sales: Math.round(w * 3.1e6 * f), purchase: Math.round(w * 2.4e6 * f), expense: Math.round(w * 2.6e5 * (2 - f)) }; });
    const S2 = k => months.reduce((a, r) => a + r[k], 0), e = S2("expense");
    return { company: c, last_vdate: i > 14 ? "2024-03-20" : i === 8 ? "2026-11-24" : to, last_synced_at: new Date(Date.now() - (i === 8 ? 8 * 864e5 : 9 * 36e5)).toISOString(), last_ok_sync: new Date(Date.now() - 9 * 36e5).toISOString(), last_run: new Date(Date.now() - 9 * 36e5).toISOString(), last_run_ok: true, first_vdate: "2023-01-01", vouchers: 1000 * (i + 1), sales: S2("sales"), purchase: S2("purchase"),
      iexp: Math.round(e * (x ? 0.7 : 1)), dexp: 0, xexp: x ? Math.round(e * 0.3) : 0, expense: e, cash_in: Math.round(w * 2e6), cash_out: Math.round(w * 1.9e6), bank_in: i ? null : 4.2e7, bank_out: i ? null : 3.9e7, months,
      top_exp: [["Salary Expenses", 0.42], ["Godown Rent", 0.18], ["Delivery Cost", 0.12], ["Office Exp", 0.08]].map(([h, f], k) => ({ head: h, amt: Math.round(e * f), approx: !!x && k === 1 })) }; }) };
}
async function grpDash(v) {
  const box = $("#d-grp-b", v), seg = $("#d-grp-p", v); if (!box) return;
  let cur = "y";
  const load = async k => {
    cur = k; const [from, to] = grpRange(k); tlSkel(box, `<div class="skel" style="height:220px"></div>`);
    let r; try { r = DEMO ? { data: grpDemo(from, to) } : await tallyCached(`gbi:${from}:${to}`, () => sb.rpc("group_bi", { p_from: from, p_to: to })); } catch (e) { r = { error: e }; }
    if (!box.isConnected) return;
    if (r.error || !r.data) { const miss = r.error && (r.error.code === "PGRST202" || /could not find the function/i.test(r.error.message || "")); box.innerHTML = `<div class="empty">${miss ? bi("Group BI এখনো চালু হয়নি (SQL বাকি)।", "Group BI is not set up yet (SQL pending).") : bi("তথ্য আনা যায়নি।", "Could not load.")}</div>`; return; }
    grpRender(box, r.data);
  };
  $$("[data-p]", seg).forEach(b => b.onclick = () => { $$("[data-p]", seg).forEach(x => x.classList.toggle("on", x === b)); load(b.dataset.p); });
  tlPage(() => load(cur)); load("y");
}
function grpRender(box, d) {
  const hrs = at => at ? (Date.now() - new Date(at)) / 36e5 : Infinity, lv = at => { const x = hrs(at); return x < 26 ? "ok" : x < 72 ? "warn" : "bad"; };
  const rows = GRP_CO.map(([re, name, cat, g, n], i) => ({ i, name, cat, g, n, c: (d.companies || []).find(c => re.test(c.company)) }));
  const extra = (d.companies || []).filter(c => !GRP_CO.some(([re]) => re.test(c.company)));
  const hub = rows[0], units = rows.slice(1), cm = c => c && c.sales != null && c.purchase != null && c.expense != null ? c.sales - c.purchase - c.expense : null;
  const cnt = rows.filter(r => r.n), inTot = cnt.filter(r => r.c).map(r => r.c);   // totals add only the companies marked as counted, so a second copy or an outside company never counts
  const tot = k => { const v = inTot.map(c => c[k]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, x) => a + +x, 0) : null; }, anyX = inTot.some(c => +c.xexp > 0);
  $("#d-grp-s", box.closest(".card")).textContent = `${dmy(d.from)} – ${dmy(d.to)}`;
  const okAt = c => c.last_ok_sync || null;
  const fresh = c => c ? `<span class="grp-f ${okAt(c) ? lv(okAt(c)) : "bad"}"><i aria-hidden="true"></i><span>${bi("শেষ এন্ট্রি", "Last entry")} ${c.last_vdate ? `<em class="${(Date.parse(today()) - Date.parse(c.last_vdate)) / 864e5 > 3 ? "grp-old" : ""}">${dmy(c.last_vdate)}</em>` : "—"} · Sync ${okAt(c) ? relTime(okAt(c)) : bi("নেই", "none")}</span></span>` : "";
  const idle = r => !r.n && r.c && !["sales", "purchase", "expense", "cash_in", "cash_out", "bank_in", "bank_out"].some(k => +r.c[k]);   // an old book with no entry in this period
  const tile = ({ i, name, cat, c, n }) => idle({ n, c }) ? `<button type="button" class="grp-t" data-i="${i}"><span class="grp-tn">${esc(name)}</span><small class="grp-tc">${bi(...cat)}</small><span class="grp-kv" style="grid-column:1/-1"><small>${bi("এই সময়ে কোনো এন্ট্রি নেই", "No entry in this period")}</small></span>${fresh(c)}</button>`
    : c ? `<button type="button" class="grp-t" data-i="${i}"><span class="grp-tn">${esc(name)}</span><small class="grp-tc">${bi(...cat)}</small>
      <span class="grp-kv"><small>${bi("নিট বিক্রি", "Net sales")}</small><b class="num">${tkS(c.sales)}</b></span><span class="grp-kv"><small>${bi("খরচ", "Expense")}${+c.xexp > 0 ? "*" : ""}</small><b class="num">${tkS(c.expense)}</b></span>${fresh(c)}</button>`
    : `<div class="grp-t off"><span class="grp-tn">${esc(name)}</span><small class="grp-tc">${bi(...cat)}</small><span class="grp-pend">${bi("Bridge-এ যোগ বাকি", "Bridge pending")}</span></div>`;
  const hc = hub.c;
  box.innerHTML = `<div class="grp-cap mut sm">${bi("Group-এর company-গুলোর যোগফল (Combined): company-র মধ্যে বিক্রি/ক্রয় বাদ দেওয়া হয়নি, তাই এটা Group-এর আসল বাইরের বিক্রি নয়।", "Combined totals of the group's companies: internal sales/purchases are NOT eliminated, so this is not the group's external sales.")}</div><div class="grp-sum">${[[bi("নিট বিক্রি (Combined)", "Net sales (combined)"), tot("sales")], [bi("ক্রয় (Combined)", "Purchase (combined)"), tot("purchase")], [bi("খরচ (Combined)", "Expense (combined)") + (anyX ? "*" : ""), tot("expense")]].map(([l, n]) => `<div><small>${l}</small><b class="num">${tkS(n)}</b></div>`).join("")}<div><small>${bi("কোম্পানি", "Companies")}</small><b class="num">${inTot.length}/${cnt.length}</b></div></div>
    ${hc ? `<button type="button" class="grp-hub" data-i="0"><span class="grp-hi">${ico("bank")}</span><span class="grp-hn"><b>${esc(hub.name)}</b><small>${bi("কেন্দ্রীয় ফান্ড ও ট্রেজারি", "Central fund & treasury")}</small></span>
      <span class="grp-kv"><small>${bi("ক্যাশ মুভমেন্ট ইন / আউট", "Cash movement in / out")}</small><b class="num">${tkS(hc.cash_in)} / ${tkS(hc.cash_out)}</b></span><span class="grp-kv"><small>${bi("ব্যাংক মুভমেন্ট ইন / আউট", "Bank movement in / out")}</small><b class="num">${tkS(hc.bank_in)} / ${tkS(hc.bank_out)}</b></span>${fresh(hc)}</button>` : tile(hub)}
    <div class="grp-link" aria-hidden="true">↕ Receipt · Payment · Journal</div>
    ${GRP_G().map((g, k) => { const l = units.filter(r => r.g === k); return l.length ? `<h4 class="grp-gh"><span>${g}</span><small class="num">${l.length}</small></h4><div class="grp-grid${k === 3 ? " sep" : ""}">${l.map(tile).join("")}</div>` : ""; }).join("")}
    ${extra.length ? `<p class="mut sm grp-note grp-out">${bi("নতুন company, এখনো তালিকায় বসানো হয়নি (মোটে নেই):", "New companies not placed in the list yet (not in the totals):")} ${extra.map(c => esc(tco(c.company))).join(" · ")}</p>` : ""}
    <p class="mut sm grp-note">${anyX ? bi("* কিছু খরচ কোম্পানির নিজস্ব sub-group-এর নাম দেখে ধরা (আনুমানিক); Bridge-এ group tree এলে হুবহু Tally-র মতো হবে। ", "* Some expense is counted from the company's own sub-group names (approximate); exact once the Bridge sends the group tree. ") : ""}${bi("ইন/আউট মানে এই সময়ের লেনদেন, ব্যালেন্স নয়; ব্যালেন্স, collection, market due আর company-র মধ্যে পাওনা আসবে opening balance ও mapping যাচাইয়ের পরে।", "In/out is movement in the period, not a balance; balances, collection, market due and inter-company dues come after opening balances and mappings are verified.")}</p>`;
  $$("[data-i]", box).forEach(b => b.onclick = () => { const r = rows[+b.dataset.i]; if (r.c) grpModal(r, d, cm(r.c)); });
}
function grpModal(r, d, cm) {
  const c = r.c, ms = c.months || [];
  const bars = ms.length ? `${barChart(ms.map(m => ({ l: m.m.slice(5), v: m.sales, w: m.expense, t: `${m.m}: ${bi("বিক্রি", "Sales")} ${barVal(m.sales)} · ${bi("খরচ", "Expense")} ${barVal(m.expense)}` })), { c: ["s", "e"], lab: bi("মাসভিত্তিক বিক্রি ও খরচ", "Monthly sales and expense") })}
    <div class="lgd"><span><i style="background:var(--pri)"></i>${bi("বিক্রি", "Sales")}</span><span><i style="background:var(--am)"></i>${bi("খরচ", "Expense")}</span></div>` : "";
  const kv = [[bi("নিট বিক্রি (Sales Accounts)", "Net sales (Sales Accounts)"), c.sales], [bi("ক্রয় (Purchase Accounts)", "Purchase (Purchase Accounts)"), c.purchase], [bi("খরচ (Direct + Indirect)", "Expense (Direct + Indirect)"), c.expense], [bi("বিক্রি − ক্রয় − খরচ (stock বাদে, লাভ নয়)", "Sales − purchase − expense (before stock, not profit)"), cm], [bi("ক্যাশ মুভমেন্ট ইন / আউট", "Cash movement in / out"), null, `${tkS(c.cash_in)} / ${tkS(c.cash_out)}`], [bi("ব্যাংক মুভমেন্ট ইন / আউট", "Bank movement in / out"), null, `${tkS(c.bank_in)} / ${tkS(c.bank_out)}`]];
  modal(`<h2>${esc(r.name)} <small class="mut">${bi(...r.cat)}</small></h2>
    <p class="mut sm">${esc(tco(c.company))} · ${dmy(d.from)} – ${dmy(d.to)}${c.last_vdate ? ` · ${bi("শেষ এন্ট্রি", "Last entry")} ${dmy(c.last_vdate)}` : ""}</p>
    <div class="grp-kvs">${kv.map(([l, n, txt]) => `<div><small>${l}</small><b class="num">${txt || (n === null || n === undefined ? tkS(null) : "৳ " + money0(n))}</b></div>`).join("")}</div>
    <div class="grp-meta mut sm">${[[bi("Data আছে", "Coverage"), c.first_vdate ? `${dmy(c.first_vdate)} – ${c.last_vdate ? dmy(c.last_vdate) : "—"}` : "—"], [bi("শেষ সফল sync", "Last successful sync"), c.last_ok_sync ? relTime(c.last_ok_sync) : "—"], [bi("শেষ sync চেষ্টা", "Last sync attempt"), c.last_run ? relTime(c.last_run) + (c.last_run_ok === false ? " · " + bi("ব্যর্থ", "failed") : "") : "—"]].map(([l, x]) => `<span><b>${l}:</b> ${x}</span>`).join("")}</div>
    ${bars}
    <h3 class="grp-h">${bi("বড় খরচের খাত", "Biggest expense heads")}</h3>
    ${(c.top_exp || []).length ? `<div class="mini">${c.top_exp.map(h => `<div class="mi"><span>${esc(h.head)}${h.approx ? " *" : ""}</span><b class="num">৳ ${money0(h.amt)}</b></div>`).join("")}</div>` : `<div class="empty">${bi("খরচ নেই", "No expense")}</div>`}
    <p class="mut sm">${bi("Tally mirror থেকে; বাতিল ও মুছে ফেলা voucher বাদ। শেষ হালনাগাদ:", "From the Tally mirror; cancelled and deleted vouchers left out. Updated:")} ${d.refreshed_at ? relTime(d.refreshed_at) : "—"}</p>
    <div class="modal-actions"><button class="btn" data-x="close">${bi("বন্ধ করুন", "Close")}</button></div>`, (root, close) => { $("[data-x=close]", root).onclick = close; });
}

/* Profit & Loss page: src/pl.js (v6.239) */

async function vDash(v) {
  const t = today(), ym = t.slice(0, 7), boss = S.me.role === "boss", admin = S.me.role === "admin";
  const todayC = S.cheques.filter(c => c.date === t && isLive(c)), pend = S.cheques.filter(c => c.status === "Pending"), old = pendingOld();
  const mon = S.cheques.filter(c => c.date.startsWith(ym) && isLive(c)), due = dueList(), sys = sysAlerts();
  const upcoming = (S.reminders || []).filter(r => !r.done).sort((a, b) => remDue(a) - remDue(b)).slice(0, 5);
  const acts = boss ? [["crep", "img", "ব্যাংক সামারি", "qa1"], ["cashsum", "pulse", "ক্যাশ সামারি", "qa2"], ["reports", "chart", "ব্যাংক বিবরণ", "qa3"], ["dsum", "trend", "কালেকশন সামারি", "qa4"]]
    : [["entry", "plus", "চেক পোস্টিং", "qa1"], ["closing", "bank", "ব্যাংক ক্লোজিং", "qa2"], ["cash", "book", "ক্যাশ খাতা", "qa3"], ["dcol", "coins", "কালেকশন এন্ট্রি", "qa4"]];
  const bankDone = S.lastBal === t, cashDone = S.lastCash === t || S.lastBook === t, workday = !isFri(t);
  /* cheque pipeline (this month) */
  const monAll = S.cheques.filter(c => c.date.startsWith(ym)), stc = {};
  monAll.forEach(c => { (stc[c.status] ||= { n: 0, a: 0 }); stc[c.status].n++; stc[c.status].a += c.amount; });
  const ORD = ["Pending", "Cleared", "Bounced", "Stopped", "Cancelled"], skeys = ORD.filter(k => stc[k]).concat(Object.keys(stc).filter(k => !ORD.includes(k)));
  const clearedPct = (monAll.length ? (stc.Cleared?.n || 0) / monAll.length * 100 : 0).toFixed(2);
  const pipeline = monAll.length ? `<div class="seg3">${skeys.map(k => `<i style="width:${stc[k].n / monAll.length * 100}%;background:${SEG_C[k] || "#64748b"}" title="${k}"></i>`).join("")}</div>
      <div class="lgl">${skeys.map(k => `<a class="lg" href="#/cheques"><i style="background:${SEG_C[k] || "#64748b"}"></i><span>${k}</span><b class="num">${stc[k].n}</b><em class="num">৳ ${money0(stc[k].a)}</em></a>`).join("")}</div>
      <div class="pfoot"><div><small>সব Pending (মোট)</small><b class="num">৳ ${money0(sumAmt(pend))}</b></div><div><small>আজকের চেক</small><b class="num">৳ ${money0(sumAmt(todayC))}</b></div><div><small>Clear হয়েছে</small><b class="num gr">${clearedPct}%</b></div></div>`
    : `<div class="empty" style="padding:22px 0">এই মাসে এখনো কোনো চেক নেই${boss ? "" : `<div style="margin-top:10px"><a class="btn sm pri" href="#/entry">${ico("plus")} চেক পোস্টিং</a></div>`}</div>`;
  /* attention panel */
  const att = [
    /* v6.220 (Command Center): Boss sees the Action Center as a list only, without links or buttons (owner's decision) */
    ...due.slice(0, 3).map(r => boss ? `<div class="att rd"><span class="ai">⏰</span><span><b>${esc(r.title)}</b><small>${relTime(remDue(r))}</small></span></div>` : `<a class="att rd" href="#/rem"><span class="ai">⏰</span><span><b>${esc(r.title)}</b><small>${relTime(remDue(r))}</small></span><u>দেখুন</u></a>`),
    ...sys.map(a => boss || !a.go ? `<div class="att ${a.k}"><span class="ai">${ico(a.ic)}</span><span><b>${esc(a.t)}</b></span></div>` : `<a class="att ${a.k}" href="${a.go}"><span class="ai">${ico(a.ic)}</span><span><b>${esc(a.t)}</b></span><u>খুলুন →</u></a>`)];
  /* section dividers: numbered, foldable; folded sections are remembered on this device */
  let fold = {}; try { fold = JSON.parse(localStorage.getItem("nabiad_dfold") || "{}") || {}; } catch { }
  let secN = 1; const sh = (id, l) => `<div class="dsh-sh${fold[id] ? " fold" : ""}" data-fold="${id}"><span class="dsh-n num">${String(++secN).padStart(2, "0")}</span><b>${l}</b><i aria-hidden="true"></i><button type="button" class="dsh-fb" aria-expanded="${!fold[id]}" aria-controls="${id}" title="${bi("লুকান / দেখান", "Hide / show")}">${ico("chev")}<span>${fold[id] ? bi("দেখান", "Show") : bi("লুকান", "Hide")}</span></button></div>`;
  v.innerHTML = `<div class="dsh">
    ${dhHero({ t, boss, admin, workday, bankDone, cashDone, due, upcoming, pend, old, todayC, acts, att: att.length, first: due[0]?.title || sys[0]?.t || "" })}
     <nav class="dg-jump noprint" id="dg-jump" aria-label="${bi("ড্যাশবোর্ডের অংশ", "Dashboard sections")}">${[["d-kpi", "grid", bi("সারসংক্ষেপ", "Overview")], ...(admin || boss ? [["d-grp", "users", bi("গ্রুপ", "Group")]] : []), ["d-sec-tr", "trend", bi("ট্রেন্ড", "Trends")], ["d-sec-bk", "bank", bi("ব্যাংক ও চেক", "Banks & cheques")], ["d-att", "flag", bi("কাজ ও সিস্টেম", "Action & system"), att.length]].map(([id, ic, l, n]) => `<button type="button" data-jump="${id}">${ico(ic)}<span>${l}</span>${n ? `<b>${n}</b>` : ""}</button>`).join("")}</nav>
     ${dkBoard({ mon, monAll, pend, clearedPct })}
     <section class="card dsh-ins" id="d-ins" aria-labelledby="d-ins-h"><div class="ch ch-in"><span class="dsh-insi">${ico("bulb")}</span><h3 id="d-ins-h">${bi("স্মার্ট ইনসাইট", "Smart insights")}</h3><span class="mut sm">${bi("আপনার ডাটা থেকে এখনই হিসাব করা", "Worked out from your data just now")}</span></div><div class="dsh-insl" id="d-insl"><div class="skel" style="height:58px"></div></div></section>
     ${admin || boss ? sh("d-grp", bi("গ্রুপ ফাইন্যান্স", "Group finance")) : ""}
     ${admin || boss ? `<section class="card grp dgap" id="d-grp" aria-labelledby="d-grp-h"><div class="ch ch-in"><h3 id="d-grp-h">${bi("গ্রুপ ফাইন্যান্স", "Group Finance")}</h3><span class="mut sm" id="d-grp-s">Tally</span><div class="sp" style="flex:1"></div><a class="btn sm" href="#/pl">${ico("trend")} ${bi("লাভ-ক্ষতি", "Profit & Loss")}</a>${allowed().includes("roi") ? `<a class="btn sm" href="#/roi">${ico("coins")} ROI</a>` : ""}<div class="seg mini-seg" id="d-grp-p">${[["m", bi("এই মাস", "This month")], ["pm", bi("গত মাস", "Last month")], ["y", bi("এই বছর", "This year")]].map(([k, l]) => `<button type="button" class="chip${k === "y" ? " on" : ""}" data-p="${k}">${l}</button>`).join("")}</div></div><div id="d-grp-b"><div class="skel" style="height:220px"></div></div></section>` : ""}
     ${sh("d-sec-tr", bi("ট্রেন্ড", "Trends"))}
     <div class="grid dgap" id="d-sec-tr">
       ${ddShell()}
       <div class="dd-two" id="d-tr2" hidden><div class="card" id="d-tr-c" hidden><div class="ch ch-in"><h3>ব্যাংক ব্যালেন্স ট্রেন্ড</h3><div class="sp" style="flex:1"></div><div class="seg mini-seg" id="d-rng">${[[7, bi("৭দি", "7d")], [15, bi("১৫দি", "15d")], [30, bi("৩০দি", "30d")]].map(([n, l]) => `<span class="chip ${n === 30 ? "on" : ""}" data-n="${n}">${l}</span>`).join("")}</div></div>
         <div id="d-tr"><div class="skel" style="height:110px"></div></div><div class="mut sm" id="d-tr-s"></div><div class="lgd"><span><i style="background:#2e6f95"></i>Total</span><span><i style="background:#10b981"></i>Usable</span><span class="mut" style="margin-left:auto">আঙুল/মাউস দিয়ে দেখুন</span><a class="sm" href="#/reports">রিপোর্ট →</a></div></div>
       <div class="card" id="d-cash-c" hidden><div class="ch ch-in"><h3>ক্যাশ: আয় বনাম ব্যয়</h3><span class="mut sm">১৪ দিন</span><div class="sp" style="flex:1"></div><a class="sm" href="#/cashsum">সামারি →</a></div><div id="d-cash"><div class="skel" style="height:90px"></div></div><div class="lgd"><span><i style="background:#10b981"></i>Receipt</span><span><i style="background:#ef4444"></i>Payment</span></div></div></div>
     </div>
     ${sh("d-sec-bk", bi("ব্যাংক ও চেক", "Banks & cheques"))}
     <div class="grid g2 dgap" id="d-sec-bk">
       <div class="card"><div class="ch ch-in"><h3>ব্যাংক-ওয়াইজ ব্যালেন্স</h3><span class="mut sm" id="d-bk-d"></span><div class="sp" style="flex:1"></div><a class="sm" href="#/crep">বিস্তারিত →</a></div><div id="d-banks"><div class="skel" style="height:150px"></div></div></div>
       <div class="card"><div class="ch ch-in"><h3>চেক পাইপলাইন · এই মাস</h3><span class="tag">${monAll.length}</span><div class="sp" style="flex:1"></div><a class="sm" href="#/cheques">সব →</a></div>${pipeline}</div>
     </div>
     ${sh("d-sec-ls", bi("কাজ, সিস্টেম ও রিমাইন্ডার", "Action, system & reminders"))}
     <div class="dd-two dgap" id="d-sec-ls">
       ${dashAct(att, admin)}
       <div class="d-stk"><div class="card flush"><div class="ch"><h3>আসন্ন রিমাইন্ডার</h3><div class="sp" style="flex:1"></div><a class="sm" href="#/rem">সব →</a></div>${upcoming.length ? `<div class="mini">${upcoming.map(r => `<a class="mi" href="#/rem"><div><b>${esc(r.title)}</b><div class="mut sm">${esc(r.note || REPEATS[r.repeat] || "")}</div></div><div class="r"><span class="tag ${remDue(r) <= new Date() ? "t-due" : ""}">${relTime(remDue(r))}</span></div></a>`).join("")}</div>` : `<div class="empty">কোনো রিমাইন্ডার নেই<div><button class="btn sm" id="d-addrem">${ico("plus")} রিমাইন্ডার দিন</button></div></div>`}</div>
       <div class="card flush"><div class="ch"><h3>পুরনো Pending চেক</h3><span class="tag">${old.length}</span></div>${old.length ? `<div class="mini">${old.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map(c => `<div class="mi" data-id="${c.id}"><div><b>${esc(c.code)} · ${c.no}</b><div class="mut sm">${esc(c.remarks || c.party || c.purpose.split(" (")[0])}</div></div><div class="r"><b class="num">৳ ${money0(c.amount)}</b><div class="rd sm b">${daysBetween(c.date, t)} দিন</div></div></div>`).join("")}</div>` : `<div class="empty">কোনো পুরনো Pending নেই 🎉</div>`}</div>
     </div></div></div>`;
  $$(".mi[data-id]", v).forEach(r => r.onclick = () => chequeModal(S.cheques.find(c => c.id === r.dataset.id), () => route()));
  let dashIo = null;
  const rm = matchMedia("(prefers-reduced-motion: reduce)").matches, jb = $("#dg-jump", v);
  const onJump = e => { const b = e.target.closest("[data-jump]"); if (!b) return; e.preventDefault(); const el = $("#" + b.dataset.jump, v); if (!el) return; const hd = $(`[data-fold="${(el.closest("#d-grp,#d-sec-tr,#d-sec-bk,#d-sec-ls") || el).id}"]`, v); if (hd?.classList.contains("fold")) setFold(hd, false); el.scrollIntoView({ behavior: rm ? "auto" : "smooth", block: "start" }); el.classList.remove("dg-flash"); void el.offsetWidth; el.classList.add("dg-flash"); };
  v.addEventListener("click", onJump);
  /* fold / unfold a section (remembered on this device) */
  const setFold = (hd, on) => { hd.classList.toggle("fold", on); const b = $(".dsh-fb", hd); b.setAttribute("aria-expanded", String(!on)); $("span", b).textContent = on ? bi("দেখান", "Show") : bi("লুকান", "Hide"); if (on) fold[hd.dataset.fold] = 1; else delete fold[hd.dataset.fold]; try { localStorage.setItem("nabiad_dfold", JSON.stringify(fold)); } catch { } };
  $$(".dsh-fb", v).forEach(b => b.onclick = () => { const hd = b.closest(".dsh-sh"); setFold(hd, !hd.classList.contains("fold")); });
  wxStart(v); const clkT = setInterval(() => { const c = $("#dsh-clk", v); if (c) c.innerHTML = dhClk(); }, 1000);
  /* Smart insights: plain sentences worked out from the data on this page; every loader adds its own when the data arrives */
  const INS = new Map(), insEl = $("#d-insl", v);
  const drawIns = () => { if (!insEl?.isConnected) return; const l = [...INS.values()].sort((a, b) => a.pr - b.pr).slice(0, 6); insEl.innerHTML = l.map(x => `<${x.go ? `a href="${x.go}"` : "div"} class="dsh-in ${x.tone}"><span class="dsh-ii">${ico(x.ic)}</span><span>${x.html}</span></${x.go ? "a" : "div"}>`).join(""); };
  const ins = (key, tone, ic, html, go, pr = 5) => { INS.set(key, { tone, ic, html, go, pr }); drawIns(); };
  const tk = n => `<b class="num">৳ ${money0(Math.abs(n))}</b>`;
  if (old.length) { const o1 = [...old].sort((a, b) => a.date.localeCompare(b.date))[0]; ins("old", "rd", "clock", bi(`${old.length}টি চেক অনেক দিন Pending, মোট ${tk(sumAmt(old))}; সবচেয়ে পুরনোটি ${daysBetween(o1.date, t)} দিনের।`, `${old.length} cheque${old.length > 1 ? "s have" : " has"} been pending a long time, ${tk(sumAmt(old))} in all; the oldest is ${daysBetween(o1.date, t)} days old.`), "#/status", 1); }
  else if (pend.length) ins("pend", "am", "list", bi(`${pend.length}টি চেক Pending, মোট ${tk(sumAmt(pend))}।`, `${pend.length} cheque${pend.length > 1 ? "s" : ""} pending, ${tk(sumAmt(pend))} in all.`), "#/status", 4);
  ins("mon", monAll.length ? "vi" : "nt", "chq", monAll.length ? bi(`এই মাসে ${monAll.length}টি চেক, ${tk(sumAmt(mon))}; ${clearedPct}% Clear হয়েছে।`, `${monAll.length} cheque${monAll.length > 1 ? "s" : ""} this month, ${tk(sumAmt(mon))}; ${clearedPct}% cleared.`) : bi("এই মাসে এখনো কোনো চেক নেই।", "No cheques yet this month."), "#/cheques", 7);
  if (!boss && S.lastBal && workGap(S.lastBal, t) > 1) ins("gap", "rd", "bank", bi(`${workGap(S.lastBal, t)} কর্মদিবসের ব্যাংক ক্লোজিং বাকি, শেষ সেভ ${dmy(S.lastBal)}।`, `${workGap(S.lastBal, t)} working days of bank closing missing, last saved ${dmy(S.lastBal)}.`), "#/closing", 0);
  const liqSet = dhFunds(v, t);   // total funds = latest bank closing + latest cash closing, shown when both loaders are done
  if ("IntersectionObserver" in window && jb) { dashIo = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { $$("[data-jump]", jb).forEach(x => x.classList.toggle("on", x.dataset.jump === en.target.id)); const on = $(".on", jb); if (on && jb.scrollWidth > jb.clientWidth) jb.scrollTo({ left: on.offsetLeft - 12, behavior: rm ? "auto" : "smooth" }); } }), { rootMargin: "-45% 0px -50% 0px" }); ["d-kpi", "d-grp", "d-sec-tr", "d-sec-bk", "d-att"].forEach(id => { const el = $("#" + id, v); if (el) dashIo.observe(el); }); }
  (async () => {
    try {
      const b = await API.cbOn(t); if (!$("#dh-csh-v", v)) return; const sum = k => (b?.lines?.[k] || []).filter(l => !l.x).reduce((q, l) => q + (+l.a || 0), 0), n = sum("r") - sum("p");
      dhPut(v, "csh", b ? (n < 0 ? "−" : "") + "৳ " + money0(Math.abs(n)) : "৳ 0", b ? bi(`জমা&nbsp;${money0(sum("r"))} · খরচ&nbsp;${money0(sum("p"))}`, `In&nbsp;${money0(sum("r"))} · out&nbsp;${money0(sum("p"))}`) : bi("আজ এন্ট্রি নেই", "No entry today"));
    } catch { dhPut(v, "csh", "—", bi("লোড হয়নি", "Not loaded")); }
  })();
  $("#d-addrem", v) && ($("#d-addrem", v).onclick = () => reminderModal(null, {}, () => route()));
  // bank figures + trend + bank-wise + streak
  (async () => {
    try {
      const rows = await cached("bal30", 120000, () => API.balancesRange(addDays(t, -45), t)); const ser = balSeries(rows);
      if (!$("#dk-bank-v", v)) return;
      const last = ser[ser.length - 1], prev = ser[ser.length - 2];
      liqSet("b", last ? last.t : null, last?.date);
      if (!last) { dkSet(v, "bank", { 1: bi("সেভ নেই", "None saved") }); dkSet(v, "use", { 1: "—" }); $("#d-tr", v).innerHTML = `<div class="mut sm">ডাটা নেই</div>`; $("#d-banks", v).innerHTML = `<div class="mut sm">ডাটা নেই</div>`; return; }
      dkSet(v, "bank", { v: "৳ " + money0(last.t), c: dkAge(last.date, t), 1: delta(last.t, prev?.t) || "—", 2: String(last.n) });
      { const u = last.t - last.b, p = last.t ? u / last.t * 100 : 0; dkSet(v, "use", { v: "৳ " + money0(u), c: dkAge(last.date, t), m: p, 1: "৳ " + money0(last.b), 2: p.toFixed(2) + "%" }); }
      if (prev && Math.abs(last.t - prev.t) >= 1) ins("bd", last.t >= prev.t ? "gr" : "rd", "trend", bi(`ব্যাংক ব্যালেন্স আগের ক্লোজিং (${dmy(prev.date)}) থেকে ${last.t >= prev.t ? "বেড়েছে" : "কমেছে"} ${tk(last.t - prev.t)}।`, `Bank balance ${last.t >= prev.t ? "rose" : "fell"} ${tk(last.t - prev.t)} since the previous closing (${dmy(prev.date)}).`), "#/reports", 3);
      if (ser.length > 7) { const f = ser[Math.max(0, ser.length - 31)], ch = last.t - f.t, pc = f.t ? ch / f.t * 100 : 0; ins("b30", ch >= 0 ? "gr" : "am", "pulse", bi(`${dmy(f.date)} থেকে ব্যাংক ব্যালেন্স ${ch >= 0 ? "▲" : "▼"} ${tk(ch)} (${Math.abs(pc).toFixed(2)}%)।`, `Since ${dmy(f.date)} bank balance is ${ch >= 0 ? "up" : "down"} ${tk(ch)} (${Math.abs(pc).toFixed(2)}%).`), "#/reports", 6); }
      if (last.b > 0) ins("blk", "am", "lock", bi(`${tk(last.b)} ব্লক আছে, ব্যাংক টাকার ${(last.b / (last.t || 1) * 100).toFixed(2)}%; ব্যবহারযোগ্য ${tk(last.t - last.b)}।`, `${tk(last.b)} is blocked, ${(last.b / (last.t || 1) * 100).toFixed(2)}% of bank money; usable ${tk(last.t - last.b)}.`), "#/reports", 5);
      if (ser.length > 1) $("#d-tr-c", v).hidden = $("#d-tr2", v).hidden = false;   // one saved day is no trend: the card stays away
      const drawTr = n => {
        const s = ser.slice(-n), tt = s.map(x => x.t); dashLine($("#d-tr", v), s.map(x => ({ date: x.date, t: x.t, u: x.t - x.b })));
        const chg = s.length > 1 ? s[s.length - 1].t - s[0].t : 0, avg = tt.reduce((a, b) => a + b, 0) / tt.length;
        $("#d-tr-s", v).innerHTML = `${dmy(s[0].date)} → ${dmy(last.date)} · <b class="${chg >= 0 ? "gr" : "rd"}">${chg >= 0 ? "▲" : "▼"} ${money0(Math.abs(chg))}</b> · <span>গড়</span> ${money0(avg)} · <span>সর্বোচ্চ</span> ${money0(Math.max(...tt))} · <span>সর্বনিম্ন</span> ${money0(Math.min(...tt))}`;
      };
      drawTr(30); $$("#d-rng .chip", v).forEach(c => c.onclick = () => { $$("#d-rng .chip", v).forEach(x => x.classList.toggle("on", x === c)); drawTr(+c.dataset.n); });
      // streak of consecutive working days with a saved closing
      const have = new Set(ser.map(x => x.date)); let d = t, n = 0; if (!have.has(d) && !isFri(d)) d = addDays(d, -1);
      for (let i = 0; i < 45; i++) { if (isFri(d)) { d = addDays(d, -1); continue; } if (!have.has(d)) break; n++; d = addDays(d, -1); }
      if (n >= 5) ins("stk", "gr", "shield", bi(`টানা ${n} কর্মদিবস ব্যাংক ক্লোজিং সম্পন্ন — দারুণ ধারাবাহিকতা।`, `Bank closing saved ${n} working days in a row.`), "", 9);
      if (n >= 2 && $("#d-streak", v)) $("#d-streak", v).textContent = bi(`টানা ${n} কর্মদিবস ব্যাংক ক্লোজিং`, `${n} working days of bank closing in a row`);
      // bank-wise
      const bm = await balancesOn(last.date), am = accMap(), by = new Map();
      Object.entries(bm).forEach(([c, r]) => { const a = am[c]; if (!a || !a.daily || r.total == null) return; const k = (a.bank || "—").trim(), o = by.get(k) || { k, t: 0, b: 0, l: [] }; o.t += Number(r.total); o.b += Number(r.block || 0); o.l.push({ c, h: a.holder || "", t: Number(r.total) }); by.set(k, o); });
      const bl = [...by.values()].sort((a, b) => b.t - a.t), tot = bl.reduce((s, x) => s + x.t, 0) || 1, mxb = bl[0]?.t || 1;
      $("#d-bk-d", v).textContent = dmy(last.date);
      if (bl.length > 1) ins("top", "vi", "bank", bi(`সবচেয়ে বেশি টাকা ${esc(bl[0].k)}-এ: ${tk(bl[0].t)} (${(bl[0].t / tot * 100).toFixed(2)}%), মোট ${bl.length}টি ব্যাংক।`, `Most money is in ${esc(bl[0].k)}: ${tk(bl[0].t)} (${(bl[0].t / tot * 100).toFixed(2)}%) across ${bl.length} banks.`), "#/crep", 8);
      $("#d-banks", v).innerHTML = bl.length ? `<div class="bkl">${bl.slice(0, 8).map(b => `<details class="bk"><summary><span class="bn">${esc(b.k)}</span><b class="num">৳ ${money0(b.t)}</b><em>${(b.t / tot * 100).toFixed(2)}%</em><span class="bbar"><i style="width:${Math.max(3, b.t / mxb * 100)}%"></i></span></summary><div class="bkd">${b.l.sort((x, y) => y.t - x.t).map(a => `<div><span>${esc(a.c)}${a.h ? ` · ${esc(a.h)}` : ""}</span><b class="num">৳ ${money0(a.t)}</b></div>`).join("")}${b.b ? `<div class="mut"><span>Block</span><b class="num">৳ ${money0(b.b)}</b></div>` : ""}</div></details>`).join("")}</div>${bl.length > 8 ? `<div class="mut sm" style="margin-top:6px">${LANG === "en" ? `${bl.length - 8} more banks` : `আরও ${bl.length - 8}টি ব্যাংক`} — <a href="#/crep">সব দেখুন</a></div>` : ""}` : `<div class="mut sm">ডাটা নেই</div>`;
    } catch (e) { liqSet("b", null); if ($("#dk-bank-v", v)) { const m = isNetErr(e) ? bi("অফলাইন", "Offline") : bi("লোড হয়নি", "Not loaded"); dkSet(v, "bank", { 1: m }); dkSet(v, "use", { 1: m }); $("#d-tr", v).innerHTML = `<div class="mut sm">${isNetErr(e) ? "ইন্টারনেট নেই" : esc(e.message)}</div>`; $("#d-banks", v).innerHTML = ""; } }
  })();
  // cash figures
  (async () => {
    try {
      const rows = await cached("cash14", 120000, () => API.cashRange(addDays(t, -40), t)); if (!$("#dk-cash-v", v)) return;
      const fin = rows.filter(r => r.status === "final"), last = fin[fin.length - 1], prev = fin[fin.length - 2]; liqSet("c", last ? +last.closing : null, last?.date);
      dkSet(v, "cash", last ? { v: "৳ " + money0(last.closing), c: dkAge(last.date, t), 1: "৳ " + money0(last.cash_in_hand), 2: delta(+last.closing, prev ? +prev.closing : null) || "—" } : { 1: bi("রেকর্ড নেই", "No record") });
      const r14 = rows.filter(r => r.date > addDays(t, -14)), nt = r14.reduce((s, r) => s + (+r.total_receipt || 0) - (+r.total_payment || 0), 0);
      if (r14.length) ins("c14", nt >= 0 ? "gr" : "am", "wallet", bi(`গত ১৪ দিনে ক্যাশে আয় ব্যয়ের চেয়ে ${nt >= 0 ? "বেশি" : "কম"} ${tk(nt)}।`, `Over the last 14 days cash receipts were ${tk(nt)} ${nt >= 0 ? "more" : "less"} than payments.`), "#/cashsum", 6);
      if (r14.length) $("#d-cash-c", v).hidden = $("#d-tr2", v).hidden = false;
      $("#d-cash", v).innerHTML = bars2(r14.map(r => ({ l: dmy(r.date), a: +r.total_receipt || 0, b: +r.total_payment || 0 }))) + (r14.length ? `<div class="mut sm">Receipt ৳ ${money0(r14.reduce((s, r) => s + (+r.total_receipt || 0), 0))} · Payment ৳ ${money0(r14.reduce((s, r) => s + (+r.total_payment || 0), 0))}</div>` : "");
    } catch (e) { liqSet("c", null); dkSet(v, "cash", { 1: isNetErr(e) ? bi("অফলাইন", "Offline") : bi("লোড হয়নি", "Not loaded") }); }
  })();
  dashDist(v, t, ins);   // Distribution delivery vs collection (src/dash.js)
  const backupsP = admin ? cached("backups_dash", 30000, () => API.backups()) : null;
  /* v6.220 System Health (admin): last backup and, per Tally company, how old its last good sync is (green < 26 h, amber < 3 days, red older or failed) */
  if (admin) (async () => {
    const el = $("#d-sys-b", v); if (!el) return;
    let b = null, h = null;
    try { b = (await backupsP)[0] || null; } catch { }
    try { const r = DEMO ? { data: tdDemoHealth() } : await tdRpc("tally_sync_health", { p_days: 7 }); h = r && !r.error ? r.data : null; } catch { }
    if (!el.isConnected) return;
    dashSys(el, b, h);
  })();
  if (admin || boss) grpDash(v);
  if (admin) (async () => { let b; try { b = (await backupsP)[0]; } catch { return dhBackup(v, false, bi("সেটআপ বাকি", "Setup pending")); } dhBackup(v, !!b && Date.now() - new Date(b.at) < 36 * 36e5, b ? relTime(b.at) : bi("এখনো হয়নি", "None yet")); })();
  return () => { v.removeEventListener("click", onJump); dashIo?.disconnect(); clearInterval(clkT); };
}

/* =================== v6: reminders (photo + pick days + cheque link) =================== */
Object.assign(SbAPI, {
  async addReminder(r) { const row = { id: r.id || crypto.randomUUID(), title: r.title, note: r.note || null, due_at: r.due_at, repeat: r.repeat || "none", for_role: r.for_role || "me", kind: r.kind || "custom", cheque_id: r.cheque_id || null, created_by: S.me.name }; if (r.photo) row.photo = r.photo; const { data, error } = await sb.from("reminders").insert(row).select().single(); if (error) throw error; return data; }
});
const PICK_DAYS = [1, 2, 3, 5, 7, 10, 15, 30];
function reminderModal(r, opts = {}, after) {
  const isNew = !r; const def = opts.due ? new Date(opts.due) : (() => { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); return d; })();
  r = r || { title: opts.title || "", note: opts.note || "", due_at: def.toISOString(), repeat: "none", for_role: opts.for_role || "me", kind: opts.kind || "custom", cheque_id: opts.cheque_id || null, photo: null };
  const [d0, t0] = localDT(r.due_at), admin = S.me.role === "admin", canPhoto = S.me.role !== "boss", st = { photo: null };
  const chq = r.cheque_id && S.cheques.find(c => c.id === r.cheque_id);
  modal(`<h2>${isNew ? "⏰ নতুন রিমাইন্ডার" : "রিমাইন্ডার এডিট"}</h2><div class="grid" style="gap:12px">
   <div><label class="f">কী মনে করাবে *</label><input class="in" id="m-t" value="${esc(r.title)}" placeholder="${bi("যেমন: পার্টির চেক জমা দিন / পাস হয়েছে কি না দেখুন", "e.g. Deposit the party's cheque / check if it has cleared")}" autocomplete="off"></div>
   <div><label class="f">বিস্তারিত (পার্টি, টাকা, ব্যাংক…)</label><input class="in" id="m-n" value="${esc(r.note || "")}" autocomplete="off"></div>
   ${canPhoto ? `<div><label class="f">চেক / কাগজের ছবি <span class="mut">(ঐচ্ছিক)</span></label><div class="photo-in"><label class="btn" for="m-ph-c">${ico("cam")} ছবি তুলুন</label><label class="btn" for="m-ph">${ico("img")} গ্যালারি</label><input type="file" id="m-ph-c" accept="image/*" capture="environment" hidden><input type="file" id="m-ph" accept="image/*" hidden><img id="m-phv" class="hide" alt=""><button class="btn sm ghost hide" id="m-phx">✕</button>${r.photo ? `<span class="mut sm">ছবি আছে — নতুন দিলে বদলাবে</span>` : ""}</div></div>` : ""}
   <div><label class="f">কত দিন পরে (Pick days)</label><div class="chips" id="m-pd">${PICK_DAYS.map(n => `<span class="chip" data-pd="${n}">${n} ${bi("দিন", "days")}</span>`).join("")}</div></div>
   <div class="row"><div><label class="f">তারিখ</label><input class="in" type="date" id="m-d" value="${d0}"></div><div><label class="f">সময়</label><input class="in" type="time" id="m-tm" value="${t0}"></div></div>
   <div class="row"><div><label class="f">পুনরাবৃত্তি</label><select class="in" id="m-r">${Object.entries(REPEATS).map(([k, l]) => `<option value="${k}" ${k === r.repeat ? "selected" : ""}>${l}</option>`).join("")}</select></div>
   <div><label class="f">কার জন্য</label><select class="in" id="m-f">${Object.entries(FOR_ROLE).filter(([k]) => k !== "admin" || admin).map(([k, l]) => `<option value="${k}" ${k === r.for_role ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
   <div><label class="f">আমাদের চেকের সাথে যুক্ত করুন <span class="mut">(ঐচ্ছিক)</span></label><div><input class="in" id="m-c" placeholder="A/C বা চেক নং লিখুন" autocomplete="off"></div></div>
   <div class="modal-actions"><button class="btn pri fix" id="m-ok">${ico("save")} সেভ</button><button class="btn fix" id="m-x">বাতিল</button></div></div>`, (root, close) => {
    const g = id => $("#" + id, root);
    if (canPhoto) photoPicker(root, st, { inp: "m-ph", cam: "m-ph-c", img: "m-phv", x: "m-phx" });
    const cs = suggest(g("m-c"), () => [...S.cheques].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400).map(c => ({ value: `${c.code} · ${c.no}`, label: `৳ ${money0(c.amount)}`, sub: `${dmy(c.date)} · ${c.status}`, id: c.id })), () => { });
    if (chq) cs.setSilent({ value: `${chq.code} · ${chq.no}`, label: `৳ ${money0(chq.amount)}`, id: chq.id });
    $$("[data-pd]", root).forEach(c => c.onclick = () => { $$("[data-pd]", root).forEach(x => x.classList.toggle("on", x === c)); const d = new Date(); d.setDate(d.getDate() + +c.dataset.pd); g("m-d").value = iso(d); if (!g("m-tm").value || isNew) g("m-tm").value = "10:00"; });
    g("m-x").onclick = close; g("m-t").focus();
    g("m-ok").onclick = async () => {
      const title = g("m-t").value.trim(); if (!title) return toast("কী মনে করাবে লিখুন", "err");
      const due = new Date(`${g("m-d").value}T${g("m-tm").value || "10:00"}`); if (isNaN(due)) return toast("তারিখ/সময় ঠিক করুন", "err");
      const b = g("m-ok"); b.disabled = true;
      try {
        const id = r.id || crypto.randomUUID(); let photo;
        if (st.photo) { if (!navigator.onLine && !DEMO) throw new Error("ছবি সেভ করতে ইন্টারনেট লাগবে"); photo = `rem/${id.slice(0, 8)}_${Date.now()}.jpg`; await API.uploadPhoto(photo, st.photo); }
        const p = { title, note: g("m-n").value.trim(), due_at: due.toISOString(), repeat: g("m-r").value, for_role: g("m-f").value, snooze_until: null, cheque_id: cs.get()?.id || null, kind: cs.get() ? "cheque" : (r.kind || "custom"), ...(photo ? { photo } : {}) };
        if (isNew) { const row = await API.addReminder({ ...p, id }); (S.reminders ||= []).push(row); }
        else { await API.updateReminder(r.id, p); Object.assign(r, p); }
        S.reminders.sort((a, b) => remDue(a) - remDue(b)); saveCache(); updateBell(); close(); toast(`✔ ${bi("রিমাইন্ডার", "Reminder")}: ${due.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`); after && after();
      } catch (e) { toast(remErrMsg(e), "err"); b.disabled = false; }
    };
  });
}
const remBucket = (r, now) => { const d = remDue(r), t0 = new Date(now); t0.setHours(0, 0, 0, 0); const day = Math.floor((new Date(d).setHours(0, 0, 0, 0) - t0) / 864e5); return d <= now ? "ov" : day <= 0 ? "td" : day === 1 ? "tm" : day < 7 ? "wk" : "lt"; };
const REM_BK = () => ({ ov: [bi("সময় হয়েছে", "Due now"), "bell"], td: [bi("আজ", "Today"), "clock"], tm: [bi("আগামীকাল", "Tomorrow"), "cal"], wk: [bi("এই সপ্তাহে", "This week"), "list"], lt: [bi("পরে", "Later"), "list"] });
async function vRem(v) {
  let tab = "up", lv = "all", rq = "";
  const draw = () => {
    let lastG = null;
    const all = (S.reminders || []).slice().sort((a, b) => remDue(a) - remDue(b)), now = new Date(), sys = sysAlerts();
    const list = tab === "up" ? all.filter(r => !r.done) : tab === "done" ? all.filter(r => r.done).reverse() : all;
    const perm = "Notification" in window ? Notification.permission : "na", nUp = all.filter(r => !r.done).length, nDue = all.filter(r => !r.done && remDue(r) <= now).length;
    const LVN = { rd: bi("জরুরি", "Urgent"), am: bi("গুরুত্বপূর্ণ", "Important"), vi: bi("সাধারণ", "Normal") };
    const dueR = all.filter(r => !r.done && remDue(r) <= now);
    const items = [...dueR.map(r => ({ k: "rd", ic: "bell", t: r.title, sub: r.note || "", when: remDue(r), rid: r.id, cid: r.cheque_id, src: bi("রিমাইন্ডার", "Reminder") })), ...sys.map(a => ({ k: a.k === "gr" ? "vi" : a.k, ic: a.ic, t: a.t, go: a.go, src: bi("সিস্টেম", "System") }))];
    const cnt = k => items.filter(x => x.k === k).length, shown = lv === "all" ? items : items.filter(x => x.k === lv);
    const nbStats = () => `<div class="dcx-stats s4 nb-stats">${[["rd", "t", "bell"], ["am", "a", "clock"], ["vi", "p", "list"]].map(([k, c, ic]) => `<button class="dcx-stat ${c} kclick ${lv === k ? "on" : ""}" data-lv="${k}"><span class="si">${ico(ic)}</span><span><b>${cnt(k)}</b><small>${LVN[k]}</small></span></button>`).join("")}<button class="dcx-stat h kclick" data-t="up"><span class="si">${ico("list")}</span><span><b>${nUp}</b><small>${bi("চালু রিমাইন্ডার", "Active reminders")}</small></span></button></div>`;
    const nbBoard = () => `<div class="card nb"><div class="nb-hd"><h3>${ico("bell").replace("<svg", '<svg width="18" height="18"')} ${bi("নোটিফিকেশন বোর্ড", "Notification board")} <span class="tag">${items.length}</span></h3><div class="chips nb-f">${[["all", bi("সব", "All"), items.length], ["rd", LVN.rd, cnt("rd")], ["am", LVN.am, cnt("am")], ["vi", LVN.vi, cnt("vi")]].map(([k, l, n]) => `<span class="chip ${k === lv ? "on" : ""}" data-lv="${k}">${l} <b>${n}</b></span>`).join("")}</div></div>
      ${shown.length ? `<div class="nb-list">${shown.map(x => `<div class="nb-it lv-${x.k}" data-hay="${esc(norm([x.t, x.sub, x.src, LVN[x.k]].join(" ")))}"><div class="nb-ic">${ico(x.ic).replace("<svg", '<svg width="18" height="18"')}</div><div class="nb-b"><div class="nb-m"><span class="nb-tg">${LVN[x.k]}</span><span class="nb-src">${x.src}</span>${x.when ? `<span class="nb-tm">${relTime(x.when)}</span>` : ""}</div><b>${esc(x.t)}</b>${x.sub ? `<div class="mut sm">${esc(x.sub)}</div>` : ""}</div><div class="nb-a">${x.rid ? `<button class="btn ok sm" data-dn="${x.rid}">✓ ${bi("সম্পন্ন", "Done")}</button>${snoozeBtns(x.rid)}${x.cid ? `<button class="btn sm" data-oc="${x.cid}">${bi("চেক", "Cheque")}</button>` : ""}` : x.go ? `<a class="btn sm" href="${x.go}">${bi("খুলুন", "Open")} →</a>` : ""}</div></div>`).join("")}</div>` : `<div class="nb-ok">${ico("check").replace("<svg", '<svg width="22" height="22"')}<b>${bi("সব ঠিক আছে", "All clear")}</b><span class="mut sm">${bi("কোনো নোটিফিকেশন বা সতর্কতা নেই", "No notifications or alerts")}</span></div>`}</div>`;
    v.innerHTML = head(bi("রিমাইন্ডার", "Reminders"), `<button class="btn pri" id="rm-add2">${ico("plus")} ${bi("নতুন রিমাইন্ডার", "New reminder")}</button>`) +
      `<p class="iv-desc">${ico("info")}<span>${bi("<b>বোর্ড</b>-এ থাকে যেসব রিমাইন্ডারের সময় হয়ে গেছে আর সিস্টেমের সতর্কতা (ব্যাংক ক্লোজিং বাকি, চেকের পাতা মিসিং, পুরনো Pending)। নিচের তালিকা আপনার নিজের রিমাইন্ডার — দিন অনুযায়ী সাজানো।", "The <b>board</b> shows reminders that are due now plus system alerts (bank closing pending, missing cheque leaves, old pending cheques). The list below is your own reminders, grouped by when they are due.")}</span></p>
      <div class="rem-find"><div class="ivd-find"><span class="ivd-find-i" aria-hidden="true">${ico("search")}</span><input class="in" id="rm-q" type="search" autocomplete="off" value="${esc(rq)}" placeholder="${bi("রিমাইন্ডার বা সতর্কতা খুঁজুন…", "Search reminders and alerts…")}" aria-label="${bi("খুঁজুন", "Search")}"></div><span class="mut sm" id="rm-qn" role="status"></span></div>` + nbStats() + nbBoard() +
      (S.remErr ? `<div class="alert rd" style="margin-bottom:12px">${esc(remErrMsg({ message: S.remErr }))}</div>` : "") +
      (perm === "default" ? `<div class="alert vi" style="margin-bottom:12px">${ico("bell")} <span>নোটিফিকেশন চালু করলে সময় হলে ফোনে জানাবে।</span><button class="btn sm pri" id="rm-perm" style="margin-left:auto">চালু করুন</button></div>` : perm === "denied" ? `<div class="alert am" style="margin-bottom:12px">${bi("ব্রাউজারে নোটিফিকেশন বন্ধ — সাইট সেটিং থেকে চালু করুন। অ্যাপের ভেতরে রিমাইন্ডার তবুও আসবে।", "Notifications are blocked in the browser — enable them in site settings. Reminders will still appear inside the app.")}</div>` : "") +
      `<div class="remtop"><div class="tabs" style="margin:0">${[["up", bi("চালু", "Active"), nUp], ["done", bi("সম্পন্ন", "Done"), null], ["all", bi("সব", "All"), null]].map(([k, l, n]) => `<span class="chip ${k === tab ? "on" : ""}" data-t="${k}"><span>${l}</span>${n != null ? ` <b>${n}</b>` : ""}</span>`).join("")}</div>${nDue ? `<span class="tag t-due">${nDue} <span>টির সময় হয়েছে</span></span>` : ""}</div>
      <div class="rem-list" style="margin-top:12px">${tab !== "done" ? `<button class="card rem-add" id="rm-add"><span class="ri">${ico("plus")}</span><span><b>নতুন রিমাইন্ডার</b><small>পার্টির চেক, পেমেন্ট, অডিট বা যেকোনো কাজ — ছবি ও দিন বেছে দিন</small></span></button>` : ""}
      ${list.length ? list.map(r => { const due = !r.done && remDue(r) <= now; const ch = r.cheque_id && S.cheques.find(c => c.id === r.cheque_id); const gk = tab !== "done" && !r.done ? remBucket(r, now) : null, gh = gk && gk !== lastG ? (lastG = gk, `<div class="rem-grp g-${gk}">${ico(REM_BK()[gk][1])}<b>${REM_BK()[gk][0]}</b><span class="rem-grp-n">${list.filter(x => !x.done && remBucket(x, now) === gk).length}</span></div>`) : ""; return gh + `<div class="card rem ${due ? "due" : ""} ${r.done ? "dn" : ""}" data-hay="${esc(norm([r.title, r.note, REPEATS[r.repeat], FOR_ROLE[r.for_role]].join(" ")))}"><div class="ri">${ico(r.kind === "cheque" ? "list" : r.photo ? "cam" : "bell")}</div><div class="rt"><b>${esc(r.title)}</b>${r.note ? `<div class="mut sm">${esc(r.note)}</div>` : ""}
        <div class="rmeta"><span class="tag ${due ? "t-due" : ""}">${ico("clock").replace("<svg", '<svg width="12" height="12"')} ${new Date(remDue(r)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · ${r.done ? "সম্পন্ন" : relTime(remDue(r))}</span>${r.repeat !== "none" ? `<span class="tag">${REPEATS[r.repeat] || ""}</span>` : ""}<span class="tag">${FOR_ROLE[r.for_role] || ""}</span>${ch ? `<span class="tag t-mv">${esc(ch.code)} · ${ch.no} ${stTag(ch.status)}</span>` : ""}<span class="mut xs">${esc(r.created_by || "")}</span></div>${r.photo ? `<div class="rph" data-ph="${esc(r.photo)}"></div>` : ""}</div>
        <div class="ra">${r.done ? "" : `<button class="btn ok sm" data-dn="${r.id}">✓ সম্পন্ন</button>${due ? snoozeBtns(r.id) : ""}`}${r.cheque_id ? `<button class="btn sm" data-oc="${r.cheque_id}">চেক</button>` : ""}<button class="btn sm" data-ics="${r.id}" title="ফোনের ক্যালেন্ডারে অ্যালার্ম সহ যোগ করুন">${ico("cal")}</button><button class="btn sm ghost" data-ed="${r.id}" title="এডিট">${ico("edit")}</button>${S.me.role === "admin" ? `<button class="btn sm ghost" data-rm="${r.id}" title="মুছুন">${ico("trash")}</button>` : ""}</div></div>`; }).join("") : `<div class="card empty">${tab === "done" ? bi("কোনো সম্পন্ন রিমাইন্ডার নেই", "No completed reminders") : bi("এখনো কোনো রিমাইন্ডার নেই — উপরের \"নতুন রিমাইন্ডার\" চাপুন।", "No reminders yet — tap \"New reminder\" above.")}</div>`}</div>
      <div class="mut sm" style="margin-top:12px">💡 অ্যাপ পুরো বন্ধ থাকলেও অ্যালার্ম চাইলে ${ico("cal").replace("<svg", '<svg width="13" height="13" style="vertical-align:-2px"')} বাটন চাপুন — ফোনের ক্যালেন্ডারে অ্যালার্মসহ যোগ হবে।</div>`;
    $$("[data-t]", v).forEach(c => c.onclick = () => { tab = c.dataset.t; draw(); });
    $$("[data-lv]", v).forEach(c => c.onclick = () => { lv = lv === c.dataset.lv && c.classList.contains("dcx-stat") ? "all" : c.dataset.lv; draw(); });
    $("#rm-add2", v) && ($("#rm-add2", v).onclick = () => reminderModal(null, {}, draw));
    $("#rm-add", v) && ($("#rm-add", v).onclick = () => reminderModal(null, {}, draw));
    $("#rm-perm", v) && ($("#rm-perm", v).onclick = async () => { const p = await Notification.requestPermission(); if (p === "granted") sysNotify("✔ নোটিফিকেশন চালু হয়েছে", "রিমাইন্ডারের সময় এখানে জানাবে", "test"); draw(); });
    bindRemActions(v, draw);
    const qIn = $("#rm-q", v), filt = () => { const q = norm(rq); let a = 0, b = 0; $$("[data-hay]", v).forEach(el => { const ok = !q || el.dataset.hay.includes(q); el.hidden = !ok; if (ok) el.classList.contains("nb-it") ? a++ : b++; }); $$(".rem-grp", v).forEach(g => { let n = g.nextElementSibling, vis = false; while (n && !n.classList.contains("rem-grp")) { if (n.matches("[data-hay]") && !n.hidden) vis = true; n = n.nextElementSibling; } g.hidden = !!q && !vis; }); $("#rm-qn", v).textContent = q ? bi(`বোর্ডে ${a}টি · তালিকায় ${b}টি মিলেছে`, `${a} on the board · ${b} in the list`) : ""; };
    qIn.oninput = () => { rq = qIn.value; filt(); }; filt();
    if (document.activeElement === document.body && rq && innerWidth > 800) qIn.focus();
    $$("[data-ics]", v).forEach(b => b.onclick = () => icsFile(S.reminders.find(r => r.id === b.dataset.ics)));
    $$("[data-ed]", v).forEach(b => b.onclick = () => reminderModal(S.reminders.find(r => r.id === b.dataset.ed), {}, draw));
    $$("[data-rm]", v).forEach(b => b.onclick = async () => { if (!ask("এই রিমাইন্ডার মুছবেন?")) return; try { await API.deleteReminder(b.dataset.rm); S.reminders = S.reminders.filter(r => r.id !== b.dataset.rm); saveCache(); updateBell(); draw(); } catch (e) { toast(e.message, "err"); } });
    $$("[data-ph]", v).forEach(el => showPhoto(el, { photo: el.dataset.ph }));
  };
  draw(); updateBell();
}

/* =================== v6: settings (everyone) =================== */
async function vSettings(v) {
  const admin = S.me.role === "admin"; const sel = (id, opts, val) => `<select class="in" id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(val) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const hours = Array.from({ length: 15 }, (_, i) => i + 9).map(h => [h, `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? "PM" : "AM"}`]);
  const starts = allowed().filter(k => !["admin", "settings", "audit"].includes(k)).map(k => [k, ROUTES[k].t]);
  const perm = "Notification" in window ? Notification.permission : "na";
  let used = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); used += (localStorage.getItem(k) || "").length + k.length; } } catch { }
  /* v6.303: one profile card with the state of the app, a full-width section bar, then pairs of equal cards; every row is label + hint | control */
  const secs = [["sx-pf", "users", bi("প্রোফাইল", "Profile")], ["sx-ap", "sliders", bi("চেহারা", "Appearance")], ["sx-al", "bell", bi("সতর্কতা", "Alerts")], ["sx-sc", "shield", bi("নিরাপত্তা", "Security")], ["sx-dt", "save", bi("অ্যাপ ও ডাটা", "App & data")], ...(admin ? [["sx-ad", "gear", bi("Admin", "Admin")]] : [])];
  const en = LANG === "en", online = navigator.onLine, swReady = "serviceWorker" in navigator && !!navigator.serviceWorker.controller, wait = DEMO ? 0 : Outbox.count(), canPush = !DEMO && "serviceWorker" in navigator && "PushManager" in window;
  const sh = (ic, tone, title, sub) => `<div class="st-h"><span class="st-hi t-${tone}">${ico(ic)}</span><div><h3>${title}</h3><small>${sub}</small></div></div>`;
  const srow = (id, label, hint, control, cls = "") => `<div class="st-row ${cls}"><div class="st-rl"><label ${/class="st-seg"/.test(control) ? `id="${id}-l"` : `for="${id}"`}>${label}</label>${hint ? `<small>${hint}</small>` : ""}</div><div class="st-rc">${control}</div></div>`;
  /* two or three choices: all of them visible; the change event of the radio reaches the element with the id, like a select */
  const seg = (id, opts, val) => `<div class="st-seg" id="${id}" role="radiogroup" aria-labelledby="${id}-l">${opts.map(([k, l]) => `<label><input type="radio" name="${id}" value="${k}" ${String(k) === String(val) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;
  const tile = (to, ic, label, value, cls = "", id = "") => `<button type="button" class="st-tile ${cls}" data-jump="${to}"${id ? ` id="${id}"` : ""}><span class="st-ti">${ico(ic)}</span><span><small>${label}</small><b>${value}</b></span></button>`;
  const lockTxt = m => !m ? bi("বন্ধ", "Off") : m === 60 ? bi("১ ঘণ্টা", "1 hour") : bi(`${["১", "৫", "১০", "১৫", "৩০"][[1, 5, 10, 15, 30].indexOf(m)] || m} মিনিট`, `${m} min`);
  v.innerHTML = head("সেটিংস", `<button class="btn" id="st-wn" type="button">${ico("bulb")} ${bi("কী নতুন", "What's new")}</button><button class="btn" id="st-lock" type="button">${ico("lock")} ${bi("এখনই লক", "Lock now")}</button>${isStandalone() ? "" : `<button class="btn" id="st-inst" type="button">${ico("dl")} ${bi("অ্যাপ ইনস্টল", "Install app")}</button>`}`) + `<div class="card st-sum" id="sx-pf"><div class="st-me">${avaEl(S.me.id, S.me.name, S.me.email, "xl")}<div class="st-id"><b>${esc(S.me.name)} <span class="pill">${esc(S.me.role)}</span></b><small>${esc(S.me.email)}</small><div class="st-btns"><button class="btn pri" id="pf-up" type="button">${ico("cam")} ${bi("ছবি দিন", "Upload photo")}</button><button class="btn ${avaMap()[S.me.id] ? "" : "hide"}" id="pf-rm" type="button">${ico("trash")} ${bi("মুছুন", "Remove")}</button><input type="file" id="pf-f" accept="image/*" hidden></div></div></div>
      <div class="st-nm"><label class="f" for="st-nm">${bi("আপনার নাম", "Your name")} <span class="mut">${bi("(এন্ট্রিতে \"কে করেছে\" হিসেবে বসে)", "(shown as \"entered by\")")}</span></label><div class="st-inline"><input class="in" id="st-nm" value="${esc(S.me.name || "")}"><button class="btn pri" id="st-nm-s">${ico("save")} ${bi("সেভ", "Save")}</button></div></div>
    <div class="st-tiles">
      ${tile("sx-dt", "net", bi("সংযোগ", "Connection"), online ? bi("অনলাইন", "Online") : bi("অফলাইন", "Offline"), online ? "gr" : "rd")}
      ${tile("sx-dt", "refresh", bi("সিঙ্ক", "Sync"), wait ? bi(`${wait}টি বাকি`, `${wait} waiting`) : bi("সব সিঙ্ক হয়েছে", "All synced"), wait ? "am" : "gr")}
      ${tile("sx-al", "bell", bi("নোটিফিকেশন", "Notifications"), perm === "granted" ? bi("চালু", "On") : bi("বন্ধ", "Off"), perm === "granted" ? "gr" : "am")}
      ${tile("sx-sc", "shield", bi("দুই ধাপের যাচাই", "2-step verification"), "—", "", "st-t2")}
      ${tile("sx-sc", "lock", bi("অটো-লক", "Auto-lock"), lockTxt(lockMin()), lockMin() ? "gr" : "am", "st-tl")}</div></div>
   <nav class="st-nav" aria-label="${bi("সেটিংস বিভাগ", "Settings sections")}">${secs.map(([id, ic, l], i) => `<button type="button" class="${i ? "" : "on"}" data-jump="${id}">${ico(ic)}<span>${l}</span></button>`).join("")}</nav>
   <div class="setg">
   <div class="card" id="sx-ap">${sh("sliders", "bl", bi("দেখতে কেমন", "Appearance"), bi("থিম, ভাষা, লেখা ও শুরুর পাতা", "Theme, language, text and start page"))}<div class="st-rows">
     ${srow("st-th", bi("থিম", "Theme"), bi("লাইট বা ডার্ক", "Light or dark"), seg("st-th", [["light", bi("লাইট", "Light")], ["dark", bi("ডার্ক", "Dark")]], getTheme()))}
     ${srow("st-lg", bi("ভাষা", "Language"), bi("মেনু ও লেবেলের ভাষা", "Menus and labels"), seg("st-lg", [["bn", "বাংলা"], ["en", "English"]], LANG))}
     ${srow("st-fs", bi("লেখার আকার", "Text size"), bi("পুরো অ্যাপে", "Across the app"), seg("st-fs", [["small", bi("ছোট", "Small")], ["normal", bi("স্বাভাবিক", "Normal")], ["large", bi("বড়", "Large")]], PREFS.font))}
     ${srow("st-cp", bi("টেবিল", "Tables"), bi("সারির ঘনত্ব", "Row density"), seg("st-cp", [["0", bi("আরামদায়ক", "Comfortable")], ["1", bi("ঘন", "Compact")]], PREFS.compact ? 1 : 0))}
     ${srow("st-rm", bi("মোশন ও অ্যানিমেশন", "Motion & animations"), bi("কম মোশনে সব স্থির থাকে", "Reduced motion keeps things still"), seg("st-rm", [["0", bi("স্বাভাবিক", "Normal")], ["1", bi("কম মোশন", "Reduced")]], PREFS.reduceMotion ? 1 : 0))}
     ${srow("st-start", bi("শুরুর পাতা", "Start page"), bi("অ্যাপ খুললে কোন পাতা", "Page shown when the app opens"), sel("st-start", starts, PREFS.start))}
     <div id="st-bot" hidden></div></div></div>
   <div class="card" id="sx-al">${sh("bell", "am", bi("রিমাইন্ডার ও সতর্কতা", "Reminders & alerts"), bi("কখন ও কীভাবে মনে করিয়ে দেবে", "When and how you are reminded"))}<div class="st-rows">
     ${srow("st-ch", bi("ব্যাংক ক্লোজিং বাকি", "Bank closing pending"), bi("এই সময়ের পরে সতর্কতা", "Alert after this time"), sel("st-ch", hours, PREFS.closingHour))}
     ${srow("st-cs", bi("ক্যাশ রেকর্ড বাকি", "Cash record pending"), bi("এই সময়ের পরে সতর্কতা", "Alert after this time"), sel("st-cs", hours, PREFS.cashHour))}
     ${srow("st-pd", bi("Pending চেক", "Pending cheques"), bi("কত দিন Pending হলে সতর্কতা", "Alert after this many days"), sel("st-pd", [[2, bi("২ দিন", "2 days")], [3, bi("৩ দিন", "3 days")], [5, bi("৫ দিন", "5 days")], [7, bi("৭ দিন", "7 days")]], PREFS.pendDays))}
     ${srow("st-snd", bi("শব্দ", "Sound"), bi("সতর্কতার সময় বিপ", "Beep with alerts"), seg("st-snd", [["1", bi("চালু", "On")], ["0", bi("বন্ধ", "Off")]], PREFS.sound ? 1 : 0))}
     ${srow("st-fri", bi("শুক্রবার", "Friday"), bi("আগের/পরের দিনের বাটনে", "For the previous/next day buttons"), seg("st-fri", [["1", bi("বন্ধ দিন", "Day off")], ["0", bi("কর্মদিবস", "Working day")]], PREFS.skipFri ? 1 : 0))}
     <div class="st-row"><div class="st-rl"><b>${bi("অ্যাপ খোলা থাকলে নোটিফিকেশন", "Notifications while the app is open")}</b><small>${perm === "denied" ? bi("ব্রাউজারে বন্ধ করা আছে; সাইট সেটিংস থেকে Allow করুন", "Blocked in the browser; allow them in site settings") : bi("এই ডিভাইসের পর্দায়", "On this device's screen")}</small></div><div class="st-rc st-btns">${perm === "default" ? `<button class="btn pri" id="st-np">${bi("চালু করুন", "Turn on")}</button>` : ""}<button class="btn" id="st-nt">${ico("pulse")} ${bi("পরীক্ষা", "Test")}</button></div></div>
     ${canPush ? `<div class="st-row" id="st-push"></div>` : ""}</div></div>
   <div class="card" id="sx-sc">${sh("shield", "rd", bi("নিরাপত্তা", "Security"), bi("পাসওয়ার্ড, দুই ধাপের যাচাই ও অটো-লক", "Password, 2-step verification and auto-lock"))}<div class="st-rows">
     ${DEMO ? "" : srow("st-pw", bi("নতুন পাসওয়ার্ড", "New password"), bi("কমপক্ষে ১০ অক্ষর", "At least 10 characters"), `<div class="st-inline"><input class="in" type="password" id="st-pw" autocomplete="new-password"><button class="btn" id="st-pw-s">${ico("key")} ${bi("বদলান", "Change")}</button></div>`, "wide") + `<div class="st-row" id="st-mfa"></div>`}
     ${srow("st-lk", bi("অটো-লক", "Auto-lock when idle"), bi("শুধু এই ডিভাইসে। শর্টকাট: Ctrl+Shift+L", "This device only. Shortcut: Ctrl+Shift+L"), sel("st-lk", [0, 1, 5, 10, 15, 30, 60].map(m => [m, lockTxt(m)]), lockMin()))}</div></div>
   <div class="card" id="sx-dt">${sh("save", "gr", bi("অ্যাপ ও ডাটা", "App & data"), bi("সংস্করণ, সিঙ্ক ও এই ডিভাইসের কপি", "Version, sync and the copy on this device"))}<div class="st-rows">
     <div class="st-row"><div class="st-rl"><b>${bi("সংস্করণ", "Version")} ${esc(appVer())}</b><small>${dmy(RELEASE_NOTES[0].d)} · ${bi("নতুন সংস্করণ নিজে থেকেই আসে", "New versions arrive by themselves")}</small></div><div class="st-rc st-btns"><button class="btn" id="st-upd">${ico("refresh")} ${bi("আপডেট দেখুন", "Check for update")}</button></div></div>
     <div class="st-row"><div class="st-rl"><b>${bi("সিঙ্ক", "Sync")}</b><small>${bi("বাকি এন্ট্রি পাঠিয়ে নতুন ডাটা আনে", "Sends waiting entries and loads fresh data")}</small></div><div class="st-rc st-btns"><button class="btn" id="st-sync">${ico("clock")} ${bi("এখনই সিঙ্ক", "Sync now")}</button></div></div>
     ${!DEMO && Outbox.deadCount() ? `<div class="st-row"><div class="st-rl"><b class="rd">${bi("সিঙ্ক ব্যর্থ", "Rejected entries")}: ${Outbox.deadCount()}</b><small>${bi("সার্ভার নেয়নি; দেখে ঠিক করুন", "The server refused them; please review")}</small></div><div class="st-rc st-btns"><button class="btn bad" id="st-dead">${bi("দেখুন", "Review")}</button></div></div>` : ""}
     <div class="st-row"><div class="st-rl"><b>${bi("এই ডিভাইসের কপি", "Copy on this device")}: ${(used / 1024).toFixed(0)} KB</b><small>${swReady ? bi("অফলাইনেও চলে। মুছলে সার্ভারের ডাটা ঠিক থাকে।", "Works offline. Clearing it does not touch server data.") : bi("অফলাইন কপি এখনো তৈরি হয়নি", "The offline copy is not ready yet")}</small></div><div class="st-rc st-btns"><button class="btn bad" id="st-clr">${ico("trash")} ${bi("মুছে রিলোড", "Clear & reload")}</button></div></div></div></div>
   ${admin ? `<div class="card st-admin" id="sx-ad">${sh("gear", "bl", bi("Admin শর্টকাট", "Admin shortcuts"), bi("দ্রুত অ্যাডমিন কাজ", "Jump to Admin tasks"))}<div class="st-short">
     <a href="#/admin?tab=usr"><span>${ico("users")}</span><b>${bi("ব্যবহারকারী", "Users")}</b><small>${bi("রোল ও অনুমতি", "Roles and permissions")}</small></a>
     <a href="#/admin?tab=acc"><span>${ico("bank")}</span><b>${bi("অ্যাকাউন্ট", "Accounts")}</b><small>${bi("ব্যাংক ও দৈনিক ক্লোজিং", "Banks and daily closing")}</small></a>
     <a href="#/admin?tab=audit"><span>${ico("list")}</span><b>${bi("অডিট লগ", "Audit log")}</b><small>${bi("কে কী বদলেছে", "Who changed what")}</small></a>
     <a href="#/admin?tab=backup"><span>${ico("save")}</span><b>${bi("ব্যাকআপ", "Backup")}</b><small>${bi("Setup-এর ভেতরে", "Inside Setup")}</small></a>
     <a href="#/books"><span>${ico("book")}</span><b>${bi("চেক বই", "Cheque Books")}</b><small>${bi("বই ও পাতা", "Books and leaves")}</small></a></div></div>` : ""}</div>`;
  const g = id => $("#" + id, v);
  let hold = 0; const mark = id => $$(".st-nav [data-jump]", v).forEach(b => b.classList.toggle("on", b.dataset.jump === id));   /* a pressed section stays marked, also where the page is too short to bring it to the top */
  $$("[data-jump]", v).forEach(b => b.onclick = () => { const el = $("#" + b.dataset.jump, v); if (el) { hold = Date.now() + 1200; mark(b.dataset.jump); el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("st-flash"); setTimeout(() => el.classList.remove("st-flash"), 1200); } });
  if ("IntersectionObserver" in window) { const seen = new Map(), io = new IntersectionObserver(es => { if (!v.isConnected || !$(".st-nav", v)) return io.disconnect(); es.forEach(e => seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null)); const top = [...seen].filter(([, t]) => t != null).sort((a, b) => a[1] - b[1])[0]; if (top && Date.now() > hold) mark(top[0]); }, { rootMargin: "-120px 0px -45% 0px" }); secs.forEach(([id]) => { const el = $("#" + id, v); if (el) io.observe(el); }); }
  { const f = g("pf-f"), rm = g("pf-rm"); g("pf-up").onclick = () => f.click();
    f.onchange = async () => { const f0 = f.files[0]; f.value = ""; if (!f0) return; const file = await pickImage(f0, { title: LANG === "en" ? "Crop profile picture" : "প্রোফাইল ছবি ক্রপ", aspect: 1, aspects: [], circle: true, face: true, allowFull: false, maxSide: 512 }, f); if (!file) return; const b = g("pf-up"); b.disabled = true; try { const img = await imgToAvatar(file); await API.setAvatar(img); avaMap()[S.me.id] = img; try { localStorage.setItem("nabiad_ava_" + S.me.id, img); } catch { } refreshAvatars(); rm.classList.remove("hide"); toast(LANG === "en" ? "✔ Photo updated" : "✔ ছবি সেভ হয়েছে"); } catch (e) { toast(/function|does not exist/i.test(e.message) ? bi("schema_v6.sql-এর v6.41 অংশ চালানো হয়নি", "The v6.41 part of schema_v6.sql has not been run") : e.message, "err"); } b.disabled = false; };
    rm.onclick = async () => { if (!ask(LANG === "en" ? "Remove your profile picture?" : "প্রোফাইল ছবি মুছে ফেলবেন?")) return; try { await API.setAvatar(null); delete avaMap()[S.me.id]; try { localStorage.removeItem("nabiad_ava_" + S.me.id); } catch { } refreshAvatars(); rm.classList.add("hide"); toast(LANG === "en" ? "✔ Photo removed" : "✔ ছবি মুছে ফেলা হয়েছে"); } catch (e) { toast(e.message, "err"); } }; }
  g("st-nm-s").onclick = async () => { const n = g("st-nm").value.trim(); if (!n) return toast("নাম লিখুন", "err"); try { await API.setMyName(n); S.me.name = n; saveCache(); shell(); route(); toast("✔ নাম সেভ হয়েছে"); } catch (e) { toast(/function|does not exist/i.test(e.message) ? bi("schema_v3.sql চালানো বাকি", "schema_v3.sql has not been run yet") : e.message, "err"); } };
  g("st-pw-s") && (g("st-pw-s").onclick = async () => { const p = g("st-pw").value; if (p.length < 10) return toast(bi("পাসওয়ার্ড কমপক্ষে ১০ অক্ষর", "Password must be at least 10 characters"), "err"); try { await API.changePassword(p); g("st-pw").value = ""; toast("✔ পাসওয়ার্ড বদলানো হয়েছে"); } catch (e) { toast(e.message, "err"); } });
  g("st-th").onchange = e => setTheme(e.target.value); g("st-lg").onchange = e => setLang(e.target.value);
  g("st-lk").onchange = e => { try { localStorage.setItem(LOCK_KEY, e.target.value); } catch { } lastAct = Date.now(); { const t = g("st-tl"), m = lockMin(); t.className = "st-tile " + (m ? "gr" : "am"); $("b", t).textContent = lockTxt(m); } toast(LANG === "en" ? "✔ Saved" : "✔ সেভ হয়েছে"); };
  g("st-lock").onclick = () => lockNow();
  if (g("st-push")) { const paintP = async () => { const box = g("st-push"); if (!box) return; let m = null; try { m = await API.pushMine(); } catch (e) { } const on = !!(m && m.row), denied = "Notification" in window && Notification.permission === "denied";
    box.innerHTML = `<div class="st-rl"><b>${bi("অ্যাপ বন্ধ থাকলেও (Push)", "Also when the app is closed (push)")}</b><small>${denied ? bi("ব্রাউজারে বন্ধ করা আছে; সাইট সেটিংস থেকে Allow করুন", "Blocked in the browser; allow them in site settings") : bi("Boss/Admin রাত ৮টায় সারাংশ পান। iPhone-এ আগে Home Screen-এ Add করুন।", "Boss/Admin get a summary at 8 pm. On iPhone, add the app to the Home Screen first.")}</small>${on ? `<label class="euac st-sw"><span>${bi("রাতের সারাংশ", "Nightly summary")}</span><span class="sw"><input type="checkbox" id="st-pushs" ${m.row.summary ? "checked" : ""}><i></i></span></label>` : ""}</div><div class="st-rc st-btns"><button class="btn ${on ? "bad" : "pri"}" id="st-pushb">${on ? bi("বন্ধ করুন", "Turn off") : bi("চালু করুন", "Turn on")}</button>${on ? `<button class="btn" id="st-pusht">${ico("bell")} ${bi("টেস্ট", "Test")}</button>` : ""}</div>`;
    g("st-pushb").onclick = async () => { try { if (on) { await API.pushOff(m.sub.endpoint); await m.sub.unsubscribe(); } else { const perm = await Notification.requestPermission(); if (perm !== "granted") { toast(bi("অনুমতি দেওয়া হয়নি", "Permission not granted"), "err"); return paintP(); } const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID_PUB) }); await API.pushOn(sub); toast(bi("✔ নোটিফিকেশন চালু হয়েছে", "✔ Notifications on")); } } catch (e) { toast(e.message || String(e), "err"); } paintP(); };
    if (g("st-pusht")) g("st-pusht").onclick = async () => { try { const r = await API.pushTest(); toast(r && r.ok ? bi("✔ টেস্ট পাঠানো হয়েছে", "✔ Test sent") : bi("পাঠানো যায়নি — একটু পরে আবার চেষ্টা করুন", "Not delivered — try again"), r && r.ok ? "ok" : "err"); } catch (e) { toast(e.message || String(e), "err"); } };
    if (g("st-pushs")) g("st-pushs").onchange = async e => { try { await API.pushSummary(m.sub.endpoint, e.target.checked); } catch (er) { toast(er.message, "err"); } }; }; paintP(); }
  if (g("st-mfa")) { const en = LANG === "en", paint = async () => { const f = await API.mfaFactor().catch(() => null), box = g("st-mfa"); if (!box) return;
    { const t = g("st-t2"); t.className = "st-tile " + (f ? "gr" : "am"); $("b", t).textContent = f ? bi("চালু", "On") : bi("বন্ধ", "Off"); }
    box.innerHTML = `<div class="st-rl"><b>${bi("দুই ধাপের যাচাই (2FA)", "2-step verification (2FA)")}</b><small>${bi("লগইনে ফোনের ৬ অঙ্কের কোড লাগে। Admin ও Boss চালু রাখুন।", "A 6-digit code from your phone at sign-in. Keep it on for Admin and Boss.")}</small></div><div class="st-rc st-btns"><button class="btn ${f ? "bad" : "pri"}" id="st-mfab">${f ? bi("বন্ধ করুন", "Turn off") : bi("চালু করুন", "Turn on")}</button></div>`;
    g("st-mfab").onclick = async () => { if (!f) return mfaEnrollModal(paint); if (!ask(en ? "Turn off 2FA?" : "2FA বন্ধ করবেন?")) return; try { const { error } = await sb.auth.mfa.unenroll({ factorId: f.id }); if (error) throw error; toast(en ? "✔ 2FA is off" : "✔ 2FA বন্ধ হয়েছে"); paint(); } catch (e) { toast(e.message || String(e), "err"); } }; }; paint(); }
  window.RarBot?.settings(g("st-bot"));   /* the bot's colour; when the bot loads later it fills this itself */
  g("st-fs").onchange = e => savePrefs({ font: e.target.value }); g("st-cp").onchange = e => savePrefs({ compact: e.target.value === "1" }); g("st-start").onchange = e => { savePrefs({ start: e.target.value }); toast("✔ সেভ হয়েছে"); }; g("st-rm").onchange = e => { savePrefs({ reduceMotion: e.target.value === "1" }); toast(bi("✔ সেভ হয়েছে", "✔ Saved")); };
  g("st-ch").onchange = e => { savePrefs({ closingHour: +e.target.value }); updateBell(); }; g("st-cs").onchange = e => { savePrefs({ cashHour: +e.target.value }); updateBell(); };
  g("st-pd").onchange = e => { savePrefs({ pendDays: +e.target.value }); refreshBadges(); }; g("st-snd").onchange = e => savePrefs({ sound: e.target.value === "1" }); g("st-fri").onchange = e => savePrefs({ skipFri: e.target.value === "1" });
  if (g("st-np")) g("st-np").onclick = async () => { await Notification.requestPermission(); vSettings(v); };
  g("st-nt").onclick = () => { if (PREFS.sound) beep(); sysNotify(bi("🔔 পরীক্ষা — Nabiad", "🔔 Test — Nabiad"), bi("নোটিফিকেশন ঠিকমতো কাজ করছে", "Notifications are working"), "test"); toast(bi("পরীক্ষার নোটিফিকেশন পাঠানো হয়েছে", "Test notification sent")); };
  g("st-dead") && (g("st-dead").onclick = deadModal);
  g("st-wn").onclick = whatsNew;
  if (S.stJump) { const id = S.stJump; S.stJump = null; setTimeout(() => $(`.st-nav [data-jump="${id}"]`, v)?.click(), 420); }   /* opened from the profile menu */
  g("st-sync").onclick = async () => { if (DEMO) return toast(bi("DEMO মোড", "DEMO mode")); await Outbox.flush(); await reload(); toast("✔ সিঙ্ক ও রিফ্রেশ হয়েছে"); };
  g("st-upd").onclick = async () => {
    toast(bi("নতুন সংস্করণ খোঁজা হচ্ছে…", "Checking for update…"));
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      const sw = reg?.installing || reg?.waiting;
      if (sw && sw.state !== "activated") {
        await Promise.race([new Promise(r => sw.addEventListener("statechange", () => { if (["activated", "redundant"].includes(sw.state)) r(); })), new Promise(r => setTimeout(r, 4000))]);
      }
    } catch { }
    location.reload();
  };
  g("st-inst") && (g("st-inst").onclick = installModal);
  g("st-clr").onclick = () => { if (Outbox.count() && !ask(bi(`${Outbox.count()}টি এন্ট্রি এখনো সিঙ্ক হয়নি — আউটবক্স রেখে ক্যাশ মুছবেন?`, `${Outbox.count()} entries are not synced yet — clear cache while preserving the outbox?`))) return; if (!ask(bi("এই ডিভাইসের জমা কপি মুছে রিলোড করবেন?", "Clear this device's saved copy and reload?"))) return; clearUserStorage(); location.reload(); };
}

/* ---------- auto update: every open app notices a new release within minutes ---------- */
const RUN_V = document.querySelector('script[src^="src/app.js"]')?.getAttribute("src")?.split("v=")[1] || "";
const pwa = {phase:"checking", pending:null};
function pwaStatus(phase) {
  pwa.phase = phase;
  window.dispatchEvent(new Event("pwa-state"));
}
function verifyOfflineShell(worker, repair) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = (ready = false) => { clearTimeout(timer); channel.port1.close(); resolve(ready); };
    const timer = setTimeout(finish, repair ? 12000 : 1800);
    channel.port1.onmessage = ({data}) => finish(data?.version === RUN_V && data.ready === true);
    try { worker.postMessage({type:"nabiad-offline-status", repair}, [channel.port2]); }
    catch { finish(); }
  });
}
function preparePwa(retry = false) {
  if (!navigator.serviceWorker || !window.isSecureContext) return pwaStatus("unsupported");
  if (pwa.pending) return pwa.pending;
  const sw = navigator.serviceWorker;
  pwa.pending = (async () => {
    try {
      pwaStatus("checking");
      const reg = navigator.onLine ? await sw.register("sw.js", {updateViaCache:"none"}) : await sw.getRegistration();
      if (retry && reg && navigator.onLine) await reg.update().catch(() => {});
      const installing = reg?.installing;
      if (installing) installing.addEventListener("statechange", () => {
        if (["activated","redundant"].includes(installing.state)) {
          Promise.resolve(pwa.pending).then(() => preparePwa());
        }
      });
      if (sw.controller && await verifyOfflineShell(sw.controller, retry && navigator.onLine)) return pwaStatus("ready");
      pwaStatus(installing && installing.state !== "redundant" ? "installing" : "unavailable");
    } catch {
      pwaStatus("unavailable");
    }
  })().finally(() => { pwa.pending = null; });
  return pwa.pending;
}
function paintOfflineStatus(target, row) {
  const cached = S.me?.id && readCache()?.u === S.me.id;
  const state = pwa.phase === "ready" && !cached ? "data" : pwa.phase;
  const messages = {
    ready: bi("অ্যাপ ও সর্বশেষ সিঙ্কের ডাটা এই ডিভাইসে প্রস্তুত।","App and last synced data are ready on this device."),
    data: bi("অফলাইন অ্যাপ প্রস্তুত। ডাটা রাখতে অনলাইনে সিঙ্ক করুন।","App cached. Sync online to keep a copy of your data."),
    installing: bi("অফলাইনের জন্য অ্যাপ প্রস্তুত হচ্ছে…","Preparing the app for offline use…"),
    checking: bi("অফলাইন ক্যাশ পরীক্ষা হচ্ছে…","Checking the offline cache…"),
    unsupported: bi("এই ব্রাউজারে HTTPS বা service worker পাওয়া যাচ্ছে না।","HTTPS or service worker support is unavailable in this browser."),
    unavailable: navigator.onLine ? bi("অফলাইন ক্যাশ প্রস্তুত হয়নি। আবার পরীক্ষা করুন।","Offline cache is not ready. Recheck status.")
      : bi("এই ডিভাইসের অফলাইন ক্যাশ যাচাই করতে ইন্টারনেট লাগবে।","Connect to the internet to check this device’s offline cache.")
  };
  target.innerHTML = row(state === "ready",bi("অফলাইন মোড (PWA)","Offline mode (PWA)"),messages[state]);
}
navigator.serviceWorker?.addEventListener("controllerchange", () => {
  Promise.resolve(pwa.pending).then(() => preparePwa());
});
window.addEventListener("online", () => preparePwa());
preparePwa();

let updReady = "", updBusy = false, DIRTY = false;
document.addEventListener("input", e => { if (e.target.closest?.("#view, .modal")) DIRTY = true; }, true);
async function checkUpdate() {
  if (updBusy || updReady || !navigator.onLine || !RUN_V) return; updBusy = true;
  try { const t = await (await fetch("index.html?u=" + Date.now(), { cache: "no-store" })).text(); const m = t.match(/app\.js\?v=([\w.\-]+)/); if (m && m[1] !== RUN_V) onUpdate(m[1]); }
  catch { } finally { updBusy = false; }
}
function onUpdate(v) {
  updReady = v; navigator.serviceWorker?.getRegistration().then(r => r && r.update()).catch(() => { });
  if (document.hidden && !DIRTY && !Outbox.busy) return location.reload();   // nobody is looking and nothing is typed → update silently
  if ($("#updbar")) return;
  const el = document.createElement("div"); el.id = "updbar";
  el.innerHTML = `<span>🚀 <b>নতুন আপডেট এসেছে</b> <span class="mut xs">v${esc(v)}</span></span><button class="btn sm pri" id="upd-go">এখনই আপডেট</button><button class="iconbtn" id="upd-x" title="পরে">✕</button>`;
  document.body.appendChild(el);
  $("#upd-go").onclick = () => { if (DIRTY && !ask(bi("এই পাতায় লেখা কিছু সেভ হয়নি — আপডেট করলে তা হারাতে পারে (ক্লোজিং/ক্যাশের ড্রাফট নিরাপদ থাকবে)। আপডেট করবেন?", "Some of what you typed on this page is not saved — updating may lose it (Closing/Cash drafts stay safe). Update now?"))) return; location.reload(); };
  $("#upd-x").onclick = () => el.remove();
}
setTimeout(checkUpdate, 8000); setInterval(checkUpdate, 3 * 60 * 1000);
window.addEventListener("online", () => setTimeout(checkUpdate, 2000));
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (updReady && !DIRTY && !Outbox.busy) location.reload(); } else checkUpdate(); });

/* ---------- v6.45: Excel cheque import · party ledger ---------- */
const bi = (bn, en) => LANG === "en" ? en : bn;
const VAPID_PUB = "BAu_jln2X-7dGMt7X2w_GeqjYbgieXX1Db-4zBx5ff-U2e2y6951Gdov3pk8v9qTcJTZbybpi4Fi88ldkgGfAl0";
const b64u = s => { const p = "=".repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
try { navigator.serviceWorker && navigator.serviceWorker.addEventListener("message", e => { const g = e.data && e.data.go; if (g && /^#\//.test(g)) location.hash = g; }); } catch (e) { }
async function readSheetFile(file) { await loadScript("vendor/xlsx.min.js"); const wb = XLSX.read(await file.arrayBuffer(), { type: "array" }); const ws = wb.Sheets[wb.SheetNames[0]]; return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }); }
function toIsoDate(v) {
  if (v === "" || v == null) return "";
  if (typeof v === "number") { if (!Number.isFinite(v) || v < 20000 || v > 80000) return ""; return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); }
  const s = chequeDigits(v); let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:$|[T ]\d)/), y, mo, d;
  if (m) { y = m[1]; mo = +m[2]; d = +m[3]; } else if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?:$|[T ]\d)/))) { d = +m[1]; mo = +m[2]; y = m[3].length === 2 ? "20" + m[3] : m[3]; } else return "";
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  return validChequeDate(date) ? date : "";
}
const colOf = (head, names) => { const hs = head.map(chequeSearchKey); for (const n of names) { const i = hs.indexOf(chequeSearchKey(n)); if (i >= 0) return i; } return -1; };
const findAcc = v => { const k = norm(v); if (!k) return null; return S.accounts.find(a => norm(a.code) === k) || S.accounts.find(a => a.acno && norm(a.acno) === k) || null; };
const findPurpose = v => { const k = String(v || "").split(" (")[0].trim().toLowerCase(); if (!k) return null; return allPurposes(true).find(p => p.split(" (")[0].trim().toLowerCase() === k) || null; };

function chequeImportModal(after) {
  const CH = ["Date", "A/C Code", "Cheque No", "Amount", "Purpose", "Cash Taker", "To A/C", "Remarks"];
  modal(`<h2>📥 ${bi("Excel থেকে চেক ইম্পোর্ট", "Import cheques from Excel")}</h2>
    <div class="row"><button class="btn" id="ci-t">${ico("dl")} ${bi("টেমপ্লেট", "Template")}</button><button class="btn pri" type="button" id="ci-pick">${ico("plus")} ${bi("ফাইল বাছুন", "Choose file")}</button><input type="file" id="ci-f" accept=".xlsx,.xls,.csv" hidden></div>
    <div id="ci-out" style="margin-top:12px"></div><p id="ci-msg" class="hint" role="status"></p>
    <div class="modal-actions"><button class="btn pri hide" id="ci-go">${ico("save")} <span id="ci-gl"></span></button><button class="btn" id="ci-x">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
    const file = $("#ci-f", root), out = $("#ci-out", root), pick = $("#ci-pick", root);
    pick.onclick = () => file.click();
    const go = $("#ci-go", root), label = $("#ci-gl", root), message = $("#ci-msg", root);
    let readId = 0;
    $("#ci-x", root).onclick = close;
    $("#ci-t", root).onclick = () => exportXlsx({ Cheques: [CH, [today(), (S.accounts[0] || {}).code || "PBL-483", 1234567, 50000, "Supplier Payment", "", "", "bill 101"], [today(), (S.accounts[0] || {}).code || "PBL-483", 1234568, 0, "Cancelled/Spoiled", "", "", ""]], Notes: [["Purpose must match one of the purposes in the app (see Manage on Cheque Posting). Date: dd-mm-yyyy or yyyy-mm-dd. Cash Taker / To A/C only for cash withdrawal / own transfer rows."]] }, "Cheque_Import_Template.xlsx");
    file.onchange = async () => {
      const f = file.files[0]; file.value = ""; if (!f) return;
      const id = ++readId;
      go.classList.add("hide"); go.onclick = null;
      message.textContent = "";
      out.innerHTML = `<div class="mut">${bi("পড়া হচ্ছে…", "Reading…")}</div>`;
      let aoa;
      try { aoa = await readSheetFile(f); }
      catch (er) {
        if (id === readId && out.isConnected) out.innerHTML = `<div class="alert rd">${esc(er.message || er)}</div>`;
        return;
      }
      if (id !== readId || !out.isConnected) return;
      const hi = aoa.findIndex(r => r.some(c => ["chequeno", "chqno", "chequenumber"].includes(chequeSearchKey(c)))); if (hi < 0) return out.innerHTML = `<div class="alert rd">${bi("হেডার সারি পাওয়া যায়নি। টেমপ্লেটের কলাম নাম ব্যবহার করুন।", "Header row not found. Use the template column names.")}</div>`;
      const H = aoa[hi], c = { d: colOf(H, ["Date", "Cheque Date", "তারিখ"]), a: colOf(H, ["A/C Code", "AC Code", "Code", "Account"]), n: colOf(H, ["Cheque No", "Chq No", "Cheque Number"]), m: colOf(H, ["Amount", "Taka", "টাকা"]), p: colOf(H, ["Purpose", "খাত"]), t: colOf(H, ["Cash Taker", "Taker"]), o: colOf(H, ["To A/C", "To AC"]), r: colOf(H, ["Remarks", "Note", "মন্তব্য"]) };
      if (c.a < 0 || c.n < 0 || c.m < 0 || c.p < 0 || c.d < 0) return out.innerHTML = `<div class="alert rd">${bi("Date, A/C Code, Cheque No, Amount, Purpose কলাম লাগবে", "Columns Date, A/C Code, Cheque No, Amount, Purpose are required")}</div>`;
      const existing = new Set(S.cheques.map(row => `${row.code}|${row.no}`)), seen = new Set(), rows = [];
      aoa.slice(hi + 1).forEach((r, i) => {
        if (r.every(x => x === "")) return; const line = hi + i + 2, errs = [];
        const date = toIsoDate(r[c.d]); if (!date) errs.push(bi("তারিখ ঠিক নয়", "bad date"));
        const acc = findAcc(r[c.a]); if (!acc) errs.push(bi("A/C Code নেই", "unknown A/C"));
        const no = chequeNumber(r[c.n]); if (!no) errs.push(bi("চেক নং ঠিক নয়", "invalid cheque number"));
        const value = chequeDigits(r[c.m]), amount = chequeAmount(value);
        const purpose = findPurpose(r[c.p]); if (!purpose) errs.push(bi("খাত মেলেনি", "purpose not found"));
        const k = purpose ? purposeKey(purpose) : "";
        if (k === "cancel" ? value && amount !== 0 : !(amount > 0)) errs.push(bi("টাকার অঙ্ক ঠিক নয়", "invalid amount"));
        const taker = c.t >= 0 ? String(r[c.t]).trim() : "", toac = c.o >= 0 ? String(r[c.o]).trim() : "", rem = c.r >= 0 ? String(r[c.r]).trim() : "";
        if (k === "cash" && !taker) errs.push(bi("কে তুলেছে লিখুন", "Cash Taker required"));
        let toAcc = null; if (k === "own") { toAcc = findAcc(toac); if (!toAcc) errs.push(bi("To A/C দিন (নিজ অ্যাকাউন্ট)", "To A/C required")); else if (acc && toAcc.code === acc.code) errs.push(bi("From ও To একই", "From = To")); }
        if (acc && no) {
          const key = acc.code + "|" + no;
          if (existing.has(key)) errs.push(bi("আগেই এন্ট্রি আছে", "already exists"));
          else if (seen.has(key)) errs.push(bi("ফাইলে দুইবার", "duplicate in file"));
          if (!errs.length) seen.add(key);
        }
        rows.push({ raw: [r[c.d], r[c.a], r[c.n], r[c.m], r[c.p], taker, toac, rem], line, date, code: acc && acc.code, no, amount: k === "cancel" ? 0 : amount, purpose, taker: k === "cash" ? taker : "", toac: k === "own" && toAcc ? toAcc.code : "", remarks: rem, errs });
      });
      const ok = rows.filter(x => !x.errs.length), bad = rows.length - ok.length;
      out.innerHTML = `<div class="row" style="gap:8px"><span class="tag ok">✓ ${ok.length} ${bi("ঠিক", "valid")}</span><span class="tag ${bad ? "au-delete" : ""}">${bad ? "✗ " + bad : "—"} ${bi("সমস্যা", "problems")}</span>${bad ? `<button class="btn sm" id="ci-eb">${ico("dl")} ${bi("ভুল সারি Excel", "Problem rows")}</button>` : ""}</div>
        <div class="tw" style="max-height:300px;overflow:auto;margin-top:8px"><table><thead><tr><th>#</th><th>${bi("তারিখ", "Date")}</th><th>A/C</th><th>${bi("চেক নং", "Cheque No")}</th><th class="r">${bi("টাকা", "Amount")}</th><th>${bi("খাত", "Purpose")}</th><th></th></tr></thead><tbody>${rows.slice(0, 300).map(x => `<tr class="${x.errs.length ? "dim" : ""}"><td class="mut">${x.line}</td><td>${x.date ? dmy(x.date) : "—"}</td><td>${esc(x.code || "—")}</td><td>${x.no || "—"}</td><td class="r num">${Number.isFinite(x.amount) ? money(x.amount) : "—"}</td><td>${esc((x.purpose || "—").split(" (")[0])}</td><td>${x.errs.length ? `<span class="rd xs">${esc(x.errs.join(", "))}</span>` : `<span class="gr">✓</span>`}</td></tr>`).join("")}</tbody></table></div>${rows.length > 300 ? `<div class="mut xs">${bi("প্রথম ৩০০টি দেখানো হয়েছে", "First 300 shown")}</div>` : ""}`;
      go.classList.toggle("hide", !ok.length); label.textContent = bi(`${ok.length}টি ইম্পোর্ট করুন`, `Import ${ok.length}`);
      const problemRows = () => exportXlsx({ Problems: [["Line", ...CH, "Problem"], ...rows.filter(x => x.errs.length).map(x => [x.line, ...x.raw, x.errs.join("; ")])] }, "Cheque_Import_Problems.xlsx");
      if ($("#ci-eb", root)) $("#ci-eb", root).onclick = problemRows;
      go.onclick = async () => {
        if (!ask(bi(`${ok.length}টি চেক পোস্ট করবেন?`, `Post ${ok.length} cheques?`))) return;
        file.disabled = pick.disabled = go.disabled = true;
        let n = 0, fail = 0;
        for (const x of ok) { try { const row = await API.addCheque({ id: crypto.randomUUID(), date: x.date, code: x.code, no: x.no, amount: x.amount, purpose: x.purpose, taker: x.taker, party: "", toac: x.toac, remarks: x.remarks }); S.cheques.push(derive(row)); n++; } catch (er) { fail++; x.errs.push(er.message || "error"); } label.textContent = `${n + fail}/${ok.length}…`; }
        saveCache(); refreshBadges(); after?.();
        file.disabled = pick.disabled = go.disabled = false; go.classList.add("hide");
        message.textContent = bi(`${n}টি পোস্ট হয়েছে${fail ? `, ${fail}টি হয়নি` : ""}।`, `${n} posted${fail ? `, ${fail} failed` : ""}.`);
        if (fail && out.isConnected) {
          if (!$("#ci-eb", out)) out.insertAdjacentHTML("afterbegin", `<button class="btn sm" id="ci-eb">${ico("dl")} ${bi("ভুল সারি Excel", "Problem rows")}</button>`);
          $("#ci-eb", out).onclick = problemRows;
        }
      };
    };
  });
}

function partyLedgerModal(p) {
  let f = today().slice(0, 4) + "-01-01", t = today(), data = [];
  const draw = root => {
    let run = 0; const live = data.filter(r => r.status !== "cancelled");
    const tot = live.reduce((a, r) => a + r.amount, 0), ap = data.filter(r => r.status === "approved").reduce((a, r) => a + r.amount, 0), pe = data.filter(r => r.status === "pending").reduce((a, r) => a + r.amount, 0);
    const cn = data.filter(r => r.status === "cancelled").length, last = live.length ? live[live.length - 1].date : "";   /* v6.238: tiles that fit any amount */
    $("#pl-k", root).innerHTML = `<div class="pt-mk pl-mk"><div class="o"><span>${bi("মোট", "Total")}</span><b class="num">৳ ${money(tot)}</b><i>${bi("বাতিল বাদে", "excl. cancelled")}</i></div><div class="d"><span>Approved</span><b class="num">৳ ${money(ap)}</b><i>${(tot ? ap / tot * 100 : 0).toFixed(2)}%</i></div><div class="c"><span>Pending</span><b class="num">৳ ${money(pe)}</b><i>${data.filter(r => r.status === "pending").length} ${bi("টি", "entries")}</i></div><div class="l"><span>${bi("এন্ট্রি", "Entries")}</span><b class="num">${data.length}</b><i>${cn ? bi(`${cn}টি বাতিল`, `${cn} cancelled`) : last ? bi("শেষ ", "Last ") + dmy(last) : "—"}</i></div></div>`;
    $("#pl-t", root).innerHTML = data.length ? `<div class="tw" style="max-height:48vh;overflow:auto"><table><thead><tr><th>${bi("তারিখ", "Date")}</th><th>Account</th><th>${bi("মন্তব্য", "Remarks")}</th><th>${bi("অবস্থা", "Status")}</th><th class="r">${bi("টাকা", "Amount")}</th><th class="r">${bi("জমা যোগফল", "Running")}</th></tr></thead><tbody>${data.map(r => { if (r.status !== "cancelled") run += r.amount; return `<tr class="${r.status === "cancelled" ? "dim" : ""}"><td>${dmy(r.date)}</td><td>${esc(r.account || "—")}</td><td class="mut">${esc(r.remarks || "")}</td><td><span class="dst ${r.status}">${esc(r.status)}</span></td><td class="r num">${money(r.amount)}</td><td class="r num">${r.status === "cancelled" ? "—" : money(run)}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">${bi("এই সময়ে কোনো কালেকশন নেই", "No collections in this period")}</div>`;
  };
  modal(`<h2>📒 ${bi("পার্টি খাতা", "Party ledger")} — ${esc(p.name)}</h2>
    <div class="mut xs" style="margin-bottom:8px">${esc([p.asm, p.district, p.contact_person, p.phone].filter(Boolean).join(" · "))}</div>
    <div class="row" style="align-items:end"><div><label class="f">${bi("থেকে", "From")}</label><input class="in" type="date" id="pl-f"></div><div><label class="f">${bi("পর্যন্ত", "To")}</label><input class="in" type="date" id="pl-t2"></div><button class="btn" id="pl-all" type="button">${bi("সব সময়", "All time")}</button></div>
    <div id="pl-k" style="margin:12px 0"></div><div id="pl-t"><div class="mut">…</div></div>
    <div class="modal-actions pt-ma"><button class="btn" id="pl-xl">${ico("dl")} Excel</button><button class="btn" id="pl-pr">${ico("print")} ${bi("প্রিন্ট A4", "Print A4")}</button><button class="btn" id="pl-sh">${ico("share")} ${bi("শেয়ার", "Share")}</button><button class="btn pri" id="pl-x">${bi("বন্ধ", "Close")}</button></div>`, (root, close) => {
    $(".modal", root).classList.add("pt-modal");
    const load = async () => { $("#pl-f", root).value = f; $("#pl-t2", root).value = t; try { data = await API.dcolParty(p.id, f, t); } catch (e) { data = []; $("#pl-t", root).innerHTML = `<div class="alert rd">${esc(dcErr(e))}</div>`; return; } draw(root); };
    $("#pl-x", root).onclick = close; $("#pl-f", root).onchange = e => { f = e.target.value || f; load(); }; $("#pl-t2", root).onchange = e => { t = e.target.value || t; load(); };
    $("#pl-all", root).onclick = () => { f = "2000-01-01"; t = today(); load(); };
    $("#pl-xl", root).onclick = () => { let run = 0; exportXlsx({ Ledger: [["Date", "Account", "Remarks", "Status", "Amount", "Running (excl. cancelled)"], ...data.map(r => { if (r.status !== "cancelled") run += r.amount; return [dmy(r.date), r.account, r.remarks, r.status, r.amount, r.status === "cancelled" ? "" : run]; })] }, `Party_Ledger_${norm(p.name).slice(0, 24)}_${today()}.xlsx`); };
    const sheet = () => { let run = 0; const live = data.filter(r => r.status !== "cancelled"), tot = live.reduce((a, r) => a + r.amount, 0);
      const body = repBox(esc(p.name) + (p.asm ? " · " + esc(p.asm) : ""), ["~" + bi("তারিখ", "Date"), "~Account", "~" + bi("মন্তব্য", "Remarks"), "~" + bi("অবস্থা", "Status"), bi("টাকা", "Amount"), bi("জমা যোগফল", "Running")], data.map(r => { if (r.status !== "cancelled") run += r.amount; return `<tr><td>${dmy(r.date)}</td><td>${esc(r.account || "")}</td><td>${esc(r.remarks || "")}</td><td>${esc(r.status)}</td><td class="r">${money(r.amount)}</td><td class="r">${r.status === "cancelled" ? "—" : money(run)}</td></tr>`; }).join(""), "");
      return repSheet("pl-sheet", bi("পার্টি খাতা", "Party Ledger"), f, t, repKpi([[bi("মোট", "Total"), money(tot)], ["Approved", money(data.filter(r => r.status === "approved").reduce((a, r) => a + r.amount, 0))], ["Pending", money(data.filter(r => r.status === "pending").reduce((a, r) => a + r.amount, 0))], [bi("এন্ট্রি", "Entries"), data.length]]), body); };
    $("#pl-pr", root).onclick = () => printSheet(sheet(), `Ledger_${p.name}`);
    $("#pl-sh", root).onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await ptShareSheet(sheet(), `Party_Ledger_${norm(p.name).slice(0, 24)}_${f}_${t}`, `${p.name} — ${dmy(f)} → ${dmy(t)} · ${data.length} ${LANG === "en" ? "entries" : "এন্ট্রি"}`); } finally { b.disabled = false; } };
    load();
  });
}

/* ---------- v6.44 security: auto-lock, 2FA (TOTP), user sessions / activity / email / delete ---------- */
const LOCK_KEY = "nabiad_lock_min", LOCKED_KEY = "nabiad_locked";
const lockMin = () => { let v = null; try { v = localStorage.getItem(LOCK_KEY); } catch { } return v === null ? 15 : +v || 0; };
let lastAct = Date.now(), lockT = null, lockOn = false;
function lockInit() {
  if (lockT) return;
  const bump = () => { if (!lockOn) lastAct = Date.now(); };
  ["pointerdown", "keydown", "touchstart", "wheel", "scroll"].forEach(e => document.addEventListener(e, bump, { passive: true, capture: true }));
  const chk = () => { const m = lockMin(); if (m > 0 && S.me && !lockOn && Date.now() - lastAct > m * 6e4) lockNow(); };
  lockT = setInterval(chk, 15000);
  /* a force-logout from the admin ends the session on the server at once; notice it here and go to the login screen */
  const alive = async () => { if (DEMO || !S.me || !navigator.onLine || document.hidden) return; try { const { error } = await sb.auth.getUser(); if (error && (error.status === 401 || error.status === 403 || /session|jwt/i.test(error.message || ""))) { try { await sb.auth.signOut({ scope: "local" }); } catch { } clearUserStorage(); location.hash = ""; location.reload(); } } catch { } };
  setInterval(alive, 60000);
  window.addEventListener("storage", e => {
    if (!S.me) return;
    if (e.key === LOCKED_KEY) { if (e.newValue === "1" && !lockOn) lockNow(); else if (!e.newValue && lockOn) lockOff(); }
    else if (!DEMO && e.key && /^sb-.+-auth-token$/.test(e.key) && !e.newValue) { clearUserStorage(); location.hash = ""; location.reload(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) chk(); });
  document.addEventListener("keydown", e => { if (e.ctrlKey && e.shiftKey && (e.key === "L" || e.key === "l")) { e.preventDefault(); lockNow(); } });
  try { if (localStorage.getItem(LOCKED_KEY) === "1") lockNow(); } catch { }
}
function lockOff() { lockOn = false; lastAct = Date.now(); try { localStorage.removeItem(LOCKED_KEY); } catch { } delete document.documentElement.dataset.lock; $("#lockroot")?.remove(); }
function lockNow() {
  if (!S.me || lockOn) return;
  if (S.viewAs) { try { localStorage.setItem(LOCKED_KEY, "1"); } catch { } return viewAsEnd("lock"); }   /* v6.210: end the preview first, then lock as the Admin */
  lockOn = true; try { localStorage.setItem(LOCKED_KEY, "1"); } catch { }
  document.documentElement.dataset.lock = "1"; $("#modal-root").innerHTML = "";
  const en = LANG === "en"; let el = $("#lockroot"); if (!el) { el = document.createElement("div"); el.id = "lockroot"; document.body.appendChild(el); }
  el.innerHTML = `<div class="lkc card"><div style="display:grid;place-items:center">${avaEl(S.me.id, S.me.name, S.me.email, "xl")}</div><h2>🔒 ${en ? "Locked" : "লক করা আছে"}</h2><div class="mut sm">${esc(S.me.name || "")} · ${esc(S.me.email || "")}</div>
    <div class="mut xs" style="margin:8px 0 14px">${en ? "Locked for your safety. Enter your password to continue." : "নিরাপত্তার জন্য লক হয়েছে। চালিয়ে যেতে পাসওয়ার্ড দিন।"}</div>
    <input class="in big" id="lk-p" type="password" autocomplete="current-password" placeholder="${en ? "Password" : "পাসওয়ার্ড"}"><div class="hint rd" id="lk-e"></div>
    <div class="row" style="margin-top:12px;flex-wrap:nowrap"><button class="btn pri" id="lk-ok" style="flex:1">${en ? "Unlock" : "আনলক"}</button><button class="btn" id="lk-out">${en ? "Sign out" : "লগআউট"}</button></div></div>`;
  const p = $("#lk-p", el); setTimeout(() => p.focus(), 50);
  const go = async () => { const b = $("#lk-ok", el); b.disabled = true; $("#lk-e", el).textContent = ""; try { if (await API.verifyPassword(p.value)) return lockOff(); $("#lk-e", el).textContent = en ? "Wrong password" : "পাসওয়ার্ড ভুল"; p.select(); } catch (e) { $("#lk-e", el).textContent = /too_many/.test(e.message || "") ? userErr(e).message : (!navigator.onLine ? (en ? "No internet — needed to unlock" : "ইন্টারনেট নেই — আনলক করতে নেট লাগবে") : (e.message || "Error")); } b.disabled = false; };
  $("#lk-ok", el).onclick = go; p.onkeydown = e => { if (e.key === "Enter") go(); };
  $("#lk-out", el).onclick = async () => { await API.logout(); location.hash = ""; location.reload(); };
}
/* 2FA login gate — shown before any data loads when the account has 2FA and this session is not yet verified */
/* 2FA assurance level of the session saved on this device (Supabase auth storage), read without a network call or token refresh.
   Returns null when no session is stored or it cannot be read. */
function mfaStoredLevel() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!/^sb-.+-auth-token$/.test(k)) continue;
      const v = JSON.parse(localStorage.getItem(k) || "null"), s = v?.currentSession || v; if (!s?.access_token) continue;
      const b = s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), jwt = JSON.parse(atob(b + "===".slice((b.length + 3) % 4)));
      const cur = jwt.aal || "aal1", factors = (s.user?.factors || []).filter(f => f.status === "verified").length;
      return { currentLevel: cur, nextLevel: factors ? "aal2" : cur, stored: true };
    }
  } catch { }
  return null;
}
/* Stop here when 2FA cannot be confirmed. Nothing (cached data included) is shown until it is. Never resolves. */
function mfaBlocked(offline) {
  return new Promise(() => {
    const en = LANG === "en";
    $("#app").innerHTML = `<div class="login"><div class="card lkc"><div class="lkm">${brandMark()}</div><h2>🔐 ${en ? "Two-step verification needed" : "টু-স্টেপ ভেরিফিকেশন দরকার"}</h2>
      <div class="mut sm" id="mf-why" style="margin:6px 0 14px">${offline ? (en ? "Connect to the internet to verify your 2FA code, then try again." : "2FA কোড যাচাই করতে ইন্টারনেটে যুক্ত হয়ে আবার চেষ্টা করুন।") : (en ? "Your 2FA status could not be checked. Try again in a moment." : "আপনার 2FA অবস্থা যাচাই করা যায়নি। একটু পরে আবার চেষ্টা করুন।")}</div>
      <div class="row"><button class="btn pri" id="mf-retry" style="flex:1">${en ? "Try again" : "আবার চেষ্টা"}</button><button class="btn" id="mf-out">${en ? "Sign out" : "লগআউট"}</button></div></div></div>`;
    $("#mf-retry").onclick = () => location.reload();
    $("#mf-out").onclick = async () => { try { await API.logout(); } catch { } try { localStorage.removeItem(CACHE_KEY); } catch { } location.hash = ""; location.reload(); };
  });
}
/* Boot-time 2FA rule, failing closed:
   - a user with a verified factor must reach aal2 (code screen); offline without aal2 stops at mfaBlocked;
   - Admin and Boss must have a verified factor (enrolment screen); offline without one stops at mfaBlocked;
   - any error while checking stops at mfaBlocked instead of continuing. */
async function mfaCheck() {
  let lvl; try { lvl = await API.mfaLevel(); } catch (e) { console.warn("mfa level", e); return mfaBlocked(!navigator.onLine); }
  if (lvl.currentLevel === "aal2") return;
  if (lvl.nextLevel === "aal2") { if (!navigator.onLine) return mfaBlocked(true); return mfaGate(); }
  if (!["admin", "boss"].includes(S.me.role) && !(S.me.role === "sales" && S.loginPolicy?.sales_2fa)) return;   // sales: when the Admin turned 2FA on
  if (!navigator.onLine) return mfaBlocked(true);
  let f; try { f = await API.mfaFactor(); } catch (e) { console.warn("mfa factor", e); return mfaBlocked(!navigator.onLine); }
  return f ? mfaGate(f) : mfaForceEnroll();   // a factor added on another device is not in this session yet
}
function mfaGate(known) {
  return new Promise(async res => {
    const en = LANG === "en"; let f = known;
    if (!f) { try { f = await API.mfaFactor(); } catch (e) { console.warn("mfa factor", e); return mfaBlocked(!navigator.onLine); } }
    if (!f) return mfaBlocked(false);
    $("#app").innerHTML = `<div class="login"><div class="card lkc"><div class="lkm">${brandMark()}</div><h2>🔐 ${en ? "Two-step verification" : "টু-স্টেপ ভেরিফিকেশন"}</h2>
      <div class="mut sm" style="margin:6px 0 14px">${en ? "Open your authenticator app and enter the 6-digit code." : "অথেন্টিকেটর অ্যাপ খুলে ৬ অঙ্কের কোডটি দিন।"}</div>
      <input class="in big" id="mf-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" style="text-align:center;letter-spacing:.4em;font-size:22px"><div class="hint rd" id="mf-e"></div>
      <div class="row"><button class="btn pri" id="mf-ok" style="flex:1">${en ? "Verify" : "ভেরিফাই"}</button><button class="btn" id="mf-out">${en ? "Sign out" : "লগআউট"}</button></div></div></div>`;
    const c = $("#mf-c"); c.focus();
    const go = async () => { const code = c.value.replace(/\D/g, ""); if (code.length !== 6) return $("#mf-e").textContent = en ? "Enter the 6-digit code" : "৬ অঙ্কের কোড দিন"; const b = $("#mf-ok"); b.disabled = true;
      try { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code }); if (error) throw error; res(); } catch (e) { $("#mf-e").textContent = en ? "Wrong or expired code" : "কোড ভুল বা মেয়াদ শেষ"; c.select(); b.disabled = false; } };
    $("#mf-ok").onclick = go; c.oninput = () => { if (c.value.replace(/\D/g, "").length === 6) go(); }; c.onkeydown = e => { if (e.key === "Enter") go(); };
    $("#mf-out").onclick = async () => { await API.logout(); try { localStorage.removeItem(CACHE_KEY); } catch { } location.hash = ""; location.reload(); };
  });
}
async function mfaEnrollModal(done) {
  const en = LANG === "en";
  let r; try { r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Nabiad " + Date.now().toString(36) }); if (r.error) throw r.error; } catch (e) { return toast(e.message || String(e), "err"); }
  const d = r.data; let fin = false;
  modal(`<h2>🔐 ${en ? "Turn on 2FA" : "2FA চালু করুন"}</h2>
    <ol class="mut sm" style="margin:0 0 10px 18px;line-height:1.7"><li>${en ? "Install Google Authenticator / Microsoft Authenticator on your phone." : "ফোনে Google Authenticator বা Microsoft Authenticator ইনস্টল করুন।"}</li><li>${en ? "Scan this QR code (or type the key)." : "এই QR কোড স্ক্যান করুন (বা নিচের কী টাইপ করুন)।"}</li><li>${en ? "Enter the 6-digit code it shows." : "অ্যাপে যে ৬ অঙ্কের কোড দেখায় তা নিচে দিন।"}</li></ol>
    <div style="display:grid;place-items:center;margin:8px 0"><img src="${esc(d.totp.qr_code)}" alt="QR" style="width:200px;height:200px;background:#fff;border-radius:12px;padding:6px"></div>
    <div class="mono xs" style="text-align:center;word-break:break-all;margin-bottom:10px">${esc(d.totp.secret)}</div>
    <input class="in big" id="mf-c" inputmode="numeric" maxlength="6" placeholder="${en ? "6-digit code" : "৬ অঙ্কের কোড"}" style="text-align:center;letter-spacing:.3em"><div class="hint rd" id="mf-e"></div>
    <div class="modal-actions"><button class="btn pri" id="mf-ok">${ico("save")} ${en ? "Verify & turn on" : "ভেরিফাই করে চালু"}</button><button class="btn" id="mf-x">${en ? "Cancel" : "বাতিল"}</button></div>`, (root, close) => {
    const cancel = async () => { if (!fin) { try { await sb.auth.mfa.unenroll({ factorId: d.id }); } catch { } } close(); };
    $("#mf-x", root).onclick = cancel; $(".mback", root).onmousedown = e => { if (e.target.classList.contains("mback")) cancel(); };
    const go = async () => { const code = $("#mf-c", root).value.replace(/\D/g, ""); if (code.length !== 6) return $("#mf-e", root).textContent = en ? "Enter the 6-digit code" : "৬ অঙ্কের কোড দিন"; const b = $("#mf-ok", root); b.disabled = true;
      try { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: d.id, code }); if (error) throw error; fin = true; close(); toast(en ? "✔ 2FA is on" : "✔ 2FA চালু হয়েছে"); done && done(); } catch (e) { $("#mf-e", root).textContent = en ? "Wrong code — check your phone's clock and try again" : "কোড ভুল — ফোনের সময় ঠিক আছে কি না দেখে আবার দিন"; b.disabled = false; } };
    $("#mf-ok", root).onclick = go; $("#mf-c", root).onkeydown = e => { if (e.key === "Enter") go(); };
  });
}
function sessionDevice(row) {
  const ua = row.user_agent || "";
  const browser = /Edg(?:A|iOS)?\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera"
    : /SamsungBrowser\//.test(ua) ? "Samsung Internet" : /(?:Firefox|FxiOS)\//.test(ua) ? "Firefox"
    : /(?:Chrome|CriOS)\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  const model = ua.match(/Android [^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?(?=[;)])/)?.[1]?.trim();
  const device = /Android/.test(ua) ? (model && !/^(?:K|wv|[a-z]{2}(?:-[A-Z]{2})?)$/.test(model) ? model : "Android")
    : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Windows/.test(ua) ? "Windows PC"
    : /CrOS/.test(ua) ? "Chromebook" : /Macintosh|Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const unknown = asUnavailable();
  return `<div class="as-session-device"><b>${esc(device || unknown)}</b>${row.mine ? ` <span class="tag ok">${bi("এই ডিভাইস","This device")}</span>` : ""}
    <dl class="as-session-meta">
      <div><dt>${bi("ব্রাউজার","Browser")}</dt><dd>${esc(browser || unknown)}</dd></div>
      <div><dt>${bi("আইপি ঠিকানা","IP address")}</dt><dd class="mono">${esc(row.ip || unknown)}</dd></div>
      <div><dt>${bi("শেষ ব্যবহার","Last seen")}</dt><dd>${esc(auditStamp(row.last_seen))}</dd></div>
    </dl></div>`;
}
async function userSecModal(u, after) {
  const en = LANG === "en", me = u.id === S.me.id;
  modal(`<h2>🛡 ${en ? "Security" : "সিকিউরিটি"} — ${esc(u.name || u.email)}</h2><div class="card empty">${en ? "Loading…" : "লোড হচ্ছে…"}</div>`);
  let ss = [], act = [], sec = null;
  try { [ss, act, sec] = await Promise.all([API.userSessions(u.id), API.userActivity(u.id), API.userSec().then(a => a.find(x => x.user_id === u.id) || null)]); } catch (e) { return modal(`<h2>🛡</h2><div class="alert rd">${esc(userErr(e).message)}</div><div class="row" style="margin-top:12px"><button class="btn" id="sx">${en ? "Close" : "বন্ধ"}</button></div>`, (r, c) => $("#sx", r).onclick = c); }
  const again = () => { userSecModal(u, after); after && after(); };
  modal(`<h2>🛡 ${en ? "Security" : "সিকিউরিটি"}</h2>
    <div class="uh2">${avaEl(u.id, u.name, u.email)}<div><b>${esc(u.name || "—")}</b><div class="mut xs">${esc(u.email)}</div></div></div>
    <h3 class="sch">${ico("phone")} ${en ? "Signed-in devices" : "লগইন করা ডিভাইস"} (${ss.length})</h3>
    ${ss.length ? ss.map(x => `<div class="scrow">${sessionDevice(x)}<button class="btn sm ghost" data-rs="${x.id}" title="${en ? "Sign this device out" : "এই ডিভাইস লগআউট"}">${en ? "Sign out" : "লগআউট"}</button></div>`).join("") : `<div class="mut sm">${en ? "No active sessions" : "কোনো সক্রিয় সেশন নেই"}</div>`}
    ${ss.length ? `<div class="mut xs" style="margin:6px 0">${en ? "Signing out takes effect immediately — the next request from that device is refused." : "লগআউট সাথে সাথে কার্যকর — ওই ডিভাইসের পরের রিকোয়েস্টই বন্ধ হয়ে যায়।"}</div><button class="btn sm bad" id="rs-all">${en ? "Sign out everywhere" : "সব ডিভাইস থেকে লগআউট"}</button>` : ""}
    <h3 class="sch">${ico("lock")} 2FA</h3>
    <div class="scrow"><div style="flex:1"><b>${sec?.has_2fa ? (en ? "On" : "চালু") : (en ? "Off" : "বন্ধ")}</b><div class="mut xs">${en ? "Each user turns 2FA on from their own Settings. If they lose their phone, reset it here." : "প্রত্যেক ইউজার নিজের সেটিংস থেকে 2FA চালু করেন। ফোন হারালে এখান থেকে রিসেট করুন।"}</div></div>${sec?.has_2fa ? `<button class="btn sm bad" id="r2fa">${en ? "Reset 2FA" : "2FA রিসেট"}</button>` : ""}</div>
    <h3 class="sch">🕘 ${en ? "Recent activity" : "সাম্প্রতিক কাজ"}</h3>
    ${act.length ? `<div class="sc-act">${act.map(r => `<div class="scrow" style="padding:6px 0"><span class="tag au-${esc(r.action)}">${esc((AU_A[r.action] || [r.action])[0])}</span><div style="flex:1;min-width:0"><b class="xs">${esc(AU_T[r.tbl] || r.tbl)} · ${esc(r.row_key || "")}</b></div><span class="mut xs">${relTime(r.at)}</span></div>`).join("")}</div>` : `<div class="mut sm">${en ? "No recorded activity" : "কোনো কাজের রেকর্ড নেই"}</div>`}
    <div class="mut xs" style="margin-top:4px">${en ? "Last sign-in" : "শেষ লগইন"}: ${sec?.last_sign_in_at ? new Date(sec.last_sign_in_at).toLocaleString("en-GB") : "—"}</div>
    <h3 class="sch">✉️ ${en ? "Account" : "অ্যাকাউন্ট"}</h3>
    <label class="f">${en ? "Change email (login id)" : "ইমেইল বদল (লগইন আইডি)"}</label><div class="row" style="flex-wrap:nowrap"><input class="in" id="se-e" value="${esc(u.email)}" autocomplete="off"><button class="btn fix" id="se-ok">${en ? "Change" : "বদলান"}</button></div>
    <div class="mut xs">${en ? "The user is signed out everywhere and must sign in with the new email." : "ইউজার সব ডিভাইস থেকে লগআউট হবেন, নতুন ইমেইলে লগইন করতে হবে।"}</div>
    <div class="scrow" style="margin-top:12px"><div style="flex:1"><b class="rd">${en ? "Delete user" : "ইউজার মুছুন"}</b><div class="mut xs">${me ? (en ? "You cannot delete yourself." : "নিজেকে মোছা যায় না।") : u.active ? (en ? "Deactivate the user first (Edit), then delete." : "আগে ইউজারকে নিষ্ক্রিয় করুন (এডিট), তারপর মুছুন।") : (en ? "Permanent. Old entries keep the user's name; the login is gone." : "স্থায়ী। পুরনো এন্ট্রিতে নাম থাকবে; লগইন থাকবে না।")}</div></div><button class="btn sm bad" id="su-del" ${me || u.active ? "disabled" : ""}>${ico("trash")} ${en ? "Delete" : "মুছুন"}</button></div>
    <div class="modal-actions"><button class="btn pri" id="sc-x">${en ? "Close" : "বন্ধ"}</button></div>`, (root, close) => {
    $("#sc-x", root).onclick = close;
    $$("[data-rs]", root).forEach(b => b.onclick = async () => { try { await API.revokeSessions(u.id, b.dataset.rs); toast(en ? "✔ Signed out" : "✔ লগআউট করা হয়েছে"); again(); } catch (e) { toast(userErr(e).message, "err"); } });
    $("#rs-all", root) && ($("#rs-all", root).onclick = async () => { if (!ask(en ? `Sign ${u.name || u.email} out of every device?${me ? "\nThis includes YOUR current device." : ""}` : `${u.name || u.email}-কে সব ডিভাইস থেকে লগআউট করবেন?${me ? "\nআপনার এই ডিভাইসও লগআউট হবে।" : ""}`)) return; try { await API.revokeSessions(u.id); toast(en ? "✔ Signed out everywhere" : "✔ সব ডিভাইস থেকে লগআউট"); if (me) return location.reload(); again(); } catch (e) { toast(userErr(e).message, "err"); } });
    $("#r2fa", root) && ($("#r2fa", root).onclick = async () => { if (!ask(en ? "Remove this user's 2FA? They will be signed out and can set it up again." : "এই ইউজারের 2FA সরিয়ে দেবেন? তিনি লগআউট হবেন এবং আবার সেটআপ করতে পারবেন।")) return; try { await API.reset2fa(u.id); toast(en ? "✔ 2FA reset" : "✔ 2FA রিসেট হয়েছে"); again(); } catch (e) { toast(userErr(e).message, "err"); } });
    $("#se-ok", root).onclick = async () => { const e = $("#se-e", root).value.trim().toLowerCase(); if (!e || e === u.email) return; if (!ask(en ? `Change login email to ${e}?` : `লগইন ইমেইল বদলে ${e} করবেন?`)) return; try { await API.setUserEmail(u.id, e); u.email = e; toast(en ? "✔ Email changed" : "✔ ইমেইল বদলেছে"); again(); } catch (er) { toast(userErr(er).message, "err"); } };
    $("#su-del", root).onclick = async () => { if (!ask(en ? `PERMANENTLY delete ${u.name || u.email}? This cannot be undone.` : `${u.name || u.email}-কে স্থায়ীভাবে মুছে ফেলবেন? এটা ফেরানো যাবে না।`)) return; try { await API.deleteUser(u.id); close(); toast(en ? "✔ User deleted" : "✔ ইউজার মোছা হয়েছে"); after && after(); } catch (er) { toast(userErr(er).message, "err"); } };
  });
}

/* admin/boss must have 2FA: a full-page gate that cannot be dismissed (sign out is the only other way out).
   Fails closed via mfaBlocked() if the enrolment API itself is unavailable. */
function mfaForceEnroll() {
  return new Promise(async res => {
    const en = LANG === "en";
    let d;
    try {
      const all = (await sb.auth.mfa.listFactors()).data?.all || [];
      for (const f of all) if (f.factor_type === "totp" && f.status !== "verified") { try { await sb.auth.mfa.unenroll({ factorId: f.id }); } catch { } }
      const r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Nabiad " + Date.now().toString(36) }); if (r.error) throw r.error; d = r.data;
    } catch (e) { console.warn("mfa enroll", e); return mfaBlocked(!navigator.onLine); }   // 2FA is required for this role: do not continue without it
    $("#app").innerHTML = `<div class="login"><div class="card lkc"><div class="lkm">${brandMark()}</div><h2>🔐 ${en ? "2FA is required for your role" : "আপনার রোলের জন্য 2FA বাধ্যতামূলক"}</h2>
      <ol class="mut sm" style="margin:8px 0 10px 18px;line-height:1.7;text-align:left"><li>${en ? "Install Google Authenticator or Microsoft Authenticator on your phone." : "ফোনে Google Authenticator বা Microsoft Authenticator ইনস্টল করুন।"}</li><li>${en ? "Scan this QR code (or type the key)." : "এই QR কোড স্ক্যান করুন (বা নিচের কী টাইপ করুন)।"}</li><li>${en ? "Enter the 6-digit code it shows." : "অ্যাপে যে ৬ অঙ্কের কোড দেখাবে সেটি দিন।"}</li></ol>
      <div style="display:grid;place-items:center;margin:8px 0"><img src="${esc(d.totp.qr_code)}" alt="QR" style="width:200px;height:200px;background:#fff;border-radius:12px;padding:6px"></div>
      <div class="mono xs" style="text-align:center;word-break:break-all;margin-bottom:10px">${esc(d.totp.secret)}</div>
      <input class="in big" id="mf-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="${en ? "6-digit code" : "৬ অঙ্কের কোড"}" style="text-align:center;letter-spacing:.4em;font-size:22px"><div class="hint rd" id="mf-e"></div>
      <div class="row"><button class="btn pri" id="mf-ok" style="flex:1">${en ? "Verify" : "ভেরিফাই"}</button><button class="btn" id="mf-out">${en ? "Sign out" : "লগআউট"}</button></div></div></div>`;
    const c = $("#mf-c"); c.focus();
    const go = async () => { const code = c.value.replace(/\D/g, ""); if (code.length !== 6) return $("#mf-e").textContent = en ? "Enter the 6-digit code" : "৬ অঙ্কের কোড দিন"; const b = $("#mf-ok"); b.disabled = true;
      try { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: d.id, code }); if (error) throw error; toast(en ? "✔ 2FA is on" : "✔ 2FA চালু হয়েছে"); res(); } catch (e) { $("#mf-e").textContent = en ? "Wrong code — check your phone's clock and try again" : "কোড ভুল — ফোনের সময় ঠিক আছে কি না দেখুন"; c.select(); b.disabled = false; } };
    $("#mf-ok").onclick = go; c.oninput = () => { if (c.value.replace(/\D/g, "").length === 6) go(); }; c.onkeydown = e => { if (e.key === "Enter") go(); };
    $("#mf-out").onclick = async () => { await API.logout(); location.hash = ""; location.reload(); };
  });
}
/* ---------- boot ---------- */
let inited = false, tableMo = null;
function onLangChange() { if (S.me && $("#view")) { shell(); route(); } else if (!S.me) loginView(LANG); }
async function boot() {
  try {
    if (!inited) { startI18n(); await API.init(); inited = true; loadBrand(); }
    if (!S.me) S.me = await API.session();
    if (!S.me) return loginView();
    const lst = !DEMO && isSales() && typeof slLoginGate === "function" ? await slLoginGate() : null;   // Sales login security options
    if (!DEMO) await mfaCheck();
    if (lst) await slVerifyGate(lst);
    lockInit();
    if (!isSales()) loadAvatars();
    const start = () => {
      if (!location.hash && PREFS.start && PREFS.start !== "dash" && allowed().includes(PREFS.start)) location.replace("#/" + PREFS.start);
      shell(); route(); setTimeout(remTick, 1500); setTimeout(maybeWhatsNew, 2500);
      if (!tableMo) {
        const pending = new Set(); let q = 0;
        tableMo = new MutationObserver(ms => {
          for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) pending.add(n);
          if (!q && pending.size) q = requestAnimationFrame(() => { q = 0; const batch = [...pending]; pending.clear(); batch.forEach(n => { if (n.isConnected) labelTables(n); }); });
        });
        tableMo.observe(document.body, { childList: true, subtree: true });
        labelTables(document);
      }
    };
    if (isSales()) { S.accounts = []; S.books = []; S.cheques = []; S.marks = []; S.reminders = []; S.loaded = true; start(); return; }   /* v6.247: a sales login reads only its own Sales pages */
    if (loadCache()) { start(); if (!navigator.onLine) return; reload().then(() => { refreshBadges(); const k = (location.hash.match(/^#\/(\w+)/) || [])[1] || "dash"; if (["dash", "cheques", "books", "accounts"].includes(k) && !document.querySelector(".mback,.pal") && !document.activeElement?.matches("input,select,textarea")) route(); }).catch(e => { if (!isNetErr(e)) toast(bi("রিফ্রেশ ব্যর্থ: ", "Refresh failed: ") + (e.message || e), "err"); }); Outbox.flush(); }
    else { $("#app").innerHTML = splashHTML(bi("ডাটা লোড হচ্ছে…", "Loading data…")); await reload(); start(); Outbox.flush(); }
  } catch (e) { console.error(e); $("#app").innerHTML = `<div class="login"><div class="card"><div class="alert rd">${bi("শুরু করা যায়নি: ", "Could not start: ")}${esc(e.message || e)}</div><p class="mut sm">${bi("config.js এ Supabase URL ও key ঠিক আছে কি না এবং schema.sql চালানো হয়েছে কি না দেখুন।", "Check that the Supabase URL and key in config.js are correct and that schema.sql has been run.")}</p></div></div>`; }
}
window.addEventListener("hashchange", route);
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
/* RAR-AI floating bot: fetched after an office user signs in, once the first page is out of the way. Never for a sales login. */
function loadBot() { if (S.me && !isSales() && !S.viewAs) setTimeout(async () => { for (const f of ["rarbot-talk", "rarbot"]) await loadScript(`src/${f}.js` + (RUN_V ? "?v=" + RUN_V : "")).catch(() => { }); }, DEMO ? 0 : 1500); }
