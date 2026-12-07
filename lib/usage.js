'use strict';
/*
 * Visitor analytics for the admin dashboard. Served through api/pages.js
 * (?t=usage) so it doesn't add a serverless function.
 *
 *   POST /api/usage   heartbeat from usage.js in the browser
 *        { id, s, n, h, p, r, l, sc, tz }
 *        id  random visitor id kept in the browser
 *        s   seconds of active use since the last beat
 *        n   1 when this beat starts a new visit (30+ minutes since the last activity)
 *        h   1 on a page load, which also sends:
 *            p page path, r referring site, l language, sc screen size, tz time zone
 *   GET  /api/usage?view=stats              dashboard totals         } admins only:
 *   GET  /api/usage?view=visitors&offset=N  visitor list, newest first } Firebase ID token
 *
 * The server adds the IP address, the approximate location Vercel derives from
 * it (country, region, city) and the browser, OS and device from the user agent.
 * For visitors in the EEA, the UK and Switzerland only the country is kept: no
 * IP address and no city. Browsers sending Global Privacy Control or Do Not
 * Track send nothing at all (usage.js checks before sending).
 *
 * Upstash keys (prefix gr:use:):
 *   t:<day>   hash  visitor -> seconds that day          } kept 1 year,
 *   m:<day>   hash  visits / pv (page views) / nv (new)  } anonymous totals
 *   cc:<day>  hash  country -> visits                    }
 *   live      zset  visitor -> last beat ("active now")
 *   idx       zset  visitor -> last seen                 } visitor records,
 *   secs / visits / pages / first   hash visitor -> n    } deleted 1 year
 *   info      hash  visitor -> JSON (IP, location, device, language, ...)  } after the last visit
 *   trail:<visitor>  list  the last 100 pages viewed, newest first: JSON { t, p, ti, n }
 * Off Vercel the same commands run against memory, so local testing never
 * touches the real database.
 *
 * Admin data (stats, visitors, trails, security log) needs a Firebase ID token
 * from a Google sign-in with a verified email on the admins/ allow-list,
 * checked for revocation. Every refused request is logged (gr:sec:log, kept 90
 * days, shown in the dashboard's Security view), and an IP refused 20 times in
 * an hour is locked out until the hour ends.
 */
const store = require('./store');

const P = 'gr:use:';
const KEEP_DAYS = 366 * 86400;                 // daily totals (seconds, for EXPIRE)
const KEEP_VISITOR = 365 * 864e5;              // visitor records (ms)
const MAX_BEAT = 330;                          // a beat covers at most ~5 minutes
const LIVE_WINDOW = 6 * 60 * 1000;             // "active now"
const PAGE = 100;                              // visitors per page of the list
const SCAN = 5000;                             // newest visitors sorted into people and bots
const TRAIL = 100;                             // pages remembered per visitor
const SEC = 'gr:sec:';                         // security log and lockout counters
const MAX_FAILS = 20;                          // refused admin requests per IP per hour before a lockout
const KEEP_SEC = 90 * 86400;

// What a refused caller reads. Honest: the attempt really is logged (see above).
const NOPE = {
  'no-token': 'Well, well, well. This door is for admins, and you did not even bring a key. '
    + 'This attempt has been written down: your IP address, the time and your browser. '
    + 'Getting into computer systems without permission is illegal in most countries, and also a bit rude. '
    + 'The live earthquake map is free, public and far more exciting: https://globalrisk.site',
  'bad-token': 'Interesting key. It does not fit. Forged, expired or borrowed, the server checks every signature and this one failed. '
    + 'Your IP address, the time and your browser are now in our log, right next to the other people who tried this. '
    + 'Unauthorized access is illegal in most places. Have you considered a hobby? Volcano watching is lovely.',
  'not-admin': 'You signed in, which was the easy part. Unfortunately this account is not on the admin list, and no amount of refreshing will add it. '
    + 'The attempt has been logged with your account, IP address, time and browser. '
    + 'If you believe you should be here, ask the site owner. If you do not, this is your sign to close the tab.',
  locked: 'Whoa, slow down. That is a lot of knocking on a door that is not going to open. '
    + 'This IP address is locked out for the rest of the hour, and every knock is in the log. '
    + 'Use the time to reflect, hydrate, or watch the live map like everyone else.',
};
const ID = /^[a-z0-9]{12,32}$/;
// crawlers, link previews, monitors and automated (headless) browsers
const BOT = new RegExp(['bot', 'crawl', 'spider', 'slurp', 'facebookexternalhit', 'preview', 'headless', 'lighthouse', 'pagespeed',
  'gtmetrix', 'puppeteer', 'playwright', 'selenium', 'webdriver', 'phantomjs', 'electron', 'python', 'curl', 'wget', 'httpclient',
  'okhttp', 'go-http', 'axios', 'node-fetch', 'undici', 'java/', 'uptime', 'pingdom', 'monitor', 'scanner', 'semrush', 'ahrefs',
  'whatsapp', 'telegram', 'discord', 'slack', 'skype', 'embedly', 'vercel', 'cfnetwork'].join('|'), 'i');
