---
type: project
created: 2026-12-11
status: active
tags: [game-dev, threejs, party-game, opengame-jam, prd]
source_brief: ../../tandem-brief.md
deadline: 2026-12-18 23:59 PT
---

# Tandem — Product Requirements Document

| Field | Value |
|---|---|
| Product | **Tandem** — local co-op party platformer, two players share one body |
| Jam | OpenGame Game Jam #1 (opengame.io), Party / social & sandbox track |
| Entries close | **2026-12-18 23:59 PT** (authoring starts 2026-12-11 — 7 days) |
| Platform | Desktop browser, keyboard only, no account, no server |
| Players | 2 on one keyboard · 1 + bot partner · 1 claiming both roles (hard mode) |
| Engine | Three.js, orthographic 2D view, fresh codebase (no reuse from Half-Light) |
| Language / build | **TypeScript + Vite** → static build, `index.html` at root, zipped for OpenGame upload |
| Source of truth | `tandem-brief.md` — locked decisions from the brief win over this PRD |

---

## 1. Executive Summary

Hierarchical pitch: *two players, one body — one steers, one jumps.* Tandem is a
90-second-to-learn, 10-minute comedy platformer built for a friend on the same
keyboard. Player 1 owns left/right, Player 2 owns jump, and neither can move
the creature alone. The game is not about execution; it is about negotiating
out loud — *"JUMP. JUMP. NOW. NO, LEFT!"* — and then laughing when the
body-button of coordination fails anyway.

The MVP is a 10-room co-op campaign (30–60 s per room) with optional stars per
room, mid-level **role swaps** in later rooms, solo play with either both
roles claimed by one person or a **bot partner** who fills any unclaimed role.
A versus race mode (both players driving complete bodies, best of 5) and
post-campaign party mutators are the protected stretch layer: they ship only
if the co-op core and the bot pass their gates (see §4 and §12).

**Core value proposition:** the only party game on the jam page where you
physically cannot blame your own hands — you have to blame your friend's.

**MVP goal statement:** By 2026-12-17, ship a static browser build in which
2-player co-op, solo + bot, and solo-both-roles all complete all 10 rooms at
60 fps with zero console errors, stars/settings persisting across reloads,
and versus race working end-to-end if Phase 3 passes its gate.

## 2. Mission

> Nobody owns the whole body, and the body only works if you both do.

### Core principles

1. **Loud, silly, forgiving, fast.** Never fiddly, punishing, or quiet.
   Deaths are punchlines (splat, eyes pop, half-second respawn), not failures.
2. **Coordination is the difficulty, controls never are.** Generous coyote
   time, jump buffering, and variable jump height are non-negotiable.
3. **The body is the star.** Squash-and-stretch, googly eyes that look where
   you move, stubby feet, giant hand-drawn reaction text. Art serves the blob.
4. **Anyone can play in under a minute.** Big "PRESS TO PLAY" lobby, role
   claimed by pressing any steering/jump key, unclaimed role = bot. No menus
   to study, no account, no tutorial document.
5. **Ship the joke, cut the chrome.** Server, online play, editor, and story
   are out. Comic timing, a reliable bot, and 10 completable rooms are in.

## 3. Target Users

| Persona | Who | Technical comfort | Needs / pain points |
|---|---|---|---|
| **The Pair** (primary) | Two friends, one laptop, party/jam browsing. Often one is a non-gamer. | Low–medium; will not read instructions | Instant roles ("you steer, I jump"), readable at shouting distance, funny failures, session over in 10 minutes |
| **The Solo Claimer** | One player who wants the hard mode: both roles on one person | Medium | A real challenge that is still forgiving; clear HUD showing which role is theirs |
| **The Lone Wolf** | One player, no friend available right now | Medium | Bot partner that feels like a buddy (wobbles, reacts late), never a TAS robot; full completion possible alone |
| **The Rival Pair** | Same Pair, second sitting | Medium | Versus best-of-5, star bragging rights on the campaign map, mutators for replay |
| **The Jam Judge** (secondary) | OpenGame entrant browser, ~2 min attention | Medium–high | First frame draws fast/offline, first joke lands in <30 s, no console errors, obvious controls on screen |

