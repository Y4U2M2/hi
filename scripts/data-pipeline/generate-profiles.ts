/*
 * Generate real-data energy profiles from public datasets.
 *
 * Sources
 *   1. UCI ElectricityLoadDiagrams20112014 (Trindade, 2015) — 370 clients,
 *      15-minute kW readings, 2011-2014. Citation:
 *      Trindade, A. (2015). ElectricityLoadDiagrams20112014 [Dataset].
 *      UCI Machine Learning Repository. https://doi.org/10.24432/C58C86
 *   2. Open-Meteo ERA5 archive (CC BY 4.0) — one year of hourly global
 *      horizontal irradiance for a location, used to build the typical
 *      solar-day curve. (NREL NSRDB is the key-gated alternative; ERA5 is
 *      key-free and equally real.)
 *
 * Usage:
 *   npx tsx scripts/data-pipeline/generate-profiles.ts             # everything
 *   npx tsx scripts/data-pipeline/generate-profiles.ts --solar-only # solar only,
 *     fetching each location not already present (no UCI demand download)
 * Writes: src/simulation/data/demand-profiles.json, solar-profiles.json
 *
 * Run from the repo root. The UCI zip (~250MB) is fetched to /tmp if missing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

// ---------- config ----------

const UCI_URL = 'https://archive.ics.uci.edu/static/public/321/electricityloaddiagrams20112014.zip';
const UCI_ZIP = path.join(os.tmpdir(), 'uci', 'eld.zip');
const UCI_TXT = path.join(os.tmpdir(), 'uci', 'LD2011_2014.txt');
const OUT_DIR = path.resolve(import.meta.dirname ?? '.', '..', '..', 'src', 'simulation', 'data');

/** Building types and the daily-shape signature we want from real clients. */
const TARGET_TYPES = [
  'Commercial Office',
  'Academic Building',
  'Library',
  'Residential/Hostel',
  'Research Laboratory',
  'Data Center',
  'Gymnasium',
  'Cafeteria',
  'Workshop',
  'Parking Garage',
  'Mixed Use',
] as const;

/** Ideal 24h shape (normalized 0-1) each building type should match. */
const SHAPE_SEEDS: Record<(typeof TARGET_TYPES)[number], number[]> = {
  'Commercial Office': [0.1,0.1,0.1,0.1,0.1,0.15,0.3,0.55,0.85,0.95,0.9,0.85,0.8,0.85,0.95,0.95,0.9,0.75,0.5,0.35,0.3,0.25,0.15,0.1],
  'Academic Building': [0.1,0.1,0.1,0.1,0.1,0.15,0.3,0.6,0.9,1.0,0.95,0.85,0.75,0.85,0.95,1.0,0.85,0.6,0.4,0.3,0.25,0.2,0.15,0.1],
  Library:             [0.1,0.1,0.1,0.1,0.1,0.15,0.3,0.5,0.7,0.8,0.85,0.85,0.8,0.85,0.85,0.85,0.85,0.9,0.95,0.9,0.8,0.7,0.4,0.2],
  'Residential/Hostel':[0.35,0.3,0.25,0.25,0.25,0.3,0.55,0.7,0.6,0.45,0.4,0.4,0.4,0.4,0.4,0.45,0.5,0.65,0.85,1.0,0.95,0.85,0.6,0.45],
  'Research Laboratory':[0.2,0.2,0.2,0.2,0.2,0.25,0.4,0.6,0.8,0.9,0.9,0.85,0.8,0.85,0.9,0.9,0.85,0.8,0.7,0.55,0.45,0.35,0.3,0.25],
  'Data Center':       [0.9,0.9,0.89,0.89,0.9,0.9,0.91,0.92,0.93,0.94,0.95,0.96,0.97,0.97,0.97,0.96,0.95,0.95,0.94,0.93,0.92,0.91,0.9,0.9],
  Gymnasium:           [0.1,0.1,0.1,0.1,0.1,0.15,0.3,0.5,0.7,0.8,0.8,0.75,0.7,0.75,0.8,0.85,0.9,1.0,0.95,0.8,0.7,0.55,0.3,0.15],
  Cafeteria:           [0.1,0.1,0.1,0.1,0.1,0.2,0.5,0.8,0.7,0.9,0.6,0.7,0.5,0.6,0.5,0.6,0.5,0.7,1.0,0.9,0.6,0.4,0.2,0.1],
  Workshop:            [0.1,0.1,0.1,0.1,0.1,0.2,0.4,0.7,0.95,1.0,0.95,0.9,0.85,0.9,0.95,1.0,0.95,0.8,0.5,0.3,0.2,0.15,0.1,0.1],
  'Parking Garage':    [0.2,0.2,0.2,0.2,0.2,0.25,0.4,0.6,0.75,0.8,0.8,0.75,0.7,0.7,0.75,0.75,0.8,0.9,1.0,0.95,0.9,0.8,0.55,0.35],
  'Mixed Use':         [0.2,0.2,0.2,0.2,0.2,0.25,0.4,0.6,0.8,0.85,0.85,0.8,0.75,0.8,0.85,0.85,0.85,0.85,0.9,0.85,0.8,0.7,0.5,0.3],
};

