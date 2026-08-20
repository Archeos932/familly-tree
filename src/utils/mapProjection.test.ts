import { describe, expect, it } from "vitest";
import { geometryToSvgPath, projectEquirectangular } from "./mapProjection";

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

describe("geometryToSvgPath", () => {
  it("convertit un Polygon simple en tracé M/L/Z fermé", () => {
    const d = geometryToSvgPath(
      {
        type: "Polygon",
        coordinates: [[[0, 0], [10, 0], [10, 10], [0, 0]]],
      },
      360,
      180
    );
    expect(d.startsWith("M 180.00 90.00")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain("L");
  });

  it("convertit un MultiPolygon en concaténant chaque anneau de chaque polygone", () => {
    const d = geometryToSvgPath(
      {
        type: "MultiPolygon",
        coordinates: [
          [[[0, 0], [1, 0], [1, 1], [0, 0]]],
          [[[10, 10], [11, 10], [11, 11], [10, 10]]],
        ],
      },
      360,
      180
    );
    // deux anneaux distincts => deux commandes "M" (une par sous-tracé)
    expect(d.split("M").length - 1).toBe(2);
  });
});
