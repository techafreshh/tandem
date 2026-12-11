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

## Audio

Synth-only, no bundled audio assets.

All music and sound effects are synthesized at runtime with the WebAudio API (see `src/audio/audio.ts`), and voice barks use the browser `speechSynthesis` API. No audio files are bundled or downloaded, so playing the game makes no requests to non-local origins. Use the mute button or volume slider in the interface to control sound. See `CREDITS` for the full asset statement.

## Offline and performance

The production build needs no network at runtime: fonts are the system rounded stack, and a service worker (`public/sw.js`, registered by production builds) precaches the app shell so a reload with the network disabled still boots the first frame. Audio starts only after a real user gesture, keeping the console free of autoplay warnings. Load the build with `?verify=1` to run the scripted campaign suite plus a Room 9 frame-time measurement (`PERF` line); rolling fps/frame-time stats are also exposed on `window.__tandem.getPerf()`.
