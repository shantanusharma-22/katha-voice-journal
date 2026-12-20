import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Search, X } from 'lucide-react';
import type { CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from '../lib/categories';
import { formatDuration, formatMediumDate } from '../lib/dateUtils';
import { MOOD_ORDER, MOODS } from '../lib/moods';
import { askJournalLocally } from '../lib/journalQa';
import { getTodayKey } from '../lib/dateUtils';
import { isSpeechRecognitionSupported, startVoiceQuery } from '../lib/speechRecognition';
import { expandSearchToken } from '../lib/textMatch';

interface SearchModalProps {
  open: boolean;
  entries: JournalEntry[];
  speechLang: string;
  initialQuery?: string;
  initialCategory?: CategoryKey | 'all';
  onChangeSpeechLang: (lang: string) => void;
  onClose: () => void;
  onSelectEntry: (date: string, query: string) => void;
}

function buildSnippet(text: string, query: string): React.ReactNode {
  if (!text) return 'Audio voice note';
  const trimmed = query.trim();
  if (!trimmed) {
    return text.length > 150 ? `${text.slice(0, 150)}…` : text;
  }
  const lower = text.toLowerCase();
  const qLower = trimmed.toLowerCase();
  const firstToken = qLower.split(/\s+/).find((t) => t.length >= 2) || qLower;
  const hitIndex = lower.indexOf(firstToken);
  const start = hitIndex > 45 ? hitIndex - 45 : 0;
  const end = Math.min(text.length, start + 160);
  const slice = `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;

  const tokens = trimmed
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (tokens.length === 0) return slice;
  const splitRe = new RegExp(`(${tokens.join('|')})`, 'gi');
  const matchRe = new RegExp(`^(?:${tokens.join('|')})$`, 'i');
  return slice.split(splitRe).map((part, idx) =>
    matchRe.test(part) ? (
      <mark key={idx} className="search-hit">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

export function SearchModal({
  open,
  entries,
  speechLang,
  initialQuery = '',
  initialCategory = 'all',
  onChangeSpeechLang,
  onClose,
  onSelectEntry,
}: SearchModalProps) {
  const [mode, setMode] = useState<'search' | 'ask'>('search');
  const [query, setQuery] = useState(initialQuery);
  const [moodFilter, setMoodFilter] = useState<MoodKey | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>(initialCategory);
  const [listening, setListening] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const voiceSupported = isSpeechRecognitionSupported();
  const todayKey = useMemo(() => getTodayKey(), []);

  useEffect(() => {
    if (open) {
      setMode('search');
      setQuery(initialQuery);
      setMoodFilter('all');
      setCategoryFilter(initialCategory);
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
    }
  }, [open, initialQuery, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const toggleVoiceSearch = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    const stop = startVoiceQuery(
      speechLang,
      (text) => {
        setQuery(text);
      },
      () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
      () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
    );
    if (stop) {
      stopVoiceRef.current = stop;
      setListening(true);
    }
  };

  const results = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return entries.filter((entry) => {
      if (moodFilter !== 'all' && entry.mood !== moodFilter) return false;
      if (categoryFilter !== 'all') {
        const hasCat =
          entry.primaryCategory === categoryFilter ||
          (entry.categoryBreakdown ?? []).some((b) => b.category === categoryFilter && b.share >= 15);
        if (!hasCat) return false;
      }
      if (tokens.length === 0) return true;
      const catLabel = entry.primaryCategory ? CATEGORIES[entry.primaryCategory].label : '';
      const allCats = (entry.categoryBreakdown ?? []).map((b) => CATEGORIES[b.category].label);
      const haystack = [
        entry.transcript,
        entry.date,
        formatMediumDate(entry.date),
        MOODS[entry.mood].label,
        catLabel,
        ...allCats,
        ...entry.themes,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => {
        const candidates = expandSearchToken(tok);
        return candidates.some((cand) => haystack.includes(cand));
      });
    });
  }, [entries, query, moodFilter, categoryFilter]);

  const qaResult = useMemo(
    () => (mode === 'ask' ? askJournalLocally(query, entries, todayKey) : null),
    [mode, query, entries, todayKey],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[8vh] pb-8 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search voice transcripts"
        className="flex max-h-[82vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
      >
        {/* Mode switcher + Search / Ask input bar with hands-free mic button */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="flex shrink-0 items-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`h-6 rounded-[5px] px-2 text-[11.5px] transition-colors cursor-pointer ${
                mode === 'search'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setMode('ask')}
              className={`h-6 rounded-[5px] px-2 text-[11.5px] transition-colors cursor-pointer ${
                mode === 'ask'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Ask
            </button>
          </div>
          <Search className="hidden sm:block h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'ask'
                ? 'Ask aloud: When was I most stressed?'
                : 'Search transcripts, categories, or dates'
            }
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
          {voiceSupported && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeSpeechLang(speechLang === 'hi-IN' ? 'en-IN' : 'hi-IN')}
                title="Switch voice search language (English/Hinglish vs Hindi)"
                className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11.5px] font-mono-num text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] cursor-pointer transition-colors"
              >
                {speechLang === 'hi-IN' ? 'हिं' : 'EN'}
              </button>
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label={listening ? 'Stop voice search' : 'Search by voice'}
                title="Search by voice"
                className={`flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] transition-colors cursor-pointer ${
                  listening
                    ? 'border-[var(--record)]/50 bg-[var(--record-soft)] text-[#f2a29d]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)]'
                }`}
              >
                {listening ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Listening</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Speak</span>
                  </>
                )}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {mode === 'ask' && qaResult ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Answer from your journal</p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                {qaResult.answer}
              </p>
            </div>

            {!query.trim() && (
              <div className="flex flex-wrap gap-2">
                {[
                  'When was I most stressed?',
                  'What did I talk about with Mom?',
                  'How many notes this month?',
                  'Work & career',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQuery(sample)}
                    className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            )}

            {qaResult.citations.length > 0 && (
              <div className="divide-y divide-[var(--border-hairline)] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
                {qaResult.citations.map((c) => (
                  <button
                    key={c.date}
                    type="button"
                    onClick={() => {
                      onSelectEntry(c.date, '');
                      onClose();
                    }}
                    className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-[var(--bg-raised)]/70 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 text-[12px]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: CATEGORIES[c.category].color }}
                      />
                      <span className="font-medium text-[var(--text-primary)]">
                        {formatMediumDate(c.date)}
                      </span>
                      <span className="text-[var(--text-muted)]">· {MOODS[c.mood].label}</span>
                    </div>
                    <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                      “{c.excerpt}”
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Category filter strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] px-4 py-2">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`h-7 shrink-0 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            All categories
          </button>
          {CATEGORY_ORDER.map((c) => {
            const active = categoryFilter === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategoryFilter(active ? 'all' : c)}
                className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: CATEGORIES[c].color }}
                />
                <span>{CATEGORIES[c].shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Mood filter strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] px-4 py-2">
          <button
            type="button"
            onClick={() => setMoodFilter('all')}
            className={`h-7 shrink-0 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
              moodFilter === 'all'
                ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            All moods
          </button>
          {MOOD_ORDER.map((m) => {
            const active = moodFilter === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMoodFilter(active ? 'all' : m)}
                className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: MOODS[m].color }}
                />
                <span>{MOODS[m].label}</span>
              </button>
            );
          })}
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {results.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[14px] text-[var(--text-secondary)]">
                No matching transcripts found
              </p>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Try another word, clear a filter, or speak a phrase.
              </p>
            </div>
          ) : (
            results.map((entry) => {
              const mood = MOODS[entry.mood];
              const cat = entry.primaryCategory ? CATEGORIES[entry.primaryCategory] : null;
              return (
                <button
                  key={entry.date}
                  type="button"
                  onClick={() => {
                    onSelectEntry(entry.date, query);
                    onClose();
                  }}
                  className="flex w-full flex-col gap-1.5 px-4 py-3.5 text-left hover:bg-[var(--bg-raised)]/70 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: cat ? cat.color : mood.color }}
                      />
                      <span className="font-medium text-[var(--text-primary)]">
                        {formatMediumDate(entry.date)}
                      </span>
                      {cat && (
                        <span className="text-[var(--text-secondary)]">· {cat.shortLabel}</span>
                      )}
                      <span className="text-[var(--text-muted)]">· {mood.label}</span>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {formatDuration(entry.duration)}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {buildSnippet(entry.transcript, query)}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span className="font-mono-num">
            {results.length} {results.length === 1 ? 'entry' : 'entries'}
          </span>
          <span>Esc to close</span>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
