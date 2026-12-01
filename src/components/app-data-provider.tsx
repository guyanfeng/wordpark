"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { loadCatalog } from "@/lib/catalog/api";
import type { Catalog } from "@/lib/catalog/types";
import {
  reconcileProgress,
  setSoundEnabled,
  type ProgressSnapshot,
} from "@/lib/progress/db";
import { preloadSfx, setSfxMuted } from "@/lib/sound";

interface AppErrors {
  catalog: string | null;
  progress: string | null;
  sound: string | null;
}

interface AppDataContextValue {
  catalog: Catalog | null;
  progress: ProgressSnapshot | null;
  loading: boolean;
  catalogLoading: boolean;
  progressLoading: boolean;
  errors: AppErrors;
  updates: number;
  ready: boolean;
  refresh: () => Promise<void>;
  retryCatalog: () => Promise<void>;
  retryProgress: () => Promise<void>;
  setProgressSnapshot: (snapshot: ProgressSnapshot) => void;
  toggleSound: () => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [progress, setProgress] = useState<ProgressSnapshot | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [progressLoading, setProgressLoading] = useState(true);
  const [errors, setErrors] = useState<AppErrors>({
    catalog: null,
    progress: null,
    sound: null,
  });
  const [updates, setUpdates] = useState(0);
  const mountedRef = useRef(true);
  const requestRef = useRef(0);

  const reconcile = useCallback(async (nextCatalog: Catalog, request: number) => {
    setProgressLoading(true);
    setErrors((current) => ({ ...current, progress: null }));
    try {
      const snapshot = await reconcileProgress(nextCatalog);
      if (!mountedRef.current || request !== requestRef.current) {
        return;
      }
      setProgress(snapshot);
      setSfxMuted(!snapshot.settings.soundEnabled);
      setUpdates((value) => value + 1);
    } catch {
      if (!mountedRef.current || request !== requestRef.current) {
        return;
      }
      setErrors((current) => ({
        ...current,
        progress: "本机练习记录没有读出来",
      }));
    } finally {
      if (mountedRef.current && request === requestRef.current) {
        setProgressLoading(false);
      }
    }
  }, []);

  const loadEverything = useCallback(async () => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setCatalogLoading(true);
    setProgressLoading(true);
    setErrors({ catalog: null, progress: null, sound: null });

    let nextCatalog: Catalog;
    try {
      nextCatalog = await loadCatalog();
    } catch {
      if (!mountedRef.current || request !== requestRef.current) {
        return;
      }
      setCatalogLoading(false);
      setProgressLoading(false);
      setErrors((current) => ({
        ...current,
        catalog: "Unit 暂时没有加载出来",
      }));
      return;
    }

    if (!mountedRef.current || request !== requestRef.current) {
      return;
    }
    setCatalog(nextCatalog);
    setCatalogLoading(false);
    await reconcile(nextCatalog, request);
  }, [reconcile]);

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      void loadEverything();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      mountedRef.current = false;
      requestRef.current += 1;
    };
  }, [loadEverything]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const preload = () => preloadSfx();
    window.addEventListener("pointerdown", preload, { once: true });
    window.addEventListener("keydown", preload, { once: true });
    return () => {
      window.removeEventListener("pointerdown", preload);
      window.removeEventListener("keydown", preload);
    };
  }, []);

  const retryProgress = useCallback(async () => {
    if (!catalog) {
      await loadEverything();
      return;
    }
    const request = requestRef.current + 1;
    requestRef.current = request;
    await reconcile(catalog, request);
  }, [catalog, loadEverything, reconcile]);

  const setProgressSnapshot = useCallback((snapshot: ProgressSnapshot) => {
    setProgress(snapshot);
    setSfxMuted(!snapshot.settings.soundEnabled);
    setErrors((current) => ({ ...current, progress: null }));
    setUpdates((value) => value + 1);
  }, []);

  const toggleSound = useCallback(async () => {
    if (!progress) {
      return;
    }
    const nextEnabled = !progress.settings.soundEnabled;
    setErrors((current) => ({ ...current, sound: null }));
    try {
      await setSoundEnabled(nextEnabled);
      if (!mountedRef.current) {
        return;
      }
      setSfxMuted(!nextEnabled);
      setProgress((current) =>
        current
          ? {
              ...current,
              settings: { ...current.settings, soundEnabled: nextEnabled },
            }
          : current,
      );
      setUpdates((value) => value + 1);
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setErrors((current) => ({
        ...current,
        sound: "声音设置没有保存到本机",
      }));
    }
  }, [progress]);

  return (
    <AppDataContext.Provider
      value={{
        catalog,
        progress,
        loading: catalogLoading || progressLoading,
        catalogLoading,
        progressLoading,
        errors,
        updates,
        ready: Boolean(catalog && progress && !errors.progress),
        refresh: loadEverything,
        retryCatalog: loadEverything,
        retryProgress,
        setProgressSnapshot,
        toggleSound,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const value = useContext(AppDataContext);
  if (!value) {
    throw new Error("useAppData must be used inside AppDataProvider");
  }
  return value;
}
