'use strict';
/*
 * Ongoing armed conflicts, parsed from Wikipedia's "List of ongoing armed
 * conflicts" (CC BY-SA 4.0), which editors keep current from ACLED, UCDP and
 * news reports. Served through api/infra?k=conflicts and cached for a few hours,
 * so the map follows the page without anyone editing a list by hand.
 *
 * Each table row is one conflict. Its section gives the intensity (combat
 * deaths in the current or previous year), its last column this year's deaths,
 * its location column the countries involved (the first is the main theatre).
 * Sub-conflict titles of the form "A–B conflict/war/..." where both A and B are
 * countries give the cross-border pairs drawn as lines.
 */

const PAGE = 'List_of_ongoing_armed_conflicts';
const API = 'https://en.wikipedia.org/w/api.php';
const UA = { 'User-Agent': 'GRSMS/1.0 (live risk map; conflict layer)', Accept: 'application/json' };

const LEVELS = [
  ['Major wars', 'major'],          // 10,000+ deaths
  ['Minor wars', 'minor'],          // 1,000–9,999
  ['Conflicts', 'conflict'],        // 100–999
  ['Skirmishes', 'skirmish'],       // under 100
];

/* ---- country names → ISO 3166 alpha-2 ---- */
let NAME_TO_CC = null;
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, '').replace(/^the\s+/, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
function nameMap() {
  if (NAME_TO_CC) return NAME_TO_CC;
  NAME_TO_CC = new Map();
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  // retired and non-country codes that ICU still names (DY = Benin, HV = Burkina Faso, FX = France...)
  const SKIP = new Set(['AN', 'BU', 'CS', 'DD', 'DY', 'EU', 'EZ', 'FX', 'HV', 'NH', 'QO', 'RH', 'TP', 'UN', 'VD', 'XA', 'XB', 'YD', 'YU', 'ZR', 'ZZ']);
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const cc = String.fromCharCode(a, b);
    if (SKIP.has(cc)) continue;
    let n; try { n = dn.of(cc); } catch (e) { continue; }
    if (n && n !== cc) NAME_TO_CC.set(norm(n), cc);
  }
  const alias = {
    'palestine': 'PS', 'state of palestine': 'PS', 'gaza': 'PS', 'gaza strip': 'PS', 'west bank': 'PS',
    'democratic republic of the congo': 'CD', 'dr congo': 'CD', 'republic of the congo': 'CG',
    'ivory coast': 'CI', 'cote d ivoire': 'CI', 'myanmar': 'MM', 'burma': 'MM', 'somaliland': 'SO', 'puntland': 'SO',
    'sahrawi republic': 'EH', 'western sahara': 'EH', 'gambia': 'GM', 'czech republic': 'CZ', 'east timor': 'TL',
    'north korea': 'KP', 'south korea': 'KR', 'taiwan': 'TW', 'kosovo': 'XK', 'turkey': 'TR', 'turkiye': 'TR',
    'russia': 'RU', 'syria': 'SY', 'iran': 'IR', 'laos': 'LA', 'vietnam': 'VN', 'united states': 'US',
    'united kingdom': 'GB', 'cape verde': 'CV', 'eswatini': 'SZ', 'swaziland': 'SZ', 'bolivia': 'BO',
    'venezuela': 'VE', 'tanzania': 'TZ', 'moldova': 'MD', 'brunei': 'BN', 'micronesia': 'FM',
    'south sudan': 'SS', 'central african republic': 'CF', 'north macedonia': 'MK', 'transnistria': 'MD',
    'democratic republic of congo': 'CD', 'republic of congo': 'CG', 'eswatini': 'SZ', 'bosnia and herzegovina': 'BA',
    'abkhazia': 'GE', 'south ossetia': 'GE', 'nagorno karabakh': 'AZ', 'kurdistan region': 'IQ',
  };
  for (const [k, v] of Object.entries(alias)) NAME_TO_CC.set(k, v);
  return NAME_TO_CC;
}
const toCC = (name) => nameMap().get(norm(name)) || null;

