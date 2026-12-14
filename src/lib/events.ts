// On-device event log, so the team can see whether FitCheck meets its success measures (the
// OECs in docs/SPEC.md section 5) without any analytics service.
//
// Privacy: events stay in this browser's localStorage, one log per profile, capped at the last
// MAX_EVENTS. Nothing is ever sent anywhere. Events hold counts, ranks, occasions and methods,
// never piece names, photos or anything typed. The Profile screen shows the stats, exports the
// log as JSON (a file saved on this device) and clears it. "Erase everything" removes it too.
//
// Events, and the OEC or user story each one serves:
//   look_shown          rank (1..n), occasion, source        Getting dressed: denominator; S2
//   look_chosen         rank, occasion, rarelyWorn (a piece   Getting dressed: chosen from the
//                       idle 30+ days), swapped, source        first 3 looks; Rediscovery: >= 1 in 3
//                                                              chosen looks has a rarely-worn piece; S2, S3
//   piece_swapped       rank, occasion                       Swap rate (how often the pick needs fixing); S5
//   look_saved          occasion, pieces                     Saving works; S6
//   look_planned        occasion, forToday                   Planning works; S6
//   look_marked_worn    pieces, rarelyWorn                   Rediscovery actually worn, not just picked; S3, S7
//   piece_added         method (photo | gallery | typed |    Setup: pieces in the first 5 minutes and
//                       extracted | imported), count          how they were added; S1
//   storage_full        (none)                               Reliability: changes at risk of being lost
//   weather_unavailable (none)                               Reliability: looks built without a forecast; S4

import { storageKeys } from './profiles';

export type EventName =
  | 'look_shown'
  | 'look_chosen'
  | 'piece_swapped'
  | 'look_saved'
  | 'look_planned'
  | 'look_marked_worn'
  | 'piece_added'
  | 'storage_full'
  | 'weather_unavailable';

export type AddMethod = 'photo' | 'gallery' | 'typed' | 'extracted' | 'imported';

export type EventData = Record<string, string | number | boolean>;

export interface FitEvent {
  name: EventName;
  at: number; // ms since epoch
  data?: EventData;
}

export const MAX_EVENTS = 500;
export const TOP_RANKS = 3; // "one of the first 3 looks"
export const REDISCOVERY_TARGET = 1 / 3; // ">= 1 in 3 chosen looks"
export const SETUP_WINDOW_MS = 5 * 60_000; // "15 pieces in <= 5 minutes"

export function readEvents(profileId: string): FitEvent[] {
  try {
    const raw = localStorage.getItem(storageKeys(profileId).events);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as FitEvent[]) : [];
  } catch {
    return [];
  }
}

function write(profileId: string, events: FitEvent[]): boolean {
  try {
    localStorage.setItem(storageKeys(profileId).events, JSON.stringify(events));
    return true;
  } catch {
    return false;
  }
}

// Appends one event, keeping only the newest MAX_EVENTS. If storage is full, the log is cut to
// its newest 100 and tried once more (that write is smaller than the old log, so it usually fits
// and the storage_full event itself is kept). Never throws: logging must not break the app.
export function logEvent(profileId: string, name: EventName, data?: EventData, now = Date.now()): boolean {
  const event: FitEvent = data ? { name, at: now, data } : { name, at: now };
  const events = [...readEvents(profileId), event].slice(-MAX_EVENTS);
  return write(profileId, events) || write(profileId, events.slice(-100));
}

export function clearEvents(profileId: string): void {
  try {
    localStorage.removeItem(storageKeys(profileId).events);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

export function exportEvents(profileId: string): string {
  return JSON.stringify({ profile: profileId, exportedAt: new Date().toISOString(), events: readEvents(profileId) }, null, 2);
}

// The success measures, worked out from a log. Shares are null when there is nothing to divide by.
export interface OecStats {
  looksShown: number;
  looksChosen: number;
  chosenFromTop3: number;
  shareChosenFromTop3: number | null; // Getting dressed
  chosenWithRarelyWorn: number;
  shareChosenWithRarelyWorn: number | null; // Rediscovery
  meetsRediscoveryTarget: boolean | null; // share >= 1 in 3
  swaps: number;
  chosenAfterSwap: number;
  swapRate: number | null; // share of chosen looks the user swapped a piece in first
  saved: number;
  planned: number;
  markedWorn: number;
  wornWithRarelyWorn: number;
  piecesAdded: number;
  piecesAddedBy: Record<AddMethod, number>;
  setupPiecesInFirst5Min: number; // Setup: pieces added within 5 minutes of the first add
  storageFull: number;
  weatherUnavailable: number;
}

const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function computeOecs(events: FitEvent[]): OecStats {
  const of = (name: EventName) => events.filter((e) => e.name === name);
  const chosen = of('look_chosen');
  const added = of('piece_added');
  const worn = of('look_marked_worn');

  const chosenFromTop3 = chosen.filter((e) => {
    const rank = num(e.data?.rank, 0);
    return rank >= 1 && rank <= TOP_RANKS;
  }).length;
  const chosenWithRarelyWorn = chosen.filter((e) => e.data?.rarelyWorn === true).length;
  const chosenAfterSwap = chosen.filter((e) => e.data?.swapped === true).length;

  const piecesAddedBy: Record<AddMethod, number> = { photo: 0, gallery: 0, typed: 0, extracted: 0, imported: 0 };
  for (const e of added) {
    const method = e.data?.method;
    if (typeof method === 'string' && method in piecesAddedBy) piecesAddedBy[method as AddMethod] += num(e.data?.count, 1);
  }
  const piecesAdded = added.reduce((sum, e) => sum + num(e.data?.count, 1), 0);
  const firstAdd = added.length ? Math.min(...added.map((e) => e.at)) : 0;
  const setupPiecesInFirst5Min = added
    .filter((e) => e.at - firstAdd <= SETUP_WINDOW_MS)
    .reduce((sum, e) => sum + num(e.data?.count, 1), 0);

  const shareRarely = share(chosenWithRarelyWorn, chosen.length);
  return {
    looksShown: of('look_shown').length,
    looksChosen: chosen.length,
    chosenFromTop3,
    shareChosenFromTop3: share(chosenFromTop3, chosen.length),
    chosenWithRarelyWorn,
    shareChosenWithRarelyWorn: shareRarely,
    meetsRediscoveryTarget: shareRarely === null ? null : shareRarely >= REDISCOVERY_TARGET,
    swaps: of('piece_swapped').length,
    chosenAfterSwap,
    swapRate: share(chosenAfterSwap, chosen.length),
    saved: of('look_saved').length,
    planned: of('look_planned').length,
    markedWorn: worn.length,
    wornWithRarelyWorn: worn.filter((e) => e.data?.rarelyWorn === true).length,
    piecesAdded,
    piecesAddedBy,
    setupPiecesInFirst5Min,
    storageFull: of('storage_full').length,
    weatherUnavailable: of('weather_unavailable').length,
  };
}

// "2 of 3 (67%)", or "none yet".
export function formatShare(part: number, whole: number): string {
  if (whole === 0) return 'none yet';
  return `${part} of ${whole} (${Math.round((part / whole) * 100)}%)`;
}