// GDPR / UK GDPR / Swiss FADP: no IP address or city without consent
const EU = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' '));
const day = (t) => new Date(t).toISOString().slice(0, 10);
const LOCAL = !process.env.VERCEL;

/* ---- storage: Upstash in production, a tiny in-memory Redis locally ---- */
const mem = new Map();
function memCmd([op, key, ...a]) {
  const get = (type) => { if (!mem.has(key)) mem.set(key, type === 'z' ? new Map() : type === 'h' ? new Map() : { v: 0 }); return mem.get(key); };
  switch (op) {
    case 'HINCRBY': { const h = get('h'); h.set(a[0], (Number(h.get(a[0])) || 0) + Number(a[1])); return h.get(a[0]); }
    case 'HSET': { const h = get('h'); for (let i = 0; i < a.length; i += 2) h.set(a[i], String(a[i + 1])); return 1; }
    case 'HSETNX': { const h = get('h'); if (h.has(a[0])) return 0; h.set(a[0], String(a[1])); return 1; }
    case 'HGET': { const h = mem.get(key); return h && h.has(a[0]) ? String(h.get(a[0])) : null; }
    case 'HMGET': { const h = mem.get(key); return a.map((f) => (h && h.has(f) ? String(h.get(f)) : null)); }
    case 'HGETALL': { const h = mem.get(key); return h ? [...h].flatMap(([k, v]) => [k, String(v)]) : []; }
    case 'HDEL': { const h = mem.get(key); let n = 0; if (h) for (const f of a) n += h.delete(f) ? 1 : 0; return n; }
    case 'INCR': { const c = get('c'); return ++c.v; }
    case 'GET': { const c = mem.get(key); return c ? String(c.v) : null; }
    case 'EXPIRE': return 1;
    case 'LPUSH': { if (!Array.isArray(mem.get(key))) mem.set(key, []); const l = mem.get(key); l.unshift(...a.reverse()); return l.length; }
    case 'LTRIM': { const l = mem.get(key); if (l) mem.set(key, l.slice(Number(a[0]), Number(a[1]) + 1)); return 'OK'; }
    case 'LRANGE': { const l = mem.get(key); return Array.isArray(l) ? l.slice(Number(a[0]), Number(a[1]) + 1) : []; }
    case 'DEL': { let n = 0; for (const k of [key, ...a]) n += mem.delete(k) ? 1 : 0; return n; }
    case 'ZADD': { const z = get('z'); z.set(a[1], Number(a[0])); return 1; }
    case 'ZCARD': { const z = mem.get(key); return z ? z.size : 0; }
    case 'ZREM': { const z = mem.get(key); let n = 0; if (z) for (const m of a) n += z.delete(m) ? 1 : 0; return n; }
    case 'ZREMRANGEBYSCORE': { const z = mem.get(key); let n = 0; if (z) for (const [m, s] of z) if (s >= Number(a[0]) && s <= Number(a[1])) { z.delete(m); n++; } return n; }
    case 'ZRANGEBYSCORE': { const z = mem.get(key); const lo = a[0] === '-inf' ? -Infinity : Number(a[0]), hi = Number(a[1]); return z ? [...z].filter(([, s]) => s >= lo && s <= hi).sort((x, y) => x[1] - y[1]).map(([m]) => m).slice(0, Number(a[4]) || Infinity) : []; }
    case 'ZREVRANGE': { const z = mem.get(key); const all = z ? [...z].sort((x, y) => y[1] - x[1]).slice(Number(a[0]), Number(a[1]) + 1) : []; return all.flatMap(([m, s]) => [m, String(s)]); }
  }
  throw new Error('memCmd: ' + op);
}
async function run(cmds) {
  if (!cmds.length) return [];
  if (LOCAL || !store.configured()) return cmds.map(memCmd);
  return store.pipeline(cmds);
}

