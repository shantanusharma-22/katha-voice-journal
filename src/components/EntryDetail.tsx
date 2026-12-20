import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, Trash2, Edit3, Check, X, Plus, Wand2 } from 'lucide-react';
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

function renderHighlightedText(text: string, query?: string): React.ReactNode {
  if (!query || !query.trim()) return text;
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (tokens.length === 0) return text;
  const splitRegex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const matchRegex = new RegExp(`^(?:${tokens.join('|')})$`, 'i');
  const parts = text.split(splitRegex);
  return parts.map((part, idx) =>
    matchRegex.test(part) ? (
      <mark key={idx} className="search-hit">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

export function EntryDetail({
  entry,
  settings,
  highlightQuery,
  onUpdateMood,
  onUpdateCategory,
  onUpdateTranscript,
  onRetranscribe,
  onCleanAudio,
  onDelete,
  onSelectTheme,
  onSelectCategory,
  onRerecordToday,
  onAppendToday,
  isToday = false,
}: EntryDetailProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const moodPickerRef = useRef<HTMLDivElement | null>(null);
  const categoryPickerRef = useRef<HTMLDivElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(entry.transcript);
  const [retranscribing, setRetranscribing] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    if (!showMoodPicker) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (moodPickerRef.current && !moodPickerRef.current.contains(ev.target as Node)) {
        setShowMoodPicker(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [showMoodPicker]);

  useEffect(() => {
    if (!showCategoryPicker) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (categoryPickerRef.current && !categoryPickerRef.current.contains(ev.target as Node)) {
        setShowCategoryPicker(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [showCategoryPicker]);

  useEffect(() => {
    setConfirmDelete(false);
    setShowMoodPicker(false);
    setShowCategoryPicker(false);
    setEditing(false);
    setDraftText(entry.transcript);
  }, [entry.date, entry.transcript]);

  const moodMeta = MOODS[entry.mood];
  const primaryCat: CategoryKey = entry.primaryCategory ?? 'mind';
  const catMeta = CATEGORIES[primaryCat];
  const breakdown = entry.categoryBreakdown ?? [];
  const moments = entry.categorizedMoments ?? [];
  const hasCloudKey = isAiProviderReady(settings);

  const handleSaveDraft = () => {
    onUpdateTranscript(entry.date, draftText.trim());
    setEditing(false);
  };

  const handleRetranscribe = async () => {
    if (!onRetranscribe) return;
    setRetranscribing(true);
    try {
      await onRetranscribe(entry);
    } finally {
      setRetranscribing(false);
    }
  };

  return (
    <article className="surface-card rounded-[16px] p-5 sm:p-6">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[22px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
              {formatLongDate(entry.date)}
            </h2>
            {entry.isSample && (
              <span className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                Sample
              </span>
            )}
          </div>
          <p className="mt-1 font-mono-num text-[12px] text-[var(--text-muted)]">
            Saved {formatClockTime(entry.createdAt)} · {entry.wordCount} {entry.wordCount === 1 ? 'word' : 'words'}
          </p>
        </div>

        {/* One-tap Category + Mood pickers (no typing needed) */}
        <div className="flex flex-wrap items-center gap-2">
          <div ref={categoryPickerRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMoodPicker(false);
                setShowCategoryPicker((v) => !v);
              }}
              className="flex items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
              title="Primary category (click to change)"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: catMeta.color }}
              />
              <span>{catMeta.label}</span>
            </button>

            {showCategoryPicker && (
              <div
                role="menu"
                aria-label="Choose category"
                className="absolute right-0 top-[calc(100%+6px)] z-20 w-52 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
              >
                {CATEGORY_ORDER.map((c) => {
                  const info = CATEGORIES[c];
                  const active = c === primaryCat;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onUpdateCategory(entry.date, c);
                        setShowCategoryPicker(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: info.color }}
                      />
                      <span className="flex-1 text-left">{info.label}</span>
                      {active && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div ref={moodPickerRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowCategoryPicker(false);
                setShowMoodPicker((v) => !v);
              }}
              className="flex items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
              title="Detected mood (click to change)"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: moodMeta.color }}
              />
              <span>{moodMeta.label}</span>
            </button>

            {showMoodPicker && (
              <div
                role="menu"
                aria-label="Choose mood"
                className="absolute right-0 top-[calc(100%+6px)] z-20 w-40 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
              >
                {MOOD_ORDER.map((m) => {
                  const info = MOODS[m];
                  const active = m === entry.mood;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onUpdateMood(entry.date, m);
                        setShowMoodPicker(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: info.color }}
                      />
                      <span className="flex-1 text-left">{info.label}</span>
                      {active && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Audio player */}
      <div className="mt-4">
        <WaveformPlayer entry={entry} accentColor={moodMeta.color} />
      </div>

      {/* Transcript */}
      <div className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[var(--text-muted)]">Transcript</span>
          <div className="flex items-center gap-1.5">
            {onCleanAudio && entry.hasAudio && !entry.isSample && (
              <button
                type="button"
                onClick={async () => {
                  setCleaning(true);
                  try {
                    await onCleanAudio(entry);
                  } finally {
                    setCleaning(false);
                  }
                }}
                disabled={cleaning}
                className="flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 transition-colors cursor-pointer"
                title="Remove room hum, trim long silences, and normalize volume"
              >
                <Wand2 className="h-3 w-3" strokeWidth={1.5} />
                <span>{cleaning ? 'Cleaning' : 'Clean audio'}</span>
              </button>
            )}
            {hasCloudKey && entry.hasAudio && !entry.isSample && onRetranscribe && (
              <button
                type="button"
                onClick={handleRetranscribe}
                disabled={retranscribing}
                className="flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3 w-3" strokeWidth={1.5} />
                <span>{retranscribing ? 'Transcribing' : 'Re-transcribe'}</span>
              </button>
            )}
            {!editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Adjust transcript text"
              >
                <Edit3 className="h-3 w-3" strokeWidth={1.5} />
                <span>Fix word</span>
              </button>
            )}
          </div>
        </div>

        {editing ? (
          <div className="mt-2">
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={5}
              className="w-full resize-y rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftText(entry.transcript);
                  setEditing(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--text-primary)] px-3 text-[12px] font-medium text-[#141415] hover:bg-white cursor-pointer transition-colors"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Save text</span>
              </button>
            </div>
          </div>
        ) : entry.transcript ? (
          <p className="mt-2 text-[14.5px] leading-[1.68] text-[var(--text-primary)]/90">
            {renderHighlightedText(entry.transcript, highlightQuery)}
          </p>
        ) : (
          <p className="mt-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-[13px] text-[var(--text-muted)]">
            {entry.transcriptionStatus === 'unsupported'
              ? 'This browser does not support live speech-to-text. Your audio is safely saved. Connect a Gemini or OpenAI key in Settings to transcribe it.'
              : 'No spoken text was detected in this recording. Audio playback is saved above.'}
          </p>
        )}
      </div>

      {/* Auto-categorized breakdown: What's going on */}
      {(breakdown.length > 0 || moments.length > 0) && (
        <div className="mt-5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              What happened by category
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Auto-sorted from transcript
            </span>
          </div>

          {/* Stacked proportional bar */}
          {breakdown.length > 0 && (
            <div className="mt-3">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)] gap-[2px]">
                {breakdown.map((item) => (
                  <span
                    key={item.category}
                    title={`${CATEGORIES[item.category].label}: ${item.share}%`}
                    style={{
                      width: `${Math.max(4, item.share)}%`,
                      backgroundColor: CATEGORIES[item.category].color,
                    }}
                  />
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {breakdown.map((item) => {
                  const meta = CATEGORIES[item.category];
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => onSelectCategory?.(item.category)}
                      className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.shortLabel}</span>
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {item.share}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sentence-level categorized moments */}
          {moments.length > 0 && (
            <div className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {moments.map((moment) => {
                const meta = CATEGORIES[moment.category];
                return (
                  <div key={moment.id} className="flex flex-col gap-1 py-2.5 first:pt-3 last:pb-0 sm:flex-row sm:items-baseline sm:gap-3">
                    <div className="flex w-[148px] shrink-0 items-center justify-between gap-2 sm:justify-start">
                      <button
                        type="button"
                        onClick={() => onSelectCategory?.(moment.category)}
                        className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate">{meta.shortLabel}</span>
                      </button>
                      <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                        {MOMENT_KIND_LABELS[moment.kind]}
                      </span>
                    </div>
                    <p className="min-w-0 flex-1 text-[13px] leading-[1.55] text-[var(--text-primary)]/85">
                      {moment.text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Themes + Actions footer */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.themes.length > 0 ? (
            entry.themes.map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => onSelectTheme?.(theme)}
                className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                {theme}
              </button>
            ))
          ) : (
            <span className="text-[12px] text-[var(--text-muted)]">No themes tagged yet</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isToday && onAppendToday && (
            <button
              type="button"
              onClick={onAppendToday}
              className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[12px] font-medium text-[var(--accent)] hover:border-[var(--accent)]/60 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Add to note</span>
            </button>
          )}
          {isToday && onRerecordToday && (
            <button
              type="button"
              onClick={onRerecordToday}
              className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Re-record</span>
            </button>
          )}

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete entry"
              className="flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] text-[var(--text-muted)] hover:bg-[var(--record-soft)] hover:text-[#f08b86] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Delete</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-8 rounded-[8px] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onDelete(entry.date)}
                className="h-8 rounded-[8px] bg-[var(--record)] px-2.5 text-[12px] font-medium text-white hover:bg-[var(--record-hover)] cursor-pointer transition-colors"
              >
                Delete note
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
