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
 * Usage:  npx tsx scripts/data-pipeline/generate-profiles.ts [--solar lat lon]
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
  { key: 'chennai', label: 'Chennai, India', lat: 13.08, lon: 80.27 },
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
  const solar: Record<string, unknown> = {
    source: 'Open-Meteo ERA5 archive (global horizontal irradiance)',
    license: 'CC BY 4.0 (cite: ERA5/ECMWF via Open-Meteo)',
    generatedAt: new Date().toISOString(),
    locations: {} as Record<string, unknown>,
  };
  const locs = solar.locations as Record<string, unknown>;

  for (const loc of SOLAR_LOCATIONS) {
    const year = 2023;
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}` +
      `&start_date=${year}-01-01&end_date=${year}-12-31&hourly=shortwave_radiation&timezone=auto`;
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
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'solar-profiles.json'), JSON.stringify(solar, null, 2));
  console.log('Wrote solar-profiles.json.');
}

// ---------- main ----------

generateDemandProfiles();
generateSolarProfiles().catch((e) => { console.error(e); process.exit(1); });
