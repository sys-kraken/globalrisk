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
      ...pub, num: n, name: randomName(), status: 'open', adminNote: '',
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

module.exports = { configured, firestore, auth, webConfig, createTicket, randomName };
