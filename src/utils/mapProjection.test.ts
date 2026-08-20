import { describe, expect, it } from "vitest";
import { projectEquirectangular } from "./mapProjection";

describe("projectEquirectangular", () => {
  it("place (0,0) au centre exact de la carte", () => {
    expect(projectEquirectangular(0, 0, 360, 180)).toEqual({ x: 180, y: 90 });
  });

  it("place le coin nord-ouest (lat 90, lon -180) en haut à gauche", () => {
    expect(projectEquirectangular(90, -180, 360, 180)).toEqual({ x: 0, y: 0 });
  });

  it("place le coin sud-est (lat -90, lon 180) en bas à droite", () => {
    expect(projectEquirectangular(-90, 180, 360, 180)).toEqual({ x: 360, y: 180 });
  });

  it("respecte la proportionnalité linéaire (Paris ~ lat 48.85, lon 2.35)", () => {
    const p = projectEquirectangular(48.85, 2.35, 360, 180);
    expect(p.x).toBeCloseTo(182.35, 1);
    expect(p.y).toBeCloseTo(41.15, 1);
  });
});
