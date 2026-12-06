'use strict';
/*
 * Server-side Firebase (Admin SDK) for the public feedback board.
 *
 * Configure in Vercel → Project → Settings → Environment Variables:
 *   FIREBASE_SERVICE_ACCOUNT   the service-account JSON (raw, or base64 of it)
 *   FIREBASE_WEB_API_KEY       ┐
 *   FIREBASE_AUTH_DOMAIN       │ the web app config, served to the browser by
 *   FIREBASE_PROJECT_ID        │ /api/firebase-config (these are public by
 *   FIREBASE_APP_ID            ┘ design; the security rules do the protecting)
 *
 * Collections (see firestore.rules):
 *   tickets/{id}         public ticket: number, type, title, message, random name, status, admin reply
 *   ticket_files/{id_n}  public screenshot as a data URL (one doc per image, < 1 MB)
 *   ticket_private/{id}  admin-only: email, page, viewport, user agent
 *   admins/{email}       allow-list of admin Google accounts (added by hand in the console)
 *   tickets/{id}/comments/{cid}  public comment: body, author name, kind (team | visitor),
 *                        tag (visitors), parent (a reply), createdAt,
 *                        reactions { up|down|heart|laugh|party|eyes: [visitor tags] },
 *                        files [{ id, name, type }] (images in ticket_files/{ticket}_c{comment}_{n})
 *   ticket_private/{id}/notes/{cid}  admin-only internal notes
 *   meta/counter         next ticket number
 */
let db = null, initErr = null;

function serviceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const txt = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(txt);
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  return sa;
}

function configured() { return !!process.env.FIREBASE_SERVICE_ACCOUNT; }

function firestore() {
  if (db || initErr) { if (initErr) throw initErr; return db; }
  try {
    const { initializeApp, getApps, cert } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount()) });
    db = getFirestore(app);
    return db;
  } catch (e) { initErr = e; throw e; }
}

// verifies admin ID tokens for the dashboard's stats
function auth() {
  firestore();                       // initialises the app
  const { getAuth } = require('firebase-admin/auth');
  return getAuth();
}

function webConfig() {
  const c = {
    apiKey: process.env.FIREBASE_WEB_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN,
    projectId: process.env.FIREBASE_PROJECT_ID,
    appId: process.env.FIREBASE_APP_ID,
  };
  return c.apiKey && c.projectId ? c : null;
}

/* ---- random public names: "Brisk Heron 42" ---------------------------- */
const ADJ = ['Amber', 'Brisk', 'Calm', 'Clever', 'Cosmic', 'Crimson', 'Daring', 'Dusty', 'Eager', 'Gentle',
  'Golden', 'Hidden', 'Jolly', 'Keen', 'Lucky', 'Mellow', 'Misty', 'Nimble', 'Polar', 'Quiet', 'Rapid',
  'Rustic', 'Silent', 'Silver', 'Solar', 'Steady', 'Swift', 'Tidal', 'Velvet', 'Vivid', 'Wandering', 'Witty'];
const ANIMAL = ['Albatross', 'Badger', 'Bison', 'Condor', 'Coyote', 'Dolphin', 'Falcon', 'Fox', 'Gecko', 'Heron',
  'Ibis', 'Jaguar', 'Kestrel', 'Koala', 'Lynx', 'Manta', 'Marmot', 'Narwhal', 'Ocelot', 'Orca', 'Osprey',
  'Otter', 'Panda', 'Pelican', 'Puffin', 'Raven', 'Seal', 'Stork', 'Tapir', 'Walrus', 'Wolf', 'Yak'];
function randomName() {
  const crypto = require('crypto');
  const pick = (a) => a[crypto.randomInt(a.length)];
  return pick(ADJ) + ' ' + pick(ANIMAL) + ' ' + crypto.randomInt(10, 100);
}
// The same name every time for one visitor tag (a hex string), so a visitor
// keeps their name across their ticket and their comments.
function nameFor(tag) {
  const n = parseInt(String(tag).slice(0, 8), 16) || 0;
  return ADJ[n % ADJ.length] + ' ' + ANIMAL[Math.floor(n / ADJ.length) % ANIMAL.length] + ' ' + (10 + (Math.floor(n / 1024) % 90));
}

/*
 * Create a ticket. pub: public fields, priv: admin-only fields,
 * files: [{ name, type, data (data URL) }]. Returns { id, num }.
 */