/* ---- who is calling ---- */
function header(req, k) { const v = req.headers && req.headers[k]; return Array.isArray(v) ? v[0] : v || ''; }
function client(req) {
  const ip = (header(req, 'x-forwarded-for').split(',')[0] || header(req, 'x-real-ip') || (req.socket && req.socket.remoteAddress) || '').trim().replace(/^::ffff:/, '');
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const cc = header(req, 'x-vercel-ip-country').toUpperCase().slice(0, 2);
  const eu = EU.has(cc);
  return {
    ip: eu ? '' : ip.slice(0, 64), cc, eu,
    region: eu ? '' : dec(header(req, 'x-vercel-ip-country-region')).slice(0, 40),
    city: eu ? '' : dec(header(req, 'x-vercel-ip-city')).slice(0, 60),
    ...device(header(req, 'user-agent')),
  };
}
function device(ua) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Version\/.*Safari\//.test(ua) ? 'Safari' : 'Other';
  const os = /Windows NT/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /CrOS/.test(ua) ? 'ChromeOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const kind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet' : /Mobi|iPhone|iPod/.test(ua) ? 'Mobile' : 'Desktop';
  return { browser, os, device: kind, bot: BOT.test(ua) };
}
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);

/* ---- heartbeat ---- */
async function beat(req, b, now) {
  const id = String(b.id || '');
  const s = Math.min(MAX_BEAT, Math.max(0, Math.round(Number(b.s) || 0)));
  if (!ID.test(id) || (!s && !b.h) || b.auto) return;     // auto: the browser says it is automated
  const c = client(req);
  if (c.bot) return;
  const d = day(now), cmds = [];
  if (b.h) {
    // first sighting? (decides "new visitor"); and the stored record, to keep first-visit fields
    const [isNew, old] = await run([['HSETNX', P + 'first', id, now], ['HGET', P + 'info', id]]);
    let prev = {}; try { prev = old ? JSON.parse(old) : {}; } catch (e) { prev = {}; }
    const path = clip(b.p, 200) || '/';
    const ref = clip(b.r, 300);
    // a request without location headers keeps the last known place (never for the EEA/UK/CH)
    const same = !c.cc || c.cc === prev.cc, keep = (k) => c[k] || (!c.eu && same ? prev[k] || '' : '');
    const info = {
      ip: keep('ip'), cc: c.cc || prev.cc || '', region: keep('region'), city: keep('city'), browser: c.browser, os: c.os, device: c.device,
      lang: clip(b.l, 20), scr: /^\d{2,5}x\d{2,5}$/.test(b.sc || '') ? b.sc : '', tz: clip(b.tz, 60),
      path, landing: prev.landing || path, ref: prev.ref || ref,
      e: b.e || prev.e ? 1 : 0,                  // e: the page saw a person (mouse, keys, scroll, touch or time in view)
    };
    const step = { t: now, p: path, ti: clip(b.ti, 120) };
    if (b.n || isNew) step.n = 1;                // the first page of a visit
    cmds.push(['LPUSH', P + 'trail:' + id, JSON.stringify(step)], ['LTRIM', P + 'trail:' + id, 0, TRAIL - 1], ['EXPIRE', P + 'trail:' + id, KEEP_DAYS]);
    cmds.push(['HSET', P + 'info', id, JSON.stringify(info)], ['HINCRBY', P + 'pages', id, 1],
      ['HINCRBY', P + 'm:' + d, 'pv', 1], ['EXPIRE', P + 'm:' + d, KEEP_DAYS]);
    if (b.n || isNew) {
      cmds.push(['HINCRBY', P + 'visits', id, 1], ['HINCRBY', P + 'm:' + d, 'visits', 1],
        ['HINCRBY', P + 'cc:' + d, c.cc || '??', 1], ['EXPIRE', P + 'cc:' + d, KEEP_DAYS], ['EXPIRE', P + 't:' + d, KEEP_DAYS]);
    }
    if (isNew) cmds.push(['HINCRBY', P + 'm:' + d, 'nv', 1]);
  }
  if (s) cmds.push(['HINCRBY', P + 't:' + d, id, s], ['HINCRBY', P + 'secs', id, s], ['ZADD', P + 'live', now, id]);
  cmds.push(['ZADD', P + 'idx', now, id]);
  await run(cmds);
}

