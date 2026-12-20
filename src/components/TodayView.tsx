import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Mic, Pause, Play, Shuffle, Square, X } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES } from '../lib/categories';
import { detectLiveCategories } from '../lib/categorizer';
import { DAILY_PROMPTS, getDailyPromptIndex } from '../lib/prompts';
import { formatDuration, formatLongDate, formatShortDate, formatWeekday, parseDateKey, toDateKey } from '../lib/dateUtils';
import { isAudioRecordingSupported, VoiceRecorderController } from '../lib/audioRecorder';
import { isSpeechRecognitionSupported, LiveTranscriber } from '../lib/speechRecognition';
import { MOODS } from '../lib/moods';
import { EntryDetail } from './EntryDetail';

interface TodayViewProps {
  todayKey: string; todayEntry: JournalEntry | null; allEntries: JournalEntry[]; recentEntries: JournalEntry[];
  streak: number; settings: AppSettings; recordSignal: number;
  onSaveRecording: (p: { blob: Blob; mimeType: string; duration: number; peaks: number[]; transcript: string; speechSupported: boolean }, mode: 'replace' | 'append') => Promise<void>;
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
}

const BARS = 48;
const EMPTY_BARS = new Array<number>(BARS).fill(0.06);

export function TodayView({
  todayKey, todayEntry, allEntries, recentEntries, streak, settings, recordSignal,
  onSaveRecording, onUpdateMood, onUpdateCategory, onUpdateTranscript,
  onRetranscribe, onCleanAudio, onDelete, onOpenEntry, onSearchTheme, onSearchCategory, onChangeSpeechLang,
}: TodayViewProps) {
  const recRef = useRef<VoiceRecorderController | null>(null);
  const trRef = useRef<LiveTranscriber | null>(null);
  const rafRef = useRef(0);
  const sigRef = useRef(recordSignal);

  const [phase, setPhase] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle');
  const [recordMode, setRecordMode] = useState<'none' | 'replace' | 'append'>('none');
  const [promptIdx, setPromptIdx] = useState(() => getDailyPromptIndex(todayKey));
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState<number[]>(EMPTY_BARS);
  const [level, setLevel] = useState(0);
  const [finalText, setFinalText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const micOk = isAudioRecordingSupported();
  const speechOk = isSpeechRecognitionSupported();
  const stopLoop = () => { cancelAnimationFrame(rafRef.current); rafRef.current = 0; setLevel(0); };
  const resetMeter = () => { setPhase('idle'); setElapsed(0); setFinalText(''); setInterimText(''); setBars(EMPTY_BARS); };

  useEffect(() => () => { stopLoop(); trRef.current?.stop(); recRef.current?.cancel(); }, []);

  useEffect(() => {
    if (recordSignal === sigRef.current) return;
    sigRef.current = recordSignal;
    if (phase === 'idle' && (!todayEntry || recordMode !== 'none')) void handleStart();
    else if (phase === 'recording' || phase === 'paused') void handleStop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordSignal]);

  const handleStart = async () => {
    if (!micOk) return setErrorMsg('Audio recording is unavailable in this browser. Try Chrome, Edge, or Safari.');
    setErrorMsg(null); setSpeechNotice(null); setFinalText(''); setInterimText(''); setElapsed(0); setBars(EMPTY_BARS);
    const controller = new VoiceRecorderController();
    try { await controller.start(); } catch (err) {
      return setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow microphone permission in your browser settings and try again.'
          : err instanceof Error && err.name === 'NotFoundError' ? 'No microphone was detected on this device.' : 'Could not start microphone recording.',
      );
    }
    recRef.current = controller; setPhase('recording');
    const tick = () => {
      if (!recRef.current) return;
      setElapsed(recRef.current.getElapsedSeconds()); setBars(recRef.current.getBars(BARS)); setLevel(recRef.current.getLevel());
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    if (speechOk) {
      const tr = new LiveTranscriber(settings.speechLang, {
        onTranscript: (f, i) => { setFinalText(f); setInterimText(i); },
        onError: (code) => {
          if (code === 'not-allowed' || code === 'service-not-allowed') setSpeechNotice('Live speech-to-text permission denied. Audio is still recording.');
          else if (code === 'network') setSpeechNotice('Live transcription paused offline. Audio is still recording.');
        },
      });
      tr.start(); trRef.current = tr;
    } else setSpeechNotice('Live transcription is unavailable in this browser. Audio will still be saved.');
  };

  const handlePauseResume = () => {
    if (!recRef.current) return;
    if (phase === 'recording') { recRef.current.pause(); trRef.current?.pause(); setPhase('paused'); }
    else if (phase === 'paused') { recRef.current.resume(); trRef.current?.resume(); setPhase('recording'); }
  };

  const handleDiscard = () => {
    stopLoop(); trRef.current?.stop(); trRef.current = null; recRef.current?.cancel(); recRef.current = null;
    resetMeter(); setSpeechNotice(null); setRecordMode('none');
  };

  const handleStop = async () => {
    const rec = recRef.current;
    if (!rec) return;
    setPhase('saving'); stopLoop();
    const captured = trRef.current ? trRef.current.stop() : '';
    trRef.current = null;
    try {
      const result = await rec.stop();
      recRef.current = null;
      await onSaveRecording({ ...result, transcript: captured || [finalText, interimText].filter(Boolean).join(' ').trim(), speechSupported: speechOk }, todayEntry && recordMode === 'append' ? 'append' : 'replace');
      setRecordMode('none');
    } catch { setErrorMsg('Something went wrong while saving your voice note.'); }
    finally { resetMeter(); }
  };

  const liveTranscript = [finalText, interimText].filter(Boolean).join(' ').trim();
  const liveCategories = useMemo(() => detectLiveCategories(liveTranscript, 3), [liveTranscript]);
  const isActive = phase === 'recording' || phase === 'paused';
  const showStage = !todayEntry || recordMode !== 'none' || isActive || phase === 'saving';

  const cadence = useMemo(() => {
    const map = new Map(allEntries.map((e) => [e.date, e]));
    return Array.from({ length: 14 }, (_, idx) => {
      const d = parseDateKey(todayKey); d.setDate(d.getDate() - (13 - idx));
      const dateKey = toDateKey(d);
      return { dateKey, label: String(d.getDate()), entry: map.get(dateKey), isToday: idx === 13 };
    });
  }, [allEntries, todayKey]);

  const resurfaced = useMemo(() => {
    const onThisDay = allEntries.find((e) => e.date !== todayKey && e.date.slice(5) === todayKey.slice(5));
    if (onThisDay) return { label: 'On this day', entry: onThisDay };
    const older = allEntries.filter((e) => e.date !== todayKey && e.wordCount >= 18 && e.date < todayKey);
    return older.length >= 4 ? { label: 'Worth revisiting', entry: older.slice(3)[getDailyPromptIndex(todayKey) % (older.length - 3)] } : null;
  }, [allEntries, todayKey]);

  const prompt = DAILY_PROMPTS[promptIdx % DAILY_PROMPTS.length];
  const colorOf = (e: JournalEntry) => (e.primaryCategory ? CATEGORIES[e.primaryCategory].color : MOODS[e.mood].color);

  return (
    <div className="view-enter mx-auto max-w-[920px]">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono-num text-[12px] text-[var(--text-muted)]">{formatWeekday(todayKey)} · {todayKey}</p>
          <h1 className="mt-1 font-display text-[30px] sm:text-[34px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-[1.15]">
            {formatLongDate(todayKey).replace(/^[^,]+,\s*/, '')}
          </h1>
        </div>
        <div className="flex items-center gap-5 font-mono-num text-[12px] text-[var(--text-muted)]">
          <div><span className="text-[var(--text-secondary)]">{streak}</span> day streak</div>
          <div><span className="text-[var(--text-secondary)]">{todayEntry ? 'Saved' : 'Open'}</span> today</div>
        </div>
      </header>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="hidden sm:inline text-[11.5px] text-[var(--text-muted)]">Past 14 days</span>
        <div className="flex flex-1 sm:flex-none items-center justify-between sm:justify-end gap-1 sm:gap-1.5 min-w-0">
          {cadence.map((day) => (
            <button
              key={day.dateKey} type="button" disabled={!day.entry && !day.isToday} onClick={() => day.entry && onOpenEntry(day.dateKey)}
              title={day.entry ? `${formatShortDate(day.dateKey)} · ${MOODS[day.entry.mood].label} · ${formatDuration(day.entry.duration)}` : formatShortDate(day.dateKey)}
              className={`flex h-6 flex-1 min-w-0 sm:flex-none sm:w-6 items-center justify-center rounded-[5px] border font-mono-num text-[10px] transition-colors ${day.entry ? 'border-transparent bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--border-subtle)] cursor-pointer' : day.isToday ? 'border-[var(--accent)]/50 text-[var(--accent)]' : 'border-[var(--border-hairline)]/60 text-[var(--text-muted)]/60'}`}
              style={day.entry ? { boxShadow: `inset 0 -2px 0 ${colorOf(day.entry)}` } : undefined}
            >
              {day.label}
            </button>
          ))}
        </div>
      </div>

      {showStage ? (
        <section className="relative mt-5 surface-card rounded-[16px] px-5 py-8 sm:px-8 sm:py-11">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-6 items-center gap-2 font-mono-num text-[12px] text-[var(--text-muted)]">
              {phase === 'recording' && <><span className="rec-live-dot h-2 w-2 rounded-full bg-[var(--record)]" /><span className="text-[var(--text-primary)]">{recordMode === 'append' ? 'Adding to today' : 'Recording'}</span></>}
              {phase === 'paused' && <><span className="h-2 w-2 rounded-full bg-[var(--accent)]" /><span className="text-[var(--text-secondary)]">Paused</span></>}
              {phase === 'saving' && <span>Saving voice note</span>}
              {phase === 'idle' && <span>{recordMode === 'append' ? 'Recording an extra segment to append to today’s note' : recordMode === 'replace' ? 'Recording a replacement take for today' : 'One voice note for your whole day'}</span>}
            </div>

            {phase === 'idle' && recordMode !== 'replace' && (
              <div className="mt-3 flex max-w-[520px] items-center justify-center gap-2">
                <p className="font-display italic text-[17px] leading-[1.45] text-[var(--text-primary)]/90">“{settings.speechLang === 'hi-IN' ? prompt.hi : prompt.en}”</p>
                <button type="button" onClick={() => setPromptIdx((i) => (i + 1) % DAILY_PROMPTS.length)} aria-label="Next reflection prompt" title="Another prompt" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"><Shuffle className="h-3.5 w-3.5" strokeWidth={1.5} /></button>
              </div>
            )}

            <div className="mt-3 font-mono-num text-[44px] sm:text-[52px] font-medium tracking-[-0.03em] text-[var(--text-primary)] leading-none">{formatDuration(elapsed)}</div>

            <div aria-hidden="true" className="mt-7 flex h-16 w-full max-w-[460px] items-center justify-center gap-[3px]">
              {bars.map((amp, i) => (
                <span key={i} className="w-[3px] flex-1 max-w-[5px] rounded-full transition-[height,background-color] duration-75" style={{ height: `${Math.max(4, Math.round(amp * 56))}px`, backgroundColor: phase === 'recording' ? (amp > 0.25 ? 'var(--accent)' : 'rgba(237,237,237,0.24)') : phase === 'paused' ? 'rgba(224,154,78,0.35)' : 'rgba(237,237,237,0.12)' }} />
              ))}
            </div>

            <div className="mt-8 flex items-center justify-center gap-5">
              {isActive && (
                <button type="button" onClick={handleDiscard} aria-label="Discard recording" title="Discard" className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer active:scale-[0.97]"><X className="h-4 w-4" strokeWidth={1.5} /></button>
              )}
              <div className="relative flex items-center justify-center">
                {phase === 'recording' && <span aria-hidden="true" className="pointer-events-none absolute inset-[-10px] rounded-full border border-[var(--record)]/35 transition-transform duration-75" style={{ transform: `scale(${1 + level * 0.22})`, opacity: 0.45 + level * 0.45 }} />}
                <button
                  type="button" disabled={phase === 'saving'} onClick={() => (phase === 'idle' ? void handleStart() : isActive ? void handleStop() : undefined)}
                  aria-label={isActive ? 'Stop and save daily voice note' : 'Start recording daily voice note'}
                  className="group relative flex h-24 w-24 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-raised)] transition-[transform,border-color,background-color] duration-150 cursor-pointer hover:border-[rgba(237,237,237,0.28)] active:scale-[0.96] disabled:opacity-60"
                  style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}
                >
                  {isActive ? <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--record)]/50 bg-[var(--record-soft)]"><Square className="h-5 w-5 text-[var(--record)]" strokeWidth={1.75} fill="currentColor" /></span>
                    : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--record)] text-white group-hover:bg-[var(--record-hover)] transition-colors"><Mic className="h-6 w-6" strokeWidth={1.6} /></span>}
                </button>
              </div>
              {isActive && (
                <button type="button" onClick={handlePauseResume} aria-label={phase === 'paused' ? 'Resume recording' : 'Pause recording'} title={phase === 'paused' ? 'Resume' : 'Pause'} className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer active:scale-[0.97]">
                  {phase === 'paused' ? <Play className="h-4 w-4 translate-x-[1px]" strokeWidth={1.6} fill="currentColor" /> : <Pause className="h-4 w-4" strokeWidth={1.6} fill="currentColor" />}
                </button>
              )}
            </div>

            <div className="mt-5 flex flex-col items-center gap-3">
              <div role="group" aria-label="Speech language" className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
                {[['en-IN', 'English / Hinglish'], ['hi-IN', 'हिन्दी (Hindi)']].map(([code, lbl]) => (
                  <button key={code} type="button" onClick={() => { onChangeSpeechLang(code); trRef.current?.setLang(code); }} className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${settings.speechLang === code ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>{lbl}</button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                {phase === 'idle' ? <><span>Tap to speak — switch language anytime, even mid-recording</span><kbd className="hidden sm:inline-flex items-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-num text-[11px]">R</kbd></> : <span>Tap the center button to stop and save</span>}
              </div>
            </div>

            {recordMode !== 'none' && phase === 'idle' && (
              <button type="button" onClick={() => setRecordMode('none')} className="mt-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer">Keep today’s saved note</button>
            )}

            {(isActive || liveTranscript) && (
              <div className="mt-7 w-full max-w-[600px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 text-left">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]"><span>Live transcript</span><span className="font-mono-num">{settings.speechLang}</span></div>
                <p className="mt-2 min-h-[44px] text-[14px] leading-relaxed text-[var(--text-primary)]">
                  {finalText}{interimText && <span className="text-[var(--text-muted)]">{finalText ? ' ' : ''}{interimText}</span>}
                  {!liveTranscript && <span className="text-[var(--text-muted)]">{phase === 'paused' ? 'Paused' : 'Listening for speech'}</span>}
                </p>
                {liveCategories.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-[11.5px]">
                    <span className="text-[var(--text-muted)]">Detected</span>
                    {liveCategories.map((c) => <span key={c} className="flex items-center gap-1.5 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2 py-0.5 text-[var(--text-secondary)]"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CATEGORIES[c].color }} /><span>{CATEGORIES[c].label}</span></span>)}
                  </div>
                )}
              </div>
            )}
            {speechNotice && <p className="mt-4 max-w-[520px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)]">{speechNotice}</p>}
            {errorMsg && <p className="mt-4 max-w-[520px] rounded-[8px] border border-[var(--record)]/30 bg-[var(--record-soft)] px-3.5 py-2 text-[12px] text-[#f2a29d]">{errorMsg}</p>}
          </div>
        </section>
      ) : (
        <div className="mt-6">
          <EntryDetail entry={todayEntry} settings={settings} isToday onUpdateMood={onUpdateMood} onUpdateCategory={onUpdateCategory} onUpdateTranscript={onUpdateTranscript} onRetranscribe={onRetranscribe} onCleanAudio={onCleanAudio} onDelete={onDelete} onSelectTheme={onSearchTheme} onSelectCategory={onSearchCategory} onAppendToday={() => setRecordMode('append')} onRerecordToday={() => setRecordMode('replace')} />
        </div>
      )}

      {resurfaced && !isActive && (
        <section className="mt-8">
          <button type="button" onClick={() => onOpenEntry(resurfaced.entry.date)} className="group -mx-2 flex w-[calc(100%+16px)] flex-col gap-1.5 rounded-[8px] border-t border-b border-[var(--border-hairline)] px-2 py-4 text-left hover:bg-[var(--bg-card)] transition-colors cursor-pointer">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorOf(resurfaced.entry) }} />
                <span className="text-[var(--text-secondary)]">{resurfaced.label}</span>
                <span className="font-mono-num text-[var(--text-muted)]">· {formatShortDate(resurfaced.entry.date)}</span>
              </div>
              <span className="flex items-center gap-1 text-[12px] text-[var(--accent)]"><span>Listen</span><ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} /></span>
            </div>
            <p className="text-[14px] leading-relaxed text-[var(--text-primary)]">“{resurfaced.entry.highlight || resurfaced.entry.transcript}”</p>
          </button>
        </section>
      )}

      {recentEntries.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between pb-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-secondary)]">Recent notes</h2>
            <span className="font-mono-num text-[12px] text-[var(--text-muted)]">{recentEntries.length} shown</span>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            {recentEntries.map((e) => (
              <button key={e.date} type="button" onClick={() => onOpenEntry(e.date)} className="group -mx-2 flex w-[calc(100%+16px)] items-center gap-4 rounded-[6px] px-2 py-3 text-left hover:bg-[var(--bg-card)] transition-colors cursor-pointer">
                <div className="flex w-20 shrink-0 items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: MOODS[e.mood].color }} />
                  <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">{formatShortDate(e.date)}</span>
                </div>
                <p className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--text-primary)]">{e.highlight || e.transcript || 'Audio voice note'}</p>
                <div className="hidden sm:flex shrink-0 items-center gap-3 font-mono-num text-[12px] text-[var(--text-muted)]">
                  {e.primaryCategory && <span className="flex items-center gap-1.5 font-sans text-[12px] text-[var(--text-secondary)]"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CATEGORIES[e.primaryCategory].color }} /><span>{CATEGORIES[e.primaryCategory].shortLabel}</span></span>}
                  <span className="font-sans text-[12px]">{MOODS[e.mood].label}</span>
                  <span>{formatDuration(e.duration)}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-[var(--accent)] transition-opacity" strokeWidth={1.5} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
