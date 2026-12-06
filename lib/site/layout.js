'use strict';
const { footer } = require('./footer');
const ORIGIN = 'https://globalrisk.site';
const ADS = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1863473523633296"\n    crossorigin="anonymous"></script>';
const ICONS = '  <link rel="icon" href="/favicon.ico" sizes="48x48" />\n  <link rel="icon" href="/icon.svg" type="image/svg+xml" />\n' +
  '  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />\n  <link rel="manifest" href="/site.webmanifest" />\n  <meta name="theme-color" content="#0d0d0d" />\n';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// JSON for <script type="application/ld+json">: escape '<' so content can't close the tag.
const ld = (o) => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

/*
 * shell({ title, desc, path, body, index, jsonld[] })
 * `index:false` → noindex AND no AdSense script (low-value pages never carry ads).
 * `wide:true` → use the full window width instead of the 980px reading column.
 */
function shell({ title, desc, path, body, index = true, jsonld = [], wide = false }) {
  const url = ORIGIN + path;
  return '<!doctype html>\n<html lang="en">\n<head>\n' +
    '  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    '  <title>' + esc(title) + '</title>\n' +
    '  <meta name="description" content="' + esc(desc) + '" />\n' +
    '  <meta name="robots" content="' + (index ? 'index, follow, max-image-preview:large' : 'noindex, follow') + '" />\n' +
    '  <link rel="canonical" href="' + esc(url) + '" />\n' +
    ICONS + '  <link rel="stylesheet" href="/styles.css" />\n' +
    '  <meta property="og:type" content="website" />\n  <meta property="og:site_name" content="GRSMS" />\n' +
    '  <meta property="og:title" content="' + esc(title) + '" />\n  <meta property="og:description" content="' + esc(desc) + '" />\n' +
    '  <meta property="og:url" content="' + esc(url) + '" />\n  <meta property="og:image" content="' + ORIGIN + '/og-image.png" />\n' +
    '  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />\n' +
    '  <meta property="og:image:alt" content="Global Risk: live global risk monitor and world news" />\n' +
    '  <meta name="twitter:card" content="summary_large_image" />\n' +
    jsonld.map(ld).join('\n') + '\n' + (index ? '  ' + ADS + '\n' : '') +
    '</head>\n<body class="legal-page' + (wide ? ' wide' : '') + '">\n' +
    '  <header class="legal-header">\n    <a class="brand legal-brand" href="/" aria-label="GRSMS home">\n      <img class="logo-mark" src="/logo.svg" alt="" width="34" height="34" />\n      <div><div class="brand-name">GRSMS</div><div class="sub">Global Risk and Situation Monitoring System</div></div>\n    </a>\n' +
    '    <nav class="legal-nav" aria-label="Site">\n      <a href="/">Live dashboard</a>\n      <a href="/countries">Countries</a>\n      <a href="/events">Events</a>\n      <a href="/el-nino">El Niño</a>\n      <a href="/guides">Guides</a>\n      <a href="/about">About</a>\n    </nav>\n  </header>\n' +
    '  <main class="legal-shell">\n' + body + '\n  </main>\n' +
    footer('  ') + '\n  <script defer src="/_vercel/speed-insights/script.js"></script>\n  <script defer src="/usage.js"></script>\n</body>\n</html>\n';
}

function breadcrumbs(items) {
  // items: [{name, path}] — last item is the current page (no link)
  const html = '<nav class="crumbs" aria-label="Breadcrumb">' + items.map((it, i) =>
    i < items.length - 1 ? '<a href="' + esc(it.path) + '">' + esc(it.name) + '</a>' : '<span>' + esc(it.name) + '</span>').join(' › ') + '</nav>';
  const json = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: ORIGIN + it.path })),
  };
  return { html, json };
}

module.exports = { ORIGIN, esc, ld, shell, breadcrumbs };
