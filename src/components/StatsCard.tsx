// "How FitCheck is doing": the success measures (docs/SPEC.md section 5) worked out from this
// profile's on-device event log (lib/events.ts). Shown on the Profile screen, with buttons to
// export the log as a JSON file saved on this device, or clear it. Nothing here leaves the browser.
import { useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { clearEvents, computeOecs, exportEvents, formatShare, readEvents, REDISCOVERY_TARGET } from '../lib/events';
import { todayISO } from '../lib/wear';

interface Props {
  profileId: string;
}

function Row({ label, value, note, testId }: { label: string; value: string; note?: string; testId?: string }) {
  return (
    <div className="py-3 border-b border-cream-50/10 last:border-0" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-cream-300">{label}</span>
        <span className="text-sm text-cream-50 font-medium text-right">{value}</span>
      </div>
      {note && <p className="text-[11px] text-cream-300/80 mt-1 leading-relaxed">{note}</p>}
    </div>
  );
}

export default function StatsCard({ profileId }: Props) {
  const [events, setEvents] = useState(() => readEvents(profileId));
  const [confirmClear, setConfirmClear] = useState(false);
  const s = useMemo(() => computeOecs(events), [events]);

  const download = () => {
    const blob = new Blob([exportEvents(profileId)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fitcheck-events-${profileId}-${todayISO()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const rediscovery =
    s.meetsRediscoveryTarget === null
      ? `Goal: at least 1 in ${Math.round(1 / REDISCOVERY_TARGET)} picks.`
      : s.meetsRediscoveryTarget
        ? `Meets the goal of at least 1 in ${Math.round(1 / REDISCOVERY_TARGET)}.`
        : `Below the goal of at least 1 in ${Math.round(1 / REDISCOVERY_TARGET)}.`;
  const methods = Object.entries(s.piecesAddedBy)
    .filter(([, n]) => n > 0)
    .map(([method, n]) => `${n} ${method}`)
    .join(' · ');

  return (
    <div className="px-6 pb-6" data-testid="stats-card">
      <h3 className="text-sm font-medium text-ink-500 uppercase tracking-wider mb-3">How FitCheck is doing</h3>
      <div className="home-cover rounded-3xl p-5 text-cream-50 shadow-[0_22px_40px_-24px_rgba(30,26,22,0.7)]">
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.26em] text-gold-300">Your stats</span>
          <span aria-hidden="true" className="gold-rule flex-1 h-px opacity-60" />
        </div>
        <p className="text-[11px] text-cream-300 mt-2 leading-relaxed">
          Counted on this device only and never sent anywhere. Last {events.length} events.
        </p>

        <div className="mt-2">
          <Row
            testId="stat-top3"
            label="Picked from the first 3 looks"
            value={formatShare(s.chosenFromTop3, s.looksChosen)}
            note={`${s.looksShown} ${s.looksShown === 1 ? 'look' : 'looks'} shown so far.`}
          />
          <Row
            testId="stat-rediscovery"
            label="Picks with a piece idle 30+ days"
            value={formatShare(s.chosenWithRarelyWorn, s.looksChosen)}
            note={rediscovery}
          />
          <Row
            testId="stat-added"
            label="Pieces added"
            value={String(s.piecesAdded)}
            note={s.piecesAdded ? `${methods}. ${s.setupPiecesInFirst5Min} in the first 5 minutes (goal: 15).` : undefined}
          />
          <Row
            testId="stat-swaps"
            label="Picks changed with a swap first"
            value={formatShare(s.chosenAfterSwap, s.looksChosen)}
            note={`${s.swaps} ${s.swaps === 1 ? 'swap' : 'swaps'} in all.`}
          />
          <Row label="Saved · planned · worn" value={`${s.saved} · ${s.planned} · ${s.markedWorn}`} />
          <Row
            testId="stat-problems"
            label="Storage full · no forecast"
            value={`${s.storageFull} · ${s.weatherUnavailable}`}
          />
        </div>

        {confirmClear ? (
          <div role="alertdialog" aria-label="Clear your stats?" className="mt-4 p-3 rounded-2xl bg-cream-50/10 border border-cream-50/15">
            <p className="text-xs text-cream-100">Clear every event for this profile? The stats start again from zero.</p>
            <div className="flex gap-2 mt-3">
              <button
                onClick={() => setConfirmClear(false)}
                className="flex-1 py-2.5 rounded-full border border-cream-50/25 text-cream-100 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  clearEvents(profileId);
                  setEvents([]);
                  setConfirmClear(false);
                }}
                className="flex-1 py-2.5 rounded-full bg-error-500 text-cream-50 text-xs font-medium"
              >
                Clear stats
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2 mt-4">
            <button
              onClick={download}
              className="flex-1 py-2.5 rounded-full bg-cream-50 text-ink-900 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Download size={14} /> Export my events (JSON)
            </button>
            <button
              onClick={() => setConfirmClear(true)}
              disabled={events.length === 0}
              className="px-4 py-2.5 rounded-full border border-cream-50/25 text-cream-100 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
