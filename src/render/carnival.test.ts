import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  createCarnivalBackground,
  updateCarnivalBackground,
  PARALLAX_FAR,
  PARALLAX_MID,
  PARALLAX_NEAR,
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

describe("parallax layers", () => {
  it("shift far, mid and near layers at increasing rates", () => {
    const bg = createCarnivalBackground();
    updateCarnivalBackground(bg, 5, 0);
    expect(bg.farLayer.position.x).toBeCloseTo(-5 * PARALLAX_FAR);
    expect(bg.midLayer.position.x).toBeCloseTo(-5 * PARALLAX_MID);
    expect(bg.nearLayer.position.x).toBeCloseTo(-5 * PARALLAX_NEAR);
    expect(Math.abs(bg.farLayer.position.x)).toBeLessThan(
      Math.abs(bg.midLayer.position.x),
    );
    expect(Math.abs(bg.midLayer.position.x)).toBeLessThan(
      Math.abs(bg.nearLayer.position.x),
    );
    expect(bg.farLayer.position.z).toBeLessThan(bg.midLayer.position.z);
    expect(bg.midLayer.position.z).toBeLessThan(bg.nearLayer.position.z);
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
