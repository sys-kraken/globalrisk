/*
 * Builds the GRSMS logo files from the supplied artwork.
 *   node scripts/make-logo.js && node scripts/rasterize.js
 *
 * Source: brand/grsms-logo-source.png (the supplied lockup on white) and
 * brand/grsms-mark.png (the globe cut out on a transparent background).
 *
 * Writes: logo.svg (the globe mark, used in every header and footer),
 *         icon.svg (the mark alone, transparent: the browser-tab icon),
 *         scripts/src/icon-large.svg (mark on a dark rounded tile: home-screen / app icons),
 *         scripts/src/icon-maskable.svg, scripts/src/og-image.svg (and og-image.svg).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

const NAME = 'GRSMS';
const MEANING = 'Global Risk and Situation Monitoring System';
const TILE = '#0d1117';

// The mark is embedded as a PNG at a size that stays sharp where it's used.
function markData(px) {
  const out = path.join(os.tmpdir(), 'grsms-mark-' + px + '.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(ROOT, 'brand', 'grsms-mark.png'),
    '-vf', 'scale=' + px + ':' + px + ':flags=lanczos', out]);
  return 'data:image/png;base64,' + fs.readFileSync(out).toString('base64');
}
const mark = (data, x, y, s) => `<image href="${data}" x="${x}" y="${y}" width="${s}" height="${s}"/>`;

const small = markData(160);   // header/footer: shown at 28-34px
const large = markData(512);   // PNG icons and the share card
const medium = markData(224);  // the served icon.svg

// 1) transparent mark
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="${NAME}"><title>${NAME}</title>${mark(small, 0, 0, 100)}</svg>\n`;

// 2) app icon / favicon: mark on a dark rounded square
const icon = (data) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${TILE}"/>${mark(data, 66, 66, 380)}</svg>\n`;
// the browser-tab icon is the mark alone on a transparent background, filling the square
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${mark(medium, 8, 8, 496)}</svg>
`;

// 3) maskable icon (full-bleed background, mark inside the 80% safe zone)
const MASKABLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${TILE}"/>${mark(large, 121, 121, 270)}</svg>\n`;

// 4) social share card
const FONT = "Inter, 'Segoe UI', Arial, Helvetica, sans-serif";
const OG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${TILE}"/>
  ${mark(large, 70, 145, 340)}
  <g font-family="${FONT}">
    <text x="460" y="300" fill="#ffffff" font-size="140" font-weight="700" letter-spacing="8">${NAME}</text>
    <text x="464" y="352" fill="#c9d4df" font-size="30" font-weight="400">${MEANING}</text>
    <text x="464" y="432" fill="#27b8f2" font-size="22" font-weight="600" letter-spacing="2">EARTHQUAKES · STORMS · WILDFIRES · ALERTS</text>
    <text x="464" y="560" fill="#6b7a8c" font-size="24">globalrisk.site</text>
  </g>
</svg>
`;

fs.writeFileSync(path.join(ROOT, 'logo.svg'), LOGO);
fs.writeFileSync(path.join(ROOT, 'icon.svg'), ICON);
fs.mkdirSync(path.join(__dirname, 'src'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'src', 'icon-maskable.svg'), MASKABLE);
fs.writeFileSync(path.join(__dirname, 'src', 'icon-large.svg'), icon(large));   // source for the PNG icons
fs.writeFileSync(path.join(__dirname, 'src', 'og-image.svg'), OG);
fs.writeFileSync(path.join(ROOT, 'og-image.svg'), OG);
console.log('logo.svg', LOGO.length, 'bytes; icon.svg', ICON.length, 'bytes');