const SOLAR_LOCATIONS = [
  // ---- India: metros, state/UT capitals, and major research/commercial hubs ----
  { key: 'delhi', label: 'Delhi, India', lat: 28.61, lon: 77.21 },
  { key: 'mumbai', label: 'Mumbai, India', lat: 19.08, lon: 72.88 },
  { key: 'bengaluru', label: 'Bengaluru, India', lat: 12.97, lon: 77.59 },
  { key: 'chennai', label: 'Chennai, India', lat: 13.08, lon: 80.27 },
  { key: 'kolkata', label: 'Kolkata, India', lat: 22.57, lon: 88.36 },
  { key: 'hyderabad', label: 'Hyderabad, India', lat: 17.39, lon: 78.49 },
  { key: 'pune', label: 'Pune, India', lat: 18.52, lon: 73.86 },
  { key: 'ahmedabad', label: 'Ahmedabad, India', lat: 23.02, lon: 72.57 },
  { key: 'jaipur', label: 'Jaipur, India', lat: 26.91, lon: 75.79 },
  { key: 'lucknow', label: 'Lucknow, India', lat: 26.85, lon: 80.95 },
  { key: 'kanpur', label: 'Kanpur, India', lat: 26.45, lon: 80.33 },
  { key: 'nagpur', label: 'Nagpur, India', lat: 21.15, lon: 79.09 },
  { key: 'surat', label: 'Surat, India', lat: 21.17, lon: 72.83 },
  { key: 'bhopal', label: 'Bhopal, India', lat: 23.26, lon: 77.41 },
  { key: 'visakhapatnam', label: 'Visakhapatnam, India', lat: 17.69, lon: 83.22 },
  { key: 'patna', label: 'Patna, India', lat: 25.59, lon: 85.14 },
  { key: 'vadodara', label: 'Vadodara, India', lat: 22.31, lon: 73.18 },
  { key: 'ghaziabad', label: 'Ghaziabad, India', lat: 28.67, lon: 77.45 },
  { key: 'ludhiana', label: 'Ludhiana, India', lat: 30.90, lon: 75.86 },
  { key: 'agra', label: 'Agra, India', lat: 27.18, lon: 78.01 },
  { key: 'nashik', label: 'Nashik, India', lat: 20.00, lon: 73.79 },
  { key: 'faridabad', label: 'Faridabad, India', lat: 28.41, lon: 77.32 },
  { key: 'meerut', label: 'Meerut, India', lat: 28.98, lon: 77.71 },
  { key: 'rajkot', label: 'Rajkot, India', lat: 22.30, lon: 70.80 },
  { key: 'varanasi', label: 'Varanasi, India', lat: 25.32, lon: 82.97 },
  { key: 'srinagar', label: 'Srinagar, India', lat: 34.08, lon: 74.80 },
  { key: 'aurangabad', label: 'Aurangabad, India', lat: 19.88, lon: 75.34 },
  { key: 'dhanbad', label: 'Dhanbad, India', lat: 23.80, lon: 86.43 },
  { key: 'amritsar', label: 'Amritsar, India', lat: 31.63, lon: 74.87 },
  { key: 'navi-mumbai', label: 'Navi Mumbai, India', lat: 19.03, lon: 73.03 },
  { key: 'prayagraj', label: 'Prayagraj, India', lat: 25.44, lon: 81.85 },
  { key: 'ranchi', label: 'Ranchi, India', lat: 23.34, lon: 85.31 },
  { key: 'howrah', label: 'Howrah, India', lat: 22.60, lon: 88.26 },
  { key: 'jabalpur', label: 'Jabalpur, India', lat: 23.18, lon: 79.99 },
  { key: 'gwalior', label: 'Gwalior, India', lat: 26.22, lon: 78.18 },
  { key: 'vijayawada', label: 'Vijayawada, India', lat: 16.51, lon: 80.65 },
  { key: 'jodhpur', label: 'Jodhpur, India', lat: 26.24, lon: 73.02 },
  { key: 'raipur', label: 'Raipur, India', lat: 21.25, lon: 81.63 },
  { key: 'kota', label: 'Kota, India', lat: 25.21, lon: 75.86 },
  { key: 'chandigarh', label: 'Chandigarh, India', lat: 30.73, lon: 76.78 },
  { key: 'guwahati', label: 'Guwahati, India', lat: 26.14, lon: 91.74 },
  { key: 'solapur', label: 'Solapur, India', lat: 17.66, lon: 75.91 },
  { key: 'madurai', label: 'Madurai, India', lat: 9.93, lon: 78.12 },
  { key: 'tiruchirappalli', label: 'Tiruchirappalli, India', lat: 10.79, lon: 78.70 },
  { key: 'bareilly', label: 'Bareilly, India', lat: 28.38, lon: 79.43 },
  { key: 'mysuru', label: 'Mysuru, India', lat: 12.30, lon: 76.64 },
  { key: 'tiruppur', label: 'Tiruppur, India', lat: 11.11, lon: 77.34 },
  { key: 'kochi', label: 'Kochi, India', lat: 9.93, lon: 76.27 },
  { key: 'thiruvananthapuram', label: 'Thiruvananthapuram, India', lat: 8.52, lon: 76.94 },
  { key: 'warangal', label: 'Warangal, India', lat: 17.97, lon: 79.59 },
  { key: 'siliguri', label: 'Siliguri, India', lat: 26.73, lon: 88.40 },
  { key: 'jamshedpur', label: 'Jamshedpur, India', lat: 22.80, lon: 86.20 },
  { key: 'noida', label: 'Noida, India', lat: 28.54, lon: 77.39 },
  { key: 'gurugram', label: 'Gurugram, India', lat: 28.46, lon: 77.03 },
  { key: 'mangaluru', label: 'Mangaluru, India', lat: 12.91, lon: 74.86 },
  { key: 'cuttack', label: 'Cuttack, India', lat: 20.46, lon: 85.88 },
  { key: 'udaipur', label: 'Udaipur, India', lat: 24.59, lon: 73.71 },
  { key: 'dehradun', label: 'Dehradun, India', lat: 30.32, lon: 78.03 },
  { key: 'durgapur', label: 'Durgapur, India', lat: 23.52, lon: 87.31 },
  { key: 'kolhapur', label: 'Kolhapur, India', lat: 16.71, lon: 74.24 },
  { key: 'asansol', label: 'Asansol, India', lat: 23.68, lon: 86.99 },
  { key: 'kozhikode', label: 'Kozhikode, India', lat: 11.26, lon: 75.78 },
  { key: 'hubballi', label: 'Hubballi, India', lat: 15.36, lon: 75.12 },
  { key: 'guntur', label: 'Guntur, India', lat: 16.31, lon: 80.44 },
  { key: 'bhagalpur', label: 'Bhagalpur, India', lat: 25.24, lon: 86.98 },
  { key: 'jammu', label: 'Jammu, India', lat: 32.73, lon: 74.86 },
  { key: 'bilaspur-cg', label: 'Bilaspur, India', lat: 22.08, lon: 82.14 },
  { key: 'rourkela', label: 'Rourkela, India', lat: 22.26, lon: 84.85 },
  { key: 'bhubaneswar', label: 'Bhubaneswar, India', lat: 20.30, lon: 85.82 },
  { key: 'panaji', label: 'Panaji, India', lat: 15.49, lon: 73.83 },
  { key: 'shimla', label: 'Shimla, India', lat: 31.10, lon: 77.17 },
  { key: 'gandhinagar', label: 'Gandhinagar, India', lat: 23.22, lon: 72.64 },
  { key: 'shillong', label: 'Shillong, India', lat: 25.58, lon: 91.89 },
  { key: 'imphal', label: 'Imphal, India', lat: 24.82, lon: 93.94 },
  { key: 'agartala', label: 'Agartala, India', lat: 23.83, lon: 91.29 },
  { key: 'aizawl', label: 'Aizawl, India', lat: 23.73, lon: 92.72 },
  { key: 'kohima', label: 'Kohima, India', lat: 25.68, lon: 94.11 },
  { key: 'itanagar', label: 'Itanagar, India', lat: 27.08, lon: 93.61 },
  { key: 'gangtok', label: 'Gangtok, India', lat: 27.33, lon: 88.61 },
  { key: 'puducherry', label: 'Puducherry, India', lat: 11.94, lon: 79.81 },
  { key: 'port-blair', label: 'Port Blair, India', lat: 11.62, lon: 92.73 },
  { key: 'leh', label: 'Leh, India', lat: 34.15, lon: 77.58 },
  { key: 'kavaratti', label: 'Kavaratti, India', lat: 10.57, lon: 72.64 },
  { key: 'gorakhpur', label: 'Gorakhpur, India', lat: 26.76, lon: 83.37 },
  { key: 'haridwar', label: 'Haridwar, India', lat: 29.95, lon: 78.16 },
  { key: 'roorkee', label: 'Roorkee, India', lat: 29.85, lon: 77.89 },
  { key: 'kharagpur', label: 'Kharagpur, India', lat: 22.35, lon: 87.23 },
  { key: 'vellore', label: 'Vellore, India', lat: 12.92, lon: 79.13 },
  { key: 'tirunelveli', label: 'Tirunelveli, India', lat: 8.71, lon: 77.76 },
  { key: 'thanjavur', label: 'Thanjavur, India', lat: 10.79, lon: 79.14 },
  { key: 'salem', label: 'Salem, India', lat: 11.66, lon: 78.15 },
  { key: 'coimbatore', label: 'Coimbatore, India', lat: 11.02, lon: 76.96 },
  { key: 'erode', label: 'Erode, India', lat: 11.34, lon: 77.72 },
  { key: 'belagavi', label: 'Belagavi, India', lat: 15.85, lon: 74.50 },
  { key: 'amaravati-ap', label: 'Amaravati, India', lat: 16.57, lon: 80.36 },
  { key: 'rajahmundry', label: 'Rajahmundry, India', lat: 17.00, lon: 81.80 },
  { key: 'kakinada', label: 'Kakinada, India', lat: 16.99, lon: 82.25 },
  { key: 'nanded', label: 'Nanded, India', lat: 19.15, lon: 77.32 },
  { key: 'ujjain', label: 'Ujjain, India', lat: 23.18, lon: 75.79 },
  { key: 'jhansi', label: 'Jhansi, India', lat: 25.45, lon: 78.57 },
  { key: 'thrissur', label: 'Thrissur, India', lat: 10.53, lon: 76.21 },
  { key: 'amaravati-mh', label: 'Amravati, India', lat: 20.94, lon: 77.78 },
  { key: 'dimapur', label: 'Dimapur, India', lat: 25.90, lon: 93.73 },
  { key: 'dibrugarh', label: 'Dibrugarh, India', lat: 27.47, lon: 94.91 },
  { key: 'silchar', label: 'Silchar, India', lat: 24.83, lon: 92.78 },
  // ---- International hubs ----
  { key: 'london', label: 'London, United Kingdom', lat: 51.51, lon: -0.13 },
  { key: 'berlin', label: 'Berlin, Germany', lat: 52.52, lon: 13.40 },
  { key: 'new-york', label: 'New York, United States', lat: 40.71, lon: -74.01 },
  { key: 'san-francisco', label: 'San Francisco, United States', lat: 37.77, lon: -122.42 },
  { key: 'dubai', label: 'Dubai, United Arab Emirates', lat: 25.20, lon: 55.27 },
  { key: 'singapore', label: 'Singapore, Singapore', lat: 1.35, lon: 103.82 },
  { key: 'sydney', label: 'Sydney, Australia', lat: -33.87, lon: 151.21 },
];