/* ---- who may read ---- */
// Local development: the dashboard works without signing in, but only for a
// request made on this machine straight to the dev server (not through a proxy,
// which would make every visitor look local).
function localBypass(req) {
  if (!LOCAL || process.env.VERCEL_ENV || process.env.NODE_ENV === 'production') return false;
  if (header(req, 'x-forwarded-for') || header(req, 'x-real-ip') || header(req, 'forwarded')) return false;
  const host = header(req, 'host').replace(/:\d+$/, '');
  return /^(::1|127\.|::ffff:127\.)/.test((req.socket && req.socket.remoteAddress) || '') && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host);
}

// → { ok: true } or { ok: false, reason, email? }
async function checkAdmin(req) {
  if (localBypass(req)) return { ok: true };
  const m = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(header(req, 'authorization'));
  if (!m) return { ok: false, reason: 'no-token' };
  const fb = require('./firebase');
  if (!fb.configured()) return { ok: false, reason: 'bad-token' };
  let u;
  try { u = await fb.auth().verifyIdToken(m[1], true); }   // true: a revoked session is refused too
  catch (e) { return { ok: false, reason: 'bad-token' }; }
  const email = clip(u.email, 200);
  if (!email || !u.email_verified || (u.firebase && u.firebase.sign_in_provider !== 'google.com')) return { ok: false, reason: 'not-admin', email };
  try {
    if ((await fb.firestore().doc('admins/' + email).get()).exists) return { ok: true };
  } catch (e) { return { ok: false, reason: 'bad-token', email }; }
  return { ok: false, reason: 'not-admin', email };
}

const ipOf = (req) => (header(req, 'x-forwarded-for').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown').slice(0, 64);
const failKey = (req, now) => SEC + 'fail:' + ipOf(req) + ':' + Math.floor(now / 3600e3);

async function lockedOut(req, now) {
  const [n] = await run([['GET', failKey(req, now)]]);
  return Number(n) >= MAX_FAILS;
}

// count the refusal toward a lockout, and log it (at most MAX_FAILS entries per IP an hour)
async function refused(req, now, why, view) {
  const k = failKey(req, now);
  const [n] = await run([['INCR', k], ['EXPIRE', k, 3700]]);
  if (n > MAX_FAILS) return;
  const c = client(req), ua = header(req, 'user-agent');
  const entry = {
    t: now, ip: ipOf(req), cc: c.cc, city: c.city || c.region || '', reason: n === MAX_FAILS ? 'locked' : why.reason,
    email: why.email || undefined, view: clip(view, 20), browser: c.browser, os: c.os, ua: clip(ua, 200),
  };
  await run([['LPUSH', SEC + 'log', JSON.stringify(entry)], ['LTRIM', SEC + 'log', 0, 499], ['EXPIRE', SEC + 'log', KEEP_SEC]]);
}

async function securityLog(now) {
  const [rows] = await run([['LRANGE', SEC + 'log', 0, 499]]);
  const log = (rows || []).map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean);
  const since = (ms) => log.filter((x) => now - x.t < ms);
  const month = since(30 * 86400e3);
  return { log: log.slice(0, 200), day: since(86400e3).length, month: month.length, ips: new Set(month.map((x) => x.ip)).size, generated: new Date(now).toISOString() };
}

