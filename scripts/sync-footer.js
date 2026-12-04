#!/usr/bin/env node
'use strict';
/*
 * Copy the shared footer (lib/site/footer.js) into every static page, between
 * the <!-- site-footer --> and <!-- /site-footer --> markers.
 *
 *   node scripts/sync-footer.js           rewrite the pages
 *   node scripts/sync-footer.js --check   exit 1 if a page is out of date
 */
const fs = require('fs');
const path = require('path');
const { footer } = require('../lib/site/footer');

const ROOT = path.join(__dirname, '..');
const PAGES = ['index.html', 'about.html', 'contact.html', 'methodology.html', 'privacy.html', 'terms.html'];
const BLOCK = /([ \t]*)<!-- site-footer -->[\s\S]*?<!-- \/site-footer -->/;
const check = process.argv.includes('--check');

let stale = 0;
for (const name of PAGES) {
  const file = path.join(ROOT, name);
  const src = fs.readFileSync(file, 'utf8');
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const m = BLOCK.exec(src);
  if (!m) { console.error(name + ': no <!-- site-footer --> markers'); process.exitCode = 1; continue; }
  const ind = m[1];
  const block = (ind + '<!-- site-footer -->\n' + footer(ind) + '\n' + ind + '<!-- /site-footer -->').replace(/\n/g, eol);
  if (m[0] === block) continue;
  stale++;
  if (check) { console.error(name + ': footer is out of date (run npm run footer)'); continue; }
  fs.writeFileSync(file, src.replace(BLOCK, () => block));
  console.log(name + ': footer updated');
}
if (check && stale) process.exitCode = 1;
if (!stale) console.log('All footers are up to date.');
