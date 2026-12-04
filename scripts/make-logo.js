/*
 * Generates the GlobalRisk tile-globe mark and its icon/social variants.
 *   node scripts/make-logo.js
 * Writes: logo.svg (transparent mark), icon.svg (mark on dark rounded tile),
 *         og-image.svg (1200x630 share card source; rasterize to og-image.png).
 * PNGs are rasterized separately (see scripts/rasterize.ps1).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const D2R = Math.PI / 180;
// Tile boundaries on the sphere (degrees). Centre tile spans ±12°.
const LON = [-90, -67, -41, -14, 14, 41, 67, 90];
const LAT = [-90, -66, -41, -14, 14, 41, 64, 79, 90];
const TILT = 12 * D2R; // tip the north pole toward the viewer a little

function project(lat, lon) {
  const la = lat * D2R, lo = lon * D2R;
  let x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
  // rotate about X so the top caps show
  const y2 = y * Math.cos(TILT) - z * Math.sin(TILT);
  const z2 = y * Math.sin(TILT) + z * Math.cos(TILT);
  return [x, -y2, z2];
}

const COLORS = {
  centre: '#8f83e3',
  light: '#f1f2fb',
  lilac: '#cdd0e4',
  mid: '#a4a7ba',
  dark: '#8a8da1',
  cap: '#5f6275',
};

function tileColor(i, j, rows) {
  // i, j: offsets from the centre tile (columns, rows)
  if (j === -rows) return COLORS.cap;
  const d2 = i * i + j * j;
  if (d2 === 0) return COLORS.centre;
  if (d2 === 1) return COLORS.light;
  if (d2 === 2) return COLORS.lilac;
  if (d2 === 4) return Math.abs(j) === 2 ? COLORS.lilac : COLORS.mid;
  if (d2 === 5) return COLORS.mid;
  return COLORS.dark;
}

// Build one tile as a path: inset by `gap` degrees, sample each edge.
function tilePath(lat0, lat1, lon0, lon1, gapDeg, size) {
  const g = gapDeg;
  const a0 = lat0 + g, a1 = lat1 - g;
  const o0 = lon0 + g, o1 = lon1 - g;
  if (a1 <= a0 || o1 <= o0) return null;
  const pts = [];
  const N = 10;
  for (let k = 0; k <= N; k++) pts.push([a0, o0 + (o1 - o0) * k / N]);
  for (let k = 0; k <= N; k++) pts.push([a0 + (a1 - a0) * k / N, o1]);
  for (let k = 0; k <= N; k++) pts.push([a1, o1 - (o1 - o0) * k / N]);
  for (let k = 0; k <= N; k++) pts.push([a1 - (a1 - a0) * k / N, o0]);
  const proj = pts.map(([la, lo]) => project(la, lo));
  // Only keep tiles facing the viewer
  const zc = project((a0 + a1) / 2, (o0 + o1) / 2)[2];
  if (zc < 0.05) return null;
  const r = size / 2;
  const d = proj.map((p, k) => (k ? 'L' : 'M') + (r + p[0] * r).toFixed(2) + ' ' + (r + p[1] * r).toFixed(2)).join('') + 'Z';
  return { d, z: zc };
}

function markGroup(size, { gap = 3.4 } = {}) {
  const ci = LON.indexOf(-14), cj = LAT.indexOf(-14);
  const rows = 3; // the dark cap row sits three rows above the centre
  const tiles = [];
  for (let a = 0; a < LAT.length - 1; a++) {
    for (let o = 0; o < LON.length - 1; o++) {
      // skip the polar singularity tile row (top/bottom 10°), keep caps
      if (a === LAT.length - 2) continue;
      const t = tilePath(LAT[a], LAT[a + 1], LON[o], LON[o + 1], gap, size);
      if (!t) continue;
      const i = o - ci, j = -(a - cj); // north = negative j (up)
      tiles.push({ ...t, fill: tileColor(i, j, rows) });
    }
  }
  tiles.sort((p, q) => p.z - q.z);
  // a same-colour stroke with round joins softens the tile corners
  return '<g stroke-linejoin="round" stroke-width="' + (size * 0.022).toFixed(2) + '">' +
    tiles.map((t) => `<path d="${t.d}" fill="${t.fill}" stroke="${t.fill}"/>`).join('') + '</g>';
}

const mark = (size) => markGroup(size);

// 1) transparent mark
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="GlobalRisk"><title>GlobalRisk</title>${mark(100)}</svg>\n`;

// 2) app icon / favicon: mark on a dark rounded square
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#1d1f2c"/><g transform="translate(76 76) scale(3.6)">${mark(100)}</g></svg>\n`;

// 3) maskable icon (full-bleed background, mark inside the 80% safe zone)
const MASKABLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1d1f2c"/><g transform="translate(131 131) scale(2.5)">${mark(100)}</g></svg>\n`;

// 4) social share card
const OG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#20232f"/><stop offset="1" stop-color="#141621"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <g transform="translate(96 165) scale(3)">${mark(100)}</g>
  <g font-family="Inter, 'Segoe UI', Arial, Helvetica, sans-serif">
    <text x="470" y="300" fill="#eceef6" font-size="104" font-weight="600" letter-spacing="-1">Global Risk</text>
    <text x="474" y="370" fill="#a4a7ba" font-size="34" font-weight="400">Live global risk monitor &amp; world news</text>
    <text x="474" y="430" fill="#8f83e3" font-size="24" font-weight="600" letter-spacing="2">EARTHQUAKES · STORMS · WILDFIRES · ALERTS</text>
    <text x="474" y="560" fill="#6b6e82" font-size="24">globalrisk.site</text>
  </g>
</svg>
`;

fs.writeFileSync(path.join(ROOT, 'logo.svg'), LOGO);
fs.writeFileSync(path.join(ROOT, 'icon.svg'), ICON);
fs.mkdirSync(path.join(__dirname, 'src'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'src', 'icon-maskable.svg'), MASKABLE);
fs.writeFileSync(path.join(__dirname, 'src', 'og-image.svg'), OG);
// Inline symbol for HTML headers (no <title>, decorative next to the name)
fs.writeFileSync(path.join(__dirname, 'src', 'mark-inline.svg'),
  `<svg class="logo-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${mark(100)}</svg>`);
console.log('logo.svg', LOGO.length, 'bytes');
