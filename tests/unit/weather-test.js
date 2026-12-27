/* v6.299 Dashboard weather tile (src/weather.js): reading MET Norway's answer, the pictures, and which place is asked for. No network. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const code = fs.readFileSync(path.join(__dirname, "../../src/weather.js"), "utf8");
let bad = 0; const eq = (g, w, n) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${n}${ok ? "" : ` got ${JSON.stringify(g)} want ${JSON.stringify(w)}`}`); };
const H = 36e5, T0 = Date.parse("2026-12-27T12:00:00Z");
const J = { properties: { timeseries: Array.from({ length: 20 }, (_, i) => ({ time: new Date(T0 + i * H).toISOString(), data: { instant: { details: { air_temperature: 20.6 - i, relative_humidity: 60, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: i ? "lightrain" : "clearsky_night" } } } })) } };
/* one browser: perm = saved permission, pos = position or null (refused), asked = asked before on this device */
function run({ perm = "prompt", pos = null, asked = false, fail = false, place = {} } = {}) {
  const log = { urls: [], prompts: 0 }, store = asked ? { nabiad_wx_asked: "1" } : {};
  const ctx = vm.createContext({ DEMO: false, LANG: "en", bi: b => b, AbortController, setTimeout, clearTimeout, console,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { permissions: { query: async () => ({ state: perm }) }, geolocation: { getCurrentPosition: (ok, no) => { log.prompts++; pos ? ok({ coords: pos }) : no({ code: 1 }); } } },
    fetch: async (u, o) => { log.urls.push(u); log.headers = o.headers; if (fail) throw new Error("offline"); return { ok: true, json: async () => /nominatim/.test(u) ? place : J }; } });
  vm.runInContext(code + ";globalThis.W = { wxKind, wxRead, wxLoad, wxIcon, wxName, wxPlaceName };", ctx); return { W: ctx.W, log };
}
(async () => {
  const { W } = run(), r = W.wxRead(J, T0 + 1.5 * H);
  eq([r.c, r.hum, r.code, r.next.map(n => n.c)], [20, 60, "lightrain", [17, 14, 11, 8]], "the running hour, whole degrees, then every third hour");
  eq([W.wxRead(J, T0 - H).c, W.wxRead(J, T0 + 99 * H).c, W.wxRead({})], [21, 2, null], "before the first hour, after the last one, and an empty answer");
  eq(["clearsky_day", "clearsky_night", "fair_day", "partlycloudy_night", "cloudy", "fog", "heavyrain", "rainshowers_day", "lightssleetshowersandthunder_day", "snow", "unknown", ""].map(c => W.wxKind(c)[0]),
    ["sun", "moon", "sun-cloud", "moon-cloud", "cloud", "fog", "rain", "rain", "storm", "snow", "cloud", "cloud"], "a picture for every kind of weather");
  eq(["sun", "moon", "cloud", "sun-cloud", "moon-cloud", "rain", "snow", "storm", "fog"].filter(k => /undefined/.test(W.wxIcon(k))), [], "every picture is drawn");
  const U = "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=", here = { latitude: 22.356789, longitude: 91.783456 };
  let a = run({ pos: here }), w = await a.W.wxLoad(); eq([a.log.urls, a.log.prompts, w.own], [[U + "22.36&lon=91.78"], 1, true], "location allowed: that place, cut to two decimals"); eq(a.log.headers, undefined, "no extra headers (the service refuses preflights)");
  await a.W.wxLoad(); eq(a.log.urls.length, 1, "a second visit within 30 minutes does not ask the service again");
  a = run(); w = await a.W.wxLoad(); eq([a.log.urls, a.log.prompts, w.own], [[U + "23.81&lon=90.41"], 1, false], "location refused: Dhaka, and marked as not the person's own place");
  a = run({ asked: true, pos: here }); await a.W.wxLoad(); eq([a.log.prompts, a.log.urls[0].includes("23.81")], [0, true], "asked before and not allowed: no second prompt");
  a = run({ asked: true, pos: here }); await a.W.wxLoad(true); eq([a.log.prompts, a.log.urls[0].includes("22.36")], [1, true], "the person taps 'use my location': asks again");
  a = run({ perm: "denied", pos: here }); await a.W.wxLoad(true); eq(a.log.prompts, 0, "blocked in the browser: Dhaka without a prompt");
  a = run({ fail: true }); eq(await a.W.wxLoad().then(() => "ok", () => "error"), "error", "no connection: an error the tile can show");
  /* the name of the place */
  eq([{ name: "Sample Para", address: { quarter: "Sample Para", city: "Dhaka" } }, { name: "Dhaka", address: { city: "Dhaka" } }, { address: { village: "Demo Gram", state_district: "Sylhet District" } }, { error: "x" }].map(x => W.wxName(x)),
    ["Sample Para, Dhaka", "Dhaka", "Demo Gram, Sylhet", ""], "area and city, one name only once, district without its word, nothing for an empty answer");
  a = run({ pos: here, place: { name: "Sample Para", address: { city: "Chattogram" } } }); w = await a.W.wxLoad(); const n1 = await a.W.wxPlaceName(w), n2 = await a.W.wxPlaceName(w), pl = a.log.urls.filter(u => /nominatim/.test(u));
  eq([n1, n2, pl.length, /lat=22\.36&lon=91\.78&accept-language=en$/.test(pl[0])], ["Sample Para, Chattogram", "Sample Para, Chattogram", 1, true], "place name: about 1 km only, and asked once for the same place");
  console.log(bad ? `\n${bad} failed` : "\nall weather checks passed"); process.exit(bad ? 1 : 0);
})();
