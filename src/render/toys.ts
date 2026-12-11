import * as THREE from "three";
import type { WorldEvent, WorldState } from "../physics/world";
import {
  createConfettiPool,
  type ConfettiPool,
  type PlatformDef,
} from "../rooms/hazards";
import { CARNIVAL_COLORS } from "./carnival";
import { mergeGroupByMaterial } from "./merge";

/**
 * Meshes for the world toys (issue #6): moving/crumbling platforms, spikes,
 * springs, checkpoints, cannons, and the pooled confetti volley particles.
 * The visual syncs to `WorldState` rects each frame; world events drive the
 * spring boing squash, cannon recoil, and confetti bursts.
 */

export interface ToysVisual {
  group: THREE.Group;
  confetti: ConfettiPool;
  confettiMesh: THREE.InstancedMesh;
  platformGroups: Map<string, THREE.Group>;
  springCoils: Map<string, THREE.Group>;
  springAges: Map<string, number>;
  cannonBarrels: Map<string, THREE.Group>;
  cannonRecoilAges: Map<string, number>;
  checkpointFlags: Map<string, THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>>;
  starGroups: Map<string, THREE.Group>;
  handleEvent: (event: WorldEvent) => void;
}

const CONFETTI_COLORS = [
  CARNIVAL_COLORS.pink,
  CARNIVAL_COLORS.lime,
  CARNIVAL_COLORS.sky,
  CARNIVAL_COLORS.yellow,
  CARNIVAL_COLORS.purple,
];

