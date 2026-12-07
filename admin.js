/*
 * GRSMS admin dashboard (/admin).
 * Signs in with Google through Firebase, then shows three views from the left
 * panel: Overview and Visitors (from /api/usage, which checks the account
 * against the admins/ allow-list in Firestore) and Feedback (the public board,
 * with its admin controls, loaded into the page).
 */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const msgEl = $('#adm-msg'), sideEl = $('#adm-side'), userEl = $('#adm-user'), tipEl = $('#adm-tip');
const VIEWS = ['overview', 'visitors', 'feedback', 'security'];

// for anyone who opens the developer console here
console.log('%cHold it right there.', 'font: 700 28px system-ui, sans-serif; color: #ff4d5e');
console.log('%cThis console is for developers. If someone told you to paste something here to "unlock" the admin page, they are trying to scam you. '
  + 'Also, it would not work: every admin request is checked on the server, and refused ones are logged.', 'font: 14px system-ui, sans-serif; color: #b4b4b4');

let A, auth, user = null, timer = null, authed = false, fbLoaded = false;
let visitorsList = [], visitorsMore = false, visitorsTotal = 0, openVisitor = null, visitorsAt = 0;
let visitorsKind = 'people', vCounts = { people: 0, bots: 0 };   // people or likely bots
const trails = new Map();                           // visitor id → [{ t, p, ti, n }] | 'loading' | 'error'
const LIVE = 6 * 60 * 1000;                         // seen this recently = online now (matches lib/usage.js)
const VISITORS_EVERY = 30 * 1000, OVERVIEW_EVERY = 5 * 60 * 1000;

/* ---- formatting ---- */
function dur(s) {                                   // 45s · 12m · 3h 20m
  s = Math.round(s || 0);
  if (s < 60) return s + 's';
  if (s < 3600) return Math.round(s / 60) + 'm';
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h + 'h' + (m ? ' ' + m + 'm' : '');
}
const num = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, w) => num(n) + ' ' + w + (n === 1 ? '' : 's');
const dayLabel = (d, long) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', long ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (cc) => { if (!cc || cc === '??') return 'Unknown'; try { return regionNames.of(cc); } catch (e) { return cc; } };
const flag = (cc) => (cc && /^[A-Z]{2}$/.test(cc) ? '<img class="adm-flag" src="https://flagcdn.com/' + cc.toLowerCase() + '.svg" alt="" onerror="this.remove()">' : '');
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 30 * 86400) return Math.round(s / 86400) + ' d ago';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
// the region is a code (e.g. "CA", "00"), so it is shown only when there is no city
const place = (v) => [v.city || v.region, country(v.cc)].filter(Boolean).join(', ');

