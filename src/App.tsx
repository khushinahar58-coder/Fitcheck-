// The app shell: profiles and settings at the top, then one Shell per profile that owns the
// wardrobe store, the current screen and the bottom navigation. It is also where store actions
// are logged to the on-device event log (lib/events.ts) when a screen does not know enough to
// log them itself, and where the "storage full" warning is shown.
import { useState, useCallback, useEffect } from 'react';
import { Home, Shirt, Plus, Bookmark, CalendarDays } from 'lucide-react';
import { useWardrobeStore, todayISO } from './store';
import { isRarelyWorn } from './lib/wear';
import type { DayWeather, OccasionId } from './types';
import type { AskTurn } from './lib/ask';
import { AppProvider, useAppValue } from './lib/appContext';
import {
  eraseEverything,
  eraseProfileData,
  loadProfiles,
  loadSettings,
  makeProfile,
  saveProfiles,
  saveSettings,
  type AppSettings,
  type Profile,
  type ProfileState,
} from './lib/profiles';
import HomeScreen from './screens/HomeScreen';
import WardrobeScreen from './screens/WardrobeScreen';
import AddScreen from './screens/AddScreen';
import SavedScreen from './screens/SavedScreen';
import CalendarScreen from './screens/CalendarScreen';
import ProfileScreen from './screens/ProfileScreen';
import RecommendationsScreen from './screens/RecommendationsScreen';
import ConfirmationScreen from './screens/ConfirmationScreen';
import ExtractItemsScreen from './screens/ExtractItemsScreen';
import ImportPurchasesScreen from './screens/ImportPurchasesScreen';
import AskScreen from './screens/AskScreen';
import QuickAddScreen from './screens/QuickAddScreen';

export type Screen =
  | 'home'
  | 'wardrobe'
  | 'add'
  | 'saved'
  | 'calendar'
  | 'profile'
  | 'recommendations'
  | 'confirmation'
  | 'extract'
  | 'import'
  | 'ask'
  | 'quickadd';

export interface ConfirmationContext {
  occasionId: OccasionId;
  occasionLabel: string;
  outfitId: string;
  outfitName: string;
  slots: Array<{ role: string; itemId: string }>;
  planDate?: string; // the day the look is for, when it is not today
  weather?: DayWeather | null; // set when the look came from Ask FitCheck (which may use weather the user described)
  backTo?: Screen;
}

const NAV_ITEMS: Array<{ id: Screen; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'wardrobe', label: 'Wardrobe', icon: Shirt },
  { id: 'add', label: 'Add', icon: Plus },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
];

function App() {
  const [profileState, setProfileState] = useState<ProfileState>(loadProfiles);
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  // Bumped when everything is erased, so the closet is rebuilt from the starter pieces.
  const [generation, setGeneration] = useState(0);

  useEffect(() => saveProfiles(profileState), [profileState]);
  useEffect(() => saveSettings(settings), [settings]);

  const profile = profileState.profiles.find((p) => p.id === profileState.activeId) ?? profileState.profiles[0];

  const updateProfile = useCallback((id: string, changes: Partial<Profile>) => {
    setProfileState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === id ? { ...p, ...changes } : p)),
    }));
  }, []);

  const addProfile = useCallback((name: string) => {
    setProfileState((prev) => {
      const created = makeProfile(name, prev.profiles);
      return { activeId: created.id, profiles: [...prev.profiles, created] };
    });
  }, []);

  const removeProfile = useCallback((id: string) => {
    eraseProfileData(id);
    setProfileState((prev) => {
      const profiles = prev.profiles.filter((p) => p.id !== id);
      if (!profiles.length) return prev;
      return { activeId: prev.activeId === id ? profiles[0].id : prev.activeId, profiles };
    });
  }, []);

  const eraseAll = useCallback(() => {
    eraseEverything();
    setProfileState(loadProfiles());
    setSettings(loadSettings());
    setGeneration((n) => n + 1);
  }, []);

  return (
    <Shell
      // A different person means a different closet: start the screens and the store afresh.
      key={`${profile.id}-${generation}`}
      profile={profile}
      profiles={profileState.profiles}
      settings={settings}
      onSwitchProfile={(id) => setProfileState((prev) => ({ ...prev, activeId: id }))}
      onAddProfile={addProfile}
      onRemoveProfile={removeProfile}
      onUpdateProfile={updateProfile}
      onUpdateSettings={(changes) => setSettings((prev) => ({ ...prev, ...changes }))}
      onEraseAll={eraseAll}
    />
  );
}

interface ShellProps {
  profile: Profile;
  profiles: Profile[];
  settings: AppSettings;
  onSwitchProfile: (id: string) => void;
  onAddProfile: (name: string) => void;
  onRemoveProfile: (id: string) => void;
  onUpdateProfile: (id: string, changes: Partial<Profile>) => void;
  onUpdateSettings: (changes: Partial<AppSettings>) => void;
  onEraseAll: () => void;
}

