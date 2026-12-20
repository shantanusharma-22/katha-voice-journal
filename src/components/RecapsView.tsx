import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, Film, Pause, Play, RefreshCw, Square, Volume2 } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, RecapScope, RecapSummary } from '../types';
import { CATEGORIES } from '../lib/categories';
import { formatDuration, formatDurationHuman, formatMonthKey, formatMonthTitle, formatShortDate, getTodayKey, parseMonthKey } from '../lib/dateUtils';
import { MOODS } from '../lib/moods';
import { exportRecapAsMarkdown } from '../lib/export';
import { isAiProviderReady } from '../lib/aiClient';
import { extractPeopleMentions } from '../lib/entityTracker';
import { buildHighlightMontage, type MontageResult } from '../lib/audioMontage';
import { askJournalLocally } from '../lib/journalQa';
import { MoodTimelineChart } from './MoodTimelineChart';

interface RecapsViewProps {
  entries: JournalEntry[]; scope: RecapScope; periodKey: string; recap: RecapSummary;
  generating: boolean; aiNotice: string | null; settings: AppSettings;
  onChangeScope: (scope: RecapScope) => void; onChangePeriod: (periodKey: string) => void;
  onRegenerate: () => void; onOpenEntry: (date: string) => void;
  onSearchTheme: (theme: string) => void; onSearchCategory: (category: CategoryKey) => void;
}

const MeterRow = ({ label, meta, pct, color, onClick }: { label: React.ReactNode; meta: string; pct: number; color: string; onClick?: () => void }) => {
  const inner = (
    <>
      <div className="flex items-center justify-between text-[12.5px]">
        <span className="flex items-center gap-2 text-[var(--text-primary)]/90 group-hover:text-[var(--accent)] transition-colors">{label}</span>
        <span className="font-mono-num text-[12px] text-[var(--text-muted)]">{meta}</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
        <div className="h-full rounded-full opacity-85 group-hover:opacity-100 transition-opacity" style={{ width: `${Math.max(6, pct)}%`, backgroundColor: color }} />
      </div>
    </>
  );
  return onClick ? <button type="button" onClick={onClick} className="group block w-full text-left cursor-pointer">{inner}</button> : <div className="group">{inner}</div>;
};

