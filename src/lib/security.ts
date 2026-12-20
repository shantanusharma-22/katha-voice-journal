import type { JournalEntry, MoodKey } from '../types';
import { fallbackPeaks } from './audioRecorder';
import { MOOD_ORDER } from './moods';

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
]);

export function sanitizeAudioMime(mime: unknown): string {
  if (typeof mime !== 'string') return 'audio/webm';
  const base = mime.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

export function sanitizePeaks(peaks: unknown, seed = 17): number[] {
  if (!Array.isArray(peaks) || peaks.length === 0) return fallbackPeaks(72, seed);
  const sliced = peaks.slice(0, 128);
  const cleaned: number[] = [];
  for (const val of sliced) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      cleaned.push(Math.max(0.05, Math.min(1, Number(val.toFixed(3)))));
    }
  }
  return cleaned.length >= 4 ? cleaned : fallbackPeaks(72, seed);
}

export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

/**
 * Enforces HTTPS for remote endpoints; permits plain HTTP only on loopback
 * so bearer tokens, API keys, and audio never traverse networks unencrypted.
 */
export function validateEndpointUrl(rawUrl: string, label: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error(`Enter a ${label}`);
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label}`);
  }
  if (parsed.protocol === 'https:') return parsed.toString();
  if (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname)) {
    return parsed.toString();
  }
  throw new Error(`${label} must use https:// (or http://localhost for local servers)`);
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isValidDateKey(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function sanitizeBaseEntryFields(
  raw: Partial<JournalEntry>,
  index: number,
): {
  date: string;
  createdAt: number;
  updatedAt: number;
  duration: number;
  mimeType: string;
  peaks: number[];
  transcript: string;
  validMood?: MoodKey;
  isSample: boolean;
} | null {
  if (!raw || !isValidDateKey(raw.date)) return null;
  const now = Date.now();
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
      ? raw.createdAt
      : now;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? raw.updatedAt
      : createdAt;
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration >= 0
      ? Math.min(raw.duration, 86_400)
      : 0;
  const transcript = typeof raw.transcript === 'string' ? raw.transcript.slice(0, 200_000) : '';
  const validMood =
    typeof raw.mood === 'string' && MOOD_ORDER.includes(raw.mood as MoodKey)
      ? (raw.mood as MoodKey)
      : undefined;

  return {
    date: raw.date,
    createdAt,
    updatedAt,
    duration,
    mimeType: sanitizeAudioMime(raw.mimeType),
    peaks: sanitizePeaks(raw.peaks, index + 17),
    transcript,
    validMood,
    isSample: Boolean(raw.isSample),
  };
}
