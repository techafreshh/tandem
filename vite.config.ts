import { defineConfig } from "vite";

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
  cacheDir: `node_modules/.vite-${process.pid}`,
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
