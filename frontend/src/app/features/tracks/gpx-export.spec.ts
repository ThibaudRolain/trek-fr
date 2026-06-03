import { describe, expect, it } from 'vitest';
import { gpxFilename, trackToGpx } from './gpx-export';
import type { StageDto, TrackResponse } from './track.models';

function makeTrack(partial: Partial<TrackResponse>): TrackResponse {
  return {
    name: null,
    profile: 'foot',
    stats: {
      distanceMeters: 12000,
      elevationGainMeters: 0,
      elevationLossMeters: 0,
      estimatedDurationSeconds: 0,
    },
    geojson: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} },
    bbox: null,
    proposedDestinationName: null,
    destinationInfo: null,
    stages: null,
    warnings: null,
    seed: null,
    poisOnRoute: null,
    composition: null,
    variants: null,
    ...partial,
  } as TrackResponse;
}

function makeStage(index: number, coords: number[][]): StageDto {
  return {
    index,
    stats: {
      distanceMeters: 0,
      elevationGainMeters: 0,
      elevationLossMeters: 0,
      estimatedDurationSeconds: 0,
    },
    geojson: { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} },
    bbox: null,
    endSleepSpot: { name: `Spot ${index}`, latitude: 0, longitude: 0, kind: 'town' },
    offTrackDistanceMeters: null,
  } as StageDto;
}

describe('trackToGpx', () => {
  it('emits a GPX 1.1 document with the topografix namespace', () => {
    const gpx = trackToGpx(makeTrack({ geojson: lineString([[2.35, 48.85, 35.5]]) }));
    expect(gpx.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(gpx).toContain('<gpx version="1.1" creator="trek-fr"');
    expect(gpx).toContain('xmlns="http://www.topografix.com/GPX/1/1"');
  });

  it('maps geojson [lon, lat, ele] to trkpt lat/lon with an <ele> child', () => {
    const gpx = trackToGpx(makeTrack({ geojson: lineString([[2.354321, 48.856789, 35.5]]) }));
    expect(gpx).toContain('<trkpt lat="48.856789" lon="2.354321"><ele>35.5</ele></trkpt>');
  });

  it('omits <ele> when a position has no elevation', () => {
    const gpx = trackToGpx(makeTrack({ geojson: lineString([[2.35, 48.85]]) }));
    expect(gpx).toContain('<trkpt lat="48.850000" lon="2.350000"></trkpt>');
    expect(gpx).not.toContain('<ele>');
  });

  it('renders one <trk> with one <trkseg> per stage when the track is multi-stage', () => {
    const track = makeTrack({
      stages: [
        makeStage(1, [[2.0, 48.0, 10], [2.1, 48.1, 20]]),
        makeStage(2, [[2.1, 48.1, 20], [2.2, 48.2, 30]]),
      ],
    });
    const gpx = trackToGpx(track);
    expect((gpx.match(/<trk>/g) ?? []).length).toBe(1);
    expect((gpx.match(/<trkseg>/g) ?? []).length).toBe(2);
  });

  it('prefers the proposed destination name and escapes XML special characters', () => {
    const gpx = trackToGpx(
      makeTrack({ proposedDestinationName: 'Foix & <Pic>', name: 'ignored', geojson: lineString([[1, 43]]) }),
    );
    expect(gpx).toContain('<name>Foix &amp; &lt;Pic&gt;</name>');
  });

  it('falls back to a distance-based name when none is provided', () => {
    const gpx = trackToGpx(makeTrack({ geojson: lineString([[1, 43]]) }));
    expect(gpx).toContain('<name>Trace 12 km</name>');
  });
});

describe('gpxFilename', () => {
  it('slugifies accents and punctuation into a .gpx filename', () => {
    expect(gpxFilename(makeTrack({ proposedDestinationName: 'Sainte-Énimie' }))).toBe('sainte-enimie.gpx');
    expect(gpxFilename(makeTrack({ proposedDestinationName: "L'Île-d'Yeu" }))).toBe('l-ile-d-yeu.gpx');
  });

  it('falls back to "trace.gpx" when the name slugifies to empty', () => {
    expect(gpxFilename(makeTrack({ proposedDestinationName: '✦✦✦' }))).toBe('trace.gpx');
  });
});

function lineString(coordinates: number[][]): TrackResponse['geojson'] {
  return { type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {} };
}
