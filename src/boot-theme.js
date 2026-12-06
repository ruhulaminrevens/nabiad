/* NABIAD early theme & font activation (externalized so CSP script-src needs no 'unsafe-inline') */
(function () {
  "use strict";
  try {
    var t = localStorage.getItem("nabiad_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = t;
  } catch (e) { }
  var fl = document.getElementById("nabiad-fonts");
  if (fl) {
    if (fl.sheet) fl.media = "all";
    else fl.addEventListener("load", function () { fl.media = "all"; }, { once: true });
  }
})();
