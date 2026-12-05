'use strict';
/*
 * Internet infrastructure for the globe's Internet layers, served through
 * api/pages.js (?t=infra&k=...) so it doesn't add a serverless function.
 *
 *   k=outages  → countries with an internet disruption in the last 24 hours
 *                Source: IODA, Internet Outage Detection and Analysis (Georgia Tech)
 *   k=cables   → submarine cable routes and landing points
 *                Source: TeleGeography Submarine Cable Map (CC BY-NC-SA 4.0)
 *   k=ix       → internet exchange points, placed at their facilities
 *                Source: PeeringDB
 *   k=dc       → data centers: colocation and carrier facilities
 *                Source: PeeringDB
 *   k=conflicts → ongoing armed conflicts (see lib/conflicts.js)
 *                Source: ACLED when configured, else Wikipedia (CC BY-SA 4.0)
 *   k=pagasa   → Philippine tropical cyclone wind signals (see lib/pagasa.js)
 *                Source: PAGASA bulletins, read by the PAGASA Parser API
 *
 * Each list is cached in memory (outages for minutes, the rest for a day) and at
 * Vercel's edge, so the upstreams see very little traffic.
 */

const UA = { 'User-Agent': 'GRSMS/1.0 (live risk map; internet layers)', Accept: 'application/json' };
const cache = new Map();   // key -> { at, ttl, data, inflight }

async function getJSON(url, ms = 25000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(url.split('/')[2] + ' ' + r.status);
  return r.json();
}
const r3 = (v) => Math.round(v * 1000) / 1000;

const RETRY = 2 * 60 * 1000;   // after a failed rebuild, wait this long before asking the upstream again
async function cached(key, ttl, build) {
  const c = cache.get(key);
  if (c && c.data && Date.now() - c.at < ttl) return c.data;
  if (c && c.inflight) return c.inflight;
  if (c && !c.data && c.failedAt && Date.now() - c.failedAt < RETRY) throw c.error;
  const inflight = build()
    .then((data) => { cache.set(key, { at: Date.now(), data }); return data; })
    .catch((e) => {
      const old = cache.get(key) || {};
      // keep serving the last good copy, and mark it fresh enough to wait RETRY before trying again
      if (old.data) { cache.set(key, { at: Date.now() - ttl + RETRY, data: old.data, inflight: null }); return old.data; }
      cache.set(key, { failedAt: Date.now(), error: e, inflight: null });
      throw e;
    });
  cache.set(key, { ...(c || {}), inflight });
  return inflight;
}

/* ---- outages ----------------------------------------------------------
 * IODA flags a country when one of its signals drops well below normal:
 *   bgp           networks announced on the global routing table
 *   ping-slash24  active probing: how many address blocks answer pings
 *   gtr           Google Transparency Report traffic from the country
 *   merit-nt      darknet telescope: background traffic seen from the country
 * The detection is automatic. A single signal, a long-running alert or a tiny
 * country's traffic is often noise or a lasting change rather than people
 * offline, so each country gets a confidence level from what the events show.
 */
const SIGNALS = {
  bgp: 'Routing (BGP)', 'ping-slash24': 'Active probing', gtr: 'Google traffic',
  'merit-nt': 'Network telescope', 'ucsd-nt': 'Network telescope',
};
async function outages() {
  const until = Math.floor(Date.now() / 1000), from = until - 86400;
  const q = 'from=' + from + '&until=' + until + '&entityType=country';
  const [sum, ev] = await Promise.all([
    getJSON('https://api.ioda.inetintel.cc.gatech.edu/v2/outages/summary?' + q + '&limit=300'),
    getJSON('https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events?' + q + '&format=codf&limit=500').catch(() => ({ data: [] })),
  ]);
  const events = new Map();
  for (const e of ev.data || []) {
    const cc = String(e.location || '').split('/')[1];
    if (!cc) continue;
    if (!events.has(cc)) events.set(cc, []);
    events.get(cc).push(e);
  }
  const rows = [];
  for (const d of sum.data || []) {
    const cc = (d.entity && d.entity.code || '').toUpperCase();
    const score = Math.round((d.scores && d.scores.overall) || 0);
    if (cc.length !== 2 || score <= 0) continue;
    const evs = (events.get(cc) || []).map((e) => ({
      signal: SIGNALS[e.datasource] || e.datasource, src: e.datasource,
      start: e.start, end: e.start + e.duration,
      ongoing: e.start + e.duration >= until - 900,
    })).sort((a, b) => b.start - a.start);
    const sigs = [...new Set(evs.map((e) => e.signal))];
    const start = evs.length ? Math.min(...evs.map((e) => e.start)) : null;
    const end = evs.length ? Math.max(...evs.map((e) => e.end)) : null;
    const ongoing = evs.some((e) => e.ongoing);
    const hours = start ? ((ongoing ? until : end) - start) / 3600 : 0;
    // confidence: corroborated by several signals > a short drop in routing or
    // probing > anything that has run for days on one signal, or Google/telescope alone
    let conf = 'medium', why = '';
    const weak = sigs.length === 1 && /Google|telescope/.test(sigs[0]);
    if (sigs.length >= 2) { conf = 'high'; why = 'Seen in ' + sigs.length + ' independent signals.'; }
    else if (weak) { conf = 'low'; why = sigs[0] + ' on its own is a noisy signal.'; }
    else if (ongoing && hours > 72) { conf = 'low'; why = 'One signal, running for days: often a lasting network change rather than people offline.'; }
    else why = 'One signal; not yet confirmed by others.';
    rows.push({ cc, name: d.entity.name || '', score, events: d.event_cnt || evs.length, signals: sigs, start, end, ongoing, conf, why });
  }
  const rank = { high: 0, medium: 1, low: 2 };
  rows.sort((a, b) => rank[a.conf] - rank[b.conf] || b.score - a.score);
  return { outages: rows, window: '24h', source: { name: 'IODA (Georgia Tech)', url: 'https://ioda.inetintel.cc.gatech.edu' } };
}