// "A–B ..." article titles: the parts that name a country (or, for a few armed
// movements, the country they fight from); anything else (Kurdish, Islamic
// State, Fatah) is not a country and the pair is skipped.
const PREFIX = {
  russo: 'RU', sino: 'CN', indo: 'IN', ukrainian: 'UA', israeli: 'IL', iranian: 'IR', lebanese: 'LB',
  palestinian: 'PS', syrian: 'SY', iraqi: 'IQ', ethiopian: 'ET', eritrean: 'ER', somali: 'SO', sudanese: 'SD',
  'saudi arabian': 'SA', yemeni: 'YE', afghan: 'AF', pakistani: 'PK', indian: 'IN', chinese: 'CN', thai: 'TH',
  cambodian: 'KH', armenian: 'AM', azerbaijani: 'AZ', georgian: 'GE', turkish: 'TR', egyptian: 'EG',
  libyan: 'LY', chadian: 'TD', rwandan: 'RW', congolese: 'CD', burundian: 'BI', ugandan: 'UG', kenyan: 'KE',
  venezuelan: 'VE', colombian: 'CO', ecuadorian: 'EC', mexican: 'MX', american: 'US', tajik: 'TJ', kyrgyz: 'KG',
  houthi: 'YE', hezbollah: 'LB', hamas: 'PS',
};
function sideCC(part) {
  const p = norm(part.replace(/^\d{4}\s+/, ''));
  return PREFIX[p] || toCC(p);
}
function pairFromTitle(title) {
  const t = title.replace(/\s*\((disambiguation|\d{4}.*?)\)\s*$/i, '').replace(/^\d{4}(–\d{4})?\s+/, '');
  // "Russo-Ukrainian war" uses a hyphen; most use an en dash
  const m = t.match(/^(.+?)(?:–|-)(.+?)\s+(war|wars|conflict|conflicts|border|clashes|skirmishes|crisis|dispute|proxy|ceasefire|relations|insurgency|incidents)\b/i)
    || t.match(/^(Russo|Sino|Indo)-([A-Z][a-z]+)\b/);
  if (!m) return null;
  const a = sideCC(m[1]), b = sideCC(m[2]);
  if (!a || !b || a === b) return null;
  return [a, b];
}

