import type { JournalEntry, MoodKey, RecapScope } from '../types';
import { encodeWavMono16, getAudioContext, resampleToMono } from './audioRecorder';
import { formatShortDate, getFullMonthName, parseMonthKey } from './dateUtils';
import { getAudioBlob } from './storage';

export interface MontageChapter {
  date: string;
  label: string;
  startSec: number;
  endSec: number;
  mood: MoodKey;
  excerpt: string;
}

export interface MontageResult {
  blob: Blob;
  duration: number;
  chapters: MontageChapter[];
}

const RATE = 16000;
const MAX_SAMPLES = 8 * RATE;
const GAP = Math.round(0.5 * RATE);

function extractBestWindow(samples: Float32Array): Float32Array {
  let start = 0;
  if (samples.length > MAX_SAMPLES) {
    let best = -1;
    for (let s = 0; s + MAX_SAMPLES <= samples.length; s += RATE / 2) {
      let e = 0;
      for (let i = s; i < s + MAX_SAMPLES; i += 8) e += samples[i] * samples[i];
      if (e > best) { best = e; start = s; }
    }
  }
  const slice = samples.slice(start, start + MAX_SAMPLES);
  const fadeIn = Math.min(Math.round(RATE * 0.25), Math.floor(slice.length / 4));
  const fadeOut = Math.min(Math.round(RATE * 0.35), Math.floor(slice.length / 4));
  for (let i = 0; i < fadeIn; i++) slice[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) slice[slice.length - 1 - i] *= i / fadeOut;
  return slice;
}

function selectPicks(entries: JournalEntry[], scope: RecapScope, periodKey: string): JournalEntry[] {
  const inPeriod = entries.filter((e) => e.hasAudio && e.date.startsWith(`${periodKey}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (scope === 'month') {
    return [...inPeriod].sort((a, b) => b.wordCount - a.wordCount || b.duration - a.duration).slice(0, 5).sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const byMonth = new Map<string, JournalEntry>();
  for (const e of inPeriod) {
    const prev = byMonth.get(e.date.slice(0, 7));
    if (!prev || e.wordCount > prev.wordCount) byMonth.set(e.date.slice(0, 7), e);
  }
  return Array.from(byMonth.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function buildHighlightMontage(entries: JournalEntry[], scope: RecapScope, periodKey: string): Promise<MontageResult> {
  const picks = selectPicks(entries, scope, periodKey);
  if (!picks.length) throw new Error('No playable audio entries found for this period');
  const ctx = getAudioContext();
  if (!ctx) throw new Error('Audio processing is unavailable in this browser');

  const segments: Float32Array[] = [];
  const chapters: MontageChapter[] = [];
  let cursor = 0;
  try {
    for (const entry of picks) {
      const blob = await getAudioBlob(entry.date);
      if (!blob) continue;
      try {
        const clip = extractBestWindow(resampleToMono(await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0)), RATE));
        chapters.push({
          date: entry.date,
          label: scope === 'year' ? getFullMonthName(parseMonthKey(entry.date.slice(0, 7)).monthIndex) : formatShortDate(entry.date),
          startSec: cursor / RATE,
          endSec: (cursor + clip.length) / RATE,
          mood: entry.mood,
          excerpt: entry.highlight || entry.transcript.slice(0, 110),
        });
        segments.push(clip);
        cursor += clip.length + GAP;
      } catch { /* skip undecodable clip */ }
    }
  } finally {
    await ctx.close().catch(() => { });
  }
  if (!segments.length) throw new Error('Could not decode audio clips for this period');

  const total = segments.reduce((s, x) => s + x.length, 0) + GAP * (segments.length - 1);
  const combined = new Float32Array(total);
  let pos = 0;
  segments.forEach((seg, i) => {
    combined.set(seg, pos);
    pos += seg.length + (i < segments.length - 1 ? GAP : 0);
  });
  return { blob: encodeWavMono16(combined, RATE), duration: total / RATE, chapters };
}
