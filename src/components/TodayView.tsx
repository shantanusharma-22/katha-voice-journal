import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, X, ArrowUpRight, Shuffle } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES } from '../lib/categories';
import { detectLiveCategories } from '../lib/categorizer';
import { DAILY_PROMPTS, getDailyPromptIndex } from '../lib/prompts';
import {
  formatDuration,
  formatLongDate,
  formatShortDate,
  formatWeekday,
  parseDateKey,
  toDateKey,
} from '../lib/dateUtils';
import {
  isAudioRecordingSupported,
  VoiceRecorderController,
} from '../lib/audioRecorder';
import {
  isSpeechRecognitionSupported,
  LiveTranscriber,
} from '../lib/speechRecognition';
import { MOODS } from '../lib/moods';
import { EntryDetail } from './EntryDetail';

interface TodayViewProps {
  todayKey: string;
  todayEntry: JournalEntry | null;
  allEntries: JournalEntry[];
  recentEntries: JournalEntry[];
  streak: number;
  settings: AppSettings;
  onSaveRecording: (
    payload: {
      blob: Blob;
      mimeType: string;
      duration: number;
      peaks: number[];
      transcript: string;
      speechSupported: boolean;
    },
    mode: 'replace' | 'append',
  ) => Promise<void>;
  onUpdateMood: (date: string, mood: MoodKey) => void;
  onUpdateCategory: (date: string, category: CategoryKey) => void;
  onUpdateTranscript: (date: string, transcript: string) => void;
  onRetranscribe: (entry: JournalEntry) => Promise<void>;
  onCleanAudio: (entry: JournalEntry) => Promise<void>;
  onDelete: (date: string) => void;
  onOpenEntry: (date: string) => void;
  onSearchTheme: (theme: string) => void;
  onSearchCategory: (category: CategoryKey) => void;
  onChangeSpeechLang: (lang: string) => void;
  recordSignal: number;
}

const LIVE_BAR_COUNT = 48;

