import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Pause,
  Play,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, RecapScope, RecapSummary } from '../types';
import { CATEGORIES } from '../lib/categories';
import {
  formatDurationHuman,
  formatMonthKey,
  formatMonthTitle,
  formatShortDate,
  parseMonthKey,
} from '../lib/dateUtils';
import { MOODS } from '../lib/moods';
import { exportRecapAsMarkdown } from '../lib/export';
import { isAiProviderReady } from '../lib/aiClient';
import { extractPeopleMentions } from '../lib/entityTracker';
import { buildHighlightMontage, type MontageResult } from '../lib/audioMontage';
import { formatDuration, getTodayKey } from '../lib/dateUtils';
import { askJournalLocally } from '../lib/journalQa';
import { MoodTimelineChart } from './MoodTimelineChart';

interface RecapsViewProps {
  entries: JournalEntry[];
  scope: RecapScope;
  periodKey: string;
  recap: RecapSummary;
  generating: boolean;
  aiNotice: string | null;
  settings: AppSettings;
  onChangeScope: (scope: RecapScope) => void;
  onChangePeriod: (periodKey: string) => void;
  onRegenerate: () => void;
  onOpenEntry: (date: string) => void;
  onSearchTheme: (theme: string) => void;
  onSearchCategory: (category: CategoryKey) => void;
}

