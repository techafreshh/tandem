import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import { createBodyState } from "../physics/body";
import { createWorldState } from "../physics/world";
import {
  applyBubbleWrap,
  bubbleWrapFor,
  createVersusMatch,
  leaderPlayer,
  nextRound,
  recordBubbleWrap,
  recordRoundWin,
  recordStar,
  replayRound,
  syncVersusStars,
  versusResultText,
  versusScoreString,
} from "./versus";

describe("versus scoring (best of 5)", () => {
  it("starts at round 1, 0-0, no winner", () => {
    const match = createVersusMatch();
    expect(match.round).toBe(1);
    expect(match.scores).toEqual({ p1: 0, p2: 0 });
    expect(versusScoreString(match)).toBe("0-0");
    expect(match.winner).toBeNull();
  });

  it("increments exactly once per round even if recorded twice", () => {
    const match = createVersusMatch();
    const first = recordRoundWin(match, 1);
    expect(first.ignored).toBe(false);
    expect(match.scores.p1).toBe(1);
    const second = recordRoundWin(match, 1);
    expect(second.ignored).toBe(true);
    expect(match.scores.p1).toBe(1);
    expect(versusScoreString(match)).toBe("1-0");
  });

  it("decides the match at 3 round wins with P1-first score text", () => {
    const match = createVersusMatch();
    recordRoundWin(match, 1);
    nextRound(match);
    recordRoundWin(match, 2);
    nextRound(match);
    recordRoundWin(match, 1);
    nextRound(match);
    const outcome = recordRoundWin(match, 1);
    expect(outcome.matchOver).toBe(true);
    expect(match.winner).toBe(1);
    expect(match.round).toBe(4);
    expect(versusResultText(match)).toBe("P1 WINS 3-1");
    expect(versusResultText(match)).toContain("P1 WINS");
    expect(versusResultText(match)).toContain("3-");
    // No further scoring after the match is decided.
    recordRoundWin(match, 2);
    expect(match.scores).toEqual({ p1: 3, p2: 1 });
    nextRound(match);
    expect(match.round).toBe(4);
  });

  it("P2 match win reads P2 WINS with P1-first score", () => {
    const match = createVersusMatch();
    for (let i = 0; i < 3; i++) {
      recordRoundWin(match, 2);
      nextRound(match);
    }
    expect(versusResultText(match)).toBe("P2 WINS 0-3");
  });

  it("replayRound keeps the round number and reopens scoring", () => {
    const match = createVersusMatch();
    recordRoundWin(match, 1);
    replayRound(match);
    expect(match.round).toBe(1);
    expect(match.roundDecided).toBe(false);
    // Draw replay in main.ts calls replayRound without a prior win; the
    // score from the voided win above is not the draw path — just assert
    // scoring works again after replay.
    const outcome = recordRoundWin(match, 2);
    expect(outcome.ignored).toBe(false);
  });
});

describe("leader", () => {
  it("is whoever is furthest right, ties to P1", () => {
    expect(leaderPlayer(2, 1)).toBe(1);
    expect(leaderPlayer(1, 2)).toBe(2);
    expect(leaderPlayer(0, 0)).toBe(1);
  });
});

describe("bubble-wrap", () => {
  const viewWidth = TUNING.VERSUS_VIEW_WIDTH;

  it("does not wrap at exactly 1.5 screens behind", () => {
    const wrap = bubbleWrapFor(
      { x: 0, y: 0.45 },
      { x: -(TUNING.VERSUS_BUBBLE_WRAP_SCREENS * viewWidth), y: 0.45 },
      viewWidth,
    );
    expect(wrap).toBeNull();
  });

  it("wraps a trailer >1.5 screens behind to within 1 screen of the leader", () => {
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth);
    expect(wrap).not.toBeNull();
    expect(wrap!.player).toBe(2);
    expect(wrap!.leaderPlayer).toBe(1);
    expect(Math.abs(wrap!.leaderX - wrap!.toX)).toBeLessThanOrEqual(viewWidth);
    expect(wrap!.toY).toBeCloseTo(0.45);
  });

  it("wraps P1 when P2 leads by >1.5 screens", () => {
    const wrap = bubbleWrapFor({ x: -7, y: 1 }, { x: 6, y: 2 }, viewWidth);
    expect(wrap!.player).toBe(1);
    expect(Math.abs(wrap!.leaderX - wrap!.toX)).toBeLessThanOrEqual(viewWidth);
  });

  it("applyBubbleWrap teleports, zeroes velocity, starts the splat pop, keeps burst/respawn", () => {
    const body = createBodyState();
    body.x = -6;
    body.vx = 8;
    body.vy = -3;
    body.burstTimer = 0.7;
    body.respawnX = -6;
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth)!;
    applyBubbleWrap(body, wrap);
    expect(body.x).toBeCloseTo(wrap.toX);
    expect(body.vx).toBe(0);
    expect(body.vy).toBe(0);
    expect(body.splatTimer).toBeGreaterThan(0);
    expect(body.burstTimer).toBeCloseTo(0.7);
    expect(body.respawnX).toBe(-6);
  });

  it("recordBubbleWrap counts and remembers the last wrap", () => {
    const match = createVersusMatch();
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth)!;
    recordBubbleWrap(match, wrap);
    expect(match.bubbleWrapCount).toBe(1);
    expect(match.lastBubbleWrap).toEqual(wrap);
    expect(match.events.at(-1)).toEqual(wrap);
  });
});

describe("shared stars", () => {
  it("syncVersusStars unions collection and counters both ways", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const first = w1.stars[0];
    const second = w2.stars[1];
    first.collected = true;
    second.collected = true;
    syncVersusStars(w1, w2);
    expect(w2.stars[0].collected).toBe(true);
    expect(w1.stars[1].collected).toBe(true);
    expect(w1.counters.starPickups).toBe(2);
    expect(w2.counters.starPickups).toBe(2);
  });

  it("recordStar counts once per star id per player", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 1, "s1", 0, 1)).toBe(true);
    expect(recordStar(match, 1, "s1", 0, 1)).toBe(false);
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    expect(match.stars).toEqual({ p1: 1, p2: 1 });
  });

  it("nextRound re-arms star ids so the same star bursts again next round", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(true);
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(false);
    recordRoundWin(match, 1);
    nextRound(match);
    // Twin worlds re-arm their stars on round reset, so collecting the
    // same star in round 2 must grant the burst again (#15 repair).
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(true);
    expect(recordStar(match, 2, "r1-star-ground", 0, 1)).toBe(true);
  });

  it("replayRound re-arms star ids after a draw", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    replayRound(match);
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    expect(match.collectedStarIds).toEqual({ p1: [], p2: ["s1"] });
  });
});
