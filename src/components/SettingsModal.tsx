import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Download,
  Lock,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AiProvider, AppSettings, JournalEntry } from '../types';
import { exportJournalAsJson, exportJournalAsMarkdown } from '../lib/export';
import { isSpeechRecognitionSupported } from '../lib/speechRecognition';
import { checkProxyHealth } from '../lib/aiClient';
import {
  buildVaultPayload,
  decryptVault,
  downloadEncryptedVault,
  encryptVault,
  pullEncryptedSync,
  pushEncryptedSync,
} from '../lib/cryptoSync';
import { exportFullZipBackup, importFullZipBackup } from '../lib/zipBackup';
import {
  disablePinLock,
  enablePinLock,
  isBiometricSupported,
  type LockConfig,
  registerBiometricUnlock,
  verifyPin,
} from '../lib/privacyLock';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  entries: JournalEntry[];
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onImportJson: (rawText: string) => Promise<number>;
  onRestoreEntriesWithAudio: (entries: JournalEntry[], audioMap: Map<string, Blob>) => Promise<number>;
  lockConfig: LockConfig | null;
  onChangeLockConfig: (next: LockConfig | null) => void;
  onClearSamples: () => Promise<void>;
  onRestoreSamples: () => Promise<void>;
}

const LANG_OPTIONS = [
  { value: 'en-IN', label: 'English / Hinglish (India)' },
  { value: 'hi-IN', label: 'Hindi + mixed English (हिन्दी)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'ja-JP', label: 'Japanese' },
];

export function SettingsModal({
  open,
  settings,
  entries,
  onClose,
  onSaveSettings,
  onImportJson,
  onRestoreEntriesWithAudio,
  lockConfig,
  onChangeLockConfig,
  onClearSamples,
  onRestoreSamples,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [proxyStatus, setProxyStatus] = useState<string | null>(null);
  const [vaultPass, setVaultPass] = useState('');
  const [vaultStatus, setVaultStatus] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [lockStatus, setLockStatus] = useState<string | null>(null);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  const encFileRef = useRef<HTMLInputElement | null>(null);
  const zipFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setImportStatus(null);
    setLockStatus(null);
    setVaultStatus(null);
    setVaultPass('');
    setPinInput('');
    setNotifPermission(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
    void isBiometricSupported().then(setBioAvailable);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sampleCount = entries.filter((e) => e.isSample).length;
  const speechOk = isSpeechRecognitionSupported();

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onSaveSettings({ ...settings, [key]: value });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="flex max-h-[85vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Speech recognition */}
          <section>
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
              Speech transcription
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
              {speechOk
                ? 'Choose English / Hinglish (en-IN) for Latin script or Hindi (hi-IN) for Devanagari. You can also toggle it directly on the Today recorder. For automatic mid-sentence mixed-script transcription, connect Gemini or OpenAI below.'
                : 'This browser does not expose live Web Speech recognition. Connect an AI key below to transcribe saved English, Hindi, or Hinglish recordings.'}
            </p>
            <label className="mt-3 block">
              <span className="text-[12px] text-[var(--text-secondary)]">
                Spoken language
              </span>
              <select
                value={settings.speechLang}
                onChange={(e) => update('speechLang', e.target.value)}
                className="mt-1.5 h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {LANG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#1b1714]">
                    {opt.label} ({opt.value})
                  </option>
                ))}
              </select>
            </label>
          </section>

          {/* Nightly reminder */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
                  Nightly voice reminder
                </h3>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  Alerts you once per evening when today’s note is still open. Fires while Katha is open or installed as a PWA.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reminderEnabled}
                onClick={async () => {
                  const next = !settings.reminderEnabled;
                  if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                    const perm = await Notification.requestPermission().catch(() => 'denied');
                    setNotifPermission(perm);
                  }
                  update('reminderEnabled', next);
                }}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                  settings.reminderEnabled
                    ? 'border-[var(--accent)]/60 bg-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full transition-transform ${
                    settings.reminderEnabled
                      ? 'translate-x-[22px] bg-[#141415]'
                      : 'translate-x-[3px] bg-[var(--text-muted)]'
                  }`}
                />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <input
                type="time"
                value={settings.reminderTime || '21:30'}
                onChange={(e) => update('reminderTime', e.target.value)}
                className="h-8 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
              {notifPermission !== 'unsupported' && notifPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={async () => {
                    const perm = await Notification.requestPermission().catch(() => 'denied');
                    setNotifPermission(perm);
                  }}
                  className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Allow notifications</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    new Notification('Katha — Evening check-in', {
                      body: 'Ready to record one voice note for today.',
                    });
                  } else {
                    setImportStatus('Browser notification permission not granted — in-app banner will be used.');
                  }
                }}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <span>Test alert</span>
              </button>
            </div>
          </section>

          {/* Audio cleanup toggle */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
                  Auto-clean & trim silence
                </h3>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  Automatically filters low room hum, trims pauses over 0.65s down to natural breaths, and normalizes volume when saving new recordings.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.autoCleanAudio)}
                onClick={() => update('autoCleanAudio', !settings.autoCleanAudio)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                  settings.autoCleanAudio
                    ? 'border-[var(--accent)]/60 bg-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full transition-transform ${
                    settings.autoCleanAudio
                      ? 'translate-x-[22px] bg-[#141415]'
                      : 'translate-x-[3px] bg-[var(--text-muted)]'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Optional AI key for richer recaps & cloud transcription */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
              Optional AI recap provider
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
              Recaps work locally out of the box. To generate narrative summaries or re-transcribe audio with Gemini or OpenAI, add your own key. It stays in this browser’s local storage.
            </p>

            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  Provider
                </span>
                <select
                  value={settings.aiProvider}
                  onChange={(e) => update('aiProvider', e.target.value as AiProvider)}
                  className="mt-1.5 h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="none" className="bg-[#1b1714]">
                    On-device analysis (no key required)
                  </option>
                  <option value="proxy" className="bg-[#1b1714]">
                    Local proxy (npm run server · Whisper/Gemini)
                  </option>
                  <option value="gemini" className="bg-[#1b1714]">
                    Google Gemini API (direct)
                  </option>
                  <option value="openai" className="bg-[#1b1714]">
                    OpenAI API (recaps + Whisper)
                  </option>
                </select>
              </label>

              {settings.aiProvider === 'proxy' && (
                <div className="space-y-2.5">
                  <label className="block">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      Proxy URL
                    </span>
                    <input
                      type="text"
                      value={settings.proxyUrl || 'http://127.0.0.1:8787'}
                      onChange={(e) => update('proxyUrl', e.target.value)}
                      placeholder="http://127.0.0.1:8787"
                      className="mt-1.5 h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-num text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setProxyStatus('Checking...');
                        try {
                          const health = await checkProxyHealth(settings.proxyUrl);
                          setProxyStatus(`Connected · provider: ${health.provider}`);
                        } catch {
                          setProxyStatus('Offline — run "npm run server" in this folder');
                        }
                      }}
                      className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      Test proxy
                    </button>
                    {proxyStatus && (
                      <span className="text-[12px] text-[var(--text-muted)]">
                        {proxyStatus}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {(settings.aiProvider === 'gemini' || settings.aiProvider === 'openai') && (
                <>
                  <label className="block">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      API key
                    </span>
                    <input
                      type="password"
                      value={settings.apiKey}
                      onChange={(e) => update('apiKey', e.target.value)}
                      placeholder={settings.aiProvider === 'gemini' ? 'AIza...' : 'sk-...'}
                      autoComplete="off"
                      className="mt-1.5 h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-num text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      Model (optional)
                    </span>
                    <input
                      type="text"
                      value={settings.aiModel}
                      onChange={(e) => update('aiModel', e.target.value)}
                      placeholder={
                        settings.aiProvider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'
                      }
                      className="mt-1.5 h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-num text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </label>
                </>
              )}
            </div>
          </section>

          {/* Privacy lock (PIN + WebAuthn biometrics) */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
              Privacy lock
            </h3>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Require a 4–6 digit PIN (stored only as a salted SHA-256 hash) or device biometrics when reopening Katha.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder={lockConfig ? 'Current PIN to remove' : 'Set 4–6 digit PIN'}
                className="h-8 w-44 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-num text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              {!lockConfig ? (
                <button
                  type="button"
                  disabled={pinInput.length < 4}
                  onClick={async () => {
                    try {
                      const cfg = await enablePinLock(pinInput, 5);
                      onChangeLockConfig(cfg);
                      setPinInput('');
                      setLockStatus('PIN lock enabled.');
                    } catch (err) {
                      setLockStatus(err instanceof Error ? err.message : 'Could not enable PIN lock');
                    }
                  }}
                  className="h-8 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer"
                >
                  Enable PIN
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={pinInput.length < 4}
                    onClick={async () => {
                      const ok = await verifyPin(pinInput, lockConfig);
                      if (!ok) {
                        setLockStatus('Incorrect current PIN.');
                        return;
                      }
                      disablePinLock();
                      onChangeLockConfig(null);
                      setPinInput('');
                      setLockStatus('Privacy lock disabled.');
                    }}
                    className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[#f2a29d] disabled:opacity-40 cursor-pointer"
                  >
                    Disable lock
                  </button>
                  {bioAvailable && !lockConfig.biometricId && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const updated = await registerBiometricUnlock(lockConfig);
                          onChangeLockConfig(updated);
                          setLockStatus('Biometric unlock enabled.');
                        } catch (err) {
                          setLockStatus(err instanceof Error ? err.message : 'Biometric setup cancelled');
                        }
                      }}
                      className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-primary)] cursor-pointer"
                    >
                      Enable biometrics
                    </button>
                  )}
                </>
              )}
            </div>
            {lockStatus && (
              <p className="mt-2 text-[12px] text-[var(--text-secondary)]">{lockStatus}</p>
            )}
          </section>

          {/* Local data & export */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
              Data & privacy
            </h3>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Recordings and transcripts are saved locally in IndexedDB inside this browser.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || entries.length === 0}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await exportFullZipBackup(entries);
                    setImportStatus(`Exported .zip (${res.entryCount} notes, ${res.audioCount} audio files).`);
                  } catch (err) {
                    setImportStatus(err instanceof Error ? err.message : 'Zip export failed');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Export .zip (audio)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => zipFileRef.current?.click()}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Import .zip</span>
              </button>
              <input
                ref={zipFileRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setBusy(true);
                  try {
                    const res = await importFullZipBackup(file);
                    const count = await onRestoreEntriesWithAudio(res.entries, res.audioMap);
                    setImportStatus(`Restored ${count} notes and ${res.audioMap.size} audio files from .zip.`);
                  } catch (err) {
                    setImportStatus(err instanceof Error ? err.message : 'Zip import failed');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={() => exportJournalAsMarkdown(entries)}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Export Markdown</span>
              </button>
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={() => exportJournalAsJson(entries)}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] cursor-pointer transition-colors"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const count = await onImportJson(text);
                    setImportStatus(`Imported ${count} ${count === 1 ? 'entry' : 'entries'}.`);
                  } catch (err) {
                    setImportStatus(
                      err instanceof Error ? err.message : 'Could not import backup file.',
                    );
                  }
                }}
              />
            </div>
            {importStatus && (
              <p className="mt-2 text-[12px] text-[var(--text-secondary)]">
                {importStatus}
              </p>
            )}

            {/* Encrypted cross-device vault */}
            <div className="mt-4 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)]">
                <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
                <span>Encrypted vault (AES-256-GCM · audio + text)</span>
              </div>
              <input
                type="password"
                value={vaultPass}
                onChange={(e) => setVaultPass(e.target.value)}
                placeholder="Passphrase (8+ characters to encrypt)"
                autoComplete="off"
                className="h-8 w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || entries.length === 0 || !vaultPass}
                  onClick={async () => {
                    setBusy(true);
                    setVaultStatus(null);
                    try {
                      const payload = await buildVaultPayload(entries, true);
                      const enc = await encryptVault(payload, vaultPass);
                      downloadEncryptedVault(enc);
                      setVaultStatus(`Encrypted ${payload.entries.length} entries + ${payload.audio.length} audio clips.`);
                    } catch (err) {
                      setVaultStatus(err instanceof Error ? err.message : 'Encryption failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="h-7 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Export .vesper.enc
                </button>
                <button
                  type="button"
                  disabled={busy || !vaultPass}
                  onClick={() => encFileRef.current?.click()}
                  className="h-7 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Import .vesper.enc
                </button>
                <input
                  ref={encFileRef}
                  type="file"
                  accept=".enc,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setBusy(true);
                    setVaultStatus(null);
                    try {
                      const text = await file.text();
                      const decoded = await decryptVault(text, vaultPass);
                      const count = await onRestoreEntriesWithAudio(decoded.entries, decoded.audioMap);
                      setVaultStatus(`Restored ${count} entries + ${decoded.audioMap.size} audio clips.`);
                    } catch (err) {
                      setVaultStatus(err instanceof Error ? err.message : 'Decryption failed');
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </div>
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <input
                  type="url"
                  value={settings.syncUrl || ''}
                  onChange={(e) => update('syncUrl', e.target.value)}
                  placeholder="Optional WebDAV / PUT sync URL"
                  className="h-8 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="password"
                  value={settings.syncToken || ''}
                  onChange={(e) => update('syncToken', e.target.value)}
                  placeholder="Bearer token (optional)"
                  autoComplete="off"
                  className="h-8 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              {settings.syncUrl?.trim() && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !vaultPass || entries.length === 0}
                    onClick={async () => {
                      setBusy(true);
                      setVaultStatus(null);
                      try {
                        const payload = await buildVaultPayload(entries, true);
                        const enc = await encryptVault(payload, vaultPass);
                        await pushEncryptedSync(settings.syncUrl, settings.syncToken, enc);
                        setVaultStatus('Encrypted vault pushed to sync endpoint.');
                      } catch (err) {
                        setVaultStatus(err instanceof Error ? err.message : 'Push failed');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="h-7 rounded-[7px] bg-[var(--accent)] px-2.5 text-[12px] font-medium text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer"
                  >
                    Push encrypted
                  </button>
                  <button
                    type="button"
                    disabled={busy || !vaultPass}
                    onClick={async () => {
                      setBusy(true);
                      setVaultStatus(null);
                      try {
                        const raw = await pullEncryptedSync(settings.syncUrl, settings.syncToken);
                        const decoded = await decryptVault(raw, vaultPass);
                        const count = await onRestoreEntriesWithAudio(decoded.entries, decoded.audioMap);
                        setVaultStatus(`Pulled ${count} entries + ${decoded.audioMap.size} audio clips.`);
                      } catch (err) {
                        setVaultStatus(err instanceof Error ? err.message : 'Pull failed');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="h-7 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                  >
                    Pull encrypted
                  </button>
                </div>
              )}
              {vaultStatus && (
                <p className="text-[11.5px] text-[var(--text-secondary)]">{vaultStatus}</p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div>
                <p className="text-[12.5px] text-[var(--text-primary)]">
                  Sample journal entries
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {sampleCount > 0
                    ? `${sampleCount} sample notes loaded so you can preview Calendar and Recaps`
                    : 'No sample notes loaded'}
                </p>
              </div>
              {sampleCount > 0 ? (
                !confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[#f2a29d] hover:border-[var(--record)]/35 cursor-pointer transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Clear samples</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="h-8 rounded-[8px] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await onClearSamples();
                        setConfirmClear(false);
                        setBusy(false);
                      }}
                      className="h-8 rounded-[8px] bg-[var(--record)] px-3 text-[12px] font-medium text-white hover:bg-[var(--record-hover)] cursor-pointer"
                    >
                      Confirm
                    </button>
                  </div>
                )
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await onRestoreSamples();
                    setBusy(false);
                  }}
                  className="flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Load samples</span>
                </button>
              )}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-[var(--border-hairline)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-[8px] bg-[var(--text-primary)] px-4 text-[12.5px] font-medium text-[#141415] hover:bg-white cursor-pointer transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
