// @vitest-environment jsdom
// The on-device event log (src/lib/events.ts) and the success measures (OECs, docs/SPEC.md
// section 5) computed from it. Unit tests: no UI, real (jsdom) localStorage.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearEvents,
  computeOecs,
  exportEvents,
  formatShare,
  logEvent,
  MAX_EVENTS,
  readEvents,
  type FitEvent,
} from '../src/lib/events';
import { eraseProfileData } from '../src/lib/profiles';

const ev = (name: FitEvent['name'], data?: FitEvent['data'], at = 0): FitEvent => ({ name, at, data });
const chose = (rank: number, rarelyWorn = false, swapped = false) =>
  ev('look_chosen', { rank, occasion: 'work', rarelyWorn, swapped, source: 'occasion' });

describe('computing the OECs from a log', () => {
  it('an empty log gives zero counts and no shares (not 0%)', () => {
    const s = computeOecs([]);
    expect(s.looksChosen).toBe(0);
    expect(s.shareChosenFromTop3).toBeNull();
    expect(s.shareChosenWithRarelyWorn).toBeNull();
    expect(s.meetsRediscoveryTarget).toBeNull();
    expect(s.swapRate).toBeNull();
    expect(s.piecesAdded).toBe(0);
  });

  it('Getting dressed: share of chosen looks picked from the first 3', () => {
    const s = computeOecs([chose(1), chose(3), chose(4), chose(2), chose(7), ev('look_shown', { rank: 1 })]);
    expect(s.looksChosen).toBe(5);
    expect(s.chosenFromTop3).toBe(3);
    expect(s.shareChosenFromTop3).toBeCloseTo(0.6);
    expect(s.looksShown).toBe(1);
  });

  it('a chosen look with a missing or bad rank does not count as top 3', () => {
    const s = computeOecs([ev('look_chosen', {}), ev('look_chosen', { rank: 0 }), ev('look_chosen', { rank: '2' })]);
    expect(s.chosenFromTop3).toBe(0);
  });

  it('Rediscovery: share of chosen looks with a piece idle 30+ days, against the 1-in-3 target', () => {
    const met = computeOecs([chose(1, true), chose(2), chose(3)]);
    expect(met.shareChosenWithRarelyWorn).toBeCloseTo(1 / 3);
    expect(met.meetsRediscoveryTarget).toBe(true); // exactly 1 in 3 meets ">= 1 in 3"
    const missed = computeOecs([chose(1, true), chose(2), chose(3), chose(1)]);
    expect(missed.meetsRediscoveryTarget).toBe(false);
  });

  it('Swap rate: share of chosen looks the user changed with a swap first, plus total swaps', () => {
    const s = computeOecs([
      ev('piece_swapped'), ev('piece_swapped'), ev('piece_swapped'),
      chose(1, false, true), chose(1), chose(2), chose(3),
    ]);
    expect(s.swaps).toBe(3);
    expect(s.chosenAfterSwap).toBe(1);
    expect(s.swapRate).toBeCloseTo(0.25);
  });

  it('Setup: pieces added, by method, and how many landed in the first 5 minutes', () => {
    const min = 60_000;
    const s = computeOecs([
      ev('piece_added', { method: 'typed', count: 12 }, 0),
      ev('piece_added', { method: 'photo', count: 1 }, 2 * min),
      ev('piece_added', { method: 'gallery', count: 1 }, 5 * min),
      ev('piece_added', { method: 'photo', count: 1 }, 6 * min), // outside the window
      ev('piece_added', { method: 'extracted' }, 30 * min), // count defaults to 1
    ]);
    expect(s.piecesAdded).toBe(16);
    expect(s.piecesAddedBy).toEqual({ photo: 2, gallery: 1, typed: 12, extracted: 1, imported: 0 });
    expect(s.setupPiecesInFirst5Min).toBe(14);
  });

  it('counts saves, plans, wears (and wears with a rarely-worn piece), storage and weather problems', () => {
    const s = computeOecs([
      ev('look_saved'), ev('look_planned'), ev('look_planned'),
      ev('look_marked_worn', { rarelyWorn: true }), ev('look_marked_worn', { rarelyWorn: false }),
      ev('storage_full'), ev('weather_unavailable'), ev('weather_unavailable'),
    ]);
    expect([s.saved, s.planned, s.markedWorn, s.wornWithRarelyWorn]).toEqual([1, 2, 2, 1]);
    expect([s.storageFull, s.weatherUnavailable]).toEqual([1, 2]);
  });

  it('formats a share for the stats card', () => {
    expect(formatShare(2, 3)).toBe('2 of 3 (67%)');
    expect(formatShare(0, 0)).toBe('none yet');
  });
});

describe('the log in localStorage', () => {
  beforeEach(() => localStorage.clear());

  it('keeps each profile separate and stores only what it was given', () => {
    logEvent('khushi', 'look_shown', { rank: 1, occasion: 'work' }, 1000);
    logEvent('bakul', 'piece_added', { method: 'typed', count: 4 }, 2000);
    expect(readEvents('khushi')).toEqual([{ name: 'look_shown', at: 1000, data: { rank: 1, occasion: 'work' } }]);
    expect(readEvents('bakul')).toHaveLength(1);
    expect(localStorage.getItem('fitcheck-events')).not.toBeNull(); // first profile: unsuffixed key
    expect(localStorage.getItem('fitcheck-events:bakul')).not.toBeNull();
  });

  it(`keeps only the newest ${MAX_EVENTS} events`, () => {
    for (let i = 0; i < MAX_EVENTS + 25; i++) logEvent('khushi', 'look_shown', { rank: 1 }, i);
    const events = readEvents('khushi');
    expect(events).toHaveLength(MAX_EVENTS);
    expect(events[0].at).toBe(25);
    expect(events[events.length - 1].at).toBe(MAX_EVENTS + 24);
  });

  it('never throws when storage is full, and keeps a shorter log if that fits', () => {
    for (let i = 0; i < 300; i++) logEvent('khushi', 'look_shown', { rank: 1 }, i);
    const real = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      calls++;
      if (calls === 1) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    expect(logEvent('khushi', 'storage_full')).toBe(true);
    spy.mockRestore();
    const events = readEvents('khushi');
    expect(events).toHaveLength(100);
    expect(events[events.length - 1].name).toBe('storage_full');
  });

  it('survives a corrupted log', () => {
    localStorage.setItem('fitcheck-events', '{not json');
    expect(readEvents('khushi')).toEqual([]);
    localStorage.setItem('fitcheck-events', '{"a":1}');
    expect(readEvents('khushi')).toEqual([]);
  });

  it('exports as JSON and clears, and deleting a profile deletes its log', () => {
    logEvent('bakul', 'look_saved', { occasion: 'work' }, 5);
    const exported = JSON.parse(exportEvents('bakul'));
    expect(exported.profile).toBe('bakul');
    expect(exported.events).toEqual([{ name: 'look_saved', at: 5, data: { occasion: 'work' } }]);

    clearEvents('bakul');
    expect(readEvents('bakul')).toEqual([]);

    logEvent('bakul', 'look_saved');
    eraseProfileData('bakul');
    expect(readEvents('bakul')).toEqual([]);
  });
});
