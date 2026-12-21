import { beforeAll, describe, expect, it } from "vitest";
import { ROOM_DEFS } from "../rooms/roomDefs";
import {
  formatVerifyPerfLine,
  isVerifyRequested,
  mountVerifyReport,
  recordScript,
  replayScript,
  runVerifySuite,
  verifyReportLines,
  type RecordedScript,
  type VerifyReport,
} from "./scripted";

let suite: VerifyReport;

beforeAll(() => {
  suite = runVerifySuite();
});

describe("verify suite gate (issue #14)", () => {
  it("passes all 10 rooms, 3/3 repeats each", () => {
    expect(suite.rooms).toHaveLength(10);
    expect(suite.passedRooms).toBe(10);
    expect(suite.passedRepeats).toBe(30);
    for (const room of suite.rooms) {
      expect(room.pass, `Room ${room.roomNumber}`).toBe(true);
      expect(room.passes, `Room ${room.roomNumber}`).toBe(3);
    }
  });

  it("is deterministic across consecutive suites", () => {
    const again = runVerifySuite();
    expect(again.rooms).toEqual(suite.rooms);
    expect(again.passedRooms).toBe(suite.passedRooms);
    expect(again.passedRepeats).toBe(suite.passedRepeats);
  });
});

describe("verify report lines", () => {
  it("contains the exact aggregate lines and one PASS 3/3 line per room", () => {
    const lines = verifyReportLines(suite);
    expect(lines).toContain("VERIFY: 10/10 PASS");
    expect(lines).toContain("VERIFY REPEATS: 30/30 PASS");
    expect(lines).toHaveLength(12);
    for (let roomNumber = 1; roomNumber <= 10; roomNumber++) {
      const line = lines.find(
        (entry) => entry.startsWith(`VERIFY Room ${roomNumber} `),
      );
      expect(line, `Room ${roomNumber} line`).toBeDefined();
      expect(line).toContain("PASS 3/3");
    }
  });

  it("marks SWAP VERIFIED only on rooms 7, 9, and 10, with their swap counts", () => {
    const lines = verifyReportLines(suite);
    const roomLine = (roomNumber: number) =>
      lines.find((entry) =>
        entry.startsWith(`VERIFY Room ${roomNumber} `),
      ) ?? "";
    expect(roomLine(7)).toContain("SWAP VERIFIED swaps=1/1");
    expect(roomLine(9)).toContain("SWAP VERIFIED swaps=1/1");
    expect(roomLine(10)).toContain("SWAP VERIFIED swaps=2/2");
    for (const roomNumber of [1, 2, 3, 4, 5, 6, 8]) {
      expect(roomLine(roomNumber)).not.toContain("SWAP VERIFIED");
    }
  });
});

describe("script generation provenance", () => {
  it("records every room, Room 3 included, via the bot", () => {
    for (const room of suite.rooms) {
      expect(room.generation, `Room ${room.roomNumber}`).toBe("bot");
    }
    const room3Line = verifyReportLines(suite).find((entry) =>
      entry.startsWith("VERIFY Room 3 "),
    );
    expect(room3Line).toContain("via=bot");
  });

  it("Room 3 Springs recorded script clears within the step cap", () => {
    const script = recordScript(ROOM_DEFS[2]);
    expect(script.clear).toBe(true);
    expect(script.generation).toBe("bot");
    expect(script.steps).toBeLessThanOrEqual(3600);
  });
});

describe("30-60s campaign length (#120)", () => {
  it.each(ROOM_DEFS.map((room, index) => [index + 1, room] as const))(
    "Room %i bot clear lands inside the 30-60s band",
    (_roomNumber, room) => {
      const script = recordScript(room);
      expect(script.clear, room.name).toBe(true);
      const seconds = script.steps / 60;
      expect(seconds, room.name).toBeGreaterThanOrEqual(30);
      expect(seconds, room.name).toBeLessThanOrEqual(60);
    },
  );
});

describe("swap replay", () => {
  it.each([6, 8, 9])(
    "Room %i replay exchanges script frames and clears after the swaps",
    (roomIndex) => {
      const room = ROOM_DEFS[roomIndex];
      const script = recordScript(room);
      expect(script.clear).toBe(true);
      const replay = replayScript(room, script);
      expect(replay.clear).toBe(true);
      expect(replay.swaps).toBe(room.swapAtX.length);
      expect(replay.swapVerified).toBe(true);
      expect(replay.clearStep).toBeGreaterThan(replay.lastSwapStep);
    },
  );
});

describe("replay is a real simulation (negative control)", () => {
  it("a truncated Room 1 script does not clear", () => {
    const script = recordScript(ROOM_DEFS[0]);
    expect(script.clear).toBe(true);
    const truncated: RecordedScript = {
      ...script,
      steerFrames: script.steerFrames.slice(0, 10),
      hopFrames: script.hopFrames.slice(0, 10),
      steps: 10,
    };
    const replay = replayScript(ROOM_DEFS[0], truncated);
    expect(replay.clear).toBe(false);
  });
});

describe("formatVerifyPerfLine (#18)", () => {
  it("carries average frame time and fps in both spellings", () => {
    const line = formatVerifyPerfLine({ roomNumber: 9, avgFrameMs: 16.62, frames: 120 });
    expect(line).toContain("PERF Room 9");
    expect(line).toContain("avgFrameMs=16.62");
    expect(line).toContain("frameTimeMs=16.62");
    expect(line).toContain("fps=60.2");
    expect(line).toContain("avgFps=60.2");
    expect(line).toContain("frames=120");
  });

  it("guards degenerate averages instead of printing Infinity", () => {
    const line = formatVerifyPerfLine({ roomNumber: 9, avgFrameMs: 0, frames: 3 });
    expect(line).not.toContain("Infinity");
    expect(line).not.toContain("NaN");
  });
});

describe("isVerifyRequested", () => {
  it.each([
    ["?verify=1", true],
    ["?a=1&verify=1", true],
    ["", false],
    ["?verify=0", false],
    ["?", false],
    ["?foo=bar", false],
  ])("%s -> %s", (search, expected) => {
    expect(isVerifyRequested(search)).toBe(expected);
  });
});

// --- Fake DOM (mirrors the hud.test.ts pattern) ----------------------------

class FakeElement {
  textContent = "";
  attributes = new Map<string, string>();
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
}

function makeFakeDoc() {
  const element = new FakeElement();
  element.setAttribute("hidden", "");
  const doc = {
    getElementById: (id: string) =>
      id === "verify-output" ? element : null,
  } as unknown as Document;
  return { doc, element };
}

describe("mountVerifyReport", () => {
  it("writes the joined lines as textContent and un-hides the element", () => {
    const { doc, element } = makeFakeDoc();
    mountVerifyReport(suite, doc);
    expect(element.textContent).toBe(verifyReportLines(suite).join("\n"));
    expect(element.textContent).toContain("VERIFY: 10/10 PASS");
    expect(element.hasAttribute("hidden")).toBe(false);
  });

  it("throws when #verify-output is missing", () => {
    const doc = {
      getElementById: () => null,
    } as unknown as Document;
    expect(() => mountVerifyReport(suite, doc)).toThrow(
      "verify element missing: #verify-output",
    );
  });
});
