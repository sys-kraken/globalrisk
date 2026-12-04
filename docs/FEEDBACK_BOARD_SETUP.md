# Feedback board setup (Firebase)

The public board lives at `/feedback`. Until the steps below are done, the page says
"being set up" and the **Report an issue** modal keeps saving reports to Upstash as before.

## 1. Create the Firebase project
1. Go to <https://console.firebase.google.com> → **Add project** (e.g. `globalrisk`). Google Analytics is not needed.
2. **Build → Firestore Database → Create database**. Choose production mode and a location near your users.
3. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
4. **Authentication → Settings → Authorized domains → Add domain**: `globalrisk.site` (and `localhost` is already there).

The free Spark plan is enough: screenshots are stored in Firestore, so Cloud Storage is not used.

## 2. Publish the security rules
**Firestore Database → Rules**, replace everything with the contents of [`firestore.rules`](../firestore.rules), then **Publish**.

## 3. Add yourself as admin
**Firestore Database → Data → Start collection**
- Collection ID: `admins`
- Document ID: **your Google account email, exactly** (e.g. `you@gmail.com`)
- Add any field, e.g. `role` = `admin` → **Save**

Add more admins the same way. Remove a document to revoke access.

## 4. Register the web app (public config)
**Project settings (gear) → General → Your apps → Web (`</>`)** → register `globalrisk-web` (no hosting).
Copy these values from the config it shows into Vercel env vars:

| Vercel env var          | Firebase config field |
|-------------------------|-----------------------|
| `FIREBASE_WEB_API_KEY`  | `apiKey`              |
| `FIREBASE_AUTH_DOMAIN`  | `authDomain`          |
| `FIREBASE_PROJECT_ID`   | `projectId`           |
| `FIREBASE_APP_ID`       | `appId`               |

These are public identifiers, not secrets; the security rules protect the data.

## 5. Service account (secret, server only)
**Project settings → Service accounts → Generate new private key**. A JSON file downloads.
In Vercel add `FIREBASE_SERVICE_ACCOUNT` with the **entire JSON file contents** as the value
(or the base64 of it). Never commit this file or paste it anywhere public.

Set all five variables for **Production** (and Preview if you use it), then redeploy.

For local dev, put the same five variables in `.env.local`. Note that local dev then writes to the real project.

## 6. Check it
1. Open `https://globalrisk.site/feedback`: it should say "No tickets yet".
2. Send a report from the dashboard: it appears on the board as `#1` under a random name.
3. Click **Admin sign in**, sign in with the Google account from step 3: the header shows "· admin" and
   each opened ticket gets an Admin box (reporter email/page/browser, status, public response, delete).

## Data model
| Collection         | Who can read | Contents |
|--------------------|--------------|----------|
| `tickets`          | everyone     | number, type, title, message, random name, status, public response, file list |
| `ticket_files`     | everyone     | one screenshot per document, as a data URL |
| `ticket_private`   | admins       | email, page, screen size, browser, hashed IP |
| `admins`           | that admin   | allow-list, keyed by email |
| `meta/counter`     | nobody       | next ticket number (server only) |

Only `/api/feedback` (Admin SDK) can create tickets, so the rate limit (6/hour/visitor, needs Upstash)
and the spam honeypot always apply. Admins can change only `status` and the public response, or delete.