**Key user needs:** 60-second teachability, comedy over punishment,
same-keyboard comfort (no 3+ key chords — see Risk R3), and a game that is
fully completable by every party composition (2P, solo+bot, solo-both).

## 4. MVP Scope

### In scope — MVP core (protected to the deadline)

**Core gameplay**

- [ ] One shared blob body: steer (left/right) + jump, neither role acts alone
- [ ] Forgiving physics: coyote 0.10 s, jump buffer 0.12 s, variable jump height, asymmetric gravity (fast fall)
- [ ] Hazards with instant splat respawn (≤0.5 s) at room start / checkpoint
- [ ] Springs, moving platforms, crumbling candy platforms, confetti cannons
- [ ] Mid-level **role swap** ("SWAP!" banner) in Rooms 7, 9, 10
- [ ] 3 optional stars per room (30 total), tracked per room on the campaign map
- [ ] Deaths / timer HUD, in-room role labels ("you = STEER" / "you = HOP")

**Content**

- [ ] 10 campaign rooms per §7 room table, 30–60 s each (~10 min total)
- [ ] Campaign map: 10 tiles, star counts, lock states, best times

**Solo & bot**

- [ ] Solo hard mode: one person claims both roles
- [ ] Bot partner fills any unclaimed role and finishes every room
- [ ] Lobby role-claim: press a key to claim; unclaimed after countdown/start = bot

**UI / persistence**

- [ ] Lobby → map → room → results card ("CERTIFIED DISASTER"-style rank) loop
- [ ] Pause: Resume / Restart / Quit (Mutators entry present, §4 stretch)
- [ ] `localStorage`: stars, best times, settings (volume/mute), unlock flags — survive reload

**Audio (library/synth-first, see §7)**

- [ ] WebAudio-synthesized SFX: boing, splat, pop, confetti hiss, star ding
- [ ] Looping carnival music loop (CC0 library track or tiny procedural loop)
- [ ] Voice barks via browser `speechSynthesis` fallback ("WHEE!", "NOOO!", "AGAIN!")

**Technical / ship**

- [ ] Fixed-timestep 60 Hz simulation decoupled from render; orthographic Three.js
- [ ] 60 fps on an ordinary laptop, zero console errors, responsive to resize
- [ ] Static Vite build, `index.html` at root, first frame draws offline
- [ ] Scripted-input completable check for all 10 rooms (Definition of Done, §11)

### Stretch — ships only if Phase 3 gate passes (in priority order)

- [ ] Versus race: both players drive complete bodies, shared-screen leader camera, first to door, best of 5, star head-start (§7)
- [ ] Party mutators unlocked after campaign: low gravity, slippery floor, mirrored controls, giant head
- [ ] ElevenLabs pre-generated voice barks (6–10 clips) + music bed replacing synth fallback — **decision gate, §7/§14 R5**

### Out of scope

- [ ] Online multiplayer / matchmaking (local keyboard only)
- [ ] Level editor or user-created rooms
- [ ] Mobile / touch controls
- [ ] 4-player modes
- [ ] Story text beyond reaction barks and rank jokes
- [ ] Campaign beyond 10 rooms; accounts, server, ads, analytics

## 5. User Stories

**US1 — The Pair learns by playing.**
As a pair of friends on one keyboard, I want to claim STEER and HOP by
pressing any key in the lobby, so that we are playing (and arguing) within
30 seconds. *Example: P1 taps `A`, the STEER cabinet lights up "P1 — STEER";
P2 taps `Space`, HOP lights up; Room 1's single gap teaches the rest.*

**US2 — Coordination, not execution.**
As the hopper, I want jump buffering, coyote time, and hold-for-higher jumps,
so that I only ever fail because we didn't agree, never because the jump ate
my input. *Example: pressing jump 0.1 s before landing still jumps at the
ledge edge; holding `Space` clears the high candy ledge, tapping it doesn't.*

