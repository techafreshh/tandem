# Tandem — Design

`DESIGN.md` is the visual source of truth for Tandem: the carnival palette,
rounded type, thick outlines, role color-coding, world-object semantics, UI
layout, and motion. It is **descriptive-normative** — every value below is
extracted verbatim from the shipped code, and that code is what a reader of
this document should expect the game to look like. Where older prose
(`tandem-brief.md`, the PRD) disagrees with the shipped code, the shipped
code wins and this document says so explicitly.

## Principles

- **Flat carnival color, no realism.** Everything is flat `MeshBasicMaterial`
  color (see [Shape and outline](#shape-and-outline)) — no textures, no
  lighting, no gradients in the 3D scene. Color carries meaning; shape
  carries the rest.
- **One shared body, two color-coded roles.** The co-op fiction — one player
  steers, one hops, neither owns the whole body — is visible everywhere:
  STEER is always sky, HOP is always pink, in cabinets, HUD text, and the
  versus blobs (§ Role coding).
- **Color is never the only signal.** Every color-coded element is paired
  with a text label ("BOT = STEER", "P1 — STEER", "SPACE") in the same
  colors, so the meaning survives color alone.
- **Chunky and legible at a glance.** Thick ink outlines, big rounded type,
  oversized banners, and silhouettes readable at tens of pixels. Motion is
  short, punchy, and always tied to an event (jump, land, spring, recoil).
- **Offline by default.** The system rounded font stack ships with the OS;
  no font is downloaded, embedded, or bundled (see Typography). The whole
  visual system must work with the network disabled.

## Palette

Hexes are written uppercase `#RRGGBB` here; the code uses `0x…` numeric
literals. The core palette is `CARNIVAL_COLORS` in `src/render/carnival.ts`.

| Token | Hex | Role |
| --- | --- | --- |
| `cream` | `#FFF3D6` | Page and scene background; crumbling-platform segments |
| `pink` | `#FF2E88` | Primary accent; the HOP role; default blob body; spring pads, cannon muzzles |
| `lime` | `#7ED321` | Static platforms; active checkpoint flag |
| `sky` | `#29B6F6` | The STEER role; door frame; cannon barrels; versus player-2 blob |
| `skyLight` | `#81D4FA` | Door panel |
| `yellow` | `#FFC107` | Stars, sun, door knob, moving-platform deck, cannon wheels, checkpoint disc |
| `purple` | `#7C5CFF` | Accent-only (bunting, balloons, confetti, near tents) |
| `white` | `#FFFFFF` | Blob eyes, clouds, tent stripes |
| `ink` | `#26221C` | Outlines and text; feet, pupils, spike/spring/checkpoint hardware |

### Accent cycle

`ACCENT_COLORS` in `src/render/carnival.ts` is the shared cycle for
balloons, bunting, and confetti, in this exact order: **pink, lime, sky,
yellow, purple** — i.e. `#FF2E88`, `#7ED321`, `#29B6F6`, `#FFC107`,
`#7C5CFF`. Elements advance through the cycle by index, so adjacent
balloons and bunting flags never share a neighbor color.

### CSS derivatives

These colors live only in the `<style>` block of `index.html`; they are
deliberately not part of `CARNIVAL_COLORS`:

| Hex | Use |
| --- | --- |
| `#FFF8E7` | Panel/cabinet/menu background ("panel cream") and the text color on pressed pink `.panel` buttons |
| `#0288D1` | STEER HUD text (sky darkened for small text on cream) |
| `#D81B60` | HOP HUD text (pink darkened for small text on cream) |

### Toy-only neutrals

Secondary neutrals used only by world toys in `src/render/toys.ts`; they are
not core `CARNIVAL_COLORS` tokens:

| Hex | Use |
| --- | --- |
| `#DFE6EE` | Spike teeth |
| `#90A4AE` | Spring coil bars |
| `#B0BEC5` | Inactive checkpoint flag (lit checkpoints switch to lime `#7ED321`) |

## Role coding: STEER and HOP

- **STEER = sky.** Cabinet border `#29B6F6`, HUD text `#0288D1`. The
  versus player-2 blob is also sky (`#29B6F6`, `src/main.ts`).
- **HOP = pink.** Cabinet border `#FF2E88`, HUD text `#D81B60`. The
  co-op blob's default body is the same pink (`#FF2E88`,
  `src/render/blob.ts`).
- **Pressed toggle = pink on cream.** One shared rule in `index.html`
  lists `.panel button[aria-pressed="true"]`,
  `#versus-toggle[aria-pressed="true"]`, and
  `#audio-mute[aria-pressed="true"]`; all three invert to a `#FF2E88`
  background with `#FFF8E7` text (in practice the pause mutators, the
  versus toggle, and the mute button).
- **Focus = sky outline.** Every interactive element shows
  `:focus-visible` as a `3px` solid `#29B6F6` outline with `2px` offset.
- **Labels always travel with color.** Cabinets ("BOT — STEER" / "A / D or
  ← →", "BOT — HOP" / "SPACE") and the HUD ("BOT = STEER" / "BOT = HOP")
  pair the role color with words, so role never depends on hue alone.

## Typography

The shipped stack, verbatim from `.overlay` in `index.html`:

```
ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", system-ui, sans-serif
```

This is the system rounded stack — **no downloaded or embedded font ships**.
The PRD (§7.8/§8) promised "one embedded rounded display font (WOFF2)";
that line is superseded by what ships (see README, "Offline and
performance"). If a webfont is ever bundled, this section and
`src/render/design.test.ts` must change in the same edit.

Type scale (all from `index.html`; weight/size):

| Element | Size / weight | Notes |
| --- | --- | --- |
| Title (`#title`) | 48px / 800 | `letter-spacing: 0.12em`, top 24px |
| Panel title | 36px / 900 | Pause, campaign map, results headings |
| Press to play | 28px / 700 | `letter-spacing: 0.08em` |
| Cabinet status | 26px / 900 | Role word plus key hint below |
| Solo / results rank / versus HUD | 24px / 900 | `#solo-both`, `#results-rank`, `#hud-versus` |
| Map tile number | 22px / 900 | |
| HUD stats (`#hud-stats`) | 20px / 900 | `line-height: 1.4` |
| Panel stats (`.panel-stat`) | 20px / 800 | `line-height: 1.5` |
| Buttons / `.hud` | 18px / 800 | `.panel button`, `#map-open`, `#versus-toggle`, `.hud` |
| Hint | 16px / 600 | Bottom-center control reminder |
| Map tile name / time / par / lock | 16px / 800, 15px / 700, 15px / 700, 13px / 900 | Tiles show best time and `PAR: m:ss.s` (#120) |
| Cabinet hint | 14px / 700 at 0.75 opacity | Secondary to the status line |
| Audio controls | 14px / 800 | |
| Verify output | monospace 13px | `#verify-output`, pre-wrapped |
| Banners (`#swap-banner`, `#versus-banner`) | `clamp(56px, 12vw, 110px)` / 900 | `letter-spacing: 0.08em`, `4px 4px 0 #26221C` text shadow |

Conventions: display text is written uppercase in the markup (there is no
`text-transform`), with generous letter-spacing (`0.04em`–`0.12em`
depending on size). Ink `#26221C` is the default text color on cream.

## Shape and outline

- **Borders:** `3px`–`4px` solid ink (`#26221C`) on panels, cabinets,
  buttons, and the audio control box. Role-colored cabinet borders (sky /
  pink) replace the ink border on the two lobby cabinets only.
- **Radii:** `8px` on buttons, `10px` on the audio controls, `12px` on
  panels and cabinets. Nothing is pill- or square-shaped.
- **Flat 3D color:** the world and background use flat `MeshBasicMaterial`
  — no textures, no lighting, no shadows. Outlines in 3D are literal ink
  geometry (stripe, base, pole) rather than strokes.
- **Chunky circles:** the blob is a circle scaled by
  `TUNING.BODY_HALF_W` / `TUNING.BODY_HALF_H` (both `0.45` in
  `src/config/tuning.ts`); eyes, pupils, feet, wheels, and the sun reuse
  the same unit-circle vocabulary. Stars are a chunky 5-point shape.

## World-object color semantics

From `createToysVisual` in `src/render/toys.ts` and `createDoorVisual` in
`src/render/scene.ts`:

| Object | Colors |
| --- | --- |
| Static platform | lime `#7ED321` slab |
| Moving platform | yellow deck, ink stripe along the top edge, pink direction chevrons at both ends |
| Crumbling platform | alternating pink and cream segments ("crumbling candy") |
| Spikes | ink base bar with `#DFE6EE` cone teeth |
| Spring | ink base, `#90A4AE` coil bars, pink launch pad |
| Checkpoint | ink pole, yellow base disc; flag is lime `#7ED321` when active, `#B0BEC5` when inactive |
| Cannon | ink base, yellow wheels, sky barrel, pink muzzle |
| Star (collectible) | yellow 5-point star |
| Confetti | the accent cycle (pink, lime, sky, yellow, purple), pooled particles |
| Door | sky frame `#29B6F6`, `skyLight` panel `#81D4FA`, yellow knob `#FFC107` |

## Scene composition and parallax

From `createScene`/`fitCamera`/`applyCameraTilt` in
`src/render/scene.ts` and `createCarnivalBackground`/
`updateCarnivalBackground` in `src/render/carnival.ts`:

- **Camera:** orthographic, framing `16` tiles across co-op
  (`TUNING.VIEW_WIDTH`) and `8` tiles in versus (`TUNING.VERSUS_VIEW_WIDTH`);
  height follows the viewport aspect around `TUNING.VIEW_CENTER_Y`.
  Rooms are long eastward courses (#120): spawn at `x = -6`, door at
  the far east, each room carrying its own horizontal `bounds`
  (`minX -8` to just past the door). The co-op camera follows the
  body (view's left edge 2 tiles west of the body, clamped inside
  the room bounds — `coopCameraTargetX`/`updateFollowCamera` in
  `src/render/scene.ts`); the versus leader camera clamps to the
  same bounds. The results card and map tiles show the room's
  `PAR: m:ss.s` alongside the run time.
- **Camera tilt (render-only, #102):** `applyCameraTilt(camera,
  tiltDegrees)` in `src/render/scene.ts` rolls the orthographic camera
  about its Z axis (`camera.rotation.z = degToRad(tiltDegrees)`,
  returned in radians). The angle is room data —
  `cameraTiltDegrees` on `RoomDef` in `src/rooms/roomDefs.ts`: `3` degrees
  for Room 2 "Trust fall" (the one tilted room; the gentle roll hides
  its gap from the steerer) and `0` for every other room. Framing math
  (`fitCamera`, `updateLeaderCamera`, `snapLeaderCamera`) never touches
  `rotation.z`; `src/main.ts` applies the current room's tilt
  synchronously in `loadRoomWorld` and re-asserts it every frame before
  `renderer.render`, so resize/leader/`lookAt` paths cannot silently
  level Room 2. Tilt changes nothing in physics or layout.
- **Background:** scene background is cream `#FFF3D6`
  (`0xfff3d6` in `scene.ts`), matching the page background.
- **Parallax layers** drift against camera travel at `0.08` (far), `0.22`
  (mid), and `0.45` (near), at depths `z = -6`, `z = -4`, `z = -2.5`.
  Each layer is built twice across `PATTERN_WIDTH` (`22`) tiles and
  wrapped camera-relatively, so the carnival repeats seamlessly
  along the long rooms:
  - *Far:* yellow sun with rays, white clouds, large pink/white striped tents.
  - *Mid:* balloon clusters and a sagging bunting garland, both on the
    accent cycle.
  - *Near:* smaller striped tents framing the playfield edges.

## Blob character

From `createBlob`/`updateBlobVisual` in `src/render/blob.ts`:

- **Build:** pink `#FF2E88` default body (the HOP color), ink feet and
  pupils, white eyes. The versus player-2 blob reuses the same build in
  sky `#29B6F6`.
- **Squash and stretch** (flat plateau, then linear ease back to neutral):
  - Jump: plateau `1.16` scale Y for `0.16s`, recover over `0.1s`.
  - Land: plateau `0.78` scale Y for `0.16s`, recover over `0.12s`
    (applied last so squash wins on the landing frame).
  - Splat (death/respawn): `0.42` scale Y by `1.5` scale X with a `1.55`
    eye-pop, easing back as the physics splat timer runs down.
  - Continuous stretch from vertical velocity between the envelopes,
    clamped so the body never distorts past its envelope range.
- **Eyes:** pupils track the held steer axis directly, limited to
  `0.055` X / `0.035` Y travel (`PUPIL_MAX_OFFSET_X/Y`) so the pupil edge
  stays inside the eye white; a small vertical drift follows velocity.
- **Feet:** alternate a `0.035` bob while running grounded (grounded
  with a non-zero steer axis); otherwise the bob is `0` and the feet
  rest at their base position (at rest, airborne, or not steering).
- **Giant-head mutator:** multiplies the finished envelope scale so
  squash/stretch keep working at the bigger size.

## UI layout and screens

From the `<style>` block and body of `index.html`, and
`screenVisibilityForMode`/`mountScreens` in `src/ui/screens.ts`:

- **Canvas:** full-viewport (`100vw` × `100vh`), behind every overlay.
- **Pointer-events contract:** `.overlay` is `pointer-events: none` by
  default so the canvas/game receives input; only `.panel`, `#map-open`,
  `#versus-toggle`, and `#audio-controls` re-enable pointers.
- **One screen at a time:** exactly one screen group's UI shows per mode —
  lobby chrome (title, press-to-play, cabinets, hint), room HUD (stats,
  steer/hop HUD), or neither:

  | Mode | Lobby chrome | Room HUD | Versus toggle | Map-open button |
  | --- | --- | --- | --- | --- |
  | `lobby` | shown | hidden | shown | shown |
  | `room` | hidden | shown | shown | hidden |
  | `paused` | hidden | hidden | hidden | hidden |
  | `results` | hidden | hidden | hidden | hidden |
  | `map` | hidden | hidden | hidden | shown |

- **Sizes:** panels `320px` wide; the campaign map widens its panel to
  `min(780px, 94vw)` with a 5-column tile grid; lobby cabinets `220px`;
  panels are capped at `max-height: calc(100vh - 32px)` with
  `overflow-y: auto`, and at viewport heights up to `720px` the pause panel
  compacts (`16px 20px` padding, `28px` title, `6px` button margin/padding,
  `16px` buttons) so Quit to map stays on-screen (#122). At viewport
  widths up to `600px` the lobby restacks into non-overlapping vertical
  bands (#123): the title compacts (`top: 12px`, `36px`), the audio
  controls move below it (`top: 60px`, volume slider `64px` wide),
  press-to-play/map/versus bands follow, and the lobby cabinets
  center-stack at `min(320px, calc(100vw - 32px))` wide (`top: 259px`
  steer, `top: 349px` hop), with `#solo-both` at `top: 439px`; the
  map/versus buttons widen to `min(300px, calc(100vw - 32px))` so they
  stay on one line.
- **Key positions:** title top `24px`; cabinets top `150px`, `20px` from
  their screen edge; press-to-play top `96px`; HUD role labels bottom
  `44px` at the left/right edges; hint bottom `16px` centered; HUD stats
  top-left `16px`; audio controls top-right `16px`; panels centered.
- **Z-index scale:** interactive chrome (audio controls,
  versus toggle) `5`, campaign map `6`, map-open and versus HUD `7`,
  banners `8`, verify output `9`.
- **States:** disabled buttons at `0.45` opacity. Locked campaign-map
  tiles render at that same effective `0.45` opacity / `default` cursor
  via `.panel button:disabled`, because locked tiles are disabled
  buttons inside `.panel`; there is no separate locked-tile
  opacity/cursor rule.

## Motion

All motion is short and event-driven; nothing loops decoratively except
the ambient carnival life:

- **Banner pop:** `#swap-banner` and `#versus-banner` share the
  `swap-pop` keyframes — `0.45s ease-out both`, scale `0.5 → 1.15 → 1`
  (opacity held at 1). The SWAP! banner is pink (`#FF2E88`); the versus banner is darkened sky (`#0288D1`).
- **Balloon bob** (`src/render/carnival.ts`): each balloon drifts on
  sine offsets in X and Y from its base position with its own phase/speed.
- **Star spin/bob** (`src/render/toys.ts`): live stars rotate continuously
  and bob `0.07` units; collected stars hide immediately.
- **Spring coil** (`src/render/toys.ts`): on a spring event the coil
  scale Y recovers `0.55 → 1` over `0.22s`.
- **Cannon recoil** (`src/render/toys.ts`): the barrel group kicks back
  `0.16` units along its aim over `0.25s`, with a confetti burst.
- **Crumble shake** (`src/render/toys.ts`): a crumbling platform jitters
  sideways, increasing with urgency as its fall timer runs down.
- **Blob envelopes** (`src/render/blob.ts`): jump/land/splat squash and
  stretch as documented under Blob character.
- **Confetti** (`src/render/toys.ts`): pooled accent-colored particles
  burst from cannons, scaled by a sine envelope over their life.

## Accessibility constraints

What ships today (documented, not aspirational):

- Color is always paired with text labels (role cabinets, HUD), so STEER /
  HOP coding never depends on hue alone.
- `:focus-visible` shows a `3px` solid `#29B6F6` outline, offset `2px`, on
  every button, the volume slider, and the toggles.
- Disabled buttons dim to `0.45` opacity with the `default` cursor.
  Locked map tiles are disabled buttons inside `.panel`, so they share
  that effective rendering via `.panel button:disabled` — state is
  never color-only (locked tiles also carry the 🔒 LOCKED label and a
  "locked" aria-label).
- Hiding a screen blurs any focused element inside it
  (`src/ui/screens.ts`), so a hidden button cannot swallow a later Space
  press.
- Body text is ink `#26221C` on cream `#FFF8E7`/`#FFF3D6`; role HUD text
  uses the darkened `#0288D1` / `#D81B60` variants for legibility at 18px.

Any future accessibility upgrade (contrast ratios, color-blind palettes)
must update this section in the same change as the code.

## Token source map and change rule

| Token / value | Owning source |
| --- | --- |
| `CARNIVAL_COLORS`, `ACCENT_COLORS`, parallax factors | `src/render/carnival.ts` |
| `#FFF8E7`, `#0288D1`, `#D81B60`, type scale, radii, layout, z-index, `swap-pop` | `<style>` in `index.html` |
| Blob build, colors, squash/stretch envelopes, pupil limits | `src/render/blob.ts` (`createBlob`, `updateBlobVisual`) |
| Door colors `0x29b6f6` / `0x81d4fa` / `0xffc107`, scene background `0xfff3d6`, view widths | `src/render/scene.ts` (`createDoorVisual`, `createScene`) |
| Camera tilt (`cameraTiltDegrees`; Room 2 `3`, others `0`) | `src/render/scene.ts` (`applyCameraTilt`), `src/rooms/roomDefs.ts` (`RoomDef.cameraTiltDegrees`), applied per frame in `src/main.ts` |
| Toy colors and motion cues, neutrals `0xdfe6ee` / `0x90a4ae` / `0xb0bec5` | `src/render/toys.ts` (`createToysVisual`, `updateToysVisual`) |
| Versus player-2 blob `0x29b6f6` | `src/main.ts` (`createBlob` call) |
| Screen visibility matrix | `src/ui/screens.ts` (`screenVisibilityForMode`) |
| `BODY_HALF_W/H` `0.45`, `VIEW_WIDTH` 16, `VERSUS_VIEW_WIDTH` 8 | `src/config/tuning.ts` (`TUNING`) |

Known duplication: a few hexes are repeated as literals instead of
referencing `CARNIVAL_COLORS` — the door frame/panel/knob and scene
background in `src/render/scene.ts`, the default body `0xff2e88` and ink /
white in `src/render/blob.ts`, and the player-2 blob `0x29b6f6` in
`src/main.ts`. They are listed here so a palette change touches every
copy; consolidating them into one token source is future work, not part
of this document. The confetti pool initialization in
`src/render/toys.ts` references `CARNIVAL_COLORS.white` instead of
repeating `0xffffff`, so it is not a literal copy.

**Change rule:** changing any value in this document requires updating
the owning code in the same change — `src/render/design.test.ts` enforces
palette/font agreement between this file and the shipped sources.
