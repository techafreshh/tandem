import { describe, expect, it } from "vitest";
import { claimRole, createRoleAssignments } from "../input/roles";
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

  it("STEER then HOP shows P1 on both cabinets plus solo text", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(steerCabinetText(assignments)).toContain("P1 — STEER");
    expect(hopCabinetText(assignments)).toContain("P1 — HOP");
    expect(soloBothText(assignments)).toBe("SOLO BOTH ROLES");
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

describe("HUD labels", () => {
  it("shows you = ROLE for claimed roles and BOT = ROLE otherwise", () => {
    const assignments = createRoleAssignments();
    expect(hudLabelText("steer", assignments)).toBe("BOT = STEER");
    expect(hudLabelText("hop", assignments)).toBe("BOT = HOP");
    claimRole(assignments, "steer");
    expect(hudLabelText("steer", assignments)).toBe("you = STEER");
    claimRole(assignments, "hop");
    expect(hudLabelText("hop", assignments)).toBe("you = HOP");
  });
});