**US3 — Swap twist.**
As either player, I want roles to swap mid-level with a big "SWAP!" banner,
so that re-learning my own hands produces the room's best argument.
*Example: Room 7, halfway across a spring chain — the banner flashes, the
steerer suddenly owns jump, and the body confidently runs off a ledge.*

**US4 — Solo + bot.**
As a lone player, I want to claim STEER and let the bot HOP (or vice versa),
so that the full campaign is completable without a second human.
*Example: bot-STEER wobbles toward the door, jumps a beat late at a gap, and
shouts "AGAIN!" on respawn like a friend who means it.*

**US5 — Solo hard mode.**
As one player, I want to claim both roles, so that I can attempt the
campaign as a pure coordination-with-myself challenge. *Example: `A`/`D` in
the left hand, `Space` under the right thumb, deaths counter climbing.*

**US6 — Stars & map.**
As a returning player, I want 3 stars per room and best times on the map
tiles, so that "one more run" has a target. *Example: Room 4 finished with
2/3 stars — the missing star sits on the momentum line only a held jump reaches.*

**US7 — Versus race.**
As a rival pair, I want to race the same rooms in complete bodies, best of
5, so that losing a round demands an immediate rematch. *Example: shared
screen, camera glued to the leader; the trailer gets bubble-wrapped back
into frame, star pickup grants the head-start bump, first body through the
door takes the round.*

**US8 — Mutators & results comedy.**
As a finished-campaign pair, I want a results rank joke and unlockable
mutators (low gravity, slippery, mirrored, giant head), so that replay is a
party trick, not homework. *Example: Results card reads "CERTIFIED
DISASTER — 14 deaths"; next run is slippery + giant head.*

## 6. Core Architecture & Patterns

### Approach

A single-page TypeScript app. Three.js renders a 2D side-scroller with an
orthographic camera; all gameplay is simulated in the X/Y plane with a
dedicated fixed-timestep physics step. The defining abstraction is the
**RoleInput**: each role (STEER, HOP) is driven by an interchangeable source —
human keyboard state or the bot controller — so solo, co-op, versus, and
scripted verification all feed the same body controller untouched.

### App states

`Lobby → CampaignMap → Room → ResultsCard`, with `Paused` and (stretch)
`VersusRound` as overlays/variants of `Room`. Versus reuses the room
simulation with two bodies and two full input sets — no separate engine.

### Directory structure

```
/ index.html            (Vite root)
src/
  main.ts               boot, state machine, main loop
  config/tuning.ts      ALL physics/timing constants (tile = 1 world unit)
  input/keyboard.ts     key map, edge detection, role claim
  input/roles.ts        RoleInput abstraction (HumanSource | BotSource | ScriptSource)
  bot/botPartner.ts     heuristic driver (§7)
  physics/body.ts       blob controller: run/jump/gravity/coyote/buffer
  physics/world.ts      tile AABB collision, one-way/crumbles/movers/springs
  rooms/roomDefs.ts     data-driven RoomDef[] (10 rooms, stars, checkpoints, swap triggers)
  rooms/hazards.ts      spikes / cannons / springs / confetti emitters
  render/scene.ts       orthographic camera (incl. versus leader camera), parallax
  render/blob.ts        chunky blob mesh, squash-stretch, googly eyes, feet
  render/carnival.ts    procedural tents/balloons/stripes (no textures)
  audio/audio.ts        WebAudio synth SFX + music loop + speech barks
  ui/lobby.ts  ui/map.ts  ui/hud.ts  ui/results.ts  ui/pause.ts
  save/save.ts          localStorage schema v1 (stars, best times, settings, unlocks)
  verify/scripted.ts    scripted-input completable check (§11)
public/audio/           CC0 library clips if adopted (credited in CREDITS)
```

### Key patterns & principles

