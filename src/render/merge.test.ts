import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { mergeGroupByMaterial } from "./merge";

const RED = 0xff0000;
const BLUE = 0x0000ff;

function directMeshes(group: THREE.Group): THREE.Mesh[] {
  return group.children.filter(
    (child): child is THREE.Mesh => child instanceof THREE.Mesh,
  );
}

describe("mergeGroupByMaterial (#18)", () => {
  it("merges same-material indexed siblings and bakes their transforms", () => {
    const group = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: RED });
    const blue = new THREE.MeshBasicMaterial({ color: BLUE });
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const a = new THREE.Mesh(geometry, red);
    a.position.set(2, 0, 0);
    const b = new THREE.Mesh(geometry, red);
    b.position.set(-3, 1, 0);
    b.scale.set(2, 1, 1);
    const c = new THREE.Mesh(geometry, blue);
    c.position.set(0, 3, 0);
    group.add(a, b, c);

    mergeGroupByMaterial(group);

    const meshes = directMeshes(group);
    expect(meshes).toHaveLength(2);
    expect(group.children).not.toContain(a);
    expect(group.children).not.toContain(b);
    expect(group.children).toContain(c);

    const merged = meshes.find(
      (mesh) =>
        mesh.material instanceof THREE.MeshBasicMaterial &&
        mesh.material.color.getHex() === RED,
    );
    if (!merged) throw new Error("merged mesh missing");
    merged.geometry.computeBoundingBox();
    const box = merged.geometry.boundingBox;
    if (!box) throw new Error("bounding box missing");
    // a spans x 1.5..2.5 (y -0.5..0.5); b spans x -4..-2 (y 0.5..1.5).
    expect(box.min.x).toBeCloseTo(-4);
    expect(box.max.x).toBeCloseTo(2.5);
    expect(box.min.y).toBeCloseTo(-0.5);
    expect(box.max.y).toBeCloseTo(1.5);
  });

  it("keeps non-indexed meshes and nested groups untouched", () => {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: RED });
    const triangle = (): THREE.Mesh => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
      );
      return new THREE.Mesh(geometry, material);
    };
    const first = triangle();
    const second = triangle();
    const nested = new THREE.Group();
    const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    const nestedA = new THREE.Mesh(boxGeometry, material);
    const nestedB = new THREE.Mesh(boxGeometry, material);
    nested.add(nestedA, nestedB);
    group.add(first, second, nested);

    mergeGroupByMaterial(group);

    expect(directMeshes(group)).toHaveLength(2);
    expect(nested.children).toHaveLength(2);
  });

  it("merges across geometry types when attributes match", () => {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: RED });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    box.position.set(-1, 0, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2, 8), material);
    cone.position.set(1, 0, 0);
    group.add(box, cone);

    mergeGroupByMaterial(group);

    expect(directMeshes(group)).toHaveLength(1);
  });

  it("is a no-op for empty and single-mesh groups", () => {
    const empty = new THREE.Group();
    mergeGroupByMaterial(empty);
    expect(empty.children).toHaveLength(0);

    const single = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    single.add(mesh);
    mergeGroupByMaterial(single);
    expect(single.children).toEqual([mesh]);
  });
});
