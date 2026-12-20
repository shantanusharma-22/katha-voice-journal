import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Search, X } from 'lucide-react';
import type { CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from '../lib/categories';
import { formatDuration, formatMediumDate, getTodayKey } from '../lib/dateUtils';
import { MOOD_ORDER, MOODS } from '../lib/moods';
import { askJournalLocally } from '../lib/journalQa';
import { isSpeechRecognitionSupported, startVoiceQuery } from '../lib/speechRecognition';
import { expandSearchToken } from '../lib/textMatch';

interface SearchModalProps {
  open: boolean; entries: JournalEntry[]; speechLang: string;
  initialQuery?: string; initialCategory?: CategoryKey | 'all';
  onChangeSpeechLang: (lang: string) => void; onClose: () => void;
  onSelectEntry: (date: string, query: string) => void;
}

function buildSnippet(text: string, query: string): React.ReactNode {
  if (!text) return 'Audio voice note';
  const trimmed = query.trim();
  if (!trimmed) return text.length > 150 ? `${text.slice(0, 150)}…` : text;
  const first = trimmed.toLowerCase().split(/\s+/).find((t) => t.length >= 2) || trimmed.toLowerCase();
  const hit = text.toLowerCase().indexOf(first);
  const start = hit > 45 ? hit - 45 : 0, end = Math.min(text.length, start + 160);
  const slice = `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
  const tokens = trimmed.split(/\s+/).filter((t) => t.length >= 2).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!tokens.length) return slice;
  const splitRe = new RegExp(`(${tokens.join('|')})`, 'gi'), matchRe = new RegExp(`^(?:${tokens.join('|')})$`, 'i');
  return slice.split(splitRe).map((p, i) => (matchRe.test(p) ? <mark key={i} className="search-hit">{p}</mark> : <React.Fragment key={i}>{p}</React.Fragment>));
}

function FilterRow<K extends string>({ value, allLabel, items, onPick }: {
  value: K | 'all'; allLabel: string; items: Array<{ key: K; label: string; color: string }>; onPick: (v: K | 'all') => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] px-4 py-2">
      <button type="button" onClick={() => onPick('all')} className={`h-7 shrink-0 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${value === 'all' ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>{allLabel}</button>
      {items.map((it) => (
        <button key={it.key} type="button" onClick={() => onPick(value === it.key ? 'all' : it.key)} className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${value === it.key ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: it.color }} /><span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export function SearchModal({
  open, entries, speechLang, initialQuery = '', initialCategory = 'all', onChangeSpeechLang, onClose, onSelectEntry,
}: SearchModalProps) {
  const [mode, setMode] = useState<'search' | 'ask'>('search');
  const [query, setQuery] = useState(initialQuery);
  const [moodFilter, setMoodFilter] = useState<MoodKey | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>(initialCategory);
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const todayKey = useMemo(() => getTodayKey(), []);
  const stopVoice = () => { stopRef.current?.(); stopRef.current = null; setListening(false); };

  useEffect(() => {
    if (open) { setMode('search'); setQuery(initialQuery); setMoodFilter('all'); setCategoryFilter(initialCategory); setTimeout(() => inputRef.current?.focus(), 40); }
    else stopVoice();
  }, [open, initialQuery, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleVoice = () => {
    if (listening) return stopVoice();
    const stop = startVoiceQuery(speechLang, (t) => setQuery(t), stopVoice, stopVoice);
    if (stop) { stopRef.current = stop; setListening(true); }
  };

  const results = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((e) => {
      if (moodFilter !== 'all' && e.mood !== moodFilter) return false;
      if (categoryFilter !== 'all' && e.primaryCategory !== categoryFilter && !(e.categoryBreakdown ?? []).some((b) => b.category === categoryFilter && b.share >= 15)) return false;
      if (!tokens.length) return true;
      const hay = [e.transcript, e.date, formatMediumDate(e.date), MOODS[e.mood].label, e.primaryCategory ? CATEGORIES[e.primaryCategory].label : '', ...(e.categoryBreakdown ?? []).map((b) => CATEGORIES[b.category].label), ...e.themes].join(' ').toLowerCase();
      return tokens.every((tok) => expandSearchToken(tok).some((c) => hay.includes(c)));
    });
  }, [entries, query, moodFilter, categoryFilter]);

  const qa = useMemo(() => (mode === 'ask' ? askJournalLocally(query, entries, todayKey) : null), [mode, query, entries, todayKey]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[8vh] pb-8 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Search voice transcripts" className="flex max-h-[82vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="flex shrink-0 items-center rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
            {(['search', 'ask'] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={`h-6 rounded-[5px] px-2 text-[11.5px] capitalize transition-colors cursor-pointer ${mode === m ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>{m}</button>
            ))}
          </div>
          <Search className="hidden sm:block h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
          <input ref={inputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={mode === 'ask' ? 'Ask aloud: When was I most stressed?' : 'Search transcripts, categories, or dates'} className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer"><X className="h-3.5 w-3.5" strokeWidth={1.5} /></button>}
          {isSpeechRecognitionSupported() && (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={() => onChangeSpeechLang(speechLang === 'hi-IN' ? 'en-IN' : 'hi-IN')} title="Switch voice search language (English/Hinglish vs Hindi)" className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 font-mono-num text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">{speechLang === 'hi-IN' ? 'हिं' : 'EN'}</button>
              <button type="button" onClick={toggleVoice} aria-label={listening ? 'Stop voice search' : 'Search by voice'} title="Search by voice" className={`flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] transition-colors cursor-pointer ${listening ? 'border-[var(--record)]/50 bg-[var(--record-soft)] text-[#f2a29d]' : 'border-[var(--border-hairline)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
                {listening ? <><MicOff className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Listening</span></> : <><Mic className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Speak</span></>}
              </button>
            </div>
          )}
          <button type="button" onClick={onClose} aria-label="Close search" className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer"><X className="h-4 w-4" strokeWidth={1.5} /></button>
        </div>

        {mode === 'ask' && qa ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Answer from your journal</p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[var(--text-primary)]">{qa.answer}</p>
            </div>
            {!query.trim() && (
              <div className="flex flex-wrap gap-2">
                {['When was I most stressed?', 'What did I talk about with Mom?', 'How many notes this month?', 'Work & career'].map((s) => (
                  <button key={s} type="button" onClick={() => setQuery(s)} className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">{s}</button>
                ))}
              </div>
            )}
            {qa.citations.length > 0 && (
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                {qa.citations.map((c) => (
                  <button key={c.date} type="button" onClick={() => { onSelectEntry(c.date, ''); onClose(); }} className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-[var(--bg-raised)]/70 cursor-pointer transition-colors">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CATEGORIES[c.category].color }} />
                      <span className="font-medium text-[var(--text-primary)]">{formatMediumDate(c.date)}</span>
                      <span className="text-[var(--text-muted)]">· {MOODS[c.mood].label}</span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">“{c.excerpt}”</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <FilterRow value={categoryFilter} allLabel="All categories" items={CATEGORY_ORDER.map((k) => ({ key: k, label: CATEGORIES[k].shortLabel, color: CATEGORIES[k].color }))} onPick={setCategoryFilter} />
            <FilterRow value={moodFilter} allLabel="All moods" items={MOOD_ORDER.map((k) => ({ key: k, label: MOODS[k].label, color: MOODS[k].color }))} onPick={setMoodFilter} />
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {!results.length ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-[14px] text-[var(--text-secondary)]">No matching transcripts found</p>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">Try another word, clear a filter, or speak a phrase.</p>
                </div>
              ) : results.map((e) => {
                const mood = MOODS[e.mood], cat = e.primaryCategory ? CATEGORIES[e.primaryCategory] : null;
                return (
                  <button key={e.date} type="button" onClick={() => { onSelectEntry(e.date, query); onClose(); }} className="flex w-full flex-col gap-1.5 px-4 py-3.5 text-left hover:bg-[var(--bg-raised)]/70 transition-colors cursor-pointer">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat ? cat.color : mood.color }} />
                        <span className="font-medium text-[var(--text-primary)]">{formatMediumDate(e.date)}</span>
                        {cat && <span className="text-[var(--text-secondary)]">· {cat.shortLabel}</span>}
                        <span className="text-[var(--text-muted)]">· {mood.label}</span>
                      </div>
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{formatDuration(e.duration)}</span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{buildSnippet(e.transcript, query)}</p>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
              <span className="font-mono-num">{results.length} {results.length === 1 ? 'entry' : 'entries'}</span><span>Esc to close</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
