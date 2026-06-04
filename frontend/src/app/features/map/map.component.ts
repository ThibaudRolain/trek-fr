import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import {
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  Marker,
  ScaleControl,
  StyleSpecification,
} from 'maplibre-gl';
import type { FeatureCollection, Feature, LineString, Point, Position } from 'geojson';
import type { LatLon, PoiOnRoute, StageDto, TrackResponse } from '../tracks/track.models';
import { cumulativeDistances, pointAtDistance } from '../tracks/track-geometry';
import { LocationSearchComponent, type LocationSelection } from './location-search.component';

const IGN_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    ign: {
      type: 'raster',
      tiles: [
        'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      ],
      tileSize: 256,
      attribution:
        '<a href="https://www.ign.fr/" target="_blank">IGN-F/Géoportail</a>',
    },
  },
  layers: [
    {
      id: 'ign-layer',
      type: 'raster',
      source: 'ign',
    },
  ],
};

const TRACK_SOURCE_ID = 'track';
const TRACK_LAYER_ID = 'track-line';
const STAGES_SOURCE_ID = 'stages';
const STAGES_LAYER_ID = 'stages-line';
const STAGE_ENDS_SOURCE_ID = 'stage-ends';
const STAGE_ENDS_CIRCLE_LAYER_ID = 'stage-ends-circle';
const STAGE_ENDS_LABEL_LAYER_ID = 'stage-ends-label';
const POIS_SOURCE_ID = 'pois';
const POIS_CIRCLE_LAYER_ID = 'pois-circle';
const POIS_LABEL_LAYER_ID = 'pois-label';
const HOVER_SOURCE_ID = 'hover-point';
const HOVER_LAYER_ID = 'hover-point-circle';

/** Au-delà de ce rayon (px) entre le curseur et la trace, on n'émet pas de survol. */
const HOVER_PIXEL_THRESHOLD = 40;

const STAGE_COLOR_EXPR = [
  'match',
  ['%', ['get', 'stageIndex'], 2],
  1, '#10b981',
  '#0ea5e9',
] as const;