async function createTicket(pub, priv, files) {
  const { FieldValue } = require('firebase-admin/firestore');
  const fs = firestore();
  const ref = fs.collection('tickets').doc();
  const num = await fs.runTransaction(async (tx) => {
    const cRef = fs.doc('meta/counter');
    const snap = await tx.get(cRef);
    const n = (snap.exists && snap.get('next')) || 1;
    tx.set(cRef, { next: n + 1 }, { merge: true });
    tx.set(ref, {
      ...pub, num: n, name: pub.name || randomName(), status: 'open', adminNote: '',
      files: files.map((f, i) => ({ id: ref.id + '_' + i, name: f.name, type: f.type })),
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(fs.doc('ticket_private/' + ref.id), { ...priv, createdAt: FieldValue.serverTimestamp() });
    files.forEach((f, i) => tx.set(fs.doc('ticket_files/' + ref.id + '_' + i), {
      ticket: ref.id, name: f.name, type: f.type, data: f.data,
    }));
    return n;
  });
  return { id: ref.id, num };
}

/*
 * Add a visitor's comment to a ticket. A reply to a reply is filed under the
 * top comment, so threads stay one level deep. Returns the stored comment, or
 * null when the ticket (or the comment replied to) no longer exists.
 */
async function addComment(ticketId, { body, parent, tag, name, files = [] }) {
  const { FieldValue } = require('firebase-admin/firestore');
  const fs = firestore();
  const tRef = fs.doc('tickets/' + ticketId);
  const cRef = tRef.collection('comments').doc();
  return fs.runTransaction(async (tx) => {
    const t = await tx.get(tRef);
    if (!t.exists) return null;
    let top = null;
    if (parent) {
      const p = await tx.get(tRef.collection('comments').doc(parent));
      if (!p.exists) return null;
      top = p.get('parent') || p.id;
    }
    const c = { body, author: name, tag, kind: 'visitor', createdAt: FieldValue.serverTimestamp() };
    if (top) c.parent = top;
    if (files.length) c.files = files.map((f, i) => ({ id: ticketId + '_c' + cRef.id + '_' + i, name: f.name, type: f.type }));
    tx.set(cRef, c);
    files.forEach((f, i) => tx.set(fs.doc('ticket_files/' + ticketId + '_c' + cRef.id + '_' + i), { ticket: ticketId, name: f.name, type: f.type, data: f.data }));
    tx.update(tRef, { commentCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    return { id: cRef.id, body, author: name, tag, kind: 'visitor', parent: top || undefined, files: c.files };
  });
}

/*
 * A visitor editing or deleting their own comment: the comment's tag must be
 * theirs. A deleted comment that has replies stays as "deleted" so the thread
 * still makes sense. Return null (gone), false (not theirs) or the result.
 */
async function editOwnComment(ticketId, commentId, tag, body) {
  const { FieldValue } = require('firebase-admin/firestore');
  const fs = firestore();
  const ref = fs.doc('tickets/' + ticketId + '/comments/' + commentId);
  return fs.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists || d.get('deleted')) return null;
    if (d.get('kind') !== 'visitor' || d.get('tag') !== tag) return false;
    tx.update(ref, { body, editedAt: FieldValue.serverTimestamp() });
    return { body };
  });
}
async function deleteOwnComment(ticketId, commentId, tag) {
  const { FieldValue } = require('firebase-admin/firestore');
  const fs = firestore();
  const tRef = fs.doc('tickets/' + ticketId);
  const ref = tRef.collection('comments').doc(commentId);
  return fs.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists || d.get('deleted')) return null;
    if (d.get('kind') !== 'visitor' || d.get('tag') !== tag) return false;
    const replies = await tx.get(tRef.collection('comments').where('parent', '==', commentId).limit(1));
    (d.get('files') || []).forEach((f) => { if (/^[A-Za-z0-9_]+$/.test(f.id || '')) tx.delete(fs.doc('ticket_files/' + f.id)); });
    if (replies.empty) {
      tx.delete(ref);
      tx.update(tRef, { commentCount: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() });
      return { removed: true };
    }
    tx.update(ref, { body: '', deleted: true, reactions: FieldValue.delete(), files: FieldValue.delete(), editedAt: FieldValue.serverTimestamp() });
    return { removed: false };
  });
}

/*
 * Toggle one visitor's reaction on a comment. Returns the comment's reactions
 * after the change, or null when the comment no longer exists.
 */
const REACTIONS = ['up', 'down', 'heart', 'laugh', 'party', 'eyes'];
async function react(ticketId, commentId, emoji, tag) {
  const { FieldValue } = require('firebase-admin/firestore');
  const fs = firestore();
  const ref = fs.doc('tickets/' + ticketId + '/comments/' + commentId);
  return fs.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists) return null;
    const all = { ...(d.get('reactions') || {}) };
    const who = Array.isArray(all[emoji]) ? all[emoji] : [];
    if (who.includes(tag)) {
      const rest = who.filter((t) => t !== tag);
      if (rest.length) all[emoji] = rest; else delete all[emoji];
      tx.update(ref, { ['reactions.' + emoji]: rest.length ? FieldValue.arrayRemove(tag) : FieldValue.delete() });
    } else {
      if (who.length >= 1000) return all;      // plenty: stop growing the document
      all[emoji] = who.concat(tag);
      tx.update(ref, { ['reactions.' + emoji]: FieldValue.arrayUnion(tag) });
    }
    return all;
  });
}

module.exports = { configured, firestore, auth, webConfig, createTicket, addComment, editOwnComment, deleteOwnComment, react, REACTIONS, randomName, nameFor };
