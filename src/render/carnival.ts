import * as THREE from "three";
import { mergeGroupByMaterial } from "./merge";

/**
 * Width of one decoration pattern; each layer is built twice, offset
 * by this much, and the update wraps by it so travel never runs bare.
 * Content is laid out evenly within one period — near tents at
 * PATTERN_WIDTH / 5 intervals and bunting as a half-open [-11, 11)
 * run — so duplicated copies neither overlap nor duplicate at the seam.
 */
export const PATTERN_WIDTH = 22;

/** Layer drift per unit of blob travel; far layers drift least. */
export const PARALLAX_FAR = 0.08;
export const PARALLAX_MID = 0.22;
export const PARALLAX_NEAR = 0.45;

export const CARNIVAL_COLORS = {
  cream: 0xfff3d6,
  pink: 0xff2e88,
  lime: 0x7ed321,
  sky: 0x29b6f6,
  skyLight: 0x81d4fa,
  yellow: 0xffc107,
  purple: 0x7c5cff,
  white: 0xffffff,
  ink: 0x26221c,
} as const;

/** Accent cycle shared by balloons, bunting, and confetti. */
export const ACCENT_COLORS = [
  CARNIVAL_COLORS.pink,
  CARNIVAL_COLORS.lime,
  CARNIVAL_COLORS.sky,
  CARNIVAL_COLORS.yellow,
  CARNIVAL_COLORS.purple,
];

export interface Balloon {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  phase: number;
  speed: number;
}

export interface CarnivalBackground {
  group: THREE.Group;
  farLayer: THREE.Group;
  midLayer: THREE.Group;
  nearLayer: THREE.Group;
  balloons: Balloon[];
}

function triangleGeometry(): THREE.BufferGeometry {
  // Right-pointing triangle in the XY plane, used for flags and bunting.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.18, 0, 0.4, -0.09, 0], 3),
  );
  // Indexed so same-material flags can merge (#18).
  geometry.setIndex([0, 1, 2]);
  geometry.computeVertexNormals();
  return geometry;
}