- **Fixed timestep, decoupled render:** accumulator at 60 Hz sim; render
  interpolates/uses latest state. Frame-rate independence, deterministic
  scripted tests.
- **Data-driven rooms:** a room is data (platforms, hazards, stars, door,
  checkpoints, swap points), never hand-coded per-level logic.
- **Role abstraction:** `BodyController` consumes `{ axis: -1|0|1, jumpHeld, jumpPressed }`
  for STEER and HOP separately. Human, bot, and script sources are swappable
  per role, per player. This one pattern carries co-op, solo, bot, versus
  verification, and the §11 scripted-completable gate.
- **Generous-feel tuning in one place:** coyote/buffer/gravity live in
  `config/tuning.ts` and are the first thing tuned in playtests.
- **Procedural everything:** shapes + reused materials/geometries, pooled
  confetti particles; no texture pipeline. One embedded rounded display font.
- **Events, not webs:** deaths/stars/door emit small callbacks → HUD, SFX,
  confetti, and save subscribers. No global singleton soup.

## 7. Tools / Features

### 7.1 The body (one blob, two owners)

| Param | Value | Notes |
|---|---|---|
| Run speed | ~8 tiles/s | Snappy; instant stop/turn (forgiving) |
| Jump apex | ~3.4 tiles | Hold `Space` for height, tap for hop (variable height) |
| Gravity | Asymmetric: gentler rise, fast fall | Fall speed capped; "heavy" 2D feel |
| Coyote time | 0.10 s | Jump still counts just after leaving a ledge |
| Jump buffer | 0.12 s | Early press fires on landing |
| Respawn | ≤0.5 s at start/checkpoint | Splat scale-pop + eyes pop; **never** a lives system |

The body **cannot act without both inputs being respected**: no steer input
from the STEER owner/bot = no horizontal move; no HOP press = no jump.
Eyes look toward current move direction; squash on land/jump.

### 7.2 Input mapping

| Mode | STEER | HOP |
|---|---|---|
| Co-op (2P) | P1: `A`/`D` (arrows also accepted on the STEER role) | P2: `Space` (hold = higher) |
| Solo both-roles | `A`/`D` | `Space` |
| Solo + bot | Human claims one role in lobby; bot takes the other | (same) |
| Versus (stretch) | P1: `A`/`D` · P2: `←`/`→` | P1: `W` · P2: `↑` or `Space` |

*Versus keymap is an assumption to validate in a Day-1 playtest (§15); the
co-op map is locked by the brief. Design constraint: never require a 3-key
chord — cheap keyboards ghost (Risk R3).*

### 7.3 Bot partner

Fills any unclaimed role (STEER, HOP, or — in a solo-both-roles failure
fallback — never both). Heuristic driver, deliberately human:

- **STEER bot:** heads toward the room's door waypoint chain; slows near
  ledges; small sinusoidal wobble + occasional overshoot correction.
- **HOP bot:** jumps when a gap/obstacle sensor (ahead-and-below probe)
  triggers within a tuned distance; reaction delay 0.12–0.25 s; occasionally
  jumps a beat early/late within the forgiving physics window.
- **Fails like a friend:** same splat/VOICE reactions, no TAS-perfect lines.
- **Reliability backstop:** each `RoomDef` carries a waypoint chain the bot
  steers along, so "bot finishes every room" (§11) is testable, not hopeful.

### 7.4 Rooms (10) — campaign curve: teach → combine → swap → finale

| # | Room | Teaches / twist | Signature elements |
|---|---|---|---|
| 1 | Meet your hands | Each role alone | Flat ground, one gap |
| 2 | Trust fall | Hopper calls the gap | Ledge + camera tilt hides gap from steerer |
| 3 | Springs | Aim × timing | Spring pads |
| 4 | The long jump | Momentum | Runway → held jump |
| 5 | Crumbles | Keep moving | Falling candy platforms |
| 6 | Cannon alley | Dodge while moving | Confetti cannon volleys |
| 7 | SWAP! | First role swap | Mid-level banner swap |
| 8 | Escalator | Vertical chase | Moving platforms, camera rises |
| 9 | The gauntlet | Everything | One checkpoint |
| 10 | Finale | Chase, swaps twice | Confetti ending |

