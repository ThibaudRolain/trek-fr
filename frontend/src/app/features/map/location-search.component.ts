import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import type { LatLon } from '../tracks/track.models';

export interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  /** bounding box: [south, north, west, east] */
  boundingbox: [string, string, string, string];
  type: string;
  importance: number;
}

export interface LocationSelection {
  center: LatLon;
  /** Nominatim bbox as [minLon, minLat, maxLon, maxLat] — for fitBounds. */
  bbox: [number, number, number, number] | null;
  label: string;
}

@Component({
  selector: 'app-location-search',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="relative" #wrapper>
      <div class="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 px-2 py-1.5 shadow backdrop-blur focus-within:border-slate-500">
        <!-- magnifier icon -->
        <svg class="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="8.5" cy="8.5" r="5.5"/>
          <line x1="13" y1="13" x2="18" y2="18"/>
        </svg>
        <input
          #searchInput
          type="search"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          placeholder="Rechercher un lieu…"
          [(ngModel)]="query"
          (ngModelChange)="onQueryChange($event)"
          (keydown.enter)="onEnter()"
          (keydown.escape)="close()"
          (focus)="onFocus()"
          class="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none"
        />
        @if (loading()) {
          <span class="ml-1 shrink-0 text-xs text-slate-500">…</span>
        }
        @if (query.length > 0) {
          <button
            type="button"
            (click)="clear()"
            class="ml-1 shrink-0 text-slate-500 hover:text-slate-300"
            aria-label="Effacer"
          >
            <svg class="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor">
              <path d="M4.293 4.293a1 1 0 011.414 0L8 6.586l2.293-2.293a1 1 0 111.414 1.414L9.414 8l2.293 2.293a1 1 0 01-1.414 1.414L8 9.414l-2.293 2.293a1 1 0 01-1.414-1.414L6.586 8 4.293 5.707a1 1 0 010-1.414z"/>
            </svg>
          </button>
        }
      </div>

      @if (open() && results().length > 0) {
        <ul
          class="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950/95 py-1 shadow-xl backdrop-blur"
          role="listbox"
        >
          @for (r of results(); track r.place_id; let i = $index) {
            <li
              role="option"
              [attr.aria-selected]="i === activeIndex()"
              (mousedown)="select(r)"
              (mouseover)="activeIndex.set(i)"
              class="cursor-pointer px-3 py-2 text-sm hover:bg-slate-800"
              [class.bg-slate-800]="i === activeIndex()"
            >
              <span class="block truncate text-slate-100">{{ primaryLabel(r) }}</span>
              <span class="block truncate text-xs text-slate-400">{{ secondaryLabel(r) }}</span>
            </li>
          }
        </ul>
      }

      @if (open() && !loading() && results().length === 0 && hasSearched()) {
        <div class="absolute left-0 right-0 top-full z-50 mt-1 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs text-slate-400 shadow-xl backdrop-blur">
          Aucun résultat
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
    `,
  ],
})
export class LocationSearchComponent implements OnDestroy {
  private readonly http = inject(HttpClient);

  readonly locationSelected = output<LocationSelection>();

  query = '';
  readonly results = signal<NominatimResult[]>([]);
  readonly loading = signal(false);
  readonly open = signal(false);
  readonly activeIndex = signal(-1);
  readonly hasSearched = signal(false);

  @ViewChild('wrapper') private readonly wrapperRef!: ElementRef<HTMLElement>;

  private readonly destroy$ = new Subject<void>();
  private readonly query$ = new Subject<string>();

  constructor() {
    this.query$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((q) => {
          const trimmed = q.trim();
          if (trimmed.length < 2) {
            this.results.set([]);
            this.loading.set(false);
            this.hasSearched.set(false);
            return of([] as NominatimResult[]);
          }
          this.loading.set(true);
          this.hasSearched.set(false);
          const url =
            `https://nominatim.openstreetmap.org/search` +
            `?q=${encodeURIComponent(trimmed)}` +
            `&format=json&limit=6&addressdetails=0` +
            `&accept-language=fr`;
          return this.http.get<NominatimResult[]>(url);
        }),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.hasSearched.set(true);
          this.results.set(res);
          this.activeIndex.set(res.length > 0 ? 0 : -1);
          this.open.set(true);
        },
        error: () => {
          this.loading.set(false);
          this.hasSearched.set(true);
          this.results.set([]);
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onQueryChange(val: string): void {
    this.query = val;
    if (val.trim().length < 2) {
      this.results.set([]);
      this.open.set(false);
      this.hasSearched.set(false);
      return;
    }
    this.query$.next(val);
  }

  onFocus(): void {
    if (this.results().length > 0) {
      this.open.set(true);
    }
  }

  onEnter(): void {
    const idx = this.activeIndex();
    const list = this.results();
    if (idx >= 0 && idx < list.length) {
      this.select(list[idx]);
    } else if (list.length > 0) {
      this.select(list[0]);
    } else {
      // Nothing loaded yet — flush the debounce immediately.
      this.query$.next(this.query);
    }
  }

  select(r: NominatimResult): void {
    const lat = parseFloat(r.lat);
    const lon = parseFloat(r.lon);
    const [south, north, west, east] = r.boundingbox.map(Number);
    const span = Math.max(north - south, east - west);
    // For very small spans (single point / building), fall back to a plain flyTo without bbox.
    const bbox: [number, number, number, number] | null =
      span > 0.005 ? [west, south, east, north] : null;

    this.locationSelected.emit({
      center: { lat, lon },
      bbox,
      label: r.display_name,
    });

    this.query = this.primaryLabel(r);
    this.close();
  }

  clear(): void {
    this.query = '';
    this.results.set([]);
    this.open.set(false);
    this.hasSearched.set(false);
  }

  close(): void {
    this.open.set(false);
  }

  /** Split display_name into the first segment (place name) and the rest (hierarchy). */
  primaryLabel(r: NominatimResult): string {
    return r.display_name.split(',')[0].trim();
  }

  secondaryLabel(r: NominatimResult): string {
    const parts = r.display_name.split(',');
    return parts.slice(1).join(',').trim();
  }

  /** Close dropdown when clicking outside the component. */
  @HostListener('document:mousedown', ['$event'])
  onDocumentMousedown(event: MouseEvent): void {
    const target = event.target as Node;
    if (this.wrapperRef && !this.wrapperRef.nativeElement.contains(target)) {
      this.close();
    }
  }

  /** Arrow-key navigation inside the dropdown. */
  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    const list = this.results();
    if (!this.open() || list.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.set((this.activeIndex() + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.set((this.activeIndex() - 1 + list.length) % list.length);
    }
  }
}
