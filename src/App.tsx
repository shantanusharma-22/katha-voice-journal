import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Home,
  Lock,
  Mic,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettings,
  CategoryKey,
  JournalEntry,
  MoodKey,
  RecapScope,
  RecapSummary,
  TabId,
} from './types';
import { ensureEntryCategorized } from './lib/categorizer';
import {
  computeCurrentStreak,
  formatDurationHuman,
  formatMonthKey,
  getTodayKey,
  parseDateKey,
} from './lib/dateUtils';
import {
  clearCachedRecaps,
  deleteEntry,
  deleteSampleEntries,
  getAllEntries,
  getAudioBlob,
  getCachedRecap,
  loadSettings,
  saveCachedRecap,
  saveEntriesBatch,
  saveEntryWithAudio,
  saveSettings,
} from './lib/storage';
import { analyzeTranscript, generateLocalRecap } from './lib/recapEngine';
import { generateRecap, isAiProviderReady, transcribeAudioWithCloud } from './lib/aiClient';
import { appendAudioBlobs } from './lib/audioConcat';
import { cleanAudioBlob } from './lib/audioCleanup';
import { parseJournalImportJson } from './lib/export';
import { buildSampleSeed } from './lib/sampleData';
import { TodayView } from './components/TodayView';
import { CalendarView } from './components/CalendarView';
import { RecapsView } from './components/RecapsView';
import { SearchModal } from './components/SearchModal';
import { SettingsModal } from './components/SettingsModal';
import { LockScreen } from './components/LockScreen';
import { LandingView } from './components/LandingView';
import { loadLockConfig, type LockConfig } from './lib/privacyLock';

function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="#8c7e71" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3" fill="#e09a4e" />
    </svg>
  );
}

