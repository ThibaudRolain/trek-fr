import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import type { Position } from 'geojson';
import { ElevationChartComponent } from './elevation-chart.component';
import type { TrackResponse } from './track.models';

function makeTrack(coords: Position[], overrides: Partial<TrackResponse> = {}): TrackResponse {
  return {
    name: null,
    profile: 'foot',
    stats: { distanceMeters: 5000, elevationGainMeters: 120, elevationLossMeters: 80, estimatedDurationSeconds: 3600 },
    geojson: { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} },
    bbox: null,
    proposedDestinationName: null,
    destinationInfo: null,
    stages: null,
    warnings: null,
    seed: null,
    poisOnRoute: null,
    composition: null,
    variants: null,
    ...overrides,
  };
}

const WITH_ELEVATION: Position[] = [
  [2.0, 48.0, 100],
  [2.0, 48.01, 160],
  [2.0, 48.02, 120],
  [2.0, 48.03, 200],
];
const NO_ELEVATION: Position[] = [
  [2.0, 48.0],
  [2.0, 48.01],
];

function setup(track: TrackResponse | null) {
  TestBed.configureTestingModule({ imports: [ElevationChartComponent] });
  const fixture = TestBed.createComponent(ElevationChartComponent);
  fixture.componentRef.setInput('track', track);
  fixture.detectChanges();
  return fixture;
}

describe('ElevationChartComponent', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('renders nothing when there is no track', () => {
    const fixture = setup(null);
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
  });

  it('renders an svg with line + area paths when the track has elevation', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    const svg = fixture.nativeElement.querySelector('svg');
    expect(svg).not.toBeNull();
    const paths = svg.querySelectorAll('path');
    expect(paths.length).toBeGreaterThanOrEqual(2); // aire + au moins un segment de ligne
  });

  it('shows the empty state when the track has no elevation', () => {
    const fixture = setup(makeTrack(NO_ELEVATION));
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('indisponible');
  });

  it('builds a monotonic elevation series with correct extrema', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    const s = fixture.componentInstance.series();
    expect(s).not.toBeNull();
    expect(s!.minE).toBe(100);
    expect(s!.maxE).toBe(200);
    expect(s!.total).toBeGreaterThan(0);
  });

  it('positions the hover guide from hoverDistanceMeters input', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    const total = fixture.componentInstance.series()!.total;
    fixture.componentRef.setInput('hoverDistanceMeters', total / 2);
    fixture.detectChanges();

    const guideX = fixture.componentInstance.guideX();
    expect(guideX).toBeCloseTo(fixture.componentInstance.viewW / 2, 0);
    const hp = fixture.componentInstance.hoverPoint();
    expect(hp).not.toBeNull();
    expect(hp!.leftPct).toBeCloseTo(50, 0);
    expect(hp!.label).toContain('km');
  });

  it('clears the guide when hoverDistanceMeters is null', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    fixture.componentRef.setInput('hoverDistanceMeters', null);
    fixture.detectChanges();
    expect(fixture.componentInstance.guideX()).toBeNull();
    expect(fixture.componentInstance.hoverPoint()).toBeNull();
  });

  it('emits a distance on pointermove (rAF stubbed to run synchronously)', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    const fixture = setup(makeTrack(WITH_ELEVATION));
    const total = fixture.componentInstance.series()!.total;
    const received: Array<number | null> = [];
    fixture.componentInstance.hover.subscribe((d) => received.push(d));

    fixture.componentInstance.onPointerMove({
      currentTarget: { getBoundingClientRect: () => ({ left: 0, width: 200 }) },
      clientX: 50, // 25 % de la largeur
    } as unknown as PointerEvent);

    expect(received).toHaveLength(1);
    expect(received[0]).toBeCloseTo(total * 0.25, 0);
  });

  it('emits null on pointerleave', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    const received: Array<number | null> = [];
    fixture.componentInstance.hover.subscribe((d) => received.push(d));
    fixture.componentInstance.onPointerLeave();
    expect(received).toEqual([null]);
  });

  it('offers waytype coloring only when wayTypeSegments are present, with a legend', () => {
    const withWayType = makeTrack(WITH_ELEVATION, {
      wayTypeSegments: [
        [0, 1, 4], // sentier
        [1, 3, 2], // route
      ],
    });
    const fixture = setup(withWayType);
    expect(fixture.componentInstance.canColorByWayType()).toBe(true);

    fixture.componentInstance.colorMode.set('waytype');
    fixture.detectChanges();
    const legend = fixture.componentInstance.wayTypeLegend();
    expect(legend.map((l) => l.label)).toEqual(expect.arrayContaining(['Sentier', 'Route']));
  });

  it('does not offer waytype coloring when wayTypeSegments are absent', () => {
    const fixture = setup(makeTrack(WITH_ELEVATION));
    expect(fixture.componentInstance.canColorByWayType()).toBe(false);
  });
});
