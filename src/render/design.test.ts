import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCENT_COLORS, CARNIVAL_COLORS } from "./carnival";

// Repo root is two levels above src/render/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

function hexOf(value: number): string {
  return `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
}

function containsHex(source: string, value: number): boolean {
  return source.toUpperCase().includes(hexOf(value));
}

const ACCENT_NAMES = ["pink", "lime", "sky", "yellow", "purple"] as const;

const REQUIRED_HEADINGS = [
  "## Principles",
  "## Palette",
  "### Accent cycle",
  "### CSS derivatives",
  "### Toy-only neutrals",
  "## Role coding: STEER and HOP",
  "## Typography",
  "## Shape and outline",
  "## World-object color semantics",
  "## Scene composition and parallax",
  "## Blob character",
  "## UI layout and screens",
  "## Motion",
  "## Accessibility constraints",
  "## Token source map and change rule",
] as const;

const CSS_DERIVATIVE_HEXES = [0xfff8e7, 0x0288d1, 0xd81b60] as const;

const TOY_NEUTRAL_HEXES = [0xdfe6ee, 0x90a4ae, 0xb0bec5] as const;

const FONT_STACK_PARTS = ["ui-rounded", "SF Pro Rounded"] as const;

describe("DESIGN.md visual source of truth (#103)", () => {
  const design = readRepoFile("DESIGN.md");
  const indexHtml = readRepoFile("index.html");
  const toysSource = readRepoFile("src/render/toys.ts");
  const blobSource = readRepoFile("src/render/blob.ts");
  const readme = readRepoFile("README.md");

  it("carries every required section heading", () => {
    for (const heading of REQUIRED_HEADINGS) {
      expect(design, `missing heading: ${heading}`).toContain(heading);
    }
  });

  it("lists every CARNIVAL_COLORS token name and hex", () => {
    for (const [name, value] of Object.entries(CARNIVAL_COLORS)) {
      expect(design, `missing token name: ${name}`).toContain(name);
      expect(design, `missing hex for ${name}`).toContain(hexOf(value));
    }
  });

  it("documents the ACCENT_COLORS cycle in order", () => {
    expect(ACCENT_COLORS).toEqual([
      CARNIVAL_COLORS.pink,
      CARNIVAL_COLORS.lime,
      CARNIVAL_COLORS.sky,
      CARNIVAL_COLORS.yellow,
      CARNIVAL_COLORS.purple,
    ]);
    const cycleLine = design
      .split("\n")
      .find(
        (line) =>
          line.includes("pink") &&
          line.includes("lime") &&
          line.includes("sky") &&
          line.includes("yellow") &&
          line.includes("purple"),
      );
    expect(cycleLine, "accent cycle line missing").toBeDefined();
    const positions = ACCENT_NAMES.map((name) => cycleLine!.indexOf(name));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const value of ACCENT_COLORS) {
      expect(design).toContain(hexOf(value));
    }
  });

  it("agrees with index.html on the CSS-derivative colors", () => {
    for (const value of CSS_DERIVATIVE_HEXES) {
      const hex = hexOf(value);
      expect(design, `DESIGN.md missing ${hex}`).toContain(hex);
      expect(indexHtml.toUpperCase(), `index.html missing ${hex}`).toContain(
        hex,
      );
    }
  });

  it("agrees with toys.ts on the toy-only neutrals", () => {
    for (const value of TOY_NEUTRAL_HEXES) {
      const hex = hexOf(value);
      expect(design, `DESIGN.md missing ${hex}`).toContain(hex);
      expect(toysSource.toUpperCase(), `toys.ts missing ${value}`).toContain(
        `0X${value.toString(16).toUpperCase()}`,
      );
    }
  });

  it("agrees with index.html on the font stack", () => {
    for (const part of FONT_STACK_PARTS) {
      expect(design, `DESIGN.md missing font part: ${part}`).toContain(part);
      expect(indexHtml, `index.html missing font part: ${part}`).toContain(
        part,
      );
    }
  });

  it("pairs STEER with sky and HOP with pink", () => {
    const lines = design.split("\n");
    expect(
      lines.some(
        (line) => line.includes("STEER") && line.includes(hexOf(CARNIVAL_COLORS.sky)),
      ),
      "no line pairs STEER with #29B6F6",
    ).toBe(true);
    expect(
      lines.some(
        (line) => line.includes("HOP") && line.includes(hexOf(CARNIVAL_COLORS.pink)),
      ),
      "no line pairs HOP with #FF2E88",
    ).toBe(true);
  });

  it("scopes the pressed-toggle inversion to .panel buttons", () => {
    // Only one pressed-visual rule ships, and it is scoped to .panel.
    expect(indexHtml.match(/\[aria-pressed="true"\]/g)).toHaveLength(1);
    expect(indexHtml).toContain('.panel button[aria-pressed="true"]');
    const normalized = design.replace(/\s+/g, " ");
    expect(normalized).toContain('.panel button[aria-pressed="true"]');
    expect(normalized).toContain("no pressed-visual rule");
  });

  it("splits the HUD/panel/button type scale accurately", () => {
    // Each documented row is pinned on both sides: DESIGN.md states it
    // and index.html ships it.
    expect(design).toContain(
      "| HUD stats (`#hud-stats`) | 20px / 900 | `line-height: 1.4` |",
    );
    expect(design).toContain(
      "| Panel stats (`.panel-stat`) | 20px / 800 | `line-height: 1.5` |",
    );
    expect(design).toContain(
      "| Buttons / `.hud` | 18px / 800 |",
    );
    expect(indexHtml).toMatch(
      /#hud-stats\s*\{[^}]*font-size:\s*20px[^}]*font-weight:\s*900[^}]*line-height:\s*1\.4/,
    );
    expect(indexHtml).toMatch(
      /\.panel-stat\s*\{[^}]*font-size:\s*20px[^}]*font-weight:\s*800[^}]*line-height:\s*1\.5/,
    );
    expect(indexHtml).toMatch(
      /\.hud\s*\{[^}]*font-size:\s*18px[^}]*font-weight:\s*800/,
    );
    expect(indexHtml).toMatch(
      /\.panel button\s*\{[^}]*font-size:\s*18px[^}]*font-weight:\s*800/,
    );
  });

  it("states the blob feet rest behavior", () => {
    const normalized = design.replace(/\s+/g, " ");
    expect(normalized).toContain(
      "alternate a `0.035` bob while running grounded",
    );
    expect(normalized).toContain("otherwise the bob is `0`");
    expect(normalized).toContain("feet rest at their base position");
    // blob.ts: bob applies only when grounded with a non-zero axis.
    expect(blobSource).toContain("pose.grounded && clampedAxis !== 0");
    expect(blobSource).toContain("* 0.035");
    expect(blobSource).toContain(": 0;");
  });

  it("is linked from README.md", () => {
    expect(readme).toContain("DESIGN.md");
  });

  it("sanity-checks the hex formatter against the shipped palette", () => {
    expect(hexOf(CARNIVAL_COLORS.cream)).toBe("#FFF3D6");
    expect(containsHex(design, CARNIVAL_COLORS.ink)).toBe(true);
  });
});
