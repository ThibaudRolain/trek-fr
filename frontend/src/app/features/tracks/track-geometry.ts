import type { Position } from 'geojson';

/**
 * Couleurs d'étape — alignées sur STAGE_COLOR_EXPR de map.component.ts :
 * index impair → émeraude, pair → bleu ciel. Source unique pour carte + profil.
 */
export function stageColor(index: number): string {
  return index % 2 === 1 ? '#10b981' : '#0ea5e9';
}

/** Couleur de la trace mono-étape (cohérente avec renderSingleTrack). */
export const SINGLE_TRACK_COLOR = '#10b981';

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Distance haversine en mètres entre deux positions GeoJSON [lon, lat]. */
export function haversineMeters(a: Position, b: Position): number {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLat = lat2 - lat1;
  const dLon = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distances cumulées depuis le départ (préfixes monotones), longueur = coords.length. */
export function cumulativeDistances(coords: readonly Position[]): number[] {
  const out = new Array<number>(coords.length);
  if (coords.length === 0) return out;
  out[0] = 0;
  for (let i = 1; i < coords.length; i++) {
    out[i] = out[i - 1] + haversineMeters(coords[i - 1], coords[i]);
  }
  return out;
}

/**
 * Plus grand index dont cum[index] <= target, en O(log n) sur un tableau monotone.
 * Sert au survol synchronisé : distance partagée → point de la trace.
 */
export function indexAtDistance(cum: readonly number[], target: number): number {
  const last = cum.length - 1;
  if (last < 0) return 0;
  if (target <= 0) return 0;
  if (target >= cum[last]) return last;
  let lo = 0;
  let hi = last;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export interface InterpolatedPoint {
  lon: number;
  lat: number;
  index: number;
}

/** Position interpolée le long de la trace à une distance donnée (mètres depuis le départ). */
export function pointAtDistance(
  coords: readonly Position[],
  cum: readonly number[],
  target: number,
): InterpolatedPoint | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) {
    return { lon: coords[0][0], lat: coords[0][1], index: 0 };
  }
  const i = indexAtDistance(cum, target);
  if (i >= coords.length - 1) {
    const last = coords[coords.length - 1];
    return { lon: last[0], lat: last[1], index: coords.length - 1 };
  }
  const segLen = cum[i + 1] - cum[i];
  const t = segLen > 0 ? (target - cum[i]) / segLen : 0;
  const a = coords[i];
  const b = coords[i + 1];
  return { lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, index: i };
}

/** Interpolation linéaire de ys (parallèle à xs trié) à l'abscisse x. */
export function interpolate(
  xs: readonly number[],
  ys: readonly number[],
  x: number,
): number | null {
  if (xs.length === 0) return null;
  if (xs.length === 1) return ys[0];
  const i = indexAtDistance(xs, x);
  if (i >= xs.length - 1) return ys[xs.length - 1];
  const segLen = xs[i + 1] - xs[i];
  const t = segLen > 0 ? (x - xs[i]) / segLen : 0;
  return ys[i] + (ys[i + 1] - ys[i]) * t;
}

export interface SeriesPoint {
  /** Distance depuis le départ (m) — axe X. */
  x: number;
  /** Altitude (m) — axe Y. */
  y: number;
  /** Index d'origine dans la trace pleine résolution (pour le mapping type de voie). */
  i: number;
}

/**
 * Largest-Triangle-Three-Buckets : réduit une série à ~`threshold` points en préservant
 * les pics/creux visuels (meilleur qu'un sous-échantillonnage naïf pour un profil d'altitude).
 * Renvoie des points RÉELS de la série d'origine (donc `i` reste exploitable). Le downsampling
 * ne concerne que le rendu : la pleine résolution est conservée pour le survol.
 */
export function lttb(data: readonly SeriesPoint[], threshold: number): SeriesPoint[] {
  const n = data.length;
  if (threshold >= n || threshold < 3) return [...data];

  const sampled: SeriesPoint[] = [data[0]];
  const bucketSize = (n - 2) / (threshold - 2);
  let a = 0;

  for (let i = 0; i < threshold - 2; i++) {
    // Moyenne du bucket suivant (point de fuite du triangle).
    let avgX = 0;
    let avgY = 0;
    let start = Math.floor((i + 1) * bucketSize) + 1;
    let end = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);
    const count = Math.max(1, end - start);
    for (let j = start; j < end; j++) {
      avgX += data[j].x;
      avgY += data[j].y;
    }
    avgX /= count;
    avgY /= count;

    // Point du bucket courant maximisant l'aire du triangle (a, candidat, moyenne suivante).
    const rangeStart = Math.floor(i * bucketSize) + 1;
    const rangeEnd = Math.floor((i + 1) * bucketSize) + 1;
    const pa = data[a];
    let maxArea = -1;
    let nextA = rangeStart;
    for (let j = rangeStart; j < rangeEnd; j++) {
      const area =
        Math.abs(
          (pa.x - avgX) * (data[j].y - pa.y) - (pa.x - data[j].x) * (avgY - pa.y),
        ) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }
    sampled.push(data[nextA]);
    a = nextA;
  }

  sampled.push(data[n - 1]);
  return sampled;
}
