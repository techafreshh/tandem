import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Repo root is two levels above src/audio/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(fullPath));
    else if (entry.isFile()) files.push(fullPath);
  }
  return files;
}

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

describe("audio polish gate (issue #17): CREDITS", () => {
  it("CREDITS exists at repo root and public/CREDITS is byte-identical", () => {
    const rootCredits = readFileSync(join(REPO_ROOT, "CREDITS"));
    const publicCredits = readFileSync(join(REPO_ROOT, "public", "CREDITS"));
    expect(publicCredits.equals(rootCredits)).toBe(true);
  });

  it("states the synth-only gate and carries no restricted licence tokens", () => {
    const credits = readRepoFile("CREDITS");
    expect(credits).toContain("Synth-only, no bundled audio assets");
    expect(credits).not.toMatch(/\bNC\b/);
    expect(credits).not.toMatch(/\bND\b/);
  });
});

describe("audio polish gate (issue #17): bundled assets", () => {
  it("any public/audio files are credited audio, with 0 or 6-10 barks", () => {
    const credits = readRepoFile("CREDITS");
    const audioFiles = walkFiles(join(REPO_ROOT, "public", "audio"));
    for (const file of audioFiles) {
      const basename = file.split("/").at(-1) ?? file;
      expect(basename).toMatch(/\.(ogg|mp3|wav)$/i);
      expect(credits).toContain(basename);
    }
    const barkCount = audioFiles.filter((file) =>
      (file.split("/").at(-1) ?? file).toLowerCase().includes("bark"),
    ).length;
    expect(barkCount === 0 || (barkCount >= 6 && barkCount <= 10)).toBe(true);
  });

  it("any bundled font under public/ is credited in CREDITS", () => {
    const credits = readRepoFile("CREDITS");
    const fontFiles = walkFiles(join(REPO_ROOT, "public")).filter((file) =>
      /\.(woff2?|ttf|otf)$/i.test(file),
    );
    for (const file of fontFiles) {
      const basename = file.split("/").at(-1) ?? file;
      expect(credits).toContain(basename);
    }
  });
});

describe("audio polish gate (issue #17): no non-local runtime requests", () => {
  it("runtime sources contain no network or clip-loading calls", () => {
    const runtimeSources = walkFiles(join(REPO_ROOT, "src")).filter(
      (file) => file.endsWith(".ts") && !file.endsWith(".test.ts"),
    );
    expect(runtimeSources.length).toBeGreaterThan(0);
    const combined = [
      ...runtimeSources.map((file) => readFileSync(file, "utf8")),
      readRepoFile("index.html"),
      readRepoFile("vite.config.ts"),
    ].join("\n");
    expect(combined).not.toMatch(/https?:\/\//);
    expect(combined).not.toMatch(/\bfetch\s*\(/);
    expect(combined).not.toMatch(/\bXMLHttpRequest\b/);
    expect(combined).not.toMatch(/\bnew\s+Audio\s*\(/);
  });
});
