import type { JournalEntry, MoodKey, RecapScope } from '../types';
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

const TARGET_RATE = 16000;
const MAX_CLIP_SECONDS = 8;
const GAP_SECONDS = 0.5;

function resampleToMono(buffer: AudioBuffer, rate: number): Float32Array {
  const len = buffer.length;
  const chCount = buffer.numberOfChannels;
  const mono = new Float32Array(len);
  for (let ch = 0; ch < chCount; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) mono[i] += data[i] / chCount;
  }
  if (buffer.sampleRate === rate) return mono;
  const ratio = buffer.sampleRate / rate;
  const outLen = Math.max(1, Math.round(len / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(len - 1, i0 + 1);
    const frac = src - i0;
    out[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return out;
}

/** Finds the loudest/most active window up to maxSamples long and applies soft fades. */
function extractBestWindow(samples: Float32Array, maxSamples: number): Float32Array {
  let slice: Float32Array;
  if (samples.length <= maxSamples) {
    slice = samples.slice();
  } else {
    const step = Math.round(TARGET_RATE * 0.5);
    let bestStart = 0;
    let bestEnergy = -1;
    for (let start = 0; start + maxSamples <= samples.length; start += step) {
      let energy = 0;
      // Sample every 8th frame for fast energy scan
      for (let i = start; i < start + maxSamples; i += 8) {
        const v = samples[i];
        energy += v * v;
      }
      if (energy > bestEnergy) {
        bestEnergy = energy;
        bestStart = start;
      }
    }
    slice = samples.slice(bestStart, bestStart + maxSamples);
  }

  const fadeIn = Math.min(Math.round(TARGET_RATE * 0.25), Math.floor(slice.length / 4));
  const fadeOut = Math.min(Math.round(TARGET_RATE * 0.35), Math.floor(slice.length / 4));
  for (let i = 0; i < fadeIn; i++) slice[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) slice[slice.length - 1 - i] *= i / fadeOut;
  return slice;
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buf = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    const c = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, c < 0 ? c * 32768 : c * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function selectMontageEntries(
  entries: JournalEntry[],
  scope: RecapScope,
  periodKey: string,
): JournalEntry[] {
  const inPeriod = entries
    .filter((e) => e.hasAudio && e.date.startsWith(`${periodKey}-`))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  if (scope === 'month') {
    // Pick up to 5 richest notes spread across the month
    return [...inPeriod]
      .sort((a, b) => b.wordCount - a.wordCount || b.duration - a.duration)
      .slice(0, 5)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  // Year scope: pick one standout entry per month
  const byMonth = new Map<string, JournalEntry>();
  for (const entry of inPeriod) {
    const mk = entry.date.slice(0, 7);
    const prev = byMonth.get(mk);
    if (!prev || entry.wordCount > prev.wordCount) {
      byMonth.set(mk, entry);
    }
  }
  return Array.from(byMonth.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function buildHighlightMontage(
  entries: JournalEntry[],
  scope: RecapScope,
  periodKey: string,
): Promise<MontageResult> {
  const picks = selectMontageEntries(entries, scope, periodKey);
  if (picks.length === 0) {
    throw new Error('No playable audio entries found for this period');
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('Audio processing is unavailable in this browser');

  const ctx = new AudioCtx();
  const maxSamples = MAX_CLIP_SECONDS * TARGET_RATE;
  const gapSamples = Math.round(GAP_SECONDS * TARGET_RATE);
  const segments: Float32Array[] = [];
  const chapters: MontageChapter[] = [];
  let cursor = 0;

  try {
    for (const entry of picks) {
      const blob = await getAudioBlob(entry.date);
      if (!blob) continue;
      try {
        const decoded = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
        const mono = resampleToMono(decoded, TARGET_RATE);
        const clip = extractBestWindow(mono, maxSamples);
        const startSec = cursor / TARGET_RATE;
        const endSec = (cursor + clip.length) / TARGET_RATE;
        const label =
          scope === 'year'
            ? getFullMonthName(parseMonthKey(entry.date.slice(0, 7)).monthIndex)
            : formatShortDate(entry.date);

        chapters.push({
          date: entry.date,
          label,
          startSec,
          endSec,
          mood: entry.mood,
          excerpt: entry.highlight || entry.transcript.slice(0, 110),
        });
        segments.push(clip);
        cursor += clip.length + gapSamples;
      } catch {
        // skip undecodable blob cleanly
      }
    }
  } finally {
    await ctx.close().catch(() => {});
  }

  if (segments.length === 0) {
    throw new Error('Could not decode audio clips for this period');
  }

  const totalLength = segments.reduce((sum, s) => sum + s.length, 0) + gapSamples * (segments.length - 1);
  const combined = new Float32Array(totalLength);
  let pos = 0;
  for (let i = 0; i < segments.length; i++) {
    combined.set(segments[i], pos);
    pos += segments[i].length + (i < segments.length - 1 ? gapSamples : 0);
  }

  return {
    blob: encodeWav(combined, TARGET_RATE),
    duration: totalLength / TARGET_RATE,
    chapters,
  };
}
