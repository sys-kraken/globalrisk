'use strict';
/*
 * Server-side geography: country polygons (from world-data.js), point-in-country
 * lookup, free-text → country fallback, and an SVG map renderer over satellite tiles.
 */
const fs = require('fs');
const path = require('path');

// Display-name overrides: the polygon dataset uses some long / dated names.
const DISPLAY = {
  USA: 'United States', COG: 'Republic of the Congo', COD: 'DR Congo',
  TZA: 'Tanzania', SRB: 'Serbia', SWZ: 'Eswatini', MKD: 'North Macedonia',
  BHS: 'The Bahamas', TLS: 'Timor-Leste', CZE: 'Czechia', TUR: 'Turkey',
};
const SKIP = new Set(['ATA', 'ATF']); // no useful country pages

// Extra text → ISO3 for the free-text fallback (offshore events, USGS place suffixes).
const ALIAS = {
  'united states': 'USA', usa: 'USA', 'u.s.': 'USA', us: 'USA', america: 'USA',
  uk: 'GBR', england: 'GBR', scotland: 'GBR', 'great britain': 'GBR',
  'south korea': 'KOR', 'north korea': 'PRK', 'dr congo': 'COD', 'drc': 'COD',
  tanzania: 'TZA', turkiye: 'TUR', 'türkiye': 'TUR', burma: 'MMR', 'east timor': 'TLS',
  'timor-leste': 'TLS', 'czechia': 'CZE', 'ivory coast': 'CIV', "cote d'ivoire": 'CIV',
  eswatini: 'SWZ', 'north macedonia': 'MKD', serbia: 'SRB', bahamas: 'BHS', russia: 'RUS',
  'russian federation': 'RUS', 'hong kong': 'CHN', macau: 'CHN',
};
const US_STATES = ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware',
  'florida', 'georgia (state)', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana',
  'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska',
  'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
  'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas',
  'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming'];
const US_ABBR = new Set(['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA',
  'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA',
  'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY']);

function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function ringBBox(ring) {
  let a = 180, b = 90, c = -180, d = -90;
  for (const p of ring) {
    if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0];
    if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1];
  }
  return [a, b, c, d];
}
function inRing(x, y, ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}

let W = null;
function load() {
  if (W) return W;
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'world-data.js'), 'utf8');
  const fc = new Function(src + '\n;return WORLD_GEOJSON;')();
  const list = [];
  const used = new Set();
  for (const f of fc.features) {
    const iso = String(f.id || '');
    if (SKIP.has(iso)) continue;
    const raw = f.properties.name;
    const name = DISPLAY[iso] || raw;
    let slug = slugify(name);
    if (used.has(slug)) continue; // dataset has two '-99' territories; first wins on dupes
    used.add(slug);
    const g = f.geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => ({ rings, bbox: ringBBox(rings[0]) }));
    let minx = 180, miny = 90, maxx = -180, maxy = -90;
    const area = (p) => (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]);
    const maxA = Math.max(...polys.map(area));
    for (const p of polys) {
      if (area(p) < maxA * 0.08) continue; // ignore distant islands/territories when framing
      minx = Math.min(minx, p.bbox[0]); miny = Math.min(miny, p.bbox[1]);
      maxx = Math.max(maxx, p.bbox[2]); maxy = Math.max(maxy, p.bbox[3]);
    }
    list.push({ iso, name, slug, polys, bbox: [minx, miny, maxx, maxy] });
  }
  const bySlug = new Map(list.map((c) => [c.slug, c]));
  const byName = new Map();
  for (const c of list) { byName.set(c.name.toLowerCase(), c); byName.set(slugify(c.name).replace(/-/g, ' '), c); }
  const byIso = new Map(list.map((c) => [c.iso, c]));
  W = { list, bySlug, byName, byIso };
  return W;
}

function countryForPoint(lon, lat) {
  if (!isFinite(lon) || !isFinite(lat)) return null;
  for (const c of load().list) {
    for (const p of c.polys) {
      const b = p.bbox;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (!inRing(lon, lat, p.rings[0])) continue;
      let hole = false;
      for (let i = 1; i < p.rings.length; i++) if (inRing(lon, lat, p.rings[i])) { hole = true; break; }
      if (!hole) return c;
    }
  }
  return null;
}