// ---------- helpers ----------

function cosine(a: number[], b: number[]): number {
  let dot = 0, ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; ma += a[i] * a[i]; mb += b[i] * b[i]; }
  return dot / (Math.sqrt(ma) * Math.sqrt(mb) + 1e-9);
}

function isWeekend(dateStr: string): boolean {
  const d = new Date(`${dateStr.replace(' ', 'T')}Z`);
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

function ensureUciData(): string {
  if (fs.existsSync(UCI_TXT)) return UCI_TXT;
  if (!fs.existsSync(UCI_ZIP)) {
    console.error('UCI zip not found. Download it first:');
    console.error(`  curl -o ${UCI_ZIP} ${UCI_URL}`);
    process.exit(1);
  }
  console.error('Extract the zip first: unzip -o ' + UCI_ZIP + ' -d ' + path.dirname(UCI_ZIP));
  process.exit(1);
}

// ---------- demand profiles ----------

function generateDemandProfiles() {
  const txt = ensureUciData();
  console.log('Streaming UCI load data...');

  const nClients = (() => {
    const fd = fs.openSync(txt, 'r');
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, 4096, 0);
    fs.closeSync(fd);
    const head = buf.slice(0, n).toString('utf-8');
    return head.split('\n')[0].split(';').length - 1;
  })();

  // dateStr -> hour -> aggregated kW across all clients (we track per-client sums per hour-slot later)
  // Memory-efficient: for each client keep per (dayType, hour) running sums.
  const sums = new Float64Array(nClients * 2 * 24); // [client][dayType 0=wd,1=we][hour]
  const counts = new Float64Array(nClients * 2 * 24);
  const clientMax = new Float64Array(nClients);
  const clientMean = new Float64Array(nClients);
  let nRows = 0;

  const stat = fs.statSync(txt);
  const fd = fs.openSync(txt, 'r');
  const CHUNK = 1 << 22; // 4MB
  const buf = Buffer.alloc(CHUNK + 4096);
  let leftover = '';
  let filePos = 0;
  while (filePos < stat.size) {
    const toRead = Math.min(CHUNK, stat.size - filePos);
    const n = fs.readSync(fd, buf, 0, toRead, filePos);
    filePos += n;
    const chunk = leftover + buf.slice(0, n).toString('utf-8');
    const lines = chunk.split('\n');
    leftover = lines.pop() ?? '';
    for (const line of lines) {
      if (!line || line.length < 20) continue;
      const parts = line.split(';');
      const dateStr = parts[0].replace(/"/g, '');
      const dt = new Date(`${dateStr.replace(' ', 'T')}Z`);
      if (isNaN(dt.getTime())) continue;
      const we = (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) ? 1 : 0;
      const hour = dt.getUTCHours();
      const dateOnly = dateStr.slice(0, 10);
      const dow = dt.getUTCDay();
      // DST days (23h/25h in the source data) are fine: they just contribute their rows.
      void isWeekend; // (kept helper for clarity; inline weekday check above)
      void dateOnly; void dow;
      for (let c = 0; c < nClients; c++) {
        const v = parseFloat(parts[c + 1]);
        if (!isFinite(v) || v <= 0) continue;
        const s = (c * 2 + we) * 24 + hour;
        sums[s] += v;
        counts[s] += 1;
        if (v > clientMax[c]) clientMax[c] = v;
        clientMean[c] += v;
      }
      nRows++;
    }
  }
  fs.closeSync(fd);
  for (let c = 0; c < nClients; c++) clientMean[c] /= nRows;

  console.log(`Processed ${nRows} rows, ${nClients} clients.`);

  const header = (() => {
    const fd = fs.openSync(txt, 'r');
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, 65536, 0);
    fs.closeSync(fd);
    return buf.slice(0, n).toString('utf-8').split('\n')[0].split(';').map((s) => s.replace(/"/g, ''));
  })();

  // Build normalized 24h weekday shape per client and match to target types.
  const profiles: Record<string, unknown> = {};
  const usedClients: number[] = [];

  for (const type of TARGET_TYPES) {
    let bestIdx = -1, bestScore = -1, bestShape: number[] = [];
    for (let c = 0; c < nClients; c++) {
      if (usedClients.includes(c)) continue;
      const shape: number[] = [];
      let peak = 0;
      for (let h = 0; h < 24; h++) {
        const s = (c * 2 + 0) * 24 + h; // weekday
        const avg = counts[s] > 0 ? sums[s] / counts[s] : 0;
        shape.push(avg);
        peak = Math.max(peak, avg);
      }
      if (peak < 50) continue; // skip trivial clients
      const norm = shape.map((v) => v / peak);
      const score = cosine(norm, SHAPE_SEEDS[type]);
      if (score > bestScore) { bestScore = score; bestIdx = c; bestShape = shape; }
    }
    if (bestIdx < 0) { console.warn(`No client matched ${type}`); continue; }
    usedClients.push(bestIdx);

    // Weekend curve for the same client.
    const weekend: number[] = [];
    let wPeak = 0;
    for (let h = 0; h < 24; h++) {
      const s = (bestIdx * 2 + 1) * 24 + h;
      const avg = counts[s] > 0 ? sums[s] / counts[s] : 0;
      weekend.push(avg);
      wPeak = Math.max(wPeak, avg);
    }

    profiles[type] = {
      client: header[bestIdx + 1],
      matchScore: Number(bestScore.toFixed(4)),
      weekday: bestShape.map((v) => Number(v.toFixed(3))),
      weekend: weekend.map((v) => Number((wPeak > 0 ? v : 0).toFixed(3))),
      weekendPeak: Number(wPeak.toFixed(3)),
    };
  }

  const demand = {
    source: 'UCI ElectricityLoadDiagrams20112014',
    citation: 'Trindade, A. (2015). ElectricityLoadDiagrams20112014 [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C58C86',
    license: 'UCI Machine Learning Repository dataset (permissive, cite as above)',
    granularity: '15-minute kW readings averaged into 24-hour weekday/weekend profiles per client',
    coverage: '2011-01-01 to 2015-01-01, 370 Portuguese clients',
    generatedAt: new Date().toISOString(),
    profiles,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'demand-profiles.json'), JSON.stringify(demand, null, 2));
  console.log(`Wrote demand-profiles.json (${TARGET_TYPES.length} types matched).`);
}

// ---------- solar profiles ----------

async function generateSolarProfiles() {
  const solarOnly = process.argv.includes('--solar-only');

  // In solar-only mode, merge into the existing file instead of starting fresh.
  const solar: { source: string; license: string; generatedAt: string; locations: Record<string, unknown> } =
    solarOnly && fs.existsSync(path.join(OUT_DIR, 'solar-profiles.json'))
      ? JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'solar-profiles.json'), 'utf-8'))
      : {
          source: 'Open-Meteo ERA5 archive (global horizontal irradiance)',
          license: 'CC BY 4.0 (cite: ERA5/ECMWF via Open-Meteo)',
          generatedAt: new Date().toISOString(),
          locations: {},
        };
  const locs = solar.locations;

  const pending = SOLAR_LOCATIONS.filter((loc) => !locs[loc.key]);
  console.log(`Solar locations: ${SOLAR_LOCATIONS.length} total, ${pending.length} to fetch.`);

  for (const loc of pending) {
    const year = 2023;
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}` +
      `&start_date=${year}-01-01&end_date=${year}-12-31&hourly=shortwave_radiation&timezone=auto`;
    let ok = false;
    for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
      try {
        console.log(`Fetching ERA5 irradiance for ${loc.label}...`);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`ERA5 request failed (${res.status})`);
        const json = await res.json();
        const rad: number[] = json.hourly.shortwave_radiation; // W/m², hourly
        const times: string[] = json.hourly.time;

        // Average by month and hour -> 12 x 24 matrix, plus overall typical day
        const monthHour: number[][] = Array.from({ length: 12 }, () => new Array(24).fill(0));
        const monthHourN: number[][] = Array.from({ length: 12 }, () => new Array(24).fill(0));
        const typical = new Array(24).fill(0);
        const typicalN = new Array(24).fill(0);
        for (let i = 0; i < times.length; i++) {
          const t = new Date(times[i] + 'Z'); // local-naive in, treat as local hour
          const h = new Date(times[i]).getHours();
          const m = t.getUTCMonth();
          const v = rad[i] ?? 0;
          monthHour[m][h] += v; monthHourN[m][h] += 1;
          typical[h] += v; typicalN[h] += 1;
        }
        const monthly = monthHour.map((arr, m) =>
          arr.map((v, h) => Number((v / Math.max(1, monthHourN[m][h])).toFixed(2)))
        );
        const typicalDay = typical.map((v, h) => Number((v / Math.max(1, typicalN[h])).toFixed(2)));

        locs[loc.key] = {
          label: loc.label,
          latitude: loc.lat,
          longitude: loc.lon,
          year,
          typicalDay,           // 24 values, W/m² mean over the year
          monthlyByHour: monthly, // 12 x 24, W/m² mean per month-hour
        };
        ok = true;
      } catch (e) {
        console.error(`  attempt ${attempt} failed: ${e instanceof Error ? e.message : e}`);
        if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
    if (!ok) throw new Error(`Failed to fetch ${loc.label} after 3 attempts`);
    // Persist after each location so an interrupted run keeps progress.
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, 'solar-profiles.json'), JSON.stringify(solar));
  }

  fs.writeFileSync(path.join(OUT_DIR, 'solar-profiles.json'), JSON.stringify(solar, null, 2));
  console.log(`Wrote solar-profiles.json (${Object.keys(locs).length} locations).`);
}

// ---------- main ----------

if (process.argv.includes('--solar-only')) {
  generateSolarProfiles().catch((e) => { console.error(e); process.exit(1); });
} else {
  generateDemandProfiles();
  generateSolarProfiles().catch((e) => { console.error(e); process.exit(1); });
}
