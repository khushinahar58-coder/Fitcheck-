// Home, the first screen. From top to bottom: today's forecast, the Ask FitCheck box, today's
// planned look if there is one, the five occasions, the pieces not worn in a while, and quick
// stats. Tapping an occasion opens RecommendationsScreen (user stories S2 and S3).
import { ArrowRight, Clock, Sparkles, CalendarDays, MessageCircle, Droplets, Plus } from 'lucide-react';
import type { ClothingItem, OccasionId, CalendarEntry } from '../types';
import { OCCASIONS } from '../data';
import { getOccasionIcon, getWeatherIcon } from '../components/icons';
import { getRarelyWornItems, formatIdle, getItemById, todayISO } from '../store';
import { closetGap } from '../lib/engine';
import { useApp } from '../lib/appContext';
import TickingCount from '../components/TickingCount';
import type { Screen } from '../App';

interface Props {
  items: ClothingItem[];
  onSelectOccasion: (id: OccasionId) => void;
  onNavigate: (s: Screen) => void;
  todaysEntries: CalendarEntry[];
}

const OCCASION_EMOJI_MAP: Record<string, string> = {
  work: 'briefcase',
  dinner: 'utensils-crossed',
  date: 'heart',
  casual: 'coffee',
  party: 'sparkles',
};

