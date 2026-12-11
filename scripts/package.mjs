// Zero-dependency ZIP writer for `tandem.zip` (issue #19).
//
// Hand-rolled on Node builtins only (fs/zlib/path/url): the jam machines
// and CI are guaranteed Node (package.json) but not a system `zip`
// binary, and new dependencies would churn the lockfile for ~80 lines of
// format code.
//
// Layout guarantees the ship gates rely on:
//   - `index.html` is literally the first entry, at the archive root
//     (no leading folder for any entry, no directory entries).
//   - `CREDITS` follows, then every remaining file sorted by POSIX path.
//   - Fixed DOS timestamp 1980-01-01 (date 0x21, time 0) so the committed
//     zip is byte-deterministic across rebuilds with identical content.

import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// CRC-32 (IEEE 802.3, poly 0xEDB88320) — table-driven, built once.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data) {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const DOS_DATE = 0x21; // 1980-01-01: ((1980-1980) << 9) | (1 << 5) | 1
const DOS_TIME = 0x0000;
const VERSION = 20; // version made by / needed: deflate + UTF-8 flag
const FLAGS = 0x0800; // bit 11: entry names are UTF-8
const METHOD_DEFLATE = 8;
const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    // statSync follows symlinks, so linked files/dirs are packed by content.
    if (statSync(full).isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function toPosix(relativePath) {
  return sep === "/" ? relativePath : relativePath.split(sep).join("/");
}

/**
 * Collect the ship entries for a built `dist/` tree.
 * Order: `index.html`, `CREDITS`, then everything else sorted by POSIX path.
 * Throws when `dist/index.html` is missing (fail loudly, never ship an
 * empty or root-less zip).
 */
export function collectEntries(distDir, repoRoot) {
  const indexHtml = join(distDir, "index.html");
  if (!existsSync(indexHtml)) {
    throw new Error(
      `dist/index.html not found in ${distDir} - run "npm run build" first`,
    );
  }

  const byName = new Map();
  for (const full of walkFiles(distDir)) {
    byName.set(toPosix(relative(distDir, full)), readFileSync(full));
  }

  // Vite copies `public/CREDITS` to `dist/CREDITS`; if a build ever lacks
  // it, fall back to the repo-root CREDITS so the zip always carries it.
  if (!byName.has("CREDITS") && repoRoot) {
    const rootCredits = join(repoRoot, "CREDITS");
    if (existsSync(rootCredits)) {
      byName.set("CREDITS", readFileSync(rootCredits));
    }
  }

  const rest = [...byName.keys()]
    .filter((name) => name !== "index.html" && name !== "CREDITS")
    .sort();
  const ordered = ["index.html"];
  if (byName.has("CREDITS")) ordered.push("CREDITS");
  ordered.push(...rest);

  return ordered.map((name) => ({ name, data: byName.get(name) }));
}

/**
 * Serialize entries ([{ name, data }], data Buffer/Uint8Array/string) to a
 * single ZIP Buffer, preserving entry order. Pure and deterministic:
 * fixed DOS timestamp, deflate via zlib.
 */
export function createZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.isBuffer(entry.data)
      ? entry.data
      : typeof entry.data === "string"
        ? Buffer.from(entry.data, "utf8")
        : Buffer.from(entry.data);
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(FLAGS, 6);
    local.writeUInt16LE(METHOD_DEFLATE, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra length
    localChunks.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(VERSION, 4); // version made by
    central.writeUInt16LE(VERSION, 6); // version needed
    central.writeUInt16LE(FLAGS, 8);
    central.writeUInt16LE(METHOD_DEFLATE, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); // extra length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number start
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE(0, 38); // external attributes
    central.writeUInt32LE(offset, 42); // local header offset
    centralChunks.push(central, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central directory disk
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16); // central directory offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, centralDirectory, eocd]);
}

function corruptZip(detail) {
  return new Error(
    `tandem.zip: ${detail} - not a readable zip archive; run "npm run build" to regenerate it`,
  );
}

/**
 * Parse a zip written by `createZip` back into [{ name, data }] entries
 * (data as Buffer, archive order). Scope is exactly what `createZip`
 * writes: deflate entries, no zip64, no data descriptors. Throws an
 * `Error` naming the structural problem on any malformed input.
 */
export function readZipEntries(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 22) {
    throw corruptZip("archive is too short to hold an end-of-central-directory record");
  }

  // Locate the EOCD record by scanning back from the end of the archive.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw corruptZip("end-of-central-directory record not found");
  }

  const count = buffer.readUInt16LE(eocd + 10);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (cdOffset > eocd || cdSize > eocd - cdOffset) {
    throw corruptZip("central directory extends past the end of the archive");
  }

  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buffer.length) {
      throw corruptZip("central directory is truncated");
    }
    if (buffer.readUInt32LE(pos) !== CENTRAL_SIG) {
      throw corruptZip(`bad central directory signature at offset ${pos}`);
    }
    const method = buffer.readUInt16LE(pos + 10);
    const crc = buffer.readUInt32LE(pos + 16);
    const compressedSize = buffer.readUInt32LE(pos + 20);
    const uncompressedSize = buffer.readUInt32LE(pos + 24);
    const nameLength = buffer.readUInt16LE(pos + 28);
    const extraLength = buffer.readUInt16LE(pos + 30);
    const commentLength = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw corruptZip("zip64 entries are not supported");
    }
    if (method !== METHOD_DEFLATE) {
      throw corruptZip(`unsupported compression method ${method} (only deflate is written by createZip)`);
    }
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd + extraLength + commentLength > buffer.length) {
      throw corruptZip("central directory entry name is truncated");
    }
    const name = buffer.toString("utf8", nameStart, nameEnd);

    if (localOffset + 30 > buffer.length) {
      throw corruptZip(`local header for entry "${name}" is truncated`);
    }
    if (buffer.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw corruptZip(`bad local header signature for entry "${name}" at offset ${localOffset}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw corruptZip(`entry "${name}" data is truncated`);
    }

    let data;
    try {
      data = inflateRawSync(buffer.subarray(dataStart, dataEnd));
    } catch (error) {
      throw corruptZip(
        `entry "${name}" cannot be inflated (${error instanceof Error ? error.message : String(error)})`,
      );
    }
    if (data.length !== uncompressedSize) {
      throw corruptZip(
        `entry "${name}" inflated to ${data.length} bytes, expected ${uncompressedSize}`,
      );
    }
    if (crc32(data) !== crc) {
      throw corruptZip(`entry "${name}" fails its CRC check`);
    }
    entries.push({ name, data });
    pos = nameEnd + extraLength + commentLength;
  }
  if (pos !== cdOffset + cdSize) {
    throw corruptZip("central directory size does not match the end-of-central-directory record");
  }
  return entries;
}

function entryDataToBuffer(data) {
  return Buffer.isBuffer(data)
    ? data
    : typeof data === "string"
      ? Buffer.from(data, "utf8")
      : Buffer.from(data);
}

/**
 * Diff two entry lists ([{ name, data }]) by name and inflated content.
 * Returns problem strings sorted by entry name; empty when identical.
 */
export function findZipDifferences(committedEntries, freshEntries) {
  const committed = new Map(
    committedEntries.map((entry) => [entry.name, entryDataToBuffer(entry.data)]),
  );
  const fresh = new Map(
    freshEntries.map((entry) => [entry.name, entryDataToBuffer(entry.data)]),
  );
  const problems = [];
  for (const name of [...new Set([...committed.keys(), ...fresh.keys()])].sort()) {
    if (!committed.has(name)) {
      problems.push(`entry "${name}" is missing from tandem.zip`);
    } else if (!fresh.has(name)) {
      problems.push(`entry "${name}" is not in a fresh build`);
    } else if (!committed.get(name).equals(fresh.get(name))) {
      problems.push(`entry "${name}" content differs from a fresh build`);
    }
  }
  return problems;
}

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Zip `distDir` to `outPath`. Defaults are repo-relative. */
export function packDist({
  distDir = join(REPO_ROOT, "dist"),
  repoRoot = REPO_ROOT,
  outPath = join(REPO_ROOT, "tandem.zip"),
} = {}) {
  const entries = collectEntries(distDir, repoRoot);
  const zip = createZip(entries);
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, zip);
  return { outPath, entries };
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    const { entries } = packDist();
    console.log(
      `tandem.zip: ${entries.length} entries, index.html at root`,
    );
    for (const entry of entries) {
      console.log(`  ${entry.name}`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
