#!/usr/bin/env node
'use strict';
/*
 * Render the PNG icons, the favicon and the share image from the SVGs that
 * make-logo.js writes, using headless Chrome (or Edge). ffmpeg packs favicon.ico.
 *
 *   node scripts/make-logo.js && node scripts/rasterize.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const browser = BROWSERS.find((b) => fs.existsSync(b));
if (!browser) { console.error('No Chrome or Edge found.'); process.exit(1); }

const JOBS = [
  ['scripts/src/icon-large.svg', 'icon-512.png', 512, 512],
  ['scripts/src/icon-large.svg', 'icon-192.png', 192, 192],
  ['scripts/src/icon-large.svg', 'apple-touch-icon.png', 180, 180],
  ['icon.svg', 'favicon-48.png', 48, 48],             // transparent, like the tab icon
  ['scripts/src/icon-maskable.svg', 'icon-maskable-512.png', 512, 512],
  ['scripts/src/og-image.svg', 'og-image.png', 1200, 630],
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grsms-'));
for (const [src, out, w, h] of JOBS) {
  const svg = fs.readFileSync(path.join(ROOT, src), 'utf8');
  const html = path.join(tmp, 'page.html');
  fs.writeFileSync(html, '<!doctype html><html><body style="margin:0;background:transparent">' +
    '<img src="data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') + '" width="' + w + '" height="' + h + '" style="display:block"></body></html>');
  const shot = path.join(tmp, 'shot.png');
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--default-background-color=00000000', '--window-size=' + w + ',' + h, '--screenshot=' + shot, 'file:///' + html.replace(/\\/g, '/')],
    { stdio: 'ignore' });
  fs.copyFileSync(shot, path.join(ROOT, out));
  console.log(out, w + 'x' + h);
}
// favicon.ico holds the 48px render
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(ROOT, 'favicon-48.png'), path.join(ROOT, 'favicon.ico')]);
console.log('favicon.ico');
fs.rmSync(tmp, { recursive: true, force: true });
