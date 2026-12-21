import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  JUMP_PLATEAU_SCALE_Y,
  JUMP_PLATEAU_TIME,
  JUMP_RECOVER_TIME,
  LAND_PLATEAU_SCALE_Y,
  LAND_PLATEAU_TIME,
  LAND_RECOVER_TIME,
  PUPIL_MAX_OFFSET_X,
  PUPIL_MAX_OFFSET_Y,
  SPLAT_EYE_POP,
  SPLAT_FLAT_SCALE_Y,
  SPLAT_WIDE_SCALE_X,
} from "./blob";
import { ACCENT_COLORS, CARNIVAL_COLORS } from "./carnival";
import { ROOM_DEFS } from "../rooms/roomDefs";
import { screenVisibilityForMode } from "../ui/screens";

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

// TS sources ship numeric literals (0x…), not #-prefixed hex strings.
function containsCodeHex(source: string, value: number): boolean {
  return source
    .toUpperCase()
    .includes(`0X${value.toString(16).toUpperCase()}`);
}

function sliceBetween(
  source: string,
  startMarker: string,
  endMarker?: string,
): string {
  const start = source.indexOf(startMarker);
  expect(start, `marker missing: ${startMarker}`).toBeGreaterThan(-1);
  const end = endMarker ? source.indexOf(endMarker, start) : source.length;
  expect(end, `end marker missing after: ${startMarker}`).toBeGreaterThan(
    start,
  );
  return source.slice(start, end);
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

const FULL_FONT_STACK =
  'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", system-ui, sans-serif';

describe("DESIGN.md visual source of truth (#103)", () => {
  const design = readRepoFile("DESIGN.md");
  const indexHtml = readRepoFile("index.html");
  const toysSource = readRepoFile("src/render/toys.ts");
  const blobSource = readRepoFile("src/render/blob.ts");
  const mapSource = readRepoFile("src/ui/map.ts");
  const sceneSource = readRepoFile("src/render/scene.ts");
  const mainSource = readRepoFile("src/main.ts");
  const carnivalSource = readRepoFile("src/render/carnival.ts");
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
    // Scope to the Accent cycle section itself: a document-wide search
    // would match the Confetti row instead and miss a reordered section.
    const sectionStart = design.indexOf("### Accent cycle");
    expect(sectionStart, "Accent cycle heading missing").toBeGreaterThan(-1);
    const sectionEnd = design.indexOf("### CSS derivatives", sectionStart);
    expect(sectionEnd, "CSS derivatives heading missing").toBeGreaterThan(
      sectionStart,
    );
    const section = design
      .slice(sectionStart, sectionEnd)
      .replace(/\s+/g, " ");
    expect(section).toContain("pink, lime, sky, yellow, purple");
    expect(section).toContain(
      "`#FF2E88`, `#7ED321`, `#29B6F6`, `#FFC107`, `#7C5CFF`",
    );
    const positions = ACCENT_NAMES.map((name) => section.indexOf(name));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const value of ACCENT_COLORS) {
      expect(section).toContain(hexOf(value));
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

  it("agrees with index.html on the full verbatim font stack", () => {
    expect(design, "DESIGN.md missing the full font stack").toContain(
      FULL_FONT_STACK,
    );
    expect(indexHtml, "index.html missing the full font stack").toContain(
      FULL_FONT_STACK,
    );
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

  it("shares the pressed-toggle inversion across panel, versus, and mute", () => {
    // One shared rule lists all three selectors (#110).
    const rule = indexHtml.match(
      /\.panel button\[aria-pressed="true"\]([^{]*)\{([^}]*)\}/,
    );
    expect(rule, "shared pressed rule missing in index.html").not.toBeNull();
    expect(rule![1]).toContain('#versus-toggle[aria-pressed="true"]');
    expect(rule![1]).toContain('#audio-mute[aria-pressed="true"]');
    expect(rule![2]).toContain("background: #ff2e88");
    expect(rule![2]).toContain("color: #fff8e7");
    const normalized = design.replace(/\s+/g, " ");
    expect(normalized).toContain('.panel button[aria-pressed="true"]');
    expect(normalized).toContain('#versus-toggle[aria-pressed="true"]');
    expect(normalized).toContain('#audio-mute[aria-pressed="true"]');
    expect(normalized).not.toContain("no pressed-visual rule");
  });

  it("renders locked tiles through the disabled-button rule, with no shadowed locked-tile rule (#115)", () => {
    // Locked tiles are disabled buttons inside .panel, so
    // .panel button:disabled is their sole opacity/cursor source.
    expect(indexHtml).toMatch(
      /\.panel button:disabled\s*\{[^}]*opacity:\s*0\.45[^}]*cursor:\s*default/,
    );
    expect(indexHtml).not.toMatch(/\.map-tile\.is-locked\s*\{/);
    expect(indexHtml).not.toContain("not-allowed");
    expect(indexHtml).toContain('id="campaign-map" class="overlay panel"');
    expect(mapSource).toContain('"map-tile is-locked"');
    expect(mapSource).toContain("button.disabled = true");
    const normalized = design.replace(/\s+/g, " ");
    expect(normalized).toContain(
      "Locked campaign-map tiles render at that same effective `0.45` opacity",
    );
    expect(normalized).toContain(
      "there is no separate locked-tile opacity/cursor rule",
    );
    expect(normalized).not.toContain(".map-tile.is-locked");
    expect(normalized).not.toContain("shadowed");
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

  it("pins the remaining type-scale rows against index.html", () => {
    const rows = [
      "| Title (`#title`) | 48px / 800 | `letter-spacing: 0.12em`, top 24px |",
      "| Panel title | 36px / 900 | Pause, campaign map, results headings |",
      "| Press to play | 28px / 700 | `letter-spacing: 0.08em` |",
      "| Cabinet status | 26px / 900 | Role word plus key hint below |",
      "| Solo / results rank / versus HUD | 24px / 900 | `#solo-both`, `#results-rank`, `#hud-versus` |",
      "| Map tile number | 22px / 900 | |",
      "| Hint | 16px / 600 | Bottom-center control reminder |",
      "| Map tile name / time / par / lock | 16px / 800, 15px / 700, 15px / 700, 13px / 900 | Tiles show best time and `PAR: m:ss.s` (#120) |",
      "| Cabinet hint | 14px / 700 at 0.75 opacity | Secondary to the status line |",
      "| Audio controls | 14px / 800 | |",
      "| Verify output | monospace 13px | `#verify-output`, pre-wrapped |",
      "| Banners (`#swap-banner`, `#versus-banner`) | `clamp(56px, 12vw, 110px)` / 900 | `letter-spacing: 0.08em`, `4px 4px 0 #26221C` text shadow |",
    ];
    for (const row of rows) {
      expect(design, `DESIGN.md missing type-scale row: ${row}`).toContain(row);
    }
    const cssRules: Array<[string, RegExp]> = [
      ["#title", /#title\s*\{[^}]*top:\s*24px[^}]*font-size:\s*48px[^}]*font-weight:\s*800[^}]*letter-spacing:\s*0\.12em/],
      [".panel-title", /\.panel-title\s*\{[^}]*font-size:\s*36px[^}]*font-weight:\s*900/],
      ["#press-to-play", /#press-to-play\s*\{[^}]*top:\s*96px[^}]*font-size:\s*28px[^}]*font-weight:\s*700[^}]*letter-spacing:\s*0\.08em/],
      [".cabinet-status", /\.cabinet-status\s*\{[^}]*font-size:\s*26px[^}]*font-weight:\s*900/],
      ["#solo-both", /#solo-both\s*\{[^}]*font-size:\s*24px[^}]*font-weight:\s*900/],
      ["#results-rank", /#results-rank\s*\{[^}]*font-size:\s*24px[^}]*font-weight:\s*900/],
      ["#hud-versus", /#hud-versus\s*\{[^}]*font-size:\s*24px[^}]*font-weight:\s*900/],
      [".map-tile-number", /\.map-tile-number\s*\{[^}]*font-size:\s*22px[^}]*font-weight:\s*900/],
      ["#hint", /#hint\s*\{[^}]*font-size:\s*16px[^}]*font-weight:\s*600/],
      [".map-tile-name", /\.map-tile-name\s*\{[^}]*font-size:\s*16px[^}]*font-weight:\s*800/],
      [".map-tile-time", /\.map-tile-time\s*\{[^}]*font-size:\s*15px[^}]*font-weight:\s*700/],
      [".map-tile-lock", /\.map-tile-lock\s*\{[^}]*font-size:\s*13px[^}]*font-weight:\s*900/],
      [".cabinet-hint", /\.cabinet-hint\s*\{[^}]*font-size:\s*14px[^}]*font-weight:\s*700[^}]*opacity:\s*0\.75/],
      ["#audio-controls", /#audio-controls\s*\{[^}]*font-size:\s*14px[^}]*font-weight:\s*800/],
      ["#verify-output", /#verify-output\s*\{[^}]*font-family:\s*monospace[^}]*font-size:\s*13px/],
      ["#swap-banner", /#swap-banner\s*\{[^}]*font-size:\s*clamp\(56px,\s*12vw,\s*110px\)[^}]*font-weight:\s*900[^}]*letter-spacing:\s*0\.08em[^}]*text-shadow:\s*4px 4px 0 #26221c/],
      ["#versus-banner", /#versus-banner\s*\{[^}]*font-size:\s*clamp\(56px,\s*12vw,\s*110px\)[^}]*font-weight:\s*900[^}]*letter-spacing:\s*0\.08em[^}]*text-shadow:\s*4px 4px 0 #26221c/],
    ];
    for (const [selector, rule] of cssRules) {
      expect(indexHtml, `index.html type scale drift for ${selector}`).toMatch(rule);
    }
    // Display text is uppercase in the markup; no text-transform ships.
    expect(indexHtml).not.toContain("text-transform");
  });

  it("pins world-object color semantics against toys.ts and scene.ts", () => {
    const rows = [
      "| Static platform | lime `#7ED321` slab |",
      "| Moving platform | yellow deck, ink stripe along the top edge, pink direction chevrons at both ends |",
      '| Crumbling platform | alternating pink and cream segments ("crumbling candy") |',
      "| Spikes | ink base bar with `#DFE6EE` cone teeth |",
      "| Spring | ink base, `#90A4AE` coil bars, pink launch pad |",
      "| Checkpoint | ink pole, yellow base disc; flag is lime `#7ED321` when active, `#B0BEC5` when inactive |",
      "| Cannon | ink base, yellow wheels, sky barrel, pink muzzle |",
      "| Star (collectible) | yellow 5-point star |",
      "| Confetti | the accent cycle (pink, lime, sky, yellow, purple), pooled particles |",
      "| Door | sky frame `#29B6F6`, `skyLight` panel `#81D4FA`, yellow knob `#FFC107` |",
    ];
    for (const row of rows) {
      expect(design, `DESIGN.md missing world-object row: ${row}`).toContain(row);
    }
    // Each branch is scoped between stable markers so a coincidental
    // color elsewhere in toys.ts cannot satisfy a moved branch.
    const staticSlice = sliceBetween(
      toysSource,
      'def.kind === "static"',
      'else if (def.kind === "moving")',
    );
    expect(staticSlice, "static platform branch").toContain(
      "CARNIVAL_COLORS.lime",
    );
    const movingSlice = sliceBetween(
      toysSource,
      'def.kind === "moving"',
      "// Crumbling candy",
    );
    for (const fragment of [
      "CARNIVAL_COLORS.yellow",
      "CARNIVAL_COLORS.ink",
      "CARNIVAL_COLORS.pink",
      "chevron",
    ]) {
      expect(movingSlice, `moving platform branch: ${fragment}`).toContain(fragment);
    }
    const crumblingSlice = sliceBetween(
      toysSource,
      "// Crumbling candy",
      "mergeGroupByMaterial(platformGroup)",
    );
    for (const fragment of [
      "CARNIVAL_COLORS.pink",
      "CARNIVAL_COLORS.cream",
      "% 2 === 0",
    ]) {
      expect(crumblingSlice, `crumbling branch: ${fragment}`).toContain(fragment);
    }
    const spikesSlice = sliceBetween(
      toysSource,
      "for (const spike of",
      "const springCoils",
    );
    expect(spikesSlice, "spikes branch").toContain("CARNIVAL_COLORS.ink");
    expect(containsCodeHex(spikesSlice, 0xdfe6ee), "spike teeth #DFE6EE").toBe(true);
    const springSlice = sliceBetween(
      toysSource,
      "for (const spring of",
      "const checkpointFlags",
    );
    expect(springSlice, "spring branch").toContain("CARNIVAL_COLORS.ink");
    expect(containsCodeHex(springSlice, 0x90a4ae), "spring coils #90A4AE").toBe(true);
    expect(springSlice, "spring branch").toContain("CARNIVAL_COLORS.pink");
    const checkpointSlice = sliceBetween(
      toysSource,
      "for (const checkpoint of",
      "const cannonBarrels",
    );
    expect(checkpointSlice, "checkpoint branch").toContain("CARNIVAL_COLORS.ink");
    expect(checkpointSlice, "checkpoint branch").toContain(
      "CARNIVAL_COLORS.yellow",
    );
    expect(containsCodeHex(checkpointSlice, 0xb0bec5), "inactive flag #B0BEC5").toBe(
      true,
    );
    expect(toysSource).toContain(
      "const target = active ? CARNIVAL_COLORS.lime : 0xb0bec5;",
    );
    const cannonSlice = sliceBetween(
      toysSource,
      "for (const cannon of",
      "// Collectible stars",
    );
    for (const fragment of [
      "CARNIVAL_COLORS.ink",
      "CARNIVAL_COLORS.yellow",
      "CARNIVAL_COLORS.sky",
      "CARNIVAL_COLORS.pink",
    ]) {
      expect(cannonSlice, `cannon branch: ${fragment}`).toContain(fragment);
    }
    const starSlice = sliceBetween(
      toysSource,
      "// Collectible stars",
      "const confetti =",
    );
    for (const fragment of ["CARNIVAL_COLORS.yellow", "i < 10", "0.36", "0.17"]) {
      expect(starSlice, `star branch: ${fragment}`).toContain(fragment);
    }
    expect(toysSource).toContain(
      "ACCENT_COLORS[particle.colorIndex % ACCENT_COLORS.length]",
    );
    const doorSlice = sliceBetween(
      sceneSource,
      "export function createDoorVisual",
      "export function isSoftwareWebGLRenderer",
    );
    for (const value of [0x29b6f6, 0x81d4fa, 0xffc107]) {
      expect(containsCodeHex(doorSlice, value), `door color ${hexOf(value)}`).toBe(
        true,
      );
    }
  });

  it("keeps the confetti white init on the token, not a literal copy (#113)", () => {
    const confettiSlice = sliceBetween(
      toysSource,
      "const confetti =",
      "group.add(confettiMesh)",
    );
    expect(confettiSlice, "confetti pool init").toContain(
      "new THREE.Color(CARNIVAL_COLORS.white)",
    );
    // CARNIVAL_COLORS.white is the canonical white value; referencing
    // the token here keeps this guard itself literal-free.
    expect(
      containsCodeHex(confettiSlice, CARNIVAL_COLORS.white),
      "confetti init white literal",
    ).toBe(false);
    expect(
      containsCodeHex(toysSource, CARNIVAL_COLORS.white),
      "toys.ts white literal",
    ).toBe(false);
    const duplication = sliceBetween(
      design,
      "Known duplication:",
      "**Change rule:**",
    ).replace(/\s+/g, " ");
    expect(duplication).toContain("CARNIVAL_COLORS.white");
    expect(duplication).toContain("confetti");
  });

  it("pins the one-screen-at-a-time matrix against screenVisibilityForMode", () => {
    // Same literal objects as src/ui/screens.test.ts: the function must
    // ship the matrix DESIGN.md tabulates.
    expect(screenVisibilityForMode("lobby")).toEqual({
      lobbyChrome: true,
      roomHud: false,
      versusToggle: true,
      mapOpen: true,
    });
    expect(screenVisibilityForMode("room")).toEqual({
      lobbyChrome: false,
      roomHud: true,
      versusToggle: true,
      mapOpen: false,
    });
    expect(screenVisibilityForMode("paused")).toEqual({
      lobbyChrome: false,
      roomHud: false,
      versusToggle: false,
      mapOpen: false,
    });
    expect(screenVisibilityForMode("results")).toEqual({
      lobbyChrome: false,
      roomHud: false,
      versusToggle: false,
      mapOpen: false,
    });
    expect(screenVisibilityForMode("map")).toEqual({
      lobbyChrome: false,
      roomHud: false,
      versusToggle: false,
      mapOpen: true,
    });
    const layoutSection = sliceBetween(
      design,
      "## UI layout and screens",
      "## Motion",
    );
    for (const row of [
      "| `lobby` | shown | hidden | shown | shown |",
      "| `room` | hidden | shown | shown | hidden |",
      "| `paused` | hidden | hidden | hidden | hidden |",
      "| `results` | hidden | hidden | hidden | hidden |",
      "| `map` | hidden | hidden | hidden | shown |",
      "One screen at a time",
    ]) {
      expect(layoutSection, `layout section missing: ${row}`).toContain(row);
    }
  });

  it("pins layout sizes, positions, pointer-events and z-index against index.html", () => {
    const layoutSection = sliceBetween(
      design,
      "## UI layout and screens",
      "## Motion",
    );
    const normalized = layoutSection.replace(/\s+/g, " ");
    for (const fragment of [
      "`100vw` × `100vh`",
      "panels `320px` wide",
      "`min(780px, 94vw)` with a 5-column tile grid",
      "lobby cabinets `220px`",
      "cabinets top `150px`, `20px` from their screen edge",
      "press-to-play top `96px`",
      "bottom `44px`",
      "hint bottom `16px`",
      "HUD stats top-left `16px`",
      "audio controls top-right `16px`",
      "panels centered",
      "only `.panel`, `#map-open`, `#versus-toggle`, and `#audio-controls` re-enable pointers",
      "interactive chrome (audio controls, versus toggle) `5`, campaign map `6`, map-open and versus HUD `7`, banners `8`, verify output `9`",
    ]) {
      expect(normalized, `layout section missing: ${fragment}`).toContain(fragment);
    }
    const cssRules: Array<[string, RegExp]> = [
      ["#game-canvas", /#game-canvas\s*\{[^}]*width:\s*100vw[^}]*height:\s*100vh/],
      [".overlay pointer-events", /\.overlay\s*\{[^}]*pointer-events:\s*none/],
      [".panel pointer-events", /\.panel\s*\{[^}]*pointer-events:\s*auto/],
      ["#map-open pointer-events", /#map-open\s*\{[^}]*pointer-events:\s*auto/],
      ["#versus-toggle pointer-events", /#versus-toggle\s*\{[^}]*pointer-events:\s*auto/],
      ["#audio-controls pointer-events", /#audio-controls\s*\{[^}]*pointer-events:\s*auto/],
      [".panel width", /\.panel\s*\{[^}]*width:\s*320px/],
      ["#campaign-map width", /#campaign-map\s*\{[^}]*width:\s*min\(780px,\s*94vw\)/],
      [".map-grid columns", /\.map-grid\s*\{[^}]*grid-template-columns:\s*repeat\(5,/],
      [".cabinet top/width", /\.cabinet\s*\{[^}]*top:\s*150px[^}]*width:\s*220px/],
      [".cabinet-steer-wrap left", /\.cabinet-steer-wrap\s*\{[^}]*left:\s*20px/],
      [".cabinet-hop-wrap right", /\.cabinet-hop-wrap\s*\{[^}]*right:\s*20px/],
      [".hud bottom", /\.hud\s*\{[^}]*bottom:\s*44px/],
      ["#hint bottom", /#hint\s*\{[^}]*bottom:\s*16px/],
      ["#hud-stats position", /#hud-stats\s*\{[^}]*top:\s*16px[^}]*left:\s*16px/],
      ["#audio-controls position", /#audio-controls\s*\{[^}]*top:\s*16px[^}]*right:\s*16px/],
      [".panel centered", /\.panel\s*\{[^}]*top:\s*50%[^}]*left:\s*50%[^}]*transform:\s*translate\(-50%,\s*-50%\)/],
      ["#audio-controls z-index", /#audio-controls\s*\{[^}]*z-index:\s*5/],
      ["#map-open z-index", /#map-open\s*\{[^}]*z-index:\s*7/],
      ["#versus-toggle z-index", /#versus-toggle\s*\{[^}]*z-index:\s*5/],
      ["#campaign-map z-index", /#campaign-map\s*\{[^}]*z-index:\s*6/],
      ["#hud-versus z-index", /#hud-versus\s*\{[^}]*z-index:\s*7/],
      ["#swap-banner z-index", /#swap-banner\s*\{[^}]*z-index:\s*8/],
      ["#versus-banner z-index", /#versus-banner\s*\{[^}]*z-index:\s*8/],
      ["#verify-output z-index", /#verify-output\s*\{[^}]*z-index:\s*9/],
    ];
    for (const [label, rule] of cssRules) {
      expect(indexHtml, `index.html layout drift: ${label}`).toMatch(rule);
    }
    // Exactly the four documented selectors re-enable pointers.
    expect(indexHtml.match(/pointer-events:\s*auto/g)).toHaveLength(4);
  });

  it("keeps the pause panel on-screen at short viewport heights (#122)", () => {
    expect(indexHtml).toMatch(
      /\.panel\s*\{[^}]*max-height:\s*calc\(100vh - 32px\)[^}]*overflow-y:\s*auto/,
    );
    const mediaStart = indexHtml.indexOf("@media (max-height: 720px)");
    expect(mediaStart, "index.html missing short-viewport media block").toBeGreaterThan(-1);
    const mediaBlock = indexHtml.slice(mediaStart, indexHtml.indexOf("</style>"));
    for (const fragment of [
      "#pause-menu",
      "padding: 16px 20px",
      "#pause-menu .panel-title",
      "font-size: 28px",
      "margin-bottom: 10px",
      "#pause-menu button",
      "margin-top: 6px",
      "padding: 6px 12px",
      "font-size: 16px",
      "line-height: 1.3",
    ]) {
      expect(mediaBlock, `pause media block missing: ${fragment}`).toContain(fragment);
    }
    const layoutSection = sliceBetween(
      design,
      "## UI layout and screens",
      "## Motion",
    );
    const normalized = layoutSection.replace(/\s+/g, " ");
    for (const fragment of [
      "panels are capped at `max-height: calc(100vh - 32px)` with `overflow-y: auto`",
      "at viewport heights up to `720px` the pause panel compacts",
      "`16px 20px` padding, `28px` title, `6px` button margin/padding, `16px` buttons",
      "(#122)",
    ]) {
      expect(normalized, `layout section missing: ${fragment}`).toContain(fragment);
    }
  });

  it("keeps the lobby legible at narrow width (#123)", () => {
    const mediaStart = indexHtml.indexOf("@media (max-width: 600px)");
    expect(mediaStart, "index.html missing narrow-width media block").toBeGreaterThan(-1);
    const mediaBlock = indexHtml.slice(
      mediaStart,
      indexHtml.indexOf("@media (max-height: 720px)"),
    );
    expect(mediaBlock.length).toBeGreaterThan(0);
    for (const fragment of [
      "#title",
      "top: 12px",
      "font-size: 36px",
      "#audio-controls",
      "top: 60px",
      "#audio-volume",
      "width: 64px",
      "#press-to-play",
      "top: 121px",
      "font-size: 20px",
      "#map-open",
      "top: 153px",
      "width: min(300px, calc(100vw - 32px))",
      "box-sizing: border-box",
      "padding: 8px 16px",
      "#versus-toggle",
      "top: 206px",
      ".cabinet-steer-wrap",
      ".cabinet-hop-wrap",
      "left: 50%",
      "right: auto",
      "transform: translateX(-50%)",
      "width: min(320px, calc(100vw - 32px))",
      "padding: 10px 12px",
      "top: 259px",
      "top: 349px",
      "#solo-both",
      "top: 439px",
      "#hud-versus",
      "top: 122px",
    ]) {
      expect(mediaBlock, `narrow-width media block missing: ${fragment}`).toContain(fragment);
    }
    const layoutSection = sliceBetween(
      design,
      "## UI layout and screens",
      "## Motion",
    );
    const normalized = layoutSection.replace(/\s+/g, " ");
    for (const fragment of [
      "At viewport widths up to `600px` the lobby restacks into non-overlapping vertical bands",
      "the audio controls move below it (`top: 60px`, volume slider `64px` wide)",
      "center-stack at `min(320px, calc(100vw - 32px))` wide",
      "map/versus buttons widen to `min(300px, calc(100vw - 32px))` so they stay on one line",
      "(#123)",
    ]) {
      expect(normalized, `layout section missing: ${fragment}`).toContain(fragment);
    }
  });

  it("pins the banner pop motion against index.html", () => {
    expect(indexHtml).toMatch(
      /#swap-banner\.swap-banner-show\s*\{[^}]*animation:\s*swap-pop\s+0\.45s\s+ease-out\s+both/,
    );
    expect(indexHtml).toMatch(
      /#versus-banner\.versus-banner-show\s*\{[^}]*animation:\s*swap-pop\s+0\.45s\s+ease-out\s+both/,
    );
    for (const fragment of [
      "@keyframes swap-pop",
      "transform: scale(0.5)",
      "transform: scale(1.15)",
      "opacity: 1",
    ]) {
      expect(indexHtml, `index.html missing: ${fragment}`).toContain(fragment);
    }
    expect(indexHtml).toMatch(/#swap-banner\s*\{[^}]*color:\s*#ff2e88/);
    expect(indexHtml).toMatch(/#versus-banner\s*\{[^}]*color:\s*#0288d1/);
    const motionSection = sliceBetween(
      design,
      "## Motion",
      "## Accessibility constraints",
    ).replace(/\s+/g, " ");
    expect(motionSection).toContain(
      "`0.45s ease-out both`, scale `0.5 → 1.15 → 1`",
    );
    expect(motionSection).toContain(
      "The SWAP! banner is pink (`#FF2E88`); the versus banner is darkened sky (`#0288D1`)",
    );
  });

  it("pins toy, balloon and blob motion numbers against their sources", () => {
    const balloonSlice = sliceBetween(
      carnivalSource,
      "export function updateCarnivalBackground",
    );
    expect(balloonSlice).toContain(
      "balloon.baseX + Math.sin(elapsed * balloon.speed * 0.7 + balloon.phase) * 0.12",
    );
    expect(balloonSlice).toContain(
      "balloon.baseY + Math.sin(elapsed * balloon.speed + balloon.phase) * 0.18",
    );
    const updateSlice = sliceBetween(toysSource, "export function updateToysVisual");
    for (const fragment of [
      "age / 0.22",
      "coilGroup.scale.y = 0.55 + 0.45 * t",
      "(1 - age / 0.25) * 0.16",
      "Math.sin(world.time * 85) * 0.03 * urgency",
      "starGroup.position.y = star.def.y + Math.sin(world.time * 3 + index) * 0.07",
      "starGroup.rotation.z = world.time * 2 + index * 0.7",
      "starGroup.visible = !star.collected",
    ]) {
      expect(updateSlice, `updateToysVisual missing: ${fragment}`).toContain(fragment);
    }
    expect(toysSource).toContain(
      "confetti.spawnBurst(event.x, event.y, event.angle, event.count)",
    );
    expect(JUMP_PLATEAU_SCALE_Y).toBe(1.16);
    expect(JUMP_PLATEAU_TIME).toBe(0.16);
    expect(JUMP_RECOVER_TIME).toBe(0.1);
    expect(LAND_PLATEAU_SCALE_Y).toBe(0.78);
    expect(LAND_PLATEAU_TIME).toBe(0.16);
    expect(LAND_RECOVER_TIME).toBe(0.12);
    expect(SPLAT_FLAT_SCALE_Y).toBe(0.42);
    expect(SPLAT_WIDE_SCALE_X).toBe(1.5);
    expect(SPLAT_EYE_POP).toBe(1.55);
    expect(PUPIL_MAX_OFFSET_X).toBe(0.055);
    expect(PUPIL_MAX_OFFSET_Y).toBe(0.035);
    const blobSection = sliceBetween(
      design,
      "## Blob character",
      "## UI layout and screens",
    ).replace(/\s+/g, " ");
    for (const fragment of [
      "plateau `1.16` scale Y for `0.16s`, recover over `0.1s`",
      "plateau `0.78` scale Y for `0.16s`, recover over `0.12s`",
      "`0.42` scale Y by `1.5` scale X with a `1.55` eye-pop",
      "limited to `0.055` X / `0.035` Y travel",
    ]) {
      expect(blobSection, `blob section missing: ${fragment}`).toContain(fragment);
    }
    const motionSection = sliceBetween(
      design,
      "## Motion",
      "## Accessibility constraints",
    ).replace(/\s+/g, " ");
    for (const fragment of [
      "drifts on sine offsets in X and Y from its base position with its own phase/speed",
      "bob `0.07` units",
      "`0.55 → 1` over `0.22s`",
      "kicks back `0.16` units along its aim over `0.25s`",
      "jitters sideways, increasing with urgency as its fall timer runs down",
    ]) {
      expect(motionSection, `motion section missing: ${fragment}`).toContain(fragment);
    }
  });

  it("pins the camera tilt documented in scene composition (#112)", () => {
    const section = sliceBetween(
      design,
      "## Scene composition and parallax",
      "## Blob character",
    ).replace(/\s+/g, " ");
    for (const fragment of [
      "`applyCameraTilt`",
      "`cameraTiltDegrees`",
      "`rotation.z`",
      "Room 2",
      "`3`",
      "render-only",
      "#102",
    ]) {
      expect(section, `scene composition section missing: ${fragment}`).toContain(
        fragment,
      );
    }
    expect(sceneSource).toContain("export function applyCameraTilt");
    expect(sceneSource).toContain("camera.rotation.z = radians");
    expect(ROOM_DEFS[1].cameraTiltDegrees).toBe(3);
    ROOM_DEFS.forEach((room, i) => {
      if (i !== 1) {
        expect(room.cameraTiltDegrees).toBe(0);
      }
    });
    expect(mainSource).toContain(
      "applyCameraTilt(camera, room.cameraTiltDegrees)",
    );
    expect(mainSource).toContain(
      "applyCameraTilt(camera, currentRoom().cameraTiltDegrees)",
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
