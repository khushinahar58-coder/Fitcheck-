// @vitest-environment jsdom
// Integration: removing a piece and marking a look worn, through the real store hook and real
// (jsdom) localStorage. Pins two fixes an automated review asked for:
//   1. No ghost references. Removing a piece takes it out of saved looks and calendar entries;
//      a look or entry left with no pieces is dropped, the rest keep their other pieces.
//   2. One "mark worn" action. markEntryWorn flags the entry and records the wear on its pieces
//      together, and unmarkEntryWorn undoes exactly that.
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { pieceUsage, usageSummary, useWardrobeStore, withoutPiece, todayISO } from '../src/store';
import { addDays, wearDateFor, withWearOn, withoutWearOn } from '../src/lib/wear';
import type { CalendarEntry, ClothingItem, SavedOutfit } from '../src/types';

const today = todayISO();
const slots = (ids: string[]) => ids.map((itemId, i) => ({ role: `Slot ${i}`, itemId }));
const saved = (id: string, ids: string[]): SavedOutfit => ({
  id, outfitId: id, occasionId: 'work', occasionLabel: 'Work', name: id, slots: slots(ids), savedAt: 1,
});
const plan = (date: string, ids: string[]): Omit<CalendarEntry, 'id'> => ({
  savedOutfitId: 'x', date, occasionId: 'work', occasionLabel: 'Work', outfitName: 'Plan', slots: slots(ids),
  addedAt: 1, worn: false,
});

describe('removing a piece (pure helpers)', () => {
  const looks = [saved('a', ['t1', 'b2', 's4']), saved('b', ['t1']), saved('c', ['b2'])];

  it('counts the saved looks and plans that use a piece', () => {
    const entries = [{ ...plan(today, ['t1', 'b2']), id: 'e1' }, { ...plan(today, ['b2']), id: 'e2' }];
    expect(pieceUsage('t1', looks, entries)).toEqual({ looks: 2, plans: 1 });
    expect(pieceUsage('zz', looks, entries)).toEqual({ looks: 0, plans: 0 });
    expect(usageSummary({ looks: 2, plans: 1 })).toBe('2 saved looks and 1 calendar plan');
    expect(usageSummary({ looks: 0, plans: 3 })).toBe('3 calendar plans');
  });

  it('takes the piece out, drops a look left empty and keeps the rest', () => {
    const after = withoutPiece(looks, 't1');
    expect(after.map((l) => l.id)).toEqual(['a', 'c']);
    expect(after[0].slots.map((s) => s.itemId)).toEqual(['b2', 's4']);
    expect(after.flatMap((l) => l.slots).some((s) => s.itemId === 't1')).toBe(false);
  });

  it('returns the same list when nothing uses the piece', () => {
    expect(withoutPiece(looks, 'zz')).toBe(looks);
  });
});

describe('removing a piece through the store', () => {
  beforeEach(() => localStorage.clear());

  it('leaves no saved look or calendar entry pointing at the removed piece, also after a reload', () => {
    const { result, unmount } = renderHook(() => useWardrobeStore());
    act(() => {
      result.current.saveOutfit(saved('three', ['t1', 'b2', 's4']));
      result.current.saveOutfit(saved('only-t1', ['t1']));
      result.current.addOutfitToCalendar(plan(today, ['t1', 'b2']));
      result.current.addOutfitToCalendar(plan(addDays(today, 1), ['t1']));
    });
    expect(result.current.usageOf('t1')).toEqual({ looks: 2, plans: 2 });

    act(() => result.current.removeItem('t1'));
    const ids = () => [
      ...result.current.savedOutfits.flatMap((o) => o.slots),
      ...result.current.calendarEntries.flatMap((e) => e.slots),
    ].map((s) => s.itemId);
    expect(result.current.items.some((i) => i.id === 't1')).toBe(false);
    expect(ids()).not.toContain('t1');
    expect(result.current.savedOutfits.map((o) => o.id)).toEqual(['three']); // the one-piece look is gone
    expect(result.current.savedOutfits[0].slots.map((s) => s.itemId)).toEqual(['b2', 's4']);
    expect(result.current.calendarEntries).toHaveLength(1);
    expect(result.current.usageOf('t1')).toEqual({ looks: 0, plans: 0 });
    unmount();

    const reloaded = renderHook(() => useWardrobeStore());
    expect(JSON.stringify(reloaded.result.current.savedOutfits)).not.toContain('"t1"');
    expect(JSON.stringify(reloaded.result.current.calendarEntries)).not.toContain('"t1"');
  });
});

