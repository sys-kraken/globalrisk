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

  // Ongoing armed conflicts come live from /api/infra?k=conflicts: Wikipedia's
  // "List of ongoing armed conflicts", re-read on the server every 3 hours.
  // Rings mark each conflict's main country, arcs join the countries named in
  // its cross-border sub-conflicts (e.g. "Democratic Republic of the Congo–Rwanda conflict").
  const LEVEL = {
    major: { label: 'Major war', group: 'Major wars', note: '10,000+ combat deaths a year', color: '#ff3b52', width: 2.8, ring: 12, dash: [] },
    minor: { label: 'Minor war', group: 'Minor wars', note: '1,000–9,999 combat deaths a year', color: '#ff7a3d', width: 2.3, ring: 9.5, dash: [] },
    conflict: { label: 'Armed conflict', group: 'Conflicts', note: '100–999 combat deaths a year', color: '#ffad3d', width: 1.8, ring: 7.5, dash: [] },
    skirmish: { label: 'Skirmishes', group: 'Skirmishes and clashes', note: 'under 100 combat deaths a year', color: '#ffd24a', width: 1.5, ring: 6, dash: [4, 4] },
  };
  // Capitals, so lines and rings sit where people expect (a country's centre is
  // used otherwise; Russia's would be in Siberia).
  const CAPITAL = {
    RU: [37.62, 55.76], UA: [30.52, 50.45], BY: [27.56, 53.9], IL: [35.0, 31.75], PS: [34.45, 31.45], LB: [35.5, 33.89],
    SY: [36.29, 33.51], IR: [51.39, 35.69], IQ: [44.37, 33.31], YE: [44.19, 15.37], SA: [46.72, 24.71], AE: [54.37, 24.45],
    AF: [69.21, 34.56], PK: [73.05, 33.68], IN: [77.21, 28.61], CN: [116.41, 39.9], TJ: [68.79, 38.56], ET: [38.74, 9.03],
    SO: [45.32, 2.05], ER: [38.93, 15.32], SD: [32.53, 15.5], SS: [31.58, 4.85], CD: [15.27, -4.44], RW: [30.06, -1.94],
    AM: [44.51, 40.18], AZ: [49.87, 40.41], GE: [44.79, 41.72], TR: [32.85, 39.93], US: [-77.04, 38.91], VE: [-66.9, 10.48],
    CO: [-74.07, 4.71], EC: [-78.47, -0.18], TH: [100.5, 13.76], KH: [104.93, 11.56], EG: [31.24, 30.04], LY: [13.19, 32.89],
    TD: [15.04, 12.13], UG: [32.58, 0.35], BI: [29.36, -3.38], KE: [36.82, -1.29], CF: [18.56, 4.39], MM: [96.13, 19.75],
    BD: [90.41, 23.81], MX: [-99.13, 19.43], NG: [7.49, 9.06], ML: [-8.0, 12.64], BF: [-1.52, 12.37], NE: [2.11, 13.51],
    HT: [-72.34, 18.54], PH: [120.98, 14.6], MZ: [32.57, -25.97], CM: [11.5, 3.87], DZ: [3.06, 36.75], MA: [-6.85, 34.02],
  };

  // PAGASA Tropical Cyclone Wind Signal colours (ours, light to severe)
  const SIGNAL = { 1: '#4fc3f7', 2: '#ffd24a', 3: '#ff9f3d', 4: '#ff3b52', 5: '#c04bff' };
  // Approximate centres of Philippine provinces and island groups named in PAGASA bulletins, [lon, lat]
  const PH_PLACES = {
    'abra': [120.75, 17.6], 'apayao': [121.17, 18.01], 'benguet': [120.65, 16.42], 'ifugao': [121.17, 16.83], 'kalinga': [121.35, 17.47],
    'mountain province': [121.1, 17.04], 'ilocos norte': [120.75, 18.17], 'ilocos sur': [120.57, 17.22], 'la union': [120.35, 16.62],
    'pangasinan': [120.33, 15.9], 'batanes': [121.97, 20.45], 'cagayan': [121.8, 18.25], 'isabela': [121.81, 16.98],
    'nueva vizcaya': [121.17, 16.33], 'quirino': [121.54, 16.27], 'aurora': [121.63, 15.98], 'bataan': [120.48, 14.64],
    'bulacan': [120.88, 14.79], 'nueva ecija': [121.0, 15.58], 'pampanga': [120.67, 15.08], 'tarlac': [120.58, 15.47],
    'zambales': [120.07, 15.51], 'batangas': [121.1, 13.92], 'cavite': [120.87, 14.28], 'laguna': [121.33, 14.17],
    'quezon': [122.11, 14.03], 'rizal': [121.3, 14.6], 'metro manila': [121.0, 14.6], 'marinduque': [121.97, 13.4],
    'occidental mindoro': [120.77, 13.1], 'oriental mindoro': [121.41, 13.05], 'palawan': [118.74, 9.83], 'romblon': [122.27, 12.58],
    'albay': [123.53, 13.18], 'camarines norte': [122.76, 14.14], 'camarines sur': [123.35, 13.53], 'catanduanes': [124.24, 13.71],
    'masbate': [123.55, 12.2], 'sorsogon': [123.99, 12.97], 'aklan': [122.35, 11.6], 'antique': [122.05, 11.37], 'capiz': [122.63, 11.4],
    'guimaras': [122.63, 10.59], 'iloilo': [122.55, 10.95], 'negros occidental': [123.03, 10.29], 'negros oriental': [123.01, 9.62],
    'bohol': [124.14, 9.85], 'cebu': [123.75, 10.32], 'siquijor': [123.55, 9.2], 'biliran': [124.47, 11.58], 'eastern samar': [125.5, 11.5],
    'leyte': [124.88, 10.86], 'northern samar': [124.77, 12.36], 'samar': [125.0, 11.83], 'southern leyte': [125.17, 10.33],
    'zamboanga del norte': [123.15, 8.15], 'zamboanga del sur': [123.3, 7.84], 'zamboanga sibugay': [122.31, 7.52], 'bukidnon': [125.09, 8.05],
    'camiguin': [124.72, 9.17], 'lanao del norte': [123.88, 7.87], 'misamis occidental': [123.71, 8.34], 'misamis oriental': [124.62, 8.5],
    'davao de oro': [126.17, 7.53], 'davao del norte': [125.65, 7.56], 'davao del sur': [125.33, 6.77], 'davao occidental': [125.61, 6.1],
    'davao oriental': [126.54, 7.32], 'cotabato': [124.85, 7.2], 'sarangani': [125.46, 5.93], 'south cotabato': [124.85, 6.27],
    'sultan kudarat': [124.42, 6.51], 'agusan del norte': [125.53, 8.95], 'agusan del sur': [126.0, 8.15], 'dinagat islands': [125.6, 10.13],
    'surigao del norte': [125.49, 9.79], 'surigao del sur': [126.11, 8.54], 'basilan': [121.99, 6.43], 'lanao del sur': [124.44, 7.82],
    'maguindanao del norte': [124.25, 7.2], 'maguindanao del sur': [124.45, 6.95], 'maguindanao': [124.35, 7.05], 'sulu': [121.0, 6.05],
    'tawi-tawi': [119.95, 5.13], 'babuyan islands': [121.9, 19.25], 'polillo islands': [121.95, 14.8], 'burias': [123.25, 12.95],
    'ticao': [123.7, 12.55], 'calamian islands': [120.0, 12.0], 'cuyo islands': [121.0, 10.85], 'siargao islands': [126.05, 9.85],
    'bucas grande islands': [125.95, 9.65], 'kalayaan islands': [115.0, 10.5], 'caramoan islands': [123.85, 13.8],
  };
  // the parser writes island groups as e.g. "Babuyan Islands Island"
  const phKey = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/ island$/, '');
  const phPlace = (n) => PH_PLACES[phKey(n)] || PH_PLACES[phKey(n) + ' islands'] || null;

  const LAYERS = {
    ph: { id: 'toggle-pagasa', color: '#4fc3f7', on: true },
    war: { id: 'toggle-conflicts', color: '#ff3b52', on: true },
    co: { id: 'toggle-companies', color: '#ffc940', on: true },
    dc: { id: 'toggle-datacenters', color: '#b28cff', on: false },
    out: { id: 'toggle-outages', color: '#ff4d5e', on: true },
    cab: { id: 'toggle-cables', color: '#3fd0c9', on: false },
    ix: { id: 'toggle-ix', color: '#7ee787', on: false },
  };
  const remote = { out: null, cab: null, ix: null, dc: null, war: null, ph: null };      // fetched data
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

  // how often each live layer is re-fetched while the page stays open (the
  // server caches for about as long, so this never adds upstream traffic)
  const REFRESH = { out: 10 * 60 * 1000, ph: 15 * 60 * 1000, war: 3 * 3600 * 1000, cab: 24 * 3600 * 1000, ix: 24 * 3600 * 1000, dc: 24 * 3600 * 1000 };
  const loadedAt = {};
  const stale = (key) => !!remote[key] && Date.now() - (loadedAt[key] || 0) > REFRESH[key];

  // force: fetch again even if loaded; the old data stays on screen until the new arrives
  async function load(key, force) {
    if ((remote[key] && !force) || loading[key]) return;
    loading[key] = true;
    if (!remote[key]) setCount(key, ' · …');
    try {
      const k = { out: 'outages', cab: 'cables', ix: 'ix', dc: 'dc', war: 'conflicts', ph: 'pagasa' }[key];
      // local testing: ?pagasa=TCB%2310_kiyapo.pdf shows a past bulletin (the server allows it only off Vercel)
      const test = key === 'ph' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('pagasa');
      const d = await fetch('/api/infra?k=' + k + (test ? '&file=' + encodeURIComponent(test) : '')).then((r) => r.json());
      if (d.error) throw new Error(d.error);
      remote[key] = d;
      loadedAt[key] = Date.now();
      if (key === 'out') {
        const c = countryCentroids();
        d.pts = d.outages.filter((o) => c[o.cc]).map((o) => ({ ...o, lon: c[o.cc][0], lat: c[o.cc][1] }));
      }
      if (key === 'war') renderWarPanel();
      if (key === 'ph') renderPhPanel();
      updateCounts();
      markGlobeDirty();
    } catch (e) {
      loading[key] = false;
      if (remote[key]) return;            // keep the last good data; the next refresh tries again
      if (key === 'war') renderWarPanel(true);
      setCount(key, ' · unavailable');
      setTimeout(() => { if (LAYERS[key].on) load(key); }, 15000);
      return;
    }
    loading[key] = false;
  }
  for (const [key, ms] of Object.entries(REFRESH)) setInterval(() => { if (LAYERS[key].on) load(key, true); }, ms);

  function setCount(key, txt) {
    const el = document.querySelector('#' + LAYERS[key].id + ' .lt-n');
    if (el) el.textContent = txt;
  }
  function updateCounts() {
    setCount('co', LAYERS.co.on ? ' · ' + COMPANIES.length : '');
    if (remote.ph) setCount('ph', LAYERS.ph.on ? (remote.ph.bulletins.length ? ' · ' + remote.ph.bulletins.length + ' active' : ' · none') : '');
    if (remote.war) setCount('war', LAYERS.war.on ? ' · ' + remote.war.conflicts.length : '');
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
    if (LAYERS.war.on && remote.war) drawConflicts(ctx, m, dpr);
    if (LAYERS.ph.on && remote.ph && remote.ph.bulletins.length) drawPagasa(ctx, P, dpr);
    if (LAYERS.co.on) {
      const pts = COMPANIES.map((c) => ({ name: c[0], sector: c[1], city: c[2], lat: c[3], lon: c[4], url: c[5] }));
      diamonds(ctx, P, dpr, pts, 7.5, LAYERS.co.color, 'co', zoomed);
    }
  }

  // Conflict arcs: a great circle between the capitals, lifted off the globe in
  // the middle so it reads as a link rather than a border.
  function placeOf(cc) {
    if (CAPITAL[cc]) return CAPITAL[cc];
    const c = countryCentroids()[cc];
    return c || null;
  }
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
    const list = remote.war.conflicts;
    // arcs: one per country pair, at the strongest level it appears in
    const order = ['skirmish', 'conflict', 'minor', 'major'];
    const pairs = new Map();
    for (const c of list) for (const p of c.pairs) {
      const k = [p.a, p.b].sort().join('-'), had = pairs.get(k);
      const lv = (q) => order.indexOf(q.p.level || q.c.level);
      if (!had || lv({ p, c }) > lv(had)) pairs.set(k, { p, c });
    }
    for (const { p, c } of [...pairs.values()].sort((x, y) => order.indexOf(x.p.level || x.c.level) - order.indexOf(y.p.level || y.c.level))) {
      const A = placeOf(p.a), B = placeOf(p.b), L = LEVEL[p.level || c.level] || LEVEL[c.level];
      if (!A || !B) continue;
      const a = vec(A[0], A[1]), b = vec(B[0], B[1]);
      const om = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      const lift = Math.min(0.22, 0.05 + om * 0.18), n = Math.max(12, Math.round(om * 60));
      const ref = p._ref || (p._ref = { kind: 'war', d: { pair: p, conflict: c } });
      ctx.beginPath();
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const f1 = om ? Math.sin((1 - t) * om) / Math.sin(om) : 1 - t, f2 = om ? Math.sin(t * om) / Math.sin(om) : t;
        const v = [a[0] * f1 + b[0] * f2, a[1] * f1 + b[1] * f2, a[2] * f1 + b[2] * f2];
        const len = Math.hypot(v[0], v[1], v[2]) || 1;
        const pt = proj([v[0] / len, v[1] / len, v[2] / len], 1 + lift * Math.sin(Math.PI * t));
        if (pt && prev) { ctx.lineTo(pt[0], pt[1]); segs.push(prev[0] / dpr, prev[1] / dpr, pt[0] / dpr, pt[1] / dpr, ref); }
        else if (pt) ctx.moveTo(pt[0], pt[1]);
        prev = pt;
      }
      ctx.setLineDash(L.dash.map((v) => v * dpr));
      ctx.lineCap = 'round';
      ctx.lineWidth = (L.width + 2.5) * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
      ctx.lineWidth = L.width * dpr; ctx.strokeStyle = L.color; ctx.stroke();
      ctx.setLineDash([]);
    }
    // rings on each conflict's main country, strongest on top
    for (const c of [...list].sort((x, y) => order.indexOf(x.level) - order.indexOf(y.level))) {
      const cc = c.countries[0], at = cc && placeOf(cc), L = LEVEL[c.level];
      if (!at) continue;
      const pt = proj(vec(at[0], at[1]), 1);
      if (!pt) continue;
      const r = L.ring * dpr;
      ctx.beginPath(); ctx.arc(pt[0], pt[1], r, 0, 6.283);
      ctx.fillStyle = L.color + '33'; ctx.fill();
      ctx.setLineDash(L.dash.map((v) => v * dpr));
      ctx.lineWidth = 2 * dpr; ctx.strokeStyle = L.color; ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(pt[0], pt[1], 2.6 * dpr, 0, 6.283); ctx.fillStyle = L.color; ctx.fill();
      hits.push({ kind: 'warc', d: c, x: pt[0] / dpr, y: pt[1] / dpr, r: r / dpr + 2 });
    }
  }

  // PAGASA: a dot on each province under a signal (the highest one wins), and the storm's position
  function phAreas() {
    const best = new Map();
    for (const b of remote.ph.bulletins) for (const sg of b.signals) for (const a of sg.areas) {
      const names = [a.name, ...a.islands];
      for (const n of names) {
        const at = phPlace(n);
        if (!at) continue;
        const k = phKey(n), had = best.get(k);
        if (!had || sg.level > had.level) best.set(k, { name: n === a.name ? a.name : n, level: sg.level, area: a, storm: b, at });
      }
    }
    return [...best.values()].sort((x, y) => x.level - y.level);
  }
  function drawPagasa(ctx, P, dpr) {
    for (const a of phAreas()) {
      const p = P(a.at[0], a.at[1]);
      if (!p) continue;
      const r = (4.5 + a.level * 1.3) * dpr, col = SIGNAL[a.level];
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 6.283);
      ctx.fillStyle = col + (a.area.part ? '55' : 'aa'); ctx.fill();
      ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = col; ctx.stroke();
      ctx.font = '700 ' + (9 * dpr) + 'px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = a.level >= 4 ? '#fff' : '#0a0a0a'; ctx.fillText(String(a.level), p[0], p[1] + 0.5 * dpr);
      hits.push({ kind: 'pha', d: a, x: p[0] / dpr, y: p[1] / dpr, r: r / dpr + 3 });
    }
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    for (const b of remote.ph.bulletins) {
      if (!b.center) continue;
      const p = P(b.center.lon, b.center.lat);
      if (!p) continue;
      ctx.beginPath(); ctx.arc(p[0], p[1], 7 * dpr, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
      ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.beginPath(); ctx.arc(p[0], p[1], 2.4 * dpr, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.font = '700 ' + (10 * dpr) + 'px Inter, system-ui, sans-serif';
      const label = b.name + (b.intl ? ' (' + b.intl + ')' : '');
      ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(label, p[0] + 11 * dpr, p[1] + 3.5 * dpr);
      ctx.fillStyle = '#fff'; ctx.fillText(label, p[0] + 11 * dpr, p[1] + 3.5 * dpr);
      hits.push({ kind: 'phs', d: b, x: p[0] / dpr, y: p[1] / dpr, r: 10 });
    }
  }
  const phTime = (t) => t ? new Date(t).toLocaleString('en-PH', { timeZone: 'Asia/Manila', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' PHT' : '';
  function phStormTip(b) {
    return '<div class="tt-title">' + esc(b.category) + ' ' + esc(b.name) + (b.intl ? ' (' + esc(b.intl) + ')' : '') + '</div>'
      + '<div class="tt-meta">' + (b.movement ? 'Moving ' + esc(b.movement.charAt(0).toLowerCase() + b.movement.slice(1)) + '<br>' : '')
      + 'PAGASA bulletin no. ' + esc(b.number) + ', issued ' + esc(phTime(b.issued)) + (b.expires ? '<br>Next bulletin ' + esc(phTime(b.expires)) : '') + '</div>'
      + chip('Click for the PAGASA bulletin', '#4fc3f7');
  }
  function phAreaTip(a) {
    const x = a.area, b = a.storm;
    return '<div class="tt-title">' + esc(a.name) + '</div>' + chip('Wind Signal No. ' + a.level, SIGNAL[a.level])
      + '<div class="tt-meta" style="margin-top:4px">' + (x.part ? (x.portion ? esc(x.portion.charAt(0).toUpperCase() + x.portion.slice(1)) : 'Part of the province') + (x.towns.length ? ': ' + x.towns.map(esc).join(', ') : '') : 'Whole province')
      + '<br>' + esc(b.category) + ' ' + esc(b.name) + ' · PAGASA bulletin no. ' + esc(b.number) + ', ' + esc(phTime(b.issued)) + '</div>';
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
        const c = d.conflict, p = d.pair, L = LEVEL[p.level || c.level] || LEVEL[c.level];
        return '<div class="tt-title">' + flagImg(p.a.toLowerCase()) + ' ' + esc(cname(p.a)) + ' – ' + flagImg(p.b.toLowerCase()) + ' ' + esc(cname(p.b)) + '</div>'
          + chip(L.label, L.color)
          + '<div class="tt-meta" style="margin-top:4px">' + esc(p.title)
          + (p.events ? '<br>' + fmtN(p.events) + ' events, ' + fmtN(p.deaths) + ' fatalities ' + esc(remote.war.period) : '')
          + '<br>Part of: ' + esc(c.name) + '<br>' + warSource() + ' · click for more</div>';
      }
      case 'warc': return warTip(d);
      case 'pha': return phAreaTip(d);
      case 'phs': return phStormTip(d);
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
  const fmtN = (n) => Number(n).toLocaleString('en-US');
  const NICE = { CD: 'DR Congo', CG: 'Congo', PS: 'Palestine', MM: 'Myanmar', CI: 'Ivory Coast', EH: 'Western Sahara', XK: 'Kosovo' };
  const cname = (cc) => NICE[cc] || regionName(cc);
  const isAcled = () => remote.war && remote.war.source && remote.war.source.name === 'ACLED';
  function warSource() {
    const d = remote.war, u = d && (isAcled() ? d.fetched : d.updated);
    const when = u ? new Date(u).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return (isAcled() ? 'ACLED' : 'Wikipedia') + (when ? ', updated ' + when : '');
  }
  function warTip(c) {
    const L = LEVEL[c.level], d = remote.war;
    const names = c.countries.slice(0, 6).map((cc) => flagImg(cc.toLowerCase()) + ' ' + esc(cname(cc))).join(', ') + (c.countries.length > 6 ? ' +' + (c.countries.length - 6) + ' more' : '');
    let facts = '';
    if (c.deaths != null) facts += fmtN(c.deaths) + (isAcled() ? ' reported fatalities ' : ' combat-related deaths ') + esc(d.period)
      + (c.deathsPrev != null && d.year ? ' (' + fmtN(c.deathsPrev) + ' in ' + (d.year - 1) + ')' : '') + '<br>';
    if (c.events) facts += fmtN(c.events) + ' violent events' + (c.types && c.types.Battles ? ', ' + fmtN(c.types.Battles) + ' of them battles' : '') + '<br>';
    if (c.actors && c.actors.length) facts += 'Most active: ' + c.actors.map(esc).join(', ') + '<br>';
    if (c.start) facts += 'Since ' + esc(c.start) + '<br>';
    return '<div class="tt-title">' + esc(c.name) + '</div>' + chip(L.label, L.color)
      + '<div class="tt-meta" style="margin-top:4px">' + facts + names
      + '<br>' + warSource() + ' · click for more</div>';
  }
  function link(h) {
    const d = h.d;
    switch (h.kind) {
      case 'co': return d.url;
      case 'out': return 'https://ioda.inetintel.cc.gatech.edu/country/' + encodeURIComponent(d.cc);
      case 'fac': return 'https://www.peeringdb.com/fac/' + d.id;
      case 'war': return d.pair.url;
      case 'warc': return d.url;
      case 'pha': return d.storm.pdf;
      case 'phs': return d.pdf;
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
    warPanel.innerHTML = '<div class="sl-head"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/></svg> Active conflicts<span class="cl-n"></span></div>'
      + '<div class="sl-body"><div class="cd-empty">Loading the latest list…</div></div>'
      + '<div class="cl-foot"></div>';
    storms.after(warPanel);
  }
  function renderWarPanel(failed) {
    if (!warPanel) return;
    const body = warPanel.querySelector('.sl-body'), foot = warPanel.querySelector('.cl-foot');
    if (!remote.war) {
      body.innerHTML = '<div class="cd-empty">' + (failed ? 'The conflict list is unavailable right now. Retrying…' : 'Loading the latest list…') + '</div>';
      return;
    }
    const list = remote.war.conflicts, yr = remote.war.year;
    warPanel.querySelector('.cl-n').textContent = ' · ' + list.length;
    let html = '';
    for (const lv of ['major', 'minor', 'conflict', 'skirmish']) {
      const L = LEVEL[lv], rows = list.filter((c) => c.level === lv);
      if (!rows.length) continue;
      const note = isAcled() ? { major: '800+ fatalities in 30 days', minor: '80–799 fatalities in 30 days', conflict: '8–79 fatalities in 30 days', skirmish: 'under 8 fatalities in 30 days' }[lv] : L.note;
      html += '<div class="cl-group" title="' + esc(note) + '">' + esc(L.group) + ' · ' + rows.length + '</div>';
      for (const c of rows) {
        const i = list.indexOf(c);
        const where = c.countries.slice(0, 2).map((cc) => cname(cc)).join(', ') + (c.countries.length > 2 ? ' +' + (c.countries.length - 2) : '');
        html += '<div class="sl-item" data-i="' + i + '"><span class="sl-dot" style="background:' + L.color + '"></span>'
          + '<span class="sl-text"><span class="sl-name">' + esc(c.name) + '</span>'
          + '<span class="sl-meta">' + (c.deaths != null ? fmtN(c.deaths) + ' deaths ' + (isAcled() ? '30d' : yr) + ' · ' : '') + esc(where) + '</span></span></div>';
      }
    }
    body.innerHTML = html;
    foot.innerHTML = '<a href="' + esc(remote.war.source.url) + '" target="_blank" rel="noopener">' + esc(warSource()) + '</a>'
      + (isAcled() ? ' · last 30 days' : ' · CC BY-SA');
    body.querySelectorAll('.sl-item').forEach((row) => {
      row.onclick = () => {
        const c = list[+row.dataset.i], at = c.countries[0] && placeOf(c.countries[0]);
        if (!at) return;
        if (!state.globe.on) { const g = $('#mode-globe'); if (g) g.click(); }
        rotateTo(at[0], at[1], 1.6, 5);
      };
    });
  }
  /* ---- PAGASA wind signals panel ---- */
  let phPanel = null;
  function buildPhPanel() {
    const storms = document.getElementById('storm-list');
    if (!storms) return;
    phPanel = document.createElement('div');
    phPanel.className = 'storm-list ph-list';
    phPanel.id = 'pagasa-list';
    phPanel.innerHTML = '<div class="sl-head"><span class="ph-flag" aria-hidden="true"></span> PAGASA wind signals<span class="cl-n"></span></div><div class="sl-body"></div>'
      + '<div class="cl-foot"><a href="https://www.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin" target="_blank" rel="noopener">PAGASA</a> bulletins, read by <a href="https://pagasa.chlod.net" target="_blank" rel="noopener">PAGASA Parser</a></div>';
    storms.after(phPanel);
  }
  function renderPhPanel() {
    if (!phPanel) return;
    const list = (remote.ph && remote.ph.bulletins) || [];
    phPanel.classList.toggle('has', list.length > 0);
    const body = phPanel.querySelector('.sl-body');
    let html = '';
    for (const b of list) {
      html += '<div class="ph-storm"><div class="sl-name">' + esc(b.category) + ' ' + esc(b.name) + (b.intl ? ' <span class="ph-intl">(' + esc(b.intl) + ')</span>' : '') + '</div>'
        + '<div class="sl-meta">Bulletin no. ' + esc(b.number) + ' · ' + esc(phTime(b.issued)) + '</div></div>';
      if (!b.signals.length) html += '<div class="cd-empty">No wind signals raised.</div>';
      for (const sg of b.signals) {
        html += '<div class="ph-sig"><span class="ph-badge" style="background:' + SIGNAL[sg.level] + '">' + sg.level + '</span><span class="ph-areas">'
          + sg.areas.map((a) => '<span title="' + esc(a.part ? (a.portion || 'part') + (a.towns.length ? ': ' + a.towns.join(', ') : '') : 'whole province') + '">' + esc(a.name) + (a.part ? '<sup>p</sup>' : '') + '</span>').join(', ')
          + '</span></div>';
      }
      html += '<a class="ph-pdf" href="' + esc(b.pdf) + '" target="_blank" rel="noopener">Read the bulletin (PDF)</a>';
    }
    body.innerHTML = html;
    syncPhPanel();
  }
  function syncPhPanel() {
    if (phPanel) phPanel.classList.toggle('show', LAYERS.ph.on && phPanel.classList.contains('has'));
  }
  function sync() {
    if (warPanel) warPanel.classList.toggle('show', LAYERS.war.on);
    syncPhPanel();
    const show = anyOn() && state.globe.on;
    if (canvas) canvas.style.display = show ? 'block' : 'none';
    if (!show && canvas) { const c = canvas.getContext('2d'); c.clearRect(0, 0, canvas.width, canvas.height); hits = []; segs = []; }
  }
  // called from app.js's frame loop and mode switch
  window.infraFrame = (globeMoved) => { if (anyOn() && globeMoved) draw(); };
  window.infraSync = sync;

  function init() {
    buildWarPanel();
    buildPhPanel();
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
          // turned back on after a while: fetch fresh data rather than show the old
          if (key in remote) load(key, stale(key));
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
        const what = t.dataset.label || t.dataset.name;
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
