import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import type { TrackResponse } from './track.models';
import {
  SINGLE_TRACK_COLOR,
  cumulativeDistances,
  interpolate,
  lttb,
  stageColor,
  type SeriesPoint,
} from './track-geometry';
import { waytypeColor, waytypeLabel } from './waytype-constants';

/** Géométrie du viewBox SVG. Largeur arbitraire (l'axe X est un ratio), hauteur = px réels. */
const VIEW_W = 1000;
const VIEW_H = 140;
const PAD_Y = 8;
const PLOT_H = VIEW_H - 2 * PAD_Y;

/** Cible de points après downsampling LTTB (≈ largeur en px d'un grand écran). */
const RENDER_POINTS = 900;

type ColorMode = 'stage' | 'waytype';

interface ChartSeries {
  dist: number[];
  ele: number[];
  total: number;
  minE: number;
  maxE: number;
  sampled: SeriesPoint[];
}

interface StageRange {
  start: number;
  end: number;
  index: number;
}

interface LineSegment {
  color: string;
  d: string;
}

interface LegendEntry {
  color: string;
  label: string;
}

/**
 * Profil altimétrique interactif rendu en SVG (sans dépendance de charting).
 *
 * Optimisations : le chemin (aire + segments colorés) est un `computed` dérivé du seul `track()`,
 * donc le survol ne le reconstruit jamais ; downsampling LTTB pour les longs tracés ; survol en
 * O(log n) ; OnPush. Le survol est piloté par l'input `hoverDistanceMeters` (source unique côté
 * App) et émis via `hover` — la pleine résolution sert au mapping, le rendu utilise la version
 * downsamplée.
 */