/* ---- cables ----------------------------------------------------------- */
async function cables() {
  const [cg, lp] = await Promise.all([
    getJSON('https://www.submarinecablemap.com/api/v3/cable/cable-geo.json'),
    getJSON('https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json'),
  ]);
  // Merge the per-segment features of each cable and trim coordinates to ~100 m.
  const byId = new Map();
  for (const f of cg.features || []) {
    const p = f.properties || {}, g = f.geometry || {};
    const lines = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
    let c = byId.get(p.id);
    if (!c) { c = { id: p.id, name: p.name, color: p.color || '#5fb3ff', lines: [] }; byId.set(p.id, c); }
    for (const l of lines) c.lines.push(l.map(([x, y]) => [r3(x), r3(y)]));
  }
  const landings = (lp.features || []).map((f) => {
    const c = (f.geometry || {}).coordinates || [];
    return [r3(c[0]), r3(c[1]), (f.properties || {}).name || ''];
  }).filter((l) => isFinite(l[0]) && isFinite(l[1]));
  return {
    cables: [...byId.values()], landings,
    source: { name: 'TeleGeography Submarine Cable Map', url: 'https://www.submarinecablemap.com', license: 'CC BY-NC-SA 4.0' },
  };
}

/* ---- internet exchanges ---------------------------------------------- */
async function exchanges() {
  const [ix, fac, ixfac] = await Promise.all([
    getJSON('https://www.peeringdb.com/api/ix?fields=id,name,name_long,city,country,net_count,website', 40000),
    getJSON('https://www.peeringdb.com/api/fac?fields=id,latitude,longitude', 40000),
    getJSON('https://www.peeringdb.com/api/ixfac?fields=ix_id,fac_id', 40000),
  ]);
  const facAt = new Map();
  for (const f of fac.data || []) if (isFinite(f.latitude) && isFinite(f.longitude) && f.latitude !== null) facAt.set(f.id, [f.longitude, f.latitude]);
  const facsOf = new Map();
  for (const l of ixfac.data || []) {
    const p = facAt.get(l.fac_id);
    if (!p) continue;
    if (!facsOf.has(l.ix_id)) facsOf.set(l.ix_id, []);
    facsOf.get(l.ix_id).push(p);
  }
  const rows = [];
  for (const x of ix.data || []) {
    const pts = facsOf.get(x.id);
    if (!pts || !pts.length || (x.net_count || 0) < 5) continue;
    // centre of the exchange's facilities (they are all in one metro)
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length, lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    rows.push([x.id, r3(lat), r3(lon), x.name, x.city || '', (x.country || '').toUpperCase(), x.net_count || 0]);
  }
  rows.sort((a, b) => b[6] - a[6]);
  return { exchanges: rows, source: { name: 'PeeringDB', url: 'https://www.peeringdb.com' } };
}

/* ---- data centers ---------------------------------------------------- */
async function datacenters() {
  const fac = await getJSON('https://www.peeringdb.com/api/fac?fields=id,name,org_name,city,country,latitude,longitude,net_count,status', 60000);
  const rows = [];
  for (const f of fac.data || []) {
    if (f.latitude == null || f.longitude == null || !isFinite(f.latitude) || !isFinite(f.longitude)) continue;
    if (f.status && f.status !== 'ok') continue;
    rows.push([f.id, r3(f.latitude), r3(f.longitude), f.name || '', f.org_name || '', f.city || '', (f.country || '').toUpperCase(), f.net_count || 0]);
  }
  rows.sort((a, b) => b[7] - a[7]);
  return { facilities: rows, source: { name: 'PeeringDB', url: 'https://www.peeringdb.com' } };
}

const KINDS = {
  outages: { ttl: 10 * 60 * 1000, edge: 'public, s-maxage=600, stale-while-revalidate=1800', build: outages },
  cables: { ttl: 24 * 3600 * 1000, edge: 'public, s-maxage=86400, stale-while-revalidate=604800', build: cables },
  ix: { ttl: 24 * 3600 * 1000, edge: 'public, s-maxage=86400, stale-while-revalidate=604800', build: exchanges },
  // re-read every 3 hours, so an edit to the Wikipedia list reaches the map the same day
  conflicts: { ttl: 3 * 3600 * 1000, edge: 'public, s-maxage=10800, stale-while-revalidate=86400', build: () => require('./conflicts').build() },
  pagasa: { ttl: 15 * 60 * 1000, edge: 'public, s-maxage=900, stale-while-revalidate=1800', build: () => require('./pagasa').build() },
  dc: { ttl: 24 * 3600 * 1000, edge: 'public, s-maxage=86400, stale-while-revalidate=604800', build: datacenters },
};

module.exports = async (req, res) => {
  const k = KINDS[(req.query || {}).k];
  if (!k) return res.status(400).json({ error: 'unknown layer' });
  if ((req.query || {}).k === 'pagasa' && req.query.file && !process.env.VERCEL) {
    try { return res.status(200).json(await require('./pagasa').build({ file: String(req.query.file) })); }
    catch (e) { return res.status(200).json({ error: e.message }); }
  }
  try {
    const data = await cached((req.query || {}).k, k.ttl, k.build);
    res.setHeader('Cache-Control', k.edge);
    res.status(200).json(data);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ error: 'Source unavailable' });
  }
};
