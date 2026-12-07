'use strict';
/*
 * Live ship positions (AIS) → compact JSON.   GET /api/vessels?bbox=w,s,e,n
 *
 * Two upstreams:
 *
 *   • Fintraffic Digitraffic Marine — open (CC BY 4.0), no key. Every vessel
 *     the Finnish coastal AIS network hears: the northern Baltic and Gulf of
 *     Finland. Fetched whole and filtered here.
 *   • AISStream.io — worldwide terrestrial AIS, free key (AISSTREAM_KEY). It is
 *     WebSocket-only and a serverless function can't hold a socket open, so each
 *     uncached request connects for a few seconds, collects what the box reports
 *     and disconnects. Ships report every 2 s–3 min, so one window catches most
 *     moving traffic; moored ships (which report rarely) fill in on later calls
 *     because positions are remembered for a while per area.
 *
 *   [ mmsi, lat, lon, sogKn, cogDeg, headingDeg, name, shipType, destination, ageSec, src ]
 *
 * shipType is the AIS code (30 fishing, 35 military, 36 sailing, 37 pleasure,
 * 50–59 special craft, 60–69 passenger, 70–79 cargo, 80–89 tanker).
 */

const UA = { 'User-Agent': 'worldwatch/1.0 (open-source situation monitor)', 'Digitraffic-User': 'worldwatch', Accept: 'application/json' };
const DT_TTL = 60 * 1000;
const DT_META_TTL = 6 * 60 * 60 * 1000;
const AIS_TTL = 60 * 1000;            // per area
const AIS_WINDOW = 6000;              // ms a socket stays open collecting
const AIS_KEEP = 20 * 60 * 1000;      // remember a ship this long after its last report
const CAP = 3000;

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const r4 = (v) => Math.round(v * 10000) / 10000;

/* ---- Digitraffic ------------------------------------------------------- */
let dt = { at: 0, rows: [] }, dtMeta = { at: 0, map: new Map() };
async function getJson(url, ms) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function digitraffic() {
  if (Date.now() - dt.at < DT_TTL) return dt.rows;
  try {
    if (Date.now() - dtMeta.at > DT_META_TTL) {
      const list = await getJson('https://meri.digitraffic.fi/api/ais/v1/vessels', 15000);
      dtMeta = { at: Date.now(), map: new Map(list.map((v) => [v.mmsi, v])) };
    }
    const fc = await getJson('https://meri.digitraffic.fi/api/ais/v1/locations', 15000);
    const now = Date.now(), rows = [];
    for (const f of fc.features || []) {
      const p = f.properties || {}, g = f.geometry && f.geometry.coordinates;
      if (!g || num(g[0]) == null || num(g[1]) == null) continue;
      const m = dtMeta.map.get(p.mmsi) || {};
      rows.push([p.mmsi, r4(g[1]), r4(g[0]), num(p.sog) || 0, num(p.cog), p.heading === 511 ? null : num(p.heading),
        (m.name || '').trim(), num(m.shipType) || 0, (m.destination || '').trim(),
        Math.max(0, Math.round((now - (p.timestampExternal || now)) / 1000)), 'dt']);
    }
    dt = { at: now, rows };
  } catch (e) {
    if (!dt.rows.length) throw e;
  }
  return dt.rows;
}

/* ---- AISStream --------------------------------------------------------- */
const aisShips = new Map();           // mmsi -> { at, lat, lon, sog, cog, hdg, name, type, dest }
const aisAreas = new Map();           // area key -> last fetched
const aisInflight = new Map();

function aisCollect(box) {
  return new Promise((resolve) => {
    let ws;
    const done = () => { try { ws && ws.close(); } catch { /* closed */ } resolve(); };
    const timer = setTimeout(done, AIS_WINDOW);
    try {
      ws = new WebSocket('wss://stream.aisstream.io/v0/stream');
    } catch { clearTimeout(timer); return resolve(); }
    ws.onopen = () => ws.send(JSON.stringify({
      APIKey: process.env.AISSTREAM_KEY,
      BoundingBoxes: [[[box.s, box.w], [box.n, box.e]]],
      FilterMessageTypes: ['PositionReport', 'StandardClassBPositionReport', 'ShipStaticData'],
    }));
    ws.onerror = () => { clearTimeout(timer); done(); };
    ws.onmessage = async (ev) => {
      let m;
      try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await new Response(ev.data).text()); } catch { return; }
      const meta = m.MetaData || {}, id = num(meta.MMSI);
      if (!id) return;
      const s = aisShips.get(id) || { at: 0 };
      const msg = m.Message || {};
      const pos = msg.PositionReport || msg.StandardClassBPositionReport;
      if (pos) {
        const lat = num(pos.Latitude), lon = num(pos.Longitude);
        if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
        Object.assign(s, { at: Date.now(), lat, lon, sog: num(pos.Sog) || 0, cog: num(pos.Cog),
          hdg: pos.TrueHeading === 511 ? null : num(pos.TrueHeading) });
      }
      const st = msg.ShipStaticData;
      if (st) Object.assign(s, { type: num(st.Type) || s.type || 0, dest: String(st.Destination || '').trim() });
      if (meta.ShipName && String(meta.ShipName).trim()) s.name = String(meta.ShipName).trim();
      if (s.lat != null) aisShips.set(id, s);
    };
    ws.onclose = () => { clearTimeout(timer); resolve(); };
  });
}

