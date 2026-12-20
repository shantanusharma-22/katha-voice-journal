import type { JournalEntry, RecapSummary } from '../types';
import { CATEGORIES, MOMENT_KIND_LABELS } from './categories';
import { formatDuration, formatDurationHuman, formatLongDate } from './dateUtils';
import { MOODS } from './moods';
import { analyzeTranscript } from './recapEngine';
import { downloadBlob, sanitizeBaseEntryFields } from './security';

const saveText = (name: string, text: string, type: string) => downloadBlob(new Blob([text], { type }), name);
const todayTag = () => new Date().toISOString().slice(0, 10);

export function normalizeImportedEntries(list: unknown[], hasAudio: (date: string) => boolean): JournalEntry[] {
  const out: JournalEntry[] = [];
  list.forEach((item, i) => {
    const raw = item as Partial<JournalEntry>;
    const base = sanitizeBaseEntryFields(raw, i);
    if (!base) return;
    const moodOverride = Boolean(raw.moodOverride && base.validMood);
    const categoryOverride = Boolean(raw.categoryOverride && raw.primaryCategory);
    const a = analyzeTranscript(base.transcript, base.validMood, moodOverride, raw.primaryCategory, categoryOverride);
    out.push({
      date: base.date,
      createdAt: base.createdAt,
      updatedAt: base.updatedAt,
      duration: base.duration,
      mimeType: base.mimeType,
      peaks: base.peaks,
      transcript: base.transcript,
      wordCount: a.wordCount,
      transcriptionStatus: base.transcript ? 'complete' : 'empty',
      mood: a.mood,
      moodOverride,
      primaryCategory: a.primaryCategory,
      categoryOverride,
      categoryBreakdown: a.categoryBreakdown,
      categorizedMoments: a.categorizedMoments,
      themes: a.themes,
      highlight: a.highlight,
      isSample: base.isSample,
      hasAudio: hasAudio(base.date),
    });
  });
  return out;
}

export function exportJournalAsJson(entries: JournalEntry[]): void {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
  const payload = { app: 'Katha', exportedAt: new Date().toISOString(), entryCount: sorted.length, entries: sorted.map(({ peaks: _, ...rest }) => rest) };
  saveText(`katha-journal-${todayTag()}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export function exportJournalAsMarkdown(entries: JournalEntry[]): void {
  const body = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => {
    const cat = e.primaryCategory ? ` · ${CATEGORIES[e.primaryCategory].label}` : '';
    const moments = e.categorizedMoments?.length
      ? ['', '### What happened', ...e.categorizedMoments.map((m) => `- **${CATEGORIES[m.category].label}** (${MOMENT_KIND_LABELS[m.kind]}): ${m.text}`)]
      : [];
    return [`## ${formatLongDate(e.date)}`, `*${MOODS[e.mood].label}${cat} · ${formatDuration(e.duration)} · ${e.wordCount} words*`, '', e.transcript || '(No transcript captured)', ...moments, ''].join('\n');
  });
  saveText(`katha-journal-${todayTag()}.md`, ['# Katha (कथा) — Daily voice journal', '', ...body].join('\n'), 'text/markdown');
}

export function exportRecapAsMarkdown(r: RecapSummary): void {
  const lines = [
    `# ${r.title} — ${r.scope === 'year' ? 'Year-end recap' : 'Monthly recap'}`, '',
    `**${r.headline}**`, '',
    `- Entries: ${r.entryCount} of ${r.totalDaysInPeriod} days`,
    `- Speaking time: ${formatDurationHuman(r.totalDurationSec)}`,
    `- Spoken words: ${r.totalWords.toLocaleString()}`,
    `- Longest streak: ${r.longestStreak} days`,
    `- Source: ${r.source === 'local' ? 'On-device analysis' : r.source}`, '',
    ...r.narrative.flatMap((p) => [p, '']),
    ...(r.categoryBreakdown.length ? ['## Life categories', '', ...r.categoryBreakdown.map((c) => `- **${CATEGORIES[c.category].label}** — ${c.percent}% (${c.entryCount} ${c.entryCount === 1 ? 'entry' : 'entries'})`), ''] : []),
    ...(r.themes.length ? ['## Recurring themes', '', ...r.themes.map((t) => `- **${t.label}** — ${t.count} ${t.count === 1 ? 'entry' : 'entries'} (${MOODS[t.dominantMood].label})`), ''] : []),
    ...(r.keyMoments.length ? ['## Key moments', '', ...r.keyMoments.map((m) => `- **${formatLongDate(m.date)}** (${MOODS[m.mood].label}): "${m.excerpt}"`), ''] : []),
    '## Reflection', '', r.closingPrompt, '',
  ];
  saveText(`katha-recap-${r.periodKey}.md`, lines.join('\n'), 'text/markdown');
}

export function parseJournalImportJson(rawText: string, existingDatesWithAudio: Set<string>): JournalEntry[] {
  const parsed = JSON.parse(rawText) as { entries?: unknown };
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : null;
  if (!list) throw new Error('File does not match Katha JSON backup format');
  const out = normalizeImportedEntries(list, (d) => existingDatesWithAudio.has(d));
  if (!out.length) throw new Error('No valid journal entries found in file');
  return out;
}
