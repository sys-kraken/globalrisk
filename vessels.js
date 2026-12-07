/* ==========================================================================
   SHIPS — live AIS vessel positions on the globe (/api/vessels).
   Open Digitraffic AIS covers the northern Baltic with no key; with
   AISSTREAM_KEY set on the server, regional views load ships worldwide.
   Loaded after app.js and uses its globals (stage, stageMetrics, globeR,
   state, viewBBox, showTip, hideTip, flightUnder, ...), like infra-layers.js.
   ========================================================================== */
(function () {
  'use strict';

  const REFRESH_MS = 60 * 1000;      // AIS positions; the endpoint caches ~1 min
  const MIN_MS = 5000;               // floor between requests while panning
  const STALE_S = 30 * 60;           // don't dead-reckon a fix older than this
  const ICON_Z = 8;                  // tile zoom where dots become hulls
  const LABEL_Z = 11;                // ...and where names appear

  // AIS ship-type code → category. Colour is identity; the tooltip always names it.
  const CATS = [
    { key: 'cargo', label: 'Cargo', color: '#4ade80', test: (t) => t >= 70 && t <= 79 },
    { key: 'tanker', label: 'Tanker', color: '#f87171', test: (t) => t >= 80 && t <= 89 },
    { key: 'pass', label: 'Passenger', color: '#60a5fa', test: (t) => t >= 60 && t <= 69 },
    { key: 'fish', label: 'Fishing', color: '#fb923c', test: (t) => t === 30 },
    { key: 'svc', label: 'Tug / service', color: '#22d3ee', test: (t) => (t >= 31 && t <= 34) || (t >= 50 && t <= 59) },
    { key: 'mil', label: 'Military / law', color: '#e5e7eb', test: (t) => t === 35 || t === 55 },
    { key: 'leis', label: 'Sailing / pleasure', color: '#e879f9', test: (t) => t === 36 || t === 37 },
    { key: 'other', label: 'Other / unknown', color: '#94a3b8', test: () => true },
  ];
  // Law enforcement (55) belongs with military, not service craft.
  const catOf = (t) => (t === 35 || t === 55 ? 5 : CATS.findIndex((c) => c.test(t || 0)));

  let on = false, loading = false, ships = [], box = null, at = 0, note = '';
  let canvas = null, hits = [], hitN = 0, hover = null, lastDraw = 0, legend = null;
  const dots = CATS.map(() => []);

  let hullPath = null;               // top-down hull, bow at -y, 20 units long
  const hull = () => (hullPath || (hullPath = new Path2D('M0 -10 L3.4 -3 L3.4 8 L2.4 10 L-2.4 10 L-3.4 8 L-3.4 -3 Z')));

  /* ---- fetching ---- */
  function boxStale(b) {
    if (!box) return true;
    if (box.whole !== b.whole) return true;
    if (b.whole) return false;
    const inside = (v, lo, hi) => (lo <= hi ? v >= lo && v <= hi : v >= lo || v <= hi);
    return !(inside(b.w, box.w, box.e) && inside(b.e, box.w, box.e) && b.s >= box.s && b.n <= box.n);
  }
  async function refresh(force) {
    if (!on || !state.globe.on || loading) return;
    const b = viewBBox(stageMetrics());
    if (!b) return;
    const since = performance.now() - at;
    if (!force && since < REFRESH_MS && !boxStale(b)) return;
    if (!force && since < MIN_MS) return;
    loading = true;
    at = performance.now();
    try {
      const q = b.whole ? '-180,-90,180,90' : [b.w, b.s, b.e, b.n].map((v) => v.toFixed(3)).join(',');
      const data = await jget('/api/vessels?bbox=' + q);
      if (!on) return;
      const ts = data.ts || Date.now();
      note = data.note || '';
      ships = (data.vessels || []).map((v) => ({
        id: v[0], lat0: v[1], lon0: v[2], lat: v[1], lon: v[2], sog: v[3] || 0,
        cog: v[4], hdg: v[5], name: v[6] || '', type: v[7] || 0, dest: v[8] || '',
        t0: ts - (v[9] || 0) * 1000, cat: catOf(v[7]),
      }));
      box = b;
      const c = document.getElementById('ship-count');
      if (c) c.textContent = ships.length ? ' · ' + ships.length : '';
      sync();
      draw();
    } catch (e) {
      note = 'Ship feed unavailable';
    } finally {
      loading = false;
    }
  }

  /* ---- motion: rhumb-line dead reckoning, plenty at ship speeds ---- */
  function advance() {
    const now = Date.now();
    for (const s of ships) {
      const dt = (now - s.t0) / 1000;
      s.stale = dt > STALE_S;
      if (s.stale || !(dt > 0) || s.sog < 0.5 || s.cog == null) { s.lat = s.lat0; s.lon = s.lon0; continue; }
      const d = (s.sog * 0.514444 * dt) / 6371000, br = s.cog * RAD;
      s.lat = s.lat0 + (d * Math.cos(br)) / RAD;
      s.lon = s.lon0 + (d * Math.sin(br)) / (Math.cos(s.lat0 * RAD) || 1e-6) / RAD;
    }
  }

  /* ---- drawing ---- */
  function draw() {
    if (!canvas) return;
    const m = stageMetrics();
    if (!m.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(m.w * dpr), ch = Math.round(m.h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    hitN = 0;
    lastDraw = performance.now();
    if (!on || !state.globe.on || !ships.length) return;
    advance();

    const s = m.s * dpr, offX = (cw - W * s) / 2, offY = (ch - H * s) / 2;
    const gl = state.globe, R = globeR();
    const cosp0 = Math.cos(gl.lat * RAD), sinp0 = Math.sin(gl.lat * RAD), lon0 = gl.lon;
    const icons = globeTileZoom >= ICON_Z, labels = globeTileZoom >= LABEL_Z;
    const sz = (icons ? clamp(globeTileZoom - 6, 1, 4) * 4 : 0) * dpr, gs = sz / 20;
    for (const d of dots) d.length = 0;
    let labelled = 0;
    ctx.font = (10 * dpr) + 'px ui-monospace, SFMono-Regular, Menlo, monospace';

    for (const v of ships) {
      if (v.stale) continue;
      const lam = (v.lon - lon0) * RAD, phi = v.lat * RAD;
      const cosp = Math.cos(phi), sinp = Math.sin(phi), cosl = Math.cos(lam);
      if (sinp0 * sinp + cosp0 * cosp * cosl < 0) continue;
      const x = offX + (GX + R * cosp * Math.sin(lam)) * s;
      const y = offY + (GY - R * (cosp0 * sinp - sinp0 * cosp * cosl)) * s;
      if (x < -30 || y < -30 || x > cw + 30 || y > ch + 30) continue;
      const hot = hover && hover.id === v.id;
      const col = CATS[v.cat].color;
      if (!icons) dots[v.cat].push(x, y);
      else {
        const dir = v.hdg != null ? v.hdg : v.cog;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.translate(x, y);
        ctx.fillStyle = col;
        if (dir == null || v.sog < 0.5) {         // moored / no heading: a dot, not a pointer
          ctx.beginPath(); ctx.arc(0, 0, sz * 0.22, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.rotate(dir * RAD); ctx.scale(gs, gs); ctx.fill(hull());
        }
        if (hot) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); ctx.arc(x, y, sz * 0.6, 0, Math.PI * 2); ctx.stroke(); }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (labels && v.name && (labelled < 40 || hot)) {
          labelled++;
          const tw = ctx.measureText(v.name).width;
          ctx.fillStyle = 'rgba(8,10,16,0.75)';
          ctx.fillRect(x + sz * 0.6, y - 7 * dpr, tw + 8 * dpr, 14 * dpr);
          ctx.fillStyle = 'rgba(223,234,255,0.9)';
          ctx.fillText(v.name, x + sz * 0.6 + 4 * dpr, y + 3.5 * dpr);
        }
      }
      const h = hits[hitN] || (hits[hitN] = { v: null, x: 0, y: 0, r: 0 });
      h.v = v; h.x = x / dpr; h.y = y / dpr; h.r = icons ? Math.max(6, sz / dpr * 0.6) : 4;
      hitN++;
    }
    if (!icons) {
      const r = 1.4 * dpr, d = r * 2;
      CATS.forEach((c, i) => {
        const b = dots[i];
        if (!b.length) return;
        ctx.fillStyle = c.color;
        ctx.beginPath();
        for (let k = 0; k < b.length; k += 2) { ctx.moveTo(b[k] + r, b[k + 1]); ctx.arc(b[k], b[k + 1], r, 0, Math.PI * 2); }
        ctx.fill();
      });
      if (hover) {
        const h = hits.slice(0, hitN).find((q) => q.v === hover);
        if (h) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); ctx.arc(h.x * dpr, h.y * dpr, 4 * dpr, 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ---- interaction ---- */
  function under(cx, cy) {
    let best = null, bestD = Infinity;
    for (let i = 0; i < hitN; i++) {
      const h = hits[i], d = Math.hypot(h.x - cx, h.y - cy);
      if (d < h.r && d < bestD) { bestD = d; best = h.v; }
    }
    return best;
  }
  const esc = (t) => escapeHtml(String(t));
  function tip(v) {
    const age = Math.round((Date.now() - v.t0) / 60000);
    const moving = v.sog >= 0.5 && v.cog != null;
    return '<div class="tt-title">⛴ ' + esc(v.name || 'MMSI ' + v.id) + '</div>'
      + '<div class="tt-meta"><span style="color:' + CATS[v.cat].color + '">●</span> ' + esc(CATS[v.cat].label) + ' · MMSI ' + v.id + '</div>'
      + '<div class="tt-meta">' + (moving ? v.sog.toFixed(1) + ' kn · course ' + Math.round(v.cog) + '°' : 'Stationary / moored') + '</div>'
      + (v.dest ? '<div class="tt-meta">Destination: ' + esc(v.dest) + '</div>' : '')
      + '<div class="tt-meta">AIS fix ' + (age < 1 ? 'just now' : age + ' min ago') + '</div>'
      + '<span class="tt-sev" style="background:rgba(255,255,255,0.13);color:var(--cyan);border:1px solid rgba(255,255,255,0.4)">Click for vessel details</span>';
  }
  const flightOver = (cx, cy) => typeof flightsOn !== 'undefined' && flightsOn && flightUnder(cx, cy);

  function buildLegend() {
    const fl = document.getElementById('flight-legend');
    if (!fl) return;
    legend = document.createElement('div');
    legend.className = 'flight-legend ship-legend';
    legend.innerHTML = '<span class="cap">Ships · AIS type</span><span class="sl-items">'
      + CATS.map((c) => '<span class="fl-mil"><span class="fl-mil-sw" style="background:' + c.color + ';border-radius:50%"></span>' + c.label + '</span>').join('')
      + '</span><span class="fl-note" id="ship-note"></span>';
    fl.after(legend);
  }

  function sync() {
    const show = on && state.globe.on;
    if (canvas) canvas.style.display = show ? 'block' : 'none';
    if (legend) legend.classList.toggle('show', show);
    const n = document.getElementById('ship-note');
    if (n) { n.textContent = note; n.classList.toggle('show', !!note); }
    if (!show && canvas) { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); hitN = 0; }
  }

  // Called from app.js's frame loop (globe moved?) and on map-mode switches.
  window.vesselFrame = (globeMoved) => {
    if (!on) return;
    if (globeMoved || performance.now() - lastDraw > 1000) draw();
    if (!mapDragging && !loading) refresh(false);
  };
  window.vesselSync = sync;

  function init() {
    canvas = document.createElement('canvas');
    canvas.className = 'cam-canvas ship-canvas';
    stage.insertBefore(canvas, stage.querySelector('.flight-canvas'));   // under the aircraft
    buildLegend();
    const btn = document.getElementById('toggle-ships');
    if (btn) btn.addEventListener('click', () => {
      on = !on;
      btn.classList.toggle('off', !on);
      if (on) {
        if (!state.globe.on) { const g = document.getElementById('mode-globe'); if (g) g.click(); }
        box = null; refresh(true);
      } else {
        ships = []; hover = null; hitN = 0;
        const c = document.getElementById('ship-count'); if (c) c.textContent = '';
      }
      sync();
      draw();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!on || !hitN) { if (hover) { hover = null; draw(); } return; }
      const r = stage.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
      if (flightOver(cx, cy)) return;
      const v = under(cx, cy);
      if (v) { if (hover !== v) { hover = v; draw(); } showTip(e, tip(v)); stage.style.cursor = 'pointer'; }
      else if (hover) { hover = null; hideTip(); stage.style.cursor = ''; draw(); }
    });
    stage.addEventListener('click', (e) => {
      if (!on || suppressClick || !hitN) return;
      const r = stage.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
      if (flightOver(cx, cy)) return;
      const v = under(cx, cy);
      if (!v) return;
      e.stopPropagation();
      window.open('https://www.marinetraffic.com/en/ais/details/ships/mmsi:' + encodeURIComponent(v.id), '_blank', 'noopener');
    }, { capture: true });
    sync();
  }
  init();
})();
