'use strict';
/*
 * PAGASA tropical cyclone wind signals for the Philippines.
 *
 * PAGASA publishes each Tropical Cyclone Bulletin (TCB) as a PDF. The PAGASA
 * Parser project (pagasa.chlod.net, Apache-2.0, not affiliated with PAGASA)
 * lists those PDFs and turns them into data: the storm, its position, and the
 * provinces and towns under each Tropical Cyclone Wind Signal (1 to 5). Its own
 * parser needs Java, which Vercel doesn't have, so we call its public API.
 *
 * To keep the load on that volunteer service low, only the newest bulletin of
 * the most recent storms is parsed. PAGASA names a season's storms in
 * alphabetical order, so those are the last names alphabetically, plus the
 * first ones in case a new season has started. Parsed bulletins never change,
 * so each file is parsed once and kept.
 */

const API = 'https://pagasa.chlod.net/api/v1';
const UA = { 'User-Agent': 'GRSMS/1.0 (live risk map; PAGASA wind signals)', Accept: 'application/json' };
const parsed = new Map();   // file -> parsed bulletin

async function getJSON(url, ms) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms || 30000) });
  if (!r.ok) throw new Error('pagasa parser ' + r.status);
  const j = await r.json();
  if (j.error) throw new Error('pagasa parser: ' + String(j.message || j.error).slice(0, 120));
  return j;
}

async function parse(file) {
  if (parsed.has(file)) return parsed.get(file);
  // the API function may run 30 s in all (vercel.json), list call included
  const j = await getJSON(API + '/bulletin/parse/' + encodeURIComponent(file), 20000);
  const b = j.bulletin || j;
  parsed.set(file, b);
  return b;
}

const REGIONS = ['Luzon', 'Visayas', 'Mindanao'];
// The parser reads text out of the PDF, which sometimes drops spaces ("SantaAna",
// "thenorthern") or carries over the end of the previous item ("Batanes,the...").
const DIR = /(?:(?:north|south)?(?:east|west)ern|northern|southern|central|extreme|mainland|coastal)/i;
function cleanPortion(part, term) {
  const s = String(part || '').replace(/\b(the|of)(?=(?:north|south|east|west|central|extreme|mainland|coastal))/gi, '$1 ');
  const m = s.match(new RegExp(DIR.source + '(?:[\\s,]+(?:and\\s+)?' + DIR.source + ')*', 'i'));
  const words = m ? m[0] : s.replace(/^.*\b(?:the|of)\s+/i, '').trim();
  return words ? words + ' ' + (term || 'portion') : null;
}
// split "SantaAna" but keep "MacArthur" and "McKinley"
const cleanTown = (t) => String(t)
  .replace(/([a-z])(?=[A-Z])/g, (m, c, i, s) => (c === 'c' && /(^|[\s-])Ma?$/.test(s.slice(0, i)) ? c : c + ' '))
  .replace(/\s+/g, ' ').trim();
function shape(b, file, link) {
  const signals = [];
  for (let lv = 5; lv >= 1; lv--) {
    const s = b.signals && b.signals[lv];
    if (!s || !s.areas) continue;
    const areas = [];
    for (const [k, list] of Object.entries(s.areas)) {
      for (const a of list || []) {
        const inc = a.includes || null;
        areas.push({
          name: a.name, part: !!a.part, region: REGIONS[+k] || '',
          portion: inc && inc.part ? cleanPortion(inc.part, inc.term) : null,
          towns: inc && Array.isArray(inc.objects) ? inc.objects.map(cleanTown) : [],
          islands: (a.islands || []).map((i) => i.name.replace(/ Island$/, '')),
        });
      }
    }
    if (areas.length) signals.push({ level: lv, areas });
  }
  const info = b.info || {}, cy = b.cyclone || {};
  return {
    file, pdf: info.url || link,
    title: info.title || '', number: info.count, final: !!info.final,
    issued: info.issued || null, expires: info.expires || null,
    summary: (info.summary || '').replace(/\s+/g, ' ').trim(),
    name: cy.name || '', intl: cy.internationalName || '', category: cy.category || '',
    center: cy.center && isFinite(cy.center.lat) ? { lat: cy.center.lat, lon: cy.center.lon } : null,
    movement: cy.movement || '',
    signals,
  };
}

async function build(opts) {
  // local testing only: ?file=TCB#10_francisco.pdf shows a past bulletin as if current
  if (opts && opts.file && !process.env.VERCEL) {
    if (!/^TCB#\d+F?_[a-z]+\.pdf$/i.test(opts.file)) throw new Error('bad file name');
    return { bulletins: [shape(await parse(opts.file), opts.file)], test: true, fetched: new Date().toISOString(), source: SOURCE };
  }
  const list = (await getJSON(API + '/bulletin/list', 8000)).bulletins || [];
  const latest = new Map();
  for (const b of list) {
    const cur = latest.get(b.name);
    if (!cur || b.count > cur.count || (b.count === cur.count && /F_/.test(b.file))) latest.set(b.name, b);
  }
  const names = [...latest.keys()].sort();
  const pick = [...new Set([...names.slice(-3), ...names.slice(0, 2)])];
  // parsed side by side, so a cold start stays well inside the time limit
  const out = [];
  await Promise.all(pick.map(async (n) => {
    const b = latest.get(n);
    try {
      const p = await parse(b.file);
      const issued = p.info && Date.parse(p.info.issued);
      // current = PAGASA still tracks it, and the bulletin is from the last two days
      if (p.active && issued && Date.now() - issued < 2 * 864e5) out.push(shape(p, b.file, b.link));
    } catch (e) { /* one bad PDF shouldn't hide the others */ }
  }));
  out.sort((a, b) => Date.parse(b.issued) - Date.parse(a.issued));
  return { bulletins: out, checked: pick, fetched: new Date().toISOString(), source: SOURCE };
}
const SOURCE = { name: 'PAGASA via PAGASA Parser', url: 'https://www.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin', parser: 'https://pagasa.chlod.net' };

module.exports = { build };
