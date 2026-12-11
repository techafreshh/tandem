// Freshness guard for the committed `tandem.zip` (issue #73).
//
// Rebuilds the app with `vite build` into a temp dir (never
// `npm run build`, which would overwrite the zip before comparing it),
// inflates both archives, and reports any entry whose content diverges.
// Content comparison (not raw bytes) is immune to zlib version drift.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  collectEntries,
  findZipDifferences,
  readZipEntries,
} from "./package.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

/**
 * Build the app into a fresh temp dir with `vite build` only.
 * Returns { distDir, tempRoot }; caller owns (and must remove) tempRoot.
 * Throws when vite is not installed or the build fails.
 */
export function buildFreshDist(repoRoot = REPO_ROOT) {
  const viteBin = join(repoRoot, "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(viteBin)) {
    throw new Error(
      `vite not found at ${viteBin} - run "npm ci" first`,
    );
  }
  const tempRoot = mkdtempSync(join(tmpdir(), "tandem-freshness-"));
  const distDir = join(tempRoot, "dist");
  try {
    execFileSync(
      process.execPath,
      [viteBin, "build", "--outDir", distDir, "--emptyOutDir"],
      {
        cwd: repoRoot,
        stdio: "pipe",
        // Pin production: under vitest the parent env carries
        // NODE_ENV=test, which changes the emitted bundle and would
        // make a fresh production zip look stale.
        env: { ...process.env, NODE_ENV: "production" },
      },
    );
  } catch (error) {
    rmSync(tempRoot, { recursive: true, force: true });
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? String(error.stderr ?? "").trim()
        : "";
    throw new Error(
      `fresh vite build failed${stderr ? `: ${stderr}` : ` (${error instanceof Error ? error.message : String(error)})`}`,
    );
  }
  return { distDir, tempRoot };
}

/**
 * Compare the committed `tandem.zip` against a fresh build of the
 * current sources. When `distDir` is omitted the checker builds to a
 * temp dir (and removes it); build failures throw, while staleness and
 * a missing/corrupt committed zip are returned as problems.
 */
export function checkCommittedZip({
  repoRoot = REPO_ROOT,
  committedZipPath = join(repoRoot, "tandem.zip"),
  distDir,
} = {}) {
  let built = null;
  const effectiveDistDir = distDir ?? (built = buildFreshDist(repoRoot)).distDir;
  try {
    const freshEntries = collectEntries(effectiveDistDir, repoRoot);
    const entryCount = freshEntries.length;

    if (!existsSync(committedZipPath)) {
      return {
        fresh: false,
        problems: [`tandem.zip: missing at ${committedZipPath}`],
        entryCount,
      };
    }

    let committedEntries;
    try {
      committedEntries = readZipEntries(readFileSync(committedZipPath));
    } catch (error) {
      return {
        fresh: false,
        problems: [error instanceof Error ? error.message : String(error)],
        entryCount,
      };
    }

    const problems = findZipDifferences(committedEntries, freshEntries);
    return { fresh: problems.length === 0, problems, entryCount };
  } finally {
    if (built) {
      rmSync(built.tempRoot, { recursive: true, force: true });
    }
  }
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    const result = checkCommittedZip();
    if (!result.fresh) {
      for (const problem of result.problems) {
        console.error(problem);
      }
      console.error(
        'Run "npm run build" and commit the regenerated tandem.zip.',
      );
      process.exit(1);
    }
    console.log(
      `tandem.zip is fresh: ${result.entryCount} entries match a fresh build`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