// Each occasion gets its own colour story, the way a magazine gives each section its own page.
const OCCASION_TONE: Record<string, { tile: string; label: string; sub: string; mark: string; chip: string }> = {
  work: {
    tile: 'bg-[linear-gradient(140deg,#1E1A16_0%,#3A332B_62%,#5C5448_100%)]',
    label: 'text-cream-50',
    sub: 'text-cream-300',
    mark: 'text-gold-300',
    chip: 'bg-cream-50/10 text-gold-300',
  },
  dinner: {
    tile: 'bg-[linear-gradient(150deg,#8A5339_0%,#6E4129_100%)]',
    label: 'text-cream-50',
    sub: 'text-clay-100',
    mark: 'text-clay-100',
    chip: 'bg-cream-50/15 text-cream-50',
  },
  date: {
    tile: 'bg-[linear-gradient(150deg,#7A3540_0%,#531F2A_100%)]',
    label: 'text-cream-50',
    sub: 'text-[#F1D5D6]',
    mark: 'text-[#F1D5D6]',
    chip: 'bg-cream-50/15 text-cream-50',
  },
  casual: {
    tile: 'bg-[linear-gradient(150deg,#4F6A3E_0%,#374C2B_100%)]',
    label: 'text-cream-50',
    sub: 'text-sage-100',
    mark: 'text-sage-100',
    chip: 'bg-cream-50/15 text-cream-50',
  },
  party: {
    tile: 'bg-[linear-gradient(150deg,#E8CD96_0%,#D4A856_100%)]',
    label: 'text-ink-900',
    sub: 'text-ink-700',
    mark: 'text-ink-900',
    chip: 'bg-ink-900/10 text-ink-900',
  },
};
const DEFAULT_TONE = OCCASION_TONE.work;

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function issueDate(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function HomeScreen({ items, onSelectOccasion, onNavigate, todaysEntries }: Props) {
  const { profile, settings, weatherFor, forecastStatus, fmt, fmtShort } = useApp();
  const allRarelyWorn = getRarelyWornItems(items);
  const rarelyWorn = allRarelyWorn.slice(0, 6);
  const gap = closetGap(items);
  const weather = weatherFor(todayISO());
  const WeatherIcon = getWeatherIcon(weather?.icon ?? 'cloud-sun');
  const coverItems = items.filter((i) => i.image).slice(0, 3);

  return (
    <div className="animate-fade-in">
      {/* Cover: the masthead, the day, and the question, on one dark page */}
      <div className="home-cover relative overflow-hidden rounded-b-[2.25rem] px-6 pt-11 pb-14 text-cream-50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.34em] text-gold-300">FitCheck</span>
            <span aria-hidden="true" className="h-px w-6 bg-gold-300/50" />
            <span className="text-[11px] uppercase tracking-[0.16em] text-cream-300 truncate">{issueDate()}</span>
          </div>
          <button
            onClick={() => onNavigate('profile')}
            aria-label="Profile and settings"
            className="w-11 h-11 rounded-full bg-cream-50/10 flex items-center justify-center border border-gold-300/60 hover:scale-105 transition-transform flex-shrink-0"
          >
            <span className="font-serif text-base text-cream-50">{profile.name.charAt(0).toUpperCase()}</span>
          </button>
        </div>

        <div className="mt-6">
          <p className="text-xs uppercase tracking-[0.24em] text-cream-300 font-medium">{greeting()}</p>
          <h1 className="text-[56px] leading-[0.95] font-serif font-medium text-cream-50 mt-2 -ml-0.5 break-words">
            {profile.name}
          </h1>
        </div>

        {/* Today's weather */}
        <button
          onClick={() => onNavigate('profile')}
          className="mt-5 w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-cream-50/[0.07] border border-cream-50/15 text-left hover:border-gold-300/50 transition-colors"
          data-testid="weather-strip"
        >
          <span className="w-11 h-11 rounded-full bg-gold-300/15 border border-gold-300/30 flex items-center justify-center flex-shrink-0">
            <WeatherIcon size={21} className="text-gold-300" strokeWidth={1.7} />
          </span>
          {weather ? (
            <div className="flex-1 min-w-0">
              <p className="font-serif text-[19px] leading-tight text-cream-50">
                {weather.condition} · {fmt(weather.highC)} / {fmtShort(weather.lowC)}
              </p>
              <p className="text-xs text-cream-300 truncate mt-0.5">
                {settings.city.name}
                {weather.rainChance >= 30 && (
                  <span className="inline-flex items-center gap-0.5 ml-2 text-gold-300">
                    <Droplets size={11} /> {Math.round(weather.rainChance)}% rain
                  </span>
                )}
              </p>
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <p className="font-serif text-[17px] leading-tight text-cream-50">
                {forecastStatus === 'loading' ? 'Getting the forecast…' : 'Forecast unavailable'}
              </p>
              <p className="text-xs text-cream-300 truncate mt-0.5">
                {forecastStatus === 'loading' ? settings.city.name : 'Looks are built without weather for now'}
              </p>
            </div>
          )}
          <span className="text-[10px] uppercase tracking-[0.16em] text-cream-300 flex-shrink-0">Change</span>
        </button>

        {/* Hero question */}
        <div className="mt-7">
          <span aria-hidden="true" className="block h-px w-10 bg-gold-300" />
          <h2 className="text-[38px] leading-[1.04] font-serif text-cream-50 text-balance mt-4">
            What are we <em className="text-gold-300">dressing</em> for?
          </h2>
          <p className="text-sm text-cream-300 mt-3 leading-relaxed max-w-[19rem]">
            Pick an occasion, or just ask. Every look is built from pieces you already own.
          </p>
        </div>
      </div>

      {/* Ask FitCheck: sits across the edge of the cover */}
      <div className="px-5 -mt-9 relative z-10">
        <button
          onClick={() => onNavigate('ask')}
          className="w-full flex items-center gap-3.5 p-4 rounded-3xl bg-white text-left group border border-cream-300/70 shadow-[0_18px_40px_-14px_rgba(30,26,22,0.45)] hover:border-gold-400 transition-colors"
        >
          <div className="w-12 h-12 rounded-2xl bg-[linear-gradient(140deg,#C47E60_0%,#8A5339_100%)] flex items-center justify-center flex-shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
            <MessageCircle size={21} className="text-cream-50" strokeWidth={1.8} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-sans font-semibold uppercase tracking-[0.2em] text-clay-600">Ask FitCheck</h3>
            <p className="font-serif italic text-[15px] text-ink-800 mt-1 leading-snug">"What do I wear to a birthday dinner Friday?"</p>
            <p className="text-[11px] text-ink-400 mt-1" data-testid="ask-not-ai">Reads the occasion, day and weather. Rules, not AI.</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-ink-900 flex items-center justify-center flex-shrink-0">
            <ArrowRight size={16} className="text-cream-50 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </button>
      </div>

      {/* A closet that cannot make a look yet */}
      {gap && (
        <div className="px-6 pt-5">
          <div className="p-4 rounded-2xl bg-clay-50 border border-clay-200">
            <p className="text-sm text-clay-700 leading-relaxed">{gap}</p>
            <div className="flex gap-2 mt-3">
              <button
                onClick={() => onNavigate('quickadd')}
                className="flex-1 py-2.5 rounded-xl bg-ink-900 text-cream-50 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Plus size={14} /> Type what you own
              </button>
              <button
                onClick={() => onNavigate('add')}
                className="flex-1 py-2.5 rounded-xl border border-clay-300 text-clay-700 text-xs font-medium"
              >
                Add with a photo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Today's Outfit banner */}
      {todaysEntries.length > 0 && (
        <div className="px-6 pt-8">
          <div className="flex items-center gap-2 mb-3">
            <CalendarDays size={16} className="text-clay-500" />
            <h3 className="text-lg font-serif text-ink-900">Today's Outfit</h3>
            {todaysEntries.length > 1 && (
              <span className="text-xs text-ink-400">· {todaysEntries.length} planned</span>
            )}
          </div>
          <div className="space-y-3">
            {todaysEntries.map((entry) => {
              const OccasionIcon = getOccasionIcon(OCCASION_EMOJI_MAP[entry.occasionId] ?? 'sparkles');
              const firstItems = entry.slots.slice(0, 3);
              return (
                <button
                  key={entry.id}
                  onClick={() => onNavigate('calendar')}
                  className="relative w-full text-left rounded-3xl overflow-hidden bg-ink-900 shadow-[0_14px_30px_-16px_rgba(30,26,22,0.5)]"
                >
                  <div className="flex gap-0.5 h-44 bg-ink-900">
                    {firstItems.map((slot) => {
                      const item = getItemById(items, slot.itemId);
                      if (!item) return null;
                      return (
                        <div key={`${slot.role}-${slot.itemId}`} className="flex-1 overflow-hidden">
                          <img src={item.image} alt={item.name} loading="lazy" className="w-full h-full object-cover" />
                        </div>
                      );
                    })}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-12 flex items-end justify-between gap-3 bg-[linear-gradient(180deg,rgba(30,26,22,0)_0%,rgba(30,26,22,0.88)_70%)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <OccasionIcon size={15} className="text-gold-300 flex-shrink-0" />
                      <span className="text-lg font-serif text-cream-50 truncate">{entry.outfitName}</span>
                    </div>
                    {entry.worn ? (
                      <span className="px-2.5 py-1 rounded-full bg-sage-100 text-[10px] font-semibold text-[#3F5633] flex items-center gap-1 flex-shrink-0">
                        <Sparkles size={9} /> Worn
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-cream-50 text-[10px] font-semibold text-clay-700 flex-shrink-0">
                        Planned
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Occasions */}
      <div className="px-6 pt-7 pb-1 flex items-baseline justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-ink-500">The occasions</p>
        <span aria-hidden="true" className="flex-1 mx-3 h-px bg-cream-400" />
        <p aria-hidden="true" className="font-serif italic text-sm text-ink-400">
          {String(OCCASIONS.length).padStart(2, '0')}
        </p>
      </div>
      <div className="px-5 pt-3 grid grid-cols-2 gap-3 stagger">
        {OCCASIONS.map((occasion, index) => {
          const Icon = getOccasionIcon(occasion.emoji);
          const tone = OCCASION_TONE[occasion.id] ?? DEFAULT_TONE;
          const lead = index === 0;
          return (
            <button
              key={occasion.id}
              onClick={() => onSelectOccasion(occasion.id)}
              className={`relative overflow-hidden group rounded-[1.75rem] text-left p-5 flex flex-col justify-between shadow-[0_16px_30px_-18px_rgba(30,26,22,0.55)] hover:-translate-y-0.5 transition-transform duration-300 ${tone.tile} ${
                lead ? 'col-span-2 min-h-[9rem]' : 'min-h-[11.5rem]'
              }`}
            >
              <Icon
                aria-hidden="true"
                size={lead ? 168 : 124}
                strokeWidth={0.9}
                className={`absolute pointer-events-none opacity-[0.16] group-hover:opacity-25 transition-opacity duration-300 ${tone.mark} ${
                  lead ? '-right-7 -bottom-10' : '-right-6 -bottom-7'
                }`}
              />
              <div className="relative flex items-center justify-between">
                <span className={`w-10 h-10 rounded-full flex items-center justify-center ${tone.chip}`}>
                  <Icon size={19} strokeWidth={1.7} />
                </span>
                <span aria-hidden="true" className={`font-serif italic text-sm ${tone.sub}`}>
                  {String(index + 1).padStart(2, '0')}
                </span>
              </div>
              <div className={`relative ${lead ? 'mt-3' : 'mt-6'}`}>
                <h3 className={`font-serif leading-[1.05] ${tone.label} ${lead ? 'text-[34px]' : 'text-[23px]'}`}>
                  {occasion.label}
                </h3>
                <p className={`text-xs mt-1.5 leading-snug ${tone.sub} ${lead ? 'max-w-[15rem]' : ''}`}>
                  {occasion.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Rarely worn section */}
      {allRarelyWorn.length > 0 && (
        <div className="pt-12 pb-6">
          <div className="px-6 mb-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-clay-500" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.28em] text-clay-600">Back in rotation</span>
              </div>
              <button
                onClick={() => onNavigate('wardrobe')}
                className="text-xs font-medium text-ink-500 hover:text-ink-900 transition-colors flex items-center gap-1 flex-shrink-0 whitespace-nowrap"
              >
                View all
                <ArrowRight size={14} />
              </button>
            </div>
            <h3 className="text-[27px] leading-[1.12] font-serif text-ink-900 mt-3 text-balance">Bring something back into rotation</h3>
            <p className="mt-4 flex items-end gap-3 text-sm text-ink-500 leading-snug">
              <TickingCount
                value={allRarelyWorn.length}
                memoryKey={`rarely-worn:${profile.id}`}
                className="font-serif text-[76px] leading-[0.8] text-clay-500"
              />{' '}
              <span className="pb-1 border-l border-clay-200 pl-3 max-w-[9.5rem]">
                {allRarelyWorn.length === 1 ? 'piece' : 'pieces'} you haven't worn in a while
              </span>
            </p>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar px-6 pb-3 stagger">
            {rarelyWorn.map((item) => (
              <button
                key={item.id}
                onClick={() => onNavigate('wardrobe')}
                className="relative flex-shrink-0 w-44 group text-left overflow-hidden rounded-[1.5rem] aspect-[3/4] bg-cream-200 shadow-[0_16px_28px_-18px_rgba(30,26,22,0.6)]"
              >
                <img
                  src={item.image}
                  alt={item.name}
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-cream-50/95">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-clay-700">{item.category}</span>
                </div>
                <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3.5 pt-14 bg-[linear-gradient(180deg,rgba(30,26,22,0)_0%,rgba(30,26,22,0.9)_72%)]">
                  <h4 className="text-[17px] leading-tight font-serif text-cream-50 truncate">{item.name}</h4>
                  <p className="text-[11px] text-gold-300 mt-1">{formatIdle(item)}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quick stats */}
      <div className={`px-5 pb-8 ${allRarelyWorn.length > 0 ? 'pt-3' : 'pt-10'}`}>
        <button
          onClick={() => onNavigate('wardrobe')}
          className="home-cover relative overflow-hidden w-full p-6 rounded-[2rem] text-left group shadow-[0_22px_40px_-20px_rgba(30,26,22,0.7)] hover:scale-[1.01] transition-transform duration-300"
        >
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles size={14} className="text-gold-300" />
                <span className="text-[11px] uppercase tracking-[0.26em] text-gold-300 font-semibold">Your Wardrobe</span>
              </div>
              <p className="font-serif text-cream-50 text-xl">
                <span className="text-[64px] leading-[0.85] mr-2">{items.length}</span>
                {items.length === 1 ? 'piece' : 'pieces'}
              </p>
              <p className="text-xs text-cream-300 mt-3">Tap to browse your full collection</p>
            </div>
            {coverItems.length > 0 && (
              <div aria-hidden="true" className="flex flex-shrink-0 pb-1">
                {coverItems.map((item, i) => (
                  <img
                    key={item.id}
                    src={item.image}
                    alt=""
                    loading="lazy"
                    className={`w-14 h-[4.75rem] rounded-xl object-cover border-2 border-ink-800 shadow-lg ${
                      i > 0 ? '-ml-5' : ''
                    } ${i === 1 ? '-translate-y-2' : ''}`}
                  />
                ))}
              </div>
            )}
          </div>
        </button>
      </div>
    </div>
  );
}
