// The framed "fitting room" card around the 3D figure, with its caption and loading message.
// Used by the looks, Ask and profile screens. The figure itself is drawn in OutfitFigure.tsx.
import { lazy, Suspense } from 'react';
import type { ClothingItem } from '../types';
import type { AvatarConfig } from '../lib/profiles';

// three.js is large, so the 3D view is only downloaded when someone opens it.
const OutfitFigure = lazy(() => import('./OutfitFigure'));

interface Props {
  items: ClothingItem[];
  avatar: AvatarConfig;
  heightClass?: string;
  caption?: string;
}

export default function FigureCard({ items, avatar, heightClass = 'h-96', caption }: Props) {
  return (
    <div
      className="figure-stage relative rounded-[1.75rem] border border-cream-400/80 overflow-hidden shadow-[0_24px_44px_-24px_rgba(30,26,22,0.6)]"
      data-testid="figure-card"
    >
      <p aria-hidden="true" className="absolute top-4 left-5 z-10 text-[10px] font-semibold uppercase tracking-[0.3em] text-clay-600 pointer-events-none">
        The fitting room
      </p>
      <Suspense
        fallback={
          <div className={`${heightClass} flex items-center justify-center text-xs text-ink-300`}>Loading the 3D view…</div>
        }
      >
        <OutfitFigure items={items} avatar={avatar} className={`${heightClass} w-full`} />
      </Suspense>
      <p className="text-[11px] text-ink-500 text-center pb-4 px-4 font-serif italic">
        {caption ?? 'Drag to turn. A sketch of the colors and layers, not a photo.'}
      </p>
    </div>
  );
}
