/* NABIAD Smart Finance Suite · Admin-Only Engineering Command Center (Phase I)
 * Mounted strictly inside vAdmin (#/admin?tab=eng). Never exposed to Staff, Boss,
 * or View-As-User preview. Distinguishes LIVE TELEMETRY from VERIFIED SNAPSHOT data.
 */
(() => {
  "use strict";

  const SNAPSHOT = Object.freeze({
    date: "2026-12-06",
    baseMainSha: "65328a3",
    appVersion: "6.233",
    pulsoCommit: "b13f966",
    phases: [
      { id: "A", name: "Deep Repository Audit", icon: "search", status: "done", branch: "main baseline", pr: "Baseline 65328a3", summary: "Full security, TallyPrime sync, frontend lifecycle, PWA and UI/UX audit; prioritized P0–P3 defect register." },
      { id: "B", name: "Unified UI/UX & WCAG AA Contrast", icon: "sliders", status: "draft", branch: "ai/final-integration-acceptance", pr: "PR #234 (Integrated)", summary: "WCAG AA token contrast upgrades, dark-mode semantic tokens, 23→0 unnamed controls, Settings Reduce Motion preference." },
      { id: "C", name: "Original PulsoIcon Animated System", icon: "pulse", status: "draft", branch: "ai/final-integration-acceptance", pr: "PR #234 (Integrated)", summary: "70 pinned upstream icons, zero-dep WAAPI runtime, leak-free delegation, dual-track draw, touch + reduced motion, license SHA preserved." },
      { id: "D", name: "Full Module Optimization & Fixes", icon: "layers", status: "draft", branch: "ai/final-integration-acceptance", pr: "PRs #232 + #234", summary: "Stale-render guards, fetchPaged pagination, missing icon keys fixed (alert/dash), listener & MutationObserver leak fixes." },
      { id: "E", name: "Performance & 60-User Load Validation", icon: "trend", status: "draft", branch: "ai/final-integration-acceptance", pr: "PR #232 (Integrated)", summary: "Single-flight cache dedup, rAF throttling, 60-client 300k-voucher isolated Postgres read+write benchmark (0% errors)." },
      { id: "F", name: "Supabase & Financial Data Security", icon: "shield", status: "owner", branch: "ai/final-integration-acceptance", pr: "PR #232 (Order 46)", summary: "Strict CSP (no unsafe-inline), avatar allowlist, XSS escaping, logout wipe, staged Order 46 schema_security_hardening_v1.sql (not applied)." },
      { id: "G", name: "TallyPrime Sync Reliability", icon: "tally", status: "owner", branch: "ai/final-integration-acceptance", pr: "PR #233 (Order 47)", summary: "TallyDown(OSError), exponential backoff + circuit breaker, queue starvation fix, cancel-while-reserved lock, 151 Bridge + SQL tests." },
      { id: "H", name: "Offline PWA Reliability", icon: "phone", status: "draft", branch: "ai/final-integration-acceptance", pr: "PR #232 (Integrated)", summary: "Immutable vendor cache split, Web Locks outbox mutex, cross-tab logout/lock sync, graceful SW update wait." },
      { id: "I", name: "Engineering Command Center", icon: "terminal", status: "draft", branch: "ai/final-integration-acceptance", pr: "PR #234 (Integrated)", summary: "Admin-only governance panel separating LIVE TELEMETRY from VERIFIED SNAPSHOT with RAR OS handover continuity." },
      { id: "J", name: "Automated Testing & Evidence Gate", icon: "check", status: "draft", branch: "ai/final-integration-acceptance", pr: "Consolidated Integration", summary: "Unit, combined Postgres DB (46+47), Tally Bridge (151), UI audit, 24-combo UI smoke (608 views), PulsoIcon & Command Center Chromium tests." }
    ],
    load60: [
      { profile: "READ60 (60 clients, 300k vouchers)", samples: "634 txns", avg: "2,071 ms", p50: "516 ms", p95: "9,794 ms", err: "0.000%" },
      { profile: "READ60+WRITER — 60 Readers (20s)", samples: "1,116 txns (48.9 tps)", avg: "1,159 ms", p50: "272 ms", p95: "6,176 ms", err: "0.000%" },
      { profile: "READ60+WRITER — Bridge Writer (500-row upsert)", samples: "35 batches (1.75 tps)", avg: "571 ms", p50: "578 ms", p95: "908 ms", err: "0.000%" }
    ],
    migrations: [
      { file: "Order 46 · schema_security_hardening_v1.sql", branch: "PR #232 (Integrated)", state: "STAGED (NOT APPLIED)", check: "Double-apply + combined 46+47 RLS tests PASS" },
      { file: "Order 47 · schema_tally_posting_reliability_v1.sql", branch: "PR #233 (Integrated)", state: "STAGED (NOT APPLIED)", check: "Double-apply + 14 SQL + 2-session lock PASS" }
    ],
    readiness: [
      { label: "Zero unapproved version bump (v6.233 preserved)", state: "PASS", tone: "live" },
      { label: "Production Supabase untouched (0 prod SQL executed)", state: "PASS", tone: "live" },
      { label: "Real TallyPrime untouched (mock fixtures only)", state: "PASS", tone: "live" },
      { label: "Consolidated Draft Integration PR (#232 + #233 + #234)", state: "OWNER REVIEW", tone: "warn" },
      { label: "Production release authorization & SQL migration execution", state: "FALSE (OWNER AUTH)", tone: "warn" }
    ]
  });

  function isTrueAdmin() {
    return typeof S !== "undefined" && S.me && S.me.role === "admin" && !(typeof VIEW_AS !== "undefined" && VIEW_AS);
  }

  function storageKb() {
    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        bytes += (k ? k.length : 0) + (localStorage.getItem(k) || "").length;
      }
    } catch { }
    return (bytes / 1024).toFixed(1);
  }

  async function vEngCommandCenter(out) {
    if (!isTrueAdmin()) {
      out.innerHTML = `<div class="card"><div class="empty">${bi("শুধুমাত্র অ্যাডমিন প্রবেশ করতে পারবেন।", "Admin access only.")}</div></div>`;
      return;
    }

    let subtab = "roadmap";
    let filterStatus = "all";
    let query = "";
    let swStatus = "checking";

    if ("serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        swStatus = navigator.serviceWorker.controller ? "Active (controlling)" : (reg ? "Registered (waiting)" : "Not registered");
      } catch { swStatus = "Unavailable"; }
    } else {
      swStatus = "Unsupported";
    }

    const pi = window.PulsoIcon;
    const rt = pi ? pi.RUNTIME : null;

    const statusBadge = st => {
      if (st === "done") return `<span class="eng-badge live">${ico("check")} ${bi("সম্পন্ন", "Verified")}</span>`;
      if (st === "owner") return `<span class="eng-badge warn">${ico("shield")} ${bi("মালিকের অনুমোদন বাকি", "Owner Gate")}</span>`;
      return `<span class="eng-badge snap">${ico("gitBranch")} ${bi("ড্রাফট পিআর প্রস্তুত", "Draft PR Ready")}</span>`;
    };

    const draw = () => {
      const online = navigator.onLine;
      const obCount = typeof Outbox !== "undefined" && Outbox.count ? Outbox.count() : 0;
      const obDead = typeof Outbox !== "undefined" && Outbox.deadCount ? Outbox.deadCount() : 0;
      const redMotion = pi ? pi.reducedMotion() : false;
      const theme = typeof getTheme === "function" ? getTheme() : "light";

      const tabs = [
        ["roadmap", "route", bi("রোডম্যাপ (A–J)", "Roadmap (A–J)")],
        ["telemetry", "pulse", bi("লাইভ টেলিমেট্রি ও আইকন", "Live Telemetry & Icons")],
        ["security", "shield", bi("সিকিউরিটি, লোড ও রিলিজ", "Security, Load & Release")]
      ];

      let panel = "";
      if (subtab === "roadmap") {
        const q = query.trim().toLowerCase();
        const rows = SNAPSHOT.phases.filter(p => {
          if (filterStatus !== "all" && p.status !== filterStatus) return false;
          if (q && !(`${p.id} ${p.name} ${p.summary} ${p.branch} ${p.pr}`.toLowerCase().includes(q))) return false;
          return true;
        });
        const chips = [
          ["all", bi("সব", "All") + ` (${SNAPSHOT.phases.length})`],
          ["done", bi("সম্পন্ন", "Verified")],
          ["draft", bi("ড্রাফট পিআর", "Draft PR")],
          ["owner", bi("মালিকের গেট", "Owner Gate")]
        ];
        panel = `<div class="card">
          <div class="eng-toolbar">
            <div class="eng-chips" role="group" aria-label="${bi("ধাপ ফিল্টার", "Phase status filter")}">
              ${chips.map(([k, l]) => `<button type="button" class="chip ${filterStatus === k ? "on" : ""}" data-eng-f="${k}" aria-pressed="${filterStatus === k}">${esc(l)}</button>`).join("")}
            </div>
            <input class="in eng-search" id="eng-q" type="search" value="${esc(query)}" placeholder="${bi("ধাপ বা শাখা খুঁজুন…", "Search phase, PR or scope…")}" aria-label="${bi("ইঞ্জিনিয়ারিং রোডম্যাপ খুঁজুন", "Search engineering roadmap")}">
          </div>
          <div class="eng-phase-list">
            ${rows.length ? rows.map(p => `<article class="eng-phase">
              <div class="eng-phase-head">
                <div class="eng-phase-title">${ico(p.icon)}<span>Phase ${esc(p.id)} · ${esc(p.name)}</span></div>
                <div class="eng-badges">${statusBadge(p.status)}<span class="eng-badge snap">${esc(p.pr)}</span></div>
              </div>
              <div class="sm mut">${esc(p.summary)}</div>
              <div class="xs mut">${bi("শাখা", "Branch")}: <code>${esc(p.branch)}</code></div>
            </article>`).join("") : `<div class="empty">${bi("কোনো মিল পাওয়া যায়নি", "No matching engineering phase")}</div>`}
          </div>
        </div>`;
      } else if (subtab === "telemetry") {
        const sampleIcons = ["dash", "bank", "chq", "coins", "ivbox", "tally", "shield", "refresh", "bell", "search", "save", "trash", "sun", "moon", "route", "bot"];
        panel = `<div class="eng-grid2">
          <div class="card">
            <div class="eng-phase-head">
              <h3>${ico("pulse")} ${bi("লাইভ ব্রাউজার ও পিডব্লিউএ অবস্থা", "Live Browser & PWA Runtime")}</h3>
              <span class="eng-badge live">LIVE TELEMETRY</span>
            </div>
            <div class="eng-kv-list">
              <div class="eng-kv"><span>${bi("নেটওয়ার্ক", "Network")}</span><strong class="${online ? "gr" : "rd"}">${online ? bi("অনলাইন", "Online") : bi("অফলাইন", "Offline")}</strong></div>
              <div class="eng-kv"><span>Service Worker</span><strong>${esc(swStatus)}</strong></div>
              <div class="eng-kv"><span>${bi("অফলাইন আউটবক্স", "Offline Outbox")}</span><strong class="num">${obCount} pending · ${obDead} rejected</strong></div>
              <div class="eng-kv"><span>${bi("ডিভাইস স্টোরেজ", "Local storage")}</span><strong class="num">${storageKb()} KB</strong></div>
              <div class="eng-kv"><span>${bi("থিম ও ভাষা", "Theme & Language")}</span><strong>${esc(theme)} · ${esc(LANG)}</strong></div>
              <div class="eng-kv"><span>${bi("রিডিউস মোশন", "Reduced motion")}</span><strong>${redMotion ? bi("চালু (অ্যানিমেশন বন্ধ)", "Active (animations suppressed)") : bi("স্বাভাবিক", "Off (interactive motion)")}</strong></div>
            </div>
          </div>
          <div class="card">
            <div class="eng-phase-head">
              <h3>${ico("bot")} ${bi("পালসোআইকন রানটাইম", "PulsoIcon Motion Registry")}</h3>
              <span class="eng-badge live">LIVE TELEMETRY</span>
            </div>
            <div class="eng-kv-list">
              <div class="eng-kv"><span>Upstream</span><code>${esc(rt ? rt.upstream : "fallback")}</code></div>
              <div class="eng-kv"><span>Pinned commit</span><code>${esc(rt ? rt.commit.slice(0, 12) : "—")}</code></div>
              <div class="eng-kv"><span>Runtime engine</span><strong>${esc(rt ? rt.engine : "static")} (zero-dep WAAPI port)</strong></div>
              <div class="eng-kv"><span>npm Motion parity claimed</span><strong>No (honest WAAPI adaptation)</strong></div>
              <div class="eng-kv"><span>Registered icons</span><strong class="num">${rt ? rt.iconCount : 0}</strong></div>
              <div class="eng-kv"><span>Active WAAPI players</span><strong class="num" id="eng-pi-act">${pi ? pi.activeCount() : 0}</strong></div>
            </div>
            <div class="row" style="margin-top:10px">
              <button type="button" class="btn sm" id="eng-sync-demo">${ico("refresh")} ${bi("সিঙ্ক মোশন পরীক্ষা", "Test sync status motion")}</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="eng-phase-head">
            <h3>${ico("grid")} ${bi("পালসোআইকন ইন্টারেক্টিভ গ্যালারি", "PulsoIcon Interactive Gallery")}</h3>
            <span class="mut xs">${bi("হোভার, ফোকাস বা ট্যাপ করে মোশন দেখুন", "Hover, focus or tap any tile to verify WAAPI motion")}</span>
          </div>
          <div class="eng-icon-gallery">
            ${sampleIcons.map(k => `<button type="button" class="eng-icon-tile" data-eng-ic="${esc(k)}">${ico(k)}<span>${esc(k)}</span></button>`).join("")}
          </div>
        </div>`;
      } else {
        panel = `<div class="eng-grid2">
          <div class="card">
            <div class="eng-phase-head">
              <h3>${ico("trend")} ${bi("৬০-ইউজার আইসোলেটেড লোড বেঞ্চমার্ক", "60-User Isolated Postgres Load")}</h3>
              <span class="eng-badge snap">VERIFIED SNAPSHOT</span>
            </div>
            <div class="tw" style="margin-top:8px">
              <table class="t">
                <thead><tr><th>Profile</th><th class="r">Samples</th><th class="r">p50</th><th class="r">p95</th><th class="r">Errors</th></tr></thead>
                <tbody>
                  ${SNAPSHOT.load60.map(r => `<tr><td>${esc(r.profile)}</td><td class="r num">${esc(r.samples)}</td><td class="r num">${esc(r.p50)}</td><td class="r num">${esc(r.p95)}</td><td class="r num gr">${esc(r.err)}</td></tr>`).join("")}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="eng-phase-head">
              <h3>${ico("shield")} ${bi("মাইগ্রেশন ও রিলিজ প্রস্তুতি", "Staged SQL & Release Gate")}</h3>
              <span class="eng-badge snap">VERIFIED SNAPSHOT</span>
            </div>
            <div class="eng-check-list">
              ${SNAPSHOT.migrations.map(m => `<div class="eng-check-item"><div><strong><code>${esc(m.file)}</code></strong><div class="xs mut">${esc(m.branch)} · ${esc(m.check)}</div></div><span class="eng-badge warn">${esc(m.state)}</span></div>`).join("")}
            </div>
          </div>
        </div>
        <div class="card">
          <div class="eng-phase-head">
            <h3>${ico("check")} ${bi("ডিপ্লয়মেন্ট ও নিরাপত্তা চেকলিস্ট", "Deployment & Safety Readiness Checklist")}</h3>
            <span class="eng-badge snap">VERIFIED SNAPSHOT · ${esc(SNAPSHOT.date)}</span>
          </div>
          <div class="eng-check-list">
            ${SNAPSHOT.readiness.map(item => `<div class="eng-check-item"><span>${esc(item.label)}</span><span class="eng-badge ${item.tone}">${esc(item.state)}</span></div>`).join("")}
          </div>
        </div>`;
      }

      out.innerHTML = `<section class="eng-cc" aria-label="${bi("ইঞ্জিনিয়ারিং কমান্ড সেন্টার", "Engineering Command Center")}">
        <div class="eng-banner">
          <div class="eng-banner-title">
            ${ico("terminal")}
            <div>
              <h2>${bi("ইঞ্জিনিয়ারিং কমান্ড সেন্টার", "Engineering Command Center")}</h2>
              <div class="xs mut">${bi("অ্যাডমিন গভর্নেন্স · কোনো প্রোডাকশন ডাটা বা গোপন কী নেই", "Admin governance · Zero secrets or production financial records")}</div>
            </div>
          </div>
          <div class="eng-badges">
            <span class="eng-badge live">${ico("pulse")} LIVE TELEMETRY</span>
            <span class="eng-badge snap">${ico("gitBranch")} VERIFIED SNAPSHOT · ${esc(SNAPSHOT.baseMainSha)} · v${esc(SNAPSHOT.appVersion)}</span>
          </div>
        </div>
        <div class="eng-kpi-grid">
          <div class="eng-kpi"><div class="eng-kpi-top"><span>${bi("রোডম্যাপ ধাপ", "Mission Phases")}</span>${ico("route")}</div><strong class="num">10 / 10</strong><span class="xs mut">Phases A–J tracked</span></div>
          <div class="eng-kpi"><div class="eng-kpi-top"><span>${bi("পালসোআইকন", "PulsoIcon Slots")}</span>${ico("pulse")}</div><strong class="num">${rt ? rt.iconCount : 0}</strong><span class="xs mut">Pinned ${esc(SNAPSHOT.pulsoCommit)}</span></div>
          <div class="eng-kpi"><div class="eng-kpi-top"><span>${bi("ড্রাফট পিআর", "Draft PRs")}</span>${ico("gitBranch")}</div><strong class="num">3</strong><span class="xs mut">Isolated branches</span></div>
          <div class="eng-kpi"><div class="eng-kpi-top"><span>${bi("প্রোডাকশন পরিবর্তন", "Prod Mutations")}</span>${ico("shield")}</div><strong class="num gr">0</strong><span class="xs mut">Owner-gated only</span></div>
        </div>
        <div class="eng-tabs" role="group" aria-label="${bi("কমান্ড সেন্টার বিভাগ", "Command Center sections")}">
          ${tabs.map(([id, ic, label]) => `<button type="button" class="btn" data-eng-tab="${id}" aria-pressed="${subtab === id}">${ico(ic)}<span>${esc(label)}</span></button>`).join("")}
        </div>
        ${panel}
      </section>`;

      $$("[data-eng-tab]", out).forEach(b => b.onclick = () => {
        subtab = b.dataset.engTab;
        draw();
      });
      $$("[data-eng-f]", out).forEach(b => b.onclick = () => {
        filterStatus = b.dataset.engF;
        draw();
      });
      const qEl = $("#eng-q", out);
      if (qEl) {
        qEl.oninput = () => {
          query = qEl.value;
          const pos = qEl.selectionStart;
          draw();
          const nxt = $("#eng-q", out);
          if (nxt) { nxt.focus(); try { nxt.setSelectionRange(pos, pos); } catch { } }
        };
      }
      const syncBtn = $("#eng-sync-demo", out);
      if (syncBtn && pi) {
        let syncing = false;
        syncBtn.onclick = () => {
          syncing = !syncing;
          const svg = syncBtn.querySelector("svg[data-pulso]");
          if (svg) pi.setStatus(svg, syncing ? "syncing" : "");
          syncBtn.setAttribute("aria-pressed", String(syncing));
          const act = $("#eng-pi-act", out);
          if (act) act.textContent = String(pi.activeCount());
        };
      }
    };

    draw();
  }

  window.vEngCommandCenter = vEngCommandCenter;
})();
