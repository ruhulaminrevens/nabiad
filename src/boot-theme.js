/* NABIAD early theme & font activation (externalized so CSP script-src needs no 'unsafe-inline') */
(function () {
  "use strict";
  try {
    var t = localStorage.getItem("nabiad_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = t;
    /* v6.244: brand colours chosen by the Admin (Admin -> Brand), painted before the first frame */
    var bt = JSON.parse(localStorage.getItem("nabiad_bt") || "null"), set = bt && bt[t === "dark" ? "d" : "l"], k;
    if (set && typeof set === "object") {
      for (k in set) if (/^--[a-z0-9-]+$/.test(k) && typeof set[k] === "string" && /^[#a-z0-9(),.% -]+$/i.test(set[k]) && !/url/i.test(set[k])) document.documentElement.style.setProperty(k, set[k]);
      document.documentElement.setAttribute("data-brand", "custom");
    }
    /* the title bar of the installed app: the Admin's colour, or the page's own white / dark */
    var mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.content = set && /^#[0-9a-f]{6}$/i.test(bt.m) ? bt.m : t === "dark" ? "#131622" : "#ffffff";
    var pr = JSON.parse(localStorage.getItem("nabiad_prefs") || "null");
    if (pr && pr.reduceMotion) document.documentElement.dataset.reducedMotion = "true";
  } catch (e) { }
  var fl = document.getElementById("nabiad-fonts");
  if (fl) {
    if (fl.sheet) fl.media = "all";
    else fl.addEventListener("load", function () { fl.media = "all"; }, { once: true });
  }
})();
