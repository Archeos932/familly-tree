import { get, set } from "idb-keyval";

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface GeocodeProgress {
  done: number;
  total: number;
  currentPlace: string;
}

const CACHE_PREFIX = "geocode-cache:";
/** Respecte la politique d'usage de Nominatim (nominatim.org/release-docs) :
 * au maximum 1 requête par seconde, sans usage massif automatisé. On ne
 * l'appelle donc jamais automatiquement — seulement à la demande explicite
 * de l'utilisateur·rice (bouton), un lieu à la fois, avec ce délai entre
 * deux VRAIS appels réseau (les lieux déjà en cache ne comptent pas). */
const MIN_DELAY_MS = 1100;

function normalizeKey(place: string): string {
  return place.trim().toLowerCase();
}

async function fetchFromNominatim(place: string): Promise<GeoPoint | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(place)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Nominatim a répondu ${res.status}`);
  const data: unknown = await res.json();
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0] as { lat?: string; lon?: string };
  const lat = parseFloat(first.lat ?? "");
  const lon = parseFloat(first.lon ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

/** Lit le cache local sans jamais interroger le réseau — `undefined` si ce
 * lieu n'a encore jamais été recherché, `null` s'il a été recherché mais
 * introuvable, un point sinon. */
export async function getCachedGeocode(place: string): Promise<GeoPoint | null | undefined> {
  const key = normalizeKey(place);
  if (!key) return null;
  return get<GeoPoint | null>(CACHE_PREFIX + key);
}

/** Géocode une liste de lieux (dédupliqués) via Nominatim/OpenStreetMap, un
 * par un, en réutilisant le cache IndexedDB local pour ne jamais
 * re-interroger un lieu déjà résolu (y compris les échecs, mis en cache
 * eux aussi). `onProgress` permet d'afficher une barre de progression —
 * chaque appel réseau réel est espacé de `MIN_DELAY_MS`. */
export async function geocodePlaces(
  places: string[],
  onProgress?: (p: GeocodeProgress) => void
): Promise<Map<string, GeoPoint | null>> {
  const result = new Map<string, GeoPoint | null>();
  const uniquePlaces = [...new Set(places.map((p) => p.trim()).filter(Boolean))];

  for (let i = 0; i < uniquePlaces.length; i++) {
    const place = uniquePlaces[i];
    onProgress?.({ done: i, total: uniquePlaces.length, currentPlace: place });

    const key = normalizeKey(place);
    const cached = await get<GeoPoint | null>(CACHE_PREFIX + key);
    if (cached !== undefined) {
      result.set(place, cached);
      continue;
    }

    let point: GeoPoint | null;
    try {
      point = await fetchFromNominatim(place);
    } catch {
      point = null;
    }
    await set(CACHE_PREFIX + key, point);
    result.set(place, point);

    if (i < uniquePlaces.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, MIN_DELAY_MS));
    }
  }

  onProgress?.({ done: uniquePlaces.length, total: uniquePlaces.length, currentPlace: "" });
  return result;
}
