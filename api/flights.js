'use strict';
/*
 * Live aircraft positions → compact JSON.
 *
 *   GET /api/flights?lat=14.6&lon=121&dist=180   → regional, high detail, fresh
 *   GET /api/flights?global=1                    → whole planet, coarse, slow refresh
 *
 * Two upstreams, because neither alone does the job:
 *
 *   • adsb.fi / adsb.lol — community ADS-B feeds. Free, no key, no daily quota,
 *     and they carry registration + aircraft type. Capped at a 250 nm radius,
 *     so they only serve the "zoomed in" case.
 *   • OpenSky — the only keyless source with true global coverage, but anonymous
 *     access is metered at 400 credits/day (a global query costs 4). Cached hard
 *     and used only when the viewport is too wide for a radius query.
 *
 * Both are normalised to SI (metres, m/s, degrees true) and packed as arrays
 * rather than objects — a global snapshot is ~13k aircraft and the key names
 * would otherwise dominate the payload.
 *
 *   [ id, callsign, lat, lon, altM, spdMs, trackDeg, vertRateMs, type, reg, desc, ageSec, country, mil ]
 *
 * `mil` is 1 for aircraft on adsb.lol's military list (/v2/mil — matched by
 * ICAO hex against its aircraft database), merged into every response: an
 * aircraft already present is flagged, one the feed missed is added.
 *
 * `type`/`reg`/`desc` come only from the ADS-B feeds; `country` only from OpenSky.
 * They are kept in separate slots so the browser never shows one as the other.
 *
 * `ageSec` is how stale that position already was when the snapshot was taken;
 * the browser dead-reckons each aircraft forward from `ts - ageSec` so planes
 * move continuously between refreshes instead of teleporting.
 */

const FT = 0.3048;              // feet → metres
const KT = 0.514444;            // knots → m/s
const FPM = FT / 60;            // feet/min → m/s

const LOCAL_TTL = 8 * 1000;         // community feeds update ~1 Hz; 8s is polite and still live
const GLOBAL_TTL = 240 * 1000;      // 4 min ⇒ ~15 upstream calls/h ⇒ ~60 of 400 credits/h
const GLOBAL_CAP = 4000;            // spread-sampled; more dots than this are indistinguishable
const LOCAL_CAP = 1200;
const GLOBAL_TIMEOUT = 20 * 1000;   // a 1.5 MB snapshot; vercel.json gives the function 30s
const GLOBAL_COOLDOWN = 3 * 60 * 1000; // after a failure, don't make every visitor wait on it again
let globalFailAt = 0;
const inflight = new Map();         // key → promise, so concurrent visitors share one upstream call

const cache = new Map();            // key → { at, body }

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
const r0 = (v) => (v == null ? null : Math.round(v));

// Keep global coverage when trimming: sample across the list rather than truncating.
function spread(list, cap) {
  if (list.length <= cap) return list;
  const step = list.length / cap, out = [];
  for (let i = 0; i < cap; i++) out.push(list[Math.floor(i * step)]);
  return out;
}

/* ---- community ADS-B feeds (regional, detailed) ----------------------- */
const LOCAL_SOURCES = [
  { name: 'adsb.fi', url: (la, lo, d) => `https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/${d}` },
  { name: 'adsb.lol', url: (la, lo, d) => `https://api.adsb.lol/v2/lat/${la}/lon/${lo}/dist/${d}` },
];

function packLocal(a, nowSec) {
  const lat = num(a.lat), lon = num(a.lon);
  if (lat == null || lon == null) return null;
  const onGround = a.alt_baro === 'ground';
  // alt_geom (GPS) is the true height; alt_baro is the pressure altitude pilots fly.
  const altFt = num(a.alt_geom) != null ? num(a.alt_geom) : num(a.alt_baro);
  const rateFpm = num(a.geom_rate) != null ? num(a.geom_rate) : num(a.baro_rate);
  return [
    String(a.hex || '').trim(),
    String(a.flight || '').trim(),
    r3(lat), r3(lon),
    onGround ? 0 : r0(altFt == null ? null : altFt * FT),
    r0(num(a.gs) == null ? null : num(a.gs) * KT),
    r0(num(a.track) != null ? num(a.track) : num(a.true_heading)),
    rateFpm == null ? 0 : Math.round(rateFpm * FPM * 10) / 10,
    String(a.t || '').trim(),
    String(a.r || '').trim(),
    String(a.desc || '').trim(),
    Math.max(0, Math.round(num(a.seen_pos) || 0)),
    '',
    (a.dbFlags & 1) ? 1 : 0,          // readsb database flag: military
  ];
}