/* ---- dashboard totals ---- */
const hash = (flat) => { const o = {}; for (let i = 0; flat && i + 1 < flat.length; i += 2) o[flat[i]] = Number(flat[i + 1]) || 0; return o; };
const parse = (s) => { try { return s ? JSON.parse(s) : {}; } catch (e) { return {}; } };
const BUCKETS = [[60, 'Under 1 min'], [300, '1–5 min'], [900, '5–15 min'], [3600, '15–60 min'], [Infinity, 'Over 1 hour']];

function summarise(days) {
  const per = new Map(), cc = new Map();
  let seconds = 0, visits = 0, pageviews = 0, newVisitors = 0;
  for (const x of days) {
    visits += x.m.visits || 0; pageviews += x.m.pv || 0; newVisitors += x.m.nv || 0;
    for (const [id, s] of Object.entries(x.t)) { seconds += s; per.set(id, (per.get(id) || 0) + s); }
    for (const [k, n] of Object.entries(x.cc)) cc.set(k, (cc.get(k) || 0) + n);
  }
  const visitors = per.size;
  const buckets = BUCKETS.map(([, label]) => ({ label, visitors: 0 }));
  for (const s of per.values()) buckets[BUCKETS.findIndex(([max]) => s < max)].visitors++;
  return {
    seconds, visitors, visits, pageviews, newVisitors, avg: visitors ? Math.round(seconds / visitors) : 0, buckets,
    countries: [...cc].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([code, n]) => ({ cc: code, visits: n })),
    top: [...per].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, s]) => ({ id, seconds: s })),
  };
}

async function stats(now) {
  const list = [];
  for (let i = 29; i >= 0; i--) list.push(day(now - i * 864e5));
  const cmds = [];
  for (const d of list) cmds.push(['HGETALL', P + 't:' + d], ['HGETALL', P + 'm:' + d], ['HGETALL', P + 'cc:' + d]);
  cmds.push(['ZREMRANGEBYSCORE', P + 'live', 0, now - LIVE_WINDOW], ['ZCARD', P + 'live'], ['ZCARD', P + 'idx']);
  const r = await run(cmds);
  const days = list.map((d, i) => ({ d, t: hash(r[i * 3]), m: hash(r[i * 3 + 1]), cc: hash(r[i * 3 + 2]) }));
  const month = summarise(days);
  // where the top visitors are from
  if (month.top.length) {
    const [infos] = await run([['HMGET', P + 'info', ...month.top.map((x) => x.id)]]);
    month.top.forEach((x, i) => { const v = parse(infos[i]); Object.assign(x, { cc: v.cc || '', city: v.city || '', device: v.device || '' }); });
  }
  return {
    live: Number(r[r.length - 2]) || 0, known: Number(r[r.length - 1]) || 0,
    daily: days.map((x) => ({ day: x.d, seconds: Object.values(x.t).reduce((a, b) => a + b, 0), visitors: Object.keys(x.t).length, visits: x.m.visits || 0, pageviews: x.m.pv || 0, newVisitors: x.m.nv || 0 })),
    today: summarise(days.slice(-1)), week: summarise(days.slice(-7)), month,
    local: LOCAL, timezone: 'UTC', generated: new Date(now).toISOString(),
  };
}

