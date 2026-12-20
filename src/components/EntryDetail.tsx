import React, { useEffect, useRef, useState } from 'react';
import { Check, Edit3, Plus, RefreshCw, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER, MOMENT_KIND_LABELS } from '../lib/categories';
import { formatClockTime, formatLongDate } from '../lib/dateUtils';
import { isAiProviderReady } from '../lib/aiClient';
import { MOOD_ORDER, MOODS } from '../lib/moods';
import { WaveformPlayer } from './WaveformPlayer';

interface EntryDetailProps {
  entry: JournalEntry;
  settings: AppSettings;
  highlightQuery?: string;
  onUpdateMood: (date: string, mood: MoodKey) => void;
  onUpdateCategory: (date: string, category: CategoryKey) => void;
  onUpdateTranscript: (date: string, transcript: string) => void;
  onRetranscribe?: (entry: JournalEntry) => Promise<void>;
  onCleanAudio?: (entry: JournalEntry) => Promise<void>;
  onDelete: (date: string) => void;
  onSelectTheme?: (theme: string) => void;
  onSelectCategory?: (category: CategoryKey) => void;
  onRerecordToday?: () => void;
  onAppendToday?: () => void;
  isToday?: boolean;
}

function renderHighlighted(text: string, query?: string): React.ReactNode {
  const tokens = (query ?? '').trim().split(/\s+/).filter((t) => t.length >= 2).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!tokens.length) return text;
  const splitRe = new RegExp(`(${tokens.join('|')})`, 'gi');
  const matchRe = new RegExp(`^(?:${tokens.join('|')})$`, 'i');
  return text.split(splitRe).map((part, i) => (matchRe.test(part) ? <mark key={i} className="search-hit">{part}</mark> : <React.Fragment key={i}>{part}</React.Fragment>));
}

