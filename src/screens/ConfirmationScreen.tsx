// The step after "I'd wear this": checks the chosen look against the forecast for its day, then
// offers the two actions. "Wearing this today" puts it on the calendar; "Save for later" keeps it
// in Saved, with the option to pick a date. Neither one marks the look as worn: that happens on
// the calendar (user stories S4 and S6).
import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  RefreshCw,
  Bookmark,
  Sparkles,
  Sun,
  Droplets,
  Wind,
  Moon,
  AlertTriangle,
  CalendarDays,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { ClothingItem, SavedOutfit, CalendarEntry } from '../types';
import { getItemById, todayISO, formatLongDate } from '../store';
import { getWeatherIcon } from '../components/icons';
import { checkOutfitForWeather } from '../lib/engine';
import { toWeatherInfo } from '../lib/weather';
import { useApp } from '../lib/appContext';
import type { ConfirmationContext, Screen } from '../App';

interface Props {
  ctx: ConfirmationContext;
  items: ClothingItem[];
  onBack: () => void;
  onSaveOutfit: (outfit: SavedOutfit) => void;
  onAddToCalendar: (entry: Omit<CalendarEntry, 'id'>) => void;
  onNavigate: (s: Screen) => void;
}

type Phase = 'weather' | 'kept' | 'saved' | 'savedWithCalendar';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function ConfirmationScreen({
  ctx,
  items,
  onBack,
  onSaveOutfit,
  onAddToCalendar,
  onNavigate,
}: Props) {
  const { weatherFor, fmt, fmtShort, settings } = useApp();
  const today = todayISO();
  // A look asked for a later day ("dinner Friday") is planned for that day, not today.
  const planDate = ctx.planDate && ctx.planDate > today ? ctx.planDate : today;
  const forToday = planDate === today;
  // Real forecast for that day, or the weather the user described when asking.
  const weather = ctx.weather !== undefined ? ctx.weather : weatherFor(planDate);
  const WeatherIcon = getWeatherIcon(weather?.icon ?? 'cloud');
  const outfitItems = ctx.slots
    .map((slot) => getItemById(items, slot.itemId))
    .filter((item): item is ClothingItem => !!item);
  const check = weather ? checkOutfitForWeather(outfitItems, items, weather, ctx.occasionId, fmt) : null;
  const [phase, setPhase] = useState<Phase>('weather');
  const [showToast, setShowToast] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerDate, setPickerDate] = useState<string>(planDate);

  // Date picker state
  const todayDate = new Date(today + 'T00:00:00');
  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDate.getMonth());

  const calendarDays: Array<{ date: string | null; dayNum: number }> = [];
  const firstDay = new Date(viewYear, viewMonth, 1);
  const lastDay = new Date(viewYear, viewMonth + 1, 0);
  for (let i = 0; i < firstDay.getDay(); i++) calendarDays.push({ date: null, dayNum: 0 });
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const date = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    calendarDays.push({ date, dayNum: d });
  }

  const goPrevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const goNextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  // Keep Outfit: adds to the calendar for the plan date (usually today), does NOT mark as worn
  const handleKeepOutfit = () => {
    onAddToCalendar({
      savedOutfitId: ctx.outfitId,
      date: planDate,
      occasionId: ctx.occasionId,
      occasionLabel: ctx.occasionLabel,
      outfitName: ctx.outfitName,
      slots: ctx.slots,
      addedAt: Date.now(),
      worn: false,
    });
    setShowToast('kept');
    setPhase('kept');
    setTimeout(() => setShowToast(null), 1600);
  };

  // Save Outfit: saves to Saved section immediately
  const handleSaveOutfit = () => {
    const savedOutfit: SavedOutfit = {
      id: `saved-${Date.now()}`,
      outfitId: ctx.outfitId,
      occasionId: ctx.occasionId,
      occasionLabel: ctx.occasionLabel,
      name: ctx.outfitName,
      slots: ctx.slots,
      weather: weather && check ? toWeatherInfo(weather, check.note) : undefined,
      savedAt: Date.now(),
    };
    onSaveOutfit(savedOutfit);
    setShowToast('saved');
    setPhase('saved');
    setTimeout(() => setShowToast(null), 1600);
  };

  // After saving, optionally add to calendar with a chosen date
  const handleAddToCalendar = () => {
    onAddToCalendar({
      savedOutfitId: ctx.outfitId,
      date: pickerDate,
      occasionId: ctx.occasionId,
      occasionLabel: ctx.occasionLabel,
      outfitName: ctx.outfitName,
      slots: ctx.slots,
      addedAt: Date.now(),
      worn: false,
    });
    setShowDatePicker(false);
    setShowToast('calendar');
    setPhase('savedWithCalendar');
    setTimeout(() => {
      setShowToast(null);
      onNavigate('calendar');
    }, 1600);
  };

  const handleSkipCalendar = () => {
    setShowDatePicker(false);
    onNavigate('saved');
  };

  return (
    <div className="animate-fade-in min-h-screen">
      {/* Header */}
      <div className="px-6 pt-14 pb-2">
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-white border border-cream-400 flex items-center justify-center hover:border-ink-300 transition-colors"
          >
            <ArrowLeft size={18} className="text-ink-800" />
          </button>
          <span className="text-[11px] font-semibold uppercase tracking-[0.26em] text-clay-600">{ctx.occasionLabel}</span>
          <span aria-hidden="true" className="gold-rule flex-1 h-px" />
        </div>
        <h1 className="text-[38px] font-serif text-ink-900 leading-[1.04] text-balance">
          {ctx.outfitName}
        </h1>
        <p className="font-serif italic text-base text-ink-500 mt-3">
          {weather ? "Here's your outfit, checked against the weather." : "Here's your outfit."}
        </p>
      </div>

      {/* Weather card */}
      <div className="px-6 pt-4">
        {weather && check ? (
          <div className="home-cover relative overflow-hidden rounded-[2rem] p-6 shadow-[0_24px_44px_-22px_rgba(30,26,22,0.8)]" data-testid="weather-card">
            <div className="absolute -right-4 -top-4 opacity-10">
              <WeatherIcon size={120} className="text-cream-50" strokeWidth={1} />
            </div>
            <div className="relative">
              <div className="flex items-center gap-2 mb-1">
                <WeatherIcon size={18} className="text-gold-300" />
                <span className="text-[11px] uppercase tracking-[0.26em] text-gold-300 font-semibold">
                  {weather.stated ? 'Weather you described' : forToday ? "Today's weather" : `Forecast for ${formatLongDate(planDate)}`}
                </span>
              </div>
              <div className="flex items-baseline gap-3 mt-3">
                <span className="text-[76px] leading-[0.9] font-serif text-cream-50">{fmtShort(weather.highC)}</span>
                <span className="text-lg text-cream-300">/ {fmt(weather.lowC)}</span>
              </div>
              <p className="text-sm text-cream-200 mt-1">
                {weather.condition}
                {!weather.stated && ` · ${settings.city.name}`}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-4">
                <div className="flex items-center gap-1.5">
                  <Sun size={14} className="text-gold-300" />
                  <span className="text-xs text-cream-300">High {fmtShort(weather.highC)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Moon size={14} className="text-cream-300" />
                  <span className="text-xs text-cream-300">Low {fmtShort(weather.lowC)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Droplets size={14} className="text-cream-300" />
                  <span className="text-xs text-cream-300">{Math.round(weather.rainChance)}% rain</span>
                </div>
                {!weather.stated && (
                  <div className="flex items-center gap-1.5">
                    <Wind size={14} className="text-cream-300" />
                    <span className="text-xs text-cream-300">
                      {settings.unit === 'F' ? `${Math.round(weather.windKph * 0.621)} mph` : `${Math.round(weather.windKph)} km/h`}
                    </span>
                  </div>
                )}
              </div>
              <div className={`mt-5 p-3.5 rounded-2xl border ${check.ok ? 'bg-cream-50/[0.08] border-cream-50/15' : 'bg-gold-300/20 border-gold-300/40'}`}>
                <div className="flex items-start gap-2">
                  {check.ok ? (
                    <Sparkles size={14} className="text-gold-300 flex-shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle size={14} className="text-gold-300 flex-shrink-0 mt-0.5" />
                  )}
                  <p className="text-xs text-cream-100 leading-relaxed" data-testid="weather-check">{check.note}</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl bg-cream-200/70 border border-cream-300/60 p-5 flex items-start gap-3">
            <WeatherIcon size={20} className="text-ink-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-ink-700">No forecast for this day</p>
              <p className="text-xs text-ink-400 mt-0.5 leading-relaxed">
                {forToday
                  ? 'The forecast could not be loaded. You can set your city on the Profile screen.'
                  : 'Forecasts only reach about two weeks ahead.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Outfit items preview */}
      <div className="px-6 pt-6">
        <h3 className="text-[11px] font-sans font-semibold text-ink-500 uppercase tracking-[0.28em] mb-4 mt-3">
          Your outfit
        </h3>
        <div className="grid grid-cols-2 gap-3 stagger">
          {ctx.slots.map((slot) => {
            const item = getItemById(items, slot.itemId);
            if (!item) return null;
            return (
              <div key={`${slot.role}-${slot.itemId}`} className="relative rounded-[1.5rem] overflow-hidden bg-cream-200 shadow-[0_16px_28px_-18px_rgba(30,26,22,0.6)]">
                <div className="aspect-[4/5] bg-cream-200 overflow-hidden">
                  <img src={item.image} alt={item.name} loading="lazy" className="w-full h-full object-cover" />
                </div>
                <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-12 bg-[linear-gradient(180deg,rgba(30,26,22,0)_0%,rgba(30,26,22,0.9)_72%)]">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-gold-300 font-semibold">{slot.role}</p>
                  <h4 className="text-[15px] leading-tight text-cream-50 mt-1 truncate">{item.name}</h4>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions — changes based on phase */}
      <div className="px-6 pt-6 pb-8 space-y-3">
        {phase === 'weather' && (
          <>
            <p className="text-sm text-ink-400 text-center">
              {check && !check.ok ? 'Wear it anyway, or go back and change a piece.' : 'Happy with it?'}
            </p>
            <div>
              <button
                onClick={handleKeepOutfit}
                aria-describedby="wear-today-hint"
                className="w-full py-[1.125rem] rounded-full text-[15px] font-medium tracking-wide transition-all flex items-center justify-center gap-2 home-cover text-cream-50 shadow-[0_18px_30px_-16px_rgba(30,26,22,0.8)]"
              >
                <CalendarDays size={18} />
                {forToday ? 'Wearing this today' : `Plan for ${formatLongDate(planDate)}`}
              </button>
              <p id="wear-today-hint" className="text-xs text-ink-400 text-center mt-1.5">
                {forToday ? "Puts it on today's calendar." : 'Puts it on the calendar for that day.'} Mark it worn there once you've worn it.
              </p>
            </div>
            <div>
              <button
                onClick={handleSaveOutfit}
                aria-describedby="save-later-hint"
                className="w-full py-4 rounded-full text-sm font-medium transition-all flex items-center justify-center gap-2 bg-clay-600 text-cream-50 hover:bg-clay-700"
              >
                <Bookmark size={18} fill="currentColor" />
                Save for later
              </button>
              <p id="save-later-hint" className="text-xs text-ink-400 text-center mt-1.5">
                Keeps it in Saved Looks. You can pick a day for it next.
              </p>
            </div>
            <button
              onClick={onBack}
              className="w-full py-4 rounded-full border border-ink-300 text-ink-800 text-sm font-medium hover:bg-cream-200/60 transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw size={18} />
              Make a change
            </button>
          </>
        )}

        {phase === 'kept' && (
          <>
            <div className="p-5 bg-[linear-gradient(150deg,#4F6A3E_0%,#374C2B_100%)] rounded-[1.75rem] flex items-center gap-4 shadow-[0_20px_34px_-20px_rgba(55,76,43,0.9)]">
              <Check size={20} strokeWidth={2.6} className="w-11 h-11 p-3 rounded-full bg-cream-50 text-[#374C2B] flex-shrink-0" />
              <div>
                <p className="font-serif text-xl text-cream-50 leading-tight">Added to your calendar</p>
                <p className="text-xs text-sage-100 mt-1 leading-relaxed">
                  Planned for {formatLongDate(planDate)}. Mark it worn on the calendar once you've worn it.
                </p>
              </div>
            </div>
            <button
              onClick={handleSaveOutfit}
              className="w-full py-4 bg-clay-600 text-cream-50 rounded-full text-sm font-medium hover:bg-clay-700 transition-colors flex items-center justify-center gap-2"
            >
              <Bookmark size={18} fill="currentColor" />
              Also save for later
            </button>
            <button
              onClick={() => onNavigate('calendar')}
              className="w-full py-4 rounded-full border border-ink-300 text-ink-800 text-sm font-medium hover:bg-cream-200/60 transition-colors flex items-center justify-center gap-2"
            >
              View calendar
            </button>
          </>
        )}

        {phase === 'saved' && !showDatePicker && (
          <>
            <div className="p-5 bg-[linear-gradient(150deg,#8A5339_0%,#6E4129_100%)] rounded-[1.75rem] flex items-center gap-4 shadow-[0_20px_34px_-20px_rgba(110,65,41,0.9)]">
              <Check size={20} strokeWidth={2.6} className="w-11 h-11 p-3 rounded-full bg-cream-50 text-clay-700 flex-shrink-0" />
              <div>
                <p className="font-serif text-xl text-cream-50 leading-tight">Saved for later</p>
                <p className="text-xs text-clay-100 mt-1 leading-relaxed">
                  Find it anytime in your Saved Looks
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowDatePicker(true)}
              className="w-full py-4 rounded-full text-sm font-medium flex items-center justify-center gap-2 home-cover text-cream-50 shadow-[0_18px_30px_-16px_rgba(30,26,22,0.8)]"
            >
              <CalendarDays size={18} />
              Add to calendar?
            </button>
            <button
              onClick={() => onNavigate('saved')}
              className="w-full py-4 rounded-full border border-ink-300 text-ink-800 text-sm font-medium hover:bg-cream-200/60 transition-colors flex items-center justify-center gap-2"
            >
              No thanks — view saved
            </button>
          </>
        )}

        {phase === 'saved' && showDatePicker && (
          <div className="animate-slide-up">
            <div className="bg-white rounded-3xl border border-cream-200/60 p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-serif text-ink-900">Choose a date</h3>
                <button
                  onClick={() => setShowDatePicker(false)}
                  className="w-8 h-8 rounded-full bg-cream-200 flex items-center justify-center"
                >
                  <X size={16} className="text-ink-600" />
                </button>
              </div>

              {/* Month nav */}
              <div className="flex items-center justify-between mb-3">
                <button onClick={goPrevMonth} className="w-9 h-9 rounded-full bg-cream-200 flex items-center justify-center hover:bg-cream-300 transition-colors">
                  <ChevronLeft size={18} className="text-ink-600" />
                </button>
                <span className="text-sm font-medium text-ink-700">{MONTH_NAMES[viewMonth]} {viewYear}</span>
                <button onClick={goNextMonth} className="w-9 h-9 rounded-full bg-cream-200 flex items-center justify-center hover:bg-cream-300 transition-colors">
                  <ChevronRight size={18} className="text-ink-600" />
                </button>
              </div>

              {/* DOW header */}
              <div className="grid grid-cols-7 gap-1 mb-1">
                {DOW.map((d, i) => (
                  <div key={i} className="text-center text-[9px] font-medium text-ink-300 uppercase py-1">{d}</div>
                ))}
              </div>

              {/* Days */}
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((day, i) => {
                  if (!day.date) return <div key={i} className="aspect-square" />;
                  const isToday = day.date === today;
                  const isSelected = day.date === pickerDate;
                  return (
                    <button
                      key={i}
                      onClick={() => { if (day.date) setPickerDate(day.date); }}
                      className={`aspect-square rounded-lg flex items-center justify-center text-xs font-medium transition-all ${
                        isSelected
                          ? 'bg-ink-900 text-cream-50'
                          : isToday
                          ? 'bg-cream-300 text-ink-900'
                          : 'text-ink-500 hover:bg-cream-200'
                      }`}
                    >
                      {day.dayNum}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-cream-200">
                <p className="text-xs text-ink-400 mb-3">
                  Outfit will be planned for <span className="font-medium text-ink-700">{formatLongDate(pickerDate)}</span>
                </p>
                <button
                  onClick={handleAddToCalendar}
                  className="w-full py-3.5 bg-ink-900 text-cream-50 rounded-2xl text-sm font-medium hover:bg-ink-800 transition-colors flex items-center justify-center gap-2"
                >
                  <CalendarDays size={18} />
                  Add to calendar
                </button>
                <button
                  onClick={handleSkipCalendar}
                  className="w-full mt-2 py-3 text-ink-400 text-sm font-medium hover:text-ink-600 transition-colors"
                >
                  Skip — just save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Toast overlays */}
      {showToast === 'kept' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/90 backdrop-blur-md animate-fade-in">
          <div className="text-center animate-scale-in">
            <div className="w-24 h-24 rounded-full bg-sage-500 border-2 border-cream-50/40 flex items-center justify-center mx-auto mb-6 animate-pop success-ring">
              <CalendarDays size={32} className="text-cream-50" />
            </div>
            <h2 className="text-[34px] leading-tight font-serif text-cream-50">{forToday ? 'Planned for today!' : 'On your calendar!'}</h2>
            <p className="text-sm text-cream-300 mt-2">See it on your calendar</p>
          </div>
        </div>
      )}
      {showToast === 'saved' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/90 backdrop-blur-md animate-fade-in">
          <div className="text-center animate-scale-in">
            <div className="w-24 h-24 rounded-full bg-clay-500 border-2 border-cream-50/40 flex items-center justify-center mx-auto mb-6">
              <Bookmark size={32} className="text-cream-50" fill="currentColor" />
            </div>
            <h2 className="text-[34px] leading-tight font-serif text-cream-50">Saved for later!</h2>
            <p className="text-sm text-cream-300 mt-2">Find it anytime in your Saved Looks</p>
          </div>
        </div>
      )}
      {showToast === 'calendar' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/90 backdrop-blur-md animate-fade-in">
          <div className="text-center animate-scale-in">
            <div className="w-24 h-24 rounded-full bg-sage-500 border-2 border-cream-50/40 flex items-center justify-center mx-auto mb-6">
              <CalendarDays size={32} className="text-cream-50" />
            </div>
            <h2 className="text-[34px] leading-tight font-serif text-cream-50">Added to calendar!</h2>
            <p className="text-sm text-cream-300 mt-2">
              Planned for {formatLongDate(pickerDate)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
