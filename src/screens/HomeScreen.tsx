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

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen({ items, onSelectOccasion, onNavigate, todaysEntries }: Props) {
  const { profile, settings, weatherFor, forecastStatus, fmt, fmtShort } = useApp();
  const allRarelyWorn = getRarelyWornItems(items, 30);
  const rarelyWorn = allRarelyWorn.slice(0, 6);
  const gap = closetGap(items);
  const weather = weatherFor(todayISO());
  const WeatherIcon = getWeatherIcon(weather?.icon ?? 'cloud-sun');

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="px-6 pt-14 pb-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-ink-300 font-medium">{greeting()}</p>
            <h1 className="text-2xl font-serif font-medium text-ink-900 mt-1">{profile.name}</h1>
          </div>
          <button
            onClick={() => onNavigate('profile')}
            aria-label="Profile and settings"
            className="w-11 h-11 rounded-full bg-cream-200 flex items-center justify-center border border-cream-300 hover:scale-105 transition-transform"
          >
            <span className="font-serif text-base text-ink-700">{profile.name.charAt(0).toUpperCase()}</span>
          </button>
        </div>

        {/* Today's weather */}
        <button
          onClick={() => onNavigate('profile')}
          className="mt-4 w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-cream-300/60 text-left hover:border-ink-200 transition-colors"
          data-testid="weather-strip"
        >
          <WeatherIcon size={20} className="text-clay-500 flex-shrink-0" strokeWidth={1.8} />
          {weather ? (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-ink-800">
                {weather.condition} · {fmt(weather.highC)} / {fmtShort(weather.lowC)}
              </p>
              <p className="text-xs text-ink-400 truncate">
                {settings.city.name}
                {weather.rainChance >= 30 && (
                  <span className="inline-flex items-center gap-0.5 ml-2 text-clay-500">
                    <Droplets size={11} /> {Math.round(weather.rainChance)}% rain
                  </span>
                )}
              </p>
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-ink-700">
                {forecastStatus === 'loading' ? 'Getting the forecast…' : 'Forecast unavailable'}
              </p>
              <p className="text-xs text-ink-400 truncate">
                {forecastStatus === 'loading' ? settings.city.name : 'Looks are built without weather for now'}
              </p>
            </div>
          )}
          <span className="text-[11px] text-ink-300 flex-shrink-0">Change</span>
        </button>
      </div>

      {/* Today's Outfit banner */}
      {todaysEntries.length > 0 && (
        <div className="px-6 pt-3 pb-1">
          <div className="flex items-center gap-2 mb-3">
            <CalendarDays size={16} className="text-ink-500" />
            <h3 className="text-sm font-serif text-ink-900">Today's Outfit</h3>
            {todaysEntries.length > 1 && (
              <span className="text-xs text-ink-300">· {todaysEntries.length} planned</span>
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
                  className="w-full text-left bg-white rounded-2xl overflow-hidden border border-cream-200/60"
                >
                  <div className="flex gap-1 h-28 bg-cream-200">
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
                  <div className="p-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <OccasionIcon size={14} className="text-ink-400 flex-shrink-0" />
                      <span className="text-sm font-serif text-ink-800 truncate">{entry.outfitName}</span>
                    </div>
                    {entry.worn ? (
                      <span className="px-2 py-0.5 rounded-full bg-sage-100 text-[10px] font-medium text-sage-500 flex items-center gap-0.5">
                        <Sparkles size={9} /> Worn
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-clay-100 text-[10px] font-medium text-clay-600">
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

      {/* Hero question */}
      <div className="px-6 pt-6 pb-4">
        <h2 className="text-[28px] leading-[1.2] font-serif text-ink-900 text-balance">
          What are we dressing for?
        </h2>
        <p className="text-sm text-ink-400 mt-2 leading-relaxed">
          Pick an occasion, or just ask. Every look is built from pieces you already own.
        </p>
      </div>

      {/* A closet that cannot make a look yet */}
      {gap && (
        <div className="px-6 pb-4">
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

      {/* Ask FitCheck */}
      <div className="px-6 pb-3">
        <button
          onClick={() => onNavigate('ask')}
          className="w-full flex items-center gap-3 p-4 rounded-3xl bg-ink-900 text-left group hover:bg-ink-800 transition-colors"
        >
          <div className="w-10 h-10 rounded-2xl bg-cream-50/10 flex items-center justify-center flex-shrink-0">
            <MessageCircle size={20} className="text-gold-300" strokeWidth={1.8} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-medium text-cream-50">Ask FitCheck</h3>
            <p className="text-xs text-cream-300 mt-0.5 leading-snug">"What do I wear to a birthday dinner Friday?"</p>
          </div>
          <ArrowRight size={18} className="text-cream-300 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>

      {/* Occasions */}
      <div className="px-6 pt-1 space-y-3 stagger">
        {OCCASIONS.map((occasion) => {
          const Icon = getOccasionIcon(occasion.emoji);
          return (
            <button
              key={occasion.id}
              onClick={() => onSelectOccasion(occasion.id)}
              className="w-full group flex items-center gap-4 p-4 bg-white rounded-3xl border border-cream-300/60 shadow-[0_1px_2px_rgba(45,39,34,0.04)] hover:border-ink-200 hover:shadow-lg hover:shadow-ink-900/5 transition-all duration-300 text-left"
            >
              <div className="w-12 h-12 rounded-2xl bg-cream-200 flex items-center justify-center group-hover:bg-ink-900 transition-colors duration-300 flex-shrink-0">
                <Icon
                  size={22}
                  className="text-ink-700 group-hover:text-cream-50 transition-colors duration-300"
                  strokeWidth={1.6}
                />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-medium text-ink-900">{occasion.label}</h3>
                <p className="text-xs text-ink-400 mt-0.5 leading-snug">{occasion.description}</p>
              </div>
              <ArrowRight
                size={18}
                className="text-ink-200 group-hover:text-ink-500 group-hover:translate-x-1 transition-all duration-300"
              />
            </button>
          );
        })}
      </div>

      {/* Rarely worn section */}
      {allRarelyWorn.length > 0 && (
        <div className="pt-10 pb-6">
          <div className="px-6 flex items-end justify-between gap-4 mb-4">
            <div className="min-w-0">
              <div className="w-9 h-9 rounded-full bg-clay-50 border border-clay-100 flex items-center justify-center">
                <Clock size={16} className="text-clay-500" />
              </div>
              <h3 className="text-xl leading-snug font-serif text-ink-900 mt-3 text-balance">Bring something back into rotation</h3>
              <p className="text-sm text-ink-400 mt-1">
                <TickingCount
                  value={allRarelyWorn.length}
                  memoryKey={`rarely-worn:${profile.id}`}
                  className="font-serif text-lg text-ink-900"
                />{' '}
                {allRarelyWorn.length === 1 ? 'piece' : 'pieces'} you haven't worn in a while
              </p>
            </div>
            <button
              onClick={() => onNavigate('wardrobe')}
              className="text-xs font-medium text-ink-500 hover:text-ink-900 transition-colors flex items-center gap-1 flex-shrink-0 whitespace-nowrap pb-1"
            >
              View all
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar px-6 pb-2 stagger">
            {rarelyWorn.map((item) => (
              <button
                key={item.id}
                onClick={() => onNavigate('wardrobe')}
                className="flex-shrink-0 w-36 group text-left"
              >
                <div className="relative overflow-hidden rounded-2xl aspect-[3/4] bg-cream-200">
                  <img
                    src={item.image}
                    alt={item.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-cream-50/90 backdrop-blur-sm">
                    <span className="text-[10px] font-medium text-clay-500">{item.category}</span>
                  </div>
                </div>
                <h4 className="text-sm font-medium text-ink-800 mt-2 truncate">{item.name}</h4>
                <p className="text-xs text-clay-400 mt-0.5">{formatIdle(item)}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quick stats */}
      <div className={`px-6 pb-8 ${allRarelyWorn.length > 0 ? 'pt-2' : 'pt-8'}`}>
        <button
          onClick={() => onNavigate('wardrobe')}
          className="w-full p-5 bg-gradient-to-br from-ink-900 to-ink-700 rounded-3xl text-left group hover:scale-[1.02] transition-transform duration-300"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={16} className="text-gold-300" />
                <span className="text-xs uppercase tracking-wider text-gold-300 font-medium">Your Wardrobe</span>
              </div>
              <p className="text-2xl font-serif text-cream-50">
                {items.length} {items.length === 1 ? 'piece' : 'pieces'}
              </p>
              <p className="text-xs text-cream-300 mt-1">Tap to browse your full collection</p>
            </div>
            <ArrowRight className="text-cream-300 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>
      </div>
    </div>
  );
}
