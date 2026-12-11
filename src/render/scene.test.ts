import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { TUNING } from "../config/tuning";
import { ROOM_DEFS } from "../rooms/roomDefs";
import {
  createLeaderCameraState,
  disposeGroup,
  fitCamera,
  isSoftwareWebGLRenderer,
  leaderCameraTargetX,
  snapLeaderCamera,
  updateLeaderCamera,
} from "./scene";

describe("disposeGroup", () => {
  it("disposes each shared geometry/material exactly once", () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial();
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
    const geometryDispose = vi.spyOn(geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    disposeGroup(group);
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });

  it("disposes instanced meshes and their instance buffers exactly once", () => {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const group = new THREE.Group();
    const instanced = new THREE.InstancedMesh(geometry, material, 4);
    instanced.setColorAt(0, new THREE.Color(0xffffff));
    group.add(new THREE.Mesh(geometry, material), instanced);
    if (!instanced.instanceColor) throw new Error("instanceColor missing");
    const instancedDispose = vi.spyOn(instanced, "dispose");
    const instanceMatrixDispose = vi.spyOn(instanced.instanceMatrix, "dispose");
    const instanceColorDispose = vi.spyOn(instanced.instanceColor, "dispose");
    const geometryDispose = vi.spyOn(geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    disposeGroup(group);
    expect(instancedDispose).toHaveBeenCalledTimes(1);
    expect(instanceMatrixDispose).toHaveBeenCalledTimes(1);
    expect(instanceColorDispose).toHaveBeenCalledTimes(1);
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });
});

describe("leader camera (#15)", () => {
  it("targets the midpoint biased halfway to the leader", () => {
    // Midpoint of 0 and 4 is 2; biased halfway to leader 4 is 3.
    expect(leaderCameraTargetX(0, 4)).toBeCloseTo(3);
    expect(leaderCameraTargetX(4, 0)).toBeCloseTo(3);
    expect(leaderCameraTargetX(-6, -6)).toBeCloseTo(-4);
  });

  it("clamps the view inside the room", () => {
    const vw = TUNING.VERSUS_VIEW_WIDTH;
    expect(leaderCameraTargetX(-8, -8, vw)).toBeCloseTo(-8 + vw / 2);
    expect(leaderCameraTargetX(8, 8, vw)).toBeCloseTo(8 - vw / 2);
    expect(leaderCameraTargetX(7, -7, vw)).toBeLessThanOrEqual(8 - vw / 2);
  });

  it("updateLeaderCamera smooths toward the target and reframes at 8 tiles", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    const state = createLeaderCameraState(-4);
    const x = updateLeaderCamera(camera, state, { x: 6 }, { x: 6 }, 1 / 60, 1280, 720);
    expect(x).toBeGreaterThan(-4);
    expect(x).toBeLessThan(4);
    expect(camera.position.x).toBeCloseTo(state.x);
    expect(camera.right - camera.left).toBeCloseTo(TUNING.VERSUS_VIEW_WIDTH);
    // Long step converges onto the clamped target.
    updateLeaderCamera(camera, state, { x: 6 }, { x: 6 }, 5, 1280, 720);
    expect(state.x).toBeCloseTo(4);
  });

  it("snapLeaderCamera jumps straight to the target", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    const state = createLeaderCameraState(-4);
    snapLeaderCamera(camera, state, { x: -6 }, { x: -6 }, 800, 600);
    expect(state.x).toBeCloseTo(-4);
    expect(camera.position.x).toBeCloseTo(-4);
    expect(camera.right - camera.left).toBeCloseTo(TUNING.VERSUS_VIEW_WIDTH);
  });
});

describe("isSoftwareWebGLRenderer (#18)", () => {
  it("recognizes software rasterizer strings", () => {
    expect(isSoftwareWebGLRenderer("ANGLE (Google, SwiftShader)")).toBe(true);
    expect(isSoftwareWebGLRenderer("SwiftShader Device (Sub-automation)")).toBe(
      true,
    );
    expect(isSoftwareWebGLRenderer("llvmpipe (LLVM 17, 256 bits)")).toBe(true);
    expect(isSoftwareWebGLRenderer("Microsoft Basic Render Driver")).toBe(true);
  });

  it("keeps hardware renderers on the quality path", () => {
    expect(isSoftwareWebGLRenderer("ANGLE (NVIDIA GeForce RTX 3060)")).toBe(false);
    expect(isSoftwareWebGLRenderer("Apple M2")).toBe(false);
    expect(isSoftwareWebGLRenderer("ANGLE (Intel, Intel HD)")).toBe(false);
    expect(isSoftwareWebGLRenderer(null)).toBe(false);
    expect(isSoftwareWebGLRenderer(undefined)).toBe(false);
    expect(isSoftwareWebGLRenderer("")).toBe(false);
  });
});

describe("fitCamera", () => {
  it("frames the full 16-unit room at 1280x720", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 1280, 720);
    expect(camera.right - camera.left).toBeCloseTo(16);
    expect(camera.top - camera.bottom).toBeCloseTo(9);
    expect((camera.top + camera.bottom) / 2).toBeCloseTo(TUNING.VIEW_CENTER_Y);
  });

  it("frames a custom view width when given one", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 1280, 720, TUNING.VERSUS_VIEW_WIDTH);
    expect(camera.right - camera.left).toBeCloseTo(TUNING.VERSUS_VIEW_WIDTH);
  });

  it("keeps every campaign door inside the 1280x720 top edge (#43)", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 1280, 720);
    expect(camera.top).toBeCloseTo(5.5);
    for (const room of ROOM_DEFS) {
      expect(room.door.maxY, `${room.name} door top`).toBeLessThan(camera.top);
      expect(camera.top - room.door.maxY).toBeGreaterThanOrEqual(0.09);
    }
    expect(ROOM_DEFS[9].door.maxY).toBeCloseTo(5.4);
  });

  it("keeps width framed and follows aspect at 800x600", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 800, 600);
    expect(camera.right - camera.left).toBeCloseTo(16);
    expect(camera.top - camera.bottom).toBeCloseTo(12);
    expect((camera.top + camera.bottom) / 2).toBeCloseTo(TUNING.VIEW_CENTER_Y);
  });
});
