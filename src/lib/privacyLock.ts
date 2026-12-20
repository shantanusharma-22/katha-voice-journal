import { timingSafeEqualHex } from './security';

const LOCK_STORAGE_KEY = 'vesper.lock.v1';
const LOCK_ATTEMPTS_KEY = 'vesper.lock.attempts.v1';
const PIN_PBKDF2_ITERATIONS = 150_000;
const MAX_FREE_ATTEMPTS = 5;

export interface LockConfig {
  enabled: boolean;
  salt: string;
  pinHash: string;
  /** New locks use PBKDF2-SHA256; legacy locks remain verifiable via sha256. */
  kdf?: 'pbkdf2' | 'sha256';
  iterations?: number;
  biometricId?: string;
  autoLockMinutes: number;
}

interface LockAttemptState {
  fails: number;
  lockedUntil: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array<ArrayBuffer> {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hashPinLegacySha256(pin: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${pin}:vesper-lock-v1`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function hashPinPbkdf2(
  pin: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export function getLockCooldownRemainingMs(): number {
  try {
    const raw = localStorage.getItem(LOCK_ATTEMPTS_KEY);
    if (!raw) return 0;
    const state = JSON.parse(raw) as Partial<LockAttemptState>;
    const remaining = (Number(state.lockedUntil) || 0) - Date.now();
    return remaining > 0 ? remaining : 0;
  } catch {
    return 0;
  }
}

export function recordFailedPinAttempt(): number {
  try {
    const raw = localStorage.getItem(LOCK_ATTEMPTS_KEY);
    const prev = raw ? (JSON.parse(raw) as Partial<LockAttemptState>) : {};
    const fails = (Number(prev.fails) || 0) + 1;
    let lockedUntil = 0;
    if (fails >= MAX_FREE_ATTEMPTS) {
      const steps = Math.min(fails - MAX_FREE_ATTEMPTS, 4);
      lockedUntil = Date.now() + 30_000 * Math.pow(2, steps); // 30s -> 60s -> 2m -> 4m -> 8m
    }
    localStorage.setItem(LOCK_ATTEMPTS_KEY, JSON.stringify({ fails, lockedUntil }));
    return lockedUntil > 0 ? lockedUntil - Date.now() : 0;
  } catch {
    return 0;
  }
}

export function clearFailedPinAttempts(): void {
  try {
    localStorage.removeItem(LOCK_ATTEMPTS_KEY);
  } catch {
    // ignore
  }
}

export function loadLockConfig(): LockConfig | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockConfig>;
    if (
      parsed &&
      parsed.enabled === true &&
      typeof parsed.salt === 'string' &&
      /^[0-9a-f]+$/i.test(parsed.salt) &&
      typeof parsed.pinHash === 'string' &&
      /^[0-9a-f]{64}$/i.test(parsed.pinHash)
    ) {
      return {
        enabled: true,
        salt: parsed.salt,
        pinHash: parsed.pinHash,
        kdf: parsed.kdf === 'pbkdf2' ? 'pbkdf2' : 'sha256',
        iterations:
          typeof parsed.iterations === 'number' && parsed.iterations >= 10_000
            ? parsed.iterations
            : undefined,
        biometricId: typeof parsed.biometricId === 'string' ? parsed.biometricId : undefined,
        autoLockMinutes:
          typeof parsed.autoLockMinutes === 'number' &&
          Number.isFinite(parsed.autoLockMinutes) &&
          parsed.autoLockMinutes >= 1
            ? parsed.autoLockMinutes
            : 5,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function enablePinLock(pin: string, autoLockMinutes = 5): Promise<LockConfig> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('PIN must be 4 to 6 digits');
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = bytesToHex(saltBytes);
  const pinHash = await hashPinPbkdf2(pin, salt, PIN_PBKDF2_ITERATIONS);
  const cfg: LockConfig = {
    enabled: true,
    salt,
    pinHash,
    kdf: 'pbkdf2',
    iterations: PIN_PBKDF2_ITERATIONS,
    autoLockMinutes,
  };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  clearFailedPinAttempts();
  return cfg;
}

export async function verifyPin(pin: string, cfg: LockConfig): Promise<boolean> {
  const candidate =
    cfg.kdf === 'pbkdf2'
      ? await hashPinPbkdf2(pin, cfg.salt, cfg.iterations || PIN_PBKDF2_ITERATIONS)
      : await hashPinLegacySha256(pin, cfg.salt);
  return timingSafeEqualHex(candidate, cfg.pinHash);
}

export function disablePinLock(): void {
  localStorage.removeItem(LOCK_STORAGE_KEY);
  clearFailedPinAttempts();
}

export async function isBiometricSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometricUnlock(cfg: LockConfig): Promise<LockConfig> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Katha Voice Journal' },
      user: {
        id: userId,
        name: 'katha-local-owner',
        displayName: 'Katha Journal',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error('Biometric registration was cancelled');
  const next: LockConfig = {
    ...cfg,
    biometricId: bytesToBase64Url(new Uint8Array(cred.rawId)),
  };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function verifyBiometricUnlock(cfg: LockConfig): Promise<boolean> {
  if (!cfg.biometricId) return false;
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          type: 'public-key',
          id: base64UrlToBytes(cfg.biometricId),
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  return Boolean(assertion);
}
