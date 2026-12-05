'use strict';
/*
 * The site footer: the one place it is written.
 *
 * Server-rendered pages (lib/site/layout.js) include it directly. The static
 * pages (index.html, about.html, contact.html, methodology.html, privacy.html,
 * terms.html) hold a copy between <!-- site-footer --> markers, refreshed by:
 *
 *   npm run footer          rewrite the copies
 *   npm run footer:check    fail if any copy is out of date
 */

const LINES = [
  '<footer class="site-footer">',
  '  <div class="sf-top">',
  '    <div class="sf-brand">',
  '      <a class="brand sf-logo" href="/" aria-label="GRSMS home">',
  '        <img class="logo-mark" src="/logo.svg" alt="" width="34" height="34" />',
  '        <div><div class="sf-name">GRSMS</div><div class="sf-sub">Global Risk and Situation Monitoring System</div></div>',
  '      </a>',
  '      <p class="sf-blurb">Earthquakes, storms, wildfires, disaster alerts, weather and world news on one live map, drawn from public scientific and government feeds and always linked back to the source.</p>',
  '    </div>',
  '    <nav class="sf-col" aria-label="Monitor">',
  '      <h4>Monitor</h4>',
  '      <a href="/">Live dashboard</a>',
  '      <a href="/countries">Countries</a>',
  '      <a href="/events">Events</a>',
  '      <a href="/el-nino">El Niño tracker</a>',
  '      <a href="/guides">Guides</a>',
  '    </nav>',
  '    <nav class="sf-col" aria-label="Data sources">',
  '      <h4>Data sources</h4>',
  '      <a href="https://earthquake.usgs.gov" target="_blank" rel="noopener">USGS</a>',
  '      <a href="https://eonet.gsfc.nasa.gov" target="_blank" rel="noopener">NASA EONET</a>',
  '      <a href="https://www.gdacs.org" target="_blank" rel="noopener">GDACS</a>',
  '      <a href="https://www.nhc.noaa.gov" target="_blank" rel="noopener">NOAA NHC</a>',
  '      <a href="https://firms.modaps.eosdis.nasa.gov" target="_blank" rel="noopener">NASA FIRMS</a>',
  '      <a href="https://www.eumetsat.int" target="_blank" rel="noopener">EUMETSAT</a>',
  '      <a href="https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast" target="_blank" rel="noopener">NOAA GFS</a>',
  '      <a href="https://news.google.com" target="_blank" rel="noopener">Google News</a>',
  '    </nav>',
  '    <nav class="sf-col" aria-label="GlobalRisk">',
  '      <h4>GlobalRisk</h4>',
  '      <a href="/about">About</a>',
  '      <a href="/methodology">Methodology</a>',
  '      <a href="/feedback">Feedback board</a>',
  '      <a href="/contact">Contact</a>',
  '      <a href="/privacy">Privacy Policy</a>',
  '      <a href="/terms">Terms of Service</a>',
  '    </nav>',
  '  </div>',
  '  <div class="sf-bottom">',
  '    <span>© 2026 GlobalRisk</span>',
  '    <span class="sf-note">For situational awareness only. Not an official emergency service.</span>',
  '    <a class="sf-up" href="#">Back to top</a>',
  '  </div>',
  '</footer>',
];

/** The footer markup, each line prefixed with `indent`. */
function footer(indent = '') {
  return LINES.map((l) => indent + l).join('\n');
}

module.exports = { footer };
