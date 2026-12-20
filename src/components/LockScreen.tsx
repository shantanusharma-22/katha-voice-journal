import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Fingerprint } from 'lucide-react';
import { clearFailedPinAttempts, getLockCooldownRemainingMs, type LockConfig, recordFailedPinAttempt, verifyBiometricUnlock, verifyPin } from '../lib/privacyLock';

const KEY_CLS = 'flex h-13 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] hover:bg-[var(--bg-raised)] disabled:opacity-40 transition-colors cursor-pointer';

export function LockScreen({ config, onUnlock }: { config: LockConfig; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(() => Math.ceil(getLockCooldownRemainingMs() / 1000));
  const lockedOut = cooldown > 0;

  useEffect(() => {
    if (!lockedOut) return;
    const id = window.setInterval(() => setCooldown(Math.ceil(getLockCooldownRemainingMs() / 1000)), 500);
    return () => window.clearInterval(id);
  }, [lockedOut]);

  const attempt = useCallback(async (value: string) => {
    const rem = getLockCooldownRemainingMs();
    if (rem > 0) return setCooldown(Math.ceil(rem / 1000));
    setChecking(true); setError(null);
    try {
      if (await verifyPin(value, config)) { clearFailedPinAttempts(); return onUnlock(); }
      const wait = recordFailedPinAttempt();
      setPin('');
      if (wait > 0) { const s = Math.ceil(wait / 1000); setCooldown(s); setError(`Too many attempts — wait ${s}s`); }
      else setError('Incorrect PIN');
    } finally { setChecking(false); }
  }, [config, onUnlock]);

  const push = useCallback((d: string) => {
    if (!checking && !lockedOut) { setError(null); setPin((p) => (p.length < 6 ? p + d : p)); }
  }, [checking, lockedOut]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) push(e.key);
      else if (e.key === 'Backspace') { setPin((p) => p.slice(0, -1)); setError(null); }
      else if (e.key === 'Enter' && pin.length >= 4 && !checking && !lockedOut) void attempt(pin);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [push, attempt, pin, checking, lockedOut]);

  const handleBio = async () => {
    if (lockedOut) return;
    setError(null);
    try { if (await verifyBiometricUnlock(config)) { clearFailedPinAttempts(); onUnlock(); } }
    catch { setError('Biometric unlock cancelled or unavailable'); }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div className="flex w-full max-w-[300px] flex-col items-center text-center">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="#8c7e71" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="3" fill="#e09a4e" />
        </svg>
        <h1 className="mt-4 font-display text-[24px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">Katha is locked</h1>
        <p className="mt-1 text-[13px] text-[var(--text-muted)]">{lockedOut ? `Try again in ${cooldown}s` : 'Enter your PIN and press Unlock'}</p>
        <div className="mt-6 flex h-6 items-center gap-3">
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={`h-2.5 w-2.5 rounded-full transition-colors ${i < pin.length ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'}`} />
          ))}
        </div>
        <p className="mt-3 min-h-[18px] text-[12px] text-[#f2a29d]">{error || ''}</p>
        <div className="mt-4 grid w-full grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} type="button" disabled={lockedOut || checking} onClick={() => push(d)} className={`${KEY_CLS} font-mono-num text-[18px] text-[var(--text-primary)] active:scale-[0.97]`}>{d}</button>
          ))}
          <button type="button" disabled={!config.biometricId || lockedOut} onClick={handleBio} aria-label="Unlock with biometrics" className={`${KEY_CLS} text-[var(--text-secondary)] hover:text-[var(--accent)] disabled:opacity-25`}>
            <Fingerprint className="h-5 w-5" strokeWidth={1.5} />
          </button>
          <button type="button" disabled={lockedOut || checking} onClick={() => push('0')} className={`${KEY_CLS} font-mono-num text-[18px] text-[var(--text-primary)] active:scale-[0.97]`}>0</button>
          <button type="button" disabled={lockedOut || checking} onClick={() => { setPin((p) => p.slice(0, -1)); setError(null); }} aria-label="Delete digit" className={`${KEY_CLS} text-[var(--text-secondary)] hover:text-[var(--text-primary)]`}>
            <Delete className="h-4.5 w-4.5" strokeWidth={1.5} />
          </button>
        </div>
        <button type="button" disabled={pin.length < 4 || checking || lockedOut} onClick={() => void attempt(pin)} className="mt-4 h-9 w-full rounded-[8px] bg-[var(--accent)] text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer">
          {checking ? 'Checking' : 'Unlock'}
        </button>
      </div>
    </div>
  );
}
