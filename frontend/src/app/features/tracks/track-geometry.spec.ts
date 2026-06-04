import { describe, it, expect } from 'vitest';
import type { Position } from 'geojson';
import {
  cumulativeDistances,
  haversineMeters,
  indexAtDistance,
  interpolate,
  lttb,
  pointAtDistance,
  stageColor,
  type SeriesPoint,
} from './track-geometry';

describe('track-geometry', () => {
  describe('haversineMeters', () => {
    it('returns ~0 for identical points', () => {
      expect(haversineMeters([2.35, 48.85], [2.35, 48.85])).toBeCloseTo(0, 5);
    });

    it('matches a known distance (~111 km per degree of latitude)', () => {
      const d = haversineMeters([2.0, 48.0], [2.0, 49.0]);
      expect(d).toBeGreaterThan(111_000);
      expect(d).toBeLessThan(111_500);
    });
  });

  describe('cumulativeDistances', () => {
    it('is monotonic and starts at 0', () => {
      const coords: Position[] = [[2.0, 48.0], [2.0, 48.1], [2.0, 48.2]];
      const cum = cumulativeDistances(coords);
      expect(cum[0]).toBe(0);
      expect(cum[1]).toBeGreaterThan(0);
      expect(cum[2]).toBeGreaterThan(cum[1]);
    });

    it('handles empty input', () => {
      expect(cumulativeDistances([])).toEqual([]);
    });
  });

  describe('indexAtDistance', () => {
    const cum = [0, 100, 200, 300, 400];
    it('clamps below and above the range', () => {
      expect(indexAtDistance(cum, -5)).toBe(0);
      expect(indexAtDistance(cum, 9999)).toBe(4);
    });
    it('returns the largest index with cum[i] <= target', () => {
      expect(indexAtDistance(cum, 150)).toBe(1);
      expect(indexAtDistance(cum, 200)).toBe(2);
      expect(indexAtDistance(cum, 250)).toBe(2);
    });
  });

  describe('pointAtDistance', () => {
    const coords: Position[] = [[0, 0], [0, 1], [0, 2]];
    const cum = cumulativeDistances(coords);
    it('interpolates between the two bracketing points', () => {
      const half = cum[2] / 2; // milieu exact = sommet [0,1]
      const p = pointAtDistance(coords, cum, half);
      expect(p).not.toBeNull();
      expect(p!.lat).toBeCloseTo(1, 3);
      expect(p!.lon).toBeCloseTo(0, 6);
    });
    it('returns the last point at/after total distance', () => {
      const p = pointAtDistance(coords, cum, cum[2] + 100);
      expect(p!.lat).toBeCloseTo(2, 6);
      expect(p!.index).toBe(2);
    });
  });

  describe('interpolate', () => {
    it('linearly interpolates parallel arrays', () => {
      const xs = [0, 10, 20];
      const ys = [100, 200, 100];
      expect(interpolate(xs, ys, 5)).toBeCloseTo(150);
      expect(interpolate(xs, ys, 15)).toBeCloseTo(150);
      expect(interpolate(xs, ys, 10)).toBeCloseTo(200);
    });
  });

  describe('stageColor', () => {
    it('alternates emerald (odd) / sky (even), matching the map expression', () => {
      expect(stageColor(1)).toBe('#10b981');
      expect(stageColor(2)).toBe('#0ea5e9');
      expect(stageColor(3)).toBe('#10b981');
    });
  });

  describe('lttb (downsampling)', () => {
    function ramp(n: number): SeriesPoint[] {
      return Array.from({ length: n }, (_, i) => ({ x: i, y: Math.sin(i / 5) * 100, i }));
    }

    it('returns input unchanged when threshold >= length', () => {
      const data = ramp(10);
      expect(lttb(data, 20)).toHaveLength(10);
    });

    it('reduces a large series to the threshold count', () => {
      const data = ramp(10_000);
      const out = lttb(data, 500);
      expect(out.length).toBe(500);
    });

    it('keeps the first and last points and preserves global extrema', () => {
      const data = ramp(10_000);
      let maxY = -Infinity;
      let minY = Infinity;
      for (const p of data) {
        if (p.y > maxY) maxY = p.y;
        if (p.y < minY) minY = p.y;
      }
      const out = lttb(data, 400);
      expect(out[0]).toEqual(data[0]);
      expect(out[out.length - 1]).toEqual(data[data.length - 1]);
      const outMax = Math.max(...out.map((p) => p.y));
      const outMin = Math.min(...out.map((p) => p.y));
      // LTTB conserve les pics/creux visuels : on reste très proche des extrema réels.
      expect(maxY - outMax).toBeLessThan(1);
      expect(outMin - minY).toBeLessThan(1);
    });

    it('preserves the original index on sampled points (surface mapping)', () => {
      const out = lttb(ramp(1000), 100);
      for (const p of out) {
        expect(p.i).toBe(p.x); // dans ramp, i === x
      }
    });
  });
});