// Snap to a 2° grid so nearby viewports share one collection window.
function aisArea(box) {
  const w = Math.floor(box.w / 2) * 2, s = Math.floor(box.s / 2) * 2;
  const e = Math.ceil(box.e / 2) * 2, n = Math.ceil(box.n / 2) * 2;
  return { key: [w, s, e, n].join(','), box: { w, s, e: Math.min(e, 180), n: Math.min(n, 90) } };
}

async function aisstream(box) {
  if (!process.env.AISSTREAM_KEY || typeof WebSocket === 'undefined') return [];
  const a = aisArea(box);
  if (Date.now() - (aisAreas.get(a.key) || 0) > AIS_TTL) {
    if (!aisInflight.has(a.key)) {
      aisInflight.set(a.key, aisCollect(a.box).finally(() => { aisAreas.set(a.key, Date.now()); aisInflight.delete(a.key); }));
    }
    await aisInflight.get(a.key);
  }
  const now = Date.now(), rows = [];
  for (const [id, s] of aisShips) {
    if (now - s.at > AIS_KEEP) { aisShips.delete(id); continue; }
    rows.push([id, r4(s.lat), r4(s.lon), s.sog, s.cog, s.hdg, s.name || '', s.type || 0, s.dest || '',
      Math.round((now - s.at) / 1000), 'ais']);
  }
  if (aisAreas.size > 200) aisAreas.delete(aisAreas.keys().next().value);
  return rows;
}

/* ---- handler ----------------------------------------------------------- */
function inBox(r, b) {
  if (r[1] < b.s || r[1] > b.n) return false;
  return b.w <= b.e ? r[2] >= b.w && r[2] <= b.e : r[2] >= b.w || r[2] <= b.e;
}
function spread(list, cap) {
  if (list.length <= cap) return list;
  const step = list.length / cap, out = [];
  for (let i = 0; i < cap; i++) out.push(list[Math.floor(i * step)]);
  return out;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const p = String((req.query || {}).bbox || '').split(',').map(Number);
  if (p.length !== 4 || !p.every(isFinite)) return res.status(400).json({ error: 'bbox=w,s,e,n required', vessels: [] });
  const box = { w: Math.max(-180, p[0]), s: Math.max(-90, p[1]), e: Math.min(180, p[2]), n: Math.min(90, p[3]) };
  // A worldwide AIS window would be enormous; only collect for regional views.
  const regional = box.n - box.s <= 40 && ((box.e - box.w + 360) % 360 || 360) <= 60;
  const [d, a] = await Promise.allSettled([digitraffic(), regional && box.w <= box.e ? aisstream(box) : Promise.resolve([])]);
  const byId = new Map();
  for (const r of a.status === 'fulfilled' ? a.value : []) byId.set(r[0], r);
  for (const r of d.status === 'fulfilled' ? d.value : []) {
    const o = byId.get(r[0]);
    if (!o || o[9] > r[9]) byId.set(r[0], r);        // keep the fresher fix
  }
  const all = [...byId.values()].filter((r) => inBox(r, box));
  const keyed = !!process.env.AISSTREAM_KEY;
  res.status(200).json({
    vessels: spread(all, CAP), total: all.length, ts: Date.now(), global: keyed,
    note: !keyed ? 'Open AIS covers the northern Baltic · set AISSTREAM_KEY for worldwide ships'
      : !regional ? 'Zoom in to load ships worldwide · showing the open Baltic feed' : '',
    errors: [d, a].filter((x) => x.status === 'rejected').map((x) => String(x.reason && x.reason.message || x.reason).slice(0, 80)),
  });
};
