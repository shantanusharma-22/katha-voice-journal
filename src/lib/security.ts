import type { JournalEntry, MoodKey } from '../types';
import { fallbackPeaks } from './audioRecorder';
import { MOOD_ORDER } from './moods';

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm', 'audio/wav', 'audio/x-wav', 'audio/wave',
  'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/ogg', 'audio/mpeg', 'audio/mp3',
]);

export function sanitizeAudioMime(mime: unknown): string {
  const base = typeof mime === 'string' ? mime.split(';')[0].trim().toLowerCase() : '';
  return ALLOWED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

export const extFromMime = (m: string) =>
  m.includes('wav') ? 'wav' : m.includes('mp4') || m.includes('m4a') ? 'm4a' : m.includes('ogg') ? 'ogg' : 'webm';

export const mimeFromExt = (ext: string) =>
  ext === 'wav' ? 'audio/wav' : ext === 'm4a' || ext === 'mp4' ? 'audio/mp4' : ext === 'ogg' ? 'audio/ogg' : 'audio/webm';

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function downloadBlob(blob: Blob, filename: string, revokeMs = 1200): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), revokeMs);
}

export function sanitizePeaks(peaks: unknown, seed = 17): number[] {
  if (!Array.isArray(peaks) || !peaks.length) return fallbackPeaks(72, seed);
  const cleaned = peaks.slice(0, 128)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .map((v) => Math.max(0.05, Math.min(1, Number(v.toFixed(3)))));
  return cleaned.length >= 4 ? cleaned : fallbackPeaks(72, seed);
}

export const isLoopbackHostname = (h: string) => /^(localhost|127\.0\.0\.1|::1|\[::1\])$/i.test(h);

/** Enforces HTTPS remotely; permits plain HTTP only on loopback. */
export function validateEndpointUrl(rawUrl: string, label: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error(`Enter a ${label}`);
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { throw new Error(`Invalid ${label}`); }
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname))) {
    return parsed.toString();
  }
  throw new Error(`${label} must use https:// (or http://localhost for local servers)`);
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isValidDateKey(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function sanitizeBaseEntryFields(raw: Partial<JournalEntry>, index: number) {
  if (!raw || !isValidDateKey(raw.date)) return null;
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : Date.now();
  return {
    date: raw.date,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : createdAt,
    duration: typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration >= 0 ? Math.min(raw.duration, 86_400) : 0,
    mimeType: sanitizeAudioMime(raw.mimeType),
    peaks: sanitizePeaks(raw.peaks, index + 17),
    transcript: typeof raw.transcript === 'string' ? raw.transcript.slice(0, 200_000) : '',
    validMood: typeof raw.mood === 'string' && MOOD_ORDER.includes(raw.mood as MoodKey) ? (raw.mood as MoodKey) : undefined,
    isSample: Boolean(raw.isSample),
  };
}