export function TodayView({
  todayKey,
  todayEntry,
  allEntries,
  recentEntries,
  streak,
  settings,
  onSaveRecording,
  onUpdateMood,
  onUpdateCategory,
  onUpdateTranscript,
  onRetranscribe,
  onCleanAudio,
  onDelete,
  onOpenEntry,
  onSearchTheme,
  onSearchCategory,
  onChangeSpeechLang,
  recordSignal,
}: TodayViewProps) {
  const recorderRef = useRef<VoiceRecorderController | null>(null);
  const transcriberRef = useRef<LiveTranscriber | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSignalRef = useRef(recordSignal);

  const [phase, setPhase] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle');
  const [recordMode, setRecordMode] = useState<'none' | 'replace' | 'append'>('none');
  const [promptIdx, setPromptIdx] = useState(() => getDailyPromptIndex(todayKey));
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState<number[]>(() => new Array(LIVE_BAR_COUNT).fill(0.06));
  const [level, setLevel] = useState(0);
  const [finalText, setFinalText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const micSupported = isAudioRecordingSupported();
  const speechSupported = isSpeechRecognitionSupported();

  // Clean up mic if user switches away mid-session
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      transcriberRef.current?.stop();
      recorderRef.current?.cancel();
    };
  }, []);

  // Optional keyboard shortcut trigger ('R')
  useEffect(() => {
    if (recordSignal !== lastSignalRef.current) {
      lastSignalRef.current = recordSignal;
      if (phase === 'idle') {
        if (!todayEntry || recordMode !== 'none') {
          void handleStart();
        }
      } else if (phase === 'recording' || phase === 'paused') {
        void handleStopAndSave();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordSignal]);

  const startMeterLoop = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const tick = () => {
      const rec = recorderRef.current;
      if (!rec) return;
      setElapsed(rec.getElapsedSeconds());
      setBars(rec.getBars(LIVE_BAR_COUNT));
      setLevel(rec.getLevel());
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const stopMeterLoop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setLevel(0);
  };

  const handleStart = async () => {
    if (!micSupported) {
      setErrorMsg('Audio recording is unavailable in this browser. Try Chrome, Edge, or Safari.');
      return;
    }
    setErrorMsg(null);
    setSpeechNotice(null);
    setFinalText('');
    setInterimText('');
    setElapsed(0);
    setBars(new Array(LIVE_BAR_COUNT).fill(0.06));

    const controller = new VoiceRecorderController();
    try {
      await controller.start();
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow microphone permission in your browser settings and try again.'
          : err instanceof Error && err.name === 'NotFoundError'
            ? 'No microphone was detected on this device.'
            : 'Could not start microphone recording.';
      setErrorMsg(message);
      return;
    }

    recorderRef.current = controller;
    setPhase('recording');
    startMeterLoop();

    if (speechSupported) {
      const transcriber = new LiveTranscriber(settings.speechLang, {
        onTranscript: (finalChunk, interimChunk) => {
          setFinalText(finalChunk);
          setInterimText(interimChunk);
        },
        onError: (code) => {
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setSpeechNotice('Live speech-to-text permission denied. Audio is still recording.');
          } else if (code === 'network') {
            setSpeechNotice('Live transcription paused offline. Audio is still recording.');
          }
        },
      });
      transcriber.start();
      transcriberRef.current = transcriber;
    } else {
      setSpeechNotice('Live transcription is unavailable in this browser. Audio will still be saved.');
    }
  };

  const handlePauseResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (phase === 'recording') {
      rec.pause();
      transcriberRef.current?.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      rec.resume();
      transcriberRef.current?.resume();
      setPhase('recording');
    }
  };

  const handleDiscard = () => {
    stopMeterLoop();
    transcriberRef.current?.stop();
    transcriberRef.current = null;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setPhase('idle');
    setElapsed(0);
    setFinalText('');
    setInterimText('');
    setBars(new Array(LIVE_BAR_COUNT).fill(0.06));
    setSpeechNotice(null);
    setRecordMode('none');
  };

  const handleStopAndSave = async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    setPhase('saving');
    stopMeterLoop();

    const capturedTranscript = transcriberRef.current ? transcriberRef.current.stop() : '';
    transcriberRef.current = null;
    const effectiveMode: 'replace' | 'append' =
      todayEntry && recordMode === 'append' ? 'append' : 'replace';

    try {
      const result = await rec.stop();
      recorderRef.current = null;
      await onSaveRecording(
        {
          ...result,
          transcript:
            capturedTranscript || [finalText, interimText].filter(Boolean).join(' ').trim(),
          speechSupported,
        },
        effectiveMode,
      );
      setRecordMode('none');
    } catch {
      setErrorMsg('Something went wrong while saving your voice note.');
    } finally {
      setPhase('idle');
      setElapsed(0);
      setFinalText('');
      setInterimText('');
      setBars(new Array(LIVE_BAR_COUNT).fill(0.06));
    }
  };

  const handleSwitchLang = (nextLang: string) => {
    onChangeSpeechLang(nextLang);
    transcriberRef.current?.setLang(nextLang);
  };

  const liveTranscript = [finalText, interimText].filter(Boolean).join(' ').trim();
  const liveCategories = useMemo(
    () => detectLiveCategories(liveTranscript, 3),
    [liveTranscript],
  );
  const isActive = phase === 'recording' || phase === 'paused';
  const showRecorderStage = !todayEntry || recordMode !== 'none' || isActive || phase === 'saving';

  // 14-day mini cadence strip (past 13 days + today)
  const cadenceDays = useMemo(() => {
    const map = new Map<string, JournalEntry>();
    for (const e of allEntries) map.set(e.date, e);
    const out: Array<{ dateKey: string; label: string; entry?: JournalEntry; isToday: boolean }> = [];
    for (let offset = 13; offset >= 0; offset--) {
      const d = parseDateKey(todayKey);
      d.setDate(d.getDate() - offset);
      const dk = toDateKey(d);
      out.push({
        dateKey: dk,
        label: String(d.getDate()),
        entry: map.get(dk),
        isToday: offset === 0,
      });
    }
    return out;
  }, [allEntries, todayKey]);

  // "On this day" or deterministic older reflection resurfacing
  const resurfaced = useMemo(() => {
    const mmdd = todayKey.slice(5);
    const onThisDay = allEntries.find((e) => e.date !== todayKey && e.date.slice(5) === mmdd);
    if (onThisDay) {
      return { label: 'On this day', entry: onThisDay };
    }
    const older = allEntries.filter(
      (e) => e.date !== todayKey && e.wordCount >= 18 && e.date < todayKey,
    );
    if (older.length < 4) return null;
    // Prefer entries from an earlier month or further back in the list
    const pool = older.slice(3);
    const idx = getDailyPromptIndex(todayKey) % pool.length;
    return { label: 'Worth revisiting', entry: pool[idx] };
  }, [allEntries, todayKey]);

  const activePrompt = DAILY_PROMPTS[promptIdx % DAILY_PROMPTS.length];
  const promptText = settings.speechLang === 'hi-IN' ? activePrompt.hi : activePrompt.en;

  return (
    <div className="view-enter mx-auto max-w-[920px]">
      {/* Page header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono-num text-[12px] text-[var(--text-muted)]">
            {formatWeekday(todayKey)} · {todayKey}
          </p>
          <h1 className="mt-1 font-display text-[30px] sm:text-[34px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-[1.15]">
            {formatLongDate(todayKey).replace(/^[^,]+,\s*/, '')}
          </h1>
        </div>
        <div className="flex items-center gap-5 font-mono-num text-[12px] text-[var(--text-muted)]">
          <div>
            <span className="text-[var(--text-secondary)]">{streak}</span>{' '}
            <span>day streak</span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)]">
              {todayEntry ? 'Saved' : 'Open'}
            </span>{' '}
            <span>today</span>
          </div>
        </div>
      </header>

      {/* Quiet 14-day cadence strip */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="hidden sm:inline text-[11.5px] text-[var(--text-muted)]">
          Past 14 days
        </span>
        <div className="flex flex-1 sm:flex-none items-center justify-between sm:justify-end gap-1 sm:gap-1.5 min-w-0">
          {cadenceDays.map((day) => {
            const dotColor = day.entry
              ? day.entry.primaryCategory
                ? CATEGORIES[day.entry.primaryCategory].color
                : MOODS[day.entry.mood].color
              : undefined;
            return (
              <button
                key={day.dateKey}
                type="button"
                disabled={!day.entry && !day.isToday}
                onClick={() => {
                  if (day.entry) onOpenEntry(day.dateKey);
                }}
                title={
                  day.entry
                    ? `${formatShortDate(day.dateKey)} · ${MOODS[day.entry.mood].label} · ${formatDuration(day.entry.duration)}`
                    : formatShortDate(day.dateKey)
                }
                className={`flex h-6 flex-1 min-w-0 sm:flex-none sm:w-6 items-center justify-center rounded-[5px] border font-mono-num text-[10px] transition-colors ${
                  day.entry
                    ? 'border-transparent bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--border-subtle)] cursor-pointer'
                    : day.isToday
                      ? 'border-[var(--accent)]/50 bg-transparent text-[var(--accent)] cursor-default'
                      : 'border-[var(--border-hairline)]/60 bg-transparent text-[var(--text-muted)]/60 cursor-default'
                }`}
                style={
                  day.entry
                    ? {
                        boxShadow: `inset 0 -2px 0 ${dotColor}`,
                      }
                    : undefined
                }
              >
                {day.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main voice recording stage */}
      {showRecorderStage ? (
        <section className="relative mt-5 surface-card rounded-[16px] px-5 py-8 sm:px-8 sm:py-11">
          <div className="flex flex-col items-center text-center">
            {/* Status label */}
            <div className="flex h-6 items-center gap-2 text-[12px] font-mono-num text-[var(--text-muted)]">
              {phase === 'recording' && (
                <>
                  <span className="rec-live-dot h-2 w-2 rounded-full bg-[var(--record)]" />
                  <span className="text-[var(--text-primary)]">
                    {recordMode === 'append' ? 'Adding to today' : 'Recording'}
                  </span>
                </>
              )}
              {phase === 'paused' && (
                <>
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  <span className="text-[var(--text-secondary)]">Paused</span>
                </>
              )}
              {phase === 'saving' && <span>Saving voice note</span>}
              {phase === 'idle' && (
                <span>
                  {recordMode === 'append'
                    ? 'Recording an extra segment to append to today’s note'
                    : recordMode === 'replace'
                      ? 'Recording a replacement take for today'
                      : 'One voice note for your whole day'}
                </span>
              )}
            </div>

            {/* Quiet editorial reflection prompt (borderless inline shuffle) */}
            {phase === 'idle' && recordMode !== 'replace' && (
              <div className="mt-3 flex max-w-[520px] items-center justify-center gap-2">
                <p className="font-display italic text-[17px] leading-[1.45] text-[var(--text-primary)]/90">
                  “{promptText}”
                </p>
                <button
                  type="button"
                  onClick={() => setPromptIdx((i) => (i + 1) % DAILY_PROMPTS.length)}
                  aria-label="Next reflection prompt"
                  title="Another prompt"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}

            {/* Elapsed counter */}
            <div className="mt-3 font-mono-num text-[44px] sm:text-[52px] font-medium tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              {formatDuration(elapsed)}
            </div>

            {/* Live tape-meter waveform */}
            <div
              aria-hidden="true"
              className="mt-7 flex h-16 w-full max-w-[460px] items-center justify-center gap-[3px]"
            >
              {bars.map((amp, i) => {
                const heightPx = Math.max(4, Math.round(amp * 56));
                return (
                  <span
                    key={i}
                    className="w-[3px] flex-1 max-w-[5px] rounded-full transition-[height,background-color] duration-75"
                    style={{
                      height: `${heightPx}px`,
                      backgroundColor:
                        phase === 'recording'
                          ? amp > 0.25
                            ? 'var(--accent)'
                            : 'rgba(237, 237, 237, 0.24)'
                          : phase === 'paused'
                            ? 'rgba(224, 154, 78, 0.35)'
                            : 'rgba(237, 237, 237, 0.12)',
                    }}
                  />
                );
              })}
            </div>

            {/* Prominent circular Record / Stop button */}
            <div className="mt-8 flex items-center justify-center gap-5">
              {isActive && (
                <button
                  type="button"
                  onClick={handleDiscard}
                  aria-label="Discard recording"
                  title="Discard"
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer active:scale-[0.97]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}

              <div className="relative flex items-center justify-center">
                {/* Live audio-level ring (reactive strictly to real mic volume) */}
                {phase === 'recording' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[-10px] rounded-full border border-[var(--record)]/35 transition-transform duration-75"
                    style={{
                      transform: `scale(${1 + level * 0.22})`,
                      opacity: 0.45 + level * 0.45,
                    }}
                  />
                )}
                <button
                  type="button"
                  disabled={phase === 'saving'}
                  onClick={() => {
                    if (phase === 'idle') void handleStart();
                    else if (isActive) void handleStopAndSave();
                  }}
                  aria-label={isActive ? 'Stop and save daily voice note' : 'Start recording daily voice note'}
                  className="group relative flex h-24 w-24 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-raised)] transition-[transform,border-color,background-color] duration-150 cursor-pointer hover:border-[rgba(237,237,237,0.28)] active:scale-[0.96] disabled:opacity-60"
                  style={{
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
                  }}
                >
                  {isActive ? (
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--record-soft)] border border-[var(--record)]/50">
                      <Square className="h-5 w-5 text-[var(--record)]" strokeWidth={1.75} fill="currentColor" />
                    </span>
                  ) : (
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--record)] text-white transition-colors duration-150 group-hover:bg-[var(--record-hover)]">
                      <Mic className="h-6 w-6" strokeWidth={1.6} />
                    </span>
                  )}
                </button>
              </div>

              {isActive && (
                <button
                  type="button"
                  onClick={handlePauseResume}
                  aria-label={phase === 'paused' ? 'Resume recording' : 'Pause recording'}
                  title={phase === 'paused' ? 'Resume' : 'Pause'}
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer active:scale-[0.97]"
                >
                  {phase === 'paused' ? (
                    <Play className="h-4 w-4 translate-x-[1px]" strokeWidth={1.6} fill="currentColor" />
                  ) : (
                    <Pause className="h-4 w-4" strokeWidth={1.6} fill="currentColor" />
                  )}
                </button>
              )}
            </div>

            {/* Quiet one-tap EN/Hinglish vs Hindi speech switcher */}
            <div className="mt-5 flex flex-col items-center gap-3">
              <div
                role="group"
                aria-label="Speech language"
                className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSwitchLang('en-IN')}
                  className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                    settings.speechLang === 'en-IN'
                      ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  English / Hinglish
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLang('hi-IN')}
                  className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                    settings.speechLang === 'hi-IN'
                      ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  हिन्दी (Hindi)
                </button>
              </div>

              <div className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                {phase === 'idle' ? (
                  <>
                    <span>Tap to speak — switch language anytime, even mid-recording</span>
                    <kbd className="hidden sm:inline-flex items-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                      R
                    </kbd>
                  </>
                ) : (
                  <span>Tap the center button to stop and save</span>
                )}
              </div>
            </div>

            {recordMode !== 'none' && phase === 'idle' && (
              <button
                type="button"
                onClick={() => setRecordMode('none')}
                className="mt-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
              >
                Keep today’s saved note
              </button>
            )}

            {/* Live transcript feed */}
            {(isActive || liveTranscript) && (
              <div className="mt-7 w-full max-w-[600px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 text-left">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Live transcript</span>
                  <span className="font-mono-num">
                    {settings.speechLang}
                  </span>
                </div>
                <p className="mt-2 min-h-[44px] text-[14px] leading-relaxed text-[var(--text-primary)]">
                  {finalText}
                  {interimText && (
                    <span className="text-[var(--text-muted)]">
                      {finalText ? ' ' : ''}
                      {interimText}
                    </span>
                  )}
                  {!liveTranscript && (
                    <span className="text-[var(--text-muted)]">
                      {phase === 'paused' ? 'Paused' : 'Listening for speech'}
                    </span>
                  )}
                </p>
                {liveCategories.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-[11.5px]">
                    <span className="text-[var(--text-muted)]">Detected</span>
                    {liveCategories.map((cat) => (
                      <span
                        key={cat}
                        className="flex items-center gap-1.5 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2 py-0.5 text-[var(--text-secondary)]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: CATEGORIES[cat].color }}
                        />
                        <span>{CATEGORIES[cat].label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {speechNotice && (
              <p className="mt-4 max-w-[520px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)]">
                {speechNotice}
              </p>
            )}

            {errorMsg && (
              <p className="mt-4 max-w-[520px] rounded-[8px] border border-[var(--record)]/30 bg-[var(--record-soft)] px-3.5 py-2 text-[12px] text-[#f2a29d]">
                {errorMsg}
              </p>
            )}
          </div>
        </section>
      ) : (
        <div className="mt-6">
          <EntryDetail
            entry={todayEntry}
            settings={settings}
            isToday
            onUpdateMood={onUpdateMood}
            onUpdateCategory={onUpdateCategory}
            onUpdateTranscript={onUpdateTranscript}
            onRetranscribe={onRetranscribe}
            onCleanAudio={onCleanAudio}
            onDelete={onDelete}
            onSelectTheme={onSearchTheme}
            onSelectCategory={onSearchCategory}
            onAppendToday={() => setRecordMode('append')}
            onRerecordToday={() => setRecordMode('replace')}
          />
        </div>
      )}

      {/* Resurfaced older memory (quiet editorial hairline rule) */}
      {resurfaced && !isActive && (
        <section className="mt-8">
          <button
            type="button"
            onClick={() => onOpenEntry(resurfaced.entry.date)}
            className="group -mx-2 flex w-[calc(100%+16px)] flex-col gap-1.5 rounded-[8px] border-t border-b border-[var(--border-hairline)] px-2 py-4 text-left hover:bg-[var(--bg-card)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: resurfaced.entry.primaryCategory
                      ? CATEGORIES[resurfaced.entry.primaryCategory].color
                      : MOODS[resurfaced.entry.mood].color,
                  }}
                />
                <span className="text-[var(--text-secondary)]">{resurfaced.label}</span>
                <span className="font-mono-num text-[var(--text-muted)]">
                  · {formatShortDate(resurfaced.entry.date)}
                </span>
              </div>
              <span className="flex items-center gap-1 text-[12px] text-[var(--accent)]">
                <span>Listen</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
            </div>
            <p className="text-[14px] leading-relaxed text-[var(--text-primary)]">
              “{resurfaced.entry.highlight || resurfaced.entry.transcript}”
            </p>
          </button>
        </section>
      )}

      {/* Recent entries strip (borderless hairline rows) */}
      {recentEntries.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between pb-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-secondary)]">
              Recent notes
            </h2>
            <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
              {recentEntries.length} shown
            </span>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            {recentEntries.map((entry) => {
              const mood = MOODS[entry.mood];
              return (
                <button
                  key={entry.date}
                  type="button"
                  onClick={() => onOpenEntry(entry.date)}
                  className="group -mx-2 flex w-[calc(100%+16px)] items-center gap-4 rounded-[6px] px-2 py-3 text-left hover:bg-[var(--bg-card)] transition-colors cursor-pointer"
                >
                  <div className="flex w-20 shrink-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: mood.color }}
                    />
                    <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">
                      {formatShortDate(entry.date)}
                    </span>
                  </div>
                  <p className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--text-primary)]">
                    {entry.highlight || entry.transcript || 'Audio voice note'}
                  </p>
                  <div className="hidden sm:flex shrink-0 items-center gap-3 font-mono-num text-[12px] text-[var(--text-muted)]">
                    {entry.primaryCategory && (
                      <span className="flex items-center gap-1.5 font-sans text-[12px] text-[var(--text-secondary)]">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: CATEGORIES[entry.primaryCategory].color }}
                        />
                        <span>{CATEGORIES[entry.primaryCategory].shortLabel}</span>
                      </span>
                    )}
                    <span className="font-sans text-[12px]">{mood.label}</span>
                    <span>{formatDuration(entry.duration)}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--accent)]" strokeWidth={1.5} />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
