import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import {
  createBlob,
  updateBlobVisual,
  PUPIL_MAX_OFFSET_X,
  type BlobPose,
} from "./blob";

const DT = 1 / 60;

function poseAt(overrides: Partial<BlobPose> = {}): BlobPose {
  return {
    x: -6,
    y: TUNING.BODY_HALF_H,
    vx: 0,
    vy: 0,
    grounded: true,
    ...overrides,
  };
}

describe("googly pupils", () => {
  it("offset right under right steer and left under left steer", () => {
    const visual = createBlob();

    updateBlobVisual(visual, poseAt({ vx: 8 }), 1, DT);
    for (const [index, pupil] of visual.pupils.entries()) {
      expect(pupil.position.x - visual.eyeCenters[index].x).toBeCloseTo(
        PUPIL_MAX_OFFSET_X,
      );
    }
    expect(visual.pupilOffsetX).toBeGreaterThan(0);

    updateBlobVisual(visual, poseAt({ vx: -8 }), -1, DT);
    for (const [index, pupil] of visual.pupils.entries()) {
      expect(pupil.position.x - visual.eyeCenters[index].x).toBeCloseTo(
        -PUPIL_MAX_OFFSET_X,
      );
    }
    expect(visual.pupilOffsetX).toBeLessThan(0);
  });

  it("keep pupils inside the eye whites at full offset", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt({ vx: 8 }), 1, DT);
    for (const [index, pupil] of visual.pupils.entries()) {
      const offset = Math.abs(pupil.position.x - visual.eyeCenters[index].x);
      expect(offset + pupil.scale.x).toBeLessThanOrEqual(visual.eyes[index].scale.x);
    }
  });
});

describe("squash and stretch envelopes", () => {
  it("hold scaleY above 1.10 for the full first 0.15 s after takeoff", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt(), 0, DT);
    for (let i = 0; i < 10; i++) {
      // Decaying vy as under rise gravity from 13.8: by frame 10 the
      // velocity branch alone is ~1.08, so only the plateau can pass.
      updateBlobVisual(
        visual,
        poseAt({ grounded: false, vy: 13.8 - 30 * i * DT }),
        0,
        DT,
      );
      expect(visual.group.scale.y).toBeGreaterThan(1.1);
    }
  });

  it("stretch on a buffered re-jump immediately after landing squash", () => {
    const visual = createBlob();
    for (let i = 0; i < 3; i++) {
      updateBlobVisual(visual, poseAt({ grounded: false, vy: -12 }), 0, DT);
    }
    updateBlobVisual(visual, poseAt({ grounded: true, vy: 0 }), 0, DT);
    expect(visual.group.scale.y).toBeLessThan(0.9);
    for (let i = 0; i < 10; i++) {
      updateBlobVisual(
        visual,
        poseAt({ grounded: false, vy: 13.8 - 30 * i * DT }),
        0,
        DT,
      );
      expect(visual.group.scale.y).toBeGreaterThan(1.1);
    }
  });

  it("hold scaleY below 0.90 for the full first 0.15 s after landing", () => {
    const visual = createBlob();
    for (let i = 0; i < 3; i++) {
      updateBlobVisual(visual, poseAt({ grounded: false, vy: -12 }), 0, DT);
    }
    for (let i = 0; i < 10; i++) {
      updateBlobVisual(visual, poseAt({ grounded: true, vy: 0 }), 0, DT);
      expect(visual.group.scale.y).toBeLessThan(0.9);
    }
  });

  it("stretch while falling", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt({ grounded: false, vy: -10 }), 0, DT);
    expect(visual.group.scale.y).toBeGreaterThan(1.0);
  });
});

describe("splat scale-pop", () => {
  it("flattens wide with popped eyes while the splat timer runs", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt({ splatTimer: 0.4 }), 0, DT);
    expect(visual.splatActive).toBe(true);
    expect(visual.group.scale.y).toBeLessThan(0.6);
    expect(visual.group.scale.x).toBeGreaterThan(1.3);
    for (const eye of visual.eyes) {
      expect(eye.scale.x).toBeGreaterThan(0.13);
    }
  });

  it("eases back to a normal pose when the splat expires", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt({ splatTimer: 0.4 }), 0, DT);
    updateBlobVisual(visual, poseAt({ splatTimer: 0 }), 0, DT);
    expect(visual.splatActive).toBe(false);
    expect(visual.group.scale.y).toBeCloseTo(1, 1);
    expect(visual.group.scale.x).toBeCloseTo(1, 1);
    for (const eye of visual.eyes) {
      expect(eye.scale.x).toBeCloseTo(0.13, 5);
    }
  });
});

describe("giant head mutator (#16)", () => {
  it("scales the group by the tuning factor vs the same pose without it", () => {
    const normal = createBlob();
    updateBlobVisual(normal, poseAt(), 0, DT);
    expect(normal.headScale).toBe(1);

    const giant = createBlob();
    updateBlobVisual(giant, poseAt({ giantHead: true }), 0, DT);
    expect(giant.headScale).toBe(TUNING.MUTATOR_GIANT_HEAD_SCALE);
    expect(giant.group.scale.x).toBeCloseTo(
      normal.group.scale.x * TUNING.MUTATOR_GIANT_HEAD_SCALE,
      5,
    );
    expect(giant.group.scale.y).toBeCloseTo(
      normal.group.scale.y * TUNING.MUTATOR_GIANT_HEAD_SCALE,
      5,
    );
  });

  it("splat still activates at giant size", () => {
    const visual = createBlob();
    updateBlobVisual(visual, poseAt({ giantHead: true, splatTimer: 0.4 }), 0, DT);
    expect(visual.splatActive).toBe(true);
    expect(visual.headScale).toBe(TUNING.MUTATOR_GIANT_HEAD_SCALE);
  });
});

describe("createBlob options (#15)", () => {
  it("defaults to the pink co-op blob named player", () => {
    const visual = createBlob();
    expect(visual.group.name).toBe("player");
    const material = visual.body.material as { color: { getHex: () => number } };
    expect(material.color.getHex()).toBe(0xff2e88);
  });

  it("applies a custom name and body color (P2)", () => {
    const visual = createBlob({ name: "player2", bodyColor: 0x29b6f6 });
    expect(visual.group.name).toBe("player2");
    const material = visual.body.material as { color: { getHex: () => number } };
    expect(material.color.getHex()).toBe(0x29b6f6);
  });
});

describe("stubby feet", () => {
  it("build two feet below the body", () => {
    const visual = createBlob();
    expect(visual.feet).toHaveLength(2);
    for (const foot of visual.feet) {
      expect(foot.position.y).toBeLessThan(0);
      expect(foot.name).toMatch(/^foot-/);
    }
    expect(visual.group.name).toBe("player");
  });
});
