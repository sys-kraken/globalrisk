'use strict';
/*
 * Visitor feedback: bug reports, feature ideas and general comments.
 *
 *   POST /api/feedback  { type, message, email?, page?, viewport?, website? }
 *        → { ok: true }                      stored
 *        → { ok: false, error, fallback }    storage not configured / rejected
 *   GET  /api/feedback?key=<INGEST_SECRET>   → latest 200 entries (owner only)
 *
 * Entries go to the Redis list wm:feedback (newest first, capped at 2000).
 * `website` is a honeypot field hidden from people; bots that fill it are
 * answered "ok" and dropped. Each IP may send 6 reports an hour.
 */
const crypto = require('crypto');
const store = require('../lib/store');

const TYPES = new Set(['bug', 'feature', 'feedback']);
const MAX_MSG = 3000;
const PER_HOUR = 6;
const KEEP = 2000;
const CONTACT = 'hello@globalrisk.site';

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

  if (!store.configured()) {
    return res.status(503).json({ ok: false, fallback: CONTACT, error: 'Feedback storage is not set up yet.' });
  }

  // Rate limit by a hash of the IP, so raw addresses are never stored.
  const ipHash = crypto.createHash('sha256').update(clientIp(req) + (process.env.INGEST_SECRET || '')).digest('hex').slice(0, 16);
  const rlKey = 'wm:fb:rl:' + ipHash + ':' + Math.floor(Date.now() / 3600e3);
  try {
    const [count] = await store.pipeline([['INCR', rlKey], ['EXPIRE', rlKey, 3700]]);
    if (count > PER_HOUR) return res.status(429).json({ ok: false, error: 'Thanks, that is plenty for now. Please try again in an hour.' });

    const entry = {
      id: crypto.randomBytes(6).toString('hex'),
      at: new Date().toISOString(),
      type, message,
      email: email || undefined,
      page: clip(b.page, 300) || undefined,
      viewport: clip(b.viewport, 40) || undefined,
      ua: clip(req.headers && req.headers['user-agent'], 300) || undefined,
      from: ipHash,
    };
    await store.pipeline([['LPUSH', 'wm:feedback', JSON.stringify(entry)], ['LTRIM', 'wm:feedback', 0, KEEP - 1]]);
    return res.status(200).json({ ok: true, id: entry.id });
  } catch (e) {
    return res.status(500).json({ ok: false, fallback: CONTACT, error: 'Could not save your message right now.' });
  }
};