export function RecapsView({
  entries, scope, periodKey, recap, generating, aiNotice, settings,
  onChangeScope, onChangePeriod, onRegenerate, onOpenEntry, onSearchTheme, onSearchCategory,
}: RecapsViewProps) {
  const [speaking, setSpeaking] = useState(false);
  const [montage, setMontage] = useState<(MontageResult & { url: string }) | null>(null);
  const [montageBusy, setMontageBusy] = useState(false);
  const [montageError, setMontageError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const genRef = useRef(0);
  const urlRef = useRef<string | null>(null);
  const [askInput, setAskInput] = useState('');
  const [submittedAsk, setSubmittedAsk] = useState('');
  const todayKey = useMemo(() => getTodayKey(), []);
  const inlineQa = useMemo(() => (submittedAsk.trim() ? askJournalLocally(submittedAsk, entries, todayKey) : null), [submittedAsk, entries, todayKey]);
  const ttsOk = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const clearUrl = () => { if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; } };

  useEffect(() => {
    genRef.current++;
    setSpeaking(false); setMontageBusy(false); setMontageError(null); setPlaying(false); setTime(0); clearUrl(); setMontage(null);
    return () => { if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); clearUrl(); };
  }, [recap.id]);

  const handleBuild = async () => {
    const gen = ++genRef.current;
    setMontageBusy(true); setMontageError(null);
    try {
      const res = await buildHighlightMontage(entries, scope, periodKey);
      if (gen !== genRef.current) return;
      clearUrl(); urlRef.current = URL.createObjectURL(res.blob);
      setMontage({ ...res, url: urlRef.current }); setTime(0); setPlaying(false);
    } catch (err) {
      if (gen === genRef.current) setMontageError(err instanceof Error ? err.message : 'Could not build highlight reel');
    } finally { if (gen === genRef.current) setMontageBusy(false); }
  };

  const toggleListen = () => {
    if (!ttsOk) return;
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const moments = recap.keyMoments.slice(0, 3).map((m) => `On ${formatShortDate(m.date)}: ${m.excerpt}`).join(' ');
    const utter = new SpeechSynthesisUtterance([recap.title, recap.headline, ...recap.narrative, moments ? `Key moments. ${moments}` : '', recap.closingPrompt].filter(Boolean).join('. '));
    const voices = window.speechSynthesis.getVoices();
    const pref = voices.find((v) => v.lang.toLowerCase() === 'en-in') || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (pref) utter.voice = pref;
    utter.rate = 0.96; utter.onend = () => setSpeaking(false); utter.onerror = () => setSpeaking(false);
    setSpeaking(true); window.speechSynthesis.speak(utter);
  };

  const availableMonths = useMemo(() => Array.from(new Set(entries.map((e) => e.date.slice(0, 7)))).sort(), [entries]);
  const people = useMemo(() => extractPeopleMentions(entries.filter((e) => e.date.startsWith(`${periodKey}-`)), 8), [entries, periodKey]);
  const shiftPeriod = (d: number) => {
    if (scope === 'year') return onChangePeriod(String(Number(periodKey) + d));
    const { year, monthIndex } = parseMonthKey(periodKey), dt = new Date(year, monthIndex + d, 1, 12);
    onChangePeriod(formatMonthKey(dt.getFullYear(), dt.getMonth()));
  };
  const title = scope === 'month' ? formatMonthTitle(parseMonthKey(periodKey).year, parseMonthKey(periodKey).monthIndex) : `${periodKey} year-end`;
  const sourceLabel = recap.source === 'gemini' ? 'Gemini summary' : recap.source === 'openai' ? 'OpenAI summary' : 'On-device analysis';

  const stats = [
    { label: 'Entries', val: String(recap.entryCount), sub: recap.deltaLabel || `of ${recap.totalDaysInPeriod} days` },
    { label: 'Speaking time', val: formatDurationHuman(recap.totalDurationSec), sub: `Avg ${formatDurationHuman(recap.avgDurationSec)} per note` },
    { label: 'Spoken words', val: recap.totalWords.toLocaleString(), sub: `Most often ${recap.activeWeekday}s` },
  ];

  return (
    <div className="view-enter mx-auto max-w-[1040px]">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono-num text-[12px] text-[var(--text-muted)]">Recaps · {sourceLabel}</p>
          <h1 className="mt-1 font-display text-[30px] sm:text-[34px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-[1.15]">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            {([['month', 'Monthly'], ['year', 'Year-end']] as const).map(([s, lbl]) => (
              <button key={s} type="button" onClick={() => onChangeScope(s)} className={`h-7 rounded-[6px] px-3 text-[12.5px] font-medium transition-colors cursor-pointer ${scope === s ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>{lbl}</button>
            ))}
          </div>
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            <button type="button" onClick={() => shiftPeriod(-1)} aria-label={scope === 'month' ? 'Previous month' : 'Previous year'} className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer"><ChevronLeft className="h-4 w-4" strokeWidth={1.5} /></button>
            <button type="button" onClick={() => shiftPeriod(1)} aria-label={scope === 'month' ? 'Next month' : 'Next year'} className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer"><ChevronRight className="h-4 w-4" strokeWidth={1.5} /></button>
          </div>
          <button type="button" onClick={onRegenerate} disabled={generating || !recap.entryCount} className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45 cursor-pointer">
            <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            <span>{generating ? 'Refreshing' : isAiProviderReady(settings) ? 'Generate AI recap' : 'Refresh'}</span>
          </button>
          {ttsOk && recap.entryCount > 0 && (
            <button type="button" onClick={toggleListen} title={speaking ? 'Stop reading aloud' : 'Listen to recap aloud'} className={`flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] cursor-pointer ${speaking ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
              {speaking ? <><Square className="h-3 w-3" strokeWidth={1.75} fill="currentColor" /><span>Stop</span></> : <><Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Listen</span></>}
            </button>
          )}
          {recap.entryCount > 0 && (
            <button type="button" onClick={() => exportRecapAsMarkdown(recap)} title="Export recap as Markdown" className="flex h-8 items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"><Download className="h-3.5 w-3.5" strokeWidth={1.5} /></button>
          )}
        </div>
      </header>

      {scope === 'month' && availableMonths.length > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {availableMonths.map((mk) => (
            <button key={mk} type="button" onClick={() => onChangePeriod(mk)} className={`h-7 rounded-[6px] px-2.5 text-[12px] cursor-pointer ${mk === periodKey ? 'surface-active text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-secondary)]'}`}>
              {formatMonthTitle(parseMonthKey(mk).year, parseMonthKey(mk).monthIndex).replace(/\s+\d{4}$/, '')}
            </button>
          ))}
        </div>
      )}

      {aiNotice && <p className="mt-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)]">{aiNotice}</p>}

      {!recap.entryCount ? (
        <section className="mt-6 surface-card rounded-[16px] px-6 py-14 text-center">
          <h2 className="text-[18px] font-medium text-[var(--text-primary)]">{recap.headline}</h2>
          <p className="mx-auto mt-2 max-w-[420px] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{recap.narrative[0]}</p>
        </section>
      ) : (
        <>
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="surface-card rounded-[12px] p-4 sm:p-5">
                <p className="text-[12px] text-[var(--text-muted)]">{s.label}</p>
                <p className="mt-2 font-mono-num text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">{s.val}</p>
                <p className="mt-2 text-[12px] text-[var(--text-muted)]">{s.sub}</p>
              </div>
            ))}
            <div className="surface-card rounded-[12px] p-4 sm:p-5">
              <p className="text-[12px] text-[var(--text-muted)]">Prevailing mood</p>
              <p className="mt-2 flex items-center gap-2 text-[22px] font-medium leading-none tracking-[-0.01em] text-[var(--text-primary)]">
                {recap.dominantMood && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: MOODS[recap.dominantMood].color }} />}
                <span>{recap.dominantMood ? MOODS[recap.dominantMood].label : '—'}</span>
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">{recap.moodBreakdown[0]?.percent ?? 0}% of entries</p>
            </div>
          </section>

          <section className="mt-4 surface-card rounded-[16px] p-5 sm:p-6">
            <h2 className="font-display text-[24px] sm:text-[26px] font-medium tracking-[-0.01em] text-[var(--text-primary)] leading-snug">{recap.headline}</h2>
            <div className="mt-3 max-w-[68ch] space-y-3 text-[14.5px] leading-[1.68] text-[var(--text-secondary)]">{recap.narrative.map((p, i) => <p key={i}>{p}</p>)}</div>
          </section>

          <section className="mt-4">
            <label htmlFor="katha-inline-ask" className="text-[14px] font-semibold text-[var(--text-primary)]">Ask your archive</label>
            <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); setSubmittedAsk(askInput.trim()); }}>
              <input id="katha-inline-ask" type="text" value={askInput} onChange={(e) => setAskInput(e.target.value)} placeholder="e.g. When was I most stressed? or Mom" className="h-11 min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-4 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none" />
              <button type="submit" className="h-11 rounded-[8px] bg-[var(--accent)] px-5 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer">Ask</button>
            </form>
            {inlineQa && (
              <div className="mt-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4">
                <p className="text-[13.5px] text-[var(--text-primary)]">{inlineQa.answer}</p>
                {inlineQa.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {inlineQa.citations.map((c) => (
                      <button key={c.date} type="button" onClick={() => onOpenEntry(c.date)} className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-num text-[11.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]/60 hover:text-[var(--text-primary)] cursor-pointer">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: MOODS[c.mood].color }} /><span>{formatShortDate(c.date)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="mt-4 surface-card rounded-[16px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-[14px] font-medium text-[var(--text-primary)]"><Film className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} /><span>{scope === 'year' ? `${periodKey} in your voice` : `${title} highlight reel`}</span></h3>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">{scope === 'year' ? 'Stitches one peak spoken moment from each month into a downloadable WAV reel.' : 'Stitches the richest spoken clips from this month into one short audio reel.'}</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" disabled={montageBusy} onClick={handleBuild} className="flex h-8 items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 cursor-pointer">{montageBusy ? 'Stitching...' : montage ? 'Rebuild reel' : 'Build reel'}</button>
                {montage && <a href={montage.url} download={`vesper-reel-${periodKey}.wav`} className="flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"><Download className="h-3.5 w-3.5" strokeWidth={1.75} /><span>Download WAV</span></a>}
              </div>
            </div>
            {montageError && <p className="mt-3 text-[12px] text-[#f2a29d]">{montageError}</p>}
            {montage && (
              <div className="mt-4 space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <audio ref={audioRef} src={montage.url} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setTime(0); }} />
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => { const el = audioRef.current; if (el) playing ? el.pause() : el.play().catch(() => {}); }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] cursor-pointer">
                    {playing ? <Pause className="h-3.5 w-3.5" strokeWidth={1.75} fill="currentColor" /> : <Play className="h-3.5 w-3.5 translate-x-[1px]" strokeWidth={1.75} fill="currentColor" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(100, (time / Math.max(0.1, montage.duration)) * 100)}%` }} /></div>
                    <div className="mt-1.5 flex justify-between font-mono-num text-[11px] text-[var(--text-muted)]"><span>{formatDuration(time)}</span><span>{formatDuration(montage.duration)}</span></div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {montage.chapters.map((ch) => (
                    <button key={ch.date} type="button" onClick={() => { if (audioRef.current) { audioRef.current.currentTime = ch.startSec; audioRef.current.play().catch(() => {}); } }} className={`flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[12px] cursor-pointer ${time >= ch.startSec && time < ch.endSec + 0.4 ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--text-primary)]' : 'border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: MOODS[ch.mood].color }} /><span>{ch.label}</span><span className="font-mono-num text-[10.5px] text-[var(--text-muted)]">{formatDuration(ch.startSec)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(260px,1fr)]">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-2"><h3 className="text-[14px] font-medium text-[var(--text-primary)]">Mood arc</h3><span className="text-[12px] text-[var(--text-muted)]">Click any point to open entry</span></div>
              <MoodTimelineChart points={recap.moodTimeline} onSelectPoint={onOpenEntry} />
            </section>
            <section className="surface-card flex flex-col justify-between gap-6 rounded-[16px] p-5 sm:p-6">
              <div>
                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">Mood mix</h3>
                <div className="mt-4 space-y-3">
                  {recap.moodBreakdown.map((i) => <MeterRow key={i.mood} color={MOODS[i.mood].color} pct={i.percent} meta={`${i.count} · ${i.percent}%`} label={<><span className="h-2 w-2 rounded-full" style={{ backgroundColor: MOODS[i.mood].color }} /><span>{MOODS[i.mood].label}</span></>} />)}
                </div>
              </div>
              {!isAiProviderReady(settings) && <p className="border-t border-[var(--border-hairline)] pt-3.5 text-[12px] leading-relaxed text-[var(--text-muted)]">Generated locally from your transcripts. Add a Gemini or OpenAI key in Settings for prose summaries.</p>}
            </section>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2"><h3 className="text-[14px] font-medium text-[var(--text-primary)]">What life focused on</h3><span className="text-[12px] text-[var(--text-muted)]">Auto-categorized</span></div>
              <div className="mt-4 space-y-3">
                {recap.categoryBreakdown.length ? recap.categoryBreakdown.map((i) => (
                  <MeterRow key={i.category} color={CATEGORIES[i.category].color} pct={Math.round(i.share * 100)} meta={`${i.percent}% · ${i.entryCount} ${i.entryCount === 1 ? 'note' : 'notes'}`} onClick={() => onSearchCategory(i.category)} label={<><span className="h-2 w-2 rounded-full" style={{ backgroundColor: CATEGORIES[i.category].color }} /><span>{CATEGORIES[i.category].label}</span></>} />
                )) : <p className="text-[13px] text-[var(--text-muted)]">Record entries to see automatic category breakdowns.</p>}
              </div>
            </section>
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2"><h3 className="text-[14px] font-medium text-[var(--text-primary)]">Plans & intentions mentioned</h3><span className="text-[12px] text-[var(--text-muted)]">Pulled from notes</span></div>
              <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                {recap.upcomingPlans.length ? recap.upcomingPlans.map((p, i) => (
                  <button key={`${p.date}-${i}`} type="button" onClick={() => onOpenEntry(p.date)} className="group flex w-full flex-col gap-1 py-3 first:pt-0 last:pb-0 text-left cursor-pointer">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CATEGORIES[p.category].color }} /><span className="text-[var(--text-secondary)]">{CATEGORIES[p.category].shortLabel}</span><span className="font-mono-num text-[var(--text-muted)]">· {formatShortDate(p.date)}</span></div>
                      <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100" strokeWidth={1.5} />
                    </div>
                    <p className="text-[13px] leading-[1.55] text-[var(--text-primary)]/85 group-hover:text-[var(--text-primary)]">{p.text}</p>
                  </button>
                )) : <p className="text-[13px] text-[var(--text-muted)]">No upcoming plans or intentions detected in this period.</p>}
              </div>
            </section>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] items-start">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <h3 className="text-[14px] font-medium text-[var(--text-primary)]">Key moments</h3>
              <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                {recap.keyMoments.map((m) => (
                  <button key={`${m.date}-${m.excerpt.slice(0, 12)}`} type="button" onClick={() => onOpenEntry(m.date)} className="group flex w-full flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 text-left cursor-pointer">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: MOODS[m.mood].color }} /><span className="font-mono-num text-[var(--text-secondary)]">{formatShortDate(m.date)}</span><span className="text-[var(--text-muted)]">· {m.reason}</span></div>
                      <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100" strokeWidth={1.5} />
                    </div>
                    <p className="text-[13.5px] leading-[1.6] text-[var(--text-primary)]/90 group-hover:text-[var(--text-primary)]">“{m.excerpt}”</p>
                  </button>
                ))}
              </div>
            </section>
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <h3 className="text-[14px] font-medium text-[var(--text-primary)]">Recurring themes</h3>
              <div className="mt-4 space-y-3">
                {recap.themes.length ? recap.themes.map((t) => (
                  <MeterRow key={t.label} color={MOODS[t.dominantMood].color} pct={Math.round(t.share * 100)} meta={`${t.count} ${t.count === 1 ? 'note' : 'notes'}`} onClick={() => onSearchTheme(t.label)} label={t.label} />
                )) : <p className="text-[13px] text-[var(--text-muted)]">Record more entries to spot repeating themes.</p>}
              </div>
              {people.length > 0 && (
                <div className="mt-6 border-t border-[var(--border-hairline)] pt-4">
                  <p className="text-[12px] text-[var(--text-muted)]">People mentioned</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {people.map((p) => (
                      <button key={p.name} type="button" onClick={() => onSearchTheme(p.name)} className="flex items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] cursor-pointer">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: MOODS[p.dominantMood].color }} /><span>{p.name}</span><span className="font-mono-num text-[11px] text-[var(--text-muted)]">{p.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-6 border-t border-[var(--border-hairline)] pt-4">
                <p className="text-[12px] text-[var(--text-muted)]">Prompt for tonight</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]/85">{recap.closingPrompt}</p>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
