#!/usr/bin/env node
/**
 * Reproducible data preparation script:
 * 1. Downloads official Eurostat GISCO NUTS 2024 & NUTS 2021 attribute tables
 *    and writes versioned JSON catalogs to data/geography/.
 * 2. Compresses tour_occ_nin2m_linear_2_0.csv (213.5 MB) into a lossless
 *    code-only gzipped CSV + metadata dictionary (~3.0 MB) in data/processed/
 *    for reliable local and Vercel Serverless execution.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";

const ROOT = process.cwd();
const RAW_CSV = path.join(ROOT, "tour_occ_nin2m_linear_2_0.csv");
const GEO_DIR = path.join(ROOT, "data", "geography");
const PROC_DIR = path.join(ROOT, "data", "processed");

const GISCO_URLS = {
  2024: "https://gisco-services.ec.europa.eu/distribution/v2/nuts/csv/NUTS_AT_2024.csv",
  2021: "https://gisco-services.ec.europa.eu/distribution/v2/nuts/csv/NUTS_AT_2021.csv",
};

/** Official Eurostat English country names (NUTS 0 / ISO-2 + Eurostat EL/UK). */
const EUROSTAT_COUNTRY_ENGLISH = {
  AL: "Albania",
  AT: "Austria",
  BE: "Belgium",
  BG: "Bulgaria",
  CH: "Switzerland",
  CY: "Cyprus",
  CZ: "Czechia",
  DE: "Germany",
  DK: "Denmark",
  EE: "Estonia",
  EL: "Greece",
  ES: "Spain",
  FI: "Finland",
  FR: "France",
  HR: "Croatia",
  HU: "Hungary",
  IE: "Ireland",
  IS: "Iceland",
  IT: "Italy",
  LI: "Liechtenstein",
  LT: "Lithuania",
  LU: "Luxembourg",
  LV: "Latvia",
  ME: "Montenegro",
  MK: "North Macedonia",
  MT: "Malta",
  NL: "Netherlands",
  NO: "Norway",
  PL: "Poland",
  PT: "Portugal",
  RO: "Romania",
  RS: "Serbia",
  SE: "Sweden",
  SI: "Slovenia",
  SK: "Slovakia",
  TR: "Türkiye",
  UK: "United Kingdom",
  BA: "Bosnia and Herzegovina",
  XK: "Kosovo",
  UA: "Ukraine",
  MD: "Moldova",
  GE: "Georgia",
};

/** RFC 4180 CSV single-line parser supporting quoted commas & escaped quotes. */
function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function inferNutsLevel(code) {
  if (code.length < 2 || code.length > 5) return null;
  return code.length - 2;
}

function inferParentCode(code) {
  if (code.length <= 2 || code.length > 5) return null;
  return code.slice(0, code.length - 1);
}

async function fetchAndSaveNutsCatalog(year) {
  const url = GISCO_URLS[year];
  console.log(`Fetching official Eurostat GISCO NUTS ${year} from ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch GISCO NUTS ${year}: HTTP ${res.status}`);
  }
  const text = (await res.text()).replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const idx = Object.fromEntries(headers.map((h, i) => [h, i]));

  const entries = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const code = (cols[idx.NUTS_ID] ?? "").trim();
    const countryCode = (cols[idx.CNTR_CODE] ?? "").trim();
    const level = inferNutsLevel(code);
    if (!code || level === null) continue;
    const nameLatin = (cols[idx.NAME_LATN] ?? "").trim();
    const nameNative = (cols[idx.NUTS_NAME] ?? "").trim();
    entries.push({
      code,
      countryCode,
      countryNameEn: EUROSTAT_COUNTRY_ENGLISH[countryCode] ?? countryCode,
      level,
      parentCode: inferParentCode(code),
      nameLatin,
      nameNative,
      displayName: level === 0 ? (EUROSTAT_COUNTRY_ENGLISH[code] ?? nameLatin) : nameLatin,
      mountType: (cols[idx.MOUNT_TYPE] ?? "").trim() || null,
      urbanType: (cols[idx.URBN_TYPE] ?? "").trim() || null,
      coastType: (cols[idx.COAST_TYPE] ?? "").trim() || null,
    });
  }

  entries.sort((a, b) => a.level - b.level || a.code.localeCompare(b.code));

  const catalog = {
    vintage: `NUTS ${year}`,
    year,
    authority: "Eurostat GISCO",
    sourceUrl: url,
    fetchedAt: new Date().toISOString(),
    entryCount: entries.length,
    levelCounts: {
      0: entries.filter((e) => e.level === 0).length,
      1: entries.filter((e) => e.level === 1).length,
      2: entries.filter((e) => e.level === 2).length,
      3: entries.filter((e) => e.level === 3).length,
    },
    entries,
  };

  fs.mkdirSync(GEO_DIR, { recursive: true });
  const outPath = path.join(GEO_DIR, `nuts-${year}.json`);
  fs.writeFileSync(outPath, JSON.stringify(catalog, null, 2), "utf-8");
  console.log(`Saved ${outPath} (${entries.length} entries)`);
  return catalog;
}

