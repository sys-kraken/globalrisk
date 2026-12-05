'use strict';
/*
 * ACLED (Armed Conflict Location & Event Data) as the conflict layer's main
 * source: researcher-coded events, not an open wiki. Used when ACLED_USERNAME
 * and ACLED_PASSWORD are set (the ACLED account's email and password; set them
 * in .env.local and in Vercel's environment variables, never in the repo).
 *
 * Pulls the last 30 days of political violence (battles, explosions/remote
 * violence, violence against civilians) and aggregates it per country:
 * events, fatalities and the most active armed groups. Only these totals are
 * served, not ACLED's event rows, and every view credits ACLED.
 *
 * Cross-border lines come from the events themselves: a state's military
 * acting in another country, or two states' militaries fighting each other.
 */

const BASE = 'https://acleddata.com';
const UA = 'GRSMS/1.0 (live risk map; conflict layer)';
const DAYS = 30;
const PAGE = 5000;

let token = null;   // { access, expires }

async function getToken() {
  if (token && Date.now() < token.expires - 60000) return token.access;
  const user = process.env.ACLED_USERNAME, pass = process.env.ACLED_PASSWORD;
  if (!user || !pass) throw Object.assign(new Error('ACLED is not configured'), { code: 'unconfigured' });
  const body = new URLSearchParams({ username: user, password: pass, grant_type: 'password', client_id: 'acled', scope: 'authenticated' });
  const r = await fetch(BASE + '/oauth/token', {
    method: 'POST', body, signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Accept: 'application/json' },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error('ACLED sign-in failed (' + r.status + ')'), { code: 'auth' });
  token = { access: j.access_token, expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return token.access;
}

async function read(params) {
  const access = await getToken();
  const r = await fetch(BASE + '/api/acled/read?' + params, {
    headers: { Authorization: 'Bearer ' + access, 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(45000),
  });
  if (r.status === 401) token = null;
  if (!r.ok) throw Object.assign(new Error('ACLED read failed (' + r.status + ')'), { code: 'read' });
  const j = await r.json();
  if (j && j.success === false) throw Object.assign(new Error('ACLED: ' + String(j.error && (j.error.message || j.error) || 'error').slice(0, 120)), { code: 'read' });
  return (j && j.data) || [];
}

const ymd = (d) => d.toISOString().slice(0, 10);
const MIL = /^Military Forces of (.+?)(?:\s*\([^)]*\))*$/;

// fatalities in 30 days, scaled from the yearly bands Wikipedia and UCDP use
function levelFor(deaths, events) {
  if (deaths >= 800) return 'major';       // ≈ 10,000 a year
  if (deaths >= 80) return 'minor';        // ≈ 1,000 a year
  if (deaths >= 8) return 'conflict';      // ≈ 100 a year
  return events >= 5 || deaths > 0 ? 'skirmish' : null;
}

async function build(toCC, wiki) {
  const to = new Date(), from = new Date(Date.now() - DAYS * 864e5);
  const base = new URLSearchParams({
    _format: 'json',
    event_date: ymd(from) + '|' + ymd(to), event_date_where: 'BETWEEN',
    fields: 'event_date|country|event_type|actor1|actor2|fatalities',
    limit: String(PAGE),
  }).toString() + '&event_type=Battles:OR:event_type=Explosions/Remote%20violence:OR:event_type=Violence%20against%20civilians';
  const rows = [];
  for (let page = 1; page <= 12; page++) {
    const part = await read(base + '&page=' + page);
    rows.push(...part);
    if (part.length < PAGE) break;
  }
  if (!rows.length) throw Object.assign(new Error('ACLED returned no events for the last ' + DAYS + ' days'), { code: 'empty' });
  const newest = rows.reduce((m, r) => (r.event_date > m ? r.event_date : m), '');
  // accounts on a delayed-access tier only see older data; don't present that as current
  if (Date.now() - Date.parse(newest) > 21 * 864e5) throw Object.assign(new Error('ACLED data on this account ends ' + newest), { code: 'lagged' });

  const byCC = new Map(), pairs = new Map();
  const bump = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  for (const r of rows) {
    const cc = toCC(r.country);
    if (!cc) continue;
    const f = Number(r.fatalities) || 0;
    let c = byCC.get(cc);
    if (!c) { c = { cc, events: 0, deaths: 0, types: new Map(), actors: new Map() }; byCC.set(cc, c); }
    c.events++; c.deaths += f; bump(c.types, r.event_type, 1);
    for (const a of [r.actor1, r.actor2]) if (a && !/^(Civilians|Protesters|Rioters)\b/.test(a)) bump(c.actors, a, 1);
    // cross-border: a state military in someone else's country, or two state militaries
    const m1 = MIL.exec(r.actor1 || ''), m2 = MIL.exec(r.actor2 || '');
    const s1 = m1 && toCC(m1[1]), s2 = m2 && toCC(m2[1]);
    const link = (a, b) => {
      if (!a || !b || a === b) return;
      const k = [a, b].sort().join('-');
      const p = pairs.get(k) || { a, b, events: 0, deaths: 0 };
      p.events++; p.deaths += f; pairs.set(k, p);
    };
    if (s1 && s2) link(s1, s2);
    else { link(s1, cc); link(s2, cc); }
  }

  const year = to.getUTCFullYear();
  const wikiFor = (cc) => wiki && wiki.conflicts.find((w) => w.countries[0] === cc);
  const conflicts = [];
  for (const c of byCC.values()) {
    const level = levelFor(c.deaths, c.events);
    if (!level) continue;
    const w = wikiFor(c.cc);
    const top = [...c.actors.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([a]) => a);
    const linked = [...pairs.values()].filter((p) => (p.a === c.cc || p.b === c.cc) && p.events >= 3);
    conflicts.push({
      name: w ? w.name : 'Armed violence in ' + c.cc,
      level, countries: [c.cc, ...new Set(linked.map((p) => (p.a === c.cc ? p.b : p.a)))],
      deaths: c.deaths, events: c.events,
      types: Object.fromEntries(c.types), actors: top,
      pairs: [], start: w ? w.start : null,
      url: w ? w.url : BASE + '/conflict-index/',
    });
  }
  // each pair goes on the side with more deaths, at that pair's own intensity
  for (const p of pairs.values()) {
    if (p.events < 3) continue;
    const home = conflicts.filter((c) => c.countries[0] === p.a || c.countries[0] === p.b).sort((x, y) => y.deaths - x.deaths)[0];
    if (!home) continue;
    const wp = wiki && wiki.conflicts.flatMap((w) => w.pairs).find((q) => [q.a, q.b].sort().join() === [p.a, p.b].sort().join());
    home.pairs.push({
      a: p.a, b: p.b, events: p.events, deaths: p.deaths, level: levelFor(p.deaths, p.events),
      title: wp ? wp.title : 'Cross-border armed activity',
      url: wp ? wp.url : BASE + '/',
    });
  }
  const rank = { major: 0, minor: 1, conflict: 2, skirmish: 3 };
  conflicts.sort((a, b) => rank[a.level] - rank[b.level] || b.deaths - a.deaths);
  return {
    conflicts, year, period: 'in the last ' + DAYS + ' days', newest,
    updated: new Date().toISOString(), fetched: new Date().toISOString(),
    source: { name: 'ACLED', url: BASE, license: 'ACLED terms of use; totals only' },
  };
}

module.exports = { build };