/* ---- data ---- */
async function api(view, extra) {
  const headers = user ? { Authorization: 'Bearer ' + (await user.getIdToken()) } : {};
  const r = await fetch('/api/usage?view=' + view + (extra || ''), { headers, cache: 'no-store' });
  if (r.status === 403 || r.status === 429) {
    const j = await r.json().catch(() => ({}));
    return { denied: true, reason: j.reason || (r.status === 429 ? 'locked' : 'no-token'), message: j.message || '' };
  }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function message(html) {
  clearInterval(timer);
  authed = false;
  sideEl.hidden = true;
  document.querySelectorAll('.adm-view').forEach((v) => { v.hidden = true; });
  msgEl.innerHTML = '<div class="adm-card adm-msg">' + html + '</div>';
  msgEl.hidden = false;
}

/* ---- views and the left panel ---- */
function currentView() { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : 'overview'; }
function show() {
  if (!authed) return;
  const v = currentView();
  msgEl.hidden = true;
  sideEl.hidden = false;
  document.querySelectorAll('.adm-view').forEach((el) => { el.hidden = el.dataset.v !== v; });
  document.querySelectorAll('.adm-nav-i[data-view]').forEach((a) => { const on = a.dataset.view === v; a.classList.toggle('on', on); a.setAttribute('aria-current', on ? 'page' : 'false'); });
  tipEl.hidden = true;
  if (v === 'overview') loadOverview();
  if (v === 'visitors') { if (!visitorsList.length) loadVisitors(0); else if (Date.now() - visitorsAt >= VISITORS_EVERY) refreshVisitors(); }
  if (v === 'feedback' && !fbLoaded) { fbLoaded = true; import('/feedback-board.js'); }
  if (v === 'security') loadSecurity();
}
addEventListener('hashchange', show);

async function enter() {
  // a first request decides whether this account may see the dashboard
  try {
    const d = await api('stats');
    if (d.denied) { nope(d); return; }
    authed = true;
    renderOverview(d);
    show();
    clearInterval(timer);
    // while the page is in view: the visitor list every 30 seconds (a few database
    // commands), the overview every 5 minutes (~100 commands per refresh)
    timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const v = currentView();
      if (v === 'visitors' && Date.now() - visitorsAt >= VISITORS_EVERY - 1000) refreshVisitors();
      if (v === 'overview' && Date.now() - lastOverview >= OVERVIEW_EVERY - 1000) loadOverview(true);
      if (v === 'security') loadSecurity();
    }, VISITORS_EVERY);
  } catch (e) {
    message('Could not load the dashboard right now. <button type="button" class="adm-link" id="adm-retry">Try again</button>');
  }
}

// the page a refused visitor gets (the server's message, plus a way out)
function nope(d) {
  const who = user && user.email ? user.email.split('@')[0] : '';
  const title = d.reason === 'locked' ? 'Easy there, speedy.' : who ? 'Nice try, ' + who + '.' : 'Nice try.';
  message('<div class="adm-nope"><div class="adm-nope-badge" aria-hidden="true">🚨</div>'
    + '<h2>' + esc(title) + '</h2>'
    + '<p>' + esc(d.message || 'This area is for admins only. The attempt has been logged.').replace(/https:\/\/globalrisk\.site/, '<a href="/">the live map</a>') + '</p>'
    + (user && user.email ? '<p class="adm-dim">Signed in as <b>' + esc(user.email) + '</b>. Logged at ' + esc(new Date().toLocaleTimeString('en-GB')) + '.</p>' : '')
    + '<div class="adm-nope-acts"><a class="adm-btn" href="/">Take me to the live map</a>'
    + (user ? '<button type="button" class="adm-btn ghost" id="adm-signout">Sign out</button>' : '') + '</div></div>');
}

/* ---- Overview ---- */
let lastOverview = 0;
async function loadOverview(force) {
  if (!force && Date.now() - lastOverview < 60000) return;
  try { const d = await api('stats'); if (!d.denied) renderOverview(d); } catch (e) { /* keep what is shown */ }
}

