import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  ACCENT_COLORS,
  CARNIVAL_COLORS,
  createCarnivalBackground,
  updateCarnivalBackground,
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

  it("colors each balloon envelope from the cycle by its index within one pattern copy", () => {
    const bg = createCarnivalBackground();
    // The layer is built twice (two pattern copies) and wraps by one
    // period, so copies must be identical: index resets per copy.
    const perCopy = bg.balloons.length / 2;
    const envelopeColor = (balloonIndex: number): number => {
      const balloon = bg.balloons[balloonIndex];
      const envelope = balloon.group.children.find(
        (child): child is THREE.Mesh =>
          child instanceof THREE.Mesh &&
          child.geometry instanceof THREE.SphereGeometry,
      );
      if (!envelope) throw new Error(`balloon ${balloonIndex} envelope missing`);
      return (envelope.material as THREE.MeshBasicMaterial).color.getHex();
    };
    for (const [index, balloon] of bg.balloons.entries()) {
      expect(envelopeColor(index)).toBe(
        ACCENT_COLORS[index % perCopy % ACCENT_COLORS.length],
      );
      const twin = bg.balloons[index % perCopy];
      expect(balloon.phase).toBe(twin.phase);
      expect(balloon.speed).toBe(twin.speed);
      expect(balloon.baseY).toBe(twin.baseY);
      expect(balloon.baseX - twin.baseX).toBe(
        Math.floor(index / perCopy) * PATTERN_WIDTH,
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

describe("pattern seam", () => {
  it("keeps near tents disjoint across the pattern seam", () => {
    const bg = createCarnivalBackground();
    const tents = bg.nearLayer.children.filter(
      (child) => child.name === "tent",
    );
    expect(tents).toHaveLength(10);
    const spans = tents
      .map((tent) => {
        // Forced update: merged meshes pin their matrix (merge.ts).
        tent.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(tent);
        return {
          minX: box.min.x,
          maxX: box.max.x,
          centerX: (box.min.x + box.max.x) / 2,
        };
      })
      .sort((a, b) => a.minX - b.minX);
    for (let i = 1; i < spans.length; i++) {
      expect(
        spans[i].minX,
        `tent ${i} clears tent ${i - 1}`,
      ).toBeGreaterThan(spans[i - 1].maxX);
      expect(spans[i].centerX - spans[i - 1].centerX).toBeCloseTo(
        PATTERN_WIDTH / 5,
        6,
      );
    }
    const perCopy = spans.length / 2;
    for (let i = 0; i < perCopy; i++) {
      expect(spans[i + perCopy].centerX - spans[i].centerX).toBeCloseTo(
        PATTERN_WIDTH,
        6,
      );
    }
  });

  it("places exactly one bunting flag at each tile across the seam", () => {
    const bg = createCarnivalBackground();
    const centroids: { x: number; y: number }[] = [];
    for (const child of bg.midLayer.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const geometry = child.geometry;
      const position = geometry.getAttribute("position");
      const indices: number[] = [];
      if (geometry.index) {
        for (let i = 0; i < geometry.index.count; i++) {
          indices.push(geometry.index.getX(i));
        }
      } else {
        for (let i = 0; i < position.count; i++) indices.push(i);
      }
      for (let t = 0; t + 2 < indices.length; t += 3) {
        const [a, b, c] = indices.slice(t, t + 3);
        centroids.push({
          x: (position.getX(a) + position.getX(b) + position.getX(c)) / 3,
          y: (position.getY(a) + position.getY(b) + position.getY(c)) / 3,
        });
      }
    }
    expect(centroids).toHaveLength(44);
    const keys = centroids.map((c) => `${c.x.toFixed(3)},${c.y.toFixed(3)}`);
    expect(new Set(keys).size).toBe(keys.length);
    const xs = [...new Set(centroids.map((c) => c.x))].sort((a, b) => a - b);
    expect(xs).toHaveLength(44);
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i] - xs[i - 1]).toBeCloseTo(1, 6);
    }
  });
});

describe("parallax layers", () => {
  // Camera-anchored wrap (#120): each layer lags the camera by its
  // parallax rate, wrapped into [0, PATTERN_WIDTH), so the duplicated
  // copy always covers the 16-wide view at any camera position.
  // Asserted as coverage of the built span, not as the formula itself.
  const VIEW_HALF_WIDTH = 8;
  const layerSpanX = (layer: THREE.Group): { minX: number; maxX: number } => {
    // Forced update: merged meshes pin their matrix (merge.ts), so
    // Box3's non-forced updateWorldMatrix leaves them stale.
    layer.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(layer);
    return { minX: box.min.x, maxX: box.max.x };
  };

  it("shifts far, mid and near layers at increasing rates", () => {
    const bg = createCarnivalBackground();
    const cameraX = 5;
    updateCarnivalBackground(bg, cameraX, 0);
    const farLag = cameraX - bg.farLayer.position.x;
    const midLag = cameraX - bg.midLayer.position.x;
    const nearLag = cameraX - bg.nearLayer.position.x;
    // Greater parallax factor = more lag behind the camera, and the
    // lag stays inside one pattern period (the anchored wrap).
    expect(farLag).toBeGreaterThanOrEqual(0);
    expect(farLag).toBeLessThan(midLag);
    expect(midLag).toBeLessThan(nearLag);
    expect(nearLag).toBeLessThan(PATTERN_WIDTH);
    expect(bg.farLayer.position.z).toBeLessThan(bg.midLayer.position.z);
    expect(bg.midLayer.position.z).toBeLessThan(bg.nearLayer.position.z);
  });

  it("keeps every layer covering the view at distant camera positions", () => {
    const bg = createCarnivalBackground();
    const layers: [string, THREE.Group][] = [
      ["far", bg.farLayer],
      ["mid", bg.midLayer],
      ["near", bg.nearLayer],
    ];
    // 48.5 / 99.5 / 273 put near / mid / far lag just below one
    // period — the worst case for the layer's east edge.
    for (const cameraX of [0, 50, 80, 150, 200, 240, 48.5, 99.5, 273]) {
      updateCarnivalBackground(bg, cameraX, 0);
      for (const [name, layer] of layers) {
        const span = layerSpanX(layer);
        expect(
          span.minX,
          `${name} layer left edge at cameraX=${cameraX}`,
        ).toBeLessThanOrEqual(cameraX - VIEW_HALF_WIDTH);
        expect(
          span.maxX,
          `${name} layer right edge at cameraX=${cameraX}`,
        ).toBeGreaterThanOrEqual(cameraX + VIEW_HALF_WIDTH);
      }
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
