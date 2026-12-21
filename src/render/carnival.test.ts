import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  ACCENT_COLORS,
  CARNIVAL_COLORS,
  createCarnivalBackground,
  updateCarnivalBackground,
  PARALLAX_FAR,
  PARALLAX_MID,
  PARALLAX_NEAR,
  PATTERN_WIDTH,
} from "./carnival";

describe("procedural carnival palette", () => {
  it("uses at least five distinct non-black colors with no texture maps", () => {
    const bg = createCarnivalBackground();
    const colors = new Set<number>();
    const materials: THREE.Material[] = [];
    bg.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.Material;
      materials.push(material);
      if (material instanceof THREE.MeshBasicMaterial) {
        colors.add(material.color.getHex());
        expect(material.map).toBeFalsy();
      }
    });
    expect(materials.length).toBeGreaterThan(0);
    const nonBlack = [...colors].filter((color) => color !== 0x000000);
    expect(nonBlack.length).toBeGreaterThanOrEqual(5);
  });
});

describe("shared accent cycle", () => {
  it("exports the CARNIVAL_COLORS sequence in order", () => {
    expect(ACCENT_COLORS).toEqual([
      CARNIVAL_COLORS.pink,
      CARNIVAL_COLORS.lime,
      CARNIVAL_COLORS.sky,
      CARNIVAL_COLORS.yellow,
      CARNIVAL_COLORS.purple,
    ]);
  });

  it("colors each balloon envelope from the cycle by index", () => {
    const bg = createCarnivalBackground();
    for (const [index, balloon] of bg.balloons.entries()) {
      const envelope = balloon.group.children.find(
        (child): child is THREE.Mesh =>
          child instanceof THREE.Mesh &&
          child.geometry instanceof THREE.SphereGeometry,
      );
      if (!envelope) throw new Error(`balloon ${index} envelope missing`);
      const material = envelope.material as THREE.MeshBasicMaterial;
      expect(material.color.getHex()).toBe(
        ACCENT_COLORS[index % ACCENT_COLORS.length],
      );
    }
  });

  it("uses the accent set for the merged bunting in the mid layer", () => {
    const bg = createCarnivalBackground();
    const colors = new Set<number>();
    for (const child of bg.midLayer.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const material = child.material as THREE.MeshBasicMaterial;
      colors.add(material.color.getHex());
    }
    expect(colors).toEqual(new Set<number>(ACCENT_COLORS));
  });
});

describe("parallax layers", () => {
  // Camera-relative wrap (#120): each layer drifts at its parallax
  // rate behind the camera, wrapped by one pattern width so the
  // duplicated copy covers the view at any camera position.
  const wrapX = (factor: number, cameraX: number): number => {
    const traveled = factor * cameraX;
    const mod = ((traveled % PATTERN_WIDTH) + PATTERN_WIDTH) % PATTERN_WIDTH;
    return (1 - factor) * cameraX - mod;
  };

  it("shifts far, mid and near layers at increasing rates", () => {
    const bg = createCarnivalBackground();
    updateCarnivalBackground(bg, 5, 0);
    expect(bg.farLayer.position.x).toBeCloseTo(wrapX(PARALLAX_FAR, 5));
    expect(bg.midLayer.position.x).toBeCloseTo(wrapX(PARALLAX_MID, 5));
    expect(bg.nearLayer.position.x).toBeCloseTo(wrapX(PARALLAX_NEAR, 5));
    // Greater parallax factor = more lag behind the camera.
    expect(bg.farLayer.position.x).toBeGreaterThan(bg.midLayer.position.x);
    expect(bg.midLayer.position.x).toBeGreaterThan(bg.nearLayer.position.x);
    expect(bg.farLayer.position.z).toBeLessThan(bg.midLayer.position.z);
    expect(bg.midLayer.position.z).toBeLessThan(bg.nearLayer.position.z);
  });

  it("wraps by one pattern width at distant camera positions", () => {
    const bg = createCarnivalBackground();
    for (const cameraX of [0, 50, 200, -30]) {
      updateCarnivalBackground(bg, cameraX, 0);
      expect(bg.farLayer.position.x).toBeCloseTo(wrapX(PARALLAX_FAR, cameraX));
      expect(bg.midLayer.position.x).toBeCloseTo(wrapX(PARALLAX_MID, cameraX));
      expect(bg.nearLayer.position.x).toBeCloseTo(wrapX(PARALLAX_NEAR, cameraX));
    }
  });
});

describe("balloon animation", () => {
  it("bobs at least one balloon over time", () => {
    const bg = createCarnivalBackground();
    updateCarnivalBackground(bg, 0, 0);
    const startY = bg.balloons.map((balloon) => balloon.group.position.y);
    updateCarnivalBackground(bg, 0, 1.3);
    const moved = bg.balloons.some(
      (balloon, index) =>
        Math.abs(balloon.group.position.y - startY[index]) > 0.001,
    );
    expect(moved).toBe(true);
  });
});