async function fetchLocal(lat, lon, dist) {
  let lastErr = 'no source';
  for (const src of LOCAL_SOURCES) {
    try {
      const r = await fetch(src.url(lat, lon, dist), {
        headers: { 'User-Agent': 'worldwatch/1.0 (open-source situation monitor)', Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) { lastErr = src.name + ' HTTP ' + r.status; continue; }
      const j = await r.json();
      const list = j.ac || j.aircraft || [];
      const nowSec = Math.floor(Date.now() / 1000);
      const out = [];
      for (const a of list) { const p = packLocal(a, nowSec); if (p) out.push(p); }
      return { src: src.name, flights: spread(out, LOCAL_CAP), total: out.length };
    } catch (e) { lastErr = src.name + ': ' + e.message; }
  }
  throw new Error(lastErr);
}

/* ---- military aircraft (adsb.lol /v2/mil, worldwide, ~100 at a time) ------ */
const MIL_TTL = 15 * 1000;
let mil = { at: 0, rows: [] }, milInflight = null;
async function fetchMil() {
  if (Date.now() - mil.at < MIL_TTL) return mil.rows;
  if (!milInflight) {
    milInflight = (async () => {
      try {
        const r = await fetch('https://api.adsb.lol/v2/mil', {
          headers: { 'User-Agent': 'worldwatch/1.0 (open-source situation monitor)', Accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const nowSec = Math.floor(Date.now() / 1000), rows = [];
        for (const a of j.ac || []) { const p = packLocal(a, nowSec); if (p) { p[13] = 1; rows.push(p); } }
        mil = { at: Date.now(), rows };
      } catch { mil.at = Date.now() - MIL_TTL + 5000; /* keep the last list; retry in 5 s */ }
      finally { milInflight = null; }
      return mil.rows;
    })();
  }
  return milInflight;
}
// Great-circle distance in nautical miles.
function nmBetween(la1, lo1, la2, lo2) {
  const R = Math.PI / 180, dLa = (la2 - la1) * R, dLo = (lo2 - lo1) * R;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.sin(dLo / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}
async function withMil(body, ring) {
  const list = await fetchMil().catch(() => []);
  if (!list.length) return body;
  const byHex = new Map(body.flights.map((f) => [f[0].toLowerCase(), f]));
  let added = 0, flagged = 0;
  for (const m of list) {
    const hit = byHex.get(m[0].toLowerCase());
    if (hit) { hit[13] = 1; flagged++; continue; }
    if (ring && nmBetween(ring.lat, ring.lon, m[2], m[3]) > ring.dist) continue;
    body.flights.push(m.slice()); added++;
  }
  body.mil = flagged + added;
  return body;
}

/* ---- OpenSky (global, coarse) ----------------------------------------- */
// Anonymous OpenSky calls from cloud IPs (Vercel runs on AWS) are often slowed
// to the point of timing out. With OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET
// set (a free OpenSky account → Account → API client) requests are
// authenticated, get 4000 credits/day instead of 400, and are served reliably.
const OS_TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
let osToken = null, osTokenExp = 0;
async function openskyAuth() {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!osToken || Date.now() > osTokenExp - 60e3) {
    const r = await fetch(OS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error('opensky auth HTTP ' + r.status);
    const j = await r.json();
    osToken = j.access_token;
    osTokenExp = Date.now() + (num(j.expires_in) || 1800) * 1000;
  }
  return { Authorization: 'Bearer ' + osToken };
}

async function fetchGlobal() {
  const auth = await openskyAuth();
  const r = await fetch('https://opensky-network.org/api/states/all', {
    headers: { 'User-Agent': 'worldwatch/1.0 (open-source situation monitor)', Accept: 'application/json', ...auth },
    signal: AbortSignal.timeout(GLOBAL_TIMEOUT),
  });
  if (r.status === 429) throw new Error('quota');
  if (!r.ok) throw new Error('opensky HTTP ' + r.status);
  const j = await r.json();
  const snap = num(j.time) || Math.floor(Date.now() / 1000);
  const out = [];
  for (const s of j.states || []) {
    const lat = num(s[6]), lon = num(s[5]);
    if (lat == null || lon == null) continue;
    if (s[8]) continue;                                   // parked/taxiing: not "in the sky"
    const alt = num(s[13]) != null ? num(s[13]) : num(s[7]);
    out.push([
      String(s[0] || ''),
      String(s[1] || '').trim(),
      r3(lat), r3(lon),
      r0(alt),
      r0(num(s[9])),
      r0(num(s[10])),
      Math.round((num(s[11]) || 0) * 10) / 10,
      '', '', '',
      Math.max(0, snap - (num(s[3]) || snap)),
      String(s[2] || ''),
    ]);
  }
  return { src: 'opensky', flights: spread(out, GLOBAL_CAP), total: out.length };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  const isGlobal = q.global === '1' || q.global === 'true';

  // The globe's centre, sent with global requests too so a failed worldwide
  // snapshot can fall back to the aircraft around what the visitor is looking at.
  const cLat = Math.max(-90, Math.min(90, parseFloat(q.lat)));
  const cLon = Math.max(-180, Math.min(180, parseFloat(q.lon)));
  const haveCentre = isFinite(cLat) && isFinite(cLon);
  const kLat = Math.round(cLat * 2) / 2, kLon = Math.round(cLon * 2) / 2;

  let key, ttl, run;
  if (isGlobal) {
    key = 'global';
    ttl = GLOBAL_TTL;
    run = async () => withMil(await fetchGlobal());
  } else {
    const dist = Math.max(10, Math.min(250, Math.round(parseFloat(q.dist) || 150)));
    if (!haveCentre) return res.status(400).json({ error: 'lat and lon required', flights: [] });
    // Round the centre so small pans reuse one cache entry instead of re-fetching.
    key = `${kLat},${kLon},${dist}`;
    ttl = LOCAL_TTL;
    run = async () => withMil(await fetchLocal(kLat, kLon, dist), { lat: kLat, lon: kLon, dist });
  }

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) {
    return res.status(200).json({ ...hit.body, cached: true, age: Math.round((Date.now() - hit.at) / 1000) });
  }

  const once = (k, fn) => {
    if (!inflight.has(k)) inflight.set(k, fn().finally(() => inflight.delete(k)));
    return inflight.get(k);
  };

  try {
    if (isGlobal && Date.now() - globalFailAt < GLOBAL_COOLDOWN) throw new Error('cooldown');
    const body = await once(key, run);
    body.ts = Date.now();
    body.mode = isGlobal ? 'global' : 'local';
    body.count = body.flights.length;
    cache.set(key, { at: Date.now(), body });
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    return res.status(200).json({ ...body, cached: false, age: 0 });
  } catch (e) {
    if (isGlobal && e.message !== 'cooldown') globalFailAt = Date.now();
    // Serve stale rather than blanking the map — dead reckoning keeps it sensible.
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) {
      return res.status(200).json({ ...hit.body, cached: 'stale', age: Math.round((Date.now() - hit.at) / 1000) });
    }
    const quota = e.message === 'quota';
    // Worldwide feed down: show the regional picture around the globe's centre.
    if (isGlobal && haveCentre) {
      try {
        const lk = `${kLat},${kLon},250`;
        const lh = cache.get(lk);
        const body = lh && Date.now() - lh.at < LOCAL_TTL ? lh.body : await once(lk, async () => withMil(await fetchLocal(kLat, kLon, 250), { lat: kLat, lon: kLon, dist: 250 }));
        body.ts = body.ts || Date.now();
        cache.set(lk, { at: Date.now(), body });
        return res.status(200).json({
          ...body, mode: 'local', fallback: true, dist: 250, count: body.flights.length, cached: false, age: 0,
          note: (quota ? 'Worldwide flight quota reached' : 'Worldwide flight feed is busy') + ' · showing aircraft within 250 nm of the centre',
        });
      } catch { /* fall through to the plain message */ }
    }
    console.error('flights:', key, e.message);
    return res.status(200).json({
      error: quota ? 'Global flight quota reached — zoom in for live coverage'
        : isGlobal ? 'Worldwide flight feed is busy — zoom in for live regional coverage'
        : 'Flight feed unavailable here right now — try again shortly',
      quota, flights: [], count: 0, ts: Date.now(), mode: isGlobal ? 'global' : 'local',
    });
  }
};