/* ---- visitor list ---- */
async function visitors(offset, now, kind) {
  if (!offset) {
    // retention: forget visitors not seen for a year
    const [old] = await run([['ZRANGEBYSCORE', P + 'idx', '-inf', now - KEEP_VISITOR, 'LIMIT', 0, 500]]);
    if (old && old.length) {
      await run(['secs', 'visits', 'pages', 'first', 'info'].map((k) => ['HDEL', P + k, ...old])
        .concat([['ZREM', P + 'idx', ...old], ['DEL', ...old.map((id) => P + 'trail:' + id)]]));
    }
  }
  // split people from likely bots: a bot never showed a sign of a person on the
  // page and never had any time in use (scripted loads that leave at once)
  const [flat] = await run([['ZREVRANGE', P + 'idx', 0, SCAN - 1, 'WITHSCORES']]);
  const all = [];
  for (let i = 0; flat && i + 1 < flat.length; i += 2) all.push({ id: flat[i], last: Number(flat[i + 1]) });
  if (!all.length) return { visitors: [], total: 0, people: 0, bots: 0, offset, kind };
  const allIds = all.map((v) => v.id);
  const [secsAll, infoAll] = await run([['HMGET', P + 'secs', ...allIds], ['HMGET', P + 'info', ...allIds]]);
  all.forEach((v, i) => { v.seconds = Number(secsAll[i]) || 0; v.info = parse(infoAll[i]); v.bot = !v.info.e && !v.seconds; });
  const people = all.filter((v) => !v.bot), bots = all.filter((v) => v.bot);
  const pick = kind === 'bots' ? bots : people;
  const page = pick.slice(offset, offset + PAGE);
  const ids = page.map((v) => v.id);
  const [vis, pages, first] = ids.length ? await run(['visits', 'pages', 'first'].map((k) => ['HMGET', P + k, ...ids])) : [[], [], []];
  return {
    total: pick.length, people: people.length, bots: bots.length, offset, kind, more: offset + ids.length < pick.length,
    visitors: page.map((v, i) => ({
      id: v.id, last: v.last, first: Number(first[i]) || null,
      seconds: v.seconds, visits: Number(vis[i]) || 0, pages: Number(pages[i]) || 0, bot: v.bot,
      ...v.info,
    })),
  };
}

// Delete everything stored about one visitor (an admin action, e.g. for a
// removal request or a bot that slipped through). Daily totals keep their sums.
async function forget(id, now) {
  if (!ID.test(id)) return false;
  const cmds = ['secs', 'visits', 'pages', 'first', 'info'].map((k) => ['HDEL', P + k, id]);
  cmds.push(['ZREM', P + 'idx', id], ['ZREM', P + 'live', id], ['DEL', P + 'trail:' + id]);
  for (let i = 0; i < 367; i++) cmds.push(['HDEL', P + 't:' + day(now - i * 864e5), id]);
  await run(cmds);
  return true;
}

// the pages one visitor viewed, newest first
async function trail(id) {
  if (!ID.test(id)) return { trail: [] };
  const [rows] = await run([['LRANGE', P + 'trail:' + id, 0, TRAIL - 1]]);
  return { trail: (rows || []).map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean) };
}

function readBody(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') { try { return JSON.parse(b); } catch (e) { return {}; } }
  return b;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const now = Date.now(), q = req.query || {};
  try {
    if (req.method === 'POST') {
      const b = readBody(req);
      if (b.action === 'forget') {
        if (await lockedOut(req, now)) return res.status(429).json({ error: 'Locked out', reason: 'locked', message: NOPE.locked });
        const who = await checkAdmin(req);
        if (!who.ok) { await refused(req, now, who, 'forget'); return res.status(403).json({ error: 'Admins only', reason: who.reason, message: NOPE[who.reason] || NOPE['no-token'], logged: true }); }
        return res.status(200).json({ ok: await forget(String(b.id || ''), now) });
      }
      await beat(req, b, now);
      return res.status(204).end();
    }
    if (['stats', 'visitors', 'trail', 'security'].includes(q.view)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (await lockedOut(req, now)) {
        res.setHeader('Retry-After', String(3600 - Math.floor((now / 1000) % 3600)));
        return res.status(429).json({ error: 'Locked out', reason: 'locked', message: NOPE.locked });
      }
      const who = await checkAdmin(req);
      if (!who.ok) {
        await refused(req, now, who, q.view);
        res.setHeader('X-Nice-Try', 'logged');
        return res.status(403).json({ error: 'Admins only', reason: who.reason, message: NOPE[who.reason] || NOPE['no-token'], logged: true });
      }
      if (q.view === 'stats') return res.status(200).json(await stats(now));
      if (q.view === 'security') return res.status(200).json(await securityLog(now));
      if (q.view === 'trail') return res.status(200).json(await trail(String(q.id || '')));
      return res.status(200).json(await visitors(Math.max(0, parseInt(q.offset, 10) || 0), now, q.kind === 'bots' ? 'bots' : 'people'));
    }
    return res.status(400).json({ error: 'unknown request' });
  } catch (e) {
    return res.status(503).json({ error: 'Usage data unavailable' });
  }
};