Each room: door (exit), 0–1 checkpoints, 3 stars (one greedy, one sneaky,
one skill), par 30–60 s, hazards per table. Rooms 7/9/10 verify swap
mid-flight and mid-spring, not just on flat ground.

### 7.5 Hazards & toys

Spikes (splat), springs (boing + set vertical impulse), moving platforms
(carry the body), crumbling candy (timer → fall), confetti cannons (timed
volleys, visual laugh even on hit). Touch hazard = splat + instant respawn
at start/checkpoint; death counter ++; no other punishment.

### 7.6 Versus race (stretch, §4)

Same `RoomDef`s, two complete bodies (each owner: steer + jump, §7.2).
**Shared-screen leader camera:** camera X follows the leading body
(smoothed midpoint bias); a body >1.5 screens behind is bubble-wrapped
forward to the leader's edge (teleport-in with pop). First body through the
door wins the round; **best of 5**. Star pickup = small head-start bump
(speed burst + tie-break); campaign star totals also grant a 1-tile round
-start offset to the richer player *(interpretation flagged in §15)*.

### 7.7 UI / UX screens

- **Lobby:** giant "PRESS TO PLAY"; STEER / HOP cabinets light up on first
  keypress of that role; unclaimed → "BOT" tag. Versus toggle shown if built.
- **Campaign map:** 10 tiles with stars (0–3), locks, best time; click/keys to enter.
- **HUD:** role label over the body per player ("you = STEER"), deaths, timer, stars.
- **Results card:** time, stars, deaths, rank joke ("CERTIFIED DISASTER", …).
- **Pause:** Resume / Restart / Mutators (when unlocked) / Quit to map.
- **Mutators (stretch):** low gravity · slippery floor · mirrored controls · giant head — toggled from pause, local replay flavour only, never touch saved stars/best times.

### 7.8 Art & audio direction

**Art:** bright carnival — pink, lime, sky blue, cream; chunky round shapes,
thick outlines, zero textures. Parallax: striped tents, balloons. UI in a
friendly rounded display font (embedded, one family) with hand-drawn arrows.
Three.js meshes with flat/toon-ish basic materials; squash-and-stretch is
scale animation on the blob group, not shaders, unless time remains.

**Audio — libraries instead of generating everything (decision, §15):**

| Layer | MVP approach (no generation) | Optional polish |
|---|---|---|
| SFX (boing/splat/pop/ding/hiss) | **Procedural WebAudio synth** coded in `audio.ts` (oscillator/noise envelopes) — zero assets, zero licence risk | CC0 packs (Kenney.nl audio, OpenGameArt CC0) downloaded into `public/audio/`, credited |
| Music | CC0 carnival loop from a library pack, looped via WebAudio/`Audio` | Procedural oom-pah loop (code) as fallback if no track fits |
| Voice barks | Browser `speechSynthesis` (free, built-in; voices vary by OS, robotic charm acceptable) | **ElevenLabs:** pre-generate 6–10 bark clips once, ship as `.ogg`/`.mp3` assets (never runtime generation). This is also the brief's sponsor-track entry — pursue only behind the Phase-3 gate (Risk R5) |

Playback via native WebAudio for MVP; **Howler.js is an optional add** only
if many clips land. Licensing rule: CC0 preferred; CC-BY only with a
`CREDITS` entry shipped in the build; never NC/ND or unknown Freesound terms.

