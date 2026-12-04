'use strict';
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
    '  <meta property="og:type" content="website" />\n  <meta property="og:site_name" content="GlobalRisk" />\n' +
    '  <meta property="og:title" content="' + esc(title) + '" />\n  <meta property="og:description" content="' + esc(desc) + '" />\n' +
    '  <meta property="og:url" content="' + esc(url) + '" />\n  <meta property="og:image" content="' + ORIGIN + '/og-image.png" />\n' +
    '  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />\n' +
    '  <meta property="og:image:alt" content="Global Risk: live global risk monitor and world news" />\n' +
    '  <meta name="twitter:card" content="summary_large_image" />\n' +
    jsonld.map(ld).join('\n') + '\n' + (index ? '  ' + ADS + '\n' : '') +
    '</head>\n<body class="legal-page' + (wide ? ' wide' : '') + '">\n' +
    '  <header class="legal-header">\n    <a class="brand legal-brand" href="/" aria-label="Global Risk home">\n      <img class="logo-mark" src="/logo.svg" alt="" width="34" height="34" />\n      <div>\n        <div class="brand-name">Global Risk</div>\n        <div class="sub">Global Situation Monitor</div>\n      </div>\n    </a>\n' +
    '    <nav class="legal-nav" aria-label="Site">\n      <a href="/">Live dashboard</a>\n      <a href="/countries">Countries</a>\n      <a href="/events">Events</a>\n      <a href="/el-nino">El Niño</a>\n      <a href="/guides">Guides</a>\n      <a href="/about">About</a>\n    </nav>\n  </header>\n' +
    '  <main class="legal-shell">\n' + body + '\n  </main>\n' +
    '  <footer class="site-footer">\n    <div class="sf-top">\n      <div class="sf-brand">\n        <a class="brand sf-logo" href="/" aria-label="GlobalRisk home">\n          <img class="logo-mark" src="/logo.svg" alt="" width="34" height="34" />\n          <div><div class="sf-name">Global Risk</div><div class="sub">Real-time global risk monitoring</div></div>\n        </a>\n        <p class="sf-blurb">Earthquakes, storms, wildfires, disaster alerts, weather and world news on one live map, drawn from public scientific and government feeds and always linked back to the source.</p>\n      </div>\n      <nav class="sf-col" aria-label="Monitor">\n        <h4>Monitor</h4>\n        <a href="/">Live dashboard</a>\n        <a href="/countries">Countries</a>\n        <a href="/events">Events</a>\n        <a href="/el-nino">El Niño tracker</a>\n        <a href="/guides">Guides</a>\n      </nav>\n      <nav class="sf-col" aria-label="Data sources">\n        <h4>Data sources</h4>\n        <a href="https://earthquake.usgs.gov" target="_blank" rel="noopener">USGS</a>\n        <a href="https://eonet.gsfc.nasa.gov" target="_blank" rel="noopener">NASA EONET</a>\n        <a href="https://www.gdacs.org" target="_blank" rel="noopener">GDACS</a>\n        <a href="https://www.nhc.noaa.gov" target="_blank" rel="noopener">NOAA NHC</a>\n        <a href="https://firms.modaps.eosdis.nasa.gov" target="_blank" rel="noopener">NASA FIRMS</a>\n        <a href="https://www.eumetsat.int" target="_blank" rel="noopener">EUMETSAT</a>\n        <a href="https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast" target="_blank" rel="noopener">NOAA GFS</a>\n        <a href="https://news.google.com" target="_blank" rel="noopener">Google News</a>\n      </nav>\n      <nav class="sf-col" aria-label="GlobalRisk">\n        <h4>GlobalRisk</h4>\n        <a href="/about">About</a>\n        <a href="/methodology">Methodology</a>\n        <a href="/feedback">Feedback board</a>\n        <a href="/contact">Contact</a>\n        <a href="/privacy">Privacy Policy</a>\n        <a href="/terms">Terms of Service</a>\n      </nav>\n    </div>\n    <div class="sf-bottom">\n      <span>© 2026 GlobalRisk</span>\n      <span class="sf-note">For situational awareness only. Not an official emergency service.</span>\n      <a class="sf-up" href="#">Back to top</a>\n    </div>\n  </footer>\n  <script defer src="/_vercel/speed-insights/script.js"></script>\n</body>\n</html>\n';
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
