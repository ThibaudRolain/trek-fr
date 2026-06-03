import { TestBed } from '@angular/core/testing';
import { TrackStatsPanelComponent } from './track-stats-panel.component';
import { SavedTracksService } from './saved-tracks.service';
import type { TrackResponse } from './track.models';

const sampleTrack: TrackResponse = {
  name: 'Sample',
  profile: 'foot',
  stats: {
    distanceMeters: 15_240,
    elevationGainMeters: 612.7,
    elevationLossMeters: 601.2,
    estimatedDurationSeconds: 3 * 3600 + 45 * 60,
  },
  geojson: {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [] },
    properties: {},
  },
  bbox: null,
  proposedDestinationName: null,
  destinationInfo: null,
  stages: null,
  warnings: null,
  seed: null,
  poisOnRoute: null,
  composition: null,
  variants: null,
};

describe('TrackStatsPanelComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TrackStatsPanelComponent],
    }).compileComponents();
  });

  it('renders nothing when no track is provided', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('dl')).toBeNull();
  });

  it('formats distance, elevation and duration from track stats', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    fixture.componentRef.setInput('track', sampleTrack);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('15.24 km');
    expect(text).toContain('+613 m');
    expect(text).toContain('−601 m');
    expect(text).toContain('3h45');
  });

  it('shows the proposed destination name when the backend proposed one', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    fixture.componentRef.setInput('track', { ...sampleTrack, proposedDestinationName: 'Sarlat-la-Canéda' });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Arrivée proposée');
    expect(text).toContain('Sarlat-la-Canéda');
  });

  it('opens the save modal when Sauver is clicked and pre-fills the name', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    fixture.componentRef.setInput('track', sampleTrack);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sauverBtn = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Sauver'));
    sauverBtn?.click();
    fixture.detectChanges();
    const dialog = el.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const input = dialog?.querySelector('input') as HTMLInputElement | null;
    expect(input?.value).toBe('Sample');
  });

  it('calls SavedTracksService.save and sets justSaved when modal is confirmed', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    const savedSvc = TestBed.inject(SavedTracksService);
    const saveSpy = vi.spyOn(savedSvc, 'save');
    fixture.componentRef.setInput('track', sampleTrack);
    fixture.detectChanges();
    // Open modal
    fixture.componentInstance.openSaveModal(sampleTrack);
    fixture.detectChanges();
    // Confirm
    fixture.componentInstance.confirmSave();
    fixture.detectChanges();
    expect(saveSpy).toHaveBeenCalledWith(sampleTrack, 'Sample');
    expect(fixture.componentInstance.justSaved()).toBe(true);
    // Modal should be closed
    expect(fixture.componentInstance.saveModalOpen()).toBe(false);
  });

  it('closes the modal without saving when cancelSave is called', () => {
    const fixture = TestBed.createComponent(TrackStatsPanelComponent);
    const savedSvc = TestBed.inject(SavedTracksService);
    const saveSpy = vi.spyOn(savedSvc, 'save');
    fixture.componentRef.setInput('track', sampleTrack);
    fixture.detectChanges();
    fixture.componentInstance.openSaveModal(sampleTrack);
    fixture.detectChanges();
    fixture.componentInstance.cancelSave();
    fixture.detectChanges();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance.saveModalOpen()).toBe(false);
  });
});
