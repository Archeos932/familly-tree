import { describe, expect, it } from "vitest";
import { ageInYears, formatPartialDate, parseYear, precisionOf } from "./dates";

describe("formatPartialDate", () => {
  it("formate une date complète, un mois/année, ou une année seule", () => {
    expect(formatPartialDate("1923-05-14")).toBe("14 mai 1923");
    expect(formatPartialDate("1923-05")).toBe("mai 1923");
    expect(formatPartialDate("1923")).toBe("1923");
    expect(formatPartialDate(undefined)).toBe("");
  });
});

describe("parseYear", () => {
  it("extrait l'année de n'importe quelle précision", () => {
    expect(parseYear("1923-05-14")).toBe(1923);
    expect(parseYear("1923")).toBe(1923);
    expect(parseYear(undefined)).toBeNull();
  });
});

describe("ageInYears", () => {
  it("calcule un âge simple par différence d'année quand les deux dates sont complètes", () => {
    expect(ageInYears("1923-05-14", "2000-05-14")).toBe(77);
  });

  it("n'incrémente pas l'âge tant que l'anniversaire n'est pas atteint dans l'année de fin", () => {
    expect(ageInYears("1923-06-14", "2000-05-14")).toBe(76);
  });

  it("incrémente l'âge une fois l'anniversaire passé dans l'année de fin", () => {
    expect(ageInYears("1923-04-14", "2000-05-14")).toBe(77);
  });

  it("retombe sur une simple différence d'année quand la précision jour/mois manque", () => {
    expect(ageInYears("1923", "2000")).toBe(77);
  });

  it("renvoie null quand la date de naissance est inconnue", () => {
    expect(ageInYears(undefined, "2000-05-14")).toBeNull();
  });
});

describe("precisionOf", () => {
  it("détecte la précision jour pour une date complète", () => {
    expect(precisionOf("1923-05-14")).toBe("jour");
  });

  it("détecte la précision mois pour une date année-mois", () => {
    expect(precisionOf("1923-05")).toBe("mois");
  });

  it("détecte la précision année pour une année seule", () => {
    expect(precisionOf("1923")).toBe("année");
  });

  it("retombe sur la précision jour quand la valeur est vide", () => {
    expect(precisionOf(undefined)).toBe("jour");
    expect(precisionOf("")).toBe("jour");
  });
});
