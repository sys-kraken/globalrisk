/*
 * Visitor analytics for the admin dashboard (see lib/usage.js and the privacy policy).
 *
 * On each page load it reports the page and its title, the referring site, the browser's
 * language, screen size and time zone; then, every few minutes, how many seconds
 * the page was visible and in use (counting stops after 30 minutes without a
 * click, key, scroll or touch). A visit starts after 30 minutes of inactivity.
 * Visitors are told apart by a random id kept in this browser. The server adds
 * the IP address and approximate location. Nothing is sent at all when the
 * browser asks not to be tracked (Global Privacy Control or Do Not Track).
 */
(function () {
  'use strict';
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
  // automated browsers (crawlers, previews, test tools) are not visitors
  if (navigator.webdriver || /HeadlessChrome|Lighthouse|PhantomJS|Electron/i.test(navigator.userAgent)) return;

  const IDLE = 30 * 60 * 1000;      // stop counting after this long without input
  const NEW_VISIT = 30 * 60 * 1000; // a new visit after this long without activity
  const SEND_EVERY = 5 * 60 * 1000; // a heartbeat at most every 5 minutes
  const TICK = 5000;

  let id, newVisit = true;
  try {
    id = localStorage.getItem('grsms-vid');
    if (!/^[a-z0-9]{12,32}$/.test(id || '')) {
      const b = new Uint8Array(12); crypto.getRandomValues(b);
      id = Array.from(b, (x) => (x % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
      localStorage.setItem('grsms-vid', id);
    }
    newVisit = Date.now() - (Number(localStorage.getItem('grsms-last')) || 0) > NEW_VISIT;
    localStorage.setItem('grsms-last', String(Date.now()));
  } catch (e) { return; }   // storage blocked: don't track

  function post(data, leaving) {
    const blob = new Blob([JSON.stringify(data)], { type: 'text/plain' });
    if (leaving && navigator.sendBeacon && navigator.sendBeacon('/api/usage', blob)) return;
    fetch('/api/usage', { method: 'POST', body: blob, keepalive: true }).catch(() => {});
  }

  // the page load
  let ref = '';
  try { const r = new URL(document.referrer); if (r.origin !== location.origin) ref = r.origin + r.pathname; } catch (e) { /* none */ }
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* none */ }
  post({ id, s: 0, h: 1, n: newVisit ? 1 : 0, p: location.pathname, ti: document.title.slice(0, 120), r: ref, l: navigator.language || '', sc: screen.width + 'x' + screen.height, tz });

  // time in use
  let pending = 0, lastInput = Date.now(), lastTick = Date.now(), lastSent = Date.now();
  const active = () => document.visibilityState === 'visible' && Date.now() - lastInput < IDLE;
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true, capture: true });
  }
  function tick() {
    const now = Date.now();
    // cap each step, so a sleeping laptop or a throttled tab doesn't add hours
    if (active()) {
      pending += Math.min(now - lastTick, TICK * 2);
      try { localStorage.setItem('grsms-last', String(now)); } catch (e) { /* ignore */ }
    }
    lastTick = now;
  }
  function send(leaving) {
    tick();
    const s = Math.round(pending / 1000);
    if (s < 1) return;
    pending -= s * 1000; lastSent = Date.now();
    post({ id, s }, leaving);
  }
  setInterval(() => { tick(); if (Date.now() - lastSent >= SEND_EVERY) send(false); }, TICK);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send(true);
    else { lastTick = Date.now(); lastInput = Date.now(); }
  });
  addEventListener('pagehide', () => send(true));
})();