export function createCarnivalBackground(): CarnivalBackground {
  // Shared unit geometries scaled per mesh, and one material per palette color.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  // Segment counts trimmed for #18's frame budget: at these screen
  // sizes (≤ ~80 px radius) 18x12 / 16 / 24-gon silhouettes are
  // indistinguishable from the previous denser ones, at a fraction of
  // the vertex cost on software rasterizers.
  const unitSphere = new THREE.SphereGeometry(1, 18, 12);
  const unitCone = new THREE.ConeGeometry(1, 1, 16);
  const unitCircle = new THREE.CircleGeometry(1, 24);
  const flagTriangle = triangleGeometry();

  const materials = new Map<number, THREE.MeshBasicMaterial>();
  const materialFor = (color: number): THREE.MeshBasicMaterial => {
    let material = materials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color });
      materials.set(color, material);
    }
    return material;
  };

  function makeTent(
    x: number,
    baseY: number,
    width: number,
    bodyHeight: number,
    colorA: number,
    colorB: number,
    z: number,
  ): THREE.Group {
    const tent = new THREE.Group();
    tent.name = "tent";
    tent.position.set(x, baseY, z);

    const stripes = 5;
    const stripeWidth = width / stripes;
    for (let i = 0; i < stripes; i++) {
      const stripe = new THREE.Mesh(
        unitBox,
        materialFor(i % 2 === 0 ? colorA : colorB),
      );
      stripe.scale.set(stripeWidth, bodyHeight, 0.3);
      stripe.position.set(-width / 2 + stripeWidth * (i + 0.5), bodyHeight / 2, 0);
      tent.add(stripe);
    }

    const roofHeight = bodyHeight * 0.55;
    const roof = new THREE.Mesh(unitCone, materialFor(colorB));
    roof.scale.set(width * 0.72, roofHeight, 0.5);
    roof.position.set(0, bodyHeight + roofHeight / 2, 0);
    tent.add(roof);

    const poleTopY = bodyHeight + roofHeight;
    const pole = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
    pole.scale.set(0.05, 0.5, 0.05);
    pole.position.set(0, poleTopY + 0.2, 0);
    tent.add(pole);

    const flag = new THREE.Mesh(flagTriangle, materialFor(colorA));
    flag.position.set(0.02, poleTopY + 0.44, 0);
    tent.add(flag);

    // #18: collapse the tent's same-color parts into merged meshes
    // (8 draw calls → 4) without changing a single pixel.
    mergeGroupByMaterial(tent);
    return tent;
  }

  function makeCloud(x: number, y: number, z: number, scale: number): THREE.Group {
    const cloud = new THREE.Group();
    cloud.name = "cloud";
    cloud.position.set(x, y, z);
    const puffs: [number, number, number][] = [
      [0, 0, 0.55],
      [-0.5, -0.08, 0.4],
      [0.5, -0.08, 0.42],
    ];
    for (const [puffX, puffY, radius] of puffs) {
      const puff = new THREE.Mesh(unitCircle, materialFor(CARNIVAL_COLORS.white));
      puff.scale.set(radius * scale, radius * scale * 0.72, 1);
      puff.position.set(puffX * scale, puffY * scale, 0);
      cloud.add(puff);
    }
    mergeGroupByMaterial(cloud);
    return cloud;
  }

  // Far layer: sun, clouds, large striped tents.
  const farLayer = new THREE.Group();
  farLayer.name = "carnival-far";
  farLayer.position.set(0, 0, -6);

  for (const offset of [0, PATTERN_WIDTH]) {
    const sun = new THREE.Mesh(unitCircle, materialFor(CARNIVAL_COLORS.yellow));
    sun.name = "sun";
    sun.scale.set(0.9, 0.9, 1);
    sun.position.set(6.5 + offset, 4.4, 0);
    farLayer.add(sun);
    for (let i = 0; i < 8; i++) {
      const ray = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.yellow));
      const angle = (i / 8) * Math.PI * 2;
      ray.scale.set(0.12, 0.45, 0.2);
      ray.position.set(6.5 + offset + Math.cos(angle) * 1.15, 4.4 + Math.sin(angle) * 1.15, 0);
      ray.rotation.z = angle - Math.PI / 2;
      farLayer.add(ray);
    }
    farLayer.add(makeCloud(-5.5 + offset, 4.6, 0, 1.2));
    farLayer.add(makeCloud(1.5 + offset, 5.0, 0, 0.9));
    for (const tentX of [-9, -3.5, 2, 7.5]) {
      farLayer.add(
        makeTent(tentX + offset, -1.2, 3.4, 2.0, CARNIVAL_COLORS.pink, CARNIVAL_COLORS.white, 0),
      );
    }
  }
  // #18: sun + rays share one material and never move within the
  // layer — merge them (the only direct mesh children of farLayer).
  mergeGroupByMaterial(farLayer);

  // Mid layer: balloon clusters and bunting.
  const midLayer = new THREE.Group();
  midLayer.name = "carnival-mid";
  midLayer.position.set(0, 0, -4);

  const balloons: Balloon[] = [];
  const balloonSpecs: [number, number][] = [
    [-6.5, 3.4],
    [-4.2, 4.6],
    [-1.5, 3.0],
    [1.2, 4.8],
    [3.8, 3.6],
    [5.6, 4.4],
    [7.0, 2.9],
  ];
  for (const offset of [0, PATTERN_WIDTH]) {
    // Index resets per copy so twins are identical (color, speed,
    // phase) and the one-period wrap jump is invisible.
    for (const [index, [balloonX, balloonY]] of balloonSpecs.entries()) {
      const bx = balloonX + offset;
      const balloonGroup = new THREE.Group();
      balloonGroup.name = "balloon";
      balloonGroup.position.set(bx, balloonY, 0);

      const envelope = new THREE.Mesh(
        unitSphere,
        materialFor(ACCENT_COLORS[index % ACCENT_COLORS.length]),
      );
      envelope.scale.set(0.35, 0.45, 0.35);
      envelope.position.set(0, 0.3, 0);
      balloonGroup.add(envelope);

      const knot = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
      knot.scale.set(0.1, 0.1, 0.1);
      knot.position.set(0, -0.18, 0);
      balloonGroup.add(knot);

      const string = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
      string.scale.set(0.025, 0.75, 0.025);
      string.position.set(0, -0.6, 0);
      balloonGroup.add(string);

      midLayer.add(balloonGroup);
      balloons.push({
        group: balloonGroup,
        baseX: bx,
        baseY: balloonY,
        phase: index * 1.37,
        speed: 0.9 + (index % 3) * 0.25,
      });
    }
  }

  for (const offset of [0, PATTERN_WIDTH]) {
    // Half-open: the flag at the seam is owned by the next copy's i=0.
    for (let i = 0; i < 22; i++) {
      const t = i / 22;
      const buntX = -11 + offset + t * PATTERN_WIDTH;
      const sag = Math.sin(t * Math.PI) * 0.55;
      const bunting = new THREE.Mesh(
        flagTriangle,
        materialFor(ACCENT_COLORS[i % ACCENT_COLORS.length]),
      );
      bunting.scale.set(1.1, 1.6, 1);
      bunting.rotation.z = -Math.PI / 2;
      bunting.position.set(buntX, 4.7 - sag, 0);
      midLayer.add(bunting);
    }
  }
  // #18: bunting flags are static per color (balloon groups are
  // nested and keep animating untouched).
  mergeGroupByMaterial(midLayer);

  // Near layer: smaller tents framing the playfield.
  const nearLayer = new THREE.Group();
  nearLayer.name = "carnival-near";
  nearLayer.position.set(0, 0, -2.5);
  // Spaced PATTERN_WIDTH / 5 apart, so the seam gap matches the rest.
  const nearTentSpecs: [number, number, number][] = [
    [-11, CARNIVAL_COLORS.sky, CARNIVAL_COLORS.white],
    [-6.6, CARNIVAL_COLORS.lime, CARNIVAL_COLORS.cream],
    [-2.2, CARNIVAL_COLORS.purple, CARNIVAL_COLORS.white],
    [2.2, CARNIVAL_COLORS.pink, CARNIVAL_COLORS.skyLight],
    [6.6, CARNIVAL_COLORS.yellow, CARNIVAL_COLORS.pink],
  ];
  for (const offset of [0, PATTERN_WIDTH]) {
    for (const [tentX, colorA, colorB] of nearTentSpecs) {
      nearLayer.add(makeTent(tentX + offset, -1.2, 2.2, 1.3, colorA, colorB, 0));
    }
  }

  const group = new THREE.Group();
  group.name = "carnival";
  group.add(farLayer, midLayer, nearLayer);

  return { group, farLayer, midLayer, nearLayer, balloons };
}

export function updateCarnivalBackground(
  bg: CarnivalBackground,
  cameraX: number,
  elapsed: number,
): void {
  // Camera-anchored wrap: the layer lags the camera by its parallax
  // travel wrapped into one pattern period, so a duplicated copy
  // always covers the view (relative drift = the parallax factor).
  const wrap = (factor: number): number => {
    const traveled = factor * cameraX;
    const mod = ((traveled % PATTERN_WIDTH) + PATTERN_WIDTH) % PATTERN_WIDTH;
    return cameraX - mod;
  };
  bg.farLayer.position.x = wrap(PARALLAX_FAR);
  bg.midLayer.position.x = wrap(PARALLAX_MID);
  bg.nearLayer.position.x = wrap(PARALLAX_NEAR);

  for (const balloon of bg.balloons) {
    balloon.group.position.set(
      balloon.baseX + Math.sin(elapsed * balloon.speed * 0.7 + balloon.phase) * 0.12,
      balloon.baseY + Math.sin(elapsed * balloon.speed + balloon.phase) * 0.18,
      balloon.group.position.z,
    );
  }
}
