// Freshness-guard tests (issue #73): fixture checks via an injected
// distDir and tmp committed zip (no vite spawn), pure parser/diff cases,
// plus one real-repo integration test against a fresh temp vite build.

import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkCommittedZip } from "./check-zip.mjs";
import {
  collectEntries,
  createZip,
  findZipDifferences,
  readZipEntries,
} from "./package.mjs";

const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeFixture({ withDistCredits = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "tandem-fresh-"));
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
  const committedZipPath = join(root, "tandem.zip");
  return { root, distDir, repoRoot, files, committedZipPath };
}

function writeCommittedZip(fixture, entries) {
  writeFileSync(
    fixture.committedZipPath,
    createZip(entries ?? collectEntries(fixture.distDir, fixture.repoRoot)),
  );
}

describe("checkCommittedZip (fixtures)", () => {
  it("reports fresh when the committed zip matches the build", () => {
    const fixture = makeFixture();
    writeCommittedZip(fixture);
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(true);
    expect(result.problems).toEqual([]);
    expect(result.entryCount).toBe(4);
  });

  it("names the entry whose content differs", () => {
    const fixture = makeFixture();
    const entries = collectEntries(fixture.distDir, fixture.repoRoot).map(
      (entry) => ({ name: entry.name, data: Buffer.from(entry.data) }),
    );
    const target = entries.find((e) => e.name === "assets/app-abc123.js");
    target.data[0] = target.data[0] ^ 0xff;
    writeCommittedZip(fixture, entries);
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(false);
    expect(result.problems).toEqual([
      'entry "assets/app-abc123.js" content differs from a fresh build',
    ]);
  });

  it("reports an entry dropped from the committed zip as missing", () => {
    const fixture = makeFixture();
    const entries = collectEntries(fixture.distDir, fixture.repoRoot).filter(
      (e) => e.name !== "sw.js",
    );
    writeCommittedZip(fixture, entries);
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(false);
    expect(result.problems).toEqual([
      'entry "sw.js" is missing from tandem.zip',
    ]);
  });

  it("reports an entry absent from a fresh build", () => {
    const fixture = makeFixture();
    const entries = collectEntries(fixture.distDir, fixture.repoRoot);
    entries.push({ name: "extra.txt", data: Buffer.from("extra\n") });
    writeCommittedZip(fixture, entries);
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(false);
    expect(result.problems).toEqual([
      'entry "extra.txt" is not in a fresh build',
    ]);
  });

  it("reports a missing committed zip instead of throwing", () => {
    const fixture = makeFixture();
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(false);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(/^tandem\.zip: missing/);
    expect(result.entryCount).toBe(4);
  });

  it("reports a corrupt committed zip as a parse problem", () => {
    const fixture = makeFixture();
    writeFileSync(fixture.committedZipPath, Buffer.from("not a zip archive\n"));
    const result = checkCommittedZip({
      repoRoot: fixture.repoRoot,
      committedZipPath: fixture.committedZipPath,
      distDir: fixture.distDir,
    });
    expect(result.fresh).toBe(false);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(/not a readable zip archive/);
  });
});

describe("readZipEntries", () => {
  it("round-trips createZip output byte-for-byte", () => {
    const entries = [
      { name: "index.html", data: Buffer.from("<!doctype html>\n") },
      { name: "assets/app-abc123.js", data: Buffer.from("console.log(1);\n".repeat(20)) },
    ];
    const parsed = readZipEntries(createZip(entries));
    expect(parsed.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    for (const [i, entry] of parsed.entries()) {
      expect(entry.data.equals(entries[i].data)).toBe(true);
    }
  });

  it("throws on garbage input", () => {
    expect(() => readZipEntries(Buffer.from("definitely not a zip"))).toThrow(
      /not a readable zip archive/,
    );
  });

  it("throws on a truncated archive", () => {
    const zip = createZip([{ name: "index.html", data: Buffer.from("hello\n") }]);
    expect(() => readZipEntries(zip.subarray(0, zip.length - 10))).toThrow(
      /not a readable zip archive/,
    );
  });
});

describe("findZipDifferences", () => {
  it("returns no problems for identical content across data types", () => {
    const committed = [
      { name: "index.html", data: "<!doctype html>\n" },
      { name: "sw.js", data: new Uint8Array(Buffer.from("// sw\n")) },
    ];
    const fresh = [
      { name: "index.html", data: Buffer.from("<!doctype html>\n") },
      { name: "sw.js", data: Buffer.from("// sw\n") },
    ];
    expect(findZipDifferences(committed, fresh)).toEqual([]);
  });

  it("sorts multiple problems by entry name", () => {
    const committed = [
      { name: "b.js", data: Buffer.from("changed\n") },
      { name: "a-extra.txt", data: Buffer.from("extra\n") },
    ];
    const fresh = [
      { name: "b.js", data: Buffer.from("original\n") },
      { name: "c-missing.txt", data: Buffer.from("missing\n") },
    ];
    expect(findZipDifferences(committed, fresh)).toEqual([
      'entry "a-extra.txt" is not in a fresh build',
      'entry "b.js" content differs from a fresh build',
      'entry "c-missing.txt" is missing from tandem.zip',
    ]);
  });
});

describe("checkCommittedZip (real repo)", () => {
  it("finds the committed tandem.zip fresh against a fresh build", () => {
    const repoRoot = fileURLToPath(new URL("../", import.meta.url));
    const result = checkCommittedZip({ repoRoot });
    expect(result.problems).toEqual([]);
    expect(result.fresh).toBe(true);
    expect(result.entryCount).toBeGreaterThan(0);
    expect(readZipEntries(readFileSync(join(repoRoot, "tandem.zip")))).toHaveLength(
      result.entryCount,
    );
  }, 180_000);
});
