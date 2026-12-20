import { base64ToBytes, bytesToBase64, timingSafeEqualHex } from './security';

const LOCK_STORAGE_KEY = 'vesper.lock.v1';
const LOCK_ATTEMPTS_KEY = 'vesper.lock.attempts.v1';
const PIN_PBKDF2_ITERS = 150_000;
const MAX_FREE_ATTEMPTS = 5;

export interface LockConfig {
  enabled: boolean;
  salt: string;
  pinHash: string;
  kdf?: 'pbkdf2' | 'sha256';
  iterations?: number;
  biometricId?: string;
  autoLockMinutes: number;
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => {
  const out = new Uint8Array(new ArrayBuffer(h.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
};
const toB64u = (b: Uint8Array) => bytesToBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s: string) => base64ToBytes(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));

async function hashLegacySha256(pin: string, saltHex: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${saltHex}:${pin}:vesper-lock-v1`))));
}

async function hashPinPbkdf2(pin: string, saltHex: string, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toHex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(saltHex), iterations, hash: 'SHA-256' }, key, 256)));
}

const readAttempts = () => {
  try { return JSON.parse(localStorage.getItem(LOCK_ATTEMPTS_KEY) || '{}') as { fails?: number; lockedUntil?: number }; } catch { return {}; }
};

export const getLockCooldownRemainingMs = () => Math.max(0, (Number(readAttempts().lockedUntil) || 0) - Date.now());

export function recordFailedPinAttempt(): number {
  try {
    const fails = (Number(readAttempts().fails) || 0) + 1;
    const lockedUntil = fails >= MAX_FREE_ATTEMPTS ? Date.now() + 30_000 * Math.pow(2, Math.min(fails - MAX_FREE_ATTEMPTS, 4)) : 0;
    localStorage.setItem(LOCK_ATTEMPTS_KEY, JSON.stringify({ fails, lockedUntil }));
    return Math.max(0, lockedUntil - Date.now());
  } catch { return 0; }
}

export const clearFailedPinAttempts = () => { try { localStorage.removeItem(LOCK_ATTEMPTS_KEY); } catch { /* ignore */ } };

export function loadLockConfig(): LockConfig | null {
  try {
    const p = JSON.parse(localStorage.getItem(LOCK_STORAGE_KEY) || 'null') as Partial<LockConfig> | null;
    if (!p || p.enabled !== true || typeof p.salt !== 'string' || !/^[0-9a-f]+$/i.test(p.salt) || typeof p.pinHash !== 'string' || !/^[0-9a-f]{64}$/i.test(p.pinHash)) return null;
    return {
      enabled: true, salt: p.salt, pinHash: p.pinHash,
      kdf: p.kdf === 'pbkdf2' ? 'pbkdf2' : 'sha256',
      iterations: typeof p.iterations === 'number' && p.iterations >= 10_000 ? p.iterations : undefined,
      biometricId: typeof p.biometricId === 'string' ? p.biometricId : undefined,
      autoLockMinutes: typeof p.autoLockMinutes === 'number' && Number.isFinite(p.autoLockMinutes) && p.autoLockMinutes >= 1 ? p.autoLockMinutes : 5,
    };
  } catch { return null; }
}

export async function enablePinLock(pin: string, autoLockMinutes = 5): Promise<LockConfig> {
  if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN must be 4 to 6 digits');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const cfg: LockConfig = { enabled: true, salt, pinHash: await hashPinPbkdf2(pin, salt, PIN_PBKDF2_ITERS), kdf: 'pbkdf2', iterations: PIN_PBKDF2_ITERS, autoLockMinutes };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  clearFailedPinAttempts();
  return cfg;
}

export async function verifyPin(pin: string, cfg: LockConfig): Promise<boolean> {
  const hash = cfg.kdf === 'pbkdf2' ? await hashPinPbkdf2(pin, cfg.salt, cfg.iterations || PIN_PBKDF2_ITERS) : await hashLegacySha256(pin, cfg.salt);
  return timingSafeEqualHex(hash, cfg.pinHash);
}

export function disablePinLock(): void { localStorage.removeItem(LOCK_STORAGE_KEY); clearFailedPinAttempts(); }

export async function isBiometricSupported(): Promise<boolean> {
  try {
    return typeof window !== 'undefined' && typeof window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
      ? await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
      : false;
  } catch { return false; }
}

export async function registerBiometricUnlock(cfg: LockConfig): Promise<LockConfig> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Katha Voice Journal' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'katha-local-owner', displayName: 'Katha Journal' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Biometric registration was cancelled');
  const next = { ...cfg, biometricId: toB64u(new Uint8Array(cred.rawId)) };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function verifyBiometricUnlock(cfg: LockConfig): Promise<boolean> {
  if (!cfg.biometricId) return false;
  return Boolean(await navigator.credentials.get({
    publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: fromB64u(cfg.biometricId) }], userVerification: 'required', timeout: 60000 },
  }));
}
