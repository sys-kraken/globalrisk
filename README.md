# GRSMS: Global Risk and Situation Monitoring System

A live world map of what is happening right now: earthquakes, storms, disaster alerts, armed conflicts, internet outages, flights and breaking news from every country, on one interactive 3D globe.

**Live site:** [globalrisk.site](https://globalrisk.site)

- No build step and no framework: plain HTML, CSS and JavaScript.
- Every core feature works without any API key. Keys only add optional extras.
- Runs locally with a single Node server and deploys to Vercel's free plan.

---

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Deploying to Vercel](#deploying-to-vercel)
- [Project structure](#project-structure)
- [Data sources](#data-sources)
- [Development notes](#development-notes)
- [Disclaimer](#disclaimer)

---

## Features

### The map

- **3D globe or flat map**, with satellite imagery that streams sharper tiles as you zoom, down to street level.
- **Layer toolbar** in four groups. Hover any toggle to see what it shows and where the data comes from.

| Group | Layers |
| --- | --- |
| Hazards | Earthquakes, natural events, disaster alerts, active fires, armed conflicts, Philippine wind signals |
| Map | Country labels, satellite imagery, weather (radar, wind, temperature, humidity, pressure), El Niño sea temperatures |
| Live | Flights, traffic cameras, internet radio |
| Infrastructure | Company headquarters, data centers, internet outages, submarine cables, internet exchanges |

### Hazards and security

- **Armed conflicts:** rings on each conflict's main country and arcs between countries in cross-border fighting, with an *Active conflicts* panel. Uses ACLED event data when an ACLED account is configured, otherwise Wikipedia's *List of ongoing armed conflicts*. Refreshed every 3 hours.
- **PAGASA wind signals:** Tropical Cyclone Wind Signals for the Philippines, read from PAGASA's latest bulletin. Shows the provinces under each signal, the storm's position and a panel listing the areas. Appears only while PAGASA has an active bulletin.
- **Active storms panel**, earthquakes, natural events, GDACS disaster alerts and NASA fire detections.
- **Wanted and missing persons:** official INTERPOL Red and Yellow Notices and the FBI Most Wanted list, shown read-only for public awareness.

### News and live media

- **News for about 180 countries**, in each country's own language, plus themed feeds: war and conflict, crisis, disasters, business, tech, science, health and sports.
- **Breaking ticker** with one-click translation, trending topics and a daily risk briefing.
- **Live TV** from international and Philippine news channels.
- **Internet radio** stations on the map. Click one to listen.

### Live tracking

- **Flights:** real aircraft from ADS-B. They move smoothly between updates, show their route when clicked, and can be followed.
- **Traffic cameras:** about 7,000 public road-authority cameras. Each one is labelled honestly as **LIVE** (real video) or **SNAPSHOT** (a still image).
- **Internet outages:** countries with a disruption in the last 24 hours, each rated high, medium or low confidence.

### Pages and alerts

- **Country and event pages** (`/countries`, `/events`), guides, an El Niño page and a public feedback board where visitors and the team comment on tickets.
- **Admin dashboard** (`/admin`): Google sign-in for admins, with a left panel for visit statistics (time spent, visits, page views, countries), a live visitor list (IP address, location, device, referrer, pages viewed), a security log of refused admin requests (with a lockout after 20 tries an hour) and the feedback board.
- **Optional background monitor:** keeps an event history, shows what is new since your last visit and sends push alerts based on your own rules, even with the tab closed.

---

## Quick start

**Requirements:** Node.js 20.12 or newer. Production runs Node 24.

```bash
git clone https://github.com/sys-kraken/globalrisk.git
cd globalrisk
node server.js
```

Open <http://localhost:4173>. Use `PORT=8080 node server.js` to choose another port.

- `npm install` is only needed for the feedback board, which uses the Firebase Admin SDK. Everything else runs with no dependencies.
- Always open the site through `server.js`, not as a `file://` page. The server proxies feeds that don't allow direct browser access, and serves the same API routes as production.

---

## Configuration

Every variable is optional. Put them in `.env.local` for local development; `server.js` loads that file automatically. For production, add them in Vercel under **Project → Settings → Environment Variables**. `.env.local` is ignored by git, so keys never reach the repository.

| Variable | Enables |
| --- | --- |
| `YOUTUBE_API_KEY` | Live TV in production. Without it, Vercel's servers get each channel's latest upload instead of the live stream. |
| `FIRMS_MAP_KEY` | Active-fire layer. Get a free key at [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/api/map_key). `FIRMS_SOURCE` optionally picks the satellite (default `VIIRS_SNPP_NRT`). |
| `ACLED_USERNAME`, `ACLED_PASSWORD` | ACLED as the conflict source. Needs an ACLED account with API access; free accounts on a personal email (Open tier) are refused, and the site falls back to Wikipedia. |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | A higher OpenSky quota for the zoomed-out flight view. |
| `AISSTREAM_KEY` | Live ships worldwide from [AISStream.io](https://aisstream.io) (free key). Without it, ships show only in the northern Baltic (open Digitraffic AIS). |
| `WM_WINDY_KEY` | Extra webcams worldwide from [Windy](https://api.windy.com/keys). |
| `WM_511_NY`, `WM_511_PA`, `WM_511_GA`, `WM_511_IA`, `WM_511_ID`, `WM_511_VA` | Traffic cameras from US state 511 systems. Each state needs its own free key. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`<br>(or `KV_REST_API_URL`, `KV_REST_API_TOKEN`) | Storage for the background monitor, feedback reports and shared caches. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `INGEST_SECRET` | Push alerts and the protected `/api/ingest` endpoint. |
| `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` | The public feedback board at `/feedback`. |

Step-by-step setup guides:

- Background monitor and push alerts: [docs/MONITOR_SETUP.md](docs/MONITOR_SETUP.md)
- Feedback board: [docs/FEEDBACK_BOARD_SETUP.md](docs/FEEDBACK_BOARD_SETUP.md)

### YouTube API key

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project, enable **YouTube Data API v3** and create an API key.
2. Add it as `YOUTUBE_API_KEY` in Vercel, then redeploy.
3. Check it: `https://<your-domain>/api/live?h=@dwnews` should return `"live": true`.

The free quota is 10,000 units a day. Each live lookup costs 100 units and is cached.

---

## Deploying to Vercel

The repository is laid out for Vercel: static files at the root and serverless functions in `api/`. The free Hobby plan is enough.

1. Import the repository at [vercel.com/new](https://vercel.com/new).
2. Set **Framework Preset** to **Other** and leave the build and output settings empty.
3. Add any environment variables you need, then deploy.

Every push to `main` deploys automatically. Responses are cached at Vercel's edge, so the upstream sources and the free function quota see little traffic.

---

## Project structure

```
index.html          Main app page
app.js              Globe, map layers, feeds, news, controls and monitor client
infra-layers.js     Conflict, PAGASA and infrastructure layers, side panels, toolbar tooltips
admin.js            Admin dashboard (/admin): sign-in, overview, visitors and feedback views
usage.js            Visit and time-on-site reporting (skipped under Global Privacy Control or Do Not Track)
styles.css          Styles for the whole site
sw.js               Service worker for push notifications
server.js           Local development server: static files and every API route
vercel.json         Builds, routes and function settings for Vercel

api/                Serverless functions (the Hobby plan allows 12)
  pages.js          Server-rendered pages, plus the /api/infra, /api/usage, /api/radio, /api/vessels, /api/enso and /api/briefing routes
  fetch.js          Feed proxy, limited to an allowlist of hosts
  live.js           YouTube live-stream lookup
  flights.js        Live aircraft (adsb.fi, adsb.lol, OpenSky) and military (adsb.lol /v2/mil)
  webcams.js        Traffic camera index
  weather.js        NOAA GFS forecast grids
  firms.js          NASA FIRMS active fires
  ingest.js         Background poll: event history and alert rules
  events.js         Event history: what's new and 24-hour trends
  subscribe.js      Push subscriptions and alert rules
  feedback.js       Visitor feedback and bug reports
  firebase-config.js  Public Firebase settings for the feedback board

lib/
  infra.js          Outages, cables, exchanges, data centers, conflicts and PAGASA (behind /api/infra)
  conflicts.js      Wikipedia conflict list parser; uses ACLED first when configured
  acled.js          ACLED sign-in and 30-day event totals
  pagasa.js         PAGASA bulletins, read through the PAGASA Parser API
  usage.js          Visitor analytics in Upstash (behind /api/usage); no IP or city for EEA, UK and Swiss visitors; memory only in local development
  radio.js          Radio station directory
  grib2.js          GRIB2 decoder for the weather layer
  feeds.js, rules.js, store.js, push.js   Background monitor: feeds, alert rules, Upstash storage, Web Push
  firebase.js       Feedback board storage
  site/             Page rendering: country, event, guide and El Niño pages, shared layout and footer

docs/               Setup guides and data source notes
scripts/            Logo generation and footer sync (npm run footer)
```

---

## Data sources

| Data | Source |
| --- | --- |
| Earthquakes | [USGS](https://earthquake.usgs.gov) |
| Natural events | [NASA EONET](https://eonet.gsfc.nasa.gov) |
| Disaster alerts and storms | [GDACS](https://www.gdacs.org), [NOAA NHC](https://www.nhc.noaa.gov) |
| Active fires | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) |
| Armed conflicts | [ACLED](https://acleddata.com) (when configured), [Wikipedia](https://en.wikipedia.org/wiki/List_of_ongoing_armed_conflicts) (CC BY-SA 4.0) |
| Philippine wind signals | [PAGASA](https://www.pagasa.dost.gov.ph), read by [PAGASA Parser](https://pagasa.chlod.net) |
| Weather forecasts | [NOAA GFS](https://registry.opendata.aws/noaa-gfs-bdp-pds/) |
| El Niño | [NOAA CPC](https://www.cpc.ncep.noaa.gov), [NASA Earthdata](https://earthdata.nasa.gov) |
| News | [Google News](https://news.google.com) |
| Flights | [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol) (incl. military list), [OpenSky](https://opensky-network.org), routes from [adsbdb](https://www.adsbdb.com) |
| Ships | [Fintraffic Digitraffic Marine](https://www.digitraffic.fi/en/marine-traffic/) (CC BY 4.0), optional [AISStream.io](https://aisstream.io) |
| Traffic cameras | Caltrans, DriveBC, Hong Kong Transport Department, Ontario 511, Fintraffic, LTA Singapore, WSDOT, Statens vegvesen (Norway), Vegagerðin (Iceland), DelDOT, City of Toronto, City of Calgary, optional Windy and US 511 |
| Satellites | [CelesTrak](https://celestrak.org) |
| Radio | [Radio Browser](https://www.radio-browser.info) |
| Internet outages | [IODA, Georgia Tech](https://ioda.inetintel.cc.gatech.edu) |
| Submarine cables | [TeleGeography](https://www.submarinecablemap.com) (CC BY-NC-SA 4.0) |
| Data centers and exchanges | [PeeringDB](https://www.peeringdb.com) |
| Wanted and missing persons | [INTERPOL](https://www.interpol.int), [FBI](https://www.fbi.gov/wanted) |
| Satellite imagery | Esri World Imagery, NASA Blue Marble |

How the flight, camera and public-notice layers work, and where each source falls short: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

---

## Development notes

- **Function limit:** Vercel's Hobby plan allows 12 serverless functions, and `api/` already has 12. Add new JSON endpoints as a `k=` kind in `lib/infra.js` or a `t=` case in `api/pages.js`, not as a new file.
- **Restart after server changes:** `server.js` caches each `api/` and `lib/` module after its first use, so restart it after editing them. Front-end files only need a page reload.
- **Caching:** server routes cache upstream data in memory and set `s-maxage` for Vercel's edge. After a failure they keep serving the last good copy and wait two minutes before retrying.
- **Testing PAGASA without a storm:** locally, open `/?pagasa=TCB%2310_kiyapo.pdf` to show a past bulletin. This test mode is disabled on Vercel.
- **Shared footer:** `npm run footer` syncs the footer across the static pages; `npm run footer:check` verifies it.

---

## Disclaimer

GRSMS is a situational-awareness aggregator, not an official emergency or warning service. In an emergency, follow your local authorities. Headlines and notices link to their original publishers, and each data source keeps its own licence and terms of use.
