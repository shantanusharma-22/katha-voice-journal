import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Cloud, Home, Lock, Mic, Search, Settings, Sparkles } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, MoodKey, RecapScope, RecapSummary, TabId } from './types';
import { ensureEntryCategorized } from './lib/categorizer';
import { computeCurrentStreak, formatDurationHuman, formatMonthKey, getTodayKey, parseDateKey } from './lib/dateUtils';
import { clearCachedRecaps, deleteEntry, deleteSampleEntries, getAllEntries, getAudioBlob, getCachedRecap, loadSettings, saveCachedRecap, saveEntriesBatch, saveEntryWithAudio, saveSettings } from './lib/storage';
import { analyzeTranscript, generateLocalRecap } from './lib/recapEngine';
import { generateRecap, isAiProviderReady, transcribeAudioWithCloud } from './lib/aiClient';
import { appendAudioBlobs } from './lib/audioConcat';
import { cleanAudioBlob } from './lib/audioCleanup';
import { parseJournalImportJson } from './lib/export';
import { buildVaultPayload, decryptVault, encryptVault, parsePlainVaultPayload } from './lib/cryptoSync';
import { downloadDriveBackup, DriveAuthError, findLatestDriveBackup, requestDriveAccessToken, revokeDriveToken, uploadDriveBackup } from './lib/googleDrive';
import { buildSampleSeed } from './lib/sampleData';
import { loadLockConfig, type LockConfig } from './lib/privacyLock';
import { TodayView } from './components/TodayView';
import { CalendarView } from './components/CalendarView';
import { RecapsView } from './components/RecapsView';
import { SearchModal } from './components/SearchModal';
import { SettingsModal } from './components/SettingsModal';
import { LockScreen } from './components/LockScreen';
import { LandingView } from './components/LandingView';

const sortDesc = (list: JournalEntry[]) => [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; shortcut: string }> = [
  { id: 'today', label: 'Today', icon: Mic, shortcut: '1' },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: '2' },
  { id: 'recaps', label: 'Recaps', icon: Sparkles, shortcut: '3' },
];
const BrandMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" stroke="#8c7e71" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="3" fill="#e09a4e" />
  </svg>
);

