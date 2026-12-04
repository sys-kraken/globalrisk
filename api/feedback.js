'use strict';
/*
 * Visitor feedback: bug reports, feature ideas and general comments.
 *
 *   POST /api/feedback  { type, message, email?, page?, viewport?, website?,
 *                         attachments?: [{ name, data: 'data:image/webp;base64,…' }] }
 *        → { ok: true }                      stored
 *        → { ok: false, error, fallback }    storage not configured / rejected
 *   GET  /api/feedback?key=<INGEST_SECRET>              → latest 200 entries (owner only)
 *   GET  /api/feedback?key=<INGEST_SECRET>&att=<id>:<n> → that attachment as an image
 *
 * With Firebase configured (lib/firebase.js) every report becomes a public
 * ticket on /feedback. Without it, entries go to the Redis list wm:feedback
 * (newest first, capped at 2000) as before.
 * Attachments are images only (PNG, JPEG, WebP, GIF), at most 3 per report and
 * 700 KB each; the browser shrinks screenshots before upload. Each one is kept
 * under its own key, wm:fb:att:<id>:<n>, and expires after 90 days.
 * `website` is a honeypot field hidden from people; bots that fill it are
 * answered "ok" and dropped. Each IP may send 6 reports an hour.
 */
const crypto = require('crypto');
const store = require('../lib/store');
const fb = require('../lib/firebase');

const TYPES = new Set(['bug', 'feature', 'feedback']);
const MAX_MSG = 3000;
const PER_HOUR = 6;
const KEEP = 2000;
const CONTACT = 'hello@globalrisk.site';
const MAX_ATT = 3;
const MAX_ATT_BYTES = 700 * 1024;   // Firestore docs cap at 1 MiB; base64 adds a third
const ATT_TTL = 90 * 24 * 3600;     // seconds
const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

// Trust the file's own bytes, not the data: URL label.
function sniff(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  return null;
}

// → { list: [{ name, kind, bytes, b64 }] } or { error }
function parseAttachments(raw) {
  if (raw == null) return { list: [] };
  if (!Array.isArray(raw)) return { error: 'Attachments were not understood.' };
  if (raw.length > MAX_ATT) return { error: 'Please attach at most ' + MAX_ATT + ' images.' };
  const list = [];
  for (const a of raw) {
    const m = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(String((a && a.data) || ''));
    if (!m) return { error: 'Only image attachments (PNG, JPEG, WebP or GIF) are accepted.' };
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > MAX_ATT_BYTES) return { error: 'One of the images is too large (700 KB max after resizing).' };
    const kind = sniff(buf);
    if (!kind) return { error: 'Only image attachments (PNG, JPEG, WebP or GIF) are accepted.' };
    list.push({ name: clip(a.name, 120).replace(/[\\/]/g, '_') || 'image', kind, bytes: buf.length, b64: buf.toString('base64') });
  }
  return { list };
}

function readBody(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') { try { return JSON.parse(b); } catch { return {}; } }
  return b;
}
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