@Component({
  selector: 'app-map',
  standalone: true,
  imports: [LocationSearchComponent],
  template: `
    <div #mapContainer style="position:absolute; inset:0;"></div>
    <div
      style="position:absolute; top:1rem; left:50%; transform:translateX(-50%); z-index:20; width:20rem; max-width:calc(100% - 2rem);"
    >
      <app-location-search
        (locationSelected)="onLocationSelected($event)"
      ></app-location-search>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        position: absolute;
        inset: 0;
      }
    `,
  ],
})
export class MapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true })
  private readonly container!: ElementRef<HTMLDivElement>;

  readonly track = input<TrackResponse | null>(null);
  readonly startPoint = input<LatLon | null>(null);
  readonly endPoint = input<LatLon | null>(null);
  readonly focusBbox = input<[number, number, number, number] | null>(null);
  /** Distance-depuis-le-départ (m) du point survolé sur le graphe → marqueur sur la carte. */
  readonly hoverDistanceMeters = input<number | null>(null);
  readonly mapClick = output<LatLon>();
  readonly poiClicked = output<PoiOnRoute>();
  /** Distance-depuis-le-départ (m) quand le curseur longe la trace, ou null. */
  readonly trackHover = output<number | null>();

  private map?: MapLibreMap;
  private startMarker?: Marker;
  private endMarker?: Marker;
  private readonly ready = signal(false);
  private readonly poiLookup = new Map<string, PoiOnRoute>();
  private hoverRafId = 0;

  /** Coordonnées de la trace + distances cumulées, mémoïsées (survol O(log n) côté distance). */
  private readonly trackGeometry = computed<{ coords: Position[]; cum: number[] } | null>(() => {
    const coords = this.track()?.geojson?.geometry?.coordinates ?? [];
    if (coords.length < 2) return null;
    return { coords, cum: cumulativeDistances(coords) };
  });

  private readonly proposedEndFromTrack = computed<LatLon | null>(() => {
    const t = this.track();
    if (!t?.proposedDestinationName) return null;
    const coords = t.geojson.geometry.coordinates;
    if (coords.length === 0) return null;
    const last = coords[coords.length - 1];
    return { lat: last[1], lon: last[0] };
  });

  constructor() {
    effect(() => {
      const t = this.track();
      if (!this.ready() || !this.map) return;
      this.renderTrack(t);
    });
    effect(() => {
      const p = this.startPoint();
      if (!this.map) return;
      this.startMarker = this.renderMarker(this.startMarker, p, '#f59e0b');
    });
    effect(() => {
      const explicit = this.endPoint();
      const proposed = this.proposedEndFromTrack();
      if (!this.map) return;
      this.endMarker = this.renderMarker(this.endMarker, explicit ?? proposed, '#ef4444');
    });
    effect(() => {
      const h = this.hoverDistanceMeters();
      const geo = this.trackGeometry();
      if (!this.ready() || !this.map) return;
      this.renderHoverPoint(h, geo);
    });
    effect(() => {
      const bbox = this.focusBbox();
      if (!this.ready() || !this.map || !bbox) return;
      const [minLon, minLat, maxLon, maxLat] = bbox;
      this.map.fitBounds(
        [[minLon, minLat], [maxLon, maxLat]] as LngLatBoundsLike,
        { padding: 80, duration: 600 },
      );
    });
  }

  ngAfterViewInit(): void {
    this.map = new MapLibreMap({
      container: this.container.nativeElement,
      style: IGN_STYLE,
      center: [2.5, 46.5],
      zoom: 5.5,
      attributionControl: { compact: true },
    });
    this.map.addControl(
      new ScaleControl({ maxWidth: 120, unit: 'metric' }),
      'bottom-left',
    );
    this.map.on('load', () => {
      this.ready.set(true);
      this.map?.resize();
    });
    this.map.on('click', (e) => {
      const poiFeatures = this.map?.queryRenderedFeatures(e.point, {
        layers: [POIS_CIRCLE_LAYER_ID, POIS_LABEL_LAYER_ID],
      });
      if (poiFeatures && poiFeatures.length > 0) return;
      this.mapClick.emit({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    this.map.on('mousemove', (e) => this.onMapMouseMove(e.lngLat, e.point));
    this.map.on('mouseout', () => this.trackHover.emit(null));
    this.map.getCanvas().style.cursor = 'crosshair';
    requestAnimationFrame(() => this.map?.resize());
    setTimeout(() => this.map?.resize(), 100);
  }

  ngOnDestroy(): void {
    if (this.hoverRafId !== 0) cancelAnimationFrame(this.hoverRafId);
    this.startMarker?.remove();
    this.endMarker?.remove();
    this.map?.remove();
    this.map = undefined;
  }

  /**
   * Survol carte→graphe : trouve le point de trace le plus proche du curseur ; n'émet la distance
   * que si le curseur longe réellement la trace (seuil en pixels). rAF-throttlé : au plus une
   * émission par frame, jamais de reconstruction de couche.
   */
  private onMapMouseMove(lngLat: { lng: number; lat: number }, point: { x: number; y: number }): void {
    const geo = this.trackGeometry();
    if (!geo) {
      this.trackHover.emit(null);
      return;
    }
    if (this.hoverRafId !== 0) return; // une frame déjà programmée
    this.hoverRafId = requestAnimationFrame(() => {
      this.hoverRafId = 0;
      const map = this.map;
      if (!map) return;
      const { coords, cum } = geo;
      let bestI = 0;
      let bestD = Infinity;
      for (let i = 0; i < coords.length; i++) {
        const dLon = coords[i][0] - lngLat.lng;
        const dLat = coords[i][1] - lngLat.lat;
        const d = dLon * dLon + dLat * dLat; // degrés² : suffisant pour le plus proche
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      const projected = map.project([coords[bestI][0], coords[bestI][1]]);
      const px = projected.x - point.x;
      const py = projected.y - point.y;
      if (Math.hypot(px, py) > HOVER_PIXEL_THRESHOLD) {
        this.trackHover.emit(null);
        return;
      }
      this.trackHover.emit(cum[bestI]);
    });
  }

  /** Marqueur de survol : un seul Point dans une source dédiée, jamais la couche de trace. */
  private renderHoverPoint(
    distanceMeters: number | null,
    geo: { coords: Position[]; cum: number[] } | null,
  ): void {
    const map = this.map!;
    const pt = distanceMeters != null && geo
      ? pointAtDistance(geo.coords, geo.cum, distanceMeters)
      : null;

    if (!pt) {
      const src = map.getSource(HOVER_SOURCE_ID) as GeoJSONSource | undefined;
      if (src) src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const fc: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [pt.lon, pt.lat] },
          properties: {},
        },
      ],
    };

    const existing = map.getSource(HOVER_SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(fc);
      return;
    }
    map.addSource(HOVER_SOURCE_ID, { type: 'geojson', data: fc });
    map.addLayer({
      id: HOVER_LAYER_ID,
      type: 'circle',
      source: HOVER_SOURCE_ID,
      paint: {
        'circle-radius': 6,
        'circle-color': '#ffffff',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#10b981',
      },
    });
  }

  /** Recherche de lieu (Nominatim) : recentre la carte sur le résultat sélectionné. */
  onLocationSelected(sel: LocationSelection): void {
    const map = this.map;
    if (!map) return;
    if (sel.bbox) {
      const [minLon, minLat, maxLon, maxLat] = sel.bbox;
      map.fitBounds(
        [[minLon, minLat], [maxLon, maxLat]] as LngLatBoundsLike,
        { padding: 80, duration: 800 },
      );
    } else {
      map.flyTo({ center: [sel.center.lon, sel.center.lat], zoom: 13, duration: 800 });
    }
  }

  private renderTrack(track: TrackResponse | null): void {
    if (!track) {
      this.removeSingleTrackLayer();
      this.removeStageLayers();
      this.removePoisLayers();
      return;
    }

    if (track.stages && track.stages.length > 0) {
      this.removeSingleTrackLayer();
      this.renderStages(track.stages);
    } else {
      this.removeStageLayers();
      this.renderSingleTrack(track.geojson);
    }

    this.renderPois(track.poisOnRoute ?? []);

    if (track.bbox) {
      const [minLon, minLat, maxLon, maxLat] = track.bbox;
      this.map!.fitBounds(
        [[minLon, minLat], [maxLon, maxLat]] as LngLatBoundsLike,
        { padding: 60, duration: 600 },
      );
    }
  }

  private renderSingleTrack(geojson: Feature<LineString>): void {
    const map = this.map!;
    const existing = map.getSource(TRACK_SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geojson);
      return;
    }
    map.addSource(TRACK_SOURCE_ID, { type: 'geojson', data: geojson });
    map.addLayer({
      id: TRACK_LAYER_ID,
      type: 'line',
      source: TRACK_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#10b981',
        'line-width': 4,
        'line-opacity': 0.9,
      },
    });
  }

  private renderStages(stages: readonly StageDto[]): void {
    const map = this.map!;

    const lineFC: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: stages.map((s) => ({
        type: 'Feature',
        geometry: s.geojson.geometry,
        properties: { stageIndex: s.index },
      })),
    };

    const existingLines = map.getSource(STAGES_SOURCE_ID) as GeoJSONSource | undefined;
    if (existingLines) {
      existingLines.setData(lineFC);
    } else {
      map.addSource(STAGES_SOURCE_ID, { type: 'geojson', data: lineFC });
      map.addLayer({
        id: STAGES_LAYER_ID,
        type: 'line',
        source: STAGES_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': STAGE_COLOR_EXPR as unknown as string,
          'line-width': 4,
          'line-opacity': 0.9,
        },
      });
    }

    // Intermediate sleep spots only — the final Arrival is already marked by the red end marker.
    const endsFC: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: stages
        .filter((s) => s.endSleepSpot.kind !== 'arrival')
        .map<Feature<Point>>((s) => ({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [s.endSleepSpot.longitude, s.endSleepSpot.latitude],
          },
          properties: { stageIndex: s.index, label: String(s.index) },
        })),
    };

    const existingEnds = map.getSource(STAGE_ENDS_SOURCE_ID) as GeoJSONSource | undefined;
    if (existingEnds) {
      existingEnds.setData(endsFC);
    } else {
      map.addSource(STAGE_ENDS_SOURCE_ID, { type: 'geojson', data: endsFC });
      map.addLayer({
        id: STAGE_ENDS_CIRCLE_LAYER_ID,
        type: 'circle',
        source: STAGE_ENDS_SOURCE_ID,
        paint: {
          'circle-radius': 10,
          'circle-color': STAGE_COLOR_EXPR as unknown as string,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0f172a',
        },
      });
      map.addLayer({
        id: STAGE_ENDS_LABEL_LAYER_ID,
        type: 'symbol',
        source: STAGE_ENDS_SOURCE_ID,
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 11,
          'text-font': ['Noto Sans Bold'],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#0f172a',
        },
      });
    }
  }

  private renderPois(pois: PoiOnRoute[]): void {
    const map = this.map!;

    this.poiLookup.clear();
    pois.forEach(p => this.poiLookup.set(p.id ?? `${p.latitude},${p.longitude}`, p));

    const fc: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: pois.map((p) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [p.longitude, p.latitude] },
        properties: {
          id: p.id ?? `${p.latitude},${p.longitude}`,
          category: p.category ?? 'cultural',
          label: p.name ?? p.communeName ?? '',
        },
      })),
    };

    const existing = map.getSource(POIS_SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(fc);
      return;
    }

    map.addSource(POIS_SOURCE_ID, { type: 'geojson', data: fc });
    map.addLayer({
      id: POIS_CIRCLE_LAYER_ID,
      type: 'circle',
      source: POIS_SOURCE_ID,
      paint: {
        'circle-radius': 9,
        'circle-color': [
          'match', ['get', 'category'],
          'cultural',  '#f59e0b',
          'natural',   '#22c55e',
          'viewpoint', '#3b82f6',
          'shelter',   '#6b7280',
          '#f59e0b',
        ],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#0f172a',
        'circle-opacity': 0.9,
      },
    });
    const handlePoiClick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      const id = e.features?.[0]?.properties?.['id'] as string | undefined;
      if (!id) return;
      const poi = this.poiLookup.get(id);
      if (poi) this.poiClicked.emit(poi);
    };
    map.on('click', POIS_CIRCLE_LAYER_ID, handlePoiClick);

    map.on('mouseenter', POIS_CIRCLE_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', POIS_CIRCLE_LAYER_ID, () => { map.getCanvas().style.cursor = 'crosshair'; });
  }

  private removePoisLayers(): void {
    const map = this.map!;
    if (map.getLayer(POIS_LABEL_LAYER_ID)) map.removeLayer(POIS_LABEL_LAYER_ID);
    if (map.getLayer(POIS_CIRCLE_LAYER_ID)) map.removeLayer(POIS_CIRCLE_LAYER_ID);
    if (map.getSource(POIS_SOURCE_ID)) map.removeSource(POIS_SOURCE_ID);
  }

  private removeSingleTrackLayer(): void {
    const map = this.map!;
    if (map.getLayer(TRACK_LAYER_ID)) map.removeLayer(TRACK_LAYER_ID);
    if (map.getSource(TRACK_SOURCE_ID)) map.removeSource(TRACK_SOURCE_ID);
  }

  private removeStageLayers(): void {
    const map = this.map!;
    if (map.getLayer(STAGE_ENDS_LABEL_LAYER_ID)) map.removeLayer(STAGE_ENDS_LABEL_LAYER_ID);
    if (map.getLayer(STAGE_ENDS_CIRCLE_LAYER_ID)) map.removeLayer(STAGE_ENDS_CIRCLE_LAYER_ID);
    if (map.getSource(STAGE_ENDS_SOURCE_ID)) map.removeSource(STAGE_ENDS_SOURCE_ID);
    if (map.getLayer(STAGES_LAYER_ID)) map.removeLayer(STAGES_LAYER_ID);
    if (map.getSource(STAGES_SOURCE_ID)) map.removeSource(STAGES_SOURCE_ID);
  }

  private renderMarker(
    marker: Marker | undefined,
    point: LatLon | null,
    color: string,
  ): Marker | undefined {
    if (!point) {
      marker?.remove();
      return undefined;
    }
    if (marker) {
      marker.setLngLat([point.lon, point.lat]);
      return marker;
    }
    return new Marker({ color }).setLngLat([point.lon, point.lat]).addTo(this.map!);
  }
}
