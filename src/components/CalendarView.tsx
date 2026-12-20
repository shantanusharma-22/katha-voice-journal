import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Mic } from 'lucide-react';
import type { AppSettings, CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from '../lib/categories';
import {
  formatDuration,
  formatLongDate,
  formatMonthKey,
  formatMonthTitle,
  getDaysInMonth,
  getMondayBasedDay,
  parseDateKey,
  SHORT_WEEKDAYS,
  toDateKey,
} from '../lib/dateUtils';
import { MOODS } from '../lib/moods';
import { EntryDetail } from './EntryDetail';

interface CalendarViewProps {
  entries: JournalEntry[];
  todayKey: string;
  selectedDate: string;
  viewMonth: { year: number; monthIndex: number };
  settings: AppSettings;
  highlightQuery?: string;
  onChangeMonth: (next: { year: number; monthIndex: number }) => void;
  onSelectDate: (date: string) => void;
  onUpdateMood: (date: string, mood: MoodKey) => void;
  onUpdateCategory: (date: string, category: CategoryKey) => void;
  onUpdateTranscript: (date: string, transcript: string) => void;
  onRetranscribe: (entry: JournalEntry) => Promise<void>;
  onCleanAudio: (entry: JournalEntry) => Promise<void>;
  onDelete: (date: string) => void;
  onGoRecordToday: () => void;
  onSearchTheme: (theme: string) => void;
  onSearchCategory: (category: CategoryKey) => void;
}

export function CalendarView({
  entries,
  todayKey,
  selectedDate,
  viewMonth,
  settings,
  highlightQuery,
  onChangeMonth,
  onSelectDate,
  onUpdateMood,
  onUpdateCategory,
  onUpdateTranscript,
  onRetranscribe,
  onCleanAudio,
  onDelete,
  onGoRecordToday,
  onSearchTheme,
  onSearchCategory,
}: CalendarViewProps) {
  const [colorBy, setColorBy] = useState<'mood' | 'category'>('category');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>('all');

  const entryMap = useMemo(() => {
    const map = new Map<string, JournalEntry>();
    for (const e of entries) map.set(e.date, e);
    return map;
  }, [entries]);

  const monthKey = formatMonthKey(viewMonth.year, viewMonth.monthIndex);
  const monthEntries = useMemo(
    () => entries.filter((e) => e.date.startsWith(`${monthKey}-`)),
    [entries, monthKey],
  );

  const filteredMonthEntries = useMemo(() => {
    if (categoryFilter === 'all') return monthEntries;
    return monthEntries.filter((e) => {
      if (e.primaryCategory === categoryFilter) return true;
      return (e.categoryBreakdown ?? []).some((b) => b.category === categoryFilter && b.share >= 20);
    });
  }, [monthEntries, categoryFilter]);

  const activeCategories = useMemo(() => {
    const counts = new Map<CategoryKey, number>();
    for (const e of monthEntries) {
      if (e.primaryCategory) {
        counts.set(e.primaryCategory, (counts.get(e.primaryCategory) ?? 0) + 1);
      }
    }
    return CATEGORY_ORDER.filter((c) => (counts.get(c) ?? 0) > 0).map((c) => ({
      key: c,
      count: counts.get(c) ?? 0,
    }));
  }, [monthEntries]);

  const cells = useMemo(() => {
    const first = new Date(viewMonth.year, viewMonth.monthIndex, 1, 12, 0, 0);
    const startOffset = getMondayBasedDay(first);
    const daysInMonth = getDaysInMonth(viewMonth.year, viewMonth.monthIndex);
    const out: Array<{ dateKey: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < startOffset; i++) {
      const d = new Date(viewMonth.year, viewMonth.monthIndex, 1 - (startOffset - i), 12, 0, 0);
      out.push({ dateKey: toDateKey(d), day: d.getDate(), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewMonth.year, viewMonth.monthIndex, day, 12, 0, 0);
      out.push({ dateKey: toDateKey(d), day, inMonth: true });
    }
    while (out.length % 7 !== 0) {
      const nextIdx = out.length - startOffset - daysInMonth + 1;
      const d = new Date(viewMonth.year, viewMonth.monthIndex + 1, nextIdx, 12, 0, 0);
      out.push({ dateKey: toDateKey(d), day: d.getDate(), inMonth: false });
    }
    return out;
  }, [viewMonth.year, viewMonth.monthIndex]);

  const selectedEntry = entryMap.get(selectedDate) ?? null;

  const shiftMonth = (delta: number) => {
    const d = new Date(viewMonth.year, viewMonth.monthIndex + delta, 1, 12, 0, 0);
    setCategoryFilter('all');
    onChangeMonth({ year: d.getFullYear(), monthIndex: d.getMonth() });
  };

  const jumpToToday = () => {
    const t = parseDateKey(todayKey);
    setCategoryFilter('all');
    onChangeMonth({ year: t.getFullYear(), monthIndex: t.getMonth() });
    onSelectDate(todayKey);
  };

  const matchesFilter = (entry?: JournalEntry): boolean => {
    if (!entry) return false;
    if (categoryFilter === 'all') return true;
    if (entry.primaryCategory === categoryFilter) return true;
    return (entry.categoryBreakdown ?? []).some((b) => b.category === categoryFilter && b.share >= 20);
  };

  return (
    <div className="view-enter mx-auto max-w-[1140px]">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono-num text-[12px] text-[var(--text-muted)]">
            Calendar
          </p>
          <h1 className="mt-1 font-display text-[30px] sm:text-[34px] font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-[1.15]">
            {formatMonthTitle(viewMonth.year, viewMonth.monthIndex)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono-num text-[12px] text-[var(--text-muted)]">
            {categoryFilter === 'all'
              ? `${monthEntries.length} ${monthEntries.length === 1 ? 'note' : 'notes'}`
              : `${filteredMonthEntries.length} of ${monthEntries.length}`}
          </span>

          {/* Color-by toggle */}
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => setColorBy('category')}
              className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                colorBy === 'category'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Category
            </button>
            <button
              type="button"
              onClick={() => setColorBy('mood')}
              className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                colorBy === 'mood'
                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Mood
            </button>
          </div>

          <button
            type="button"
            onClick={jumpToToday}
            className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
          >
            Today
          </button>
          <div className="flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      {/* Auto-category filter strip */}
      {activeCategories.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`h-7 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'surface-active text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-secondary)]'
            }`}
          >
            All categories
          </button>
          {activeCategories.map(({ key, count }) => {
            const meta = CATEGORIES[key];
            const active = categoryFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(active ? 'all' : key)}
                className={`flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'surface-active text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                <span>{meta.shortLabel}</span>
                <span className="font-mono-num text-[11px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(360px,460px)_minmax(0,1fr)] items-start">
        {/* Calendar month grid */}
        <section className="surface-card rounded-[16px] p-4 sm:p-5">
          <div className="grid grid-cols-7 gap-1 pb-2 text-center">
            {SHORT_WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[11px] font-medium text-[var(--text-muted)]">
                {wd}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map(({ dateKey, day, inMonth }) => {
              const entry = entryMap.get(dateKey);
              const isSelected = dateKey === selectedDate;
              const isToday = dateKey === todayKey;
              const catKey = entry?.primaryCategory ?? 'mind';
              const dotColor = entry
                ? colorBy === 'category'
                  ? CATEGORIES[catKey].color
                  : MOODS[entry.mood].color
                : undefined;
              const dimmed = entry && categoryFilter !== 'all' && !matchesFilter(entry);

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => {
                    if (!inMonth) {
                      const d = parseDateKey(dateKey);
                      setCategoryFilter('all');
                      onChangeMonth({ year: d.getFullYear(), monthIndex: d.getMonth() });
                    }
                    onSelectDate(dateKey);
                  }}
                  title={
                    entry
                      ? `${formatLongDate(dateKey)} · ${CATEGORIES[catKey].label} · ${MOODS[entry.mood].label} · ${formatDuration(entry.duration)}`
                      : formatLongDate(dateKey)
                  }
                  className={`relative flex h-12 sm:h-15 flex-col items-start justify-between rounded-[8px] border p-1.5 sm:p-2 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
                      : entry && inMonth && !dimmed
                        ? 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 text-[var(--text-primary)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-raised)]/80'
                        : inMonth
                          ? 'border-[var(--border-hairline)]/45 text-[var(--text-secondary)] hover:bg-[var(--bg-raised)]/50'
                          : 'border-transparent text-[var(--text-muted)]/40 hover:bg-[var(--bg-raised)]/40'
                  } ${dimmed ? 'opacity-30' : ''}`}
                >
                  <span
                    className={`font-mono-num text-[11.5px] leading-none ${
                      isToday && !isSelected ? 'text-[var(--accent)] font-medium' : ''
                    }`}
                  >
                    {day}
                  </span>
                  <div className="flex w-full items-center justify-between gap-1">
                    {entry ? (
                      <>
                        <span
                          className="block h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: dotColor,
                            opacity: inMonth ? 1 : 0.45,
                          }}
                        />
                        <span className="hidden sm:inline font-mono-num text-[9.5px] leading-none text-[var(--text-muted)]">
                          {Math.floor(entry.duration / 60)}:{String(Math.round(entry.duration % 60)).padStart(2, '0')}
                        </span>
                      </>
                    ) : isToday ? (
                      <span className="block h-1.5 w-1.5 rounded-full bg-[var(--accent)]/70" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Quiet legend synced to colorBy mode */}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--border-hairline)] pt-3.5 text-[11px] text-[var(--text-muted)]">
            {colorBy === 'category'
              ? CATEGORY_ORDER.map((c) => (
                  <span key={c} className="flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: CATEGORIES[c].color }}
                    />
                    <span>{CATEGORIES[c].shortLabel}</span>
                  </span>
                ))
              : (['grounded', 'energized', 'grateful', 'reflective', 'stressed', 'low'] as MoodKey[]).map(
                  (m) => (
                    <span key={m} className="flex items-center gap-1.5">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: MOODS[m].color }}
                      />
                      <span>{MOODS[m].label}</span>
                    </span>
                  ),
                )}
          </div>

          {/* Month entry list beneath calendar for quick browsing */}
          {filteredMonthEntries.length > 0 && (
            <div className="mt-4 border-t border-[var(--border-hairline)] pt-3.5">
              <p className="mb-2 text-[12px] text-[var(--text-muted)]">
                {categoryFilter === 'all'
                  ? 'Entries this month'
                  : `${CATEGORIES[categoryFilter].label} entries`}
              </p>
              <div className="flex max-h-[240px] flex-col gap-0.5 overflow-y-auto pr-1">
                {filteredMonthEntries.map((entry) => {
                  const active = entry.date === selectedDate;
                  const catKey = entry.primaryCategory ?? 'mind';
                  const dotColor =
                    colorBy === 'category' ? CATEGORIES[catKey].color : MOODS[entry.mood].color;
                  return (
                    <button
                      key={entry.date}
                      type="button"
                      onClick={() => onSelectDate(entry.date)}
                      className={`flex h-9 shrink-0 items-center gap-2.5 rounded-[7px] px-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)]/50 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="font-mono-num text-[12px] w-7 shrink-0">
                        {entry.date.slice(8, 10)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px]">
                        {entry.highlight || entry.transcript || 'Voice note'}
                      </span>
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {formatDuration(entry.duration)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Selected day detail panel */}
        <section>
          {selectedEntry ? (
            <EntryDetail
              entry={selectedEntry}
              settings={settings}
              highlightQuery={highlightQuery}
              isToday={selectedEntry.date === todayKey}
              onUpdateMood={onUpdateMood}
              onUpdateCategory={onUpdateCategory}
              onUpdateTranscript={onUpdateTranscript}
              onRetranscribe={onRetranscribe}
              onCleanAudio={onCleanAudio}
              onDelete={onDelete}
              onSelectTheme={onSearchTheme}
              onSelectCategory={onSearchCategory}
              onRerecordToday={onGoRecordToday}
            />
          ) : (
            <div className="surface-card flex min-h-[300px] flex-col items-center justify-center rounded-[16px] p-8 text-center">
              <p className="font-mono-num text-[12px] text-[var(--text-muted)]">
                {formatLongDate(selectedDate)}
              </p>
              <h2 className="mt-2 text-[17px] font-medium text-[var(--text-primary)]">
                No voice note saved for this day
              </h2>
              <p className="mt-1.5 max-w-[360px] text-[13px] text-[var(--text-secondary)]">
                {selectedDate === todayKey
                  ? 'Head to Today to record one voice note capturing how your day unfolded.'
                  : 'Select a day marked with a dot on the calendar to listen and read its transcript.'}
              </p>
              {selectedDate === todayKey && (
                <button
                  type="button"
                  onClick={onGoRecordToday}
                  className="mt-5 flex h-9 items-center gap-2 rounded-[8px] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                >
                  <Mic className="h-4 w-4" strokeWidth={1.75} />
                  <span>Record today</span>
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