function DotPicker<K extends string>({
  value, open, onToggle, onClose, title, menuLabel, widthClass, items, onPick,
}: {
  value: K; open: boolean; onToggle: () => void; onClose: () => void; title: string; menuLabel: string; widthClass: string;
  items: Array<{ key: K; label: string; color: string }>; onPick: (k: K) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => { if (ref.current && !ref.current.contains(ev.target as Node)) onClose(); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose]);
  const current = items.find((i) => i.key === value) ?? items[0];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={onToggle} title={title} className="flex items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: current.color }} />
        <span>{current.label}</span>
      </button>
      {open && (
        <div role="menu" aria-label={menuLabel} className={`absolute right-0 top-[calc(100%+6px)] z-20 ${widthClass} rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]`}>
          {items.map((info) => {
            const active = info.key === value;
            return (
              <button key={info.key} type="button" role="menuitem" onClick={() => { onPick(info.key); onClose(); }} className={`flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer ${active ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]'}`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                <span className="flex-1 text-left">{info.label}</span>
                {active && <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EntryDetail({
  entry, settings, highlightQuery, onUpdateMood, onUpdateCategory, onUpdateTranscript,
  onRetranscribe, onCleanAudio, onDelete, onSelectTheme, onSelectCategory, onRerecordToday, onAppendToday, isToday = false,
}: EntryDetailProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [openMenu, setOpenMenu] = useState<'category' | 'mood' | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.transcript);
  const [busy, setBusy] = useState<'clean' | 'retranscribe' | null>(null);

  useEffect(() => { setConfirmDelete(false); setOpenMenu(null); setEditing(false); setDraft(entry.transcript); }, [entry.date, entry.transcript]);

  const primaryCat: CategoryKey = entry.primaryCategory ?? 'mind';
  const breakdown = entry.categoryBreakdown ?? [];
  const moments = entry.categorizedMoments ?? [];
  const runBusy = async (kind: 'clean' | 'retranscribe', fn?: (e: JournalEntry) => Promise<void>) => {
    if (!fn) return;
    setBusy(kind);
    try { await fn(entry); } finally { setBusy(null); }
  };

  return (
    <article className="surface-card rounded-[16px] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[22px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">{formatLongDate(entry.date)}</h2>
            {entry.isSample && <span className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">Sample</span>}
          </div>
          <p className="mt-1 font-mono-num text-[12px] text-[var(--text-muted)]">
            Saved {formatClockTime(entry.createdAt)} · {entry.wordCount} {entry.wordCount === 1 ? 'word' : 'words'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DotPicker
            value={primaryCat} open={openMenu === 'category'} widthClass="w-52"
            onToggle={() => setOpenMenu((m) => (m === 'category' ? null : 'category'))} onClose={() => setOpenMenu(null)}
            title="Primary category (click to change)" menuLabel="Choose category"
            items={CATEGORY_ORDER.map((k) => ({ key: k, label: CATEGORIES[k].label, color: CATEGORIES[k].color }))}
            onPick={(c) => onUpdateCategory(entry.date, c)}
          />
          <DotPicker
            value={entry.mood} open={openMenu === 'mood'} widthClass="w-40"
            onToggle={() => setOpenMenu((m) => (m === 'mood' ? null : 'mood'))} onClose={() => setOpenMenu(null)}
            title="Detected mood (click to change)" menuLabel="Choose mood"
            items={MOOD_ORDER.map((k) => ({ key: k, label: MOODS[k].label, color: MOODS[k].color }))}
            onPick={(m) => onUpdateMood(entry.date, m)}
          />
        </div>
      </div>

      <div className="mt-4"><WaveformPlayer entry={entry} accentColor={MOODS[entry.mood].color} /></div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[var(--text-muted)]">Transcript</span>
          <div className="flex items-center gap-1.5">
            {onCleanAudio && entry.hasAudio && !entry.isSample && (
              <button type="button" onClick={() => void runBusy('clean', onCleanAudio)} disabled={busy !== null} title="Remove room hum, trim long silences, and normalize volume" className="flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 transition-colors cursor-pointer">
                <Wand2 className="h-3 w-3" strokeWidth={1.5} /><span>{busy === 'clean' ? 'Cleaning' : 'Clean audio'}</span>
              </button>
            )}
            {isAiProviderReady(settings) && entry.hasAudio && !entry.isSample && onRetranscribe && (
              <button type="button" onClick={() => void runBusy('retranscribe', onRetranscribe)} disabled={busy !== null} className="flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 transition-colors cursor-pointer">
                <Sparkles className="h-3 w-3" strokeWidth={1.5} /><span>{busy === 'retranscribe' ? 'Transcribing' : 'Re-transcribe'}</span>
              </button>
            )}
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} title="Adjust transcript text" className="flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                <Edit3 className="h-3 w-3" strokeWidth={1.5} /><span>Fix word</span>
              </button>
            )}
          </div>
        </div>
        {editing ? (
          <div className="mt-2">
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} className="w-full resize-y rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none" />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button type="button" onClick={() => { setDraft(entry.transcript); setEditing(false); }} className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors">
                <X className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Cancel</span>
              </button>
              <button type="button" onClick={() => { onUpdateTranscript(entry.date, draft.trim()); setEditing(false); }} className="flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--text-primary)] px-3 text-[12px] font-medium text-[#141415] hover:bg-white cursor-pointer transition-colors">
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} /><span>Save text</span>
              </button>
            </div>
          </div>
        ) : entry.transcript ? (
          <p className="mt-2 text-[14.5px] leading-[1.68] text-[var(--text-primary)]/90">{renderHighlighted(entry.transcript, highlightQuery)}</p>
        ) : (
          <p className="mt-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-[13px] text-[var(--text-muted)]">
            {entry.transcriptionStatus === 'unsupported'
              ? 'This browser does not support live speech-to-text. Your audio is safely saved. Connect a Gemini or OpenAI key in Settings to transcribe it.'
              : 'No spoken text was detected in this recording. Audio playback is saved above.'}
          </p>
        )}
      </div>

      {(breakdown.length > 0 || moments.length > 0) && (
        <div className="mt-5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">What happened by category</span>
            <span className="text-[11px] text-[var(--text-muted)]">Auto-sorted from transcript</span>
          </div>
          {breakdown.length > 0 && (
            <div className="mt-3">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)] gap-[2px]">
                {breakdown.map((i) => <span key={i.category} title={`${CATEGORIES[i.category].label}: ${i.share}%`} style={{ width: `${Math.max(4, i.share)}%`, backgroundColor: CATEGORIES[i.category].color }} />)}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {breakdown.map((i) => (
                  <button key={i.category} type="button" onClick={() => onSelectCategory?.(i.category)} className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CATEGORIES[i.category].color }} />
                    <span>{CATEGORIES[i.category].shortLabel}</span>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{i.share}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {moments.length > 0 && (
            <div className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {moments.map((m) => (
                <div key={m.id} className="flex flex-col gap-1 py-2.5 first:pt-3 last:pb-0 sm:flex-row sm:items-baseline sm:gap-3">
                  <div className="flex w-[148px] shrink-0 items-center justify-between gap-2 sm:justify-start">
                    <button type="button" onClick={() => onSelectCategory?.(m.category)} className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: CATEGORIES[m.category].color }} />
                      <span className="truncate">{CATEGORIES[m.category].shortLabel}</span>
                    </button>
                    <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]">{MOMENT_KIND_LABELS[m.kind]}</span>
                  </div>
                  <p className="min-w-0 flex-1 text-[13px] leading-[1.55] text-[var(--text-primary)]/85">{m.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.themes.length ? entry.themes.map((t) => (
            <button key={t} type="button" onClick={() => onSelectTheme?.(t)} className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer">{t}</button>
          )) : <span className="text-[12px] text-[var(--text-muted)]">No themes tagged yet</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isToday && onAppendToday && (
            <button type="button" onClick={onAppendToday} className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[12px] font-medium text-[var(--accent)] hover:border-[var(--accent)]/60 transition-colors cursor-pointer">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} /><span>Add to note</span>
            </button>
          )}
          {isToday && onRerecordToday && (
            <button type="button" onClick={onRerecordToday} className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer">
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Re-record</span>
            </button>
          )}
          {!confirmDelete ? (
            <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Delete entry" className="flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] text-[var(--text-muted)] hover:bg-[var(--record-soft)] hover:text-[#f08b86] transition-colors cursor-pointer">
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Delete</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-8 rounded-[8px] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer transition-colors">Cancel</button>
              <button type="button" onClick={() => onDelete(entry.date)} className="h-8 rounded-[8px] bg-[var(--record)] px-2.5 text-[12px] font-medium text-white hover:bg-[var(--record-hover)] cursor-pointer transition-colors">Delete note</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