function tile(label, value, sub) {
  return '<div class="adm-tile"><div class="adm-tile-l">' + esc(label) + '</div><div class="adm-tile-v">' + value + '</div>'
    + (sub ? '<div class="adm-tile-s">' + sub + '</div>' : '') + '</div>';
}
function period(title, p) {
  const row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  return '<div class="adm-card adm-period"><h3>' + esc(title) + '</h3><dl>'
    + row('Time spent', dur(p.seconds)) + row('Average per visitor', dur(p.avg))
    + row('Visitors', num(p.visitors)) + row('New visitors', num(p.newVisitors))
    + row('Visits', num(p.visits)) + row('Page views', num(p.pageviews)) + '</dl></div>';
}
function niceMax(sec) {
  const steps = [300, 600, 1800, 3600, 7200, 10800, 18000, 36000, 72000, 144000, 360000];
  return steps.find((s) => s >= sec) || Math.ceil(sec / 360000) * 360000;
}
function chart(daily) {
  const max = niceMax(Math.max(60, ...daily.map((x) => x.seconds)));
  const grid = [1, 0.5, 0].map((f) => '<div class="adm-grid" style="bottom:' + (f * 100) + '%"><span>' + dur(max * f) + '</span></div>').join('');
  const bars = daily.map((x, i) => '<div class="adm-bar" data-i="' + i + '" tabindex="0" aria-label="' + esc(dayLabel(x.day, true) + ': ' + dur(x.seconds)) + '">'
    + '<span style="height:' + (x.seconds ? Math.max(1.5, (x.seconds / max) * 100) : 0) + '%"></span></div>').join('');
  const ticks = daily.map((x, i) => '<span>' + (i % 5 === 4 || i === daily.length - 1 ? esc(dayLabel(x.day)) : '') + '</span>').join('');
  const rows = daily.slice().reverse().map((x) => '<tr><td>' + esc(dayLabel(x.day, true)) + '</td><td>' + dur(x.seconds) + '</td><td>' + num(x.visitors) + '</td><td>' + num(x.newVisitors) + '</td><td>' + num(x.visits) + '</td><td>' + num(x.pageviews) + '</td></tr>').join('');
  return '<div class="adm-card"><div class="adm-card-h"><h3>Time spent per day</h3>'
    + '<button type="button" class="adm-link" id="adm-table-btn" aria-expanded="false">Show table</button></div>'
    + '<div class="adm-chart"><div class="adm-plot">' + grid + '<div class="adm-bars">' + bars + '</div></div><div class="adm-ticks">' + ticks + '</div></div>'
    + '<table class="adm-table" id="adm-table" hidden><thead><tr><th>Day (UTC)</th><th>Time spent</th><th>Visitors</th><th>New</th><th>Visits</th><th>Page views</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}
function hbars(title, rows) {
  const max = Math.max(1, ...rows.map((r) => r.n)), total = rows.reduce((a, r) => a + r.n, 0);
  return '<div class="adm-card"><h3>' + title + '</h3>' + (total ? '<div class="adm-hbars">'
    + rows.map((r) => '<div class="adm-hrow"><span class="adm-hl">' + r.label + '</span>'
      + '<span class="adm-ht"><span style="width:' + (r.n / max) * 100 + '%"></span></span>'
      + '<span class="adm-hv">' + num(r.n) + ' <span class="adm-dim">' + Math.round((r.n / total) * 100) + '%</span></span></div>').join('')
    + '</div>' : '<p class="adm-dim">No data yet.</p>') + '</div>';
}
function topVisitors(list) {
  return '<div class="adm-card"><h3>Most time spent <span class="adm-dim">last 30 days</span></h3>'
    + (list.length ? '<ol class="adm-top">' + list.map((x) => '<li><span class="adm-id">' + flag(x.cc) + esc(x.id.slice(0, 8))
      + (x.city || x.cc ? ' <span class="adm-dim">' + esc(x.city || country(x.cc)) + '</span>' : '') + '</span><span>' + dur(x.seconds) + '</span></li>').join('') + '</ol>'
      : '<p class="adm-dim">No visits yet.</p>')
    + '<a class="adm-link" href="#visitors">All visitors</a></div>';
}

function renderOverview(d) {
  lastOverview = Date.now();
  tipEl.hidden = true;                 // the bars under it are about to be replaced
  const t = d.today, m = d.month;
  $('#adm-overview').innerHTML = (d.local ? '<div class="adm-banner">Local preview: numbers from this computer only, no sign-in needed.</div>' : '')
    + '<div class="adm-tiles">'
    + tile('Active now', num(d.live), 'in the last 6 minutes')
    + tile('Time spent today', dur(t.seconds), 'average ' + dur(t.avg) + ' per visitor')
    + tile('Visitors today', num(t.visitors), plural(t.newVisitors, 'new visitor'))
    + tile('Page views today', num(t.pageviews), plural(t.visits, 'visit'))
    + '</div>'
    + chart(d.daily)
    + '<div class="adm-cols">' + period('Last 7 days', d.week) + period('Last 30 days', m) + '</div>'
    + '<div class="adm-cols">'
    + hbars('Countries <span class="adm-dim">visits, last 30 days</span>', m.countries.map((c) => ({ label: flag(c.cc) + esc(country(c.cc)), n: c.visits })))
    + hbars('Time per visitor <span class="adm-dim">last 30 days</span>', m.buckets.map((b) => ({ label: esc(b.label), n: b.visitors })))
    + '</div>'
    + topVisitors(m.top)
    + '<p class="adm-note">' + num(d.known) + ' visitors on record (last 12 months). Time counts only while the site is open, visible and in use, and stops after 30 minutes without activity; '
    + 'a new visit starts after 30 minutes away. Visitors with Global Privacy Control or Do Not Track are not counted. Days are in UTC. Updated ' + esc(new Date(d.generated).toLocaleTimeString()) + '.</p>';
  wireChart(d.daily);
}

function wireChart(daily) {
  const btn = $('#adm-table-btn'), table = $('#adm-table');
  if (btn) btn.onclick = () => { table.hidden = !table.hidden; btn.textContent = table.hidden ? 'Show table' : 'Hide table'; btn.setAttribute('aria-expanded', String(!table.hidden)); };
  const showTip = (bar) => {
    const x = daily[+bar.dataset.i];
    tipEl.innerHTML = '<b>' + esc(dayLabel(x.day, true)) + '</b><span>' + dur(x.seconds) + ' spent</span><span>' + plural(x.visitors, 'visitor') + ' · ' + plural(x.visits, 'visit') + ' · ' + plural(x.pageviews, 'page view') + '</span>';
    tipEl.hidden = false;
    const r = bar.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2)) + 'px';
    tipEl.style.top = Math.max(8, r.top - t.height - 8) + 'px';
  };
  document.querySelectorAll('.adm-bar').forEach((bar) => {
    bar.addEventListener('mouseenter', () => showTip(bar));
    bar.addEventListener('focus', () => showTip(bar));
    bar.addEventListener('mouseleave', () => { tipEl.hidden = true; });
    bar.addEventListener('blur', () => { tipEl.hidden = true; });
  });
}

