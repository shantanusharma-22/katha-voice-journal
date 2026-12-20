import type { JournalEntry, RecapSummary } from '../types';
import { CATEGORIES, MOMENT_KIND_LABELS } from './categories';
import { formatDuration, formatDurationHuman, formatLongDate } from './dateUtils';
import { MOODS } from './moods';
import { analyzeTranscript } from './recapEngine';
import { sanitizeBaseEntryFields } from './security';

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
    app: 'Katha',
    exportedAt: new Date().toISOString(),
    entryCount: sorted.length,
    entries: sorted.map(({ peaks: _peaks, ...rest }) => rest),
  };
  downloadFile(
    `katha-journal-${new Date().toISOString().slice(0, 10)}.json`,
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
  const doc = ['# Katha (कथा) — Daily voice journal', '', ...sections].join('\n');
  downloadFile(`katha-journal-${new Date().toISOString().slice(0, 10)}.md`, doc, 'text/markdown');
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
    `katha-recap-${recap.periodKey}.md`,
    lines.join('\n'),
    'text/markdown',
  );
}

/** Parses and strictly validates a previously exported Katha/Vesper JSON backup file. */
export function parseJournalImportJson(
  rawText: string,
  existingDatesWithAudio: Set<string>,
): JournalEntry[] {
  const parsed = JSON.parse(rawText) as { entries?: unknown };
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : null;
  if (!list) {
    throw new Error('File does not match Katha JSON backup format');
  }

  const out: JournalEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i] as Partial<JournalEntry>;
    const base = sanitizeBaseEntryFields(raw, i);
    if (!base) continue;
    const analysis = analyzeTranscript(
      base.transcript,
      base.validMood,
      Boolean(raw.moodOverride && base.validMood),
      raw.primaryCategory,
      Boolean(raw.categoryOverride && raw.primaryCategory),
    );
    out.push({
      date: base.date,
      createdAt: base.createdAt,
      updatedAt: base.updatedAt,
      duration: base.duration,
      mimeType: base.mimeType,
      peaks: base.peaks,
      transcript: base.transcript,
      wordCount: analysis.wordCount,
      transcriptionStatus: base.transcript ? 'complete' : 'empty',
      mood: analysis.mood,
      moodOverride: Boolean(raw.moodOverride && base.validMood),
      primaryCategory: analysis.primaryCategory,
      categoryOverride: Boolean(raw.categoryOverride && raw.primaryCategory),
      categoryBreakdown: analysis.categoryBreakdown,
      categorizedMoments: analysis.categorizedMoments,
      themes: analysis.themes,
      highlight: analysis.highlight,
      isSample: base.isSample,
      hasAudio: existingDatesWithAudio.has(base.date),
    });
  }

  if (out.length === 0) {
    throw new Error('No valid journal entries found in file');
  }
  return out;
}
