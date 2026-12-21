import { describe, expect, it } from "vitest";
import {
  claimRole,
  createRoleAssignments,
  swapRoleAssignments,
} from "../input/roles";
import {
  hopCabinetText,
  hudLabelText,
  soloBothText,
  steerCabinetText,
} from "./lobby";

describe("cabinet text", () => {
  it("tags unclaimed roles as BOT", () => {
    const assignments = createRoleAssignments();
    expect(steerCabinetText(assignments)).toContain("BOT");
    expect(hopCabinetText(assignments)).toContain("BOT");
    expect(steerCabinetText(assignments)).toBe("BOT — STEER");
    expect(hopCabinetText(assignments)).toBe("BOT — HOP");
  });

  it("STEER claim shows P1 — STEER", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    expect(steerCabinetText(assignments)).toBe("P1 — STEER");
    expect(hopCabinetText(assignments)).toContain("BOT");
  });

  it("fresh HOP claim shows P2 — HOP", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    expect(hopCabinetText(assignments)).toBe("P2 — HOP");
  });

  it("STEER then HOP shows P1/P1 cabinets with SOLO BOTH ROLES", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(steerCabinetText(assignments)).toContain("P1 — STEER");
    expect(hopCabinetText(assignments)).toContain("P1 — HOP");
    expect(soloBothText(assignments)).toBe("SOLO BOTH ROLES");
  });

  it("a literal solo-both assignment shows P1 — HOP plus solo text", () => {
    const assignments = {
      steer: { kind: "human" as const, player: 1 as const },
      hop: { kind: "human" as const, player: 1 as const },
      soloBoth: true,
    };
    expect(steerCabinetText(assignments)).toBe("P1 — STEER");
    expect(hopCabinetText(assignments)).toBe("P1 — HOP");
    expect(soloBothText(assignments)).toBe("SOLO BOTH ROLES");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P1)");
  });

  it("HOP then STEER is 2P with no solo text", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(steerCabinetText(assignments)).toBe("P1 — STEER");
    expect(hopCabinetText(assignments)).toBe("P2 — HOP");
    expect(soloBothText(assignments)).toBe("");
  });
});

describe("party composition strings (issue #13)", () => {
  it("solo+bot with human STEER: P1 steer, BOT hop, no solo text", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    expect(steerCabinetText(assignments)).toBe("P1 — STEER");
    expect(hopCabinetText(assignments)).toBe("BOT — HOP");
    expect(hudLabelText("steer", assignments)).toBe("you = STEER (P1)");
    expect(hudLabelText("hop", assignments)).toBe("BOT = HOP");
    expect(soloBothText(assignments)).toBe("");
  });

  it("solo+bot with human HOP: BOT steer, P2 hop, no solo text", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    expect(steerCabinetText(assignments)).toBe("BOT — STEER");
    expect(hopCabinetText(assignments)).toBe("P2 — HOP");
    expect(hudLabelText("steer", assignments)).toBe("BOT = STEER");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P2)");
    expect(soloBothText(assignments)).toBe("");
  });

  it("2P: P1 steer and P2 hop with no BOT string anywhere", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(steerCabinetText(assignments)).toBe("P1 — STEER");
    expect(hopCabinetText(assignments)).toBe("P2 — HOP");
    expect(hudLabelText("steer", assignments)).toBe("you = STEER (P1)");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P2)");
    expect(soloBothText(assignments)).toBe("");
    const all = [
      steerCabinetText(assignments),
      hopCabinetText(assignments),
      hudLabelText("steer", assignments),
      hudLabelText("hop", assignments),
      soloBothText(assignments),
    ].join(" ");
    expect(all).not.toContain("BOT");
  });
});

describe("HUD labels", () => {
  it("shows you = ROLE (Pn) for claimed roles and BOT = ROLE otherwise", () => {
    const assignments = createRoleAssignments();
    expect(hudLabelText("steer", assignments)).toBe("BOT = STEER");
    expect(hudLabelText("hop", assignments)).toBe("BOT = HOP");
    claimRole(assignments, "steer");
    expect(hudLabelText("steer", assignments)).toBe("you = STEER (P1)");
    claimRole(assignments, "hop");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P1)");
  });

  it("after a 2P swap the labels carry the other player", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(hudLabelText("steer", assignments)).toBe("you = STEER (P1)");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P2)");
    swapRoleAssignments(assignments);
    expect(hudLabelText("steer", assignments)).toBe("you = STEER (P2)");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP (P1)");
    expect(steerCabinetText(assignments)).toBe("P2 — STEER");
    expect(hopCabinetText(assignments)).toBe("P1 — HOP");
  });

  it("script sources read SCRIPT = ROLE and SCRIPT — ROLE", () => {
    const assignments = {
      steer: { kind: "script" as const, frames: [] },
      hop: { kind: "bot" as const },
      soloBoth: false,
    };
    expect(hudLabelText("steer", assignments)).toBe("SCRIPT = STEER");
    expect(steerCabinetText(assignments)).toBe("SCRIPT — STEER");
  });
});