function rectCenter(rect: { minX: number; maxX: number; minY: number; maxY: number }) {
  return { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
}

export function createToysVisual(world: WorldState): ToysVisual {
  const group = new THREE.Group();
  group.name = "world-toys";

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  // Trimmed segment counts (#18): these silhouettes are tens of pixels
  // at 720p, where 24-gon/14-sided cones are indistinguishable.
  const unitCircle = new THREE.CircleGeometry(1, 24);
  const unitCone = new THREE.ConeGeometry(1, 1, 14);
  const materials = new Map<number, THREE.MeshBasicMaterial>();
  const materialFor = (color: number): THREE.MeshBasicMaterial => {
    let material = materials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color });
      materials.set(color, material);
    }
    return material;
  };

  const platformGroups = new Map<string, THREE.Group>();
  for (const platform of world.platforms) {
    const def: PlatformDef = platform.def;
    const width = platform.baseRect.maxX - platform.baseRect.minX;
    const height = platform.baseRect.maxY - platform.baseRect.minY;
    const platformGroup = new THREE.Group();
    platformGroup.name = `platform-${platform.id}`;
    const center = rectCenter(platform.baseRect);
    platformGroup.position.set(center.x, center.y, 0);

    if (def.kind === "static") {
      const mesh = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.lime));
      mesh.scale.set(width, height, 1);
      platformGroup.add(mesh);
    } else if (def.kind === "moving") {
      const deck = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.yellow));
      deck.name = `mover-deck-${platform.id}`;
      deck.scale.set(width, height, 1);
      platformGroup.add(deck);
      const stripe = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
      stripe.scale.set(width, 0.09, 1.02);
      stripe.position.y = height / 2 - 0.045;
      platformGroup.add(stripe);
      // Direction chevrons so the travel axis reads at a glance.
      for (const side of [-1, 1]) {
        const chevron = new THREE.Mesh(unitCone, materialFor(CARNIVAL_COLORS.pink));
        chevron.scale.set(0.16, 0.3, 0.3);
        chevron.position.set(side * (width / 2 - 0.3), height / 2 + 0.16, 0.55);
        chevron.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        platformGroup.add(chevron);
      }
    } else {
      // Crumbling candy: alternating pink/cream segments.
      const segments = Math.max(2, Math.ceil(width / 0.45));
      const segmentWidth = width / segments;
      for (let i = 0; i < segments; i++) {
        const segment = new THREE.Mesh(
          unitBox,
          materialFor(
            i % 2 === 0 ? CARNIVAL_COLORS.pink : CARNIVAL_COLORS.cream,
          ),
        );
        segment.scale.set(segmentWidth, height, 1);
        segment.position.x = -width / 2 + segmentWidth * (i + 0.5);
        platformGroup.add(segment);
      }
    }
    // #18: collapse same-color parts (crumble segments, mover
    // chevrons) into one mesh per color inside the platform group.
    mergeGroupByMaterial(platformGroup);
    group.add(platformGroup);
    platformGroups.set(platform.id, platformGroup);
  }

  for (const spike of world.def.spikes) {
    const spikeGroup = new THREE.Group();
    spikeGroup.name = `spikes-${spike.id}`;
    const width = spike.rect.maxX - spike.rect.minX;
    const height = spike.rect.maxY - spike.rect.minY;
    const base = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
    base.scale.set(width, 0.12, 0.9);
    base.position.set(
      (spike.rect.minX + spike.rect.maxX) / 2,
      spike.rect.minY + 0.06,
      0.55,
    );
    spikeGroup.add(base);
    const count = Math.max(2, Math.round(width / 0.28));
    const toothHeight = Math.max(0.2, height - 0.08);
    for (let i = 0; i < count; i++) {
      const tooth = new THREE.Mesh(unitCone, materialFor(0xdfe6ee));
      tooth.scale.set(0.17, toothHeight, 0.3);
      tooth.position.set(
        spike.rect.minX + ((i + 0.5) * width) / count,
        spike.rect.minY + 0.08 + toothHeight / 2,
        0.55,
      );
      spikeGroup.add(tooth);
    }
    mergeGroupByMaterial(spikeGroup);
    group.add(spikeGroup);
  }

  const springCoils = new Map<string, THREE.Group>();
  const springAges = new Map<string, number>();
  for (const spring of world.def.springs) {
    const springGroup = new THREE.Group();
    springGroup.name = `spring-${spring.id}`;
    const width = spring.rect.maxX - spring.rect.minX;
    const height = Math.max(0.1, spring.rect.maxY - spring.rect.minY);
    const centerX = (spring.rect.minX + spring.rect.maxX) / 2;
    const base = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
    base.scale.set(width * 1.05, 0.09, 0.9);
    base.position.set(centerX, spring.rect.minY + 0.045, 0.55);
    springGroup.add(base);

    const coilGroup = new THREE.Group();
    coilGroup.name = `spring-coil-${spring.id}`;
    coilGroup.position.set(centerX, spring.rect.minY + 0.09, 0.55);
    const coilHeight = Math.max(0.05, height - 0.16);
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(unitBox, materialFor(0x90a4ae));
      bar.scale.set(width * 0.68, 0.06, 0.6);
      bar.position.set(
        (i % 2 === 0 ? -1 : 1) * width * 0.08,
        coilHeight * ((i + 0.5) / 3),
        0,
      );
      bar.rotation.z = (i % 2 === 0 ? -1 : 1) * 0.22;
      coilGroup.add(bar);
    }
    const pad = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.pink));
    pad.name = `spring-pad-${spring.id}`;
    pad.scale.set(width * 1.05, 0.13, 0.9);
    pad.position.y = coilHeight + 0.065;
    coilGroup.add(pad);
    mergeGroupByMaterial(coilGroup);
    springGroup.add(coilGroup);
    springCoils.set(spring.id, coilGroup);
    springAges.set(spring.id, Number.POSITIVE_INFINITY);
    group.add(springGroup);
  }

  const checkpointFlags = new Map<
    string,
    THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>
  >();
  for (const checkpoint of world.def.checkpoints) {
    const checkpointGroup = new THREE.Group();
    checkpointGroup.name = `checkpoint-${checkpoint.id}`;
    const poleX = checkpoint.respawn.x;
    const baseY = checkpoint.rect.minY;
    const pole = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
    pole.scale.set(0.08, 1.8, 0.3);
    pole.position.set(poleX, baseY + 0.9, 0.55);
    checkpointGroup.add(pole);
    const flagMaterial = new THREE.MeshBasicMaterial({ color: 0xb0bec5 });
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.36, 0.12), flagMaterial);
    flag.name = `checkpoint-flag-${checkpoint.id}`;
    flag.position.set(poleX + 0.34, baseY + 1.55, 0.55);
    checkpointGroup.add(flag);
    checkpointFlags.set(checkpoint.id, flag);
    const disc = new THREE.Mesh(unitCircle, materialFor(CARNIVAL_COLORS.yellow));
    disc.scale.set(0.22, 0.1, 1);
    disc.position.set(poleX, baseY + 0.04, 0.6);
    checkpointGroup.add(disc);
    group.add(checkpointGroup);
  }

  const cannonBarrels = new Map<string, THREE.Group>();
  const cannonRecoilAges = new Map<string, number>();
  for (const cannon of world.def.cannons) {
    const cannonGroup = new THREE.Group();
    cannonGroup.name = `cannon-${cannon.id}`;
    cannonGroup.position.set(cannon.x, cannon.y, 0.55);
    const base = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.ink));
    base.scale.set(0.85, 0.32, 0.8);
    base.position.y = 0.3;
    cannonGroup.add(base);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(unitCircle, materialFor(CARNIVAL_COLORS.yellow));
      wheel.scale.set(0.19, 0.19, 1);
      wheel.position.set(side * 0.42, 0.19, 0.42);
      cannonGroup.add(wheel);
    }
    const barrelGroup = new THREE.Group();
    barrelGroup.name = `cannon-barrel-${cannon.id}`;
    barrelGroup.position.set(0, 0.55, 0);
    barrelGroup.rotation.z = cannon.angle;
    const barrel = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.sky));
    barrel.scale.set(0.95, 0.36, 0.55);
    barrel.position.x = 0.35;
    barrelGroup.add(barrel);
    const muzzle = new THREE.Mesh(unitBox, materialFor(CARNIVAL_COLORS.pink));
    muzzle.scale.set(0.18, 0.46, 0.62);
    muzzle.position.x = 0.82;
    barrelGroup.add(muzzle);
    cannonGroup.add(barrelGroup);
    mergeGroupByMaterial(cannonGroup);
    cannonBarrels.set(cannon.id, barrelGroup);
    cannonRecoilAges.set(cannon.id, Number.POSITIVE_INFINITY);
    group.add(cannonGroup);
  }

  // Collectible stars: a chunky 5-point shape, spun/bobbed while live and
  // hidden the moment one is collected.
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 0.36 : 0.17;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) starShape.moveTo(px, py);
    else starShape.lineTo(px, py);
  }
  starShape.closePath();
  const starGeometry = new THREE.ShapeGeometry(starShape);
  const starGroups = new Map<string, THREE.Group>();
  for (const star of world.stars ?? []) {
    const starGroup = new THREE.Group();
    starGroup.name = `star-${star.def.id}`;
    starGroup.position.set(star.def.x, star.def.y, 0.9);
    const mesh = new THREE.Mesh(starGeometry, materialFor(CARNIVAL_COLORS.yellow));
    mesh.name = `star-mesh-${star.def.id}`;
    starGroup.add(mesh);
    starGroups.set(star.def.id, starGroup);
    group.add(starGroup);
  }

  const confetti = createConfettiPool(240);
  const confettiMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.15, 0.09),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    confetti.capacity,
  );
  confettiMesh.name = "confetti-pool";
  confettiMesh.frustumCulled = false;
  confettiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const white = new THREE.Color(0xffffff);
  for (let i = 0; i < confetti.capacity; i++) {
    confettiMesh.setColorAt(i, white);
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
  group.add(confettiMesh);

  const visual: ToysVisual = {
    group,
    confetti,
    confettiMesh,
    platformGroups,
    springCoils,
    springAges,
    cannonBarrels,
    cannonRecoilAges,
    checkpointFlags,
    starGroups,
    handleEvent(event: WorldEvent) {
      if (event.type === "spring") {
        springAges.set(event.springId, 0);
      } else if (event.type === "star") {
        const starGroup = starGroups.get(event.starId);
        if (starGroup) starGroup.visible = false;
      } else if (event.type === "cannon") {
        cannonRecoilAges.set(event.cannonId, 0);
        confetti.spawnBurst(event.x, event.y, event.angle, event.count);
      }
    },
  };
  return visual;
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/**
 * Syncs toy meshes to `world`. In versus (#62) the optional
 * `twinWorld` only unions checkpoint flags for rendering — a flag
 * lit by either racer reads active — while crumbles/stars need no
 * twin argument because the twin-world sync already made them
 * truthful in the rendered world. Respawn semantics stay per-body.
 */
export function updateToysVisual(
  visual: ToysVisual,
  world: WorldState,
  dt: number,
  twinWorld?: WorldState,
): void {
  const step = Math.max(0, dt);

  for (const platform of world.platforms) {
    const platformGroup = visual.platformGroups.get(platform.id);
    if (!platformGroup) continue;
    const center = rectCenter(platform.rect);
    let x = center.x;
    if (
      platform.kind === "crumbling" &&
      platform.crumbleState === "crumbling"
    ) {
      const urgency =
        platform.crumbleTimer /
        Math.max(0.001, platform.def.fallAfter ?? 0.6);
      x += Math.sin(world.time * 85) * 0.03 * urgency;
    }
    platformGroup.position.set(x, center.y, 0);
    platformGroup.visible = platform.crumbleState !== "fallen";
  }

  for (const checkpoint of world.def.checkpoints) {
    const flag = visual.checkpointFlags.get(checkpoint.id);
    if (!flag) continue;
    const active =
      checkpoint.id === world.activeCheckpointId ||
      checkpoint.id === twinWorld?.activeCheckpointId;
    const target = active ? CARNIVAL_COLORS.lime : 0xb0bec5;
    if (flag.material.color.getHex() !== target) {
      flag.material.color.setHex(target);
    }
  }

  for (const [id, coilGroup] of visual.springCoils) {
    const age = visual.springAges.get(id) ?? Number.POSITIVE_INFINITY;
    if (Number.isFinite(age)) visual.springAges.set(id, age + step);
    const t = Math.min(1, age / 0.22);
    coilGroup.scale.y = 0.55 + 0.45 * t;
  }

  for (const cannon of world.def.cannons) {
    const barrelGroup = visual.cannonBarrels.get(cannon.id);
    if (!barrelGroup) continue;
    const age = visual.cannonRecoilAges.get(cannon.id) ?? Number.POSITIVE_INFINITY;
    if (Number.isFinite(age)) visual.cannonRecoilAges.set(cannon.id, age + step);
    const recoil = age < 0.25 ? (1 - age / 0.25) * 0.16 : 0;
    barrelGroup.position.set(
      -Math.cos(cannon.angle) * recoil,
      0.55 - Math.sin(cannon.angle) * recoil,
      0,
    );
  }

  for (const [index, star] of (world.stars ?? []).entries()) {
    const starGroup = visual.starGroups.get(star.def.id);
    if (!starGroup) continue;
    starGroup.visible = !star.collected;
    if (star.collected) continue;
    starGroup.rotation.z = world.time * 2 + index * 0.7;
    starGroup.position.y = star.def.y + Math.sin(world.time * 3 + index) * 0.07;
  }

  visual.confetti.update(step);
  // #18: when the pool is fully inactive and the last upload already
  // cleared it, skip the per-instance rewrite + buffer re-upload;
  // `confettiDirty` remembers the one final clearing pass.
  const anyActive = visual.confetti.activeCount() > 0;
  const confettiDirty = visual.confettiMesh.userData.confettiDirty === true;
  if (!anyActive && !confettiDirty) return;
  visual.confettiMesh.userData.confettiDirty = anyActive;
  for (const [index, particle] of visual.confetti.particles.entries()) {
    if (particle.active) {
      const lifeFraction = particle.life / particle.maxLife;
      const scale = Math.sin(Math.PI * Math.min(1, lifeFraction)) * 0.7 + 0.3;
      dummy.position.set(particle.x, particle.y, 2);
      dummy.rotation.set(0, 0, particle.rotation);
      dummy.scale.set(scale, scale, scale);
      tmpColor.setHex(CONFETTI_COLORS[particle.colorIndex % CONFETTI_COLORS.length]);
    } else {
      dummy.position.set(0, -100, 2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      tmpColor.setHex(CONFETTI_COLORS[index % CONFETTI_COLORS.length]);
    }
    dummy.updateMatrix();
    visual.confettiMesh.setMatrixAt(index, dummy.matrix);
    visual.confettiMesh.setColorAt(index, tmpColor);
  }
  visual.confettiMesh.instanceMatrix.needsUpdate = true;
  if (visual.confettiMesh.instanceColor) {
    visual.confettiMesh.instanceColor.needsUpdate = true;
  }
}
