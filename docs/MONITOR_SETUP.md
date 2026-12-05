# Background monitor and push alerts

Optional. Everything else on the site works without it. For the overview, see the [README](../README.md).

Everything above works with **zero setup**. This section turns the *viewer* into a
*monitor*: a server-side job polls the hazard feeds every few minutes independent of
any browser, stores an event history, and pushes **notifications to your phone or
desktop even when the tab is closed** — driven by rules you define ("M6.0+ anywhere",
"severe alert in my watchlist countries", "new Cat-3+ cyclone").

It stays true to the project's ethos: **no npm dependencies** — Web Push (VAPID +
RFC 8291 encryption) is implemented on Node's built-in `crypto`, and Upstash Redis is
called over its plain REST API. If the pieces below aren't configured, the app simply
hides the monitor features and runs exactly as before.

**Architecture:** serverless functions + a cheap datastore + an external ticker.

```
scheduler ──▶ /api/ingest ──▶ poll USGS/EONET/GDACS ──▶ Upstash Redis (history)
                    │                                        ▲
                    └── match each new event to rules ──▶ Web Push ──▶ your device
browser ──▶ /api/events   (what's-new / 24h pulse)  ──────┘
browser ──▶ /api/subscribe (store push subscription + rules)
```

### 1. Datastore — Upstash Redis (free tier)

1. Create a database at [console.upstash.com](https://console.upstash.com) (or add the
   **Upstash** / **Vercel KV** integration from the Vercel marketplace).
2. Copy its REST credentials and set them as Vercel env vars — either name pair works:
   `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` +
   `KV_REST_API_TOKEN`.

### 2. Push keys — VAPID

Set these in `.env.local` for local development and in Vercel's environment variables for production:

```
VAPID_PUBLIC_KEY   (public — also shipped to the browser)
VAPID_PRIVATE_KEY  (secret)
VAPID_SUBJECT      mailto:you@example.com   ← change to a real contact
INGEST_SECRET      guards /api/ingest so only your scheduler can trigger it
```

Generate a VAPID keypair with:
`node -e "const c=require('crypto');const{publicKey,privateKey}=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'});const j=publicKey.export({format:'jwk'});console.log('VAPID_PUBLIC_KEY='+Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]).toString('base64url'));console.log('VAPID_PRIVATE_KEY='+privateKey.export({format:'jwk'}).d)"`

### 3. The ticker — trigger `/api/ingest` every few minutes

The ingestion function is a normal HTTP endpoint; something has to call it on a schedule:

- **Vercel Cron (Pro plan)** — add to `vercel.json` and it runs server-side:
  ```json
  "crons": [{ "path": "/api/ingest?key=YOUR_INGEST_SECRET", "schedule": "*/3 * * * *" }]
  ```
  > On the **Hobby** plan Vercel Cron only fires **once per day**, so use the option below.
- **Free external pinger (works on Hobby)** — create a job at
  [cron-job.org](https://cron-job.org) (1-minute granularity, free) hitting
  `https://YOUR-APP.vercel.app/api/ingest?key=YOUR_INGEST_SECRET` every 3–5 minutes.

Verify: opening that URL returns
`{"ok":true,"total":…,"fresh":…,"alerts":{…}}`.

### 4. Use it

Open the app → click the **🔔 bell** in the top bar → **turn on Push notifications**
(grant the browser prompt) → tick the rules you care about, optionally add watchlist
countries, and hit **Send test**. Rules are stored per-device; the always-on backend
does the rest. The **"what's new since you last looked"** banner and the **24h Pulse**
card appear automatically once `/api/events` has history.

> Local dev: `node server.js` loads `.env.local` and serves the same `/api/ingest`,
> `/api/events`, `/api/subscribe` routes, so you can develop the whole flow locally
> (point the Upstash vars at a real free database).

