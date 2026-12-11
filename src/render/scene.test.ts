import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { TUNING } from "../config/tuning";
import { fitCamera } from "./scene";

describe("fitCamera", () => {
  it("frames the full 16-unit room at 1280x720", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 1280, 720);
    expect(camera.right - camera.left).toBeCloseTo(16);
    expect(camera.top - camera.bottom).toBeCloseTo(9);
    expect((camera.top + camera.bottom) / 2).toBeCloseTo(TUNING.VIEW_CENTER_Y);
  });

  it("keeps width framed and follows aspect at 800x600", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    fitCamera(camera, 800, 600);
    expect(camera.right - camera.left).toBeCloseTo(16);
    expect(camera.top - camera.bottom).toBeCloseTo(12);
    expect((camera.top + camera.bottom) / 2).toBeCloseTo(TUNING.VIEW_CENTER_Y);
  });
});
