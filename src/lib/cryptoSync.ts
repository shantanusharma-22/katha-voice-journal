import type { JournalEntry } from '../types';
import { normalizeImportedEntries } from './export';
import { base64ToBytes, bytesToBase64, downloadBlob, isValidDateKey, sanitizeAudioMime, validateEndpointUrl } from './security';
import { getAudioBlob } from './storage';

const PBKDF2_ITERS = 250_000;

interface EncryptedEnvelope {
  app: 'Vesper' | 'Katha'; version: 1; alg: 'AES-256-GCM'; kdf: 'PBKDF2-SHA256';
  iterations: number; salt: string; iv: string; ciphertext: string; exportedAt: string;
}

export interface VaultAudioRecord { date: string; mimeType: string; base64: string }
export interface VaultPayload { app: 'Vesper' | 'Katha'; version: 1; exportedAt: string; entries: JournalEntry[]; audio: VaultAudioRecord[] }

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function buildVaultPayload(entries: JournalEntry[], includeAudio = true): Promise<VaultPayload> {
  const audio: VaultAudioRecord[] = [];
  if (includeAudio) {
    for (const e of entries) {
      const blob = e.hasAudio ? await getAudioBlob(e.date) : null;
      if (blob) audio.push({ date: e.date, mimeType: sanitizeAudioMime(blob.type || e.mimeType), base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) });
    }
  }
  return { app: 'Katha', version: 1, exportedAt: new Date().toISOString(), entries, audio };
}

export async function encryptVault(payload: VaultPayload, passphrase: string): Promise<string> {
  if (!passphrase || passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters');
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERS);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  const env: EncryptedEnvelope = {
    app: 'Katha', version: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: PBKDF2_ITERS,
    salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(cipher)), exportedAt: payload.exportedAt,
  };
  return JSON.stringify(env, null, 2);
}

export function parsePlainVaultPayload(rawText: string): { entries: JournalEntry[]; audioMap: Map<string, Blob> } {
  let payload: Partial<VaultPayload>;
  try { payload = JSON.parse(rawText) as Partial<VaultPayload>; } catch { throw new Error('Backup JSON is invalid'); }
  if (!payload || !Array.isArray(payload.entries)) throw new Error('Backup payload does not contain entries');
  const audioMap = new Map<string, Blob>();
  for (const rec of Array.isArray(payload.audio) ? payload.audio : []) {
    if (!rec || !isValidDateKey(rec.date) || typeof rec.base64 !== 'string' || !rec.base64) continue;
    try { audioMap.set(rec.date, new Blob([base64ToBytes(rec.base64)], { type: sanitizeAudioMime(rec.mimeType) })); } catch { /* skip bad clip */ }
  }
  return { entries: normalizeImportedEntries(payload.entries, (d) => audioMap.has(d)), audioMap };
}

export async function decryptVault(rawText: string, passphrase: string) {
  let env: EncryptedEnvelope;
  try { env = JSON.parse(rawText) as EncryptedEnvelope; } catch { throw new Error('Invalid encrypted backup file'); }
  if (!env || env.alg !== 'AES-256-GCM' || typeof env.salt !== 'string' || typeof env.iv !== 'string' || typeof env.ciphertext !== 'string') {
    throw new Error('Unsupported encrypted backup format');
  }
  const iters = Number(env.iterations);
  if (!Number.isInteger(iters) || iters < 100_000 || iters > 2_000_000) throw new Error('Encrypted backup uses an unsafe key derivation count');
  if (!passphrase) throw new Error('Enter the passphrase used to encrypt this backup');
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, cipher: Uint8Array<ArrayBuffer>;
  try { [salt, iv, cipher] = [base64ToBytes(env.salt), base64ToBytes(env.iv), base64ToBytes(env.ciphertext)]; } catch { throw new Error('Encrypted backup data is malformed'); }
  if (salt.length < 16 || iv.length !== 12) throw new Error('Invalid salt or IV length in backup');
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await deriveKey(passphrase, salt, iters), cipher);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file');
  }
  return parsePlainVaultPayload(new TextDecoder().decode(plain));
}

export const downloadEncryptedVault = (content: string) =>
  downloadBlob(new Blob([content], { type: 'application/json' }), `katha-vault-${new Date().toISOString().slice(0, 10)}.vesper.enc`);

async function syncFetch(syncUrl: string, token: string, init: RequestInit): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
  const res = await fetch(validateEndpointUrl(syncUrl, 'Sync endpoint URL'), { ...init, headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Sync endpoint returned ${res.status}`);
  return res;
}

export const pushEncryptedSync = async (url: string, token: string, body: string) => {
  await syncFetch(url, token, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
};

export const pullEncryptedSync = async (url: string, token: string) => (await syncFetch(url, token, { method: 'GET' })).text();
