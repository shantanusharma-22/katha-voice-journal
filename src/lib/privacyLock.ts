const LOCK_STORAGE_KEY = 'vesper.lock.v1';

export interface LockConfig {
  enabled: boolean;
  salt: string;
  pinHash: string;
  biometricId?: string;
  autoLockMinutes: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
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

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${pin}:vesper-lock-v1`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export function loadLockConfig(): LockConfig | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LockConfig;
    return parsed && parsed.enabled && parsed.salt && parsed.pinHash ? parsed : null;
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
  const pinHash = await hashPin(pin, salt);
  const cfg: LockConfig = {
    enabled: true,
    salt,
    pinHash,
    autoLockMinutes,
  };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  return cfg;
}

export async function verifyPin(pin: string, cfg: LockConfig): Promise<boolean> {
  const candidate = await hashPin(pin, cfg.salt);
  return candidate === cfg.pinHash;
}

export function disablePinLock(): void {
  localStorage.removeItem(LOCK_STORAGE_KEY);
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
      rp: { name: 'Vesper Voice Journal' },
      user: {
        id: userId,
        name: 'vesper-local-owner',
        displayName: 'Vesper Journal',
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