## 8. Technology Stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | Role/room/save types carry the design |
| Build | Vite → static site | `index.html` at root of the zip; `npm run build` is the ship command |
| Rendering | Three.js (pin current stable in lockfile at scaffold) | Orthographic camera, merged/reused geometries + materials |
| Sim | Hand-rolled fixed-step (60 Hz) | No physics engine — AABB tiles are enough and deterministic |
| Audio | WebAudio API (+ optional CC0 clips) | No runtime network calls; works offline |
| Font | One embedded rounded display font (WOFF2) |-self-hosted in `public/` |
| Persistence | `localStorage` schema v1 | See §9 |
| Tests | Scripted-input completable runner (§11) + manual playtest checklist | Runs in dev via `?verify=1`; not shipped UI |

**Runtime dependencies:** `three` only (MVP). **Dev:** `vite`, `typescript`.
Optional, gated: `howler` (audio clips). Explicitly **not** used: servers,
accounts, analytics, ads, online fonts/CDNs at runtime (offline first frame).

## 9. Security & Configuration

- **No auth, no accounts, no server, no network at runtime.** The attack
  surface is essentially the static zip; there is no user-generated content,
  no chat, no uploads.
- **Persistence (`localStorage`, key `tandem.v1`):** `{ stars: number[10], bestTimes: (number|null)[10], settings: { volume, muted }, unlocks: { mutators: boolean } }`.
  Versioned key + defensive parse/fallback (corrupt save = fresh save, never a crash).
- **Configuration:** no environment variables required to run. Tuning lives
  in `config/tuning.ts`; an optional `VITE_` prefix is reserved for a future
  analytics toggle (currently unused — no analytics in MVP).
- **Content safety:** all text is authored in-code (no `innerHTML` from
  storage); mute/volume settings only.
- **Asset licensing:** CC0/CC-BY audit list in `CREDITS` shipped with the
  build; ElevenLabs clips (if used) generated under the jam account terms.
- **Deployment:** static files only — OpenGame upload zip (primary), also
  valid on itch.io / GitHub Pages unchanged.

## 10. API Specification

**External API: none.** Tandem is a fully static, offline-capable game;
there are no endpoints, no request/response formats, and no auth.

The contract that matters is *internal* — these TypeScript interfaces are
the API between systems (and the seams that make bot/script/human swap
possible):

```ts
interface RoleInput {            // one role, one frame
  axis: -1 | 0 | 1;              // STEER output
  jumpHeld: boolean;             // HOP held (variable height)
  jumpPressed: boolean;          // HOP edge (buffered jump)
}
type InputSource =                 // who drives a role
  | { kind: "human"; player: 1 | 2 }
  | { kind: "bot";   partner: BotPartner }
  | { kind: "script"; frames: RoleInput[] };   // §11 verification

interface RoomDef {
  id: number; name: string; parSeconds: number;
  platforms: Platform[]; hazards: Hazard[];
  stars: Vec2[]; door: Vec2; checkpoints: Vec2[];
  swapAtX?: number[];            // mid-level role-swap triggers (Rooms 7, 9, 10)
  botWaypoints: Vec2[];          // reliability backstop, §7.3
}
interface SaveV1 {
  stars: number[];               // index 0..9, 0..3
  bestTimes: (number | null)[];
  settings: { volume: number; muted: boolean };
  unlocks: { mutators: boolean };
}
```

**Verification hook:** `?verify=1` runs `ScriptSource` sequences per room
(recorded bot-assisted clears) headlessly and reports pass/fail per room in
the console — the mechanical half of the Definition of Done (§11).
Production builds ignore the flag.

## 11. Success Criteria

### Definition of Done (from the brief — all must hold to submit)

- [ ] Both roles independently functional; the body cannot act without both inputs being respected
- [ ] Solo (both roles), solo + bot, and 2-player modes all completable
- [ ] Bot fills a missing role and finishes **every** room
- [ ] All 10 rooms completable by a scripted input sequence; role-swap rooms verified
- [ ] Versus race runs end-to-end *(stretch-gated: required only if Phase 3 ships it)*
- [ ] 60 fps, no console errors, settings and stars persist across reloads

### Functional requirements

- [ ] 10 rooms, 30 stars, map/locks/best-times, pause, results ranks all reachable
- [ ] Role swap fires mid-level in Rooms 7, 9, 10 with banner + HUD label update
- [ ] Page works from `file://`-adjacent static hosting and offline after first load

