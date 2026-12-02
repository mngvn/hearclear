// App-wide state: settings, progress and today's usage, persisted in the Store.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import es from '../../curriculum/es.json';
import fr from '../../curriculum/fr.json';
import { addCost, zeroCost } from '../../shared/cost';
import { applyEvent, emptyProgress, localDay, type ApplyResult, type Progress, type ProgressEvent } from '../../shared/progress';
import type { CostBreakdown, Curriculum, Lang } from '../../shared/types';
import { DEFAULT_SETTINGS, getStore, type Settings, type UsageRecord } from './store';

export const CURRICULA: Record<Lang, Curriculum> = { fr: fr as Curriculum, es: es as Curriculum };

interface AppState {
  loaded: boolean;
  settings: Settings;
  progress: Progress;
  todayUsage: UsageRecord;
  updateSettings: (patch: Partial<Settings>) => void;
  recordEvent: (e: ProgressEvent) => ApplyResult;
  addUsage: (c: Partial<CostBreakdown>) => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const store = getStore();
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [progress, setProgressState] = useState<Progress>(emptyProgress());
  // Mirror of `progress` so event handlers can apply XP rules synchronously.
  const progressRef = useRef(progress);
  const setProgress = useCallback((p: Progress) => {
    progressRef.current = p;
    setProgressState(p);
  }, []);
  const [todayUsage, setTodayUsage] = useState<UsageRecord>({ day: localDay(), cost: zeroCost() });

  useEffect(() => {
    void (async () => {
      const [s, p, u] = await Promise.all([store.getSettings(), store.getProgress(), store.getUsage(localDay())]);
      setSettings(s);
      setProgress({ ...p, dailyGoal: s.dailyGoal });
      setTodayUsage(u);
      setLoaded(true);
    })();
  }, [store, setProgress]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch, accents: { ...prev.accents, ...patch.accents } };
        void store.saveSettings(next);
        if (patch.dailyGoal !== undefined) {
          const np = { ...progressRef.current, dailyGoal: next.dailyGoal };
          setProgress(np);
          void store.saveProgress(np);
        }
        return next;
      });
    },
    [store, setProgress],
  );

  // Progress events are applied synchronously so the caller gets the XP result, then persisted.
  const recordEvent = useCallback(
    (e: ProgressEvent) => {
      const result = applyEvent(progressRef.current, e, localDay());
      setProgress(result.progress);
      void store.saveProgress(result.progress);
      return result;
    },
    [store, setProgress],
  );

  const addUsage = useCallback(
    (c: Partial<CostBreakdown>) => {
      setTodayUsage((u) => {
        const day = localDay();
        const base = u.day === day ? u.cost : zeroCost();
        const next = { day, cost: addCost(base, c) };
        void store.saveUsage(next);
        return next;
      });
    },
    [store],
  );

  const value = useMemo(
    () => ({ loaded, settings, progress, todayUsage, updateSettings, recordEvent, addUsage }),
    [loaded, settings, progress, todayUsage, updateSettings, recordEvent, addUsage],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppState outside AppStateProvider');
  return v;
}
