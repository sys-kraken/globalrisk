'use strict';
/*
 * Visitor feedback: bug reports, feature ideas and general comments.
 *
 *   POST /api/feedback  { type, message, email?, page?, viewport?, website?,
 *                         attachments?: [{ name, data: 'data:image/webp;base64,…' }] }
 *        → { ok: true }                      stored
 *        → { ok: false, error, fallback }    storage not configured / rejected
 *   POST /api/feedback  { action: 'comment', ticket, body, parent?, key, website?, attachments? }
 *        → { ok: true, comment }             a visitor's public comment or reply
 *   POST /api/feedback  { action: 'edit-comment', ticket, comment, body, key }
 *   POST /api/feedback  { action: 'delete-comment', ticket, comment, key }
 *        → { ok: true, ... }                 only for the browser that wrote the comment
 *   POST /api/feedback  { action: 'react', ticket, comment, emoji, key }
 *        → { ok: true, reactions, tag }      adds the reaction, or removes it if already there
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
 * answered "ok" and dropped. Each IP may send 6 reports and 20 comments an hour.
 * `key` is a random secret the browser keeps (localStorage). Its hash, the
 * public "tag", gives a visitor the same random name on their ticket and
 * their comments, so the board can mark the reporter's replies.
 */
const crypto = require('crypto');
const store = require('../lib/store');
const fb = require('../lib/firebase');

const TYPES = new Set(['bug', 'feature', 'feedback']);
const MAX_MSG = 3000;
const PER_HOUR = 6;
const COMMENTS_PER_HOUR = 20;
const REACTIONS_PER_HOUR = 120;
const MAX_COMMENT = 2000;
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

// the browser's secret key → a public tag, or '' without a usable key
function tagFor(key) {
  if (!/^[a-z0-9]{16,64}$/.test(String(key || ''))) return '';
  return crypto.createHash('sha256').update('fbkey:' + key + (process.env.INGEST_SECRET || '')).digest('hex').slice(0, 12);
}
const ipHashOf = (req) => crypto.createHash('sha256').update(clientIp(req) + (process.env.INGEST_SECRET || '')).digest('hex').slice(0, 16);

async function limited(prefix, req, max) {
  if (!store.configured()) return false;
  const k = prefix + ipHashOf(req) + ':' + Math.floor(Date.now() / 3600e3);
  const [count] = await store.pipeline([['INCR', k], ['EXPIRE', k, 3700]]);
  return count > max;
}

async function comment(req, res, b) {
  if (b.website) return res.status(200).json({ ok: true });            // honeypot
  if (!fb.configured()) return res.status(503).json({ ok: false, error: 'Comments are not set up yet.' });
  const ticket = String(b.ticket || ''), parent = b.parent ? String(b.parent) : '';
  if (!/^[A-Za-z0-9]{10,40}$/.test(ticket) || (parent && !/^[A-Za-z0-9]{10,40}$/.test(parent))) {
    return res.status(400).json({ ok: false, error: 'That ticket was not found.' });
  }
  const body = clip(b.body, MAX_COMMENT + 1);
  const atts = parseAttachments(b.attachments);
  if (atts.error) return res.status(400).json({ ok: false, error: atts.error });
  if (body.length < 2 && !atts.list.length) return res.status(400).json({ ok: false, error: 'Please write a comment or attach an image first.' });
  if (body.length > MAX_COMMENT) return res.status(400).json({ ok: false, error: 'Please keep comments under ' + MAX_COMMENT + ' characters.' });
  const tag = tagFor(b.key);
  if (!tag) return res.status(400).json({ ok: false, error: 'Your browser blocked the storage comments need. Please allow site data and try again.' });
  try {
    if (await limited('wm:fb:crl:', req, COMMENTS_PER_HOUR)) {
      return res.status(429).json({ ok: false, error: 'That is a lot of comments. Please try again in an hour.' });
    }
    const files = atts.list.map((a) => ({ name: a.name, type: MIME[a.kind], data: 'data:' + MIME[a.kind] + ';base64,' + a.b64 }));
    const c = await fb.addComment(ticket, { body, parent, tag, name: fb.nameFor(tag), files });
    if (!c) return res.status(404).json({ ok: false, error: 'That ticket or comment no longer exists.' });
    return res.status(200).json({ ok: true, comment: c });
  } catch (e) {
    console.error('feedback comment:', e.message);
    return res.status(500).json({ ok: false, error: 'Could not post your comment right now.' });
  }
}

