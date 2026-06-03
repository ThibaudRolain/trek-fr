import type { Position } from 'geojson';
import type { TrackResponse } from './track.models';

// Export GPX cote client : on tient deja toute la geometrie (geojson) en memoire,
// donc pas besoin d'un aller-retour backend. Le format emis est volontairement
// celui que `GpxParser` (cote backend) sait relire : trk > trkseg > trkpt[lat,lon] + ele.

const GPX_CREATOR = 'trek-fr';

// Marques diacritiques combinantes (U+0300..U+036F), retirees apres normalisation NFD.
const COMBINING_MARKS = new RegExp('[\\u0300-\\u036f]', 'g');

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Nom privilegie : destination proposee, sinon nom de trace, sinon distance. */
function trackName(track: TrackResponse): string {
  return (
    track.proposedDestinationName ??
    track.name ??
    `Trace ${(track.stats.distanceMeters / 1000).toFixed(0)} km`
  );
}

function trkptXml(position: Position): string {
  const lon = position[0];
  const lat = position[1];
  const ele = position[2];
  const open = `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`;
  if (typeof ele === 'number' && Number.isFinite(ele)) {
    return `${open}<ele>${ele.toFixed(1)}</ele></trkpt>`;
  }
  return `${open}</trkpt>`;
}

function trksegXml(coords: readonly Position[]): string {
  const pts = coords.map(trkptXml).join('\n');
  return `    <trkseg>\n${pts}\n    </trkseg>`;
}

/**
 * Serialise une trace en GPX 1.1.
 * Multi-etapes : un seul `<trk>` avec un `<trkseg>` par etape (idiomatique pour un
 * itineraire de plusieurs jours, et relu correctement par GpxParser). Sinon un seul segment.
 */
export function trackToGpx(track: TrackResponse): string {
  const segments =
    track.stages && track.stages.length > 0
      ? track.stages.map((s) => trksegXml(s.geojson.geometry.coordinates))
      : [trksegXml(track.geojson.geometry.coordinates)];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${GPX_CREATOR}" xmlns="http://www.topografix.com/GPX/1/1">`,
    '  <trk>',
    `    <name>${escapeXml(trackName(track))}</name>`,
    ...segments,
    '  </trk>',
    '</gpx>',
    '',
  ].join('\n');
}

/** Nom de fichier slugifie, ex. "Sainte-Enimie" -> "sainte-enimie.gpx". */
export function gpxFilename(track: TrackResponse): string {
  const slug =
    trackName(track)
      .normalize('NFD')
      .replace(COMBINING_MARKS, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'trace';
  return `${slug}.gpx`;
}

/** Declenche le telechargement du .gpx dans le navigateur. */
export function downloadGpx(track: TrackResponse): void {
  const blob = new Blob([trackToGpx(track)], { type: 'application/gpx+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = gpxFilename(track);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