function clientIp(req) {
  const xf = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return xf || (req.socket && req.socket.remoteAddress) || 'unknown';
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const secret = process.env.INGEST_SECRET;
    const key = (req.query && req.query.key) || req.headers['x-ingest-key'];
    if (!secret || key !== secret) return res.status(401).json({ ok: false, error: 'unauthorized' });
    if (!store.configured()) return res.status(503).json({ ok: false, error: 'storage not configured' });
    const att = req.query && req.query.att;
    if (att) {
      if (!/^[0-9a-f]{12}:[0-9]$/.test(att)) return res.status(400).json({ ok: false, error: 'bad attachment id' });
      const v = await store.cmd(['GET', 'wm:fb:att:' + att]);
      if (!v) return res.status(404).json({ ok: false, error: 'attachment expired or missing' });
      const sep = v.indexOf(',');
      const kind = v.slice(0, sep), buf = Buffer.from(v.slice(sep + 1), 'base64');
      res.setHeader('Content-Type', MIME[kind] || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.statusCode = 200;
      return res.end(buf);
    }
    const rows = await store.cmd(['LRANGE', 'wm:feedback', 0, 199]);
    const items = (rows || []).map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
    return res.status(200).json({ ok: true, count: items.length, items });
  }

  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method not allowed' });

  const b = readBody(req);
  if (b.website) return res.status(200).json({ ok: true });            // honeypot

  const type = TYPES.has(b.type) ? b.type : 'feedback';
  const message = clip(b.message, MAX_MSG);
  const email = clip(b.email, 200);
  if (message.length < 10) return res.status(400).json({ ok: false, error: 'Please write at least a sentence (10+ characters).' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'That email address does not look right.' });
  const atts = parseAttachments(b.attachments);
  if (atts.error) return res.status(400).json({ ok: false, error: atts.error });

  const useFirebase = fb.configured();
  if (!useFirebase && !store.configured()) {
    return res.status(503).json({ ok: false, fallback: CONTACT, error: 'Feedback storage is not set up yet.' });
  }

  // Rate limit by a hash of the IP, so raw addresses are never stored.
  const ipHash = crypto.createHash('sha256').update(clientIp(req) + (process.env.INGEST_SECRET || '')).digest('hex').slice(0, 16);
  const rlKey = 'wm:fb:rl:' + ipHash + ':' + Math.floor(Date.now() / 3600e3);
  try {
    if (store.configured()) {
      const [count] = await store.pipeline([['INCR', rlKey], ['EXPIRE', rlKey, 3700]]);
      if (count > PER_HOUR) return res.status(429).json({ ok: false, error: 'Thanks, that is plenty for now. Please try again in an hour.' });
    }

    const page = clip(b.page, 300) || undefined;
    const viewport = clip(b.viewport, 40) || undefined;
    const ua = clip(req.headers && req.headers['user-agent'], 300) || undefined;

    // Public board: the ticket text, type and screenshots are public under a
    // random name; email, page, screen size and browser stay admin-only.
    if (useFirebase) {
      const firstLine = message.split(/\r?\n/).find((l) => l.trim()) || message;
      const title = firstLine.length > 90 ? firstLine.slice(0, 87).trimEnd() + '…' : firstLine;
      const files = atts.list.map((a) => ({ name: a.name, type: MIME[a.kind], data: 'data:' + MIME[a.kind] + ';base64,' + a.b64 }));
      const priv = { from: ipHash };
      if (email) priv.email = email;
      if (page) priv.page = page;
      if (viewport) priv.viewport = viewport;
      if (ua) priv.ua = ua;
      const t = await fb.createTicket({ type, title, message }, priv, files);
      return res.status(200).json({ ok: true, id: t.id, num: t.num, url: '/feedback#t-' + t.id });
    }

    const entry = {
      id: crypto.randomBytes(6).toString('hex'),
      at: new Date().toISOString(),
      type, message,
      email: email || undefined,
      page, viewport, ua,
      from: ipHash,
    };
    const cmds = [];
    if (atts.list.length) {
      entry.attachments = atts.list.map((a, i) => ({
        name: a.name, type: MIME[a.kind], bytes: a.bytes,
        url: '/api/feedback?att=' + entry.id + ':' + i + '&key=',   // append your INGEST_SECRET
      }));
      atts.list.forEach((a, i) => cmds.push(['SET', 'wm:fb:att:' + entry.id + ':' + i, a.kind + ',' + a.b64, 'EX', ATT_TTL]));
    }
    cmds.push(['LPUSH', 'wm:feedback', JSON.stringify(entry)], ['LTRIM', 'wm:feedback', 0, KEEP - 1]);
    await store.pipeline(cmds);
    return res.status(200).json({ ok: true, id: entry.id });
  } catch (e) {
    console.error('feedback:', e.message);
    return res.status(500).json({ ok: false, fallback: CONTACT, error: 'Could not save your message right now.' });
  }
};
