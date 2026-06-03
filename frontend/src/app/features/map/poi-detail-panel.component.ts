import { Component, effect, input, output, signal } from '@angular/core';
import type { PoiOnRoute } from '../tracks/track.models';

const CATEGORY_LABELS: Record<string, string> = {
  cultural:  'Culturel',
  natural:   'Naturel',
  viewpoint: 'Point de vue',
  shelter:   'Abri',
};

const CATEGORY_COLORS: Record<string, string> = {
  cultural:  '#f59e0b',
  natural:   '#22c55e',
  viewpoint: '#3b82f6',
  shelter:   '#6b7280',
};

async function fetchWikidataImage(wikidataId: string): Promise<string | null> {
  const url = `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${wikidataId}&property=P18&format=json&origin=*`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = await resp.json();
  const filename = data?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  if (!filename || typeof filename !== 'string') return null;
  const encoded = encodeURIComponent(filename.replace(/ /g, '_'));
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encoded}?width=600`;
}

async function fetchWikipediaSummary(title: string): Promise<{ photo: string | null; description: string | null; found: boolean }> {
  const url = `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const resp = await fetch(url);
  if (!resp.ok) return { photo: null, description: null, found: false };
  const data = await resp.json();
  return {
    photo: data?.thumbnail?.source ?? null,
    description: data?.extract ?? null,
    found: true,
  };
}

@Component({
  selector: 'app-poi-detail-panel',
  standalone: true,
  template: `
    @if (poi(); as p) {
      <!-- Backdrop -->
      <div
        class="fixed inset-0 z-20 bg-black/30"
        (click)="closed.emit()"
      ></div>

      <!-- Side panel -->
      <aside
        class="fixed right-0 top-0 z-30 flex h-full w-80 flex-col bg-slate-950 shadow-2xl ring-1 ring-slate-800"
        style="animation: slideIn 0.22s ease-out both;"
      >
        <!-- Photo -->
        @if (photoUrl(); as url) {
          <div class="relative h-40 w-full flex-shrink-0 overflow-hidden">
            <img [src]="url" [alt]="displayName(p)" class="h-full w-full object-cover">
            <div class="absolute inset-0 bg-gradient-to-b from-transparent to-slate-950/60"></div>
          </div>
        }

        <div class="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          <!-- Header row: name + close -->
          <div class="mb-3 flex items-start justify-between gap-2">
            <h2 class="text-base font-semibold leading-snug text-slate-100">
              {{ displayName(p) }}
            </h2>
            <button
              type="button"
              (click)="closed.emit()"
              class="flex-shrink-0 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              aria-label="Fermer"
            >&#x2715;</button>
          </div>

          <!-- Category badge -->
          <div class="mb-3">
            <span
              class="inline-block rounded px-2 py-0.5 text-xs font-medium text-white"
              [style.background-color]="categoryColor(p.category ?? 'cultural')"
            >
              {{ categoryLabel(p.category ?? 'cultural') }}
            </span>
          </div>

          <!-- Description -->
          @if (description(); as desc) {
            <p class="mb-3 text-sm leading-relaxed text-slate-300">{{ desc }}</p>
          }

          <!-- Wikipedia link -->
          @if (resolvedWikiTitle(); as title) {
            <a
              [href]="'https://fr.wikipedia.org/wiki/' + encodeTitle(title)"
              target="_blank"
              rel="noopener"
              class="mt-auto inline-flex items-center gap-1 text-sm text-sky-400 hover:text-sky-300"
            >
              Voir sur Wikipedia
              <span class="text-xs">&#x2192;</span>
            </a>
          }
        </div>
      </aside>
    }
  `,
  styles: [`
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to   { transform: translateX(0);    opacity: 1; }
    }
  `],
})
export class PoiDetailPanelComponent {
  readonly poi = input<PoiOnRoute | null>(null);
  readonly closed = output<void>();

  readonly photoUrl = signal<string | null>(null);
  readonly description = signal<string | null>(null);
  readonly resolvedWikiTitle = signal<string | null>(null);

  constructor() {
    effect(() => {
      const p = this.poi();
      this.photoUrl.set(null);
      this.description.set(p?.description ?? null);
      this.resolvedWikiTitle.set(p?.wikipediaTitle ?? null);
      if (!p) return;

      (async () => {
        // Lance les fetches disponibles en parallèle.
        const tasks: Promise<unknown>[] = [];

        const wikidataTask = p.wikidataId
          ? fetchWikidataImage(p.wikidataId).catch(() => null)
          : Promise.resolve(null);

        const wikiTitleTask = p.wikipediaTitle
          ? fetchWikipediaSummary(p.wikipediaTitle).catch(() => ({ photo: null, description: null, found: false }))
          : Promise.resolve(null);

        const name = p.name ?? p.communeName ?? '';
        const wikiNameTask = (!p.wikipediaTitle && name)
          ? fetchWikipediaSummary(name).catch(() => ({ photo: null, description: null, found: false }))
          : Promise.resolve(null);

        tasks.push(wikidataTask, wikiTitleTask, wikiNameTask);
        const [wikidataPhoto, wikiTitleResult, wikiNameResult] = await Promise.all(tasks) as [
          string | null,
          { photo: string | null; description: string | null; found: boolean } | null,
          { photo: string | null; description: string | null; found: boolean } | null,
        ];

        // Cascade : Wikidata P18 > Wikipedia titre > Wikipedia nom.
        const photo = wikidataPhoto
          ?? wikiTitleResult?.photo
          ?? (wikiNameResult?.found ? wikiNameResult.photo : null);

        const desc = p.description
          ?? wikiTitleResult?.description
          ?? (wikiNameResult?.found ? wikiNameResult.description : null);

        const wikiTitle = p.wikipediaTitle
          ?? (wikiNameResult?.found && wikiNameResult.photo ? name : null);

        this.photoUrl.set(photo);
        this.description.set(desc);
        this.resolvedWikiTitle.set(wikiTitle);
      })();
    });
  }

  displayName(p: PoiOnRoute): string {
    return p.name ?? p.communeName ?? '';
  }

  categoryLabel(cat: string): string {
    return CATEGORY_LABELS[cat] ?? cat;
  }

  categoryColor(cat: string): string {
    return CATEGORY_COLORS[cat] ?? '#f59e0b';
  }

  encodeTitle(title: string): string {
    return encodeURIComponent(title);
  }
}
