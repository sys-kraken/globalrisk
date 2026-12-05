/* ==========================================================================
   Infrastructure layers on the globe: big tech and major company HQs, cloud
   data center regions, internet outages, submarine cables and internet
   exchanges. One canvas, drawn with the globe; loaded after app.js and uses
   its globals (stage, stageMetrics, globeR, state, showTip, ...).
   ========================================================================== */
(function () {
  'use strict';

  /* ---- static data (approximate positions: the HQ campus or the region's metro) ---- */
  // [name, sector, city, lat, lon, website]
  const COMPANIES = [
    ['Apple', 'Big Tech', 'Cupertino, US', 37.3349, -122.009, 'https://www.apple.com'],
    ['Microsoft', 'Big Tech', 'Redmond, US', 47.6396, -122.1286, 'https://www.microsoft.com'],
    ['Alphabet (Google)', 'Big Tech', 'Mountain View, US', 37.422, -122.0841, 'https://abc.xyz'],
    ['Amazon', 'Big Tech', 'Seattle, US', 47.6223, -122.3365, 'https://www.aboutamazon.com'],
    ['Meta', 'Big Tech', 'Menlo Park, US', 37.4848, -122.1484, 'https://about.meta.com'],
    ['Nvidia', 'Semiconductors', 'Santa Clara, US', 37.3707, -121.9638, 'https://www.nvidia.com'],
    ['Tesla', 'Automotive / Tech', 'Austin, US', 30.2218, -97.617, 'https://www.tesla.com'],
    ['Broadcom', 'Semiconductors', 'Palo Alto, US', 37.4133, -122.146, 'https://www.broadcom.com'],
    ['Oracle', 'Software / Cloud', 'Austin, US', 30.24, -97.73, 'https://www.oracle.com'],
    ['Intel', 'Semiconductors', 'Santa Clara, US', 37.3875, -121.9637, 'https://www.intel.com'],
    ['AMD', 'Semiconductors', 'Santa Clara, US', 37.3826, -121.9711, 'https://www.amd.com'],
    ['Cisco', 'Networking', 'San Jose, US', 37.4089, -121.953, 'https://www.cisco.com'],
    ['Qualcomm', 'Semiconductors', 'San Diego, US', 32.896, -117.1958, 'https://www.qualcomm.com'],
    ['Adobe', 'Software', 'San Jose, US', 37.3307, -121.8937, 'https://www.adobe.com'],
    ['Salesforce', 'Software / Cloud', 'San Francisco, US', 37.7897, -122.3972, 'https://www.salesforce.com'],
    ['OpenAI', 'AI', 'San Francisco, US', 37.7623, -122.4148, 'https://openai.com'],
    ['Anthropic', 'AI', 'San Francisco, US', 37.7797, -122.4041, 'https://www.anthropic.com'],
    ['Netflix', 'Media / Tech', 'Los Gatos, US', 37.2566, -121.9638, 'https://www.netflix.com'],
    ['IBM', 'Software / Cloud', 'Armonk, US', 41.1086, -73.7207, 'https://www.ibm.com'],
    ['TSMC', 'Semiconductors', 'Hsinchu, Taiwan', 24.7736, 121.0122, 'https://www.tsmc.com'],
    ['Samsung Electronics', 'Big Tech', 'Suwon, South Korea', 37.258, 127.053, 'https://www.samsung.com'],
    ['SK hynix', 'Semiconductors', 'Icheon, South Korea', 37.2393, 127.4835, 'https://www.skhynix.com'],
    ['Sony', 'Electronics / Media', 'Tokyo, Japan', 35.6195, 139.74, 'https://www.sony.com'],
    ['Nintendo', 'Games', 'Kyoto, Japan', 34.9707, 135.7562, 'https://www.nintendo.com'],
    ['Tencent', 'Big Tech', 'Shenzhen, China', 22.5404, 113.9345, 'https://www.tencent.com'],
    ['Alibaba', 'Big Tech', 'Hangzhou, China', 30.2817, 120.015, 'https://www.alibabagroup.com'],
    ['ByteDance', 'Big Tech', 'Beijing, China', 39.9897, 116.3104, 'https://www.bytedance.com'],
    ['Huawei', 'Telecom / Tech', 'Shenzhen, China', 22.6556, 114.0596, 'https://www.huawei.com'],
    ['Baidu', 'Big Tech', 'Beijing, China', 40.0566, 116.3077, 'https://ir.baidu.com'],
    ['Xiaomi', 'Electronics', 'Beijing, China', 40.0326, 116.3005, 'https://www.mi.com'],
    ['SAP', 'Software', 'Walldorf, Germany', 49.2933, 8.642, 'https://www.sap.com'],
    ['ASML', 'Semiconductors', 'Veldhoven, Netherlands', 51.4085, 5.4141, 'https://www.asml.com'],
    ['Arm', 'Semiconductors', 'Cambridge, UK', 52.195, 0.139, 'https://www.arm.com'],
    ['Spotify', 'Media / Tech', 'Stockholm, Sweden', 59.3326, 18.0649, 'https://www.spotify.com'],
    ['Shopify', 'Software', 'Ottawa, Canada', 45.4215, -75.6972, 'https://www.shopify.com'],
    ['Infosys', 'IT services', 'Bengaluru, India', 12.8456, 77.6603, 'https://www.infosys.com'],
    ['Saudi Aramco', 'Energy', 'Dhahran, Saudi Arabia', 26.3106, 50.1288, 'https://www.aramco.com'],
    ['Berkshire Hathaway', 'Conglomerate', 'Omaha, US', 41.2626, -95.9325, 'https://www.berkshirehathaway.com'],
    ['JPMorgan Chase', 'Banking', 'New York, US', 40.7557, -73.9753, 'https://www.jpmorganchase.com'],
    ['Visa', 'Payments', 'San Francisco, US', 37.7893, -122.399, 'https://www.visa.com'],
    ['Walmart', 'Retail', 'Bentonville, US', 36.3625, -94.2163, 'https://corporate.walmart.com'],
    ['Exxon Mobil', 'Energy', 'Spring, US', 30.097, -95.429, 'https://corporate.exxonmobil.com'],
    ['Eli Lilly', 'Pharma', 'Indianapolis, US', 39.757, -86.152, 'https://www.lilly.com'],
    ['Coca-Cola', 'Consumer', 'Atlanta, US', 33.7712, -84.3963, 'https://www.coca-colacompany.com'],
    ['Novo Nordisk', 'Pharma', 'Bagsværd, Denmark', 55.755, 12.456, 'https://www.novonordisk.com'],
    ['LVMH', 'Luxury', 'Paris, France', 48.867, 2.307, 'https://www.lvmh.com'],
    ['Nestlé', 'Consumer', 'Vevey, Switzerland', 46.459, 6.846, 'https://www.nestle.com'],
    ['Roche', 'Pharma', 'Basel, Switzerland', 47.5596, 7.605, 'https://www.roche.com'],
    ['Shell', 'Energy', 'London, UK', 51.5034, -0.1153, 'https://www.shell.com'],
    ['HSBC', 'Banking', 'London, UK', 51.505, -0.019, 'https://www.hsbc.com'],
    ['Siemens', 'Industrial', 'Munich, Germany', 48.142, 11.57, 'https://www.siemens.com'],
    ['Volkswagen', 'Automotive', 'Wolfsburg, Germany', 52.4296, 10.7865, 'https://www.volkswagen-group.com'],
    ['Toyota', 'Automotive', 'Toyota City, Japan', 35.082, 137.156, 'https://global.toyota'],
    ['Reliance Industries', 'Conglomerate', 'Mumbai, India', 19.054, 72.857, 'https://www.ril.com'],
    ['Tata Group', 'Conglomerate', 'Mumbai, India', 18.932, 72.834, 'https://www.tata.com'],
    ['ICBC', 'Banking', 'Beijing, China', 39.907, 116.361, 'https://www.icbc-ltd.com'],
    ['PetroChina', 'Energy', 'Beijing, China', 39.924, 116.446, 'http://www.petrochina.com.cn'],
  ];

  // Cloud regions by metro: [metro, lat, lon, [regions]]
  const DATACENTERS = [
    ['Northern Virginia, US', 39.04, -77.49, ['AWS us-east-1', 'Azure East US', 'Google us-east4', 'Oracle us-ashburn-1']],
    ['Ohio, US', 39.96, -83.0, ['AWS us-east-2', 'Google us-east5']],
    ['Moncks Corner, US', 33.06, -80.04, ['Google us-east1']],
    ['Boardman, Oregon, US', 45.84, -119.7, ['AWS us-west-2']],
    ['The Dalles, Oregon, US', 45.6, -121.18, ['Google us-west1']],
    ['San Jose, US', 37.34, -121.89, ['AWS us-west-1', 'Oracle us-sanjose-1']],
    ['Quincy, Washington, US', 47.23, -119.85, ['Azure West US 2']],
    ['Council Bluffs, Iowa, US', 41.26, -95.86, ['Google us-central1']],
    ['Des Moines, Iowa, US', 41.59, -93.62, ['Azure Central US']],
    ['Dallas, US', 32.78, -96.8, ['Google us-south1']],
    ['San Antonio, US', 29.42, -98.49, ['Azure South Central US']],
    ['Phoenix, US', 33.45, -112.07, ['Azure West US 3', 'Oracle us-phoenix-1']],
    ['Las Vegas, US', 36.17, -115.14, ['Google us-west4']],
    ['Salt Lake City, US', 40.76, -111.89, ['Google us-west3']],
    ['Los Angeles, US', 34.05, -118.24, ['Google us-west2']],
    ['Chicago, US', 41.88, -87.63, ['Azure North Central US', 'Oracle us-chicago-1']],
    ['Toronto, Canada', 43.65, -79.38, ['Google northamerica-northeast2', 'Azure Canada Central', 'Oracle ca-toronto-1']],
    ['Montreal, Canada', 45.5, -73.57, ['AWS ca-central-1', 'Google northamerica-northeast1']],
    ['Calgary, Canada', 51.05, -114.07, ['AWS ca-west-1']],
    ['Querétaro, Mexico', 20.59, -100.39, ['AWS mx-central-1', 'Azure Mexico Central']],
    ['São Paulo, Brazil', -23.55, -46.63, ['AWS sa-east-1', 'Google southamerica-east1', 'Azure Brazil South']],
    ['Santiago, Chile', -33.45, -70.67, ['Google southamerica-west1']],
    ['Dublin, Ireland', 53.35, -6.26, ['AWS eu-west-1', 'Azure North Europe']],
    ['London, UK', 51.51, -0.13, ['AWS eu-west-2', 'Google europe-west2', 'Azure UK South']],
    ['Frankfurt, Germany', 50.11, 8.68, ['AWS eu-central-1', 'Google europe-west3', 'Azure Germany West Central', 'Oracle eu-frankfurt-1']],
    ['Amsterdam, Netherlands', 52.37, 4.9, ['Azure West Europe']],
    ['Eemshaven, Netherlands', 53.44, 6.83, ['Google europe-west4']],
    ['St. Ghislain, Belgium', 50.47, 3.82, ['Google europe-west1']],
    ['Paris, France', 48.86, 2.35, ['AWS eu-west-3', 'Google europe-west9', 'Azure France Central']],
    ['Stockholm, Sweden', 59.33, 18.07, ['AWS eu-north-1']],
    ['Gävle, Sweden', 60.67, 17.14, ['Azure Sweden Central']],
    ['Hamina, Finland', 60.57, 27.2, ['Google europe-north1']],
    ['Oslo, Norway', 59.91, 10.75, ['Azure Norway East']],
    ['Zurich, Switzerland', 47.38, 8.54, ['AWS eu-central-2', 'Google europe-west6', 'Azure Switzerland North']],
    ['Milan, Italy', 45.46, 9.19, ['AWS eu-south-1', 'Google europe-west8', 'Azure Italy North']],
    ['Madrid, Spain', 40.42, -3.7, ['Google europe-southwest1', 'Azure Spain Central']],
    ['Aragón, Spain', 41.65, -0.88, ['AWS eu-south-2']],
    ['Warsaw, Poland', 52.23, 21.01, ['Google europe-central2', 'Azure Poland Central']],
    ['Tel Aviv, Israel', 32.08, 34.78, ['AWS il-central-1', 'Google me-west1', 'Azure Israel Central']],
    ['Bahrain', 26.07, 50.56, ['AWS me-south-1']],
    ['Dubai, UAE', 25.2, 55.27, ['AWS me-central-1', 'Azure UAE North']],
    ['Doha, Qatar', 25.29, 51.53, ['Google me-central1', 'Azure Qatar Central']],
    ['Dammam, Saudi Arabia', 26.43, 50.1, ['Google me-central2']],
    ['Johannesburg, South Africa', -26.2, 28.05, ['Google africa-south1', 'Azure South Africa North']],
    ['Cape Town, South Africa', -33.92, 18.42, ['AWS af-south-1']],
    ['Mumbai, India', 19.08, 72.88, ['AWS ap-south-1', 'Google asia-south1', 'Azure West India']],
    ['Hyderabad, India', 17.39, 78.49, ['AWS ap-south-2']],
    ['Pune, India', 18.52, 73.86, ['Azure Central India']],
    ['Delhi, India', 28.61, 77.21, ['Google asia-south2']],
    ['Chennai, India', 13.08, 80.27, ['Azure South India']],
    ['Singapore', 1.35, 103.82, ['AWS ap-southeast-1', 'Google asia-southeast1', 'Azure Southeast Asia', 'Oracle ap-singapore-1']],
    ['Jakarta, Indonesia', -6.21, 106.85, ['AWS ap-southeast-3', 'Google asia-southeast2', 'Azure Indonesia Central']],
    ['Kuala Lumpur, Malaysia', 3.14, 101.69, ['AWS ap-southeast-5', 'Azure Malaysia West']],
    ['Bangkok, Thailand', 13.76, 100.5, ['AWS ap-southeast-7']],
    ['Hong Kong', 22.32, 114.17, ['AWS ap-east-1', 'Google asia-east2', 'Azure East Asia']],
    ['Changhua, Taiwan', 24.07, 120.54, ['Google asia-east1']],
    ['Tokyo, Japan', 35.68, 139.69, ['AWS ap-northeast-1', 'Google asia-northeast1', 'Azure Japan East', 'Oracle ap-tokyo-1']],
    ['Osaka, Japan', 34.69, 135.5, ['AWS ap-northeast-3', 'Google asia-northeast2', 'Azure Japan West']],
    ['Seoul, South Korea', 37.57, 126.98, ['AWS ap-northeast-2', 'Google asia-northeast3', 'Azure Korea Central']],
    ['Sydney, Australia', -33.87, 151.21, ['AWS ap-southeast-2', 'Google australia-southeast1', 'Azure Australia East']],
    ['Melbourne, Australia', -37.81, 144.96, ['AWS ap-southeast-4', 'Google australia-southeast2', 'Azure Australia Southeast']],
    ['Auckland, New Zealand', -36.85, 174.76, ['AWS ap-southeast-6', 'Azure New Zealand North']],
    ['Beijing, China', 39.9, 116.4, ['AWS cn-north-1', 'Azure China North', 'Alibaba Cloud cn-beijing']],
    ['Zhongwei, Ningxia, China', 37.51, 105.19, ['AWS cn-northwest-1']],
    ['Hangzhou, China', 30.27, 120.16, ['Alibaba Cloud cn-hangzhou']],
    ['Shanghai, China', 31.23, 121.47, ['Alibaba Cloud cn-shanghai', 'Azure China East']],
  ];

  // Armed conflicts and confrontations between countries, drawn as arcs between
  // the two sides' capitals. Curated by hand: no free live source names the
  // sides (UCDP needs a token, ACLED a licence), so each tooltip links to live news.
  // level: war | clashes | tension. Last reviewed mid-2026.
  const CONFLICT_REVIEWED = 'mid-2026';
  const PLACES = {
    RU: ['Russia', 37.617, 55.756], UA: ['Ukraine', 30.523, 50.45], IL: ['Israel', 34.9, 31.6],
    PS: ['Gaza', 34.45, 31.45], LB: ['Lebanon', 35.502, 33.894], IR: ['Iran', 51.389, 35.689],
    YE: ['Yemen', 44.191, 15.369], IN: ['India', 77.209, 28.614], PK: ['Pakistan', 73.048, 33.684],
    AF: ['Afghanistan', 69.207, 34.555], CD: ['DR Congo', 15.266, -4.441], RW: ['Rwanda', 30.062, -1.944],
    TH: ['Thailand', 100.502, 13.756], KH: ['Cambodia', 104.928, 11.556], US: ['United States', -77.037, 38.907],
    VE: ['Venezuela', -66.904, 10.48], CN: ['China', 116.407, 39.904], TW: ['Taiwan', 121.565, 25.033],
    ET: ['Ethiopia', 38.74, 9.03], ER: ['Eritrea', 38.925, 15.322],
  };
  const CONFLICTS = [
    ['RU', 'UA', 'war', 'Full-scale war since February 2022.'],
    ['CD', 'RW', 'war', 'Fighting in eastern DR Congo with the Rwanda-backed M23 rebels; 2025 peace deals have not stopped it.'],
    ['IL', 'PS', 'clashes', 'War since October 2023; a ceasefire from October 2025 with repeated strikes.'],
    ['IL', 'LB', 'clashes', 'Ceasefire with Hezbollah since November 2024; Israeli strikes continue.'],
    ['IL', 'YE', 'clashes', 'Houthi missile and drone attacks on Israel and Israeli strikes on Yemen since 2023.'],
    ['AF', 'PK', 'clashes', 'Deadly border fighting and Pakistani air strikes in October 2025; fragile truce.'],
    ['TH', 'KH', 'clashes', 'Border fighting in July and December 2025.'],
    ['US', 'VE', 'clashes', 'US military strikes and pressure since late 2025.'],
    ['IL', 'IR', 'tension', 'Direct strikes in 2024 and a 12-day war in June 2025; ceasefire since.'],
    ['US', 'IR', 'tension', 'US strikes on Iranian nuclear sites in June 2025.'],
    ['IN', 'PK', 'tension', 'Missile and drone strikes in May 2025; ceasefire, Kashmir still disputed.'],
    ['CN', 'TW', 'tension', 'Chinese military pressure and large drills around Taiwan.'],
    ['ET', 'ER', 'tension', 'Troop build-ups and threats of war since 2025.'],
  ];
  const LEVEL = {
    war: { label: 'Active war', color: '#ff3b52', width: 2.6, dash: [] },
    clashes: { label: 'Armed clashes', color: '#ff8a3d', width: 2.1, dash: [] },
    tension: { label: 'Military tension', color: '#ffd24a', width: 1.6, dash: [5, 4] },
  };

  const LAYERS = {
    war: { id: 'toggle-conflicts', color: '#ff3b52', on: true },
    co: { id: 'toggle-companies', color: '#ffc940', on: true },
    dc: { id: 'toggle-datacenters', color: '#b28cff', on: false },
    out: { id: 'toggle-outages', color: '#ff4d5e', on: true },
    cab: { id: 'toggle-cables', color: '#3fd0c9', on: false },
    ix: { id: 'toggle-ix', color: '#7ee787', on: false },
  };
  const remote = { out: null, cab: null, ix: null, dc: null };      // fetched data
  const loading = {};
  let canvas = null, hits = [], segs = [];

  const anyOn = () => Object.values(LAYERS).some((l) => l.on);

  /* ---- data ---- */
  let centroids = null;    // ISO2 -> [lon, lat] (largest polygon's centre)
  function countryCentroids() {
    if (centroids) return centroids;
    centroids = {};
    for (const f of WORLD_GEOJSON.features) {
      const cc = ISO3_TO_ISO2[f.id];
      if (!cc) continue;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      let best = null, bestN = 0;
      for (const p of polys) if (p[0].length > bestN) { bestN = p[0].length; best = p[0]; }
      if (!best) continue;
      let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
      for (const [x, y] of best) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      centroids[cc.toUpperCase()] = [(x0 + x1) / 2, (y0 + y1) / 2];
    }
    return centroids;
  }

  async function load(key) {
    if (remote[key] || loading[key]) return;
    loading[key] = true;
    setCount(key, ' · …');
    try {
      const k = { out: 'outages', cab: 'cables', ix: 'ix', dc: 'dc' }[key];
      const d = await fetch('/api/infra?k=' + k).then((r) => r.json());
      if (d.error) throw new Error(d.error);
      remote[key] = d;
      if (key === 'out') {
        const c = countryCentroids();
        d.pts = d.outages.filter((o) => c[o.cc]).map((o) => ({ ...o, lon: c[o.cc][0], lat: c[o.cc][1] }));
      }
      updateCounts();
      markGlobeDirty();
    } catch (e) {
      setCount(key, ' · unavailable');
      setTimeout(() => { loading[key] = false; if (LAYERS[key].on) load(key); }, 15000);
      return;
    }
    loading[key] = false;
  }

  function setCount(key, txt) {
    const el = document.querySelector('#' + LAYERS[key].id + ' .lt-n');
    if (el) el.textContent = txt;
  }
  function updateCounts() {
    setCount('co', LAYERS.co.on ? ' · ' + COMPANIES.length : '');
    setCount('war', LAYERS.war.on ? ' · ' + CONFLICTS.length : '');
    if (remote.dc) setCount('dc', LAYERS.dc.on ? ' · ' + remote.dc.facilities.length.toLocaleString('en-US') : '');
    if (remote.out) setCount('out', LAYERS.out.on ? ' · ' + remote.out.outages.length : '');
    if (remote.cab) setCount('cab', LAYERS.cab.on ? ' · ' + remote.cab.cables.length : '');
    if (remote.ix) setCount('ix', LAYERS.ix.on ? ' · ' + remote.ix.exchanges.length : '');
  }

  /* ---- drawing ---- */
  function projector(m, dpr) {
    const s = m.s * dpr, cw = canvas.width, ch = canvas.height;
    const offX = (cw - W * s) / 2, offY = (ch - H * s) / 2;
    const gl = state.globe, R = globeR();
    const cosp0 = Math.cos(gl.lat * RAD), sinp0 = Math.sin(gl.lat * RAD), lon0 = gl.lon;
    return (lon, lat) => {
      const lam = (lon - lon0) * RAD, phi = lat * RAD;
      const cosp = Math.cos(phi), sinp = Math.sin(phi), cosl = Math.cos(lam);
      if (sinp0 * sinp + cosp0 * cosp * cosl < 0) return null;       // far side
      return [offX + (GX + R * cosp * Math.sin(lam)) * s, offY + (GY - R * (cosp0 * sinp - sinp0 * cosp * cosl)) * s];
    };
  }

  function draw() {
    if (!canvas) return;
    const m = stageMetrics();
    if (!m.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(m.w * dpr), ch = Math.round(m.h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    hits = []; segs = [];
    if (!anyOn() || !state.globe.on) return;
    const P = projector(m, dpr);
    const zoomed = globeTileZoom >= 5;

    // cables first, under the points
    if (LAYERS.cab.on && remote.cab) {
      ctx.lineWidth = (zoomed ? 1.6 : 1.1) * dpr;
      ctx.globalAlpha = 0.85;
      for (const c of remote.cab.cables) {
        const ref = c._ref || (c._ref = { kind: 'cab', d: c });
        ctx.strokeStyle = c.color || LAYERS.cab.color;
        ctx.beginPath();
        for (const line of c.lines) {
          let prev = null;
          for (const [lon, lat] of line) {
            const p = P(lon, lat);
            if (p && prev && Math.abs(p[0] - prev[0]) < cw / 3) {
              ctx.lineTo(p[0], p[1]);
              if (segs.length < 60000) segs.push(prev[0] / dpr, prev[1] / dpr, p[0] / dpr, p[1] / dpr, ref);
            } else if (p) ctx.moveTo(p[0], p[1]);
            prev = p;
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (zoomed) dots(ctx, P, dpr, remote.cab.landings.map((l) => ({ lon: l[0], lat: l[1], name: l[2], kind: 'land' })), 3, '#e8fbff', 'land');
    }
    if (LAYERS.ix.on && remote.ix) {
      const pts = remote.ix.exchanges.map((x) => ({ id: x[0], lat: x[1], lon: x[2], name: x[3], city: x[4], cc: x[5], nets: x[6] }));
      dots(ctx, P, dpr, pts, (p) => 3 + Math.min(5, Math.sqrt(p.nets) / 4.5), LAYERS.ix.color, 'ix');
    }
    if (LAYERS.dc.on && remote.dc) {
      const pts = remote.dc.pts || (remote.dc.pts = remote.dc.facilities.map((f) => ({ id: f[0], lat: f[1], lon: f[2], name: f[3], org: f[4], city: f[5], cc: f[6], nets: f[7] })));
      ctx.globalAlpha = 0.85;
      dots(ctx, P, dpr, pts, (p) => 1.8 + Math.min(3.5, Math.sqrt(p.nets) / 7), '#9f7cf0', 'fac');
      ctx.globalAlpha = 1;
    }
    if (LAYERS.dc.on) {
      const pts = DATACENTERS.map((d) => ({ metro: d[0], lat: d[1], lon: d[2], regions: d[3] }));
      squares(ctx, P, dpr, pts, (p) => 4.5 + p.regions.length * 1.1, LAYERS.dc.color, 'dc');
    }
    if (LAYERS.out.on && remote.out && remote.out.pts) {
      // size and strength by confidence; a hollow centre means the disruption has ended
      const look = { high: [17, 0.4, 2.4, []], medium: [13, 0.28, 2, []], low: [10, 0.12, 1.4, [3, 3]] };
      for (const o of remote.out.pts) {
        const p = P(o.lon, o.lat);
        if (!p) continue;
        const [rad, fill, lw, dash] = look[o.conf] || look.medium;
        const r = rad * dpr;
        ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 6.283);
        ctx.fillStyle = 'rgba(255,77,94,' + fill + ')'; ctx.fill();
        ctx.setLineDash(dash.map((v) => v * dpr));
        ctx.globalAlpha = o.conf === 'low' ? 0.75 : 1;
        ctx.lineWidth = lw * dpr; ctx.strokeStyle = LAYERS.out.color; ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(p[0], p[1], 3.6 * dpr, 0, 6.283);
        if (o.ongoing) { ctx.fillStyle = '#fff'; ctx.fill(); }
        else { ctx.lineWidth = 1.4 * dpr; ctx.strokeStyle = '#fff'; ctx.stroke(); }
        hits.push({ kind: 'out', d: o, x: p[0] / dpr, y: p[1] / dpr, r: r / dpr + 2 });
      }
    }
    if (LAYERS.war.on) drawConflicts(ctx, m, dpr);
    if (LAYERS.co.on) {
      const pts = COMPANIES.map((c) => ({ name: c[0], sector: c[1], city: c[2], lat: c[3], lon: c[4], url: c[5] }));
      diamonds(ctx, P, dpr, pts, 7.5, LAYERS.co.color, 'co', zoomed);
    }
  }

  // Conflict arcs: a great circle between the capitals, lifted off the globe in
  // the middle so it reads as a link rather than a border.
  function drawConflicts(ctx, m, dpr) {
    const s = m.s * dpr, offX = (canvas.width - W * s) / 2, offY = (canvas.height - H * s) / 2;
    const gl = state.globe, R = globeR();
    const cosp0 = Math.cos(gl.lat * RAD), sinp0 = Math.sin(gl.lat * RAD);
    const vec = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
    // project a point at height k (1 = surface); null when the globe hides it
    const proj = (v, k) => {
      const phi = Math.asin(Math.max(-1, Math.min(1, v[2]))), lam = Math.atan2(v[1], v[0]) - gl.lon * RAD;
      const cosp = Math.cos(phi), sinp = Math.sin(phi), cosl = Math.cos(lam);
      const dx = R * k * cosp * Math.sin(lam), dy = -R * k * (cosp0 * sinp - sinp0 * cosp * cosl);
      if (sinp0 * sinp + cosp0 * cosp * cosl < 0 && Math.hypot(dx, dy) < R) return null;
      return [offX + (GX + dx) * s, offY + (GY + dy) * s];
    };
    for (const c of CONFLICTS) {
      const A = PLACES[c[0]], B = PLACES[c[1]], L = LEVEL[c[2]];
      const a = vec(A[1], A[2]), b = vec(B[1], B[2]);
      const om = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      const lift = Math.min(0.22, 0.05 + om * 0.18), n = Math.max(12, Math.round(om * 60));
      const ref = c._ref || (c._ref = { kind: 'war', d: { a: A, b: B, level: c[2], text: c[3] } });
      ctx.beginPath();
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const f1 = om ? Math.sin((1 - t) * om) / Math.sin(om) : 1 - t, f2 = om ? Math.sin(t * om) / Math.sin(om) : t;
        const v = [a[0] * f1 + b[0] * f2, a[1] * f1 + b[1] * f2, a[2] * f1 + b[2] * f2];
        const len = Math.hypot(v[0], v[1], v[2]) || 1;
        const p = proj([v[0] / len, v[1] / len, v[2] / len], 1 + lift * Math.sin(Math.PI * t));
        if (p && prev) { ctx.lineTo(p[0], p[1]); segs.push(prev[0] / dpr, prev[1] / dpr, p[0] / dpr, p[1] / dpr, ref); }
        else if (p) ctx.moveTo(p[0], p[1]);
        prev = p;
      }
      ctx.setLineDash(L.dash.map((v) => v * dpr));
      ctx.lineCap = 'round';
      ctx.lineWidth = (L.width + 2.5) * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
      ctx.lineWidth = L.width * dpr; ctx.strokeStyle = L.color; ctx.stroke();
      ctx.setLineDash([]);
      for (const end of [a, b]) {
        const p = proj(end, 1);
        if (!p) continue;
        ctx.beginPath(); ctx.arc(p[0], p[1], 3.4 * dpr, 0, 6.283);
        ctx.fillStyle = L.color; ctx.fill(); ctx.lineWidth = 1.2 * dpr; ctx.strokeStyle = 'rgba(6,8,12,0.9)'; ctx.stroke();
      }
    }
  }

  function dots(ctx, P, dpr, pts, rad, color, kind) {
    ctx.beginPath();
    const list = [];
    for (const d of pts) {
      const p = P(d.lon, d.lat);
      if (!p) continue;
      const r = (typeof rad === 'function' ? rad(d) : rad) * dpr;
      ctx.moveTo(p[0] + r, p[1]); ctx.arc(p[0], p[1], r, 0, 6.283);
      list.push({ kind, d, x: p[0] / dpr, y: p[1] / dpr, r: Math.max(5, r / dpr + 2) });
    }
    ctx.fillStyle = color; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 0.8 * dpr; ctx.strokeStyle = 'rgba(6,8,12,0.9)'; ctx.stroke();
    hits.push(...list);
  }
  function squares(ctx, P, dpr, pts, size, color, kind) {
    for (const d of pts) {
      const p = P(d.lon, d.lat);
      if (!p) continue;
      const s = size(d) * dpr;
      ctx.fillStyle = color; ctx.fillRect(p[0] - s, p[1] - s, s * 2, s * 2);
      ctx.lineWidth = 1 * dpr; ctx.strokeStyle = 'rgba(6,8,12,0.95)'; ctx.strokeRect(p[0] - s, p[1] - s, s * 2, s * 2);
      hits.push({ kind, d, x: p[0] / dpr, y: p[1] / dpr, r: s / dpr + 3 });
    }
  }
  function diamonds(ctx, P, dpr, pts, size, color, kind, labels) {
    ctx.font = (600 * 1) + ' ' + (10.5 * dpr) + 'px Inter, system-ui, sans-serif';
    for (const d of pts) {
      const p = P(d.lon, d.lat);
      if (!p) continue;
      const s = size * dpr;
      ctx.beginPath(); ctx.moveTo(p[0], p[1] - s); ctx.lineTo(p[0] + s, p[1]); ctx.lineTo(p[0], p[1] + s); ctx.lineTo(p[0] - s, p[1]); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1.4 * dpr; ctx.strokeStyle = 'rgba(6,8,12,0.95)'; ctx.stroke();
      if (labels) {
        ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(d.name, p[0] + s + 4 * dpr, p[1] + 3.5 * dpr);
        ctx.fillStyle = '#fff'; ctx.fillText(d.name, p[0] + s + 4 * dpr, p[1] + 3.5 * dpr);
      }
      hits.push({ kind, d, x: p[0] / dpr, y: p[1] / dpr, r: s / dpr + 4 });
    }
  }

  /* ---- hover / click ---- */
  function under(cx, cy) {
    let best = null, bestD = Infinity;
    for (let i = hits.length - 1; i >= 0; i--) {            // last drawn = on top
      const h = hits[i], d = Math.hypot(h.x - cx, h.y - cy);
      if (d < h.r && d < bestD) { best = h; bestD = d; }
    }
    if (best) return best;
    // a cable line within 4 px
    for (let i = 0; i < segs.length; i += 5) {
      const x1 = segs[i], y1 = segs[i + 1], x2 = segs[i + 2], y2 = segs[i + 3];
      const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / l2));
      if (Math.hypot(cx - (x1 + t * dx), cy - (y1 + t * dy)) < 4) return segs[i + 4];
    }
    return null;
  }
  const esc = (s) => escapeHtml(String(s == null ? '' : s));
  const chip = (txt, color) => '<span class="tt-sev" style="background:' + color + '22;color:' + color + ';border:1px solid ' + color + '77">' + esc(txt) + '</span>';
  function tip(h) {
    const d = h.d;
    switch (h.kind) {
      case 'co': return '<div class="tt-title">' + esc(d.name) + '</div><div class="tt-meta">' + esc(d.sector) + ' · HQ ' + esc(d.city) + '</div>' + chip('Click for website', LAYERS.co.color);
      case 'dc': return '<div class="tt-title">Cloud regions · ' + esc(d.metro) + '</div><div class="tt-meta">' + d.regions.map(esc).join('<br>') + '</div>' + chip(d.regions.length + ' region' + (d.regions.length > 1 ? 's' : ''), LAYERS.dc.color);
      case 'out': return outageTip(d);
      case 'fac': return '<div class="tt-title">' + esc(d.name) + '</div><div class="tt-meta">Data center' + (d.org && d.name.indexOf(d.org.split(/[ ,]/)[0]) < 0 ? ' · ' + esc(d.org) : '') + '<br>' + esc([d.city, regionName(d.cc)].filter(Boolean).join(', ')) + (d.nets ? '<br>' + d.nets + ' networks present' : '') + ' · PeeringDB</div>' + chip('Click for details', LAYERS.dc.color);
      case 'war': {
        const L = LEVEL[d.level];
        return '<div class="tt-title">' + esc(d.a[0]) + ' – ' + esc(d.b[0]) + '</div>' + chip(L.label, L.color)
          + '<div class="tt-meta" style="margin-top:4px">' + esc(d.text) + '<br>Curated list, last reviewed ' + CONFLICT_REVIEWED + ' · click for the latest news</div>';
      }
      case 'cab': return '<div class="tt-title">' + esc(d.name) + '</div><div class="tt-meta">Submarine cable · © TeleGeography, CC BY-NC-SA</div>' + chip('Click for details', LAYERS.cab.color);
      case 'land': return '<div class="tt-title">' + esc(d.name) + '</div><div class="tt-meta">Cable landing point</div>';
      case 'ix': return '<div class="tt-title">' + esc(d.name) + '</div><div class="tt-meta">Internet exchange · ' + esc([d.city, regionName(d.cc)].filter(Boolean).join(', ')) + '<br>' + d.nets + ' connected networks · PeeringDB</div>' + chip('Click for details', LAYERS.ix.color);
    }
    return '';
  }
  const CONF = { high: ['High confidence', '#ff4d5e'], medium: ['Medium confidence', '#ffb020'], low: ['Low confidence', '#8a8a8a'] };
  function ago(t) {
    const h = (Date.now() / 1000 - t) / 3600;
    return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min ago' : h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago';
  }
  function span(sec) {
    const h = sec / 3600;
    return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 48 ? (Math.round(h * 10) / 10) + ' h' : Math.round(h / 24) + ' days';
  }
  function utc(t) {
    return new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
  }
  function outageTip(d) {
    const [cl, cc] = CONF[d.conf] || CONF.medium;
    const rows = [];
    if (d.signals && d.signals.length) rows.push('Signal' + (d.signals.length > 1 ? 's' : '') + ': ' + d.signals.map(esc).join(', '));
    if (d.start) {
      rows.push('Started ' + utc(d.start) + ' (' + ago(d.start) + ')');
      rows.push(d.ongoing ? 'Still ongoing · ' + span(Date.now() / 1000 - d.start) + ' so far' : 'Ended ' + ago(d.end) + ' · lasted ' + span(d.end - d.start));
    }
    return '<div class="tt-title">' + flagImg(d.cc.toLowerCase()) + ' ' + esc(d.name) + ' · internet disruption</div>'
      + '<div class="tt-meta">' + rows.join('<br>') + '</div>'
      + chip(cl, cc) + '<div class="tt-meta" style="margin-top:4px">' + esc(d.why || '') + '<br>Automatic detection by IODA (Georgia Tech) · click for its graphs</div>';
  }
  function link(h) {
    const d = h.d;
    switch (h.kind) {
      case 'co': return d.url;
      case 'out': return 'https://ioda.inetintel.cc.gatech.edu/country/' + encodeURIComponent(d.cc);
      case 'fac': return 'https://www.peeringdb.com/fac/' + d.id;
      case 'war': return 'https://news.google.com/search?q=' + encodeURIComponent(d.a[0] + ' ' + d.b[0] + ' conflict') + '&hl=en';
      case 'cab': return 'https://www.submarinecablemap.com/submarine-cable/' + encodeURIComponent(d.id);
      case 'ix': return 'https://www.peeringdb.com/ix/' + d.id;
    }
    return null;
  }

  /* ---- wiring ---- */
  /* ---- "Active conflicts" panel under the storm list ---- */
  let warPanel = null;
  function buildWarPanel() {
    const storms = document.getElementById('storm-list');
    if (!storms) return;
    warPanel = document.createElement('div');
    warPanel.className = 'storm-list conflict-list';
    warPanel.id = 'conflict-list';
    warPanel.innerHTML = '<div class="sl-head"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/></svg> Active conflicts<span class="cl-n"> · ' + CONFLICTS.length + '</span></div>'
      + '<div class="sl-body">' + CONFLICTS.map((c, i) => {
        const A = PLACES[c[0]], B = PLACES[c[1]], L = LEVEL[c[2]];
        return '<div class="sl-item" data-i="' + i + '" title="' + esc(c[3]) + '"><span class="sl-dot" style="background:' + L.color + '"></span>'
          + '<span class="sl-text"><span class="sl-name">' + esc(A[0]) + ' – ' + esc(B[0]) + '</span>'
          + '<span class="sl-meta">' + L.label + '</span></span></div>';
      }).join('') + '</div>'
      + '<div class="cl-foot">Curated · reviewed ' + CONFLICT_REVIEWED + '</div>';
    storms.after(warPanel);
    warPanel.querySelectorAll('.sl-item').forEach((row) => {
      row.onclick = () => {
        const c = CONFLICTS[+row.dataset.i], A = PLACES[c[0]], B = PLACES[c[1]];
        if (!state.globe.on) { const g = $('#mode-globe'); if (g) g.click(); }
        // midpoint of the great circle between the two capitals
        const v = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
        const a = v(A[1], A[2]), b = v(B[1], B[2]), m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
        const lat = Math.atan2(m[2], Math.hypot(m[0], m[1])) / RAD, lon = Math.atan2(m[1], m[0]) / RAD;
        const far = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));   // radians apart
        rotateTo(lon, lat, far > 1 ? 1 : far > 0.4 ? 1.6 : 2.4, far > 1 ? 3 : 5);
      };
    });
  }

  function sync() {
    if (warPanel) warPanel.classList.toggle('show', LAYERS.war.on);
    const show = anyOn() && state.globe.on;
    if (canvas) canvas.style.display = show ? 'block' : 'none';
    if (!show && canvas) { const c = canvas.getContext('2d'); c.clearRect(0, 0, canvas.width, canvas.height); hits = []; segs = []; }
  }
  // called from app.js's frame loop and mode switch
  window.infraFrame = (globeMoved) => { if (anyOn() && globeMoved) draw(); };
  window.infraSync = sync;

  function init() {
    buildWarPanel();
    canvas = document.createElement('canvas');
    canvas.className = 'cam-canvas infra-canvas';
    const fc = stage.querySelector('.flight-canvas');
    stage.insertBefore(canvas, fc || null);          // under the aircraft
    for (const [key, L] of Object.entries(LAYERS)) {
      const el = document.getElementById(L.id);
      if (!el) continue;
      el.addEventListener('click', () => {
        L.on = !L.on;
        el.classList.toggle('off', !L.on);
        if (L.on) {
          if (!state.globe.on) { const g = $('#mode-globe'); if (g) g.click(); }
          if (key in remote) load(key);
        }
        updateCounts();
        sync();
        draw();
      });
    }
    // layers that start on
    for (const [key, L] of Object.entries(LAYERS)) {
      if (!L.on) continue;
      const el = document.getElementById(L.id);
      if (el) el.classList.remove('off');
      if (key in remote) load(key);
    }
    updateCounts();
    sync();
    stage.addEventListener('mousemove', (e) => {
      if (!hits.length && !segs.length) return;
      const r = stage.getBoundingClientRect();
      const h = under(e.clientX - r.left, e.clientY - r.top);
      if (h) { showTip(e, tip(h)); stage.style.cursor = link(h) ? 'pointer' : ''; }
      else if (stage.style.cursor === 'pointer') stage.style.cursor = '';
    });
    stage.addEventListener('click', (e) => {
      if (suppressClick || (!hits.length && !segs.length)) return;
      const r = stage.getBoundingClientRect();
      const cx = e.clientX - r.left, cy = e.clientY - r.top;
      if (typeof flightsOn !== 'undefined' && flightsOn && flightUnder(cx, cy)) return;
      const h = under(cx, cy);
      const url = h && link(h);
      if (!url) return;
      e.stopPropagation();
      window.open(url, '_blank', 'noopener');
    }, { capture: true });
  }
  init();

  /* ---- right-edge tabs: each hides or shows its own panel ---- */
  (function rightTabs() {
    const tabs = [...document.querySelectorAll('#rs-tabs .rs-tab')];
    if (!tabs.length) return;
    const key = (t) => 'grsms-panel-' + t.dataset.name;
    const panelOf = (t) => document.getElementById(t.dataset.panel);
    const isCollapsed = (t) => { try { return localStorage.getItem(key(t)) === 'collapsed'; } catch (e) { return false; } };
    function apply() {
      let anyOpen = false;
      for (const t of tabs) {
        const p = panelOf(t);
        const shown = !!p && p.classList.contains('show');
        const col = isCollapsed(t);
        t.hidden = !shown;
        t.classList.toggle('collapsed', col);
        if (p) p.classList.toggle('rs-hide', col);
        const what = t.dataset.name === 'storms' ? 'active storms' : 'active conflicts';
        t.title = (col ? 'Show ' : 'Hide ') + what;
        t.setAttribute('aria-label', t.title);
        t.setAttribute('aria-expanded', String(!col));
        if (shown) anyOpen = true;
      }
      stage.classList.toggle('rs-open', anyOpen);
    }
    for (const t of tabs) {
      for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) t.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        try { localStorage.setItem(key(t), isCollapsed(t) ? 'open' : 'collapsed'); } catch (err) { /* private mode */ }
        apply();
      });
    }
    // the panels are shown and hidden by their layers; follow them
    const mo = new MutationObserver(apply);
    for (const t of tabs) { const p = panelOf(t); if (p) mo.observe(p, { attributes: true, attributeFilter: ['class'] }); }
    apply();
  })();

  /* ---- info tooltips on the map toolbar's toggles and buttons ---- */
  const tipEl = document.createElement('div');
  tipEl.className = 'tb-tip';
  tipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tipEl);
  let tipFor = null;
  function placeTip(el) {
    const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
    let x = r.left + r.width / 2 - t.width / 2, y = r.top - t.height - 8;
    if (y < 8) y = r.bottom + 8;
    x = Math.max(8, Math.min(window.innerWidth - t.width - 8, x));
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest && e.target.closest('#map-toolbar [data-tip]');
    if (el === tipFor) return;
    tipFor = el;
    if (!el) { tipEl.classList.remove('show'); return; }
    const name = (el.childNodes.length ? [...el.childNodes].filter((n) => n.nodeType === 3 || (n.tagName === 'SPAN' && !n.className && !n.id)).map((n) => n.textContent).join('') : '').trim();
    tipEl.innerHTML = (name ? '<b>' + escapeHtml(name) + '</b>' : '') + escapeHtml(el.dataset.tip);
    tipEl.classList.add('show');
    placeTip(el);
  });
  document.addEventListener('scroll', () => { tipFor = null; tipEl.classList.remove('show'); }, true);
})();
