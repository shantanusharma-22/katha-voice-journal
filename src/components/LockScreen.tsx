import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint } from 'lucide-react';
import {
  type LockConfig,
  verifyBiometricUnlock,
  verifyPin,
} from '../lib/privacyLock';

interface LockScreenProps {
  config: LockConfig;
  onUnlock: () => void;
}

export function LockScreen({ config, onUnlock }: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const attemptVerify = async (value: string) => {
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyPin(value, config);
      if (ok) {
        onUnlock();
      } else {
        setError('Incorrect PIN');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const pushDigit = (d: string) => {
    if (checking || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError(null);
    if (next.length >= 4) {
      // Auto-check at 4, 5, or 6 digits silently so 4-digit PINs unlock on tap 4
      void verifyPin(next, config).then((ok) => {
        if (ok) onUnlock();
        else if (next.length === 6) {
          setError('Incorrect PIN');
          setPin('');
        }
      });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        setPin((p) => p.slice(0, -1));
        setError(null);
      } else if (e.key === 'Enter' && pin.length >= 4) {
        void attemptVerify(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleBiometric = async () => {
    setError(null);
    try {
      const ok = await verifyBiometricUnlock(config);
      if (ok) onUnlock();
    } catch {
      setError('Biometric unlock cancelled or unavailable');
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div className="flex w-full max-w-[300px] flex-col items-center text-center">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="rgba(237,237,237,0.3)" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="3" fill="#e09a4e" />
        </svg>
        <h1 className="mt-4 font-display text-[24px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
          Katha is locked
        </h1>
        <p className="mt-1 text-[13px] text-[var(--text-muted)]">
          Enter your PIN to listen and record
        </p>

        {/* PIN dots */}
        <div className="mt-6 flex h-6 items-center gap-3">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span
              key={i}
              className={`h-2.5 w-2.5 rounded-full transition-colors ${
                i < pin.length ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
              }`}
            />
          ))}
        </div>

        <p className="mt-3 min-h-[18px] text-[12px] text-[#f2a29d]">
          {error || ''}
        </p>

        {/* Keypad */}
        <div className="mt-4 grid w-full grid-cols-3 gap-2.5">
          {keys.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pushDigit(d)}
              className="flex h-13 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono-num text-[18px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] active:scale-[0.97] transition-colors cursor-pointer"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            disabled={!config.biometricId}
            onClick={handleBiometric}
            aria-label="Unlock with biometrics"
            className="flex h-13 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--accent)] disabled:opacity-25 cursor-pointer transition-colors"
          >
            <Fingerprint className="h-5 w-5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => pushDigit('0')}
            className="flex h-13 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono-num text-[18px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] active:scale-[0.97] transition-colors cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => {
              setPin((p) => p.slice(0, -1));
              setError(null);
            }}
            aria-label="Delete digit"
            className="flex h-13 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <Delete className="h-4.5 w-4.5" strokeWidth={1.5} />
          </button>
        </div>

        {pin.length >= 4 && (
          <button
            type="button"
            onClick={() => void attemptVerify(pin)}
            className="mt-4 h-9 w-full rounded-[8px] bg-[var(--accent)] text-[13px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            Unlock
          </button>
        )}
      </div>
    </div>
  );
}
