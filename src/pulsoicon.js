/* NABIAD Smart Finance Suite · PulsoIcon Animated Icon System (Phase C)
 * Upstream: CityPulso/PulsoIcon-Package @ b13f966ab49104e7be6d4392ec8f9c55cc6bc32d
 * License: assets/pulsoicon/LICENSE (ISC + Lucide ISC / Tabler MIT notices preserved verbatim)
 * Runtime classification: Verified zero-dependency WAAPI (Element.animate) port of pinned upstream
 * geometry, pivots and motion recipes (does NOT claim npm Motion-library runtime parity).
 */
(() => {
  "use strict";

  const UPSTREAM_COMMIT = "b13f966ab49104e7be6d4392ec8f9c55cc6bc32d";
  const TRIGGER_SELECTOR = 'button, a, label, summary, [role="button"], [role="menuitem"], [role="tab"], [role="link"], [data-icon-trigger]';
  /* v6.243: icons outside a button (page header tile, KPI tiles, card headings, empty states) play when their block is hovered or tapped */
  const HOST_SELECTOR = '.card, header, h1, h2, h3, h4, .pic, .si, .ent-h, .ent-g, .iv-desc, .empty, .dcx-empty, li, tr';
  const SAFE_TAGS = new Set(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse"]);
  const SAFE_ATTRS = new Set([
    "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2",
    "width", "height", "points", "transform", "fill", "stroke", "stroke-width",
    "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity"
  ]);

  const ICONS = {"alert":{"k":"triangle-alert","n":[["path",{"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"},{"r":"shake","a":1,"o":[11.99,11.993]}],["path",{"d":"M12 9v4"},{"r":"grow","d":0.1,"o":[12,9]}],["path",{"d":"M12 17h.01"},{"r":"pop","d":0.25,"o":[12.005,17]}]]},"bank":{"k":"landmark","n":[["path",{"d":"M10 18v-7"},{"r":"grow","d":0.1,"o":[10,14.5]}],["path",{"d":"M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z"},{"r":"drop","a":2,"o":[12.001,4.5]}],["path",{"d":"M14 18v-7"},{"r":"grow","d":0.15,"o":[14,14.5]}],["path",{"d":"M18 18v-7"},{"r":"grow","d":0.2,"o":[18,14.5]}],["path",{"d":"M3 22h18"},{"r":"growX","d":0.25,"o":[12,22]}],["path",{"d":"M6 18v-7"},{"r":"grow","d":0.05,"o":[6,14.5]}]]},"bell":{"k":"bell","n":[["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"},{"r":"slide","d":0.08,"x":1,"a":1.5,"o":[12,21.5]}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"},{"r":"ring","a":16,"o":[12,3]}]]},"book":{"k":"book-open","n":[["path",{"d":"M12 5v16"},{"r":"fade","o":[12,13]}],["path",{"d":"M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z"},{"r":"open","o":[12,12]}]]},"bot":{"k":"bot","n":[["path",{"d":"M12 8V4H8"},{"r":"swing","d":0.05,"a":14,"o":[12,8]}],["rect",{"width":"16","height":"12","x":"4","y":"8","rx":"2"},{"r":"wobble","a":5,"o":[12,14]}],["path",{"d":"M2 14h2"},{"r":"fade","d":0.2,"o":[12,14]}],["path",{"d":"M20 14h2"},{"r":"fade","d":0.2,"o":[12,14]}],["path",{"d":"M15 13v2"},{"r":"blink","d":0.12,"o":[12,14]}],["path",{"d":"M9 13v2"},{"r":"blink","d":0.12,"o":[12,14]}]]},"bulb":{"k":"lightbulb","n":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"},{"r":"flicker","o":[12,8]}],["path",{"d":"M9 18h6"},{"r":"growX","d":0.15,"o":[12,18]}],["path",{"d":"M10 22h4"},{"r":"growX","d":0.22,"o":[12,22]}]]},"cal":{"k":"calendar","n":[["path",{"d":"M8 2v3"},{"r":"lift","o":[8,3.5]}],["path",{"d":"M16 2v3"},{"r":"lift","d":0.08,"o":[16,3.5]}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"},{"r":"press","a":0.05,"o":[12,21]}],["path",{"d":"M3 9h18"},{"r":"redraw","d":0.15,"o":[12,9]}]]},"cam":{"k":"camera","n":[["path",{"d":"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"},{"r":"press","a":0.06,"o":[12,12]}],["circle",{"cx":"12","cy":"13","r":"3"},{"r":"blink","d":0.1,"o":[12,13]}]]},"card":{"k":"credit-card","n":[["rect",{"width":"20","height":"14","x":"2","y":"5","rx":"2"},{"r":"flip","o":[12,12]}],["line",{"x1":"2","x2":"22","y1":"10","y2":"10"},{"r":"flip","o":[12,12]}],["path",{"d":"M6 14h2"},{"r":"flip","o":[12,12]}]]},"chart":{"k":"chart-column","n":[["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"},{"r":"fade","o":[12,12]}],["path",{"d":"M18 17V9"},{"r":"grow","d":0.16,"o":[18,17]}],["path",{"d":"M13 17V5"},{"r":"grow","d":0.08,"o":[13,17]}],["path",{"d":"M8 17v-3"},{"r":"grow","o":[8,17]}]]},"check":{"k":"circle-check","n":[["circle",{"cx":"12","cy":"12","r":"10"},{"r":"press","a":0.05,"o":[12,12]}],["path",{"d":"m16 9-5.5 5.5L8 12"},{"r":"draw","d":0.1,"o":[12,11.75]}]]},"chev":{"k":"chevron-left","n":[["path",{"d":"m15 18-6-6 6-6"},{"r":"bounce","x":-1,"a":2,"o":[12,12]}]]},"chq":{"k":"receipt-text","n":[["path",{"d":"M13 16H8"},{"r":"growX","d":0.17,"o":[8,12]}],["path",{"d":"M14 8H8"},{"r":"growX","d":0.05,"o":[8,12]}],["path",{"d":"M16 12H8"},{"r":"growX","d":0.11,"o":[8,12]}],["path",{"d":"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"},{"r":"jelly","a":0.05,"o":[12,22]}]]},"clock":{"k":"clock","n":[["circle",{"cx":"12","cy":"12","r":"10"},{"r":"press","a":0.04,"o":[12,12]}],["path",{"d":"M12 6v6l4 2"},{"r":"spin","a":360,"o":[12,12]}]]},"coins":{"k":"coins","n":[["path",{"d":"M13.744 17.736a6 6 0 1 1-7.48-7.48"},{"r":"bounce","d":0.15,"y":-1,"a":1.5,"o":[7.872,16.128]}],["path",{"d":"M15 6h1v4"},{"r":"fade","d":0.1,"o":[15.5,8]}],["path",{"d":"m6.134 14.768.866-.5 2 3.464"},{"r":"bounce","d":0.15,"y":-1,"a":1.5,"o":[7.872,16.128]}],["circle",{"cx":"16","cy":"8","r":"6"},{"r":"flip","o":[16,8]}]]},"copy":{"k":"copy","n":[["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"},{"r":"press","d":0.1,"a":0.05,"o":[15,15]}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"},{"r":"slide","x":-1,"y":-1,"a":1.5,"o":[9,9]}]]},"copyt":{"k":"clipboard-list","n":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"},{"r":"lift","o":[12,4]}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"},{"r":"press","a":0.04,"o":[12,13]}],["path",{"d":"M12 11h4"},{"r":"growX","d":0.15,"o":[14,11]}],["path",{"d":"M12 16h4"},{"r":"growX","d":0.23,"o":[14,16]}],["path",{"d":"M8 11h.01"},{"r":"pop","d":0.1,"o":[8.005,11]}],["path",{"d":"M8 16h.01"},{"r":"pop","d":0.18,"o":[8.005,16]}]]},"dash":{"k":"layout-dashboard","n":[["rect",{"width":"7","height":"9","x":"3","y":"3","rx":"1"},{"r":"grow","o":[6.5,3]}],["rect",{"width":"7","height":"5","x":"14","y":"3","rx":"1"},{"r":"growX","d":0.06,"o":[14,5.5]}],["rect",{"width":"7","height":"9","x":"14","y":"12","rx":"1"},{"r":"grow","d":0.12,"o":[17.5,21]}],["rect",{"width":"7","height":"5","x":"3","y":"16","rx":"1"},{"r":"growX","d":0.18,"o":[3,18.5]}]]},"dl":{"k":"download","n":[["path",{"d":"M12 15V3"},{"r":"bounce","y":1,"a":3,"o":[12,9]}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"},{"r":"press","d":0.15,"a":0.06,"o":[12,21]}],["path",{"d":"m7 10 5 5 5-5"},{"r":"bounce","y":1,"a":3,"o":[12,9]}]]},"edit":{"k":"pencil","n":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"},{"r":"tilt","a":12,"o":[3,21]}],["path",{"d":"m15 5 4 4"},{"r":"tilt","a":12,"o":[3,21]}]]},"eye":{"k":"eye","n":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"},{"r":"blink","o":[12,12]}],["circle",{"cx":"12","cy":"12","r":"3"},{"r":"slide","d":0.25,"x":1,"a":2,"o":[12,12]}]]},"flag":{"k":"flag","n":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"},{"r":"swing","a":8,"o":[4,22]}]]},"gear":{"k":"settings","n":[["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"},{"r":"spin","a":180,"o":[12,12]}],["circle",{"cx":"12","cy":"12","r":"3"},{"r":"spin","a":180,"o":[12,12]}]]},"gitBranch":{"k":"git-branch","n":[["path",{"d":"M15 6a9 9 0 0 0-9 9V3"},{"r":"draw","d":0.08,"o":[10.5,9]}],["circle",{"cx":"18","cy":"6","r":"3"},{"r":"pop","d":0.25,"o":[18,6]}],["circle",{"cx":"6","cy":"18","r":"3"},{"r":"pop","o":[6,18]}]]},"grid":{"k":"layout-grid","n":[["rect",{"width":"7","height":"7","x":"3","y":"3","rx":"1"},{"r":"pop","o":[6.5,6.5]}],["rect",{"width":"7","height":"7","x":"14","y":"3","rx":"1"},{"r":"pop","d":0.06,"o":[17.5,6.5]}],["rect",{"width":"7","height":"7","x":"14","y":"14","rx":"1"},{"r":"pop","d":0.12,"o":[17.5,17.5]}],["rect",{"width":"7","height":"7","x":"3","y":"14","rx":"1"},{"r":"pop","d":0.18,"o":[6.5,17.5]}]]},"home":{"k":"house","n":[["path",{"d":"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"},{"r":"grow","d":0.1,"o":[12,21]}],["path",{"d":"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"},{"r":"press","a":0.04,"o":[12,21]}]]},"img":{"k":"image","n":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2","ry":"2"},{"r":"press","a":0.04,"o":[12,12]}],["circle",{"cx":"9","cy":"9","r":"2"},{"r":"rise","d":0.05,"a":3,"o":[9,9]}],["path",{"d":"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"},{"r":"draw","d":0.15,"o":[13.5,16.164]}]]},"info":{"k":"info","n":[["circle",{"cx":"12","cy":"12","r":"10"},{"r":"press","a":0.05,"o":[12,12]}],["path",{"d":"M12 16v-4"},{"r":"grow","d":0.15,"o":[12,16]}],["path",{"d":"M12 8h.01"},{"r":"drop","d":0.05,"o":[12.005,8]}]]},"ivbox":{"k":"package","n":[["path",{"d":"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"},{"r":"jelly","a":0.06,"o":[12,22]}],["path",{"d":"M12 22V12"},{"r":"grow","d":0.1,"o":[12,22]}],["polyline",{"points":"3.29 7 12 12 20.71 7"},{"r":"jelly","a":0.06,"o":[12,22]}],["path",{"d":"m7.5 4.27 9 5.15"},{"r":"fade","d":0.05,"o":[12,6.845]}]]},"ivcart":{"k":"shopping-cart","n":[["path",{"d":"m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"},{"r":"slide","x":1,"a":1.5,"o":[12.025,10.011]}],["path",{"d":"M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"},{"r":"slide","x":1,"a":1.5,"o":[12.025,10.011]}],["circle",{"cx":"18","cy":"20","r":"2"},{"r":"spin","a":360,"o":[18,20]}],["circle",{"cx":"8","cy":"20","r":"2"},{"r":"spin","a":360,"o":[8,20]}]]},"ivfac":{"k":"factory","n":[["path",{"d":"M12 16h.01"},{"r":"flicker","d":0.18,"o":[12.005,16]}],["path",{"d":"M16 16h.01"},{"r":"flicker","d":0.26,"o":[12.005,16]}],["path",{"d":"M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"},{"r":"press","a":0.04,"o":[12,21]}],["path",{"d":"M8 16h.01"},{"r":"flicker","d":0.1,"o":[12.005,16]}]]},"ivlock":{"k":"lock-keyhole","n":[["circle",{"cx":"12","cy":"16","r":"1"},{"r":"pop","d":0.1,"o":[12,16]}],["rect",{"x":"3","y":"10","width":"18","height":"12","rx":"2"},{"r":"press","d":0.05,"a":0.04,"o":[12,16]}],["path",{"d":"M7 10V7a5 5 0 0 1 10 0v3"},{"r":"lift","o":[12,6]}]]},"ivtruck":{"k":"truck","n":[["path",{"d":"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"},{"r":"slide","x":1,"a":1,"o":[12,11]}],["path",{"d":"M15 18H9"},{"r":"slide","x":1,"a":1,"o":[12,11]}],["path",{"d":"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"},{"r":"slide","x":1,"a":1,"o":[12,11]}],["circle",{"cx":"17","cy":"18","r":"2"},{"r":"spin","a":360,"o":[17,18]}],["circle",{"cx":"7","cy":"18","r":"2"},{"r":"spin","a":360,"o":[7,18]}]]},"key":{"k":"key-round","n":[["path",{"d":"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"},{"r":"turn","a":-25,"o":[7,17]}],["circle",{"cx":"16.5","cy":"7.5","r":".5","fill":"currentColor"},{"r":"pop","d":0.2,"o":[16.5,7.5]}]]},"layers":{"k":"layers","n":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"},{"r":"float","a":2,"o":[12.01,7]}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"},{"r":"float","d":0.08,"a":1,"o":[12,14.499]}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"},{"r":"press","d":0.16,"a":0.04,"o":[12,19.499]}]]},"ledger":{"k":"notebook-text","n":[["path",{"d":"M2 6h4"},{"r":"growX","d":0.05,"o":[2,12]}],["path",{"d":"M2 10h4"},{"r":"growX","d":0.09,"o":[2,12]}],["path",{"d":"M2 14h4"},{"r":"growX","d":0.13,"o":[2,12]}],["path",{"d":"M2 18h4"},{"r":"growX","d":0.17,"o":[2,12]}],["rect",{"width":"16","height":"20","x":"4","y":"2","rx":"2"},{"r":"press","a":0.04,"o":[12,22]}],["path",{"d":"M9.5 8h5"},{"r":"growX","d":0.15,"o":[9.5,12]}],["path",{"d":"M9.5 12H16"},{"r":"growX","d":0.2,"o":[9.5,12]}],["path",{"d":"M9.5 16H14"},{"r":"growX","d":0.25,"o":[9.5,12]}]]},"link":{"k":"link","n":[["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"},{"r":"slide","x":1,"y":-1,"a":1.5,"o":[15.972,8.536]}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"},{"r":"slide","x":-1,"y":1,"a":1.5,"o":[8.028,15.464]}]]},"list":{"k":"list-todo","n":[["path",{"d":"M13 5h8"},{"r":"growX","d":0.15,"o":[13,12]}],["path",{"d":"M13 12h8"},{"r":"growX","d":0.2,"o":[13,12]}],["path",{"d":"M13 19h8"},{"r":"growX","d":0.25,"o":[13,12]}],["path",{"d":"m3 17 2 2 4-4"},{"r":"draw","d":0.1,"o":[6,17]}],["rect",{"x":"3","y":"4","width":"6","height":"6","rx":"1"},{"r":"press","a":0.1,"o":[6,7]}]]},"lock":{"k":"lock","n":[["rect",{"width":"18","height":"11","x":"3","y":"11","rx":"2","ry":"2"},{"r":"shake","d":0.1,"a":0.8,"o":[12,16.5]}],["path",{"d":"M7 11V7a5 5 0 0 1 10 0v4"},{"r":"lift","o":[12,6.5]}]]},"mail":{"k":"mail","n":[["path",{"d":"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"},{"r":"fold","d":0.05,"o":[12,7]}],["rect",{"x":"2","y":"4","width":"20","height":"16","rx":"2"},{"r":"press","a":0.04,"o":[12,12]}]]},"map":{"k":"map-pin","n":[["path",{"d":"M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"},{"r":"bounce","y":-1,"a":2.5,"o":[12,12]}],["circle",{"cx":"12","cy":"10","r":"3"},{"r":"pop","d":0.15,"o":[12,10]}]]},"moon":{"k":"moon","n":[["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"},{"r":"swing","a":20,"o":[12,12]}]]},"more":{"k":"ellipsis","n":[["circle",{"cx":"12","cy":"12","r":"1"},{"r":"bounce","d":0.08,"y":-1,"a":1.5,"o":[12,12]}],["circle",{"cx":"19","cy":"12","r":"1"},{"r":"bounce","d":0.16,"y":-1,"a":1.5,"o":[19,12]}],["circle",{"cx":"5","cy":"12","r":"1"},{"r":"bounce","y":-1,"a":1.5,"o":[5,12]}]]},"net":{"k":"network","n":[["rect",{"x":"16","y":"16","width":"6","height":"6","rx":"1"},{"r":"pop","d":0.36,"o":[19,19]}],["rect",{"x":"2","y":"16","width":"6","height":"6","rx":"1"},{"r":"pop","d":0.3,"o":[5,19]}],["rect",{"x":"9","y":"2","width":"6","height":"6","rx":"1"},{"r":"pop","o":[12,5]}],["path",{"d":"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"},{"r":"draw","d":0.15,"o":[12,14]}],["path",{"d":"M12 12V8"},{"r":"grow","d":0.1,"o":[12,8]}]]},"note":{"k":"banknote","n":[["rect",{"width":"20","height":"12","x":"2","y":"6","rx":"2"},{"r":"flip","o":[12,12]}],["circle",{"cx":"12","cy":"12","r":"2"},{"r":"spin","d":0.1,"a":-360,"o":[12,12]}],["path",{"d":"M6 12h.01M18 12h.01"},{"r":"fade","d":0.2,"o":[12.005,12]}]]},"out":{"k":"log-out","n":[["path",{"d":"m16 17 5-5-5-5"},{"r":"shoot","x":1,"a":3,"o":[15,12]}],["path",{"d":"M21 12H9"},{"r":"shoot","x":1,"a":3,"o":[15,12]}],["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"},{"r":"press","d":0.1,"a":0.04,"o":[6,12]}]]},"pause":{"k":"pause","n":[["rect",{"x":"14","y":"3","width":"5","height":"18","rx":"1"},{"r":"grow","d":0.08,"o":[16.5,21]}],["rect",{"x":"5","y":"3","width":"5","height":"18","rx":"1"},{"r":"grow","o":[7.5,21]}]]},"phone":{"k":"smartphone","n":[["rect",{"width":"14","height":"20","x":"5","y":"2","rx":"2","ry":"2"},{"r":"ring","a":6,"o":[12,12]}],["path",{"d":"M12 18h.01"},{"r":"flicker","d":0.1,"o":[12.005,18]}]]},"pie":{"k":"chart-pie","n":[["path",{"d":"M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"},{"r":"slide","x":1,"y":-1,"a":2,"o":[16.977,7.024]}],["path",{"d":"M21.21 15.89A10 10 0 1 1 8 2.83"},{"r":"spin","d":0.05,"a":-30,"o":[12,12]}]]},"plus":{"k":"circle-plus","n":[["circle",{"cx":"12","cy":"12","r":"10"},{"r":"press","a":0.05,"o":[12,12]}],["path",{"d":"M8 12h8"},{"r":"spin","d":0.1,"a":90,"o":[12,12]}],["path",{"d":"M12 8v8"},{"r":"spin","d":0.1,"a":90,"o":[12,12]}]]},"print":{"k":"printer","n":[["path",{"d":"M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"},{"r":"press","a":0.04,"o":[12,10]}],["path",{"d":"M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"},{"r":"press","a":0.04,"o":[12,10]}],["rect",{"x":"6","y":"14","width":"12","height":"8","rx":"1"},{"r":"slide","d":0.05,"y":1,"a":2,"o":[12,18]}]]},"pulse":{"k":"activity","n":[["path",{"d":"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"},{"r":"redraw","o":[12,12]}]]},"refresh":{"k":"refresh-cw","n":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"},{"r":"spin","a":360,"o":[12,12]}],["path",{"d":"M21 3v5h-5"},{"r":"spin","a":360,"o":[12,12]}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"},{"r":"spin","a":360,"o":[12,12]}],["path",{"d":"M8 16H3v5"},{"r":"spin","a":360,"o":[12,12]}]]},"route":{"k":"route","n":[["circle",{"cx":"6","cy":"19","r":"3"},{"r":"pop","o":[6,19]}],["path",{"d":"M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"},{"r":"draw","d":0.08,"o":[12,12]}],["circle",{"cx":"18","cy":"5","r":"3"},{"r":"pop","d":0.3,"o":[18,5]}]]},"save":{"k":"save","n":[["path",{"d":"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"},{"r":"press","a":0.06,"o":[12,12]}],["path",{"d":"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"},{"r":"pulse","d":0.15,"a":0.06,"o":[12,17]}],["path",{"d":"M7 3v4a1 1 0 0 0 1 1h7"},{"r":"slide","d":0.05,"y":1,"a":1.5,"o":[11,5.5]}]]},"search":{"k":"search","n":[["path",{"d":"m21 21-4.34-4.34"},{"r":"swing","a":14,"o":[11,11]}],["circle",{"cx":"11","cy":"11","r":"8"},{"r":"swing","a":14,"o":[11,11]}]]},"share":{"k":"share-2","n":[["circle",{"cx":"18","cy":"5","r":"3"},{"r":"pop","d":0.15,"o":[18,5]}],["circle",{"cx":"6","cy":"12","r":"3"},{"r":"pop","o":[6,12]}],["circle",{"cx":"18","cy":"19","r":"3"},{"r":"pop","d":0.28,"o":[18,19]}],["line",{"x1":"8.59","x2":"15.42","y1":"13.51","y2":"17.49"},{"r":"draw","d":0.2,"o":[12.005,15.5]}],["line",{"x1":"15.41","x2":"8.59","y1":"6.51","y2":"10.49"},{"r":"draw","d":0.08,"o":[12,8.5]}]]},"shield":{"k":"shield-check","n":[["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"},{"r":"press","a":0.05,"o":[12,12.001]}],["path",{"d":"m9 12 2 2 4-4"},{"r":"draw","d":0.1,"o":[12,12]}]]},"sliders":{"k":"sliders-horizontal","n":[["path",{"d":"M10 5H3"},{"r":"slide","x":1,"a":2,"o":[12,5]}],["path",{"d":"M12 19H3"},{"r":"slide","d":0.12,"x":1,"a":2,"o":[12,19]}],["path",{"d":"M14 3v4"},{"r":"slide","x":1,"a":2,"o":[12,5]}],["path",{"d":"M16 17v4"},{"r":"slide","d":0.12,"x":1,"a":2,"o":[12,19]}],["path",{"d":"M21 12h-9"},{"r":"slide","d":0.06,"x":-1,"a":2,"o":[12,12]}],["path",{"d":"M21 19h-5"},{"r":"slide","d":0.12,"x":1,"a":2,"o":[12,19]}],["path",{"d":"M21 5h-7"},{"r":"slide","x":1,"a":2,"o":[12,5]}],["path",{"d":"M8 10v4"},{"r":"slide","d":0.06,"x":-1,"a":2,"o":[12,12]}],["path",{"d":"M8 12H3"},{"r":"slide","d":0.06,"x":-1,"a":2,"o":[12,12]}]]},"sun":{"k":"sun","n":[["circle",{"cx":"12","cy":"12","r":"4"},{"r":"pulse","a":0.1,"o":[12,12]}],["path",{"d":"M12 2v2"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"M12 20v2"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m4.93 4.93 1.41 1.41"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m17.66 17.66 1.41 1.41"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"M2 12h2"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"M20 12h2"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m6.34 17.66-1.41 1.41"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m19.07 4.93-1.41 1.41"},{"r":"spin","a":90,"o":[12,12]}]]},"table":{"k":"table","n":[["path",{"d":"M12 3v18"},{"r":"grow","d":0.15,"o":[12,3]}],["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"},{"r":"press","a":0.04,"o":[12,12]}],["path",{"d":"M3 9h18"},{"r":"growX","d":0.05,"o":[3,12]}],["path",{"d":"M3 15h18"},{"r":"growX","d":0.11,"o":[3,12]}]]},"tally":{"k":"database","n":[["ellipse",{"cx":"12","cy":"5","rx":"9","ry":"3"},{"r":"float","a":1.5,"o":[12,5]}],["path",{"d":"M3 5V19A9 3 0 0 0 21 19V5"},{"r":"press","d":0.12,"a":0.04,"o":[12,22]}],["path",{"d":"M3 12A9 3 0 0 0 21 12"},{"r":"float","d":0.08,"a":1,"o":[12,13.5]}]]},"terminal":{"k":"terminal","n":[["path",{"d":"M12 19h8"},{"r":"flicker","d":0.05,"o":[16,19]}],["path",{"d":"m4 17 6-6-6-6"},{"r":"slide","x":1,"a":1.5,"o":[7,11]}]]},"trash":{"k":"trash","n":[["path",{"d":"M10 11v6"},{"r":"press","d":0.05,"a":0.05,"o":[12,22]}],["path",{"d":"M14 11v6"},{"r":"press","d":0.05,"a":0.05,"o":[12,22]}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"},{"r":"press","d":0.05,"a":0.05,"o":[12,22]}],["path",{"d":"M3 6h18"},{"r":"lift","a":-12,"o":[3,6]}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"},{"r":"lift","a":-12,"o":[3,6]}]]},"trend":{"k":"trending-up","n":[["path",{"d":"M16 7h6v6"},{"r":"slide","d":0.2,"x":1,"y":-1,"a":1.5,"o":[19,10]}],["path",{"d":"m22 7-8.5 8.5-5-5L2 17"},{"r":"drawBack","o":[12,12]}]]},"users":{"k":"users","n":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"},{"r":"rise","d":0.05,"a":1,"o":[9,18]}],["path",{"d":"M16 3.128a4 4 0 0 1 0 7.744"},{"r":"slide","d":0.1,"x":1,"a":1,"o":[19,12.064]}],["path",{"d":"M22 21v-2a4 4 0 0 0-3-3.87"},{"r":"slide","d":0.1,"x":1,"a":1,"o":[19,12.064]}],["circle",{"cx":"9","cy":"7","r":"4"},{"r":"float","a":1.5,"o":[9,7]}]]},"vault":{"k":"vault","n":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"},{"r":"press","a":0.03,"o":[12,12]}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"},{"r":"pop","d":0.2,"o":[7.5,7.5]}],["path",{"d":"m7.9 7.9 2.7 2.7"},{"r":"spin","d":0.05,"a":180,"o":[12,12]}],["circle",{"cx":"16.5","cy":"7.5","r":".5","fill":"currentColor"},{"r":"pop","d":0.24,"o":[16.5,7.5]}],["path",{"d":"m13.4 10.6 2.7-2.7"},{"r":"spin","d":0.05,"a":180,"o":[12,12]}],["circle",{"cx":"7.5","cy":"16.5","r":".5","fill":"currentColor"},{"r":"pop","d":0.28,"o":[7.5,16.5]}],["path",{"d":"m7.9 16.1 2.7-2.7"},{"r":"spin","d":0.05,"a":180,"o":[12,12]}],["circle",{"cx":"16.5","cy":"16.5","r":".5","fill":"currentColor"},{"r":"pop","d":0.32,"o":[16.5,16.5]}],["path",{"d":"m13.4 13.4 2.7 2.7"},{"r":"spin","d":0.05,"a":180,"o":[12,12]}],["circle",{"cx":"12","cy":"12","r":"2"},{"r":"spin","d":0.05,"a":180,"o":[12,12]}]]},"wallet":{"k":"wallet","n":[["path",{"d":"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"},{"r":"slide","d":0.05,"y":-1,"a":1.5,"o":[12.5,9.5]}],["path",{"d":"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"},{"r":"press","a":0.04,"o":[12,13]}]]},"x":{"k":"x","n":[["path",{"d":"M18 6 6 18"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m6 6 12 12"},{"r":"spin","a":90,"o":[12,12]}]]},"xmark":{"k":"circle-x","n":[["circle",{"cx":"12","cy":"12","r":"10"},{"r":"spin","a":90,"o":[12,12]}],["path",{"d":"m15 9-6 6"},{"r":"draw","d":0.15,"o":[12,12]}],["path",{"d":"m9 9 6 6"},{"r":"draw","d":0.25,"o":[12,12]}]]}};

  const back = { duration: 0.25, ease: "easeOut" };
  const at = (p, duration, extra) => Object.assign({ duration, delay: p.d || 0, ease: "easeInOut" }, extra || {});
  const tRest = { x: 0, y: 0, rotate: 0, scale: 1, scaleX: 1, scaleY: 1, skewY: 0, opacity: 1, transition: back };

  const RECIPES = {
    draw: p => ({ normal: { pathLength: 1, opacity: 1, transition: back }, animate: { pathLength: [0, 1], opacity: [0, 1], transition: at(p, 0.55, { opacity: { duration: 0.1, delay: p.d || 0 } }) } }),
    drawBack: p => ({ normal: { pathLength: 1, pathOffset: 0, opacity: 1, transition: back }, animate: { pathLength: [0, 1], pathOffset: [1, 0], opacity: [0, 1], transition: at(p, 0.55, { opacity: { duration: 0.1, delay: p.d || 0 } }) } }),
    drawOut: p => ({ normal: { pathLength: 1, pathOffset: 0, opacity: 1, transition: back }, animate: { pathLength: [0, 1], pathOffset: [0.5, 0], opacity: [0, 1], transition: at(p, 0.55, { opacity: { duration: 0.1, delay: p.d || 0 } }) } }),
    redraw: p => ({ normal: { pathLength: 1, pathOffset: 0, transition: back }, animate: { pathLength: [1, 0, 1], pathOffset: [0, 1, 0], transition: at(p, 0.7) } }),
    pop: p => ({ normal: tRest, animate: { scale: [0, 1 + (p.a || 0.25), 1], opacity: [0, 1, 1], transition: at(p, 0.45) } }),
    press: p => ({ normal: tRest, animate: { scale: [1, 1 - (p.a || 0.15), 1.05, 1], transition: at(p, 0.4) } }),
    spin: p => ({ normal: { rotate: 0, transition: { duration: 0 } }, animate: { rotate: [0, p.a || 360], transition: at(p, 0.8) } }),
    turn: p => ({ normal: tRest, animate: { rotate: [0, p.a || 90, 0], transition: at(p, 0.7) } }),
    ring: p => { const a = p.a || 14; return { normal: tRest, animate: { rotate: [0, -a, a * 0.85, -a * 0.55, a * 0.3, 0], transition: at(p, 0.7) } }; },
    beat: p => { const a = p.a || 0.16; return { normal: tRest, animate: { scale: [1, 1 + a, 1 - a * 0.3, 1 + a * 0.6, 1], transition: at(p, 0.65) } }; },
    pulse: p => ({ normal: tRest, animate: { scale: [1, 1 + (p.a || 0.08), 1], transition: at(p, 0.6) } }),
    slide: p => ({ normal: tRest, animate: { x: [0, (p.x || 0) * (p.a || 2.5), 0], y: [0, (p.y || 0) * (p.a || 2.5), 0], transition: at(p, 0.5) } }),
    shoot: p => { const a = p.a || 7; return { normal: tRest, animate: { x: [0, (p.x || 0) * a, -(p.x || 0) * a, 0], y: [0, (p.y || 0) * a, -(p.y || 0) * a, 0], opacity: [1, 0, 0, 1], transition: at(p, 0.6, { times: [0, 0.4, 0.41, 1] }) } }; },
    bounce: p => { const a = p.a || 3; return { normal: tRest, animate: { x: [0, (p.x || 0) * a, 0, (p.x || 0) * a * 0.4, 0], y: [0, (p.y || 0) * a, 0, (p.y || 0) * a * 0.4, 0], transition: at(p, 0.6) } }; },
    shake: p => { const a = p.a || 1.5; return { normal: tRest, animate: { x: [0, -a, a, -a * 0.6, a * 0.6, 0], transition: at(p, 0.5) } }; },
    tilt: p => { const a = p.a || 12; return { normal: tRest, animate: { rotate: [0, -a, a * 0.6, -a * 0.3, 0], transition: at(p, 0.7) } }; },
    swing: p => { const a = p.a || 10; return { normal: tRest, animate: { rotate: [0, a, -a * 0.75, a * 0.4, 0], transition: at(p, 0.8) } }; },
    lift: p => ({ normal: tRest, animate: { x: [0, (p.x || 0) * 2.5, 0], y: [0, (p.y || -1) * 2.5, 0], rotate: [0, p.a || 0, 0], transition: at(p, 0.55) } }),
    blink: p => ({ normal: tRest, animate: { scaleY: [1, 0.1, 1], transition: at(p, 0.35) } }),
    flip: p => ({ normal: tRest, animate: { scaleX: [1, -1, 1], transition: at(p, 0.6) } }),
    open: p => ({ normal: tRest, animate: { scaleX: [1, 1 - (p.a || 0.35), 1], skewY: [0, -(p.y || 6), 0], transition: at(p, 0.6) } }),
    fold: p => ({ normal: tRest, animate: { scaleY: [1, -1, 1], transition: at(p, 0.6) } }),
    fade: p => ({ normal: tRest, animate: { opacity: [1, 0.15, 1], transition: at(p, 0.5) } }),
    twinkle: p => { const a = p.a || 18; return { normal: tRest, animate: { rotate: [0, -a, a, 0], scale: [1, 0.85, 1.1, 1], transition: at(p, 0.7) } }; },
    float: p => ({ normal: tRest, animate: { y: [0, -(p.a || 1.5), 0], transition: at(p, 0.6) } }),
    grow: p => ({ normal: tRest, animate: { scaleY: [0, 1], transition: at(p, 0.45) } }),
    drop: p => { const a = p.a || 6; return { normal: tRest, animate: { x: [(p.x || 0) * a, 0], y: [(p.y || -1) * a, 0], opacity: [0, 1], transition: at(p, 0.45, { ease: [0.34, 1.56, 0.64, 1] }) } }; },
    rise: p => ({ normal: tRest, animate: { y: [p.a || 3, 0], opacity: [0, 1], transition: at(p, 0.5, { ease: [0.22, 1, 0.36, 1] }) } }),
    stamp: p => ({ normal: tRest, animate: { scale: [1 + (p.a || 0.6), 0.92, 1], opacity: [0, 1, 1], transition: at(p, 0.45) } }),
    jelly: p => { const a = p.a || 0.18; return { normal: tRest, animate: { scaleX: [1, 1 + a, 1 - a * 0.6, 1 + a * 0.3, 1], scaleY: [1, 1 - a, 1 + a * 0.6, 1 - a * 0.3, 1], transition: at(p, 0.7) } }; },
    roll: p => { const a = p.a || 3, d = p.x || 1; return { normal: tRest, animate: { x: [0, d * a, 0], rotate: [0, d * 180, 360 * d], transition: at(p, 0.8) } }; },
    sway: p => { const a = p.a || 6; return { normal: tRest, animate: { rotate: [0, a, -a, a * 0.5, 0], transition: at(p, 1) } }; },
    flicker: p => ({ normal: tRest, animate: { opacity: [1, 0.3, 1, 0.5, 1], transition: at(p, 0.6, { times: [0, 0.2, 0.4, 0.6, 1] }) } }),
    wobble: p => { const a = p.a || 8; return { normal: tRest, animate: { rotate: [0, -a, a, 0], scale: [1, 1.08, 1.08, 1], transition: at(p, 0.6) } }; },
    growX: p => ({ normal: tRest, animate: { scaleX: [0, 1], transition: at(p, 0.45) } })
  };

  const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const attrName = k => k.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
  const cssEase = e => Array.isArray(e) ? `cubic-bezier(${e.join(",")})` : (e === "easeOut" ? "ease-out" : "ease-in-out");

  function variantsOf(m) {
    const fn = RECIPES[m.r];
    return fn ? fn({ d: m.d || 0, x: m.x || 0, y: m.y || 0, a: m.a || 0 }) : null;
  }

  function hasTransforms(st) {
    return st && ("x" in st || "y" in st || "rotate" in st || "scale" in st || "scaleX" in st || "scaleY" in st || "skewY" in st);
  }

  function renderShape(node, idx) {
    const [tag, rawAttrs, m] = node;
    if (!SAFE_TAGS.has(tag)) return "";
    const attrs = {};
    for (const [k, v] of Object.entries(rawAttrs || {})) {
      const ak = attrName(k);
      if (!SAFE_ATTRS.has(ak)) continue;
      if (ak === "transform" && m) continue;
      attrs[ak] = v;
    }
    if (m) {
      const v = variantsOf(m);
      const normal = v ? v.normal : {};
      if (normal.pathLength !== undefined) {
        attrs.pathLength = "1";
        attrs["stroke-dashoffset"] = String(-(Number(normal.pathOffset || 0)) || 0);
        attrs["stroke-dasharray"] = `${normal.pathLength} 1`;
      }
      const o = m.o || [12, 12];
      const st = ["transform-box:view-box"];
      if (hasTransforms(normal)) st.push("transform:none");
      if (normal.opacity !== undefined) st.push(`opacity:${normal.opacity}`);
      st.push(`transform-origin:${o[0]}px ${o[1]}px 0`);
      attrs.style = st.join(";");
      attrs["data-pi-n"] = String(idx);
    }
    const attrStr = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join("");
    const el = `<${tag}${attrStr}/>`;
    if (m && rawAttrs && rawAttrs.transform) {
      return `<g transform="${esc(rawAttrs.transform)}">${el}</g>`;
    }
    return el;
  }

  function render(slot, opts) {
    const data = ICONS[slot];
    if (!data) return null;
    const o = opts || {};
    const cls = `pulsoicon pulsoicon-${data.k}${o.className ? " " + esc(o.className) : ""}`;
    const styleParts = ["overflow:visible"];
    if (data.s) {
      const v = variantsOf(data.s);
      const [ox, oy] = data.s.o || [12, 12];
      styleParts.push(`transform-origin:${(ox / 24) * 100}% ${(oy / 24) * 100}%`);
      if (v && v.normal.opacity !== undefined) styleParts.push(`opacity:${v.normal.opacity}`);
      if (v && hasTransforms(v.normal)) styleParts.push("transform:none");
    }
    const extra = [];
    if (o.status) extra.push(` data-pulso-status="${esc(o.status)}"`);
    if (o.animated === false) extra.push(' data-pulso-animated="false"');
    const children = data.n.map((node, i) => renderShape(node, i)).join("");
    return `<svg aria-hidden="true" class="${cls}" data-pulso="${esc(slot)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="${styleParts.join(";")}"${extra.join("")}>${children}</svg>`;
  }

  /* ---------- WAAPI Runtime (leak-free document delegation + WeakMap) ---------- */
  const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const reducedMotion = () => !!(
    (mq && mq.matches) ||
    (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset.reducedMotion === "true")
  );

  const states = new WeakMap();
  const activePlayers = new Set();

  function buildTransform(frame) {
    const parts = [];
    if (frame.x || frame.y) parts.push(`translate(${frame.x || 0}px, ${frame.y || 0}px)`);
    if (frame.rotate) parts.push(`rotate(${frame.rotate}deg)`);
    if (frame.skewY) parts.push(`skewY(${frame.skewY}deg)`);
    if (frame.scale !== undefined && frame.scale !== 1) parts.push(`scale(${frame.scale})`);
    if (frame.scaleX !== undefined && frame.scaleX !== 1) parts.push(`scaleX(${frame.scaleX})`);
    if (frame.scaleY !== undefined && frame.scaleY !== 1) parts.push(`scaleY(${frame.scaleY})`);
    return parts.length ? parts.join(" ") : "none";
  }

  function animateElement(el, state, mode) {
    if (!el || typeof el.animate !== "function" || !state) return [];
    const tr = state.transition || {};
    const fill = mode === "animate" ? "both" : "none";
    const dur = Math.max(0, Number(tr.duration || 0)) * 1000;
    const delay = Math.max(0, Number(tr.delay || 0)) * 1000;
    const easing = cssEase(tr.ease);
    const out = [];

    if (mode === "normal") {
      if (dur === 0) return out;
      const kf = {};
      if (hasTransforms(state)) kf.transform = "none";
      if (state.opacity !== undefined) kf.opacity = state.opacity;
      if (state.pathLength !== undefined) {
        kf.strokeDasharray = `${state.pathLength} 1`;
        kf.strokeDashoffset = String(-(Number(state.pathOffset || 0)) || 0);
      }
      if (Object.keys(kf).length) {
        try { out.push(el.animate([kf], { duration: dur, delay, easing, fill: "none" })); } catch { }
      }
      return out;
    }

    // Separate opacity track when upstream recipe specifies transition.opacity (draw / drawBack / drawOut)
    const hasSepOpacity = tr.opacity && state.opacity !== undefined;
    if (hasSepOpacity) {
      const opArr = Array.isArray(state.opacity) ? state.opacity : [state.opacity];
      const opDur = Math.max(0, Number(tr.opacity.duration || 0.1)) * 1000;
      const opDelay = Math.max(0, Number(tr.opacity.delay !== undefined ? tr.opacity.delay : (tr.delay || 0))) * 1000;
      try {
        out.push(el.animate(opArr.map(v => ({ opacity: v })), { duration: opDur, delay: opDelay, easing, fill }));
      } catch { }
    }

    const keys = Object.keys(state).filter(k => k !== "transition" && !(hasSepOpacity && k === "opacity"));
    if (!keys.length) return out;
    const len = keys.reduce((m, k) => Math.max(m, Array.isArray(state[k]) ? state[k].length : 1), 1);
    const frames = [];
    for (let i = 0; i < len; i++) {
      const raw = {};
      for (const k of keys) {
        const val = state[k];
        raw[k] = Array.isArray(val) ? val[Math.min(i, val.length - 1)] : val;
      }
      const kf = {};
      if (hasTransforms(raw)) kf.transform = buildTransform(raw);
      if (raw.opacity !== undefined) kf.opacity = raw.opacity;
      if (raw.pathLength !== undefined) {
        kf.strokeDasharray = `${raw.pathLength} 1`;
        kf.strokeDashoffset = String(-(Number(raw.pathOffset || 0)) || 0);
      }
      if (tr.times && tr.times[i] !== undefined) kf.offset = tr.times[i];
      frames.push(kf);
    }
    if (frames.length) {
      try { out.push(el.animate(frames, { duration: dur, delay, easing, fill })); } catch { }
    }
    return out;
  }

  function getTargets(svg) {
    const slot = svg.getAttribute("data-pulso");
    const data = slot ? ICONS[slot] : null;
    if (!data) return [];
    const list = [];
    if (data.s) {
      const v = variantsOf(data.s);
      if (v) list.push({ el: svg, motion: v });
    }
    svg.querySelectorAll("[data-pi-n]").forEach(el => {
      const idx = Number(el.getAttribute("data-pi-n"));
      const nd = data.n[idx];
      if (nd && nd[2]) {
        const v = variantsOf(nd[2]);
        if (v) list.push({ el, motion: v });
      }
    });
    return list;
  }

  function getState(svg) {
    let st = states.get(svg);
    if (!st) {
      st = { anims: [], statusTimer: 0 };
      states.set(svg, st);
    }
    return st;
  }

  function cancelAll(svg) {
    const st = states.get(svg);
    if (!st) return;
    st.anims.forEach(a => { try { a.cancel(); } catch { } });
    st.anims = [];
    if (st.statusTimer) { clearTimeout(st.statusTimer); st.statusTimer = 0; }
    activePlayers.delete(svg);
  }

  function play(svg, opts) {
    if (!svg || !svg.isConnected || reducedMotion() || svg.getAttribute("data-pulso-animated") === "false") return Promise.resolve();
    sweepDetached();
    const st = getState(svg);
    st.anims.forEach(a => { try { a.cancel(); } catch { } });
    const anims = [];
    for (const { el, motion } of getTargets(svg)) {
      anims.push(...animateElement(el, motion.animate, "animate"));
    }
    st.anims = anims;
    if (!anims.length) return Promise.resolve();
    activePlayers.add(svg);
    const done = Promise.allSettled(anims.map(a => a.finished));
    if (opts && opts.autoReset) {
      done.then(() => { if (st.anims === anims) reset(svg); });
    } else {
      done.then(() => { if (!svg.isConnected) activePlayers.delete(svg); });
    }
    return done;
  }

  function reset(svg) {
    if (!svg) return Promise.resolve();
    const st = states.get(svg);
    if (!st) return Promise.resolve();
    const prev = st.anims;
    if (!svg.isConnected || reducedMotion()) {
      cancelAll(svg);
      return Promise.resolve();
    }
    const targets = getTargets(svg);
    const next = [];
    for (const { el, motion } of targets) {
      next.push(...animateElement(el, motion.normal, "normal"));
    }
    prev.forEach(a => { try { a.cancel(); } catch { } });
    st.anims = next;
    if (!next.length) {
      activePlayers.delete(svg);
      return Promise.resolve();
    }
    const done = Promise.allSettled(next.map(a => a.finished));
    done.then(() => {
      if (st.anims === next) {
        st.anims = [];
        activePlayers.delete(svg);
      }
    });
    return done;
  }

  /* an icon removed from the page while playing (route change under a hovered button) never gets pointerout: stop it */
  function sweepDetached() {
    for (const svg of [...activePlayers]) if (!svg.isConnected) cancelAll(svg);
  }

  function stopAllActive() {
    for (const svg of [...activePlayers]) cancelAll(svg);
    activePlayers.clear();
  }

  function findIcons(trigger) {
    if (!trigger || !trigger.querySelectorAll) return [];
    const list = [];
    if (trigger.matches && trigger.matches("svg[data-pulso]")) list.push(trigger);
    trigger.querySelectorAll("svg[data-pulso]").forEach(s => {
      const owner = s.closest(TRIGGER_SELECTOR) || s;
      if (owner === trigger) list.push(s);
    });
    return list;
  }

  function setStatus(svg, status) {
    if (!svg) return;
    if (status) svg.setAttribute("data-pulso-status", status);
    else svg.removeAttribute("data-pulso-status");
    const st = getState(svg);
    if (st.statusTimer) { clearTimeout(st.statusTimer); st.statusTimer = 0; }
    if (status === "syncing" && !reducedMotion() && svg.isConnected) {
      let cycles = 0;
      const tick = () => {
        if (!svg.isConnected || svg.getAttribute("data-pulso-status") !== "syncing" || reducedMotion() || cycles >= 12) {
          cancelAll(svg);
          return;
        }
        cycles++;
        play(svg, { autoReset: true }).then(() => {
          if (svg.isConnected && svg.getAttribute("data-pulso-status") === "syncing" && !reducedMotion()) {
            st.statusTimer = setTimeout(tick, 220);
          }
        });
      };
      tick();
    } else {
      reset(svg);
    }
  }

  /* icons of a host block that are not inside a button of their own */
  function hostIcons(host) {
    if (!host || !host.querySelectorAll) return [];
    return [...host.querySelectorAll("svg[data-pulso]")].filter(s => !s.closest(TRIGGER_SELECTOR) && s.closest(HOST_SELECTOR) === host).slice(0, 6);
  }

  /* v6.243 entrance: right after a page opens (route change or first load), every icon plays once as it comes into view,
     a few at a time. Icons added later by list re-renders (typing in a search box) do not replay. */
  const seen = new WeakSet();
  let routeAt = 0, queue = [], qTimer = 0, routeCount = 0;
  const ENTRANCE_WINDOW = 2500, ENTRANCE_MAX = 60, STAGGER = 40;
  function flush() {
    qTimer = 0;
    const batch = queue.splice(0, 12);
    batch.forEach((svg, i) => setTimeout(() => { if (svg.isConnected) play(svg, { autoReset: true }); }, i * STAGGER));
    if (queue.length) qTimer = setTimeout(flush, batch.length * STAGGER);
  }
  function entrance(svg) {
    if (reducedMotion() || document.hidden || routeCount >= ENTRANCE_MAX || svg.closest(".modal, .toast")) return;
    routeCount++;
    queue.push(svg);
    if (!qTimer) qTimer = setTimeout(flush, 80);
  }
  const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); entrance(en.target); } });
  }, { rootMargin: "0px 0px -6% 0px" }) : null;
  function watch(svg) {
    if (seen.has(svg)) return;
    seen.add(svg);
    if (io && Date.now() - routeAt < ENTRANCE_WINDOW) io.observe(svg);
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches("svg[data-pulso]")) watch(node);
    else if (node.firstElementChild) node.querySelectorAll("svg[data-pulso]").forEach(watch);
  }
  function newRoute() { routeAt = Date.now(); routeCount = 0; queue = []; }

  if (typeof document !== "undefined") {
    let hoveredTrigger = null, hoveredHost = null;
    if (io && typeof MutationObserver !== "undefined") {
      newRoute();
      window.addEventListener("hashchange", newRoute);
      new MutationObserver(ms => { if (Date.now() - routeAt >= ENTRANCE_WINDOW) return; for (const m of ms) m.addedNodes.forEach(scan); })
        .observe(document.documentElement, { childList: true, subtree: true });
      const first = () => document.querySelectorAll("svg[data-pulso]").forEach(watch);
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", first); else first();
    }
    document.addEventListener("pointerover", e => {
      if (e.pointerType === "touch") return;
      const tr = e.target && e.target.closest ? e.target.closest(TRIGGER_SELECTOR) : null;
      if (!tr) {
        const host = e.target && e.target.closest ? e.target.closest(HOST_SELECTOR) : null;
        if (host !== hoveredHost) { hoveredHost = host; hostIcons(host).forEach(s => play(s, { autoReset: true })); }
        return;
      }
      if (tr === hoveredTrigger) return;
      if (hoveredTrigger && !hoveredTrigger.contains(tr)) {
        findIcons(hoveredTrigger).forEach(reset);
      }
      hoveredTrigger = tr;
      findIcons(tr).forEach(s => play(s));
    }, { passive: true });

    document.addEventListener("pointerout", e => {
      if (e.pointerType === "touch" || !hoveredTrigger) return;
      const rel = e.relatedTarget;
      if (rel && hoveredTrigger.contains(rel)) return;
      findIcons(hoveredTrigger).forEach(reset);
      hoveredTrigger = null;
    }, { passive: true });

    document.addEventListener("focusin", e => {
      const tr = e.target && e.target.closest ? e.target.closest(TRIGGER_SELECTOR) : null;
      if (tr) findIcons(tr).forEach(s => play(s));
    });

    document.addEventListener("focusout", e => {
      const tr = e.target && e.target.closest ? e.target.closest(TRIGGER_SELECTOR) : null;
      if (tr && (!e.relatedTarget || !tr.contains(e.relatedTarget))) {
        findIcons(tr).forEach(reset);
      }
    });

    document.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch") return;
      const tr = e.target && e.target.closest ? e.target.closest(TRIGGER_SELECTOR) : null;
      if (tr) findIcons(tr).forEach(s => play(s, { autoReset: true }));
      else hostIcons(e.target && e.target.closest ? e.target.closest(HOST_SELECTOR) : null).forEach(s => play(s, { autoReset: true }));
    }, { passive: true });

    if (mq) {
      const onMq = () => { if (reducedMotion()) stopAllActive(); };
      /* a list of its own, never read: Chromium can skip "change" on a list whose .matches was read first, as reducedMotion() does with mq */
      const heard = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (heard.addEventListener) heard.addEventListener("change", onMq);
      else if (heard.addListener) heard.addListener(onMq);
    }
    window.addEventListener("nabiad:motion-change", () => {
      if (reducedMotion()) stopAllActive();
    });
  }

  window.PulsoIcon = {
    RUNTIME: Object.freeze({
      upstream: "CityPulso/PulsoIcon-Package",
      commit: UPSTREAM_COMMIT,
      licenseSha: "19c35a748caeda0ab5092ae08501e9ec008612a0",
      engine: "waapi-port",
      motionLibraryParityClaimed: false,
      iconCount: Object.keys(ICONS).length
    }),
    KEYS: Object.freeze(Object.keys(ICONS)),
    has: slot => Object.prototype.hasOwnProperty.call(ICONS, slot),
    render,
    play,
    reset,
    cancelAll,
    stopAllActive,
    setStatus,
    reducedMotion,
    activeCount: () => { sweepDetached(); return activePlayers.size; }
  };
})();