export function RecapsView({
  entries,
  scope,
  periodKey,
  recap,
  generating,
  aiNotice,
  settings,
  onChangeScope,
  onChangePeriod,
  onRegenerate,
  onOpenEntry,
  onSearchTheme,
  onSearchCategory,
}: RecapsViewProps) {
  const [speaking, setSpeaking] = useState(false);
  const [montage, setMontage] = useState<(MontageResult & { url: string }) | null>(null);
  const [montageBusy, setMontageBusy] = useState(false);
  const [montageError, setMontageError] = useState<string | null>(null);
  const [montagePlaying, setMontagePlaying] = useState(false);
  const [montageTime, setMontageTime] = useState(0);
  const montageAudioRef = useRef<HTMLAudioElement | null>(null);
  const montageGenRef = useRef(0);
  const montageUrlRef = useRef<string | null>(null);
  const [askInput, setAskInput] = useState('');
  const [submittedAsk, setSubmittedAsk] = useState('');
  const todayKey = useMemo(() => getTodayKey(), []);
  const inlineQa = useMemo(
    () => (submittedAsk.trim() ? askJournalLocally(submittedAsk, entries, todayKey) : null),
    [submittedAsk, entries, todayKey],
  );

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    montageGenRef.current += 1;
    setSpeaking(false);
    setMontageBusy(false);
    setMontageError(null);
    setMontagePlaying(false);
    setMontageTime(0);
    if (montageUrlRef.current) {
      URL.revokeObjectURL(montageUrlRef.current);
      montageUrlRef.current = null;
    }
    setMontage(null);
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (montageUrlRef.current) {
        URL.revokeObjectURL(montageUrlRef.current);
        montageUrlRef.current = null;
      }
    };
  }, [recap.id]);

  const handleBuildMontage = async () => {
    const genId = ++montageGenRef.current;
    setMontageBusy(true);
    setMontageError(null);
    try {
      const res = await buildHighlightMontage(entries, scope, periodKey);
      if (genId !== montageGenRef.current) return;
      const url = URL.createObjectURL(res.blob);
      if (montageUrlRef.current) {
        URL.revokeObjectURL(montageUrlRef.current);
      }
      montageUrlRef.current = url;
      setMontage({ ...res, url });
      setMontageTime(0);
      setMontagePlaying(false);
    } catch (err) {
      if (genId === montageGenRef.current) {
        setMontageError(err instanceof Error ? err.message : 'Could not build highlight reel');
      }
    } finally {
      if (genId === montageGenRef.current) {
        setMontageBusy(false);
      }
    }
  };

  const toggleListenRecap = () => {
    if (!ttsSupported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const momentsText = recap.keyMoments
      .slice(0, 3)
      .map((m) => `On ${formatShortDate(m.date)}: ${m.excerpt}`)
      .join(' ');
    const fullSpeech = [
      recap.title,
      recap.headline,
      ...recap.narrative,
      momentsText ? `Key moments. ${momentsText}` : '',
      recap.closingPrompt,
    ]
      .filter(Boolean)
      .join('. ');

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(fullSpeech);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferred) utter.voice = preferred;
    utter.rate = 0.96;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) set.add(e.date.slice(0, 7));
    return Array.from(set).sort();
  }, [entries]);

  const periodPeople = useMemo(() => {
    const slice = entries.filter((e) => e.date.startsWith(`${periodKey}-`));
    return extractPeopleMentions(slice, 8);
  }, [entries, periodKey]);

  const shiftPeriod = (delta: number) => {
    if (scope === 'month') {
      const { year, monthIndex } = parseMonthKey(periodKey);
      const d = new Date(year, monthIndex + delta, 1, 12, 0, 0);
      onChangePeriod(formatMonthKey(d.getFullYear(), d.getMonth()));
    } else {
      onChangePeriod(String(Number(periodKey) + delta));
    }
  };

  const displayPeriodTitle =
    scope === 'month'
      ? (() => {
          const { year, monthIndex } = parseMonthKey(periodKey);
          return formatMonthTitle(year, monthIndex);
        })()
      : `${periodKey} year-end`;

  const sourceLabel =
    recap.source === 'gemini'
      ? 'Gemini summary'
      : recap.source === 'openai'
        ? 'OpenAI summary'
        : 'On-device analysis';

  const hasCloudKey = isAiProviderReady(settings);

  return (
    <div className="view-enter mx-auto max-w-[1040px]">
      {/* Header + Scope toggle */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono-num text-[12px] text-[var(--text-muted)]">
            Recaps · {sourceLabel}
          </p>
          <h1 className="mt-1 font-display text-[30px] sm:text-[34px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-[1.15]">
            {displayPeriodTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Monthly / Year-end segmented switch */}
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => onChangeScope('month')}
              className={`h-7 rounded-[6px] px-3 text-[12.5px] font-medium transition-colors cursor-pointer ${
                scope === 'month'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => onChangeScope('year')}
              className={`h-7 rounded-[6px] px-3 text-[12.5px] font-medium transition-colors cursor-pointer ${
                scope === 'year'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Year-end
            </button>
          </div>

          {/* Period arrows */}
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label={scope === 'month' ? 'Previous month' : 'Previous year'}
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label={scope === 'month' ? 'Next month' : 'Next year'}
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>

          <button
            type="button"
            onClick={onRegenerate}
            disabled={generating || recap.entryCount === 0}
            className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-45 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            <span>{generating ? 'Refreshing' : hasCloudKey ? 'Generate AI recap' : 'Refresh'}</span>
          </button>

          {ttsSupported && recap.entryCount > 0 && (
            <button
              type="button"
              onClick={toggleListenRecap}
              className={`flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] transition-colors cursor-pointer ${
                speaking
                  ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)]'
              }`}
              title={speaking ? 'Stop reading aloud' : 'Listen to recap aloud'}
            >
              {speaking ? (
                <>
                  <Square className="h-3 w-3" strokeWidth={1.75} fill="currentColor" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Listen</span>
                </>
              )}
            </button>
          )}

          {recap.entryCount > 0 && (
            <button
              type="button"
              onClick={() => exportRecapAsMarkdown(recap)}
              className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
              title="Export recap as Markdown"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </header>

      {/* Quick month jump chips when viewing monthly */}
      {scope === 'month' && availableMonths.length > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {availableMonths.map((mk) => {
            const { year, monthIndex } = parseMonthKey(mk);
            const active = mk === periodKey;
            return (
              <button
                key={mk}
                type="button"
                onClick={() => onChangePeriod(mk)}
                className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'surface-active text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {formatMonthTitle(year, monthIndex).replace(/\s+\d{4}$/, '')}
              </button>
            );
          })}
        </div>
      )}

      {aiNotice && (
        <p className="mt-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)]">
          {aiNotice}
        </p>
      )}

      {recap.entryCount === 0 ? (
        <section className="mt-6 surface-card rounded-[16px] px-6 py-14 text-center">
          <h2 className="text-[18px] font-medium text-[var(--text-primary)]">
            {recap.headline}
          </h2>
          <p className="mx-auto mt-2 max-w-[420px] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            {recap.narrative[0]}
          </p>
        </section>
      ) : (
        <>
          {/* Compact stats row (numbers only — crisp hierarchy) */}
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="surface-card rounded-[12px] p-4 sm:p-5">
              <p className="text-[12px] text-[var(--text-muted)]">Entries</p>
              <p className="mt-2 font-mono-num text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
                {recap.entryCount}
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                {recap.deltaLabel || `of ${recap.totalDaysInPeriod} days`}
              </p>
            </div>
            <div className="surface-card rounded-[12px] p-4 sm:p-5">
              <p className="text-[12px] text-[var(--text-muted)]">Speaking time</p>
              <p className="mt-2 font-mono-num text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
                {formatDurationHuman(recap.totalDurationSec)}
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                Avg {formatDurationHuman(recap.avgDurationSec)} per note
              </p>
            </div>
            <div className="surface-card rounded-[12px] p-4 sm:p-5">
              <p className="text-[12px] text-[var(--text-muted)]">Spoken words</p>
              <p className="mt-2 font-mono-num text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
                {recap.totalWords.toLocaleString()}
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                Most often {recap.activeWeekday}s
              </p>
            </div>
            <div className="surface-card rounded-[12px] p-4 sm:p-5">
              <p className="text-[12px] text-[var(--text-muted)]">Prevailing mood</p>
              <p className="mt-2 flex items-center gap-2 text-[22px] font-medium leading-none tracking-[-0.01em] text-[var(--text-primary)]">
                {recap.dominantMood && (
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: MOODS[recap.dominantMood].color }}
                  />
                )}
                <span>{recap.dominantMood ? MOODS[recap.dominantMood].label : '—'}</span>
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                {recap.moodBreakdown[0]?.percent ?? 0}% of entries
              </p>
            </div>
          </section>

          {/* Narrative Summary */}
          <section className="mt-4 surface-card rounded-[16px] p-5 sm:p-6">
            <h2 className="font-display text-[24px] sm:text-[26px] font-medium tracking-[-0.01em] text-[var(--text-primary)] leading-snug">
              {recap.headline}
            </h2>
            <div className="mt-3 space-y-3 max-w-[68ch] text-[14.5px] leading-[1.68] text-[var(--text-secondary)]">
              {recap.narrative.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          </section>

          {/* Inline Ask your archive (editorial strip from Katha Recaps kit) */}
          <section className="mt-4">
            <label htmlFor="katha-inline-ask" className="text-[14px] font-semibold text-[var(--text-primary)]">
              Ask your archive
            </label>
            <form
              className="mt-2 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setSubmittedAsk(askInput.trim());
              }}
            >
              <input
                id="katha-inline-ask"
                type="text"
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="e.g. When was I most stressed? or Mom"
                className="h-11 min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-4 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="h-11 rounded-[8px] bg-[var(--accent)] px-5 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                Ask
              </button>
            </form>
            {inlineQa && (
              <div className="mt-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4">
                <p className="text-[13.5px] text-[var(--text-primary)]">{inlineQa.answer}</p>
                {inlineQa.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {inlineQa.citations.map((c) => (
                      <button
                        key={c.date}
                        type="button"
                        onClick={() => onOpenEntry(c.date)}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-num text-[11.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]/60 hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: MOODS[c.mood].color }}
                        />
                        <span>{formatShortDate(c.date)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Audio highlight reel / yearly montage */}
          <section className="mt-4 surface-card rounded-[16px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-[14px] font-medium text-[var(--text-primary)]">
                  <Film className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
                  <span>
                    {scope === 'year'
                      ? `${periodKey} in your voice`
                      : `${displayPeriodTitle} highlight reel`}
                  </span>
                </h3>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  {scope === 'year'
                    ? 'Stitches one peak spoken moment from each month into a downloadable WAV reel.'
                    : 'Stitches the richest spoken clips from this month into one short audio reel.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={montageBusy}
                  onClick={handleBuildMontage}
                  className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <span>{montageBusy ? 'Stitching...' : montage ? 'Rebuild reel' : 'Build reel'}</span>
                </button>
                {montage && (
                  <a
                    href={montage.url}
                    download={`vesper-reel-${periodKey}.wav`}
                    className="flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Download WAV</span>
                  </a>
                )}
              </div>
            </div>

            {montageError && (
              <p className="mt-3 text-[12px] text-[#f2a29d]">{montageError}</p>
            )}

            {montage && (
              <div className="mt-4 space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <audio
                  ref={montageAudioRef}
                  src={montage.url}
                  onTimeUpdate={(e) => setMontageTime(e.currentTarget.currentTime)}
                  onPlay={() => setMontagePlaying(true)}
                  onPause={() => setMontagePlaying(false)}
                  onEnded={() => {
                    setMontagePlaying(false);
                    setMontageTime(0);
                  }}
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const el = montageAudioRef.current;
                      if (!el) return;
                      if (montagePlaying) el.pause();
                      else el.play().catch(() => {});
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] cursor-pointer"
                  >
                    {montagePlaying ? (
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.75} fill="currentColor" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[1px]" strokeWidth={1.75} fill="currentColor" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)]"
                        style={{
                          width: `${Math.min(100, (montageTime / Math.max(0.1, montage.duration)) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between font-mono-num text-[11px] text-[var(--text-muted)]">
                      <span>{formatDuration(montageTime)}</span>
                      <span>{formatDuration(montage.duration)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {montage.chapters.map((ch) => {
                    const active = montageTime >= ch.startSec && montageTime < ch.endSec + 0.4;
                    return (
                      <button
                        key={ch.date}
                        type="button"
                        onClick={() => {
                          const el = montageAudioRef.current;
                          if (!el) return;
                          el.currentTime = ch.startSec;
                          el.play().catch(() => {});
                        }}
                        className={`flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[12px] cursor-pointer transition-colors ${
                          active
                            ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: MOODS[ch.mood].color }}
                        />
                        <span>{ch.label}</span>
                        <span className="font-mono-num text-[10.5px] text-[var(--text-muted)]">
                          {formatDuration(ch.startSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Main chart (2/3) + Mood share & Recurring themes (1/3) */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(260px,1fr)]">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-2">
                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                  Mood arc
                </h3>
                <span className="text-[12px] text-[var(--text-muted)]">
                  Click any point to open entry
                </span>
              </div>
              <MoodTimelineChart points={recap.moodTimeline} onSelectPoint={onOpenEntry} />
            </section>

            <section className="surface-card rounded-[16px] p-5 sm:p-6 flex flex-col justify-between gap-6">
              <div>
                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                  Mood mix
                </h3>
                <div className="mt-4 space-y-3">
                  {recap.moodBreakdown.map((item) => {
                    const meta = MOODS[item.mood];
                    return (
                      <div key={item.mood}>
                        <div className="flex items-center justify-between text-[12.5px]">
                          <span className="flex items-center gap-2 text-[var(--text-primary)]/90">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span>{meta.label}</span>
                          </span>
                          <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                            {item.count} · {item.percent}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(6, item.percent)}%`,
                              backgroundColor: meta.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {!hasCloudKey && (
                <p className="border-t border-[var(--border-hairline)] pt-3.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
                  Generated locally from your transcripts. Add a Gemini or OpenAI key in Settings for prose summaries.
                </p>
              )}
            </section>
          </div>

          {/* Life categories & Carry-forward plans */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                  What life focused on
                </h3>
                <span className="text-[12px] text-[var(--text-muted)]">
                  Auto-categorized
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {recap.categoryBreakdown.length > 0 ? (
                  recap.categoryBreakdown.map((item) => {
                    const meta = CATEGORIES[item.category];
                    return (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => onSearchCategory(item.category)}
                        className="group block w-full text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="flex items-center gap-2 text-[var(--text-primary)]/90 group-hover:text-[var(--accent)] transition-colors">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span>{meta.label}</span>
                          </span>
                          <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                            {item.percent}% · {item.entryCount} {item.entryCount === 1 ? 'note' : 'notes'}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                          <div
                            className="h-full rounded-full opacity-85 group-hover:opacity-100 transition-opacity"
                            style={{
                              width: `${Math.max(8, Math.round(item.share * 100))}%`,
                              backgroundColor: meta.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Record entries to see automatic category breakdowns.
                  </p>
                )}
              </div>
            </section>

            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                  Plans & intentions mentioned
                </h3>
                <span className="text-[12px] text-[var(--text-muted)]">
                  Pulled from notes
                </span>
              </div>
              <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                {recap.upcomingPlans.length > 0 ? (
                  recap.upcomingPlans.map((plan, idx) => {
                    const meta = CATEGORIES[plan.category];
                    return (
                      <button
                        key={`${plan.date}-${idx}`}
                        type="button"
                        onClick={() => onOpenEntry(plan.date)}
                        className="group flex w-full flex-col gap-1 py-3 first:pt-0 last:pb-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11.5px]">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="text-[var(--text-secondary)]">{meta.shortLabel}</span>
                            <span className="font-mono-num text-[var(--text-muted)]">
                              · {formatShortDate(plan.date)}
                            </span>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.5} />
                        </div>
                        <p className="text-[13px] leading-[1.55] text-[var(--text-primary)]/85 group-hover:text-[var(--text-primary)] transition-colors">
                          {plan.text}
                        </p>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    No upcoming plans or intentions detected in this period.
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Key Moments + Recurring Themes */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] items-start">
            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                Key moments
              </h3>
              <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                {recap.keyMoments.map((moment) => {
                  const meta = MOODS[moment.mood];
                  return (
                    <button
                      key={`${moment.date}-${moment.excerpt.slice(0, 12)}`}
                      type="button"
                      onClick={() => onOpenEntry(moment.date)}
                      className="group flex w-full flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="font-mono-num text-[var(--text-secondary)]">
                            {formatShortDate(moment.date)}
                          </span>
                          <span className="text-[var(--text-muted)]">· {moment.reason}</span>
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.5} />
                      </div>
                      <p className="text-[13.5px] leading-[1.6] text-[var(--text-primary)]/90 group-hover:text-[var(--text-primary)] transition-colors">
                        “{moment.excerpt}”
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="surface-card rounded-[16px] p-5 sm:p-6">
              <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                Recurring themes
              </h3>
              <div className="mt-4 space-y-3">
                {recap.themes.length > 0 ? (
                  recap.themes.map((theme) => {
                    const meta = MOODS[theme.dominantMood];
                    return (
                      <button
                        key={theme.label}
                        type="button"
                        onClick={() => onSearchTheme(theme.label)}
                        className="group block w-full text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="text-[var(--text-primary)]/90 group-hover:text-[var(--accent)] transition-colors">
                            {theme.label}
                          </span>
                          <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                            {theme.count} {theme.count === 1 ? 'note' : 'notes'}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                          <div
                            className="h-full rounded-full transition-opacity group-hover:opacity-100 opacity-80"
                            style={{
                              width: `${Math.max(10, Math.round(theme.share * 100))}%`,
                              backgroundColor: meta.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Record more entries to spot repeating themes.
                  </p>
                )}
              </div>

              {/* People mentioned */}
              {periodPeople.length > 0 && (
                <div className="mt-6 border-t border-[var(--border-hairline)] pt-4">
                  <p className="text-[12px] text-[var(--text-muted)]">
                    People mentioned
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {periodPeople.map((person) => (
                      <button
                        key={person.name}
                        type="button"
                        onClick={() => onSearchTheme(person.name)}
                        className="flex items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: MOODS[person.dominantMood].color }}
                        />
                        <span>{person.name}</span>
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {person.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quiet closing prompt */}
              <div className="mt-6 border-t border-[var(--border-hairline)] pt-4">
                <p className="text-[12px] text-[var(--text-muted)]">
                  Prompt for tonight
                </p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]/85">
                  {recap.closingPrompt}
                </p>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
