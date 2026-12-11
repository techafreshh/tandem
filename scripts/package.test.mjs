// Zip packager tests (issue #19): parse real ZIP bytes written by
// scripts/package.mjs — central directory walk, raw-inflate round-trip,
// determinism, CREDITS fallback, missing-dist failure.

import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { collectEntries, createZip, packDist } from "./package.mjs";

const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeFixture({ withDistCredits = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "tandem-pkg-"));
  tempDirs.push(root);
  const distDir = join(root, "dist");
  const repoRoot = join(root, "repo");
  mkdirSync(join(distDir, "assets"), { recursive: true });
  mkdirSync(repoRoot, { recursive: true });

  const files = {
    "index.html": Buffer.from("<!doctype html><title>Tandem</title>PRESS TO PLAY\n"),
    "assets/app-abc123.js": Buffer.from("console.log('tandem');\n".repeat(40)),
    "sw.js": Buffer.from("// service worker\n"),
  };
  if (withDistCredits) files["CREDITS"] = Buffer.from("dist credits\n");
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(distDir, name), data);
  }
  writeFileSync(join(repoRoot, "CREDITS"), Buffer.from("root credits\n"));
  return { root, distDir, repoRoot, files };
}

// Locate the EOCD record by scanning back, then walk central headers.
function parseZip(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  expect(eocd).toBeGreaterThanOrEqual(0);
  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < count; i++) {
    expect(buffer.readUInt32LE(pos)).toBe(0x02014b50);
    const nameLength = buffer.readUInt16LE(pos + 28);
    const extraLength = buffer.readUInt16LE(pos + 30);
    const commentLength = buffer.readUInt16LE(pos + 32);
    entries.push({
      name: buffer.toString("utf8", pos + 46, pos + 46 + nameLength),
      compressedSize: buffer.readUInt32LE(pos + 20),
      uncompressedSize: buffer.readUInt32LE(pos + 24),
      localOffset: buffer.readUInt32LE(pos + 42),
    });
    pos += 46 + nameLength + extraLength + commentLength;
  }
  expect(pos).toBe(eocd); // central directory ends exactly at EOCD
  return entries;
}

function inflateEntry(buffer, entry) {
  const at = entry.localOffset;
  expect(buffer.readUInt32LE(at)).toBe(0x04034b50);
  const nameLength = buffer.readUInt16LE(at + 26);
  const extraLength = buffer.readUInt16LE(at + 28);
  const start = at + 30 + nameLength + extraLength;
  return inflateRawSync(buffer.subarray(start, start + entry.compressedSize));
}

describe("collectEntries", () => {
  it("orders index.html first, then CREDITS, then the rest sorted", () => {
    const { distDir, repoRoot } = makeFixture();
    const names = collectEntries(distDir, repoRoot).map((e) => e.name);
    expect(names).toEqual([
      "index.html",
      "CREDITS",
      "assets/app-abc123.js",
      "sw.js",
    ]);
  });

  it("throws when dist/index.html is missing", () => {
    const { root, repoRoot } = makeFixture();
    expect(() => collectEntries(join(root, "nope"), repoRoot)).toThrow(
      /dist\/index\.html/,
    );
  });

  it("falls back to the repo-root CREDITS when dist lacks one", () => {
    const { distDir, repoRoot } = makeFixture({ withDistCredits: false });
    const entries = collectEntries(distDir, repoRoot);
    const credits = entries.find((e) => e.name === "CREDITS");
    expect(credits).toBeDefined();
    expect(credits.data.toString("utf8")).toBe("root credits\n");
    expect(entries[1].name).toBe("CREDITS");
  });
});

describe("createZip", () => {
  it("puts index.html first at the archive root with no leading folder", () => {
    const { distDir, repoRoot } = makeFixture();
    const parsed = parseZip(createZip(collectEntries(distDir, repoRoot)));
    expect(parsed[0].name).toBe("index.html");
    for (const entry of parsed) {
      expect(entry.name.startsWith("/")).toBe(false);
      expect(entry.name.startsWith("./")).toBe(false);
      expect(entry.name).not.toContain("dist/");
    }
  });

  it("round-trips every entry byte-for-byte through raw inflate", () => {
    const { distDir, repoRoot, files } = makeFixture();
    const buffer = createZip(collectEntries(distDir, repoRoot));
    for (const entry of parseZip(buffer)) {
      const expected = files[entry.name];
      expect(expected, entry.name).toBeDefined();
      expect(inflateEntry(buffer, entry).equals(expected)).toBe(true);
      expect(entry.uncompressedSize).toBe(expected.length);
    }
  });

  it("is deterministic: same entries produce identical bytes", () => {
    const { distDir, repoRoot } = makeFixture();
    const entries = collectEntries(distDir, repoRoot);
    expect(createZip(entries).equals(createZip(entries))).toBe(true);
  });
});

describe("packDist", () => {
  it("writes tandem.zip whose bytes parse with index.html first", () => {
    const { root, distDir, repoRoot } = makeFixture();
    const outPath = join(root, "tandem.zip");
    const result = packDist({ distDir, repoRoot, outPath });
    expect(result.outPath).toBe(outPath);
    expect(result.entries.map((e) => e.name)).toEqual([
      "index.html",
      "CREDITS",
      "assets/app-abc123.js",
      "sw.js",
    ]);
    const parsed = parseZip(readFileSync(outPath));
    expect(parsed[0].name).toBe("index.html");
    expect(parsed.map((e) => e.name)).toContain("CREDITS");
  });
});