export default function App() {
  const todayKey = useMemo(() => getTodayKey(), []);
  const todayDate = useMemo(() => parseDateKey(todayKey), [todayKey]);

  const [tab, setTab] = useState<TabId>('today');
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.hash === '#landing' ||
      new URLSearchParams(window.location.search).get('view') === 'landing'
    );
  });
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  // Calendar & search state
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [viewMonth, setViewMonth] = useState<{ year: number; monthIndex: number }>({
    year: todayDate.getFullYear(),
    monthIndex: todayDate.getMonth(),
  });
  const [highlightQuery, setHighlightQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchSeedQuery, setSearchSeedQuery] = useState('');
  const [searchSeedCategory, setSearchSeedCategory] = useState<CategoryKey | 'all'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockConfig, setLockConfig] = useState<LockConfig | null>(() => loadLockConfig());
  const [isLocked, setIsLocked] = useState<boolean>(() => Boolean(loadLockConfig()));

  // Recap state
  const [recapScope, setRecapScope] = useState<RecapScope>('month');
  const [recapPeriodKey, setRecapPeriodKey] = useState<string>(
    formatMonthKey(todayDate.getFullYear(), todayDate.getMonth()),
  );
  const [aiRecapOverride, setAiRecapOverride] = useState<RecapSummary | null>(null);
  const [recapGenerating, setRecapGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  // Quiet status toast & reminder banner
  const [toast, setToast] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState(false);
  const [recordSignal, setRecordSignal] = useState(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial load from IndexedDB (seed sample entries once on first run)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const existing = await getAllEntries();
        if (existing.length > 0) {
          // Auto-backfill category metadata on older saved entries seamlessly
          const migrated: JournalEntry[] = [];
          const dirty: JournalEntry[] = [];
          for (const item of existing) {
            const { entry: nextEntry, changed } = ensureEntryCategorized(item);
            migrated.push(nextEntry);
            if (changed) dirty.push(nextEntry);
          }
          if (dirty.length > 0) {
            await saveEntriesBatch(dirty);
          }
          if (active) {
            setEntries(migrated.sort((a, b) => (a.date < b.date ? 1 : -1)));
            setLoading(false);
          }
          return;
        }
        const currentSettings = loadSettings();
        if (!currentSettings.samplesCleared) {
          const { entries: seedEntries, audioMap } = buildSampleSeed();
          await saveEntriesBatch(seedEntries, audioMap);
          if (active) {
            setEntries(seedEntries.sort((a, b) => (a.date < b.date ? 1 : -1)));
          }
        }
      } catch {
        showToast('Could not access local journal storage');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  // Auto-lock when tab sits hidden past configured timeout
  useEffect(() => {
    if (!lockConfig || isLocked) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (
        hiddenAt > 0 &&
        Date.now() - hiddenAt >= (lockConfig.autoLockMinutes || 5) * 60_000
      ) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [lockConfig, isLocked]);

  // Keyboard shortcuts (Ctrl/Cmd+K for search, R to record on Today)
  useEffect(() => {
    if (lockConfig && isLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchSeedQuery('');
        setSearchSeedCategory('all');
        setSearchOpen((v) => !v);
        return;
      }

      if (inField || searchOpen || settingsOpen) return;

      if (e.key.toLowerCase() === 'r' && tab === 'today' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setRecordSignal((n) => n + 1);
      } else if (e.key === '1') {
        setTab('today');
      } else if (e.key === '2') {
        setTab('calendar');
      } else if (e.key === '3') {
        setTab('recaps');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, searchOpen, settingsOpen, lockConfig, isLocked]);

  // Load cached AI recap when period/scope changes
  useEffect(() => {
    let cancelled = false;
    setAiNotice(null);
    setAiRecapOverride(null);
    const id = `${recapScope}:${recapPeriodKey}`;
    getCachedRecap(id)
      .then((cached) => {
        if (!cancelled && cached && cached.source !== 'local') {
          setAiRecapOverride(cached);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [recapScope, recapPeriodKey]);

  const localRecap = useMemo(
    () => generateLocalRecap(entries, recapScope, recapPeriodKey),
    [entries, recapScope, recapPeriodKey],
  );

  const activeRecap =
    aiRecapOverride &&
    aiRecapOverride.id === `${recapScope}:${recapPeriodKey}` &&
    aiRecapOverride.entryCount === localRecap.entryCount &&
    Array.isArray(aiRecapOverride.categoryBreakdown) &&
    Array.isArray(aiRecapOverride.upcomingPlans)
      ? aiRecapOverride
      : localRecap;

  const todayEntry = useMemo(
    () => entries.find((e) => e.date === todayKey) ?? null,
    [entries, todayKey],
  );

  // Nightly reminder scheduler (checks every 30s while app is open and unlocked)
  useEffect(() => {
    if (!settings.reminderEnabled || todayEntry || (lockConfig && isLocked)) {
      if (todayEntry) setReminderBanner(false);
      return;
    }
    const check = () => {
      if (settings.lastRemindedDate === todayKey) return;
      const [hStr, mStr] = (settings.reminderTime || '21:30').split(':');
      const targetMin = Number(hStr) * 60 + Number(mStr);
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (nowMin >= targetMin) {
        setReminderBanner(true);
        const updated = { ...settings, lastRemindedDate: todayKey };
        setSettings(updated);
        saveSettings(updated);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('Katha — Evening check-in', {
              body: 'Record one short voice note before the day ends.',
            });
          } catch {
            // ignore notification errors
          }
        }
      }
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [settings, todayEntry, todayKey, lockConfig, isLocked]);

  const recentEntries = useMemo(
    () => entries.filter((e) => e.date !== todayKey).slice(0, 5),
    [entries, todayKey],
  );

  const totalDuration = useMemo(
    () => entries.reduce((sum, e) => sum + e.duration, 0),
    [entries],
  );

  const streak = useMemo(
    () => computeCurrentStreak(entries.map((e) => e.date), todayKey),
    [entries, todayKey],
  );

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleSaveRecording = async (
    payload: {
      blob: Blob;
      mimeType: string;
      duration: number;
      peaks: number[];
      transcript: string;
      speechSupported: boolean;
    },
    mode: 'replace' | 'append' = 'replace',
  ) => {
    const existing = mode === 'append' ? entries.find((e) => e.date === todayKey) ?? null : null;
    let savedBlob = payload.blob;
    let savedMime = payload.mimeType;
    let savedDuration = Math.round(payload.duration);
    let savedPeaks = payload.peaks;
    let finalTranscript = payload.transcript.trim();
    let mergedAudioNote = '';

    // Optional automatic noise-cleanup & silence trimming on new recordings
    if (settings.autoCleanAudio) {
      try {
        const cleaned = await cleanAudioBlob(savedBlob);
        savedBlob = cleaned.blob;
        savedMime = cleaned.mimeType;
        savedDuration = Math.round(cleaned.duration);
        savedPeaks = cleaned.peaks;
        if (cleaned.trimmedSeconds >= 0.8) {
          mergedAudioNote = `Saved · trimmed ${cleaned.trimmedSeconds}s silence`;
        }
      } catch {
        // Keep raw audio blob untouched if browser fails to decode
      }
    }

    if (existing) {
      const combinedText = [existing.transcript.trim(), finalTranscript]
        .filter(Boolean)
        .join(' ')
        .trim();
      finalTranscript = combinedText;

      const prevBlob = existing.hasAudio ? await getAudioBlob(todayKey) : null;
      if (prevBlob) {
        const merged = await appendAudioBlobs(
          prevBlob,
          savedBlob,
          savedPeaks,
          existing.duration,
          savedDuration,
        );
        savedBlob = merged.blob;
        savedMime = merged.mimeType;
        savedDuration = Math.round(merged.duration);
        savedPeaks = merged.peaks;
        mergedAudioNote = merged.merged
          ? 'Appended to today’s note'
          : 'Transcript merged · kept earlier audio';
      }
    }

    const now = Date.now();
    const analysis = analyzeTranscript(finalTranscript);

    const entry: JournalEntry = {
      date: todayKey,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      duration: savedDuration,
      mimeType: savedMime,
      peaks: savedPeaks,
      transcript: finalTranscript,
      wordCount: analysis.wordCount,
      transcriptionStatus: finalTranscript
        ? 'complete'
        : payload.speechSupported
          ? 'empty'
          : 'unsupported',
      mood: analysis.mood,
      moodOverride: false,
      primaryCategory: analysis.primaryCategory,
      categoryOverride: false,
      categoryBreakdown: analysis.categoryBreakdown,
      categorizedMoments: analysis.categorizedMoments,
      themes: analysis.themes,
      highlight: analysis.highlight,
      isSample: false,
      hasAudio: true,
    };

    await saveEntryWithAudio(entry, savedBlob);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    setEntries((prev) => {
      const rest = prev.filter((e) => e.date !== entry.date);
      return [entry, ...rest].sort((a, b) => (a.date < b.date ? 1 : -1));
    });
    setSelectedDate(todayKey);
    showToast(mergedAudioNote || 'Voice note saved');

    // Automatically transcribe with local proxy or cloud AI for seamless mixed English/Hindi/Hinglish
    if (
      isAiProviderReady(settings) &&
      (!finalTranscript || settings.aiProvider === 'proxy')
    ) {
      try {
        showToast('Transcribing recording');
        finalTranscript = await transcribeAudioWithCloud(savedBlob, savedMime, settings);
        if (finalTranscript) {
          const nextAnalysis = analyzeTranscript(finalTranscript);
          const updated: JournalEntry = {
            ...entry,
            transcript: finalTranscript,
            wordCount: nextAnalysis.wordCount,
            mood: nextAnalysis.mood,
            primaryCategory: nextAnalysis.primaryCategory,
            categoryBreakdown: nextAnalysis.categoryBreakdown,
            categorizedMoments: nextAnalysis.categorizedMoments,
            themes: nextAnalysis.themes,
            highlight: nextAnalysis.highlight,
            transcriptionStatus: 'complete',
            updatedAt: Date.now(),
          };
          // Guard against clobbering a newer take or deleted note (check persisted record directly)
          const latest = (await getAllEntries()).find((e) => e.date === entry.date);
          if (latest && latest.updatedAt === entry.updatedAt) {
            await saveEntryWithAudio(updated);
            setEntries((prev) => prev.map((e) => (e.date === updated.date ? updated : e)));
            showToast('Transcript ready');
          }
        }
      } catch {
        showToast('Audio saved — cloud transcription failed');
      }
    }
  };

  const handleImportJson = async (rawText: string): Promise<number> => {
    const existingAudioDates = new Set(entries.filter((e) => e.hasAudio).map((e) => e.date));
    const imported = parseJournalImportJson(rawText, existingAudioDates);
    await saveEntriesBatch(imported);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    const byDate = new Map<string, JournalEntry>();
    for (const e of entries) byDate.set(e.date, e);
    for (const e of imported) byDate.set(e.date, e);
    setEntries(Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1)));
    showToast(`Imported ${imported.length} ${imported.length === 1 ? 'note' : 'notes'}`);
    return imported.length;
  };

  const handleRestoreEntriesWithAudio = async (
    restored: JournalEntry[],
    audioMap: Map<string, Blob>,
  ): Promise<number> => {
    const normalized = restored.map((item) => ensureEntryCategorized(item).entry);
    await saveEntriesBatch(normalized, audioMap);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    const byDate = new Map<string, JournalEntry>();
    for (const e of entries) byDate.set(e.date, e);
    for (const e of normalized) byDate.set(e.date, e);
    setEntries(Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1)));
    showToast(`Restored ${normalized.length} ${normalized.length === 1 ? 'note' : 'notes'}`);
    return normalized.length;
  };

  const handleUpdateMood = async (date: string, mood: MoodKey) => {
    const existing = entries.find((e) => e.date === date);
    if (!existing) return;
    const updated: JournalEntry = {
      ...existing,
      mood,
      moodOverride: true,
      updatedAt: Date.now(),
    };
    await saveEntryWithAudio(updated);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    setEntries((prev) => prev.map((e) => (e.date === date ? updated : e)));
    showToast('Mood updated');
  };

  const handleUpdateCategory = async (date: string, category: CategoryKey) => {
    const existing = entries.find((e) => e.date === date);
    if (!existing) return;
    const updated: JournalEntry = {
      ...existing,
      primaryCategory: category,
      categoryOverride: true,
      updatedAt: Date.now(),
    };
    await saveEntryWithAudio(updated);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    setEntries((prev) => prev.map((e) => (e.date === date ? updated : e)));
    showToast('Category updated');
  };

  const handleUpdateTranscript = async (date: string, transcript: string) => {
    const existing = entries.find((e) => e.date === date);
    if (!existing) return;
    const analysis = analyzeTranscript(
      transcript,
      existing.mood,
      existing.moodOverride,
      existing.primaryCategory,
      existing.categoryOverride,
    );
    const updated: JournalEntry = {
      ...existing,
      transcript,
      wordCount: analysis.wordCount,
      mood: analysis.mood,
      primaryCategory: analysis.primaryCategory,
      categoryBreakdown: analysis.categoryBreakdown,
      categorizedMoments: analysis.categorizedMoments,
      themes: analysis.themes,
      highlight: analysis.highlight,
      transcriptionStatus: transcript ? 'complete' : 'empty',
      updatedAt: Date.now(),
    };
    await saveEntryWithAudio(updated);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    setEntries((prev) => prev.map((e) => (e.date === date ? updated : e)));
    showToast('Transcript updated');
  };

  const handleCleanAudio = async (entry: JournalEntry) => {
    const blob = await getAudioBlob(entry.date);
    if (!blob) {
      showToast('Audio file not found');
      return;
    }
    try {
      const cleaned = await cleanAudioBlob(blob);
      const updated: JournalEntry = {
        ...entry,
        mimeType: cleaned.mimeType,
        duration: Math.round(cleaned.duration),
        peaks: cleaned.peaks,
        updatedAt: Date.now(),
      };
      await saveEntryWithAudio(updated, cleaned.blob);
      setEntries((prev) => prev.map((e) => (e.date === updated.date ? updated : e)));
      showToast(
        cleaned.trimmedSeconds >= 0.5
          ? `Cleaned · trimmed ${cleaned.trimmedSeconds}s of silence`
          : 'Audio cleaned and normalized',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Audio cleanup failed');
    }
  };

  const handleRetranscribe = async (entry: JournalEntry) => {
    const blob = await getAudioBlob(entry.date);
    if (!blob) {
      showToast('Audio file not found');
      return;
    }
    try {
      const text = await transcribeAudioWithCloud(blob, entry.mimeType, settings);
      if (text) {
        await handleUpdateTranscript(entry.date, text);
      } else {
        showToast('No speech returned from provider');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Transcription failed');
    }
  };

  const handleDeleteEntry = async (date: string) => {
    await deleteEntry(date);
    await clearCachedRecaps();
    setAiRecapOverride(null);
    setEntries((prev) => prev.filter((e) => e.date !== date));
    showToast('Entry deleted');
  };

  const handleOpenEntry = (date: string, query = '') => {
    const parsed = parseDateKey(date);
    setViewMonth({ year: parsed.getFullYear(), monthIndex: parsed.getMonth() });
    setSelectedDate(date);
    setHighlightQuery(query);
    setTab('calendar');
  };

  const handleSearchTheme = (themeQuery: string) => {
    setSearchSeedQuery(themeQuery);
    setSearchSeedCategory('all');
    setSearchOpen(true);
  };

  const handleSearchCategory = (category: CategoryKey) => {
    setSearchSeedQuery('');
    setSearchSeedCategory(category);
    setSearchOpen(true);
  };

  const handleChangeRecapScope = (nextScope: RecapScope) => {
    setRecapScope(nextScope);
    if (nextScope === 'year') {
      setRecapPeriodKey(recapPeriodKey.slice(0, 4));
    } else if (recapPeriodKey.length === 4) {
      const yearNum = Number(recapPeriodKey);
      const matchMonth = entries
        .map((e) => e.date.slice(0, 7))
        .filter((mk) => mk.startsWith(`${yearNum}-`))
        .sort()
        .pop();
      setRecapPeriodKey(
        matchMonth || formatMonthKey(yearNum, todayDate.getMonth()),
      );
    }
  };

  const handleRegenerateRecap = async () => {
    setRecapGenerating(true);
    setAiNotice(null);
    try {
      const { recap, error } = await generateRecap(entries, recapScope, recapPeriodKey, settings);
      if (error) setAiNotice(error);
      if (recap.source !== 'local') {
        await saveCachedRecap(recap);
        setAiRecapOverride(recap);
        showToast(`Generated with ${recap.source === 'gemini' ? 'Gemini' : 'OpenAI'}`);
      } else {
        setAiRecapOverride(null);
        showToast('Recap refreshed');
      }
    } finally {
      setRecapGenerating(false);
    }
  };

  const handleClearSamples = async () => {
    await deleteSampleEntries();
    const nextSettings = { ...settings, samplesCleared: true };
    handleSaveSettings(nextSettings);
    setAiRecapOverride(null);
    setEntries((prev) => prev.filter((e) => !e.isSample));
    showToast('Sample entries cleared');
  };

  const handleRestoreSamples = async () => {
    const { entries: seedEntries, audioMap } = buildSampleSeed();
    const existingDates = new Set(entries.map((e) => e.date));
    const filtered = seedEntries.filter((e) => !existingDates.has(e.date));
    const filteredAudio = new Map<string, Blob>();
    for (const item of filtered) {
      const b = audioMap.get(item.date);
      if (b) filteredAudio.set(item.date, b);
    }
    await saveEntriesBatch(filtered, filteredAudio);
    const nextSettings = { ...settings, samplesCleared: false };
    handleSaveSettings(nextSettings);
    setEntries((prev) => [...prev, ...filtered].sort((a, b) => (a.date < b.date ? 1 : -1)));
    showToast('Sample entries loaded');
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; shortcut: string }> = [
    { id: 'today', label: 'Today', icon: Mic, shortcut: '1' },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: '2' },
    { id: 'recaps', label: 'Recaps', icon: Sparkles, shortcut: '3' },
  ];

  const sampleCount = entries.filter((e) => e.isSample).length;

  // Hard security gate: unmount all private journal DOM, audio, modals, and shortcuts while locked
  if (lockConfig && isLocked) {
    return <LockScreen config={lockConfig} onUnlock={() => setIsLocked(false)} />;
  }

  if (showLanding) {
    return (
      <LandingView
        entries={entries}
        onLaunchApp={() => {
          setShowLanding(false);
          if (window.location.hash === '#landing') {
            window.history.replaceState(null, '', window.location.pathname);
          }
          setTab('today');
        }}
        onOpenRecaps={() => {
          setShowLanding(false);
          if (window.location.hash === '#landing') {
            window.history.replaceState(null, '', window.location.pathname);
          }
          setTab('recaps');
        }}
      />
    );
  }

  return (
    <div className="flex min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop sidebar rail */}
      <aside className="hidden md:flex w-[248px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4 py-5 sticky top-0 h-[100dvh]">
        {/* Brand (click to open Katha landing page) */}
        <button
          type="button"
          onClick={() => setShowLanding(true)}
          title="View Katha product page"
          className="flex items-center gap-2 px-2 text-left hover:opacity-85 transition-opacity cursor-pointer"
        >
          <BrandMark />
          <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Katha
          </span>
          <span className="text-[12px] text-[var(--text-secondary)]">कथा</span>
        </button>

        {/* Search trigger */}
        <button
          type="button"
          onClick={() => {
            setSearchSeedQuery('');
            setSearchSeedCategory('all');
            setSearchOpen(true);
          }}
          className="mt-5 flex h-9 w-full items-center gap-2.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2.5 text-[13px] text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--text-secondary)] transition-colors cursor-pointer"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)]">
            Ctrl K
          </kbd>
        </button>

        {/* Primary Navigation */}
        <nav aria-label="Main navigation" className="mt-6 flex flex-col gap-1">
          <span className="px-2 pb-1 text-[12px] text-[var(--text-muted)]">
            Journal
          </span>
          {navItems.map(({ id, label, icon: Icon, shortcut }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  if (id !== 'calendar') setHighlightQuery('');
                }}
                aria-current={active ? 'page' : undefined}
                className={`group flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] transition-colors cursor-pointer ${
                  active
                    ? 'surface-active font-medium text-[var(--text-primary)]'
                    : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                  }`}
                  strokeWidth={1.5}
                />
                <span className="flex-1 text-left">{label}</span>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity">
                  {shortcut}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom archive summary & settings */}
        <div className="mt-auto space-y-2 border-t border-[var(--border-hairline)] pt-4">
          <div className="px-2 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            <div className="flex items-center justify-between">
              <span>{entries.length} {entries.length === 1 ? 'note' : 'notes'}</span>
              <span>{formatDurationHuman(totalDuration)}</span>
            </div>
            {sampleCount > 0 && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="mt-1.5 font-sans text-[11.5px] text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                {sampleCount} sample notes loaded
              </button>
            )}
          </div>

          {lockConfig && (
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Lock className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
              <span>Lock now</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLanding(true)}
            className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top header */}
        <header className="flex md:hidden items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4 h-14 shrink-0">
          <button
            type="button"
            onClick={() => setShowLanding(true)}
            className="flex items-center gap-2 cursor-pointer"
          >
            <BrandMark />
            <span className="text-[15px] font-semibold text-[var(--text-primary)]">Katha</span>
            <span className="text-[11.5px] text-[var(--text-secondary)]">कथा</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSearchSeedQuery('');
                setSearchSeedCategory('all');
                setSearchOpen(true);
              }}
              aria-label="Search transcripts"
              className="flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] cursor-pointer"
            >
              <Search className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              className="flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] cursor-pointer"
            >
              <Settings className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 sm:px-8 sm:py-8 md:pb-12">
          {reminderBanner && !todayEntry && (
            <div className="mx-auto mb-5 flex max-w-[920px] flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-4 py-2.5 text-[13px]">
              <span className="text-[var(--text-primary)]">
                Evening check-in — today’s voice note is still open
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTab('today');
                    setReminderBanner(false);
                    setRecordSignal((n) => n + 1);
                  }}
                  className="h-7 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
                >
                  Record now
                </button>
                <button
                  type="button"
                  onClick={() => setReminderBanner(false)}
                  className="h-7 rounded-[6px] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {loading ? (
            <div className="flex h-[50vh] items-center justify-center text-[13px] text-[var(--text-muted)]">
              Loading journal
            </div>
          ) : tab === 'today' ? (
            <TodayView
              todayKey={todayKey}
              todayEntry={todayEntry}
              allEntries={entries}
              recentEntries={recentEntries}
              streak={streak}
              settings={settings}
              onSaveRecording={handleSaveRecording}
              onUpdateMood={handleUpdateMood}
              onUpdateCategory={handleUpdateCategory}
              onUpdateTranscript={handleUpdateTranscript}
              onRetranscribe={handleRetranscribe}
              onCleanAudio={handleCleanAudio}
              onDelete={handleDeleteEntry}
              onOpenEntry={(date) => handleOpenEntry(date)}
              onSearchTheme={handleSearchTheme}
              onSearchCategory={handleSearchCategory}
              onChangeSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })}
              recordSignal={recordSignal}
            />
          ) : tab === 'calendar' ? (
            <CalendarView
              entries={entries}
              todayKey={todayKey}
              selectedDate={selectedDate}
              viewMonth={viewMonth}
              settings={settings}
              highlightQuery={highlightQuery}
              onChangeMonth={setViewMonth}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setHighlightQuery('');
              }}
              onUpdateMood={handleUpdateMood}
              onUpdateCategory={handleUpdateCategory}
              onUpdateTranscript={handleUpdateTranscript}
              onRetranscribe={handleRetranscribe}
              onCleanAudio={handleCleanAudio}
              onDelete={handleDeleteEntry}
              onGoRecordToday={() => setTab('today')}
              onSearchTheme={handleSearchTheme}
              onSearchCategory={handleSearchCategory}
            />
          ) : (
            <RecapsView
              entries={entries}
              scope={recapScope}
              periodKey={recapPeriodKey}
              recap={activeRecap}
              generating={recapGenerating}
              aiNotice={aiNotice}
              settings={settings}
              onChangeScope={handleChangeRecapScope}
              onChangePeriod={setRecapPeriodKey}
              onRegenerate={handleRegenerateRecap}
              onOpenEntry={(date) => handleOpenEntry(date)}
              onSearchTheme={handleSearchTheme}
              onSearchCategory={handleSearchCategory}
            />
          )}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex md:hidden h-16 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)]/95 backdrop-blur-sm px-2"
      >
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex h-11 min-w-[76px] flex-col items-center justify-center gap-1 rounded-[8px] text-[11px] transition-colors cursor-pointer ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4.5 w-4.5" strokeWidth={1.5} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <SearchModal
        open={searchOpen}
        entries={entries}
        speechLang={settings.speechLang}
        initialQuery={searchSeedQuery}
        initialCategory={searchSeedCategory}
        onChangeSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })}
        onClose={() => setSearchOpen(false)}
        onSelectEntry={(date, query) => handleOpenEntry(date, query)}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        entries={entries}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onImportJson={handleImportJson}
        onRestoreEntriesWithAudio={handleRestoreEntriesWithAudio}
        lockConfig={lockConfig}
        onChangeLockConfig={(next) => {
          setLockConfig(next);
          if (!next) setIsLocked(false);
        }}
        onClearSamples={handleClearSamples}
        onRestoreSamples={handleRestoreSamples}
      />

      {/* Quiet status toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-2 text-[12.5px] text-[var(--text-primary)] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