describe('marking a look worn is one action', () => {
  beforeEach(() => localStorage.clear());

  it('flags the entry and records the wear on every piece together', () => {
    const { result } = renderHook(() => useWardrobeStore());
    act(() => result.current.addOutfitToCalendar(plan(today, ['t2', 'b4', 's2'])));
    const id = result.current.calendarEntries[0].id;

    act(() => result.current.markEntryWorn(id));
    const entry = result.current.calendarEntries[0];
    expect(entry.worn).toBe(true);
    expect(entry.wornOn).toBe(today);
    for (const piece of ['t2', 'b4', 's2']) {
      const item = result.current.items.find((i) => i.id === piece)!;
      expect(item.wearDates).toContain(today);
      expect(item.lastWornDaysAgo).toBe(0);
    }
  });

  it('a look planned for yesterday is recorded on yesterday; one planned for tomorrow counts today', () => {
    const { result } = renderHook(() => useWardrobeStore());
    const yesterday = addDays(today, -1);
    act(() => {
      result.current.addOutfitToCalendar(plan(yesterday, ['t3']));
      result.current.addOutfitToCalendar(plan(addDays(today, 1), ['b3']));
    });
    const [past, future] = result.current.calendarEntries;
    act(() => result.current.markEntryWorn(past.id));
    act(() => result.current.markEntryWorn(future.id));
    expect(result.current.items.find((i) => i.id === 't3')!.wearDates).toContain(yesterday);
    expect(result.current.items.find((i) => i.id === 'b3')!.wearDates).toContain(today);
  });

  it('marking twice adds one wear, and undo takes exactly that wear back off', () => {
    const { result } = renderHook(() => useWardrobeStore());
    act(() => result.current.addOutfitToCalendar(plan(today, ['t2'])));
    const id = result.current.calendarEntries[0].id;
    const before = result.current.items.find((i) => i.id === 't2')!.wearDates;

    act(() => result.current.markEntryWorn(id));
    act(() => result.current.markEntryWorn(id));
    expect(result.current.items.find((i) => i.id === 't2')!.wearDates!.filter((d) => d === today)).toHaveLength(1);

    act(() => result.current.unmarkEntryWorn(id));
    expect(result.current.calendarEntries[0].worn).toBe(false);
    expect(result.current.calendarEntries[0].wornOn).toBeUndefined();
    expect(result.current.items.find((i) => i.id === 't2')!.wearDates).toEqual(before);
  });
});

describe('wear dates (pure)', () => {
  const piece = { id: 'p', wearDates: ['2026-11-01'] } as ClothingItem;

  it('wearDateFor keeps a past plan on its day and moves a future plan to today', () => {
    expect(wearDateFor('2026-11-09', '2026-11-11')).toBe('2026-11-09');
    expect(wearDateFor('2026-11-14', '2026-11-11')).toBe('2026-11-11');
    expect(wearDateFor(undefined, '2026-11-11')).toBe('2026-11-11');
  });

  it('withWearOn and withoutWearOn are each other\'s undo', () => {
    const worn = withWearOn(piece, '2026-11-11');
    expect(worn.wearDates).toEqual(['2026-11-01', '2026-11-11']);
    expect(withWearOn(worn, '2026-11-11')).toBe(worn);
    expect(withoutWearOn(worn, '2026-11-11').wearDates).toEqual(['2026-11-01']);
    expect(withoutWearOn(piece, '2026-11-11')).toBe(piece);
  });
});