export default function App() {
  const todayKey = useMemo(() => getTodayKey(), []);
  const todayDate = useMemo(() => parseDateKey(todayKey), [todayKey]);

  const [tab, setTab] = useState<TabId>('today');
  const [showLanding, setShowLanding] = useState(() =>
    typeof window !== 'undefined' && (window.location.hash === '#landing' || new URLSearchParams(window.location.search).get('view') === 'landing'),
  );
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [viewMonth, setViewMonth] = useState({ year: todayDate.getFullYear(), monthIndex: todayDate.getMonth() });
  const [highlightQuery, setHighlightQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchSeed, setSearchSeed] = useState<{ q: string; cat: CategoryKey | 'all' }>({ q: '', cat: 'all' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockConfig, setLockConfig] = useState<LockConfig | null>(() => loadLockConfig());
  const [isLocked, setIsLocked] = useState(() => Boolean(loadLockConfig()));

  const [recapScope, setRecapScope] = useState<RecapScope>('month');
  const [recapPeriodKey, setRecapPeriodKey] = useState(formatMonthKey(todayDate.getFullYear(), todayDate.getMonth()));
  const [aiRecap, setAiRecap] = useState<RecapSummary | null>(null);
  const [recapBusy, setRecapBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState(false);
  const [recordSignal, setRecordSignal] = useState(0);

  // In-memory Google Drive session (token & passphrase never persisted)
  const [driveAuth, setDriveAuth] = useState<{ token: string; expiresAt: number } | null>(null);
  const [drivePassphrase, setDrivePassphrase] = useState('');
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [driveRevision, setDriveRevision] = useState(0);
  const driveSyncRef = useRef({ timer: 0, inFlight: false, rev: 0, lastRev: 0 });
  driveSyncRef.current.rev = driveRevision;
  const driveConnected = Boolean(driveAuth && Date.now() < driveAuth.expiresAt);

  const showToast = useCallback((msg: string) => setToast(msg), []);
  const openSearch = (q = '', cat: CategoryKey | 'all' = 'all') => { setSearchSeed({ q, cat }); setSearchOpen(true); };
  const handleSaveSettings = (next: AppSettings) => { setSettings(next); saveSettings(next); };
  const patchDriveSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => { const next = { ...prev, ...patch }; saveSettings(next); return next; });
  }, []);
  const resetRecaps = async () => { await clearCachedRecaps(); setAiRecap(null); };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial load + category migration + one-time sample seed
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const existing = await getAllEntries();
        if (existing.length) {
          const migrated: JournalEntry[] = [], dirty: JournalEntry[] = [];
          for (const item of existing) {
            const { entry, changed } = ensureEntryCategorized(item);
            migrated.push(entry);
            if (changed) dirty.push(entry);
          }
          if (dirty.length) await saveEntriesBatch(dirty);
          if (active) setEntries(sortDesc(migrated));
        } else if (!loadSettings().samplesCleared) {
          const { entries: seed, audioMap } = buildSampleSeed();
          await saveEntriesBatch(seed, audioMap);
          if (active) setEntries(sortDesc(seed));
        }
      } catch {
        showToast('Could not access local journal storage');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [showToast]);

  // Auto-lock after background timeout
  useEffect(() => {
    if (!lockConfig || isLocked) return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= (lockConfig.autoLockMinutes || 5) * 60_000) setIsLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [lockConfig, isLocked]);

  // Keyboard shortcuts
  useEffect(() => {
    if (lockConfig && isLocked) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setSearchSeed({ q: '', cat: 'all' }); setSearchOpen((v) => !v); return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable || searchOpen || settingsOpen) return;
      const k = e.key.toLowerCase();
      if (k === 'r' && tab === 'today' && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setRecordSignal((n) => n + 1); }
      else if (k === '1') setTab('today');
      else if (k === '2') setTab('calendar');
      else if (k === '3') setTab('recaps');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, searchOpen, settingsOpen, lockConfig, isLocked]);

  useEffect(() => {
    let cancelled = false;
    setAiNotice(null); setAiRecap(null);
    getCachedRecap(`${recapScope}:${recapPeriodKey}`)
      .then((c) => { if (!cancelled && c && c.source !== 'local') setAiRecap(c); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [recapScope, recapPeriodKey]);

  const localRecap = useMemo(() => generateLocalRecap(entries, recapScope, recapPeriodKey), [entries, recapScope, recapPeriodKey]);
  const activeRecap =
    aiRecap && aiRecap.id === `${recapScope}:${recapPeriodKey}` && aiRecap.entryCount === localRecap.entryCount && Array.isArray(aiRecap.categoryBreakdown) && Array.isArray(aiRecap.upcomingPlans)
      ? aiRecap : localRecap;
  const todayEntry = useMemo(() => entries.find((e) => e.date === todayKey) ?? null, [entries, todayKey]);
  const recentEntries = useMemo(() => entries.filter((e) => e.date !== todayKey).slice(0, 5), [entries, todayKey]);
  const totalDuration = useMemo(() => entries.reduce((s, e) => s + e.duration, 0), [entries]);
  const streak = useMemo(() => computeCurrentStreak(entries.map((e) => e.date), todayKey), [entries, todayKey]);

  // Nightly reminder scheduler
  useEffect(() => {
    if (!settings.reminderEnabled || todayEntry || (lockConfig && isLocked)) {
      if (todayEntry) setReminderBanner(false);
      return;
    }
    const check = () => {
      if (settings.lastRemindedDate === todayKey) return;
      const [h, m] = (settings.reminderTime || '21:30').split(':').map(Number);
      const now = new Date();
      if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
      setReminderBanner(true);
      handleSaveSettings({ ...settings, lastRemindedDate: todayKey });
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try { new Notification('Katha — Evening check-in', { body: 'Record one short voice note before the day ends.' }); } catch { /* ignore */ }
      }
    };
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [settings, todayEntry, todayKey, lockConfig, isLocked]);

  // Google Drive sync helpers
  const handleDriveError = useCallback((err: unknown, fallback: string, silent = false) => {
    if (err instanceof DriveAuthError) setDriveAuth(null);
    const msg = err instanceof Error ? err.message : fallback;
    setDriveStatus(msg);
    if (!silent) showToast(err instanceof DriveAuthError ? 'Google Drive session expired' : msg);
  }, [showToast]);

  const activeDriveToken = useCallback((silent = false) => {
    if (driveAuth && Date.now() < driveAuth.expiresAt) return driveAuth.token;
    if (!silent) { setDriveAuth(null); setDriveStatus('Session expired — click Connect Google Drive'); }
    return null;
  }, [driveAuth]);

  const runDriveBackup = useCallback(async (silent = false) => {
    const token = activeDriveToken(silent);
    if (driveSyncRef.current.inFlight || !token || !entries.length) return;
    if (settings.googleDriveEncrypt && drivePassphrase.length < 8) {
      if (!silent) setDriveStatus('Enter an 8+ character encryption passphrase to back up');
      return;
    }
    const snapRev = driveSyncRef.current.rev;
    driveSyncRef.current.inFlight = true; setDriveSyncing(true);
    try {
      const payload = await buildVaultPayload(entries, true);
      const content = settings.googleDriveEncrypt ? await encryptVault(payload, drivePassphrase) : JSON.stringify(payload);
      const meta = await uploadDriveBackup({ token, content, encrypted: settings.googleDriveEncrypt, existingFileId: settings.googleDriveFileId || undefined });
      driveSyncRef.current.lastRev = snapRev;
      patchDriveSettings({ googleDriveLastBackupAt: Date.now(), googleDriveFileId: meta.id || settings.googleDriveFileId });
      setDriveStatus(`Backed up ${entries.length} ${entries.length === 1 ? 'note' : 'notes'} (${Math.max(1, Math.round(content.length / 1024))} KB)${settings.googleDriveEncrypt ? ' · encrypted' : ''}`);
      if (!silent) showToast('Backed up to Google Drive');
    } catch (err) { handleDriveError(err, 'Google Drive backup failed', silent); }
    finally { driveSyncRef.current.inFlight = false; setDriveSyncing(false); }
  }, [activeDriveToken, drivePassphrase, entries, handleDriveError, patchDriveSettings, settings.googleDriveEncrypt, settings.googleDriveFileId, showToast]);

  useEffect(() => {
    const s = driveSyncRef.current;
    if (!settings.googleDriveAutoBackup || !driveConnected || !driveRevision || driveRevision === s.lastRev) return;
    if (settings.googleDriveEncrypt && drivePassphrase.length < 8) return setDriveStatus('Auto-backup paused — enter encryption passphrase in Settings');
    window.clearTimeout(s.timer);
    s.timer = window.setTimeout(() => void runDriveBackup(true), 4000);
    return () => window.clearTimeout(s.timer);
  }, [driveRevision, driveConnected, drivePassphrase, settings.googleDriveAutoBackup, settings.googleDriveEncrypt, runDriveBackup]);

  const handleConnectDrive = async () => {
    setDriveSyncing(true); setDriveStatus(null);
    try {
      const auth = await requestDriveAccessToken(settings.googleDriveClientId, true);
      setDriveAuth({ token: auth.accessToken, expiresAt: auth.expiresAt });
      const existing = await findLatestDriveBackup(auth.accessToken).catch(() => null);
      if (existing?.id) patchDriveSettings({ googleDriveFileId: existing.id });
      setDriveStatus(existing?.id ? `Connected · found backup (${existing.name})` : 'Connected to Google Drive appDataFolder');
      showToast('Google Drive connected');
    } catch (err) { handleDriveError(err, 'Could not connect Google Drive'); }
    finally { setDriveSyncing(false); }
  };

  const handleDisconnectDrive = () => {
    revokeDriveToken(driveAuth?.token ?? null);
    setDriveAuth(null); setDrivePassphrase(''); setDriveStatus('Disconnected'); showToast('Google Drive disconnected');
  };

  const handleRestoreEntriesWithAudio = async (restored: JournalEntry[], audioMap: Map<string, Blob>) => {
    const normalized = restored.map((item) => ensureEntryCategorized(item).entry);
    await saveEntriesBatch(normalized, audioMap);
    await resetRecaps();
    const byDate = new Map(entries.map((e) => [e.date, e]));
    normalized.forEach((e) => byDate.set(e.date, e));
    setEntries(sortDesc(Array.from(byDate.values())));
    showToast(`Restored ${normalized.length} ${normalized.length === 1 ? 'note' : 'notes'}`);
    return normalized.length;
  };

  const handleRestoreDrive = async () => {
    const token = activeDriveToken();
    if (!token) return;
    setDriveSyncing(true); setDriveStatus(null);
    try {
      const meta = await findLatestDriveBackup(token);
      if (!meta) return setDriveStatus('No backup found in Google Drive appDataFolder yet');
      const raw = await downloadDriveBackup(token, meta.id);
      const restored = meta.name.endsWith('.enc') ? await decryptVault(raw, drivePassphrase) : parsePlainVaultPayload(raw);
      const count = await handleRestoreEntriesWithAudio(restored.entries, restored.audioMap);
      setDriveStatus(`Restored ${count} notes + ${restored.audioMap.size} audio clips from Drive`);
    } catch (err) { handleDriveError(err, 'Google Drive restore failed'); }
    finally { setDriveSyncing(false); }
  };

  const commitEntry = async (updated: JournalEntry, msg: string, audio?: Blob) => {
    await saveEntryWithAudio(updated, audio);
    if (!audio) await resetRecaps();
    setEntries((prev) => prev.map((e) => (e.date === updated.date ? updated : e)));
    setDriveRevision((r) => r + 1);
    showToast(msg);
  };

  const handleSaveRecording = async (payload: { blob: Blob; mimeType: string; duration: number; peaks: number[]; transcript: string; speechSupported: boolean }, mode: 'replace' | 'append' = 'replace') => {
    const existing = mode === 'append' ? entries.find((e) => e.date === todayKey) ?? null : null;
    let blob = payload.blob, mime = payload.mimeType, duration = Math.round(payload.duration), peaks = payload.peaks;
    let transcript = payload.transcript.trim(), note = '';

    if (settings.autoCleanAudio) {
      try {
        const cleaned = await cleanAudioBlob(blob);
        blob = cleaned.blob; mime = cleaned.mimeType; duration = Math.round(cleaned.duration); peaks = cleaned.peaks;
        if (cleaned.trimmedSeconds >= 0.8) note = `Saved · trimmed ${cleaned.trimmedSeconds}s silence`;
      } catch { /* keep raw audio */ }
    }
    if (existing) {
      transcript = [existing.transcript.trim(), transcript].filter(Boolean).join(' ').trim();
      const prevBlob = existing.hasAudio ? await getAudioBlob(todayKey) : null;
      if (prevBlob) {
        const merged = await appendAudioBlobs(prevBlob, blob, peaks, existing.duration, duration);
        blob = merged.blob; mime = merged.mimeType; duration = Math.round(merged.duration); peaks = merged.peaks;
        note = merged.merged ? 'Appended to today’s note' : 'Transcript merged · kept earlier audio';
      }
    }

    const now = Date.now(), a = analyzeTranscript(transcript);
    const entry: JournalEntry = {
      date: todayKey, createdAt: existing ? existing.createdAt : now, updatedAt: now, duration, mimeType: mime, peaks,
      transcript, wordCount: a.wordCount, transcriptionStatus: transcript ? 'complete' : payload.speechSupported ? 'empty' : 'unsupported',
      mood: a.mood, moodOverride: false, primaryCategory: a.primaryCategory, categoryOverride: false,
      categoryBreakdown: a.categoryBreakdown, categorizedMoments: a.categorizedMoments,
      themes: a.themes, highlight: a.highlight, isSample: false, hasAudio: true,
    };
    await saveEntryWithAudio(entry, blob);
    await resetRecaps();
    setEntries((prev) => sortDesc([entry, ...prev.filter((e) => e.date !== entry.date)]));
    setSelectedDate(todayKey);
    setDriveRevision((r) => r + 1);
    showToast(note || 'Voice note saved');

    if (isAiProviderReady(settings) && (!transcript || settings.aiProvider === 'proxy')) {
      try {
        showToast('Transcribing recording');
        const nextText = await transcribeAudioWithCloud(blob, mime, settings);
        if (nextText) {
          const na = analyzeTranscript(nextText);
          const updated: JournalEntry = { ...entry, transcript: nextText, ...na, transcriptionStatus: 'complete', updatedAt: Date.now() };
          const latest = (await getAllEntries()).find((e) => e.date === entry.date);
          if (latest && latest.updatedAt === entry.updatedAt) {
            await saveEntryWithAudio(updated);
            setEntries((prev) => prev.map((e) => (e.date === updated.date ? updated : e)));
            setDriveRevision((r) => r + 1);
            showToast('Transcript ready');
          }
        }
      } catch { showToast('Audio saved — cloud transcription failed'); }
    }
  };

  const handleImportJson = async (rawText: string) => {
    const imported = parseJournalImportJson(rawText, new Set(entries.filter((e) => e.hasAudio).map((e) => e.date)));
    await saveEntriesBatch(imported);
    await resetRecaps();
    const byDate = new Map(entries.map((e) => [e.date, e]));
    imported.forEach((e) => byDate.set(e.date, e));
    setEntries(sortDesc(Array.from(byDate.values())));
    showToast(`Imported ${imported.length} ${imported.length === 1 ? 'note' : 'notes'}`);
    return imported.length;
  };

  const handleUpdateMood = (date: string, mood: MoodKey) => {
    const e = entries.find((x) => x.date === date);
    if (e) void commitEntry({ ...e, mood, moodOverride: true, updatedAt: Date.now() }, 'Mood updated');
  };
  const handleUpdateCategory = (date: string, category: CategoryKey) => {
    const e = entries.find((x) => x.date === date);
    if (e) void commitEntry({ ...e, primaryCategory: category, categoryOverride: true, updatedAt: Date.now() }, 'Category updated');
  };
  const handleUpdateTranscript = (date: string, transcript: string) => {
    const e = entries.find((x) => x.date === date);
    if (!e) return;
    const a = analyzeTranscript(transcript, e.mood, e.moodOverride, e.primaryCategory, e.categoryOverride);
    void commitEntry({ ...e, transcript, ...a, transcriptionStatus: transcript ? 'complete' : 'empty', updatedAt: Date.now() }, 'Transcript updated');
  };
  const handleCleanAudio = async (entry: JournalEntry) => {
    const blob = await getAudioBlob(entry.date);
    if (!blob) return showToast('Audio file not found');
    try {
      const c = await cleanAudioBlob(blob);
      await commitEntry({ ...entry, mimeType: c.mimeType, duration: Math.round(c.duration), peaks: c.peaks, updatedAt: Date.now() }, c.trimmedSeconds >= 0.5 ? `Cleaned · trimmed ${c.trimmedSeconds}s of silence` : 'Audio cleaned and normalized', c.blob);
    } catch (err) { showToast(err instanceof Error ? err.message : 'Audio cleanup failed'); }
  };
  const handleRetranscribe = async (entry: JournalEntry) => {
    const blob = await getAudioBlob(entry.date);
    if (!blob) return showToast('Audio file not found');
    try {
      const text = await transcribeAudioWithCloud(blob, entry.mimeType, settings);
      text ? handleUpdateTranscript(entry.date, text) : showToast('No speech returned from provider');
    } catch (err) { showToast(err instanceof Error ? err.message : 'Transcription failed'); }
  };
  const handleDeleteEntry = async (date: string) => {
    await deleteEntry(date); await resetRecaps();
    setEntries((prev) => prev.filter((e) => e.date !== date));
    setDriveRevision((r) => r + 1);
    showToast('Entry deleted');
  };
  const handleOpenEntry = (date: string, query = '') => {
    const p = parseDateKey(date);
    setViewMonth({ year: p.getFullYear(), monthIndex: p.getMonth() });
    setSelectedDate(date); setHighlightQuery(query); setTab('calendar');
  };
  const handleChangeRecapScope = (nextScope: RecapScope) => {
    setRecapScope(nextScope);
    if (nextScope === 'year') setRecapPeriodKey(recapPeriodKey.slice(0, 4));
    else if (recapPeriodKey.length === 4) {
      const yr = Number(recapPeriodKey);
      const match = entries.map((e) => e.date.slice(0, 7)).filter((mk) => mk.startsWith(`${yr}-`)).sort().pop();
      setRecapPeriodKey(match || formatMonthKey(yr, todayDate.getMonth()));
    }
  };
  const handleRegenerateRecap = async () => {
    setRecapBusy(true); setAiNotice(null);
    try {
      const { recap, error } = await generateRecap(entries, recapScope, recapPeriodKey, settings);
      if (error) setAiNotice(error);
      if (recap.source !== 'local') { await saveCachedRecap(recap); setAiRecap(recap); showToast(`Generated with ${recap.source === 'gemini' ? 'Gemini' : 'OpenAI'}`); }
      else { setAiRecap(null); showToast('Recap refreshed'); }
    } finally { setRecapBusy(false); }
  };
  const handleClearSamples = async () => {
    await deleteSampleEntries(); handleSaveSettings({ ...settings, samplesCleared: true });
    setAiRecap(null); setEntries((prev) => prev.filter((e) => !e.isSample)); showToast('Sample entries cleared');
  };
  const handleRestoreSamples = async () => {
    const { entries: seed, audioMap } = buildSampleSeed();
    const dates = new Set(entries.map((e) => e.date));
    const fresh = seed.filter((e) => !dates.has(e.date));
    const freshAudio = new Map<string, Blob>();
    fresh.forEach((item) => { const b = audioMap.get(item.date); if (b) freshAudio.set(item.date, b); });
    await saveEntriesBatch(fresh, freshAudio);
    handleSaveSettings({ ...settings, samplesCleared: false });
    setEntries((prev) => sortDesc([...prev, ...fresh])); showToast('Sample entries loaded');
  };

  // Hard security gate: unmount all journal DOM, audio, modals, and shortcuts while locked
  if (lockConfig && isLocked) return <LockScreen config={lockConfig} onUnlock={() => setIsLocked(false)} />;
  if (showLanding) {
    const leave = (nextTab: TabId) => {
      setShowLanding(false);
      if (window.location.hash === '#landing') window.history.replaceState(null, '', window.location.pathname);
      setTab(nextTab);
    };
    return <LandingView entries={entries} onLaunchApp={() => leave('today')} onOpenRecaps={() => leave('recaps')} />;
  }

  const sampleCount = entries.filter((e) => e.isSample).length;
  const entryActions = {
    onUpdateMood: handleUpdateMood, onUpdateCategory: handleUpdateCategory, onUpdateTranscript: handleUpdateTranscript,
    onRetranscribe: handleRetranscribe, onCleanAudio: handleCleanAudio, onDelete: handleDeleteEntry,
    onSearchTheme: (q: string) => openSearch(q), onSearchCategory: (c: CategoryKey) => openSearch('', c),
  };

  return (
    <div className="flex min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <aside className="hidden md:flex sticky top-0 h-[100dvh] w-[248px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4 py-5">
        <button type="button" onClick={() => setShowLanding(true)} title="View Katha product page" className="flex items-center gap-2 px-2 text-left hover:opacity-85 cursor-pointer">
          <BrandMark /><span className="text-[15.5px] font-semibold tracking-[-0.01em]">Katha</span><span className="text-[12px] text-[var(--text-secondary)]">कथा</span>
        </button>
        <button type="button" onClick={() => openSearch()} className="mt-5 flex h-9 w-full items-center gap-2.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2.5 text-[13px] text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--text-secondary)] cursor-pointer">
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} /><span className="flex-1 text-left">Search</span>
          <kbd className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-num text-[10px]">Ctrl K</kbd>
        </button>
        <nav aria-label="Main navigation" className="mt-6 flex flex-col gap-1">
          <span className="px-2 pb-1 text-[12px] text-[var(--text-muted)]">Journal</span>
          {NAV_ITEMS.map(({ id, label, icon: Icon, shortcut }) => {
            const active = tab === id;
            return (
              <button key={id} type="button" onClick={() => { setTab(id); if (id !== 'calendar') setHighlightQuery(''); }} aria-current={active ? 'page' : undefined} className={`group flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] transition-colors cursor-pointer ${active ? 'surface-active font-medium text-[var(--text-primary)]' : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]'}`}>
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'}`} strokeWidth={1.5} />
                <span className="flex-1 text-left">{label}</span>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100">{shortcut}</span>
              </button>
            );
          })}
        </nav>
        <div className="mt-auto space-y-2 border-t border-[var(--border-hairline)] pt-4">
          <div className="px-2 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            <div className="flex items-center justify-between"><span>{entries.length} {entries.length === 1 ? 'note' : 'notes'}</span><span>{formatDurationHuman(totalDuration)}</span></div>
            {sampleCount > 0 && <button type="button" onClick={() => setSettingsOpen(true)} className="mt-1.5 font-sans text-[11.5px] hover:text-[var(--accent)] cursor-pointer">{sampleCount} sample notes loaded</button>}
            {settings.googleDriveAutoBackup && (
              <button type="button" onClick={() => setSettingsOpen(true)} className="mt-1.5 flex items-center gap-1.5 font-sans text-[11.5px] hover:text-[var(--accent)] cursor-pointer">
                <Cloud className={`h-3 w-3 ${driveConnected ? 'text-[var(--mood-grounded)]' : 'text-[var(--text-muted)]'}`} strokeWidth={1.5} />
                <span>{driveSyncing ? 'Backing up to Drive' : driveConnected ? 'Drive backup on' : 'Drive reconnect needed'}</span>
              </button>
            )}
          </div>
          {lockConfig && <button type="button" onClick={() => setIsLocked(true)} className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] cursor-pointer"><Lock className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} /><span>Lock now</span></button>}
          <button type="button" onClick={() => setShowLanding(true)} className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] cursor-pointer"><Home className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} /><span>Overview</span></button>
          <button type="button" onClick={() => setSettingsOpen(true)} className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] cursor-pointer"><Settings className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} /><span>Settings</span></button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex md:hidden h-14 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4">
          <button type="button" onClick={() => setShowLanding(true)} className="flex items-center gap-2 cursor-pointer"><BrandMark /><span className="text-[15px] font-semibold">Katha</span><span className="text-[11.5px] text-[var(--text-secondary)]">कथा</span></button>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => openSearch()} aria-label="Search transcripts" className="flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] cursor-pointer"><Search className="h-4 w-4" strokeWidth={1.5} /></button>
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Settings" className="flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] cursor-pointer"><Settings className="h-4 w-4" strokeWidth={1.5} /></button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 sm:px-8 sm:py-8 md:pb-12">
          {reminderBanner && !todayEntry && (
            <div className="mx-auto mb-5 flex max-w-[920px] flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-4 py-2.5 text-[13px]">
              <span>Evening check-in — today’s voice note is still open</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setTab('today'); setReminderBanner(false); setRecordSignal((n) => n + 1); }} className="h-7 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Record now</button>
                <button type="button" onClick={() => setReminderBanner(false)} className="h-7 rounded-[6px] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Dismiss</button>
              </div>
            </div>
          )}
          {loading ? (
            <div className="flex h-[50vh] items-center justify-center text-[13px] text-[var(--text-muted)]">Loading journal</div>
          ) : tab === 'today' ? (
            <TodayView todayKey={todayKey} todayEntry={todayEntry} allEntries={entries} recentEntries={recentEntries} streak={streak} settings={settings} onSaveRecording={handleSaveRecording} onOpenEntry={(d) => handleOpenEntry(d)} onChangeSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })} recordSignal={recordSignal} {...entryActions} />
          ) : tab === 'calendar' ? (
            <CalendarView entries={entries} todayKey={todayKey} selectedDate={selectedDate} viewMonth={viewMonth} settings={settings} highlightQuery={highlightQuery} onChangeMonth={setViewMonth} onSelectDate={(d) => { setSelectedDate(d); setHighlightQuery(''); }} onGoRecordToday={() => setTab('today')} {...entryActions} />
          ) : (
            <RecapsView entries={entries} scope={recapScope} periodKey={recapPeriodKey} recap={activeRecap} generating={recapBusy} aiNotice={aiNotice} settings={settings} onChangeScope={handleChangeRecapScope} onChangePeriod={setRecapPeriodKey} onRegenerate={handleRegenerateRecap} onOpenEntry={(d) => handleOpenEntry(d)} onSearchTheme={entryActions.onSearchTheme} onSearchCategory={entryActions.onSearchCategory} />
          )}
        </main>
      </div>

      <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-30 flex md:hidden h-16 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)]/95 px-2 backdrop-blur-sm">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`flex h-11 min-w-[76px] flex-col items-center justify-center gap-1 rounded-[8px] text-[11px] cursor-pointer ${tab === id ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
            <Icon className="h-4.5 w-4.5" strokeWidth={1.5} /><span>{label}</span>
          </button>
        ))}
      </nav>

      <SearchModal open={searchOpen} entries={entries} speechLang={settings.speechLang} initialQuery={searchSeed.q} initialCategory={searchSeed.cat} onChangeSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })} onClose={() => setSearchOpen(false)} onSelectEntry={(d, q) => handleOpenEntry(d, q)} />
      <SettingsModal
        open={settingsOpen} settings={settings} entries={entries} onClose={() => setSettingsOpen(false)} onSaveSettings={handleSaveSettings}
        onImportJson={handleImportJson} onRestoreEntriesWithAudio={handleRestoreEntriesWithAudio}
        lockConfig={lockConfig} onChangeLockConfig={(next) => { setLockConfig(next); if (!next) setIsLocked(false); }}
        driveConnected={driveConnected} driveSyncing={driveSyncing} driveStatus={driveStatus} drivePassphrase={drivePassphrase}
        onChangeDrivePassphrase={setDrivePassphrase} onConnectDrive={handleConnectDrive} onDisconnectDrive={handleDisconnectDrive}
        onBackupDriveNow={() => runDriveBackup(false)} onRestoreDrive={handleRestoreDrive}
        onClearSamples={handleClearSamples} onRestoreSamples={handleRestoreSamples}
      />
      {toast && <div role="status" aria-live="polite" className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-2 text-[12.5px] text-[var(--text-primary)] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">{toast}</div>}
    </div>
  );
}