async function buildCompactDataset() {
  if (!fs.existsSync(RAW_CSV)) {
    throw new Error(`Raw source CSV not found at ${RAW_CSV}`);
  }
  fs.mkdirSync(PROC_DIR, { recursive: true });
  const stat = fs.statSync(RAW_CSV);
  const compactPath = path.join(PROC_DIR, "tour_occ_nin2m.compact.csv.gz");
  const metaPath = path.join(PROC_DIR, "tour_occ_nin2m.meta.json");

  console.log(`Streaming ${RAW_CSV} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)...`);

  const gzip = zlib.createGzip({ level: 9 });
  const outStream = fs.createWriteStream(compactPath);
  gzip.pipe(outStream);

  // Header for lossless compact projection
  gzip.write("c_resid,month,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS\n");

  const rl = readline.createInterface({
    input: fs.createReadStream(RAW_CSV, { encoding: "utf-8" }),
    crlfDelay: Infinity,
  });

  let headers = null;
  let idx = {};
  let rowCount = 0;
  let missingObsCount = 0;
  let trueZeroCount = 0;
  const flagCounts = {};
  const confCounts = {};
  const sourceGeoLabels = {};
  const unitLabels = {};
  const residenceLabels = {};
  const monthLabels = {};
  const flagLabels = {};
  const confLabels = {};
  const emptyColumnsCount = {};
  let structureMeta = null;

  for await (const rawLine of rl) {
    if (!headers) {
      headers = parseCsvLine(rawLine.replace(/^\uFEFF/, ""));
      idx = Object.fromEntries(headers.map((h, i) => [h.trim(), i]));
      for (const h of headers) emptyColumnsCount[h] = 0;
      continue;
    }
    if (!rawLine) continue;
    const cols = parseCsvLine(rawLine);
    rowCount++;

    for (let i = 0; i < headers.length; i++) {
      if (!(cols[i] ?? "").trim()) {
        emptyColumnsCount[headers[i]]++;
      }
    }

    if (!structureMeta) {
      structureMeta = {
        structure: cols[idx["STRUCTURE"]] ?? "",
        structureId: cols[idx["STRUCTURE_ID"]] ?? "",
        structureName: cols[idx["STRUCTURE_NAME"]] ?? "",
        freq: cols[idx["freq"]] ?? "",
        freqLabel: cols[idx["Time frequency"]] ?? "",
        naceR2: cols[idx["nace_r2"]] ?? "",
        naceR2Label:
          cols[
            idx[
              "Statistical classification of economic activities in the European Community (NACE Rev. 2)"
            ]
          ] ?? "",
      };
    }

    const cResid = cols[idx["c_resid"]] ?? "";
    const month = cols[idx["month"]] ?? "";
    const unit = cols[idx["unit"]] ?? "";
    const geo = cols[idx["geo"]] ?? "";
    const timePeriod = cols[idx["TIME_PERIOD"]] ?? "";
    const obsValue = (cols[idx["OBS_VALUE"]] ?? "").trim();
    const obsFlag = (cols[idx["OBS_FLAG"]] ?? "").trim();
    const confStatus = (cols[idx["CONF_STATUS"]] ?? "").trim();

    if (!(geo in sourceGeoLabels)) {
      sourceGeoLabels[geo] = cols[idx["Geopolitical entity (reporting)"]] ?? geo;
    }
    if (!(unit in unitLabels)) {
      unitLabels[unit] = cols[idx["Unit of measure"]] ?? unit;
    }
    if (!(cResid in residenceLabels)) {
      residenceLabels[cResid] = cols[idx["Country of residence"]] ?? cResid;
    }
    if (!(month in monthLabels)) {
      monthLabels[month] = cols[idx["Month"]] ?? month;
    }
    if (obsFlag && !(obsFlag in flagLabels)) {
      flagLabels[obsFlag] = cols[idx["Observation status (Flag) V2 structure"]] ?? obsFlag;
    }
    if (confStatus && !(confStatus in confLabels)) {
      confLabels[confStatus] = cols[idx["Confidentiality status (flag)"]] ?? confStatus;
    }

    if (obsValue === "") {
      missingObsCount++;
    } else if (Number(obsValue) === 0) {
      trueZeroCount++;
    }
    if (obsFlag) flagCounts[obsFlag] = (flagCounts[obsFlag] ?? 0) + 1;
    if (confStatus) confCounts[confStatus] = (confCounts[confStatus] ?? 0) + 1;

    const ok = gzip.write(
      `${cResid},${month},${unit},${geo},${timePeriod},${obsValue},${obsFlag},${confStatus}\n`
    );
    if (!ok) {
      await new Promise((resolve) => gzip.once("drain", resolve));
    }
  }

  await new Promise((resolve, reject) => {
    outStream.on("finish", resolve);
    outStream.on("error", reject);
    gzip.end();
  });

  const compactStat = fs.statSync(compactPath);
  const meta = {
    sourceFileName: path.basename(RAW_CSV),
    sourceFileSizeBytes: stat.size,
    compactFileName: path.basename(compactPath),
    compactFileSizeBytes: compactStat.size,
    generatedAt: new Date().toISOString(),
    sourceHeaders: headers,
    emptyColumnsCount,
    rowCount,
    missingObsCount,
    trueZeroCount,
    flagCounts,
    confCounts,
    structureMeta,
    dictionaries: {
      geoLabels: sourceGeoLabels,
      unitLabels,
      residenceLabels,
      monthLabels,
      flagLabels,
      confLabels,
    },
  };

  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf-8");
  console.log(
    `Built ${compactPath} (${(compactStat.size / (1024 * 1024)).toFixed(2)} MB) and ${metaPath} for ${rowCount} rows.`
  );
}

async function main() {
  await fetchAndSaveNutsCatalog(2024);
  await fetchAndSaveNutsCatalog(2021);
  await buildCompactDataset();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
