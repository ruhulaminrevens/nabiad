/* v6.299 Dashboard weather tile. Data: MET Norway (api.met.no, CC BY 4.0; credit and link are in the details window). Only the place, cut to
   two decimals (about 1 km), is sent. The device location is asked for once; without it the tile shows Dhaka and says so.
   The name of the place comes from OpenStreetMap (nominatim, ODbL), asked only when the details window opens and kept on the device. */
"use strict";
const WX_DHAKA = { lat: 23.81, lon: 90.41, own: false }, WX_KEEP = 30 * 60e3;
let WX = null, WX_RUN = null;

/* symbol_code of MET Norway, for example "lightrainshowers_night" -> [picture, Bangla, English] */
function wxKind(code) {
  const c = String(code || ""), night = /_night/.test(c), k = c.split("_")[0];
  if (/thunder/.test(k)) return ["storm", "বজ্রবৃষ্টি", "Thunderstorm"];
  if (/snow|sleet/.test(k)) return ["snow", "তুষার", /sleet/.test(k) ? "Sleet" : "Snow"];
  if (/rain/.test(k)) return ["rain", /light/.test(k) ? "হালকা বৃষ্টি" : /heavy/.test(k) ? "ভারী বৃষ্টি" : "বৃষ্টি", /light/.test(k) ? "Light rain" : /heavy/.test(k) ? "Heavy rain" : "Rain"];
  if (k === "fog") return ["fog", "কুয়াশা", "Fog"];
  if (k === "cloudy") return ["cloud", "মেঘলা", "Cloudy"];
  if (k === "partlycloudy") return [night ? "moon-cloud" : "sun-cloud", "আংশিক মেঘলা", "Partly cloudy"];
  if (k === "fair") return [night ? "moon-cloud" : "sun-cloud", "প্রায় পরিষ্কার", "Mostly clear"];
  if (k === "clearsky") return [night ? "moon" : "sun", "পরিষ্কার আকাশ", "Clear sky"];
  return ["cloud", "আবহাওয়া", "Weather"];
}
/* the hour that is running now, then every third hour */
function wxRead(j, now = Date.now()) {
  const ts = j?.properties?.timeseries || [], at = Math.max(0, ts.findIndex((x, i) => !ts[i + 1] || Date.parse(ts[i + 1].time) > now));
  const one = x => { const d = x?.data?.instant?.details, s = x?.data?.next_1_hours || x?.data?.next_6_hours; return d && Number.isFinite(d.air_temperature) ? { t: Date.parse(x.time), c: Math.round(d.air_temperature), hum: d.relative_humidity, wind: d.wind_speed, code: s?.summary?.symbol_code || "" } : null; };
  const cur = one(ts[at]); return cur && { ...cur, next: [3, 6, 9, 12].map(n => one(ts[at + n])).filter(Boolean) };
}
const wxPlace = () => new Promise(res => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), own: true }), () => res(null), { maximumAge: WX_KEEP, timeout: 10000 }) : res(null));
/* ask = the person tapped "use my location"; otherwise the browser is asked once per device, later only where it is already allowed */
async function wxWhere(ask) {
  let st = ""; try { st = (await navigator.permissions.query({ name: "geolocation" })).state; } catch {}
  let first = false; try { first = !localStorage.getItem("nabiad_wx_asked"); localStorage.setItem("nabiad_wx_asked", "1"); } catch {}
  return (st !== "denied" && (ask || first || st === "granted") && await wxPlace()) || WX_DHAKA;
}
async function wxLoad(ask) {
  if (!ask && WX && Date.now() - WX.at < WX_KEEP) return WX;
  if (WX_RUN && !ask) return WX_RUN;
  return WX_RUN = (async () => {
    if (DEMO) { const h = n => ({ t: Date.now() + n * 36e5, c: 22 - n / 3, code: "clearsky_night" }); return WX = { at: Date.now(), own: true, t: Date.now(), c: 24, hum: 58, wind: 2.1, code: "partlycloudy_day", next: [3, 6, 9, 12].map(h) }; }
    const p = await wxWhere(ask), ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat}&lon=${p.lon}`, { signal: ac.signal }); if (!r.ok) throw new Error("weather " + r.status);
      const w = wxRead(await r.json()); if (!w) throw new Error("weather empty"); return WX = { ...w, at: Date.now(), own: p.own, lat: p.lat, lon: p.lon };
    } finally { clearTimeout(tm); }
  })().finally(() => { WX_RUN = null; });
}
const WX_CLOUD = `<path class="wx-c" d="M15 37a8 8 0 0 1-.6-16A11 11 0 0 1 35.4 19.5 8.8 8.8 0 0 1 35 37z"/>`;
function wxIcon(k) {
  const sun = `<g class="wx-s"><g class="wx-r">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M24 5v5" transform="rotate(${a} 24 24)"/>`).join("")}</g><circle cx="24" cy="24" r="9"/></g>`;
  const moon = `<g class="wx-m"><path d="M31 29.5A13 13 0 1 1 20.5 11 10.5 10.5 0 0 0 31 29.5z"/><circle class="wx-st" cx="34" cy="13" r="1.6"/><circle class="wx-st b" cx="38" cy="21" r="1.2"/></g>`;
  const drops = (c, d) => [16, 24, 32].map((x, i) => `<path class="${c} d${i}" d="${d(x)}"/>`).join(""), up = x => `<g transform="translate(0 -6)">${x}</g>`;
  const back = x => `<g transform="translate(9 -5) scale(.72)">${x}</g>`;
  const body = { sun, moon, cloud: WX_CLOUD, "sun-cloud": back(sun) + WX_CLOUD, "moon-cloud": back(moon) + WX_CLOUD, rain: up(WX_CLOUD) + drops("wx-d", x => `M${x} 35l-2 6`), snow: up(WX_CLOUD) + drops("wx-d wx-f", x => `M${x} 37v.01`),
    storm: up(WX_CLOUD) + `<path class="wx-z" d="M25 29l-6 9h5l-2 7 8-10h-5l3-6z"/>`, fog: up(WX_CLOUD) + `<path class="wx-g" d="M12 36h24"/><path class="wx-g b" d="M16 42h18"/>` }[k];
  return `<svg class="wx" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}
/* "Mirpur, Dhaka" from the answer of OpenStreetMap */
function wxName(j) {
  const a = j?.address || {}, n = j?.name || a.suburb || a.town || a.village || "", c = a.city || a.town || String(a.state_district || a.county || "").replace(/ (District|Upazila)$| (জেলা|উপজেলা)$/, "");
  return [n, c].filter((x, i, l) => x && l.indexOf(x) === i).join(", ");
}
async function wxPlaceName(w) {
  if (DEMO) return bi("নমুনা এলাকা, ঢাকা", "Sample Area, Dhaka");
  const key = `${LANG}|${w.lat}|${w.lon}`; try { const s = JSON.parse(localStorage.getItem("nabiad_wx_place") || "{}"); if (s[key]) return s[key]; } catch {}
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${w.lat}&lon=${w.lon}&accept-language=${LANG === "en" ? "en" : "bn"}`, { referrerPolicy: "origin" }); if (!r.ok) throw new Error("place " + r.status);
  const n = wxName(await r.json()); if (n) try { const s = JSON.parse(localStorage.getItem("nabiad_wx_place") || "{}"), k = Object.keys(s); if (k.length > 19) delete s[k[0]]; s[key] = n; localStorage.setItem("nabiad_wx_place", JSON.stringify(s)); } catch {}
  return n;
}
const wxTile = () => `<button type="button" class="dsh-clk dsh-wx" id="dsh-wx" aria-label="${bi("আবহাওয়া", "Weather")}">${wxIcon("cloud")}<span><b class="num">—</b><small>${bi("আবহাওয়া আসছে…", "Loading weather…")}</small></span></button>`;
function wxDraw(b, w) {
  const [k, bn, en] = wxKind(w?.code), l = bi(bn, en); b.innerHTML = `${wxIcon(k)}<span><b class="num">${w ? w.c + "°C" : "—"}</b><small>${!w ? bi("আবহাওয়া পাওয়া যায়নি", "Weather not available") : w.own ? l : bi("ঢাকা", "Dhaka")}</small></span>`;
  b.setAttribute("aria-label", w ? `${bi("আবহাওয়া", "Weather")}: ${w.c}°C, ${l}${w.own ? "" : bi(", ঢাকা", ", Dhaka")}` : bi("আবহাওয়া পাওয়া যায়নি", "Weather not available"));
}
function wxOpen(b) {
  const w = WX, hr = t => new Date(t).toLocaleTimeString("en-US", { hour: "numeric" });
  modal(`<h2>${bi("আবহাওয়া", "Weather")}</h2><div class="modal-body wx-b">${w ? `<div class="wx-now">${wxIcon(wxKind(w.code)[0])}<div><b class="num">${w.c}°C</b><span>${bi(...wxKind(w.code).slice(1))} · <span id="wx-pl">${w.own ? bi("আপনার এলাকা", "Your location") : bi("ঢাকা", "Dhaka")}</span></span><small>${bi("আর্দ্রতা", "Humidity")} ${Math.round(w.hum)}% · ${bi("বাতাস", "Wind")} ${Math.round(w.wind * 3.6)} km/h</small></div></div>
    <div class="wx-nx">${w.next.map(n => `<span><small>${hr(n.t)}</small>${wxIcon(wxKind(n.code)[0])}<b class="num">${n.c}°C</b></span>`).join("")}</div>` : `<p>${bi("এখন আবহাওয়া পাওয়া যায়নি।", "The weather could not be loaded.")}</p>`}
    ${w?.own ? "" : `<p class="mut sm">${bi("নিজের এলাকার আবহাওয়া দেখতে location-এর অনুমতি দিন। আগে না করে থাকলে browser-এর site settings থেকে Location চালু করুন।", "Allow location to see the weather where you are. If you refused it before, turn Location on in the browser's site settings.")}</p>`}
    <p class="mut xs">${bi("তথ্য", "Data")}: <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>${w?.own ? ` · ${bi("জায়গার নাম", "Place name")}: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>` : ""}</p></div>
    <div class="modal-actions">${w?.own ? "" : `<button class="btn pri" id="wx-my" type="button">${bi("আমার location", "Use my location")}</button>`}<button class="btn" id="wx-x" type="button">${bi("বন্ধ", "Close")}</button></div>`,
  (root, close) => { $("#wx-x", root).onclick = close; if (w?.own) wxPlaceName(w).then(n => { const e = $("#wx-pl", root); if (n && e) e.textContent = n; }, () => {}); const m = $("#wx-my", root); if (m) m.onclick = () => { close(); wxFill(b, true); }; });
}
function wxFill(b, ask) { return wxLoad(ask).then(w => wxDraw(b, w), () => wxDraw(b, WX)); }
/* called by the Dashboard; again every 30 minutes while the page is open */
function wxStart(v) { const b = $("#dsh-wx", v); if (!b) return; b.onclick = () => wxOpen(b); if (WX) wxDraw(b, WX); wxFill(b); const t = setInterval(() => { if (!b.isConnected) return clearInterval(t); if (!document.hidden) wxFill(b); }, WX_KEEP + 5000); }
