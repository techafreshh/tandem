import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";

// Per-process cache dirs (see the cacheDir entry below) would accumulate
// forever: killed or crashed servers never get to clean up after
// themselves. So every launch sweeps sibling dirs whose owning pid is
// dead, and the exit hook removes its own dir on a clean shutdown.
// Cleanup is best-effort only — failures are swallowed so a sweep can
// never fail a launch.
export function isProcessAlive(pid: number): boolean {
  // kill(0, 0) would probe our own process group, so non-positive or
  // non-integer pids are never probed.
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // ESRCH: no such process. Anything else (EPERM: the process exists
    // but is not ours to signal) is treated as alive — keeping a stale
    // dir is a leak, deleting a live one would break lock isolation.
    return code !== "ESRCH";
  }
}

export function sweepStaleViteCacheDirs(
  nodeModulesDir = "node_modules",
  ownPid = process.pid,
  isAlive: (pid: number) => boolean = isProcessAlive,
): void {
  let entries;
  try {
    entries = readdirSync(nodeModulesDir, { withFileTypes: true });
  } catch {
    // Missing node_modules (fresh clone) or not a directory: no-op.
    return;
  }
  for (const entry of entries) {
    try {
      // Dirent.isDirectory() is false for regular files and symlinks,
      // so only real .vite-<pid> directories are ever touched.
      if (!entry.isDirectory()) continue;
      const match = /^\.vite-(\d+)$/.exec(entry.name);
      if (!match) continue;
      const pid = Number(match[1]);
      if (pid === ownPid) continue;
      if (isAlive(pid)) continue;
      rmSync(join(nodeModulesDir, entry.name), {
        recursive: true,
        force: true,
      });
    } catch {
      // Best-effort per entry: one bad dir must not stop the sweep.
    }
  }
}

const ownCacheDir = `node_modules/.vite-${process.pid}`;
sweepStaleViteCacheDirs();

process.on("exit", () => {
  try {
    rmSync(ownCacheDir, { recursive: true, force: true });
  } catch {
    // exit handlers cannot be async; a failed removal is left for the
    // next launch's sweep.
  }
});

const port = Number(process.env.PORT) || 5173;

export default defineConfig({
  base: "./",
  // Vite 8's command-lock plugin (active on direct `vite preview`/`vite dev`
  // launches without --bypass-lock; the npm scripts already pass that flag)
  // crashes a new preview when <cacheDir>/lock names another live preview
  // for this project — a leftover smoke-test server or the runtime and
  // holdout scenario servers side by side on different ports. A
  // per-process cacheDir puts each launch in its own lock namespace so
  // direct launches never collide. Cost: the dev dependency cache is
  // rebuilt per launch (one dependency); no effect on builds or tests.
  // The sweep above deletes cache dirs left behind by dead pids, so the
  // accumulation this scheme would otherwise cause is bounded.
  cacheDir: ownCacheDir,
  server: {
    host: true,
    port,
    strictPort: true,
  },
  preview: {
    host: true,
    port,
    strictPort: true,
  },
});
