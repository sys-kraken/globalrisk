'use strict';
/*
 * Served through api/pages.js (?t=radio) so it doesn't add a serverless function:
 * the Hobby plan allows 12 per deployment.
 *
 * Radio stations with a location → compact JSON for the Radio map layer.
 *
 *   GET /api/radio                           → the most-listened stations worldwide
 *   GET /api/radio?bbox=w,s,e,n&limit=4000   → the most-listened stations in view
 *
 * Source: Radio Browser (radio-browser.info), a free, community-maintained
 * directory of internet radio. Only stations that publish coordinates, pass the
 * directory's own "still working" check and stream over HTTPS are kept: the site
 * is served over HTTPS, so a browser would refuse to play a plain-HTTP stream.
 *
 * The directory changes slowly, so the trimmed list is cached for hours; the
 * audio itself streams straight from each station to the listener's browser.
 *
 *   [ id, lat, lon, name, streamUrl, countryCode, tags, codec, bitrate, hls, homepage ]
 *
 * Rows are ordered most-listened first, so taking the first N gives the
 * stations people actually tune in to rather than a random sample.
 */

const TTL = 12 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 4000;
const HARD_CAP = 8000;
// Radio Browser runs several mirrors; if one is down, try the next.
const MIRRORS = ['de1', 'nl1', 'at1', 'de2', 'fi1'].map((h) => 'https://' + h + '.api.radio-browser.info');
const QUERY = '/json/stations/search?has_geo_info=true&hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=100000';
const UA = { 'User-Agent': 'GlobalRisk/1.0 (live risk map; radio layer)', Accept: 'application/json' };

let cache = { at: 0, rows: null };
let inflight = null;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

async function fetchDirectory() {
  let lastErr;
  for (const base of MIRRORS) {
    try {
      const r = await fetch(base + QUERY, { headers: UA, signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error('directory ' + r.status);
      return await r.json();
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('directory unavailable');
}

async function build() {
  const list = await fetchDirectory();
  const rows = [];
  const seen = new Set();
  for (const s of list) {
    const lat = +s.geo_lat, lon = +s.geo_long, url = s.url_resolved || s.url;
    if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (!/^https:\/\//i.test(url || '')) continue;
    const name = clean(s.name, 70);
    if (!name) continue;
    const key = name.toLowerCase() + '|' + url;          // the directory has duplicates
    if (seen.has(key)) continue;
    seen.add(key);
    const tags = clean(s.tags, 200).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 3).join(', ');
    const home = /^https?:\/\//i.test(s.homepage || '') ? clean(s.homepage, 160) : '';
    rows.push([
      String(s.stationuuid || rows.length).replace(/-/g, '').slice(0, 10), r4(lat), r4(lon), name, url,
      clean(s.countrycode, 2).toUpperCase(), tags, clean(s.codec, 10), +s.bitrate || 0, s.hls ? 1 : 0, home,
    ]);
  }
  return rows;
}

async function getRows() {
  if (cache.rows && Date.now() - cache.at < TTL) return cache.rows;
  if (!inflight) {
    inflight = build()
      .then((rows) => { cache = { at: Date.now(), rows }; return rows; })
      .finally(() => { inflight = null; });
  }
  try {
    return await inflight;
  } catch (e) {
    if (cache.rows) return cache.rows;                    // serve stale rather than nothing
    throw e;
  }
}

module.exports = async (req, res) => {
  const q = req.query || {};
  let rows;
  try {
    rows = await getRows();
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ error: 'Radio directory unavailable', stations: [], total: 0 });
  }

  const limit = Math.min(Math.max(parseInt(q.limit, 10) || DEFAULT_LIMIT, 50), HARD_CAP);
  let list = rows, inBox;
  if (q.bbox) {
    const p = String(q.bbox).split(',').map(Number);
    if (p.length === 4 && p.every(isFinite)) {
      const [w, s, e, n] = p;
      const wrap = w > e;                                  // box straddles the antimeridian
      list = rows.filter((r) => r[1] >= s && r[1] <= n && (wrap ? (r[2] >= w || r[2] <= e) : (r[2] >= w && r[2] <= e)));
      inBox = list.length;
    }
  }

  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
  res.status(200).json({
    stations: list.slice(0, limit),
    inBox,
    total: rows.length,
    source: { name: 'Radio Browser', url: 'https://www.radio-browser.info' },
  });
};
