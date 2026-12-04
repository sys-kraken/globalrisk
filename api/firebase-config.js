'use strict';
/*
 * GET /api/firebase-config → the public Firebase web app config for /feedback.
 * These values identify the project; they are not secrets. Access is enforced
 * by firestore.rules. Returns { configured: false } until the env vars are set.
 */
const fb = require('../lib/firebase');

module.exports = (req, res) => {
  const config = fb.webConfig();
  res.setHeader('Cache-Control', config ? 'public, s-maxage=3600' : 'no-store');
  res.status(200).json(config ? { configured: true, config } : { configured: false });
};
