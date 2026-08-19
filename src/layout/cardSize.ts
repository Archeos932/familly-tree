import type { Person } from "../types/model";
import type { CardSize } from "./types";

const FONT_NAME = "600 14px system-ui, -apple-system, sans-serif";
const FONT_META = "12px system-ui, -apple-system, sans-serif";

let measureCtx: CanvasRenderingContext2D | null = null;
function getCtx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!measureCtx) {
    const canvas = document.createElement("canvas");
    measureCtx = canvas.getContext("2d");
  }
  return measureCtx;
}

export const CARD_HEIGHT = 76;
export const CARD_MIN_WIDTH = 148;

// Géométrie de l'avatar, partagée avec PersonCard.tsx pour que la largeur
// calculée ici corresponde exactement à ce qui est rendu (le texte ne doit
// jamais dépasser la carte).
export const AVATAR_MARGIN_LEFT = 12; // marge entre le bord gauche et l'avatar
export const AVATAR_TEXT_GAP = 8; // marge entre l'avatar et le texte
export const CARD_RIGHT_PADDING = 14; // marge entre le texte et le bord droit

export function avatarRadius(height: number): number {
  return height / 2 - 10;
}

/** Largeur occupée par l'avatar + ses marges, du bord gauche de la carte
 * jusqu'au début du texte. */
export function leftClusterWidth(height: number): number {
  return 2 * avatarRadius(height) + AVATAR_MARGIN_LEFT + AVATAR_TEXT_GAP;
}

export function personYearsLabel(p: Person): string {
  const y1 = p.dateNaissance?.slice(0, 4) ?? "?";
  const y2 = p.vivant ? "" : p.dateDécès?.slice(0, 4) ?? "?";
  return p.vivant ? y1 : `${y1}–${y2}`;
}

/** Mesure réelle (canvas measureText) de la carte d'une personne, utilisée
 * par le moteur de layout pour l'espacement horizontal — jamais de valeur
 * codée en dur : la largeur dépend du texte effectivement affiché, plus la
 * géométrie réelle de l'avatar (cf. `leftClusterWidth`). */
export function measurePersonCard(p: Person): CardSize {
  const ctx = getCtx();
  const fullName = `${p.prénom} ${p.nom}`.trim() || "?";
  const years = personYearsLabel(p);
  let nameWidth = fullName.length * 8.5;
  let metaWidth = years.length * 7;
  if (ctx) {
    ctx.font = FONT_NAME;
    nameWidth = ctx.measureText(fullName).width;
    ctx.font = FONT_META;
    metaWidth = ctx.measureText(years).width;
  }
  const textWidth = Math.ceil(Math.max(nameWidth, metaWidth));
  const width = Math.max(
    CARD_MIN_WIDTH,
    textWidth + leftClusterWidth(CARD_HEIGHT) + CARD_RIGHT_PADDING
  );
  return { width, height: CARD_HEIGHT };
}

export function buildCardSizeMap(persons: Person[]): Map<string, CardSize> {
  const map = new Map<string, CardSize>();
  for (const p of persons) map.set(p.id, measurePersonCard(p));
  return map;
}
