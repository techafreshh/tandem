---
type: project
created: 2026-12-11
status: active
tags: [game-dev, threejs, party-game, opengame-jam, build-brief]
---

# Tandem — Final Game Brief

**Jam:** OpenGame Game Jam #1 (opengame.io) — Party, social & sandbox track (~6% of entries, quietest cash track). Max **2 entries per person**, entries close **2026-12-18 23:59 PT**. Browser game, desktop keyboard, individual creator.

**Locked decisions:** fresh carnival identity (fully separate from Half-Light) · 2 players on one keyboard · bot partner for solo play · 10-room campaign + versus race · separate Three.js codebase · title: **Tandem**.

## 1. Pitch

A local co-op party platformer where two players share one body: one steers, one jumps. You and a friend are one creature. Player 1 owns left/right. Player 2 owns jump. Nobody owns the whole body, and the body only works if you both do.

## 2. Fantasy & feel

The joke is the negotiation: *"JUMP. JUMP. NOW. NO, LEFT!"* It should feel like a comedy sketch you play with your hands. Bouncy, loud, forgiving, and over fast.

Design against: **loud, silly, forgiving, fast.** Never: fiddly, punishing, quiet.

- Comic timing over difficulty: deaths are punchlines (the body flattens, the eyes pop, half-second respawn).
- Physics are generous: coyote time 0.10s, jump buffer 0.12s, variable jump height. The challenge is coordination, never the controls.
- Big readable feedback: screen wobble, confetti bursts, giant hand-drawn text ("GO!", "OUCH!", "???").

## 3. Core mechanics

- **Players:** 2 on one keyboard. P1 = STEER (A/D or ←/→). P2 = HOP (Space; hold for higher jumps).
- **The body:** one chunky blob with googly eyes that look where you move. Run ~8 tiles/s, jump ~3.4 tiles apex, asymmetric gravity (fast fall).
- **Role swap:** later rooms flash a "SWAP!" banner and exchange who owns what mid-level. Re-learning your own hands is the twist.
- **Hazards & toys:** spikes, springs, moving platforms, confetti cannons, crumbling candy platforms. Touch a hazard = splat, instant respawn at the room start or checkpoint.
- **Collectibles:** 3 optional stars per room, tracked per room on the campaign map.

## 4. Modes

- **Co-op campaign:** 10 rooms, 30–60s each, ~10 minutes total. Difficulty curve: teach each role, then combine, then swap roles, then a finale chase that swaps twice.
- **Solo:** one person can claim both roles (hard mode) or claim one and let the **bot partner** take the other.
- **Bot partner:** fills any unclaimed role. Heuristic: steer toward the door, jump when a gap or obstacle is close, with a deliberately human wobble so it feels like a buddy, not a TAS.
- **Versus race:** the same rooms, both players drive complete bodies (steer + jump each), first to the door wins the round; best of 5. Stars give a small head start bonus.

## 5. Rooms (10)

1. **Meet your hands** — flat ground, one gap: the steerer must stop, the hopper must jump.
2. **Trust fall** — a ledge where only the hopper sees the gap coming (camera tilt hides it from the steerer).
3. **Springs** — bouncy pads; the steerer aims, the hopper times.
4. **The long jump** — momentum: hold run, jump at the edge.
5. **Crumbles** — candy platforms fall away; keep moving.
6. **Cannon alley** — dodge confetti cannon volleys.
7. **SWAP!** — first role swap level.
8. **Escalator** — moving platforms and a chase up the screen.
9. **The gauntlet** — everything, one checkpoint.
10. **Finale** — a chase that swaps roles twice and ends in confetti.

## 6. Art direction

Bright carnival: pink, lime, sky blue, cream. Chunky round shapes, thick outlines, no textures. The blob is the star: squash-and-stretch, googly eyes, tiny stubby feet. Parallax of simple carnival shapes (striped tents, floating balloons). UI in a friendly rounded display font with hand-drawn arrows.

## 7. Audio

Bouncy looping carnival tune; cartoon SFX (boing, splat, pop, confetti hiss); ElevenLabs voice barks ("WHEE!", "NOOO!", "AGAIN!") as the personality layer (and the sponsor-track entry).

## 8. UI/UX

- Lobby: big "PRESS TO PLAY" screen; each player claims a role by pressing a key; unclaimed = bot.
- Campaign map: 10 room tiles with stars, lock states, best time.
- In-room HUD: role labels over each player's head ("you = STEER"), deaths, timer.
- Results card: time, stars, deaths, a silly rank name ("CERTIFIED DISASTER").
- Pause: Resume / Restart / Mutators / Quit.
- **Party mutators** (unlocked after the campaign): low gravity, slippery floor, mirrored controls, giant head. Local replay flavor.

## 9. Technical

- Fresh **Three.js** project (no code reuse from Half-Light), orthographic 2D renderer, fixed-timestep 60Hz simulation decoupled from render.
- Split-keyboard input mapping; bot heuristic; localStorage for stars, best times, settings, unlock flags.
- All art procedural shapes + shaders; one embedded display font.
- Desktop browser, keyboard only, no account, no server, no ads; first frame draws offline; responsive to window resize; 60fps on an ordinary laptop; static build with `index.html` at root.

## 10. Out of scope

Online multiplayer, matchmaking, level editor, mobile, 4-player modes, story text, campaign beyond 10 rooms.

## 11. Definition of done

- Both roles independently functional; the body cannot act without both inputs being respected.
- Solo (both roles), solo + bot, and 2-player modes all completable.
- Bot fills a missing role and finishes every room.
- All 10 rooms completable by a scripted input sequence; role-swap rooms verified; versus race runs end to end.
- 60fps, no console errors, settings and stars persist across reloads.