function countryFromText(text) {
  if (!text) return null;
  const w = load();
  const t = String(text).trim();
  // USGS style: "12 km SW of Town, Region" → try the last comma-separated part, then the whole string.
  const parts = t.split(',').map((s) => s.trim()).filter(Boolean);
  const cands = [];
  if (parts.length) cands.push(parts[parts.length - 1]);
  cands.push(t);
  for (const raw of cands) {
    const k = raw.toLowerCase();
    if (US_ABBR.has(raw.toUpperCase()) && raw.length === 2) return w.byIso.get('USA') || null;
    if (US_STATES.includes(k)) return w.byIso.get('USA') || null;
    if (ALIAS[k]) return w.byIso.get(ALIAS[k]) || null;
    if (w.byName.has(k)) return w.byName.get(k);
  }
  // Whole-string contains a country name (≥5 chars to avoid false hits like "Oman" in "Romania").
  const low = t.toLowerCase();
  for (const c of w.list) {
    const n = c.name.toLowerCase();
    if (n.length >= 5 && new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(low)) return c;
  }
  return null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function neighbors(country, max = 8) {
  const w = load();
  const [a, b, c, d] = country.bbox;
  const pad = 1.5;
  return w.list.filter((o) => o !== country &&
    o.bbox[0] <= c + pad && o.bbox[2] >= a - pad && o.bbox[1] <= d + pad && o.bbox[3] >= b - pad).slice(0, max * 3);
}

/* -------- map ------------------------------------------------------------ */
const SEV_R = { low: 4, moderate: 5, high: 6, extreme: 7.5 };
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Satellite imagery, the same source as the dashboard's globe.
const TILE_URL = (z, x, y) => 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x;
const TILE_CREDIT = 'Imagery © Esri, Maxar, Earthstar Geographics';
const MAX_LAT = 85.0511;
const mercX = (lon) => (lon + 180) / 360;                                         // 0..1, may run past either edge
const mercY = (lat) => {
  const s = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

/*
 * opts: { bbox:[minLon,minLat,maxLon,maxLat], highlight: slug, dots:[{lon,lat,sev,href,label}],
 *         pin:{lon,lat,sev,label}, label, caption }
 * Web Mercator over satellite tiles, padded and expanded to a fixed 9:5 frame.
 * Tiles are picked at a zoom that stays sharp on a wide, high-DPI screen.
 */
function renderMap(opts) {
  const w = load();
  const VW = 720, VH = 400, ASPECT = VW / VH, TARGET_PX = 2000;
  let [lon0, lat0, lon1, lat1] = opts.bbox;
  if (lon1 < lon0) lon1 += 360;                                                   // box straddles the antimeridian
  const cLon = (lon0 + lon1) / 2;
  const near = (lon) => lon + 360 * Math.round((cLon - lon) / 360);               // the copy of lon closest to the centre
  let x0 = mercX(lon0), x1 = mercX(lon1), y0 = mercY(lat1), y1 = mercY(lat0);
  let sx = Math.max(x1 - x0, 0.004) * 1.25, sy = Math.max(y1 - y0, 0.004) * 1.25;
  if (sx / sy < ASPECT) sx = sy * ASPECT; else sy = sx / ASPECT;
  if (sx > 1) { sx = 1; sy = 1 / ASPECT; }
  const cx = (x0 + x1) / 2;
  let cy = (y0 + y1) / 2;
  cy = Math.max(sy / 2, Math.min(1 - sy / 2, cy));
  const vx0 = cx - sx / 2, vy0 = cy - sy / 2;
  const px = (lon) => ((mercX(near(lon)) - vx0) / sx) * VW;
  const py = (lat) => ((mercY(lat) - vy0) / sy) * VH;

  // ---- imagery ----
  let z = Math.max(1, Math.min(13, Math.ceil(Math.log2(TARGET_PX / (256 * sx)))));
  const tilesAt = (zz) => { const n = 2 ** zz; return (Math.floor((vx0 + sx) * n) - Math.floor(vx0 * n) + 1) * (Math.floor((vy0 + sy) * n) - Math.floor(vy0 * n) + 1); };
  while (z > 1 && tilesAt(z) > 64) z--;
  const n = 2 ** z, tw = (VW / sx) / n, th = (VH / sy) / n;
  let tiles = '';
  for (let ty = Math.max(0, Math.floor(vy0 * n)); ty <= Math.min(n - 1, Math.floor((vy0 + sy) * n)); ty++) {
    for (let tx = Math.floor(vx0 * n); tx <= Math.floor((vx0 + sx) * n); tx++) {
      const wx = ((tx % n) + n) % n;                                              // wrap across the antimeridian
      tiles += '<image href="' + TILE_URL(z, wx, ty) + '" x="' + ((tx / n - vx0) / sx * VW).toFixed(2) + '" y="' + ((ty / n - vy0) / sy * VH).toFixed(2) +
        '" width="' + (tw + 0.4).toFixed(2) + '" height="' + (th + 0.4).toFixed(2) + '" preserveAspectRatio="none"/>';
    }
  }

  // ---- borders (the outline data is coarse, so only draw it while zoomed out; the chosen country is always outlined) ----
  const borders = sx > 0.012;
  const lonMin = cLon - sx * 180, lonMax = cLon + sx * 180;
  let land = '', hl = '';
  for (const c of w.list) {
    const isHl = c.slug === opts.highlight;
    if (!isHl && !borders) continue;
    let d = '';
    for (const p of c.polys) {
      const b = p.bbox;
      const off = [0, -360, 360].find((o) => b[0] + o <= lonMax && b[2] + o >= lonMin);
      if (off === undefined) continue;
      if (mercY(b[1]) < vy0 || mercY(b[3]) > vy0 + sy) continue;
      for (const ring of p.rings) {
        let lx = -1e9, ly = -1e9, seg = '';
        for (let i = 0; i < ring.length; i++) {
          const x = ((mercX(ring[i][0] + off) - vx0) / sx) * VW, y = py(ring[i][1]);
          if (i > 0 && i < ring.length - 1 && Math.abs(x - lx) < 0.6 && Math.abs(y - ly) < 0.6) continue;
          seg += (seg ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
          lx = x; ly = y;
        }
        if (seg) d += seg + 'Z';
      }
    }
    if (!d) continue;
    if (isHl) hl += '<path class="hl" d="' + d + '"><title>' + esc(c.name) + '</title></path>';
    else land += '<path d="' + d + '"/>';
  }

  // ---- markers ----
  const inView = (e) => { const x = px(e.lon), y = py(e.lat); return x >= -8 && x <= VW + 8 && y >= -8 && y <= VH + 8; };
  let dots = '';
  for (const e of (opts.dots || []).filter(inView).slice(0, 80)) {
    const circ = '<circle class="dot ' + esc(e.sev || 'low') + '" cx="' + px(e.lon).toFixed(1) + '" cy="' + py(e.lat).toFixed(1) +
      '" r="' + (SEV_R[e.sev] || 4) + '"><title>' + esc(e.label) + '</title></circle>';
    dots += e.href ? '<a href="' + esc(e.href) + '">' + circ + '</a>' : circ;
  }
  let pin = '';
  if (opts.pin && inView(opts.pin)) {
    const X = px(opts.pin.lon).toFixed(1), Y = py(opts.pin.lat).toFixed(1);
    pin = '<circle class="ring" cx="' + X + '" cy="' + Y + '" r="17"/><circle class="ring ring2" cx="' + X + '" cy="' + Y + '" r="28"/>' +
      '<circle class="dot ' + esc(opts.pin.sev || 'low') + ' pin" cx="' + X + '" cy="' + Y + '" r="' + ((SEV_R[opts.pin.sev] || 5) + 1.5) + '"><title>' + esc(opts.pin.label) + '</title></circle>';
  }

  // ---- scale bar ----
  const latC = 2 * Math.atan(Math.exp((0.5 - cy) * 2 * Math.PI)) * 180 / Math.PI - 90;
  const kmPerPx = (40075 * Math.cos((latC * Math.PI) / 180) * sx) / VW;
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter((k) => k / kmPerPx <= 120).pop() || 1;
  const bw = nice / kmPerPx;
  // HTML overlays, so the frame's height cap can crop the picture without cutting these off
  const scale = '<div class="map-scale" aria-hidden="true"><span style="width:' + (bw / VW * 100).toFixed(2) + '%"></span>' + nice.toLocaleString('en-US') + ' km</div>';

  return '<figure class="map-fig"><div class="map-frame"><svg class="map-svg" viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="' + esc(opts.label || 'Map') +
    '" preserveAspectRatio="xMidYMid slice"><rect width="' + VW + '" height="' + VH + '" class="sea"/><g class="tiles">' + tiles + '</g>' +
    '<rect width="' + VW + '" height="' + VH + '" class="shade"/><g class="land">' + land + hl + '</g>' + dots + pin + '</svg>' + scale +
    '<div class="map-credit">' + TILE_CREDIT + '</div></div>' +
    '<figcaption>' + esc(opts.caption || '') + '</figcaption></figure>';
}

module.exports = { load, slugify, countryForPoint, countryFromText, haversineKm, neighbors, renderMap, esc };