/* ---- Visitors ---- */
// one row per visitor id (a "Load more" page can repeat someone who came back meanwhile)
const uniq = (list) => { const seen = new Set(); return list.filter((v) => !seen.has(v.id) && seen.add(v.id)); };
// this browser's own visitor id (usage.js keeps it), to mark your own row
const myId = (() => { try { return localStorage.getItem('grsms-vid') || ''; } catch (e) { return ''; } })();

async function forgetVisitor(id, btn) {
  if (!confirm('Delete everything stored about visitor ' + id + ' (IP address, location, visits, pages viewed)? This cannot be undone. Daily totals keep their sums.')) return;
  btn.disabled = true;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.Authorization = 'Bearer ' + (await user.getIdToken());
    const r = await fetch('/api/usage', { method: 'POST', headers, body: JSON.stringify({ action: 'forget', id }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    visitorsList = visitorsList.filter((v) => v.id !== id);
    visitorsTotal = Math.max(0, visitorsTotal - 1);
    vCounts[visitorsKind] = Math.max(0, vCounts[visitorsKind] - 1);
    trails.delete(id); openVisitor = null;
    renderVisitors();
  } catch (e) { btn.disabled = false; alert('Could not delete: ' + e.message); }
}
async function loadVisitors(offset) {
  const box = $('#adm-visitors');
  if (!offset) box.innerHTML = '<div class="adm-card adm-msg">Loading…</div>';
  try {
    const d = await api('visitors', '&offset=' + offset + '&kind=' + visitorsKind);
    if (d.denied) return;
    visitorsList = uniq(offset ? visitorsList.concat(d.visitors) : d.visitors);
    visitorsMore = !!d.more; visitorsTotal = d.total; vCounts = { people: d.people || 0, bots: d.bots || 0 };
    if (!offset) visitorsAt = Date.now();
    renderVisitors();
  } catch (e) {
    box.innerHTML = '<div class="adm-card adm-msg">Could not load visitors. <button type="button" class="adm-link" id="adm-v-retry">Try again</button></div>';
  }
}

// the first page again, merged into what is loaded, so "Load more" pages and the open row stay put
let refreshing = false;
async function refreshVisitors() {
  if (refreshing) return;
  refreshing = true;
  try {
    const kind = visitorsKind;
    const d = await api('visitors', '&offset=0&kind=' + kind);
    if (d.denied || kind !== visitorsKind) return;     // switched tabs meanwhile
    vCounts = { people: d.people || 0, bots: d.bots || 0 };
    const fresh = new Set(d.visitors.map((v) => v.id));
    visitorsList = uniq(d.visitors.concat(visitorsList.slice(d.visitors.length).filter((v) => !fresh.has(v.id))));
    visitorsTotal = d.total; visitorsAt = Date.now();
    if (openVisitor) loadTrail(openVisitor, true);
    renderVisitors();
  } catch (e) { /* keep what is shown; the next tick tries again */ } finally { refreshing = false; }
}

async function loadTrail(id, quiet) {
  if (!quiet) trails.set(id, 'loading');
  try {
    const d = await api('trail', '&id=' + encodeURIComponent(id));
    if (!d.denied) trails.set(id, d.trail || []);
  } catch (e) { if (!quiet) trails.set(id, 'error'); }
  if (openVisitor === id) renderVisitors();
}

// pages viewed, newest first, split into visits; a page's time is until the next page
function trailHtml(v) {
  const tr = trails.get(v.id);
  if (!tr || tr === 'loading') return '<p class="adm-dim">Loading pages…</p>';
  if (tr === 'error') return '<p class="adm-dim">Could not load the pages.</p>';
  if (!tr.length) return '<p class="adm-dim">No pages recorded yet.</p>';
  const online = Date.now() - v.last < LIVE;
  const visits = [];
  tr.slice().reverse().forEach((x, i, all) => {                 // oldest first, to group into visits
    const prev = all[i - 1];
    if (!visits.length || x.n || (prev && x.t - prev.t > 30 * 60 * 1000)) visits.push([]);
    visits[visits.length - 1].push(x);
  });
  return visits.reverse().map((views, vi) => {
    // reloads of the same page in a row are one line: "×4"
    const pages = [];
    views.forEach((x) => {
      const last = pages[pages.length - 1];
      if (last && last.p === x.p) { last.count++; last.end = x.t; } else pages.push({ ...x, count: 1, end: x.t });
    });
    const items = pages.map((x, i) => {
      const next = pages[i + 1];
      const stay = next ? dur((next.t - x.t) / 1000) : vi === 0 && online ? 'now' : '';
      const span = x.count > 1 && clock(x.end) !== clock(x.t) ? clock(x.t) + '–' + clock(x.end) : clock(x.t);
      return '<li><span class="adm-tr-t">' + esc(span) + '</span>'
        + '<span class="adm-tr-p"><b>' + esc(x.ti || x.p) + '</b>' + (x.ti ? '<code>' + esc(x.p) + '</code>' : '')
        + (x.count > 1 ? '<span class="adm-tr-n" title="Opened or reloaded ' + x.count + ' times in a row">×' + x.count + '</span>' : '') + '</span>'
        + '<span class="adm-tr-d">' + (stay === 'now' ? '<span class="adm-live">on this page</span>' : esc(stay)) + '</span></li>';
    }).reverse().join('');                                       // newest first inside a visit too
    return '<div class="adm-tr-v"><div class="adm-tr-h">Visit · ' + esc(when(views[0].t)) + ' · ' + plural(pages.length, 'page')
      + (views.length > pages.length ? ', ' + plural(views.length, 'page view') : '') + '</div><ol class="adm-tr">' + items + '</ol></div>';
  }).join('');
}

function visitorDetail(v) {
  const row = (k, val) => (val ? '<div><dt>' + k + '</dt><dd>' + val + '</dd></div>' : '');
  return '<tr class="adm-vd"><td colspan="8"><dl>'
    + row('Visitor id', '<code>' + esc(v.id) + '</code>')
    + row('IP address', v.ip ? esc(v.ip) : v.cc ? '<span class="adm-dim">not stored (privacy law in ' + esc(country(v.cc)) + ')</span>' : '')
    + row('Location', esc(place(v)))
    + row('Device', esc([v.device, v.os, v.browser].filter(Boolean).join(' · ')))
    + row('Screen', esc(v.scr)) + row('Language', esc(v.lang)) + row('Time zone', esc(v.tz))
    + row('First seen', esc(when(v.first))) + row('Last seen', esc(when(v.last)))
    + row('Came from', v.ref ? esc(v.ref) : 'Direct or unknown')
    + row('First page', esc(v.landing)) + row('Last page', esc(v.path))
    + '</dl><div class="adm-trail"><h4>Pages viewed <span class="adm-dim">newest first</span></h4>' + trailHtml(v) + '</div>'
    + '<div class="adm-vd-acts"><button type="button" class="adm-btn ghost danger" data-forget="' + esc(v.id) + '">Delete this visitor</button></div></td></tr>';
}

function renderVisitors() {
  const q = (($('#adm-v-q') || {}).value || '').trim().toLowerCase();
  const list = q ? visitorsList.filter((v) => [v.id, v.ip, v.city, v.region, country(v.cc), v.cc, v.browser, v.os, v.device, v.ref].join(' ').toLowerCase().includes(q)) : visitorsList;
  const rows = list.map((v) => '<tr class="adm-vr' + (openVisitor === v.id ? ' open' : '') + '" data-id="' + esc(v.id) + '" tabindex="0">'
    + '<td>' + (Date.now() - v.last < LIVE ? '<span class="adm-live">Online now</span>' : esc(ago(v.last))) + '</td>'
    + '<td class="adm-loc">' + flag(v.cc) + esc(v.city || country(v.cc)) + (v.id === myId ? ' <span class="adm-you">You</span>' : '') + '</td>'
    + '<td class="adm-ip">' + (v.ip ? esc(v.ip) : '<span class="adm-dim">–</span>') + '</td>'
    + '<td class="n">' + num(v.visits) + '</td><td class="n">' + dur(v.seconds) + '</td><td class="n">' + num(v.pages) + '</td>'
    + '<td>' + esc([v.device, v.browser].filter(Boolean).join(' · ')) + '</td>'
    + '<td class="adm-ref">' + (v.ref ? esc(v.ref.replace(/^https?:\/\/(www\.)?/, '')) : '<span class="adm-dim">Direct</span>') + '</td></tr>'
    + (openVisitor === v.id ? visitorDetail(v) : '')).join('');
  const prev = $('#adm-v-q');
  const hadFocus = prev && document.activeElement === prev, caret = prev ? prev.selectionStart : 0;
  const sx = ($('#adm-visitors .adm-tscroll') || {}).scrollLeft || 0;   // keep a sideways-scrolled table in place
  const online = visitorsList.filter((v) => Date.now() - v.last < LIVE).length;
  const tab = (k, label) => '<button type="button" class="adm-vtab' + (visitorsKind === k ? ' on' : '') + '" data-vkind="' + k + '" aria-pressed="' + (visitorsKind === k) + '">'
    + label + ' <span>' + num(vCounts[k]) + '</span></button>';
  $('#adm-visitors').innerHTML = '<div class="adm-card adm-vcard"><div class="adm-vtabs" role="group" aria-label="Show">' + tab('people', 'Visitors') + tab('bots', 'Likely bots') + '</div>'
    + '<div class="adm-card-h"><h3>' + (visitorsKind === 'bots' ? plural(visitorsTotal, 'likely bot') : plural(visitorsTotal, 'visitor')) + ' <span class="adm-dim">last 12 months'
    + (online ? ' · ' + num(online) + ' online now' : '') + '</span></h3>'
    + '<input id="adm-v-q" class="adm-search" type="search" placeholder="Search IP, place, browser…" autocomplete="off" value="' + esc(q) + '" /></div>'
    + (list.length ? '<div class="adm-tscroll"><table class="adm-vt"><thead><tr><th>Last seen</th><th>Location</th><th>IP address</th><th class="n">Visits</th><th class="n">Time</th><th class="n">Pages</th><th>Device</th><th>Came from</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="adm-dim">' + (q ? 'No visitors match.' : visitorsKind === 'bots' ? 'No likely bots.' : 'No visitors yet.') + '</p>')
    + (visitorsKind === 'bots' ? '<p class="adm-note">Likely bots loaded a page but never showed a sign of a person: no mouse, keys, scroll or touch, no time with the page in view. Uptime checks and scrapers look like this.</p>' : '')
    + (visitorsMore && !q ? '<div class="adm-more"><button type="button" class="adm-link" id="adm-v-more">Load more</button></div>' : '')
    + '<p class="adm-note">Updates every 30 seconds' + (visitorsAt ? ' (last ' + esc(new Date(visitorsAt).toLocaleTimeString('en-GB')) + ')' : '') + '. Click a row for details and the pages viewed. IP addresses and cities are not stored for visitors in the EEA, the UK and Switzerland. Records are deleted a year after the last visit.</p></div>';
  if (hadFocus) { const el = $('#adm-v-q'); el.focus(); el.setSelectionRange(caret, caret); }
  if (sx) { const sc = $('#adm-visitors .adm-tscroll'); if (sc) sc.scrollLeft = sx; }
}

/* ---- Security ---- */
const REASON = {
  'no-token': 'No sign-in', 'bad-token': 'Invalid or expired token', 'not-admin': 'Not on the admin list', locked: 'Locked out (20 tries)',
};
async function loadSecurity() {
  const box = $('#adm-security');
  if (!box.innerHTML) box.innerHTML = '<div class="adm-card adm-msg">Loading…</div>';
  try {
    const d = await api('security');
    if (d.denied) return;
    const rows = d.log.map((x) => '<tr><td>' + esc(when(x.t)) + '</td>'
      + '<td class="adm-loc">' + flag(x.cc) + esc(x.city || country(x.cc)) + '</td>'
      + '<td class="adm-ip">' + esc(x.ip) + '</td>'
      + '<td><span class="adm-reason r-' + esc(x.reason) + '">' + esc(REASON[x.reason] || x.reason) + '</span></td>'
      + '<td>' + (x.email ? esc(x.email) : '<span class="adm-dim">–</span>') + '</td>'
      + '<td title="' + esc(x.ua) + '">' + esc([x.browser, x.os].filter(Boolean).join(' · ')) + '</td></tr>').join('');
    box.innerHTML = '<div class="adm-tiles">' + tile('Refused, last 24 hours', num(d.day), 'requests without admin access')
      + tile('Refused, last 30 days', num(d.month), num(d.ips) + (d.ips === 1 ? ' IP address' : ' IP addresses')) + '</div>'
      + '<div class="adm-card adm-vcard"><h3>Refused requests <span class="adm-dim">newest first</span></h3>'
      + (rows ? '<div class="adm-tscroll"><table class="adm-vt"><thead><tr><th>When</th><th>Location</th><th>IP address</th><th>Reason</th><th>Account</th><th>Browser</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="adm-dim">Nobody has tried. Quiet is good.</p>')
      + '<p class="adm-note">Refused callers see a message saying the attempt was logged. Updates every 30 seconds while open.</p></div>';
  } catch (e) {
    box.innerHTML = '<div class="adm-card adm-msg">Could not load the security log.</div>';
  }
}

/* ---- sign-in ---- */
function renderUser() {
  userEl.innerHTML = user
    ? '<span class="adm-who" title="' + esc(user.email) + '">' + esc(user.email) + '</span><button type="button" class="adm-link" id="adm-signout">Sign out</button>'
    : '<span class="adm-who">Local preview</span>';
}

async function boot() {
  // local development: the server answers without a sign-in
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    try { const d = await api('stats'); if (!d.denied) { renderUser(); return enter(); } } catch (e) { /* fall through */ }
  }
  let cfg;
  try { cfg = await (await fetch('/api/firebase-config')).json(); } catch (e) { cfg = null; }
  if (!cfg || !cfg.configured) {
    message('Admin sign-in is not set up yet. It uses the same Firebase project as the feedback board: see <code>docs/FEEDBACK_BOARD_SETUP.md</code>.');
    return;
  }
  const [appM, authM] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]);
  A = authM;
  auth = A.getAuth(appM.getApps().length ? appM.getApp() : appM.initializeApp(cfg.config));
  A.onAuthStateChanged(auth, (u) => {
    user = u;
    renderUser();
    if (u) { message('Loading…'); enter(); }
    else message('<h3>Admin sign-in</h3><p class="adm-dim">Use the Google account on the admin list.</p><button type="button" class="adm-btn" id="adm-signin">Sign in with Google</button>');
  });
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, tr.adm-vr');
  if (!t) return;
  if (t.id === 'adm-signin') {
    try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); }
    catch (err) { if (err.code !== 'auth/popup-closed-by-user') alert('Sign-in failed: ' + (err.code || err.message)); }
  } else if (t.id === 'adm-signout') { if (A) await A.signOut(auth); }
  else if (t.id === 'adm-retry') enter();
  else if (t.id === 'adm-v-retry') loadVisitors(0);
  else if (t.dataset.forget) forgetVisitor(t.dataset.forget, t);
  else if (t.id === 'adm-v-more') { t.disabled = true; loadVisitors(visitorsList.length); }
  else if (t.closest('[data-vkind]')) {
    const k = t.closest('[data-vkind]').dataset.vkind;
    if (k !== visitorsKind) { visitorsKind = k; visitorsList = []; openVisitor = null; loadVisitors(0); }
  }
  else if (t.classList.contains('adm-vr')) {
    openVisitor = openVisitor === t.dataset.id ? null : t.dataset.id;
    if (openVisitor) loadTrail(openVisitor, trails.has(openVisitor) && trails.get(openVisitor) !== 'error');
    renderVisitors();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('adm-vr')) e.target.click();
});
document.addEventListener('input', (e) => { if (e.target.id === 'adm-v-q') renderVisitors(); });
// hide the chart tooltip whenever the pointer is not on a bar (also covers re-renders)
document.addEventListener('pointermove', (e) => { if (!tipEl.hidden && !e.target.closest('.adm-bar')) tipEl.hidden = true; }, { passive: true });

/* ---- collapsible left panel (remembered in this browser) ---- */
const layout = $('#adm-layout'), collapseBtn = $('#adm-collapse');
function setCollapsed(on) {
  layout.classList.toggle('collapsed', on);
  collapseBtn.setAttribute('aria-expanded', String(!on));
  collapseBtn.setAttribute('aria-label', on ? 'Expand the panel' : 'Collapse the panel');
  collapseBtn.title = collapseBtn.getAttribute('aria-label');
  try { localStorage.setItem('grsms-adm-side', on ? 'collapsed' : 'open'); } catch (e) { /* private mode */ }
}
try { setCollapsed(localStorage.getItem('grsms-adm-side') === 'collapsed'); } catch (e) { setCollapsed(false); }
collapseBtn.addEventListener('click', () => setCollapsed(!layout.classList.contains('collapsed')));

// capture: the page may scroll an inner element rather than the window
document.addEventListener('scroll', () => { tipEl.hidden = true; }, { passive: true, capture: true });

boot();
