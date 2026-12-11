// Per-process Vite cache dir sweep (issue #50): dead-pid
// node_modules/.vite-<pid> dirs are removed on launch, live/own/other
// entries are preserved, and the cacheDir stays per-process so
// concurrent direct launches never collide on the command lock (#12).

import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import config, { isProcessAlive, sweepStaleViteCacheDirs } from "./vite.config";

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeNodeModules(): string {
  const dir = mkdtempSync(join(tmpdir(), "tandem-vite-cache-"));
  tempDirs.push(dir);
  return dir;
}

function makeCacheDir(nodeModulesDir: string, name: string): string {
  const dir = join(nodeModulesDir, name);
  mkdirSync(join(dir, "deps"), { recursive: true });
  writeFileSync(join(dir, "deps", "file.txt"), "stale cache\n");
  return dir;
}

describe("sweepStaleViteCacheDirs", () => {
  it("removes a dead pid's cache dir recursively", () => {
    const nodeModulesDir = makeNodeModules();
    const dead = makeCacheDir(nodeModulesDir, ".vite-424242");
    sweepStaleViteCacheDirs(nodeModulesDir, process.pid, () => false);
    expect(existsSync(dead)).toBe(false);
  });

  it("keeps a live pid's cache dir", () => {
    const nodeModulesDir = makeNodeModules();
    const live = makeCacheDir(nodeModulesDir, ".vite-424243");
    sweepStaleViteCacheDirs(
      nodeModulesDir,
      process.pid,
      (pid) => pid === 424243,
    );
    expect(existsSync(join(live, "deps", "file.txt"))).toBe(true);
  });

  it("keeps the own-pid dir even when every pid looks dead", () => {
    const nodeModulesDir = makeNodeModules();
    const own = makeCacheDir(nodeModulesDir, `.vite-${process.pid}`);
    sweepStaleViteCacheDirs(nodeModulesDir, process.pid, () => false);
    expect(existsSync(join(own, "deps", "file.txt"))).toBe(true);
  });

  it("keeps the shared dir, non-numeric names, unrelated dirs, and files", () => {
    const nodeModulesDir = makeNodeModules();
    const shared = makeCacheDir(nodeModulesDir, ".vite");
    const nonNumeric = makeCacheDir(nodeModulesDir, ".vite-abc");
    const unrelated = makeCacheDir(nodeModulesDir, "unrelated");
    const fileNamedLikeCache = join(nodeModulesDir, ".vite-424244");
    writeFileSync(fileNamedLikeCache, "not a directory\n");

    sweepStaleViteCacheDirs(nodeModulesDir, process.pid, () => false);

    expect(existsSync(shared)).toBe(true);
    expect(existsSync(nonNumeric)).toBe(true);
    expect(existsSync(unrelated)).toBe(true);
    expect(existsSync(fileNamedLikeCache)).toBe(true);
  });

  it("does not throw when node_modules is missing or is a file", () => {
    const nodeModulesDir = makeNodeModules();
    expect(() =>
      sweepStaleViteCacheDirs(join(nodeModulesDir, "missing")),
    ).not.toThrow();

    const filePath = join(nodeModulesDir, "not-a-directory");
    writeFileSync(filePath, "file, not a directory\n");
    expect(() => sweepStaleViteCacheDirs(filePath)).not.toThrow();
  });
});

describe("isProcessAlive", () => {
  it("reports the current process alive", () => {
    expect(isProcessAlive(process.pid)).toBe(true);
  });

  it("reports a pid beyond pid_max dead", () => {
    expect(isProcessAlive(999999999)).toBe(false);
  });

  it("never probes non-positive or non-integer pids", () => {
    expect(isProcessAlive(0)).toBe(false);
    expect(isProcessAlive(-1)).toBe(false);
    expect(isProcessAlive(1.5)).toBe(false);
    expect(isProcessAlive(Number.NaN)).toBe(false);
  });
});

describe("cacheDir regression pin (issue #12 lock isolation)", () => {
  it("stays per-process, not the shared node_modules/.vite", () => {
    const cacheDir = (config as { cacheDir?: string }).cacheDir ?? "";
    expect(cacheDir).toMatch(/node_modules\/\.vite-\d+$/);
    expect(cacheDir).not.toBe("node_modules/.vite");
  });
});
