import type { JournalEntry } from '../types';
import { analyzeTranscript } from './recapEngine';
import {
  isValidDateKey,
  sanitizeAudioMime,
  sanitizeBaseEntryFields,
  validateEndpointUrl,
} from './security';
import { getAudioBlob } from './storage';

const PBKDF2_ITERATIONS = 250_000;
const MIN_ALLOWED_ITERATIONS = 100_000;
const MAX_ALLOWED_ITERATIONS = 2_000_000;

interface EncryptedEnvelope {
  app: 'Vesper' | 'Katha';
  version: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  exportedAt: string;
}

export interface VaultAudioRecord {
  date: string;
  mimeType: string;
  base64: string;
}

export interface VaultPayload {
  app: 'Vesper' | 'Katha';
  version: 1;
  exportedAt: string;
  entries: JournalEntry[];
  audio: VaultAudioRecord[];
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function buildVaultPayload(
  entries: JournalEntry[],
  includeAudio = true,
): Promise<VaultPayload> {
  const audio: VaultAudioRecord[] = [];
  if (includeAudio) {
    for (const entry of entries) {
      if (!entry.hasAudio) continue;
      const blob = await getAudioBlob(entry.date);
      if (!blob) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      audio.push({
        date: entry.date,
        mimeType: sanitizeAudioMime(blob.type || entry.mimeType),
        base64: bytesToBase64(bytes),
      });
    }
  }
  return {
    app: 'Katha',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries,
    audio,
  };
}

export async function encryptVault(
  payload: VaultPayload,
  passphrase: string,
): Promise<string> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Use a passphrase of at least 8 characters');
  }
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);

  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  const envelope: EncryptedEnvelope = {
    app: 'Katha',
    version: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    exportedAt: payload.exportedAt,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptVault(
  rawText: string,
  passphrase: string,
): Promise<{ entries: JournalEntry[]; audioMap: Map<string, Blob> }> {
  let envelope: EncryptedEnvelope;
  try {
    envelope = JSON.parse(rawText) as EncryptedEnvelope;
  } catch {
    throw new Error('Invalid encrypted backup file');
  }
  if (
    !envelope ||
    envelope.alg !== 'AES-256-GCM' ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ciphertext !== 'string'
  ) {
    throw new Error('Unsupported encrypted backup format');
  }
  const iterations = Number(envelope.iterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_ALLOWED_ITERATIONS ||
    iterations > MAX_ALLOWED_ITERATIONS
  ) {
    throw new Error('Encrypted backup uses an unsafe key derivation count');
  }
  if (!passphrase) {
    throw new Error('Enter the passphrase used to encrypt this backup');
  }

  let salt: Uint8Array<ArrayBuffer>;
  let iv: Uint8Array<ArrayBuffer>;
  let cipher: Uint8Array<ArrayBuffer>;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    cipher = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error('Encrypted backup data is malformed');
  }
  if (salt.length < 16 || iv.length !== 12) {
    throw new Error('Invalid salt or IV length in backup');
  }

  const key = await deriveKey(passphrase, salt, iterations);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file');
  }

  const payload = JSON.parse(new TextDecoder().decode(plainBuffer)) as Partial<VaultPayload>;
  if (!payload || !Array.isArray(payload.entries)) {
    throw new Error('Decrypted backup payload is invalid');
  }

  const audioMap = new Map<string, Blob>();
  for (const rec of Array.isArray(payload.audio) ? payload.audio : []) {
    if (!rec || !isValidDateKey(rec.date) || typeof rec.base64 !== 'string' || !rec.base64) continue;
    try {
      audioMap.set(
        rec.date,
        new Blob([base64ToBytes(rec.base64)], { type: sanitizeAudioMime(rec.mimeType) }),
      );
    } catch {
      // skip malformed individual audio clip
    }
  }

  const entries: JournalEntry[] = [];
  for (let i = 0; i < payload.entries.length; i++) {
    const raw = payload.entries[i];
    const base = sanitizeBaseEntryFields(raw, i);
    if (!base) continue;
    const analysis = analyzeTranscript(
      base.transcript,
      base.validMood,
      Boolean(raw.moodOverride && base.validMood),
      raw.primaryCategory,
      Boolean(raw.categoryOverride && raw.primaryCategory),
    );
    entries.push({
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
      hasAudio: audioMap.has(base.date),
    });
  }

  return { entries, audioMap };
}

export function downloadEncryptedVault(content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `katha-vault-${new Date().toISOString().slice(0, 10)}.vesper.enc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function pushEncryptedSync(
  syncUrl: string,
  token: string,
  encryptedJson: string,
): Promise<void> {
  const safeUrl = validateEndpointUrl(syncUrl, 'Sync endpoint URL');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
  const res = await fetch(safeUrl, {
    method: 'PUT',
    headers,
    body: encryptedJson,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Sync endpoint returned ${res.status}`);
}

export async function pullEncryptedSync(syncUrl: string, token: string): Promise<string> {
  const safeUrl = validateEndpointUrl(syncUrl, 'Sync endpoint URL');
  const headers: Record<string, string> = {};
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
  const res = await fetch(safeUrl, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Sync endpoint returned ${res.status}`);
  return await res.text();
}
