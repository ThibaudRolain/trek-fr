import { TestBed } from '@angular/core/testing';
import { SavedTracksService } from './saved-tracks.service';
import type { TrackResponse } from './track.models';

const STORAGE_KEY = 'trek-fr:saved-tracks:v1';

const stubTrack: TrackResponse = {
  name: null,
  profile: 'foot',
  stats: { distanceMeters: 12000, elevationGainMeters: 100, elevationLossMeters: 100, estimatedDurationSeconds: 7200 },
  geojson: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} },
  bbox: null,
  proposedDestinationName: 'Montagne',
  destinationInfo: null,
  stages: null,
  warnings: null,
  seed: null,
  poisOnRoute: null,
  composition: null,
  variants: null,
};

describe('SavedTracksService', () => {
  let service: SavedTracksService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(SavedTracksService);
  });

  it('save ajoute une entree en tete de liste et persiste dans localStorage', () => {
    const entry = service.save(stubTrack, 'Ma trace');

    expect(service.tracks().length).toBe(1);
    expect(service.tracks()[0].name).toBe('Ma trace');
    expect(service.tracks()[0].id).toBe(entry.id);

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.length).toBe(1);
    expect(stored[0].name).toBe('Ma trace');
  });

  it('save insere les nouvelles entrees en tete (newest first)', () => {
    service.save(stubTrack, 'Premiere');
    service.save(stubTrack, 'Deuxieme');

    expect(service.tracks()[0].name).toBe('Deuxieme');
    expect(service.tracks()[1].name).toBe('Premiere');
  });

  it('save utilise proposedDestinationName quand le nom fourni est vide', () => {
    const entry = service.save(stubTrack, '  ');
    expect(entry.name).toBe('Montagne');
  });

  it('rename modifie le nom et persiste', () => {
    const entry = service.save(stubTrack, 'Ancien nom');

    service.rename(entry.id, 'Nouveau nom');

    expect(service.tracks()[0].name).toBe('Nouveau nom');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored[0].name).toBe('Nouveau nom');
  });

  it('rename ne modifie pas savedAt ni track', () => {
    const entry = service.save(stubTrack, 'Trace');
    const originalSavedAt = entry.savedAt;

    service.rename(entry.id, 'Renommee');

    const updated = service.tracks()[0];
    expect(updated.savedAt).toBe(originalSavedAt);
    expect(updated.track).toEqual(stubTrack);
  });

  it('rename avec nom vide ou espaces conserve le nom existant', () => {
    const entry = service.save(stubTrack, 'Nom intact');

    service.rename(entry.id, '   ');

    expect(service.tracks()[0].name).toBe('Nom intact');
  });

  it('rename avec un id inconnu est un no-op', () => {
    service.save(stubTrack, 'Trace');

    service.rename('id-inexistant', 'Nouveau');

    expect(service.tracks()[0].name).toBe('Trace');
  });

  it('remove supprime entree correspondante', () => {
    const a = service.save(stubTrack, 'A');
    service.save(stubTrack, 'B');

    service.remove(a.id);

    expect(service.tracks().length).toBe(1);
    expect(service.tracks()[0].name).toBe('B');
  });

  it('clear vide toutes les traces et persiste une liste vide', () => {
    service.save(stubTrack, 'A');
    service.save(stubTrack, 'B');

    service.clear();

    expect(service.tracks().length).toBe(0);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored).toEqual([]);
  });
});
