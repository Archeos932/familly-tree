import type { TreeDoc } from "../store/treeStore";

export interface FanChartNode {
  /** Numéro Sosa-Stradonitz : la personne centrale = 1, père = 2n, mère =
   * 2n+1 (les nombres pairs sont toujours la lignée paternelle, quel que
   * soit l'ordre de saisie de l'union — cf. `sosaAngleRange`). */
  sosa: number;
  personId: string;
  /** 0 = la personne centrale, +1 à chaque génération d'ascendance. */
  generation: number;
}

/** Reconstruit l'ascendance d'une personne, numérotée en Sosa-Stradonitz,
 * jusqu'à `maxGenerations` (0 = seulement la personne elle-même). Une
 * lignée sans parent connu s'arrête simplement plus tôt — pas d'erreur. Un
 * mariage consanguin fait apparaître le même ancêtre à plusieurs numéros
 * Sosa différents (attendu : c'est la définition même de la consanguinité,
 * pas un bug). Jamais de boucle infinie : la génération est strictement
 * croissante et plafonnée. */
export function buildFanChart(
  doc: Pick<TreeDoc, "persons" | "unions">,
  focalId: string,
  maxGenerations: number
): FanChartNode[] {
  const result: FanChartNode[] = [];

  function visit(personId: string, sosa: number, generation: number) {
    if (!doc.persons[personId]) return;
    result.push({ sosa, personId, generation });
    if (generation >= maxGenerations) return;

    const person = doc.persons[personId];
    const unionId = person.unionParentale;
    if (!unionId) return;
    const union = doc.unions[unionId];
    if (!union) return;

    const [a, b] = union.partenaires;
    const personA = a ? doc.persons[a] : undefined;
    const personB = b ? doc.persons[b] : undefined;
    // Père = numéro pair (2n), mère = numéro impair (2n+1) : déterminé par
    // le sexe quand il est connu, sinon par l'ordre déclaré de l'union
    // (jamais l'id, qui est un UUID sans rapport avec la structure
    // familiale — même convention que le reste du moteur de layout).
    let father: string | undefined = a;
    let mother: string | undefined = b;
    if (personB?.sexe === "M" && personA?.sexe !== "M") {
      father = b;
      mother = a;
    }
    if (father) visit(father, sosa * 2, generation + 1);
    if (mother) visit(mother, sosa * 2 + 1, generation + 1);
  }

  visit(focalId, 1, 0);
  return result;
}

export interface FanChartSlot {
  sosa: number;
  generation: number;
  known: boolean;
  personId?: string;
}

/** Version "complète" de `buildFanChart` : ajoute une case vide (`known:
 * false`) à l'emplacement de chaque ancêtre inconnu, mais seulement au
 * premier cran où l'information manque pour une branche donnée (si les
 * parents d'une case vide sont eux-mêmes inconnus, on n'affiche pas de
 * case vide en cascade pour toutes les générations suivantes — ça
 * produirait un mur de cases vides sans intérêt). Permet à l'éventail de
 * rester un disque visuellement complet plutôt que de simplement s'arrêter
 * net là où la généalogie connue s'arrête. */
export function buildFanChartSlots(
  doc: Pick<TreeDoc, "persons" | "unions">,
  focalId: string,
  maxGenerations: number
): FanChartSlot[] {
  const known = buildFanChart(doc, focalId, maxGenerations);
  const knownSosas = new Set(known.map((n) => n.sosa));
  const slots: FanChartSlot[] = known.map((n) => ({ ...n, known: true }));

  for (let g = 1; g <= maxGenerations; g++) {
    const first = 2 ** g;
    const last = 2 ** (g + 1) - 1;
    for (let sosa = first; sosa <= last; sosa++) {
      if (knownSosas.has(sosa)) continue;
      const parentSosa = Math.floor(sosa / 2);
      const parentKnown = g === 1 || knownSosas.has(parentSosa);
      if (parentKnown) slots.push({ sosa, generation: g, known: false });
    }
  }
  return slots;
}

/** Plage angulaire (en degrés, [début, fin), peut dépasser 360 avant
 * réduction modulo) occupée par un numéro Sosa donné dans l'éventail : la
 * personne centrale (sosa 1) n'a pas de plage propre (c'est le disque
 * central), ses deux parents se partagent le cercle en deux moitiés égales
 * — père [90,270), mère [270,450) —, puis chaque ancêtre subdivise en deux
 * la moitié de son propre "enfant" (sosa // 2), récursivement. */
export function sosaAngleRange(sosa: number): [number, number] {
  if (sosa <= 1) return [90, 450];
  const [parentStart, parentEnd] = sosaAngleRange(Math.floor(sosa / 2));
  const mid = (parentStart + parentEnd) / 2;
  return sosa % 2 === 0 ? [parentStart, mid] : [mid, parentEnd];
}

function polarPoint(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** Tracé SVG (`d` de `<path>`) d'un secteur d'anneau ("donut segment") entre
 * les rayons `r0` (intérieur) et `r1` (extérieur), sur la plage angulaire
 * [startDeg, endDeg) — utilisé pour dessiner chaque case de l'éventail. */
export function donutSegmentPath(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  startDeg: number,
  endDeg: number
): string {
  const span = endDeg - startDeg;
  const largeArc = span > 180 ? 1 : 0;
  const p1 = polarPoint(cx, cy, r1, startDeg);
  const p2 = polarPoint(cx, cy, r1, endDeg);
  const p3 = polarPoint(cx, cy, r0, endDeg);
  const p4 = polarPoint(cx, cy, r0, startDeg);
  if (r0 <= 0) {
    // pas d'anneau intérieur (ex. le disque central) : simple secteur
    return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r1} ${r1} 0 ${largeArc} 1 ${p2.x} ${p2.y} Z`;
  }
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${r1} ${r1} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${r0} ${r0} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    "Z",
  ].join(" ");
}

/** Position (x,y) du point médian d'un secteur — pour y centrer un libellé. */
export function segmentLabelPoint(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  startDeg: number,
  endDeg: number
): { x: number; y: number; angleDeg: number } {
  const midAngle = (startDeg + endDeg) / 2;
  const midR = (r0 + r1) / 2;
  return { ...polarPoint(cx, cy, midR, midAngle), angleDeg: midAngle };
}
