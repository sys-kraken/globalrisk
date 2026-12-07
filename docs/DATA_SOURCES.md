# Data source notes

How the flight, camera and public-notice layers work, and the limits of each source. For setup, see the [README](../README.md).

## Live flights

The ✈ **Flights** toggle plots real aircraft from ADS-B. No key, nothing to configure.

`/api/flights` normalises two very different upstreams into one compact payload, because
neither alone does the job:

- **Zoomed in** (view narrower than ~250 nm) it queries the community feeds
  [adsb.fi](https://adsb.fi), falling back to [adsb.lol](https://adsb.lol). These are free,
  unmetered and carry registration and aircraft type — but they cap at a 250 nm radius.
- **Zoomed out** it falls back to [OpenSky](https://opensky-network.org), the only keyless
  source with genuine global coverage. Anonymous access is metered at 400 credits/day and a
  global query costs 4, so the snapshot is cached for 4 minutes and sampled down to 4 000
  aircraft. That works out to roughly 6 hours of continuous world-view tracking per day; past
  that the layer says so and regional tracking keeps working. Zoomed-in use never touches it.

**Coverage is not uniform.** These feeds come from volunteer ground receivers, so density
varies enormously: ~350 aircraft within 150 nm of Frankfurt against ~11 within *250* nm of
Cebu. An empty sky over much of Asia, Africa and the oceans is usually real rather than a
fault, so the layer says which it is — "no aircraft within 90 nm", or "4 within 90 nm · none in
view yet" when traffic is nearby but outside a tight zoom. Requests always cover at least
90 nm regardless of zoom, so aircraft fly *into* view instead of appearing from nowhere.
Aircraft parked or taxiing are dimmed and cast no shadow, so a jet on a stand can't be
mistaken for one in the cruise.

Positions are packed as arrays rather than objects (a global snapshot is ~13 000 aircraft, and
key names would dominate the payload), and each carries the age of its own fix. The browser
dead-reckons every aircraft along a great circle from that moment, so planes move continuously
at their true ground speed between refreshes rather than teleporting — and a stale snapshot
still looks live. A fix older than 15 minutes stops being extrapolated instead of drifting into
fiction.

**Military aircraft** are drawn in red. Every response merges adsb.lol's worldwide military
list ([`/v2/mil`](https://api.adsb.lol/v2/mil), ~100 aircraft at a time, cached 15 s): an
aircraft already in the snapshot is flagged, one the main feed missed is added (within the
requested radius when zoomed in). The regional feeds' own database flag marks military
aircraft too. Only aircraft that broadcast ADS-B appear; most military flights don't.

## Live ships

The ⛴ **Ships** toggle plots vessels from AIS through `/api/vessels?bbox=w,s,e,n`:

- **[Fintraffic Digitraffic Marine](https://www.digitraffic.fi/en/marine-traffic/)** — open
  (CC BY 4.0), no key. Every vessel the Finnish coastal AIS network hears: the northern Baltic
  and the Gulf of Finland, ~900 ships. Always on.
- **[AISStream.io](https://aisstream.io)** — worldwide terrestrial AIS. Free key: sign in at
  aisstream.io, create an API key, and set `AISSTREAM_KEY`. AISStream is WebSocket-only and a
  serverless function can't hold a socket open, so each uncached regional request connects for
  6 seconds, collects what that area reports and disconnects (areas are snapped to a 2° grid
  and cached a minute). Moving ships report every few seconds and show up at once; moored
  ships report every few minutes and fill in on later refreshes. Only views up to ~60°×40°
  query it; zoomed further out, only the open Baltic feed shows.

Ships are coloured by AIS type (cargo, tanker, passenger, fishing, tug/service, military/law,
sailing/pleasure, other), drawn as hulls turned to their heading once zoomed in, and
dead-reckoned between refreshes. Click one for its MarineTraffic page.

## Traffic cameras

The 📷 **Cameras** toggle plots public road-authority CCTV. No key, nothing to configure.
Click a marker and the card shows that authority's own live image, re-pulled every 5 seconds.

> The re-pull rate is the *client's*, not the camera's. Caltrans refreshes its stills about once
> a minute, Hong Kong and Finland every few minutes, Windy every 10–30. Pulling every 5 s
> catches a new frame the moment it lands, but between updates it re-fetches the same JPEG —
> a still that looks frozen is the camera, not the app.

**There is no global registry of traffic cameras.** Every road authority publishes on its own
terms, in its own format, or not at all — and most of the US "511" systems sit behind API keys
that need individual registration. `/api/webcams` merges the authorities that publish openly:

| Source | Region | Cameras |
| --- | --- | --- |
| [Caltrans](https://dot.ca.gov) | California, USA | ~3 360 |
| [DriveBC](https://www.drivebc.ca) | British Columbia, Canada | ~1 050 |
| [Transport Department](https://data.gov.hk) | Hong Kong | ~1 010 |
| [Ontario 511](https://511on.ca) | Ontario, Canada | ~950 |
| [Fintraffic](https://www.digitraffic.fi) | Finland | ~810 |
| [LTA](https://data.gov.sg) | Singapore | live subset |
| [WSDOT](https://wsdot.wa.gov) | Washington, USA | ~1 710 |
| [Statens vegvesen](https://www.vegvesen.no) | Norway (NLOD 2.0) | ~920 |
| [Vegagerðin](https://www.vegagerdin.is) | Iceland (CC BY 4.0) | ~500 |
| [DelDOT](https://deldot.gov) | Delaware, USA — live HLS video, no stills | ~370 |
| [City of Toronto](https://open.toronto.ca) | Toronto, Canada (OGL – Toronto) | ~340 |
| [City of Calgary](https://data.calgary.ca) | Calgary, Canada (OGL – Calgary) | ~220 |

Contains information licensed under the Norwegian Licence for Open Government Data (NLOD) 2.0,
made available by Statens vegvesen; the Open Government Licence – Toronto; and the Open
Government Licence – City of Calgary. Icelandic camera data © Vegagerðin (Icelandic Road and
Coastal Administration), CC BY 4.0.

### Coverage outside the road authorities — Windy (optional key)

Everything above is a road authority, so coverage stops where authorities stop publishing.
Large parts of the world — **the Philippines included** — have no open feed at all: MMDA's old
public endpoint (`mmdatraffic.interaksyon.com`) now returns HTTP 522, and both `mmda.gov.ph`
and `dotr.gov.ph` sit behind Cloudflare bot protection. NLEX, Skyway and PAGASA publish no API.

[Windy](https://www.windy.com/webcams) aggregates **71 000+ public webcams worldwide** and fills
those gaps. Set `WM_WINDY_KEY` and it activates:

1. Sign in at [windy.com](https://www.windy.com) and request a free Webcams API key at
   [api.windy.com/keys](https://api.windy.com/keys) (choose the **Webcams API**).
2. Put it in `.env.local` as `WM_WINDY_KEY=...`, or Vercel → Settings → Environment Variables.
   `.env.local` is git- and vercel-ignored, so the key never leaves the machine it's set on.

It contributes up to 50 webcams per viewport anywhere on the globe. Philippine coverage is
thin but real: **7 nationwide, 4 in Metro Manila** (Mandaluyong, Navotas, Kaunlaran, Maybunga)
plus Angeles — and **none in Cebu**, which has no public webcam in any source checked.

Unlike the road authorities, Windy is queried **per viewport** rather than indexed globally —
the network is far too large to enumerate and the free tier is metered — with results cached
per rounded box for 10 minutes. Windy serves stills (its live player is an iframe embed, not an
HLS playlist), so these appear as **SNAPSHOT**. A missing or rejected key is not fatal: the
source silently contributes nothing and the road-authority cameras carry on.

### Adding more US coverage (optional keys)

Most US states run the same "511" platform, which is key-gated. Set any of these and that
state's cameras appear automatically — no code change:

| Env var | State | Get a free key |
| --- | --- | --- |
| `WM_511_NY` | New York | [511ny.org/developers](https://511ny.org/developers) |
| `WM_511_PA` | Pennsylvania | [511pa.com/developers](https://www.511pa.com/developers) |
| `WM_511_GA` | Georgia | [511ga.org/developers](https://511ga.org/developers) |
| `WM_511_IA` | Iowa | [511ia.org/developers](https://511ia.org/developers) |
| `WM_511_ID` | Idaho | [511.idaho.gov/developers](https://511.idaho.gov/developers) |
| `WM_511_VA` | Virginia | [511virginia.org/developers](https://511virginia.org/developers) |

Put them in `.env.local` for local dev, or Vercel → Settings → Environment Variables.

> **These add cameras, not video.** Every 511 deployment checked serves stills only — the
> platform exposes no video field at all. The loader picks up an HLS URL automatically if one
> ever appears, but today Caltrans is the only source of live moving video I could find that
> publishes openly.

Adding another authority is one entry in `SOURCES` in `api/webcams.js` — a name, a region and
a loader returning `[lat, lon, name, imageUrl]`. Only official government and road-authority
feeds are used; this deliberately does **not** aggregate unsecured private cameras.

### Live video vs stills

Most authorities publish a **still image**, refreshed on their own schedule — Caltrans updates
every minute, others every 5–15. Re-pulling faster than that just re-fetches the same JPEG,
which is why a snapshot camera looks frozen. That is the feed being what it is, not a fault.

**Caltrans also publishes real HLS video**, and ~1 800 of its cameras carry it. Those play as
actual moving video in the card. The stream is verifiably live — its media sequence advances in
step with wall-clock time — and the CDN sends `Access-Control-Allow-Origin: *`, so the browser
plays it directly with no proxy in the path.

Playback uses [hls.js](https://github.com/video-dev/hls.js), vendored as `hls.light.min.js`
because browsers cannot feed MPEG-TS segments to Media Source Extensions themselves and only
Safari plays HLS natively. It is **loaded lazily** — the first time you open a camera that
streams — so the 290 KB never touches page load for anyone who doesn't watch video. If the
stream fails or stalls for nine seconds, the card falls back to that camera's still image.

On the map the two are drawn differently, so you can tell before clicking: video cameras are
solid red and slightly larger, stills are dimmed pink. The card badge then confirms it —
**LIVE** or **SNAPSHOT**.

Caltrans advertises a `streamingVideoURL` for a lot of cameras whose stream does not actually
exist — about one in four 404s. Painting those red and then falling back to a still is worse
than never promising video, so every advertised playlist is probed and the dead ones dropped:
**1 712 advertised → 1 224 real**. That takes ~2 min for 1 800 URLs, far too long to block a
request, so it runs in the background after the index is built and the verdicts are cached; the
map self-corrects within a couple of minutes of boot. If a stream fails anyway at play time,
that camera is demoted on the spot — its marker turns pink and it stops claiming video.

Ontario, DriveBC, Hong Kong and Singapore were each checked for a stream field and have none;
their feeds are stills only. That is an upstream limit, not something the app can work around.

Camera *positions* barely change, so the merged index is cached for hours and the browser
fetches only the cameras inside the current viewport. Each upstream — and each of Caltrans's
twelve district files — is cached separately, because the big districts take upwards of ten
seconds and a single timeout would otherwise discard everything fetched alongside it; repeated
requests converge on the full set. The *images* are never proxied: the browser loads them
straight from the authority, cache-busted, so the app never sits in the path of the video.

## Wanted — public notices

The 🛡️ button in the top bar opens a browsable panel of **official INTERPOL Red Notices and FBI Most Wanted**, with full available descriptors (charges, physical description, aliases, warnings, photo), a filter/search, and a link to each official notice. The country intelligence drawer also lists notices linked to that nationality.

It's a **read-only re-display of official appeals for public awareness** — no private-individual lookup, tracking, or user-generated accusations; a presumption-of-innocence / do-not-approach disclaimer is shown throughout.

Both APIs block datacenter/server fingerprints (and Vercel's runtime), so they're fetched **directly from the browser** (both send CORS). No key or server route is needed. INTERPOL additionally edge-blocks some networks; if it can't be reached from a given connection the panel degrades to FBI-only and says so.

The 🔎 button opens **Missing Persons** — official **INTERPOL Yellow Notices** (public appeals to help locate people, many of them children). It's kept deliberately separate from Wanted and framed as an appeal, not an accusation: no "charges", no presumption-of-innocence language, and a "if you have information, please contact the authorities" disclaimer (no "do not approach" — that's wanted-notice framing, wrong for a missing person). Same browser-side fetch as the Red Notices; the country drawer lists appeals linked to each nationality.