/* ---- HTML helpers ---- */
const decode = (s) => String(s)
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const text = (h) => decode(String(h).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<sup[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const firstNumber = (h) => { const m = text(h).replace(/\[.*?\]/g, '').match(/\d[\d,]*/); return m ? +m[0].replace(/,/g, '') : null; };

async function getJSON(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error('wikipedia ' + r.status);
  return r.json();
}

async function buildWikipedia() {
  const [parsed, rev] = await Promise.all([
    getJSON(API + '?action=parse&page=' + PAGE + '&prop=text&format=json&formatversion=2'),
    getJSON(API + '?action=query&prop=revisions&rvprop=timestamp|ids&titles=' + PAGE + '&format=json&formatversion=2').catch(() => null),
  ]);
  const html = (parsed.parse && parsed.parse.text) || '';
  const heads = [...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map((m) => ({ at: m.index, t: text(m[1]) }));
  const conflicts = [];
  let year = null;
  for (const [label, level] of LEVELS) {
    const hi = heads.findIndex((h) => h.t.startsWith(label));
    if (hi < 0) continue;
    const end = heads[hi + 1] ? heads[hi + 1].at : html.length;
    const t0 = html.indexOf('<table', heads[hi].at);
    if (t0 < 0 || t0 > end) continue;
    const table = html.slice(t0, html.indexOf('</table>', t0));
    const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    const head = rows.shift() || '';
    const years = [...text(head).matchAll(/(20\d\d) fatalities/g)].map((m) => +m[1]);
    if (years.length) year = Math.max(year || 0, ...years);
    for (const r of rows) {
      const cells = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
      if (cells.length < 4) continue;
      const confCell = cells[1].replace(/<style[\s\S]*?<\/style>/g, '');
      const li = confCell.match(/<li>([\s\S]*?)(?:<ul>|<\/li>)/);
      const clean = (h) => text(h).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      const a0 = confCell.match(/<a [^>]*>([\s\S]*?)<\/a>/);
      const name = (li && clean(li[1])) || (a0 && clean(a0[1])) || clean(confCell) || 'Armed conflict';
      const firstLink = confCell.match(/href="\/wiki\/([^"#]+)"/);
      const countries = [];
      for (const m of cells[3].matchAll(/<a [^>]*title="([^"]+)"[^>]*>([^<]*)<\/a>/g)) {
        const cc = toCC(decode(m[2] || m[1])) || toCC(decode(m[1]));
        if (cc && !countries.includes(cc)) countries.push(cc);
      }
      if (!countries.length) for (const part of text(cells[3]).split(/\s{2,}|,/)) { const cc = toCC(part); if (cc && !countries.includes(cc)) countries.push(cc); }
      const pairs = [];
      for (const m of confCell.matchAll(/<a [^>]*href="\/wiki\/([^"#]+)"[^>]*title="([^"]+)"/g)) {
        const p = pairFromTitle(decode(m[2]));
        if (p && !pairs.some((q) => (q.a === p[0] && q.b === p[1]) || (q.a === p[1] && q.b === p[0]))) pairs.push({ a: p[0], b: p[1], title: decode(m[2]), url: 'https://en.wikipedia.org/wiki/' + m[1] });
      }
      const n = cells.length;
      conflicts.push({
        name, level, countries, pairs,
        start: (text(cells[0]).match(/\d{4}/) || [null])[0],
        deaths: firstNumber(cells[n - 1]), deathsPrev: n >= 7 ? firstNumber(cells[n - 2]) : null,
        url: firstLink ? 'https://en.wikipedia.org/wiki/' + firstLink[1] : 'https://en.wikipedia.org/wiki/' + PAGE,
      });
    }
  }
  if (conflicts.length < 10) throw new Error('page layout changed: ' + conflicts.length + ' rows');
  const page = rev && rev.query && rev.query.pages && rev.query.pages[0];
  const r0 = page && page.revisions && page.revisions[0];
  return {
    conflicts, year, period: year ? 'in ' + year : 'this year',
    updated: r0 ? r0.timestamp : null,
    fetched: new Date().toISOString(),
    source: { name: 'Wikipedia: List of ongoing armed conflicts', url: 'https://en.wikipedia.org/wiki/' + PAGE, license: 'CC BY-SA 4.0' },
  };
}

// ACLED first when an account is configured; Wikipedia otherwise, or when
// ACLED fails. Wikipedia also lends ACLED its conflict names.
async function build() {
  const wiki = await buildWikipedia().catch((e) => ({ error: e }));
  if (process.env.ACLED_USERNAME && process.env.ACLED_PASSWORD) {
    try {
      const d = await require('./acled').build(toCC, wiki.error ? null : wiki);
      for (const c of d.conflicts) if (/^Armed violence in [A-Z]{2}$/.test(c.name)) c.name = 'Armed violence in ' + regionLabel(c.countries[0]);
      d.status = 'acled';
      return d;
    } catch (e) {
      if (wiki.error) throw e;
      wiki.status = 'wikipedia (ACLED unavailable: ' + e.message + ')';
      return wiki;
    }
  }
  if (wiki.error) throw wiki.error;
  wiki.status = 'wikipedia';
  return wiki;
}
let regionNames = null;
function regionLabel(cc) {
  regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
  const nice = { CD: 'DR Congo', CG: 'Congo', PS: 'Palestine', MM: 'Myanmar' };
  try { return nice[cc] || regionNames.of(cc); } catch (e) { return cc; }
}

module.exports = { build, toCC };
