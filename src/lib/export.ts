import type { JournalEntry, MoodKey, RecapSummary } from '../types';
import { CATEGORIES, MOMENT_KIND_LABELS } from './categories';
import { fallbackPeaks } from './audioRecorder';
import { formatDuration, formatDurationHuman, formatLongDate } from './dateUtils';
import { MOOD_ORDER, MOODS } from './moods';
import { analyzeTranscript } from './recapEngine';

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJournalAsJson(entries: JournalEntry[]): void {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
  const payload = {
    app: 'Vesper',
    exportedAt: new Date().toISOString(),
    entryCount: sorted.length,
    entries: sorted.map(({ peaks: _peaks, ...rest }) => rest),
  };
  downloadFile(
    `vesper-journal-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
  );
}

export function exportJournalAsMarkdown(entries: JournalEntry[]): void {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
  const sections = sorted.map((entry) => {
    const cat = entry.primaryCategory ? ` · ${CATEGORIES[entry.primaryCategory].label}` : '';
    const meta = `${MOODS[entry.mood].label}${cat} · ${formatDuration(entry.duration)} · ${entry.wordCount} words`;
    const momentsBlock =
      entry.categorizedMoments && entry.categorizedMoments.length > 0
        ? [
            '',
            '### What happened',
            ...entry.categorizedMoments.map(
              (m) => `- **${CATEGORIES[m.category].label}** (${MOMENT_KIND_LABELS[m.kind]}): ${m.text}`,
            ),
          ]
        : [];
    return [
      `## ${formatLongDate(entry.date)}`,
      `*${meta}*`,
      '',
      entry.transcript || '(No transcript captured)',
      ...momentsBlock,
      '',
    ].join('\n');
  });
  const doc = ['# Vesper — Daily voice journal', '', ...sections].join('\n');
  downloadFile(`vesper-journal-${new Date().toISOString().slice(0, 10)}.md`, doc, 'text/markdown');
}

export function exportRecapAsMarkdown(recap: RecapSummary): void {
  const lines: string[] = [
    `# ${recap.title} — ${recap.scope === 'year' ? 'Year-end recap' : 'Monthly recap'}`,
    '',
    `**${recap.headline}**`,
    '',
    `- Entries: ${recap.entryCount} of ${recap.totalDaysInPeriod} days`,
    `- Speaking time: ${formatDurationHuman(recap.totalDurationSec)}`,
    `- Spoken words: ${recap.totalWords.toLocaleString()}`,
    `- Longest streak: ${recap.longestStreak} days`,
    `- Source: ${recap.source === 'local' ? 'On-device analysis' : recap.source}`,
    '',
    ...recap.narrative.flatMap((p) => [p, '']),
  ];

  if (recap.categoryBreakdown.length > 0) {
    lines.push('## Life categories', '');
    for (const c of recap.categoryBreakdown) {
      lines.push(
        `- **${CATEGORIES[c.category].label}** — ${c.percent}% (${c.entryCount} ${c.entryCount === 1 ? 'entry' : 'entries'})`,
      );
    }
    lines.push('');
  }

  if (recap.themes.length > 0) {
    lines.push('## Recurring themes', '');
    for (const t of recap.themes) {
      lines.push(`- **${t.label}** — ${t.count} ${t.count === 1 ? 'entry' : 'entries'} (${MOODS[t.dominantMood].label})`);
    }
    lines.push('');
  }

  if (recap.keyMoments.length > 0) {
    lines.push('## Key moments', '');
    for (const m of recap.keyMoments) {
      lines.push(`- **${formatLongDate(m.date)}** (${MOODS[m.mood].label}): "${m.excerpt}"`);
    }
    lines.push('');
  }

  lines.push('## Reflection', '', recap.closingPrompt, '');
  downloadFile(
    `vesper-recap-${recap.periodKey}.md`,
    lines.join('\n'),
    'text/markdown',
  );
}

/** Parses and validates a previously exported Vesper JSON backup file. */
export function parseJournalImportJson(
  rawText: string,
  existingDatesWithAudio: Set<string>,
): JournalEntry[] {
  const parsed = JSON.parse(rawText) as { entries?: unknown };
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : null;
  if (!list) {
    throw new Error('File does not match Vesper JSON backup format');
  }

  const out: JournalEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i] as Partial<JournalEntry>;
    if (!item || typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      continue;
    }
    const transcript = typeof item.transcript === 'string' ? item.transcript : '';
    const validMood =
      typeof item.mood === 'string' && MOOD_ORDER.includes(item.mood as MoodKey)
        ? (item.mood as MoodKey)
        : undefined;
    const analysis = analyzeTranscript(
      transcript,
      validMood,
      Boolean(item.moodOverride && validMood),
      item.primaryCategory,
      Boolean(item.categoryOverride && item.primaryCategory),
    );
    const now = Date.now();
    out.push({
      date: item.date,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
      duration: typeof item.duration === 'number' && item.duration > 0 ? item.duration : 0,
      mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'audio/webm',
      peaks: Array.isArray(item.peaks) && item.peaks.length > 0 ? item.peaks : fallbackPeaks(72, i + 17),
      transcript,
      wordCount: analysis.wordCount,
      transcriptionStatus: transcript ? 'complete' : 'empty',
      mood: analysis.mood,
      moodOverride: Boolean(item.moodOverride),
      primaryCategory: analysis.primaryCategory,
      categoryOverride: Boolean(item.categoryOverride),
      categoryBreakdown: analysis.categoryBreakdown,
      categorizedMoments: analysis.categorizedMoments,
      themes: analysis.themes,
      highlight: analysis.highlight,
      isSample: Boolean(item.isSample),
      hasAudio: existingDatesWithAudio.has(item.date),
    });
  }

  if (out.length === 0) {
    throw new Error('No valid journal entries found in file');
  }
  return out;
}