@Component({
  selector: 'app-elevation-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (track(); as t) {
      <div
        class="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-slate-200 shadow-lg backdrop-blur"
      >
        <div class="mb-1 flex items-center justify-between gap-2">
          <div class="flex items-baseline gap-2">
            <h2 class="text-xs font-medium text-slate-100">Profil altimétrique</h2>
            @if (series(); as s) {
              <span class="text-[10px] text-slate-400">
                <span class="text-emerald-300">+{{ round(t.stats.elevationGainMeters) }}</span>
                /
                <span class="text-rose-300">−{{ round(t.stats.elevationLossMeters) }}</span>
                m
              </span>
            }
          </div>
          <div class="flex items-center gap-1.5">
            @if (canColorByWayType()) {
              <div class="flex overflow-hidden rounded border border-slate-700 text-[10px]">
                <button
                  type="button"
                  (click)="colorMode.set('stage')"
                  [class.bg-slate-700]="colorMode() === 'stage'"
                  class="px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                >Étape</button>
                <button
                  type="button"
                  (click)="colorMode.set('waytype')"
                  [class.bg-slate-700]="colorMode() === 'waytype'"
                  class="px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                >Type de voie</button>
              </div>
            }
            <button
              type="button"
              (click)="collapsed.set(!collapsed())"
              [title]="collapsed() ? 'Afficher' : 'Masquer'"
              class="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-slate-800"
            >{{ collapsed() ? '▴' : '▾' }}</button>
          </div>
        </div>

        @if (!collapsed()) {
          @if (series(); as s) {
            <div
              class="relative w-full select-none"
              [style.height.px]="viewH"
              (pointermove)="onPointerMove($event)"
              (pointerleave)="onPointerLeave()"
            >
              <svg
                class="absolute inset-0 h-full w-full"
                [attr.viewBox]="'0 0 ' + viewW + ' ' + viewH"
                preserveAspectRatio="none"
              >
                <path [attr.d]="areaPath()" fill="rgba(16,185,129,0.10)" stroke="none" />
                @for (seg of lineSegments(); track $index) {
                  <path
                    [attr.d]="seg.d"
                    [attr.stroke]="seg.color"
                    fill="none"
                    stroke-width="2"
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    vector-effect="non-scaling-stroke"
                  />
                }
                @if (guideX() !== null) {
                  <line
                    [attr.x1]="guideX()"
                    [attr.x2]="guideX()"
                    y1="0"
                    [attr.y2]="viewH"
                    stroke="#e2e8f0"
                    stroke-width="1"
                    stroke-dasharray="3 3"
                    vector-effect="non-scaling-stroke"
                  />
                }
              </svg>

              <!-- Repères altitude (HTML, non distordus par preserveAspectRatio=none) -->
              <span class="pointer-events-none absolute left-1 top-0.5 text-[9px] text-slate-500">
                {{ round(s.maxE) }} m
              </span>
              <span class="pointer-events-none absolute bottom-0.5 left-1 text-[9px] text-slate-500">
                {{ round(s.minE) }} m
              </span>
              <span class="pointer-events-none absolute bottom-0.5 right-1 text-[9px] text-slate-500">
                {{ km(s.total) }} km
              </span>

              <!-- Point + infobulle de survol -->
              @if (hoverPoint(); as hp) {
                <div
                  class="pointer-events-none absolute z-10 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-emerald-500"
                  [style.left.%]="hp.leftPct"
                  [style.top.px]="hp.topPx"
                ></div>
                <div
                  class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-100 shadow"
                  [style.left.%]="clampLabel(hp.leftPct)"
                  [style.top.px]="hp.topPx - 6"
                >{{ hp.label }}</div>
              }
            </div>

            @if (colorMode() === 'waytype' && wayTypeLegend().length > 0) {
              <div class="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                @for (l of wayTypeLegend(); track l.label) {
                  <span class="flex items-center gap-1 text-[9px] text-slate-400">
                    <span class="inline-block h-2 w-2 rounded-sm" [style.background-color]="l.color"></span>
                    {{ l.label }}
                  </span>
                }
              </div>
            }
          } @else {
            <p class="py-3 text-center text-[11px] text-slate-500">
              Profil altimétrique indisponible pour cette trace.
            </p>
          }
        }
      </div>
    }
  `,
})
export class ElevationChartComponent implements OnDestroy {
  readonly track = input<TrackResponse | null>(null);
  readonly hoverDistanceMeters = input<number | null>(null);
  readonly hover = output<number | null>();

  readonly colorMode = signal<ColorMode>('stage');
  readonly collapsed = signal(false);

  readonly viewW = VIEW_W;
  readonly viewH = VIEW_H;

  /** Série altimétrique pleine résolution + version downsamplée pour le rendu. null si pas d'altitude. */
  readonly series = computed<ChartSeries | null>(() => {
    const coords = this.track()?.geojson?.geometry?.coordinates ?? [];
    if (coords.length < 2) return null;

    const dist = cumulativeDistances(coords);
    const total = dist[dist.length - 1];
    if (!(total > 0)) return null;

    // Altitude par point ; ORS la renvoie en tout-ou-rien, mais on tolère des trous
    // (forward-fill, puis back-fill des points de tête sur la première altitude connue).
    const valid = (e: unknown): e is number => typeof e === 'number' && Number.isFinite(e);
    const firstEle = coords.find((c) => valid(c[2]))?.[2];
    if (!valid(firstEle)) return null;
    const ele = new Array<number>(coords.length);
    let last = firstEle;
    for (let i = 0; i < coords.length; i++) {
      const e = coords[i][2];
      last = valid(e) ? e : last;
      ele[i] = last;
    }

    let minE = Infinity;
    let maxE = -Infinity;
    for (const e of ele) {
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    }

    const pts: SeriesPoint[] = coords.map((_, i) => ({ x: dist[i], y: ele[i], i }));
    const sampled = lttb(pts, RENDER_POINTS);
    return { dist, ele, total, minE, maxE, sampled };
  });

  /** Bornes d'étape en distance, recalées sur la distance réelle de la géométrie. */
  private readonly stageRanges = computed<StageRange[] | null>(() => {
    const s = this.series();
    const stages = this.track()?.stages;
    if (!s || !stages || stages.length === 0) return null;
    let acc = 0;
    const raw = stages.map((st) => {
      const start = acc;
      acc += st.stats.distanceMeters;
      return { start, end: acc, index: st.index };
    });
    const scale = acc > 0 ? s.total / acc : 1;
    return raw.map((r) => ({ start: r.start * scale, end: r.end * scale, index: r.index }));
  });

  private readonly sortedWayTypeSegments = computed<number[][] | null>(() => {
    const segs = this.track()?.wayTypeSegments;
    if (!segs || segs.length === 0) return null;
    return [...segs].sort((a, b) => a[0] - b[0]);
  });

  readonly canColorByWayType = computed(() => this.sortedWayTypeSegments() !== null);

  /** Aire de remplissage unique sous la courbe (downsamplée). */
  readonly areaPath = computed<string>(() => {
    const s = this.series();
    if (!s || s.sampled.length === 0) return '';
    const pts = s.sampled;
    let d = `M ${this.sx(pts[0].x, s)} ${this.sy(pts[0].y, s)}`;
    for (let i = 1; i < pts.length; i++) d += ` L ${this.sx(pts[i].x, s)} ${this.sy(pts[i].y, s)}`;
    d += ` L ${this.sx(pts[pts.length - 1].x, s)} ${VIEW_H} L ${this.sx(pts[0].x, s)} ${VIEW_H} Z`;
    return d;
  });

  /** Ligne segmentée par couleur (étape ou type de voie). Reconstruite seulement si track/mode changent. */
  readonly lineSegments = computed<LineSegment[]>(() => {
    const s = this.series();
    if (!s || s.sampled.length === 0) return [];
    const mode = this.colorMode();
    const out: LineSegment[] = [];
    let curColor: string | null = null;
    let d = '';
    let prev: SeriesPoint | null = null;
    for (const p of s.sampled) {
      const color = this.colorAt(p, mode);
      const X = this.sx(p.x, s);
      const Y = this.sy(p.y, s);
      if (color !== curColor) {
        if (d) out.push({ color: curColor!, d });
        d = prev
          ? `M ${this.sx(prev.x, s)} ${this.sy(prev.y, s)} L ${X} ${Y}`
          : `M ${X} ${Y}`;
        curColor = color;
      } else {
        d += ` L ${X} ${Y}`;
      }
      prev = p;
    }
    if (d) out.push({ color: curColor!, d });
    return out;
  });

  readonly wayTypeLegend = computed<LegendEntry[]>(() => {
    const segs = this.sortedWayTypeSegments();
    if (!segs) return [];
    const seen = new Map<number, LegendEntry>();
    for (const seg of segs) {
      const typeId = seg[2];
      if (!seen.has(typeId)) {
        seen.set(typeId, { color: waytypeColor(typeId), label: waytypeLabel(typeId) });
      }
    }
    return [...seen.values()];
  });

  /** Fraction [0,1] de la position de survol le long de la trace, ou null. */
  private readonly hoverFrac = computed<number | null>(() => {
    const h = this.hoverDistanceMeters();
    const s = this.series();
    if (h == null || !s || s.total <= 0) return null;
    return Math.min(1, Math.max(0, h / s.total));
  });

  readonly guideX = computed<number | null>(() => {
    const f = this.hoverFrac();
    return f === null ? null : f * VIEW_W;
  });

  readonly hoverPoint = computed<{ leftPct: number; topPx: number; label: string } | null>(() => {
    const f = this.hoverFrac();
    const s = this.series();
    if (f === null || !s) return null;
    const target = f * s.total;
    const ele = interpolate(s.dist, s.ele, target) ?? s.minE;
    return {
      leftPct: f * 100,
      topPx: this.sy(ele, s),
      label: `${(target / 1000).toFixed(1)} km · ${Math.round(ele)} m`,
    };
  });

  // ---- rAF-throttled pointer tracking → émet une distance partagée ----
  private rafId = 0;
  private pendingFrac: number | null = null;

  onPointerMove(ev: PointerEvent): void {
    const el = ev.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    this.pendingFrac = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
    const raf = typeof requestAnimationFrame === 'function';
    if (!raf) {
      this.flushHover();
      return;
    }
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        this.flushHover();
      });
    }
  }

  onPointerLeave(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.pendingFrac = null;
    this.hover.emit(null);
  }

  ngOnDestroy(): void {
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
  }

  private flushHover(): void {
    const s = this.series();
    if (!s || this.pendingFrac === null) return;
    this.hover.emit(this.pendingFrac * s.total);
  }

  private colorAt(p: SeriesPoint, mode: ColorMode): string {
    if (mode === 'waytype') {
      const typeId = this.wayTypeAt(p.i);
      if (typeId !== null) return waytypeColor(typeId);
    }
    const ranges = this.stageRanges();
    if (ranges) {
      for (const r of ranges) {
        if (p.x <= r.end) return stageColor(r.index);
      }
      return stageColor(ranges[ranges.length - 1].index);
    }
    return SINGLE_TRACK_COLOR;
  }

  private wayTypeAt(i: number): number | null {
    const segs = this.sortedWayTypeSegments();
    if (!segs) return null;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const seg = segs[mid];
      if (i < seg[0]) hi = mid - 1;
      else if (i > seg[1]) lo = mid + 1;
      else return seg[2];
    }
    return null;
  }

  private sx(distM: number, s: ChartSeries): number {
    return (distM / s.total) * VIEW_W;
  }

  private sy(ele: number, s: ChartSeries): number {
    const range = s.maxE - s.minE || 1;
    return PAD_Y + (1 - (ele - s.minE) / range) * PLOT_H;
  }

  round(v: number): number {
    return Math.round(v);
  }

  km(meters: number): string {
    return (meters / 1000).toFixed(1);
  }

  /** Garde l'infobulle dans le cadre (évite le débordement aux extrémités). */
  clampLabel(leftPct: number): number {
    return Math.min(92, Math.max(8, leftPct));
  }
}