// a visitor editing or deleting their own comment (matched by the browser's key)
async function ownComment(req, res, b) {
  if (!fb.configured()) return res.status(503).json({ ok: false, error: 'Comments are not set up yet.' });
  const ticket = String(b.ticket || ''), cid = String(b.comment || '');
  if (!/^[A-Za-z0-9]{10,40}$/.test(ticket) || !/^[A-Za-z0-9]{10,40}$/.test(cid)) return res.status(400).json({ ok: false, error: 'That comment was not found.' });
  const tag = tagFor(b.key);
  if (!tag) return res.status(403).json({ ok: false, error: 'You can only change comments made in this browser.' });
  let body = '';
  if (b.action === 'edit-comment') {
    body = clip(b.body, MAX_COMMENT + 1);
    if (body.length < 2) return res.status(400).json({ ok: false, error: 'Please write a comment first.' });
    if (body.length > MAX_COMMENT) return res.status(400).json({ ok: false, error: 'Please keep comments under ' + MAX_COMMENT + ' characters.' });
  }
  try {
    if (await limited('wm:fb:crl:', req, COMMENTS_PER_HOUR)) return res.status(429).json({ ok: false, error: 'That is a lot of changes. Please try again in an hour.' });
    const r = b.action === 'edit-comment' ? await fb.editOwnComment(ticket, cid, tag, body) : await fb.deleteOwnComment(ticket, cid, tag);
    if (r === null) return res.status(404).json({ ok: false, error: 'That comment no longer exists.' });
    if (r === false) return res.status(403).json({ ok: false, error: 'You can only change comments made in this browser.' });
    return res.status(200).json({ ok: true, ...r });
  } catch (e) {
    console.error('feedback own comment:', e.message);
    return res.status(500).json({ ok: false, error: 'Could not save that right now.' });
  }
}

async function react(req, res, b) {
  if (!fb.configured()) return res.status(503).json({ ok: false, error: 'Reactions are not set up yet.' });
  const ticket = String(b.ticket || ''), cid = String(b.comment || ''), emoji = String(b.emoji || '');
  if (!/^[A-Za-z0-9]{10,40}$/.test(ticket) || !/^[A-Za-z0-9]{10,40}$/.test(cid) || !fb.REACTIONS.includes(emoji)) {
    return res.status(400).json({ ok: false, error: 'That reaction was not understood.' });
  }
  const tag = tagFor(b.key);
  if (!tag) return res.status(400).json({ ok: false, error: 'Your browser blocked the storage reactions need.' });
  try {
    if (await limited('wm:fb:xrl:', req, REACTIONS_PER_HOUR)) return res.status(429).json({ ok: false, error: 'Too many reactions. Please try again later.' });
    const reactions = await fb.react(ticket, cid, emoji, tag);
    if (!reactions) return res.status(404).json({ ok: false, error: 'That comment no longer exists.' });
    return res.status(200).json({ ok: true, reactions, tag });
  } catch (e) {
    console.error('feedback react:', e.message);
    return res.status(500).json({ ok: false, error: 'Could not save your reaction right now.' });
  }
}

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
  if (b.action === 'comment') return comment(req, res, b);
  if (b.action === 'react') return react(req, res, b);
  if (b.action === 'edit-comment' || b.action === 'delete-comment') return ownComment(req, res, b);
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
  const ipHash = ipHashOf(req);
  try {
    if (await limited('wm:fb:rl:', req, PER_HOUR)) {
      return res.status(429).json({ ok: false, error: 'Thanks, that is plenty for now. Please try again in an hour.' });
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
      const pub = { type, title, message };
      const tag = tagFor(b.key);
      if (tag) { pub.tag = tag; pub.name = fb.nameFor(tag); }
      const t = await fb.createTicket(pub, priv, files);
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