### Quality indicators (measurable)

- [ ] **Performance:** 60 fps sustained in Room 9 (densest) on a 720p ordinary laptop; ≤16.7 ms frame
- [ ] **Reliability:** 0 console errors/warnings in a full campaign playthrough, all 3 party compositions
- [ ] **Persistence:** star/settings change → reload → value intact (manual check, both browsers spot-checked)
- [ ] **Teachability:** a first-time pair reaches Room 1's gap clear with no verbal instruction beyond "you steer, I jump" (playtest observation)
- [ ] **Bot completion:** bot-partner clears all 10 rooms in `?verify=1` runs, 3/3 attempts per room

## 12. Implementation Phases

Deadline arithmetic: scaffold 2026-12-11 → submit **2026-12-18 23:59 PT**.
Phase gates are cut lines: a missed gate cuts stretch (§4), never the core.

### Phase 1 — Vertical slice: one body, two owners (Dec 11–13)

*Goal: Room 1 playable 2P + solo-both, jokes land.*

- [ ] Vite + TS + Three.js scaffold; orthographic scene, carnival blob + parallax
- [ ] `BodyController` + fixed-step loop + tuning constants (run/jump/coyote/buffer)
- [ ] Keyboard roles + lobby claim; Room 1 (data-driven) with gap, door, 1 star
- [ ] Synth SFX (boing/splat/pop) + HUD (roles/deaths/timer)
- **Gate:** a fresh pair clears Room 1 laughing, no instructions read.

### Phase 2 — Campaign + bot (Dec 13–15)

*Goal: all 10 rooms exist; solo+bot fully completable.*

- [ ] Rooms 2–10 as `RoomDef` data (springs, crumbles, cannons, movers, checkpoints)
- [ ] Role swaps (Rooms 7/9/10) + "SWAP!" banner; stars ×3/room; campaign map + locks
- [ ] Bot partner (waypoint + sensor heuristic) for either/both unclaimed roles
- [ ] Results card + ranks; pause (Resume/Restart/Quit); `localStorage` save v1
- [ ] `?verify=1` scripted-completable runner green on all 10 rooms
- **Gate:** bot finishes every room 3/3 in verify mode; solo-both clears campaign.

### Phase 3 — Stretch: versus, mutators, audio polish (Dec 15–17)

*Goal: party depth, only on top of a green Phase 2.*

- [ ] Versus race (shared-screen leader camera, bubble-wrap catch-up, best of 5)
- [ ] Mutators (low gravity / slippery / mirrored / giant head) + unlock flag
- [ ] CC0 music/SFX picks integrated + `CREDITS`; `speechSynthesis` barks tuned
- [ ] *Decision gate:* ElevenLabs bark clips generated + shipped (sponsor track)
- **Gate:** versus runs end-to-end with 0 console errors, or it is cut cleanly.

### Phase 4 — Verify & ship (Dec 17–18)

*Goal: submit early, leave Dec 18 for the upload, not the build.*

- [ ] Full playthrough ×3 compositions; persistence-across-reload check
- [ ] Perf spot-check Room 9 @720p; resize/offline first-frame check
- [ ] Production build → zip with `index.html` at root → OpenGame submission
- [ ] Buffer: submit by Dec 17 evening PT; Dec 18 is contingency only

## 13. Future Considerations

- **Post-jam:** online co-op (WebRTC) reusing the `InputSource` seam; more
  rooms / a second 10-room act; 4-player modes (two bodies, two steerers…).
- **Tools:** room editor on the `RoomDef` schema (already data-only);
  replay export from `ScriptSource` frames.
- **Audio:** full ElevenLabs bark set + composed loop if the sponsor track
  is pursued; per-character voice casting for STEER vs HOP.
- **Accessibility:** remappable keys, colour-blind-safe star/hazard palette,
  screen-shake & flashing toggles (confetti/cannon sensitivity).
