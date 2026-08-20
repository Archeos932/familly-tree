import { describe, expect, it } from "vitest";
import { levenshteinDistance, normalizeForComparison } from "./text";

describe("normalizeForComparison", () => {
  it("ignore la casse et les accents", () => {
    expect(normalizeForComparison("DUPONT")).toBe("dupont");
    expect(normalizeForComparison("François")).toBe("francois");
    expect(normalizeForComparison("  Élise  ")).toBe("elise");
  });
});

describe("levenshteinDistance", () => {
  it("renvoie 0 pour deux chaînes identiques", () => {
    expect(levenshteinDistance("dupont", "dupont")).toBe(0);
  });

  it("compte une substitution", () => {
    expect(levenshteinDistance("dupont", "dupond")).toBe(1);
  });

  it("compte une insertion/suppression", () => {
    expect(levenshteinDistance("martin", "martins")).toBe(1);
  });

  it("gère les chaînes vides", () => {
    expect(levenshteinDistance("", "abc")).toBe(3);
    expect(levenshteinDistance("abc", "")).toBe(3);
  });

  it("compte plusieurs différences", () => {
    expect(levenshteinDistance("chat", "chien")).toBeGreaterThan(2);
  });
});
