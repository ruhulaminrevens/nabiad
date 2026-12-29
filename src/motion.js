/* NABIAD Smart Finance Suite · Motion (v6.264)
 * Apple-style feel for the whole app, kept cheap and safe:
 *  1. Smooth mouse-wheel scrolling: a mouse wheel's big steps glide like a trackpad (desktop, page scroll only).
 *     Trackpads, touch, keyboard, inner scroll areas and open dialogs keep the browser's own scrolling.
 *  2. Page change: jump to the top at once (no long smooth scroll back up), then the new page rises in, part by part.
 *  3. Scroll reveal: cards below the first screen fade and rise in as they come into view (only on page open).
 *  4. Top bar gets a soft shadow once the page is scrolled.
 *  5. Theme switch: the new theme opens as a circle from the button (where the browser supports View Transitions).
 * Everything is off when the device or the in-app Settings asks for reduced motion. Only opacity and transform move.
 * No data, no network, no accounting logic here. */
(function () {
  "use strict";
  const doc = document, root = doc.documentElement;
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  const mqFine = matchMedia("(hover: hover) and (pointer: fine)");
  const reduced = () => mqReduce.matches || root.dataset.reducedMotion === "true";
  const jumpTo = top => { try { window.scrollTo({ top, behavior: "instant" }); } catch { window.scrollTo(0, top); } };

  /* ---------- 1. smooth wheel ---------- */
  const W = { target: null, raf: 0, last: 0, stall: 0 };
  const maxY = () => Math.max(0, (doc.scrollingElement || root).scrollHeight - innerHeight);
  function wheelStop() { if (W.raf) cancelAnimationFrame(W.raf); W.raf = 0; W.target = null; }
  function wheelStep(t) {
    const dt = Math.min(64, t - (W.last || t - 16.7)); W.last = t;
    const cur = window.scrollY, diff = W.target - cur;
    if (Math.abs(diff) < 1) { jumpTo(W.target); wheelStop(); return; }
    const k = 1 - Math.pow(1 - 0.16, dt / 16.7);   // same glide at 60, 120 or 144 Hz
    let step = diff * k; if (Math.abs(step) < 1) step = Math.sign(diff);   // whole pixels: never stall short of the target
    jumpTo(cur + step);
    W.stall = Math.abs(window.scrollY - cur) < 0.5 ? W.stall + 1 : 0;
    if (W.stall > 2) { wheelStop(); return; }   // page end, or the page got shorter: stop, never spin
    W.raf = requestAnimationFrame(wheelStep);
  }
  /* does an element between the pointer and the page want this wheel itself (inner list, table, sidebar, map, textarea)? */
  function innerScroller(el, dy) {
    for (; el && el !== doc.body && el !== root; el = el.parentElement) {
      if (el.nodeType !== 1) continue;
      if (el.matches("textarea, select, input[type=number], [data-native-scroll]")) return true;
      const h = el.scrollHeight - el.clientHeight;
      if (h > 1) {
        const oy = getComputedStyle(el).overflowY;
        if (oy === "auto" || oy === "scroll" || oy === "overlay") {
          if (dy > 0 ? el.scrollTop < h - 1 : el.scrollTop > 0) return true;
          if (getComputedStyle(el).overscrollBehaviorY !== "auto") return true;   // contained areas never chain to the page
        }
      }
    }
    return false;
  }
  function onWheel(e) {
    if (!mqFine.matches || reduced() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    if (!W.raf && e.deltaMode === 0 && Math.abs(px) < 50) return;   // trackpad / precise wheel: already smooth, leave it native
    if (doc.querySelector(".mback, .pal, .sheet, .sheet2, #lockroot, .sidefly") || innerScroller(e.target, px)) { wheelStop(); return; }
    if (getComputedStyle(doc.body).overflowY === "hidden") return;
    e.preventDefault();
    if (W.target === null) W.target = window.scrollY;
    W.target = Math.max(0, Math.min(maxY(), W.target + px));
    if (!W.raf) { W.last = 0; W.stall = 0; W.raf = requestAnimationFrame(wheelStep); }
  }
  addEventListener("wheel", onWheel, { passive: false });
  ["pointerdown", "keydown", "touchstart"].forEach(t => addEventListener(t, wheelStop, { passive: true, capture: true }));

  /* ---------- 4. top bar shadow ---------- */
  let sRaf = 0;
  addEventListener("scroll", () => {
    if (sRaf) return;
    sRaf = requestAnimationFrame(() => { sRaf = 0; root.classList.toggle("mo-scrolled", window.scrollY > 6); });
  }, { passive: true });

  /* ---------- 2 + 3. page in, scroll reveal ---------- */
  let io = null, pgTimer = 0;
  function settle() {   // show everything now (print, picture/PDF export)
    if (io) { io.disconnect(); io = null; }
    doc.querySelectorAll(".mo-rv").forEach(el => el.classList.add("mo-rv-in"));
  }
  function pageStart() { wheelStop(); settle(); jumpTo(0); }
  function pageIn(v) {
    if (!v || reduced()) return;
    clearTimeout(pgTimer); v.classList.remove("mo-pg"); void v.offsetWidth;
    const fold = innerHeight * 0.98, below = [];
    if ("IntersectionObserver" in window) {
      v.querySelectorAll(".card").forEach(c => {
        if (c.parentElement && c.parentElement.closest(".card, .modal, .mo-rv")) return;   // one level only: the outer card moves, not each inner one
        const r = c.getBoundingClientRect();
        if (r.height && r.top > fold) below.push(c);
      });
    }
    below.forEach(c => c.classList.add("mo-rv"));
    v.classList.add("mo-pg");
    pgTimer = setTimeout(() => v.classList.remove("mo-pg"), 1100);   // later redraws of the same page do not animate again
    if (below.length) {
      io = io || new IntersectionObserver(es => {
        let n = 0;
        es.forEach(en => {
          if (!en.isIntersecting) return;
          en.target.style.setProperty("--mo-d", (Math.min(n++, 3) * 70) + "ms");
          en.target.classList.add("mo-rv-in"); io && io.unobserve(en.target);
        });
      }, { rootMargin: "0px 0px -3% 0px" });
      below.forEach(c => io.observe(c));
    }
  }
  addEventListener("beforeprint", settle);

  /* ---------- 5. theme switch ---------- */
  function theme(ev, apply) {
    if (reduced() || typeof doc.startViewTransition !== "function") { apply(); return; }
    const b = ev && ev.currentTarget && ev.currentTarget.getBoundingClientRect ? ev.currentTarget.getBoundingClientRect() : null;
    const x = b ? b.left + b.width / 2 : innerWidth - 40, y = b ? b.top + b.height / 2 : 30;
    root.style.setProperty("--mo-x", x + "px"); root.style.setProperty("--mo-y", y + "px");
    root.style.setProperty("--mo-r", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
    root.classList.add("mo-vt");
    try { const t = doc.startViewTransition(apply); t.finished.finally(() => root.classList.remove("mo-vt")); }
    catch { root.classList.remove("mo-vt"); apply(); }
  }

  /* ---------- 6. sliding pill: the coloured background glides from the old item to the new one (sidebar, tabs, language) ---------- */
  const GROUPS = ".side, .tabs, .seg, .lang";
  doc.addEventListener("click", e => {
    const g = !reduced() && e.target.closest && e.target.closest(GROUPS); if (!g) return;
    const pick = () => [...g.querySelectorAll(".on")].find(x => x.offsetWidth), old = pick(), a = old && old.getBoundingClientRect();
    if (!a) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = g.isConnected && pick(); if (!now || now === old) return;
      const b = now.getBoundingClientRect(), side = g.matches(".side");
      const kf = [{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: "none" }], opt = { duration: 340, easing: "cubic-bezier(.22,1,.36,1)" };
      if (side) now.animate(kf, { ...opt, pseudoElement: "::after" });
      else {   /* tabs paint the pill on the item itself: a copy of the pill glides under the labels */
        const p = doc.createElement("i"), h = g.getBoundingClientRect(), s = getComputedStyle(now);
        p.className = "mo-pill"; p.setAttribute("aria-hidden", "true");
        p.style.cssText = `left:${b.left - h.left - g.clientLeft + g.scrollLeft}px;top:${b.top - h.top - g.clientTop}px;width:${b.width}px;height:${b.height}px;border-radius:${s.borderRadius}`;
        g.classList.add("mo-pg-on"); g.prepend(p);
        const an = p.animate([{ transform: kf[0].transform, width: a.width + "px" }, { transform: "none", width: b.width + "px" }], opt);
        an.onfinish = an.oncancel = () => { p.remove(); g.classList.remove("mo-pg-on"); };
      }
    }));
  }, true);

  /* ---------- 7. a closed dialog fades out: a lifeless copy plays the exit, the real one is already gone ---------- */
  function modalOut(back) {
    if (!back || reduced()) return;
    const m = back.querySelector(".modal"), bs = getComputedStyle(back), ms = m && getComputedStyle(m);
    const c = back.cloneNode(true), sc = back.querySelector(".modal-body")?.scrollTop || 0;
    c.querySelectorAll("[id]").forEach(x => x.removeAttribute("id")); c.inert = true; c.setAttribute("aria-hidden", "true");
    c.classList.replace("mback", "mback-x"); c.classList.add("lk-out");
    c.style.cssText += `;align-items:${bs.alignItems};padding:${bs.padding}`;   /* keep the place and size it had */
    if (ms) c.querySelector(".modal").style.cssText += `;width:${ms.width};max-width:none;height:${ms.height};max-height:none;border-radius:${ms.borderRadius}`;
    doc.body.append(c);
    const bd = c.querySelector(".modal-body"); if (bd) bd.scrollTop = sc;
    setTimeout(() => c.remove(), 190);
  }

  window.NMotion = { pageStart, pageIn, settle, theme, wheelStop, modalOut };
})();