- **Integrations:** itch.io mirror build (same zip), OpenGame sponsor
  requirements re-check at submission.

## 14. Risks & Mitigations

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | **7-day scope crunch** — 10 rooms + bot + versus + mutators is a lot | Missed deadline = no entry | Phase gates (§12) with pre-agreed cut order: mutators → versus → ElevenLabs; co-op+bot protected. Data-driven rooms keep per-room cost low. |
| R2 | **Bot gets stuck** in a room, breaking solo completability | Solo mode (and a Definition-of-Done line) fails | Per-room `botWaypoints` backstop + sensor jump; `?verify=1` must pass 3/3 per room before content locks; generous physics widens the bot's margin. |
| R3 | **Keyboard ghosting / swap confusion** — cheap keyboards drop simultaneous `A`+`Space`; swapped roles feel broken | Core 2P loop feels unresponsive | Max 2 simultaneous keys per player by design; `keydown` state polling (not event counting); big HUD role labels + swap banner; test on a cheap keyboard Day 1. |
| R4 | **Versus camera unfairness** — leader-camera + catch-up teleport feels cheaty | Stretch feature ships broken or gets cut late | Bubble-wrap defined in PRD (§7.6); time-boxed in Phase 3 with a hard cut gate; campaign/bot are unaffected if cut. |
| R5 | **Audio licensing or generation time sink** — hunting clips / ElevenLabs queue eats Phase 3 | Polish phase burns the buffer | Synth-first (§7.8): MVP audio needs zero assets. Library clips are CC0-only with a shipped `CREDITS`; ElevenLabs is a single gated batch, never on the critical path. |

## 15. Appendix

### Decisions & assumptions log

| # | Decision / assumption | Source |
|---|---|---|
| D1 | TypeScript + Vite, static `index.html`-root build | Decided 2026-12-11 (product owner) |
| D2 | Versus on a **shared screen with leader camera** (not split-screen) | Decided 2026-12-11 |
| D3 | Scope priority: **co-op campaign + bot first**; versus/mutators stretch | Decided 2026-12-11 |
| D4 | Deployment: **OpenGame static zip** (itch/Pages-compatible) | Decided 2026-12-11 |
| A1 | Audio is **library/synth-first**: procedural WebAudio SFX + CC0 library music + `speechSynthesis` barks for MVP; ElevenLabs pre-generated clips are an optional Phase-3 gate (the brief's sponsor-track layer), not a dependency | Assumption — owner asked whether libraries exist instead of generating; answer implemented in §7.8. Revisit at Phase-3 gate. |
| A2 | Versus keymap P1 `A`/`D`+`W`, P2 `←`/`→`+`↑`/`Space` | Assumption (brief only locks co-op keys) — validate Day-1 playtest |
| A3 | Versus star bonus = in-round speed burst + 1-tile start offset from campaign stars | Assumption — brief says "small head start bonus" without mechanics |
| A4 | Physics numbers (run 8 tiles/s, apex 3.4, coyote 0.10 s, buffer 0.12 s) are starting tuning targets, adjusted in playtest | From brief ("~" values) |

### Related documents & links

- Source brief: `tandem-brief.md` (workspace root) — pitch, rooms, art/audio direction, definition of done
- Jam: OpenGame Game Jam #1 — opengame.io (Party, social & sandbox track; entries close 2026-12-18 23:59 PT)
- Engine: Three.js — threejs.org · Build: Vite — vite.dev · Language: TypeScript — typescriptlang.org
- Audio libraries (CC0-first): Kenney.nl · OpenGameArt.org · Freesound.org (filter CC) · ElevenLabs — elevenlabs.io (optional, §7.8)

### Repository structure

See §6 directory tree. Ship artifact: Vite production output zipped with
`index.html` at the archive root, plus `CREDITS` for any CC-BY assets.

---

*End of PRD. Next step: review §15 assumptions (A1–A3), then `/plan` this
document into Phase 1 tasks.*