function Shell({
  profile,
  profiles,
  settings,
  onSwitchProfile,
  onAddProfile,
  onRemoveProfile,
  onUpdateProfile,
  onUpdateSettings,
  onEraseAll,
}: ShellProps) {
  const [screen, setScreen] = useState<Screen>('home');
  const [selectedOccasion, setSelectedOccasion] = useState<OccasionId | null>(null);
  const [confirmationCtx, setConfirmationCtx] = useState<ConfirmationContext | null>(null);
  const [viewingSavedId, setViewingSavedId] = useState<string | null>(null);
  const [askTurns, setAskTurns] = useState<AskTurn[]>([]);

  const store = useWardrobeStore({ id: profile.id, starter: profile.starter });
  const app = useAppValue(profile, settings);
  const { track } = app;

  // Log each time saving starts failing (not on every render while it stays full).
  useEffect(() => {
    if (store.storageFull) track('storage_full', { where: 'store' });
  }, [store.storageFull, track]);

  // While changes are unsaved, ask the browser to confirm before a refresh or close loses them,
  // so the loss is never silent.
  useEffect(() => {
    if (!store.storageFull) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [store.storageFull]);

  const addToCalendar = useCallback(
    (from: 'look' | 'saved') => (entry: Parameters<typeof store.addOutfitToCalendar>[0]) => {
      store.addOutfitToCalendar(entry);
      track('look_planned', { occasion: entry.occasionId, forToday: entry.date === todayISO(), from });
    },
    [store, track]
  );

  const markWorn = useCallback(
    (entryId: string) => {
      const entry = store.calendarEntries.find((e) => e.id === entryId);
      if (!entry || entry.worn) return;
      // Checked before the wear is recorded, while the pieces still show how long they had waited.
      const rarelyWorn = entry.slots.some((s) => {
        const item = store.items.find((i) => i.id === s.itemId);
        return !!item && isRarelyWorn(item);
      });
      store.markEntryWorn(entryId);
      track('look_marked_worn', { pieces: entry.slots.length, rarelyWorn });
    },
    [store, track]
  );

  const navigate = useCallback((s: Screen) => {
    setScreen(s);
    setViewingSavedId(null);
    window.scrollTo(0, 0);
  }, []);

  const handleSelectOccasion = useCallback((id: OccasionId) => {
    setSelectedOccasion(id);
    setScreen('recommendations');
    window.scrollTo(0, 0);
  }, []);

  const handleConfirmOutfit = useCallback((ctx: ConfirmationContext) => {
    setConfirmationCtx(ctx);
    setScreen('confirmation');
    window.scrollTo(0, 0);
  }, []);

  const handleNavigateFromSaved = useCallback((s: Screen) => {
    setScreen(s);
  }, []);

  const handleViewSaved = useCallback((id: string) => {
    setViewingSavedId(id);
    setScreen('saved');
  }, []);

  const isMainScreen = ['home', 'wardrobe', 'add', 'saved', 'calendar', 'profile'].includes(screen);

  return (
    <AppProvider value={app}>
      <div className="min-h-screen bg-cream-100 text-ink-800 flex flex-col">
        <div className="mx-auto w-full max-w-md flex-1 flex flex-col relative bg-cream-50 min-h-screen shadow-sm">
          <div className="flex-1 pb-28">
            {store.storageFull && (
              // Sticky so it stays in view on long screens until the save succeeds again.
              <div
                role="alert"
                data-testid="storage-full"
                className="sticky top-0 z-[55] px-6 py-3 bg-clay-100 border-b border-clay-200 text-xs text-clay-700 leading-relaxed"
              >
                <p>
                  <strong className="font-semibold">Not saved.</strong> This browser's storage is full, so your latest
                  changes will be lost if you refresh or close the app. Remove a few pieces with photos you added and
                  FitCheck saves again on its own.
                </p>
                {screen !== 'wardrobe' && (
                  <button
                    onClick={() => navigate('wardrobe')}
                    className="mt-2 px-3 py-1.5 rounded-full bg-ink-900 text-cream-50 text-[11px] font-medium"
                  >
                    Open Wardrobe
                  </button>
                )}
              </div>
            )}
            {screen === 'home' && (
              <HomeScreen
                items={store.items}
                onSelectOccasion={handleSelectOccasion}
                onNavigate={navigate}
                todaysEntries={store.getTodaysEntries()}
              />
            )}
            {screen === 'wardrobe' && (
              <WardrobeScreen
                items={store.items}
                onUpdateItem={store.updateItem}
                onRemoveItem={store.removeItem}
                usageOf={store.usageOf}
              />
            )}
            {screen === 'add' && (
              <AddScreen
                onAddItem={store.addItem}
                onNavigate={navigate}
                currentCount={store.items.length}
              />
            )}
            {screen === 'quickadd' && (
              <QuickAddScreen
                onAddItems={(list) => {
                  store.addItems(list);
                  track('piece_added', { method: 'typed', count: list.length });
                }}
                onNavigate={navigate}
                onBack={() => navigate('add')}
                currentCount={store.items.length}
              />
            )}
            {screen === 'saved' && (
              <SavedScreen
                savedOutfits={store.savedOutfits}
                items={store.items}
                calendarEntries={store.calendarEntries}
                onRemove={store.removeSavedOutfit}
                onAddToCalendar={addToCalendar('saved')}
                onViewOutfit={handleViewSaved}
                viewingId={viewingSavedId}
                onNavigate={handleNavigateFromSaved}
                onSaveOutfit={store.saveOutfit}
              />
            )}
            {screen === 'calendar' && (
              <CalendarScreen
                entries={store.calendarEntries}
                items={store.items}
                onRemoveEntry={store.removeCalendarEntry}
                onMarkWorn={markWorn}
                onUnmarkWorn={store.unmarkEntryWorn}
                onNavigate={navigate}
              />
            )}
            {screen === 'profile' && (
              <ProfileScreen
                items={store.items}
                savedOutfits={store.savedOutfits}
                calendarEntries={store.calendarEntries}
                profiles={profiles}
                onNavigate={navigate}
                onSwitchProfile={onSwitchProfile}
                onAddProfile={onAddProfile}
                onRemoveProfile={onRemoveProfile}
                onUpdateProfile={onUpdateProfile}
                onUpdateSettings={onUpdateSettings}
                onResetCloset={store.resetCloset}
                onEraseAll={onEraseAll}
              />
            )}
            {screen === 'recommendations' && selectedOccasion && (
              <RecommendationsScreen
                occasionId={selectedOccasion}
                items={store.items}
                calendarEntries={store.calendarEntries}
                onBack={() => navigate('home')}
                onConfirmOutfit={handleConfirmOutfit}
                onNavigate={navigate}
              />
            )}
            {screen === 'ask' && (
              <AskScreen
                items={store.items}
                calendarEntries={store.calendarEntries}
                turns={askTurns}
                onTurnsChange={setAskTurns}
                onBack={() => navigate('home')}
                onConfirmOutfit={handleConfirmOutfit}
                onNavigate={navigate}
              />
            )}
            {screen === 'confirmation' && confirmationCtx && (
              <ConfirmationScreen
                ctx={confirmationCtx}
                items={store.items}
                onBack={() => setScreen(confirmationCtx.backTo ?? 'recommendations')}
                onSaveOutfit={(outfit) => {
                  store.saveOutfit(outfit);
                  track('look_saved', { occasion: outfit.occasionId, pieces: outfit.slots.length });
                }}
                onAddToCalendar={addToCalendar('look')}
                onNavigate={navigate}
              />
            )}
            {screen === 'extract' && (
              <ExtractItemsScreen
                onAddItem={(item) => {
                  store.addItem(item);
                  track('piece_added', { method: 'extracted', count: 1 });
                }}
                onNavigate={navigate}
                onBack={() => navigate('add')}
              />
            )}
            {screen === 'import' && (
              <ImportPurchasesScreen
                onAddItem={(item) => {
                  store.addItem(item);
                  track('piece_added', { method: 'imported', count: 1 });
                }}
                onNavigate={navigate}
                onBack={() => navigate('add')}
              />
            )}
          </div>

          {isMainScreen && (
            <nav
              className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-50 px-4 pointer-events-none"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
            >
              <div className="nav-float pointer-events-auto flex items-center justify-around px-2 py-2 rounded-[2rem] border border-cream-50/10">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = screen === item.id;
                  const isAdd = item.id === 'add';
                  if (isAdd) {
                    return (
                      <button
                        key={item.id}
                        onClick={() => navigate(item.id)}
                        className="flex flex-col items-center gap-1 px-3 -mt-6"
                      >
                        <div
                          className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300 ${
                            isActive ? 'scale-105' : 'hover:scale-105'
                          } bg-[linear-gradient(140deg,#E8CD96_0%,#D4A856_55%,#B8923F_100%)] border-4 border-cream-50 shadow-lg shadow-ink-900/30`}
                        >
                          <Icon size={22} className="text-ink-900" strokeWidth={2.2} />
                        </div>
                        <span className="text-[10px] font-medium text-cream-300">{item.label}</span>
                      </button>
                    );
                  }
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigate(item.id)}
                      className="flex flex-col items-center gap-1 px-3 py-1.5 group"
                    >
                      <Icon
                        size={22}
                        className={`transition-all duration-200 ${
                          isActive ? 'text-gold-300 scale-110' : 'text-ink-300 group-hover:text-cream-100'
                        }`}
                        strokeWidth={isActive ? 2.2 : 1.8}
                      />
                      <span
                        className={`text-[10px] font-medium transition-colors duration-200 ${
                          isActive ? 'text-cream-50' : 'text-ink-300'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      </div>
    </AppProvider>
  );
}

export default App;
