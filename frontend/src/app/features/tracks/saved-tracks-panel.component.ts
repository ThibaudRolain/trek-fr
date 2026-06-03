import { Component, inject, output, signal, ElementRef, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SavedTracksService, SavedTrack } from './saved-tracks.service';
import type { TrackResponse } from './track.models';

@Component({
  selector: 'app-saved-tracks-panel',
  standalone: true,
  imports: [DatePipe],
  template: `
    @if (service.tracks().length > 0) {
      <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-sm text-slate-200 backdrop-blur">
        <div class="mb-2 flex items-baseline justify-between">
          <h2 class="font-medium text-slate-100">Mes traces sauvées</h2>
          <div class="flex items-baseline gap-3">
            <span class="text-xs text-slate-500">{{ service.tracks().length }}</span>
            <button
              type="button"
              (click)="confirmClearOpen.set(true)"
              class="text-xs text-slate-500 hover:text-rose-400"
              aria-label="Tout effacer"
            >
              Tout effacer
            </button>
          </div>
        </div>
        <ul class="flex flex-col gap-1 text-xs">
          @for (t of service.tracks(); track t.id) {
            <li class="flex items-center justify-between rounded border border-slate-800 bg-slate-900/60 px-2 py-1">
              @if (editingId() === t.id) {
                <input
                  #renameInput
                  type="text"
                  [value]="draftName()"
                  (input)="draftName.set($any($event.target).value)"
                  (keydown.enter)="confirmRename(t)"
                  (keydown.escape)="cancelRename()"
                  class="flex-1 rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-xs text-slate-100 outline-none focus:border-emerald-500"
                  aria-label="Nouveau nom de la trace"
                />
                <button
                  type="button"
                  (click)="confirmRename(t)"
                  class="ml-1 text-slate-400 hover:text-emerald-400"
                  aria-label="Confirmer le renommage"
                >
                  ✓
                </button>
                <button
                  type="button"
                  (click)="cancelRename()"
                  class="ml-1 text-slate-500 hover:text-slate-300"
                  aria-label="Annuler le renommage"
                >
                  ✕
                </button>
              } @else {
                <button
                  type="button"
                  (click)="load(t)"
                  class="flex-1 truncate text-left text-slate-100 hover:text-emerald-400"
                  [title]="t.name + ' — ' + (t.savedAt | date: 'dd/MM/yyyy HH:mm')"
                >
                  {{ t.name }}
                  <span class="text-slate-500">· {{ distanceKm(t) }} km</span>
                </button>
                <button
                  type="button"
                  (click)="startRename(t)"
                  class="ml-2 text-slate-500 hover:text-slate-300"
                  [attr.aria-label]="'Renommer ' + t.name"
                >
                  ✎
                </button>
                <button
                  type="button"
                  (click)="remove(t)"
                  class="ml-1 text-slate-500 hover:text-rose-400"
                  [attr.aria-label]="'Supprimer ' + t.name"
                >
                  ×
                </button>
              }
            </li>
          }
        </ul>
      </div>
    }

    @if (confirmClearOpen()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
        (click)="confirmClearOpen.set(false)"
        (keydown.escape)="confirmClearOpen.set(false)"
        role="presentation"
      >
        <div
          class="w-80 max-w-[90vw] rounded-lg border border-slate-700 bg-slate-900 p-5 shadow-xl"
          role="dialog"
          aria-modal="true"
          aria-label="Tout effacer"
          (click)="$event.stopPropagation()"
        >
          <h3 class="mb-1 font-medium text-slate-100">Tout effacer ?</h3>
          <p class="mb-4 text-xs text-slate-400">
            Supprimer les {{ service.tracks().length }} traces sauvegardées. Cette action est irréversible.
          </p>
          <div class="flex justify-end gap-2">
            <button
              type="button"
              (click)="confirmClearOpen.set(false)"
              class="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200"
              aria-label="Annuler"
            >
              Annuler
            </button>
            <button
              type="button"
              (click)="confirmClear()"
              class="rounded border border-rose-700 bg-rose-950 px-3 py-1.5 text-xs text-rose-300 hover:border-rose-500 hover:text-rose-200"
              aria-label="Confirmer la suppression de toutes les traces"
            >
              Tout effacer
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class SavedTracksPanelComponent {
  readonly service = inject(SavedTracksService);
  readonly loadTrack = output<TrackResponse>();

  readonly editingId = signal<string | null>(null);
  readonly draftName = signal<string>('');
  readonly confirmClearOpen = signal(false);

  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  load(saved: SavedTrack): void {
    this.loadTrack.emit(saved.track);
  }

  remove(saved: SavedTrack): void {
    this.service.remove(saved.id);
  }

  startRename(saved: SavedTrack): void {
    this.draftName.set(saved.name);
    this.editingId.set(saved.id);
    // Autofocus after Angular renders the input
    setTimeout(() => this.renameInput()?.nativeElement.focus(), 0);
  }

  confirmRename(saved: SavedTrack): void {
    this.service.rename(saved.id, this.draftName());
    this.editingId.set(null);
  }

  cancelRename(): void {
    this.editingId.set(null);
  }

  confirmClear(): void {
    this.service.clear();
    this.confirmClearOpen.set(false);
  }

  distanceKm(saved: SavedTrack): string {
    return (saved.track.stats.distanceMeters / 1000).toFixed(1);
  }
}
