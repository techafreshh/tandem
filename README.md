# Tandem

A local co-op party platformer where two players share one body: one steers, one jumps — nobody owns the whole body, and it only works if you both do.

## Controls

- **Steer:** A/D or ←/→
- **Hop:** Space (hold for a higher jump)

## Run

```sh
npm install
npm run dev
```

## Test and build

```sh
npm test
npm run build
```

The production build is emitted to `dist/`.

## Ship the production zip

`npm run build` is the ship command: it type-checks, builds to `dist/`,
and packs `tandem.zip` at the repo root with `index.html` at the archive
root (no leading folder), followed by `CREDITS` and the `assets/` files.
To re-zip an existing `dist/` without rebuilding, run `npm run package`.

Check the artifact before submitting:

```sh
unzip -l tandem.zip   # first entry must be exactly `index.html`
unzip -t tandem.zip   # CRC OK for every entry
npm run check:zip     # tandem.zip must match a fresh production build
```

`npm run check:zip` rebuilds into a temp dir and compares every entry's
contents against the committed `tandem.zip` (the same check runs in CI).
If it reports stale entries, run `npm run build` and commit the
regenerated `tandem.zip`.

Serve the unzipped folder with any static server and verify the shipped
build, e.g.:

```sh
unzip tandem.zip -d /tmp/tandem-ship
python3 -m http.server 8123 --directory /tmp/tandem-ship
```

Then load `http://localhost:8123/?verify=1` — the production build must
report `VERIFY: 10/10 PASS` with zero console errors (`?verify=1` runs the
same scripted campaign suite as `npm test`).

## Audio

Synth-only, no bundled audio assets.

All music and sound effects are synthesized at runtime with the WebAudio API (see `src/audio/audio.ts`), and voice barks use the browser `speechSynthesis` API. No audio files are bundled or downloaded, so playing the game makes no requests to non-local origins. Use the mute button or volume slider in the interface to control sound. See `CREDITS` for the full asset statement.

See [DESIGN.md](DESIGN.md) for the visual source of truth: palette, typography, role color-coding, layout, and motion.

## Offline and performance

The production build needs no network at runtime: fonts are the system rounded stack, and a service worker (`public/sw.js`, registered by production builds) precaches the app shell so a reload with the network disabled still boots the first frame. Audio starts only after a real user gesture, keeping the console free of autoplay warnings. Load the build with `?verify=1` to run the scripted campaign suite plus a Room 9 frame-time measurement (`PERF` line); rolling fps/frame-time stats are also exposed on `window.__tandem.getPerf()`.
