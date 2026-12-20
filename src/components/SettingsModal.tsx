import React, { useEffect, useRef, useState } from 'react';
import { Bell, Cloud, Download, Lock, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import type { AiProvider, AppSettings, JournalEntry } from '../types';
import { exportJournalAsJson, exportJournalAsMarkdown } from '../lib/export';
import { isSpeechRecognitionSupported } from '../lib/speechRecognition';
import { checkProxyHealth } from '../lib/aiClient';
import { buildVaultPayload, decryptVault, downloadEncryptedVault, encryptVault, pullEncryptedSync, pushEncryptedSync } from '../lib/cryptoSync';
import { exportFullZipBackup, importFullZipBackup } from '../lib/zipBackup';
import { disablePinLock, enablePinLock, isBiometricSupported, type LockConfig, registerBiometricUnlock, verifyPin } from '../lib/privacyLock';
import { preloadGoogleIdentity } from '../lib/googleDrive';

interface SettingsModalProps {
  open: boolean; settings: AppSettings; entries: JournalEntry[];
  onClose: () => void; onSaveSettings: (next: AppSettings) => void;
  onImportJson: (rawText: string) => Promise<number>;
  onRestoreEntriesWithAudio: (entries: JournalEntry[], audioMap: Map<string, Blob>) => Promise<number>;
  lockConfig: LockConfig | null; onChangeLockConfig: (next: LockConfig | null) => void;
  driveConnected: boolean; driveSyncing: boolean; driveStatus: string | null; drivePassphrase: string;
  onChangeDrivePassphrase: (value: string) => void;
  onConnectDrive: () => Promise<void>; onDisconnectDrive: () => void;
  onBackupDriveNow: () => Promise<void>; onRestoreDrive: () => Promise<void>;
  onClearSamples: () => Promise<void>; onRestoreSamples: () => Promise<void>;
}

const LANGS = [
  ['en-IN', 'English / Hinglish (India)'], ['hi-IN', 'Hindi + mixed English (हिन्दी)'],
  ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'Spanish'],
  ['fr-FR', 'French'], ['de-DE', 'German'], ['ja-JP', 'Japanese'],
];

const BTN = 'flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer transition-colors';
const INPUT = 'h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none';

const Switch = ({ checked, onToggle }: { checked: boolean; onToggle: () => void }) => (
  <button type="button" role="switch" aria-checked={checked} onClick={onToggle} className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${checked ? 'border-[var(--accent)]/60 bg-[var(--accent)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'}`}>
    <span className={`block h-4 w-4 rounded-full transition-transform ${checked ? 'translate-x-[22px] bg-[#14100d]' : 'translate-x-[3px] bg-[var(--text-muted)]'}`} />
  </button>
);

export function SettingsModal({
  open, settings, entries, onClose, onSaveSettings, onImportJson, onRestoreEntriesWithAudio,
  lockConfig, onChangeLockConfig, driveConnected, driveSyncing, driveStatus, drivePassphrase,
  onChangeDrivePassphrase, onConnectDrive, onDisconnectDrive, onBackupDriveNow, onRestoreDrive,
  onClearSamples, onRestoreSamples,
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
  const [notifPerm, setNotifPerm] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const fileRef = useRef<HTMLInputElement | null>(null);
  const encFileRef = useRef<HTMLInputElement | null>(null);
  const zipFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setImportStatus(null); setLockStatus(null); setVaultStatus(null); setVaultPass(''); setPinInput('');
    setNotifPerm(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
    void isBiometricSupported().then(setBioAvailable);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open && settings.googleDriveClientId?.trim()) void preloadGoogleIdentity();
  }, [open, settings.googleDriveClientId]);

  if (!open) return null;

  const sampleCount = entries.filter((e) => e.isSample).length;
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => onSaveSettings({ ...settings, [key]: value });
  const run = async (fn: () => Promise<void>, setStatus: (s: string | null) => void, fallback: string) => {
    setBusy(true); setStatus(null);
    try { await fn(); } catch (err) { setStatus(err instanceof Error ? err.message : fallback); }
    finally { setBusy(false); }
  };
  const askNotif = async () => {
    if (typeof Notification !== 'undefined') setNotifPerm(await Notification.requestPermission().catch(() => 'denied'));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Settings" className="flex max-h-[85vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] cursor-pointer"><X className="h-4 w-4" strokeWidth={1.5} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Speech */}
          <section>
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Speech transcription</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
              {isSpeechRecognitionSupported()
                ? 'Choose English / Hinglish (en-IN) for Latin script or Hindi (hi-IN) for Devanagari. Connect Gemini or OpenAI below for mid-sentence code-switching.'
                : 'Live Web Speech is unavailable in this browser. Connect an AI key below to transcribe saved recordings.'}
            </p>
            <label className="mt-3 block">
              <span className="text-[12px] text-[var(--text-secondary)]">Spoken language</span>
              <select value={settings.speechLang} onChange={(e) => update('speechLang', e.target.value)} className={`mt-1.5 ${INPUT}`}>
                {LANGS.map(([val, lbl]) => <option key={val} value={val} className="bg-[#1b1714]">{lbl} ({val})</option>)}
              </select>
            </label>
          </section>

          {/* Reminder */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Nightly voice reminder</h3>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">Alerts once per evening while today’s note is still open.</p>
              </div>
              <Switch checked={settings.reminderEnabled} onToggle={() => { if (!settings.reminderEnabled && notifPerm === 'default') void askNotif(); update('reminderEnabled', !settings.reminderEnabled); }} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <input type="time" value={settings.reminderTime || '21:30'} onChange={(e) => update('reminderTime', e.target.value)} className="h-8 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none" />
              {notifPerm !== 'unsupported' && notifPerm !== 'granted' && (
                <button type="button" onClick={() => void askNotif()} className={BTN}><Bell className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Allow notifications</span></button>
              )}
              <button type="button" onClick={() => {
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Katha — Evening check-in', { body: 'Ready to record one voice note for today.' });
                else setImportStatus('Browser notification permission not granted — in-app banner will be used.');
              }} className={BTN}>Test alert</button>
            </div>
          </section>

          {/* Audio cleanup */}
          <section className="border-t border-[var(--border-hairline)] pt-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Auto-clean & trim silence</h3>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">Filters room hum, trims pauses over 0.65s, and normalizes volume on save.</p>
            </div>
            <Switch checked={Boolean(settings.autoCleanAudio)} onToggle={() => update('autoCleanAudio', !settings.autoCleanAudio)} />
          </section>

          {/* AI provider */}
          <section className="border-t border-[var(--border-hairline)] pt-5 space-y-3">
            <div>
              <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Optional AI recap provider</h3>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">Recaps run locally out of the box. Connect the local proxy or your own key for cloud prose or Whisper.</p>
            </div>
            <select value={settings.aiProvider} onChange={(e) => update('aiProvider', e.target.value as AiProvider)} className={INPUT}>
              <option value="none" className="bg-[#1b1714]">On-device analysis (no key required)</option>
              <option value="proxy" className="bg-[#1b1714]">Local proxy (npm run server · Whisper/Gemini)</option>
              <option value="gemini" className="bg-[#1b1714]">Google Gemini API (direct)</option>
              <option value="openai" className="bg-[#1b1714]">OpenAI API (recaps + Whisper)</option>
            </select>
            {settings.aiProvider === 'proxy' && (
              <div className="space-y-2.5">
                <input type="text" value={settings.proxyUrl || 'http://127.0.0.1:8787'} onChange={(e) => update('proxyUrl', e.target.value)} placeholder="http://127.0.0.1:8787" className={`${INPUT} font-mono-num`} />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={async () => {
                    setProxyStatus('Checking...');
                    try { const h = await checkProxyHealth(settings.proxyUrl); setProxyStatus(`Connected · provider: ${h.provider}`); }
                    catch { setProxyStatus('Offline — run "npm run server" in this folder'); }
                  }} className={BTN}>Test proxy</button>
                  {proxyStatus && <span className="text-[12px] text-[var(--text-muted)]">{proxyStatus}</span>}
                </div>
              </div>
            )}
            {(settings.aiProvider === 'gemini' || settings.aiProvider === 'openai') && (
              <>
                <input type="password" value={settings.apiKey} onChange={(e) => update('apiKey', e.target.value)} placeholder={settings.aiProvider === 'gemini' ? 'AIza...' : 'sk-...'} autoComplete="off" className={`${INPUT} font-mono-num`} />
                <input type="text" value={settings.aiModel} onChange={(e) => update('aiModel', e.target.value)} placeholder={settings.aiProvider === 'gemini' ? 'gemini-2.5-flash (optional)' : 'gpt-4o-mini (optional)'} className={`${INPUT} font-mono-num`} />
              </>
            )}
          </section>

          {/* Privacy lock */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Privacy lock</h3>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">Require a 4–6 digit PIN (PBKDF2-SHA256) or device biometrics on reopen.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input type="password" inputMode="numeric" maxLength={6} value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))} placeholder={lockConfig ? 'Current PIN to remove' : 'Set 4–6 digit PIN'} className="h-8 w-44 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-num text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none" />
              {!lockConfig ? (
                <button type="button" disabled={pinInput.length < 4} onClick={() => void run(async () => { onChangeLockConfig(await enablePinLock(pinInput, 5)); setPinInput(''); setLockStatus('PIN lock enabled.'); }, setLockStatus, 'Could not enable PIN lock')} className="h-8 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer">Enable PIN</button>
              ) : (
                <>
                  <button type="button" disabled={pinInput.length < 4} onClick={() => void run(async () => {
                    if (!(await verifyPin(pinInput, lockConfig))) return setLockStatus('Incorrect current PIN.');
                    disablePinLock(); onChangeLockConfig(null); setPinInput(''); setLockStatus('Privacy lock disabled.');
                  }, setLockStatus, 'Could not verify PIN')} className={`${BTN} hover:text-[#f2a29d]`}>Disable lock</button>
                  {bioAvailable && !lockConfig.biometricId && (
                    <button type="button" onClick={() => void run(async () => { onChangeLockConfig(await registerBiometricUnlock(lockConfig)); setLockStatus('Biometric unlock enabled.'); }, setLockStatus, 'Biometric setup cancelled')} className={BTN}>Enable biometrics</button>
                  )}
                </>
              )}
            </div>
            {lockStatus && <p className="mt-2 text-[12px] text-[var(--text-secondary)]">{lockStatus}</p>}
          </section>

          {/* Google Drive automatic backup */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"><Cloud className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} /><span>Google Drive automatic backup</span></h3>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">Stores audio and transcripts in Drive’s hidden <code className="font-mono-num text-[11px]">appDataFolder</code> (<code className="font-mono-num text-[11px]">drive.appdata</code> only). Tokens stay in memory.</p>
              </div>
              <Switch checked={Boolean(settings.googleDriveAutoBackup)} onToggle={() => update('googleDriveAutoBackup', !settings.googleDriveAutoBackup)} />
            </div>
            <div className="mt-3 space-y-2.5">
              <input type="text" value={settings.googleDriveClientId || ''} autoComplete="off" onChange={(e) => update('googleDriveClientId', e.target.value)} placeholder="Google OAuth Web Client ID (...apps.googleusercontent.com)" className={`${INPUT} font-mono-num text-[12px]`} />
              <label className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                <span>Encrypt backup with AES-256-GCM before upload</span>
                <input type="checkbox" checked={Boolean(settings.googleDriveEncrypt)} onChange={(e) => update('googleDriveEncrypt', e.target.checked)} className="h-4 w-4 rounded accent-[#e09a4e]" />
              </label>
              {settings.googleDriveEncrypt && (
                <input type="password" value={drivePassphrase} autoComplete="off" onChange={(e) => onChangeDrivePassphrase(e.target.value)} placeholder="Backup passphrase (8+ chars, kept in memory)" className={`${INPUT} h-8`} />
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {!driveConnected ? (
                  <button type="button" disabled={driveSyncing || !settings.googleDriveClientId?.trim()} onClick={() => void onConnectDrive()} className="h-8 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer">{driveSyncing ? 'Connecting...' : 'Connect Google Drive'}</button>
                ) : (
                  <>
                    <button type="button" disabled={driveSyncing || !entries.length} onClick={() => void onBackupDriveNow()} className="h-8 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer">{driveSyncing ? 'Syncing...' : 'Back up now'}</button>
                    <button type="button" disabled={driveSyncing} onClick={() => void onRestoreDrive()} className={`${BTN} text-[var(--text-primary)]`}>Restore latest</button>
                    <button type="button" disabled={driveSyncing} onClick={onDisconnectDrive} className="h-8 rounded-[8px] px-2.5 text-[12px] text-[var(--text-muted)] hover:text-[#f2a29d] cursor-pointer">Disconnect</button>
                  </>
                )}
              </div>
              {(driveStatus || settings.googleDriveLastBackupAt > 0) && (
                <p className="text-[11.5px] text-[var(--text-secondary)]">{driveStatus || `Last backed up ${new Date(settings.googleDriveLastBackupAt).toLocaleString()}`}</p>
              )}
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Google Cloud Console → enable <strong>Google Drive API</strong> → <strong>OAuth Client ID (Web)</strong> → add <code className="font-mono-num">{typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'}</code>. Web/PWA only; native APK OAuth needs an Android Client ID later.
              </p>
            </div>
          </section>

          {/* Local data & encrypted vault */}
          <section className="border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Data & privacy</h3>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">Recordings and transcripts are saved locally in IndexedDB inside this browser.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy || !entries.length} onClick={() => void run(async () => { const r = await exportFullZipBackup(entries); setImportStatus(`Exported .zip (${r.entryCount} notes, ${r.audioCount} audio files).`); }, setImportStatus, 'Zip export failed')} className={`${BTN} text-[var(--text-primary)]`}><Download className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Export .zip (audio)</span></button>
              <button type="button" disabled={busy} onClick={() => zipFileRef.current?.click()} className={`${BTN} text-[var(--text-primary)]`}><Upload className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Import .zip</span></button>
              <input ref={zipFileRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
                void run(async () => { const r = await importFullZipBackup(f); const n = await onRestoreEntriesWithAudio(r.entries, r.audioMap); setImportStatus(`Restored ${n} notes and ${r.audioMap.size} audio files from .zip.`); }, setImportStatus, 'Zip import failed');
              }} />
              <button type="button" disabled={!entries.length} onClick={() => exportJournalAsMarkdown(entries)} className={BTN}><Download className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Export Markdown</span></button>
              <button type="button" disabled={!entries.length} onClick={() => exportJournalAsJson(entries)} className={BTN}><Download className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Export JSON</span></button>
              <button type="button" onClick={() => fileRef.current?.click()} className={BTN}><Upload className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Import JSON</span></button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
                void run(async () => { const n = await onImportJson(await f.text()); setImportStatus(`Imported ${n} ${n === 1 ? 'entry' : 'entries'}.`); }, setImportStatus, 'Could not import backup file.');
              }} />
            </div>
            {importStatus && <p className="mt-2 text-[12px] text-[var(--text-secondary)]">{importStatus}</p>}

            <div className="mt-4 space-y-2.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)]"><Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.5} /><span>Encrypted vault (AES-256-GCM · audio + text)</span></div>
              <input type="password" value={vaultPass} onChange={(e) => setVaultPass(e.target.value)} placeholder="Passphrase (8+ characters to encrypt)" autoComplete="off" className={`${INPUT} h-8 bg-[var(--bg-card)]`} />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || !entries.length || !vaultPass} onClick={() => void run(async () => {
                  const p = await buildVaultPayload(entries, true); downloadEncryptedVault(await encryptVault(p, vaultPass));
                  setVaultStatus(`Encrypted ${p.entries.length} entries + ${p.audio.length} audio clips.`);
                }, setVaultStatus, 'Encryption failed')} className={`${BTN} h-7 px-2.5`}>Export .vesper.enc</button>
                <button type="button" disabled={busy || !vaultPass} onClick={() => encFileRef.current?.click()} className={`${BTN} h-7 px-2.5`}>Import .vesper.enc</button>
                <input ref={encFileRef} type="file" accept=".enc,.json" className="hidden" onChange={(e) => {
                  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
                  void run(async () => { const d = await decryptVault(await f.text(), vaultPass); const n = await onRestoreEntriesWithAudio(d.entries, d.audioMap); setVaultStatus(`Restored ${n} entries + ${d.audioMap.size} audio clips.`); }, setVaultStatus, 'Decryption failed');
                }} />
              </div>
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <input type="url" value={settings.syncUrl || ''} onChange={(e) => update('syncUrl', e.target.value)} placeholder="Optional WebDAV / PUT sync URL" className={`${INPUT} h-8 bg-[var(--bg-card)]`} />
                <input type="password" value={settings.syncToken || ''} onChange={(e) => update('syncToken', e.target.value)} placeholder="Bearer token (optional)" autoComplete="off" className={`${INPUT} h-8 bg-[var(--bg-card)]`} />
              </div>
              {settings.syncUrl?.trim() && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !vaultPass || !entries.length} onClick={() => void run(async () => {
                    await pushEncryptedSync(settings.syncUrl, settings.syncToken, await encryptVault(await buildVaultPayload(entries, true), vaultPass));
                    setVaultStatus('Encrypted vault pushed to sync endpoint.');
                  }, setVaultStatus, 'Push failed')} className="h-7 rounded-[7px] bg-[var(--accent)] px-2.5 text-[12px] font-medium text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer">Push encrypted</button>
                  <button type="button" disabled={busy || !vaultPass} onClick={() => void run(async () => {
                    const d = await decryptVault(await pullEncryptedSync(settings.syncUrl, settings.syncToken), vaultPass);
                    const n = await onRestoreEntriesWithAudio(d.entries, d.audioMap);
                    setVaultStatus(`Pulled ${n} entries + ${d.audioMap.size} audio clips.`);
                  }, setVaultStatus, 'Pull failed')} className={`${BTN} h-7 px-2.5`}>Pull encrypted</button>
                </div>
              )}
              {vaultStatus && <p className="text-[11.5px] text-[var(--text-secondary)]">{vaultStatus}</p>}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div>
                <p className="text-[12.5px] text-[var(--text-primary)]">Sample journal entries</p>
                <p className="text-[11.5px] text-[var(--text-muted)]">{sampleCount > 0 ? `${sampleCount} sample notes loaded so you can preview Calendar and Recaps` : 'No sample notes loaded'}</p>
              </div>
              {sampleCount > 0 ? (!confirmClear ? (
                <button type="button" onClick={() => setConfirmClear(true)} className={`${BTN} hover:text-[#f2a29d] hover:border-[var(--record)]/35`}><Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Clear samples</span></button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setConfirmClear(false)} className="h-8 rounded-[8px] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] cursor-pointer">Cancel</button>
                  <button type="button" disabled={busy} onClick={() => void run(async () => { await onClearSamples(); setConfirmClear(false); }, setImportStatus, 'Failed to clear samples')} className="h-8 rounded-[8px] bg-[var(--record)] px-3 text-[12px] font-medium text-white hover:bg-[var(--record-hover)] cursor-pointer">Confirm</button>
                </div>
              )) : (
                <button type="button" disabled={busy} onClick={() => void run(onRestoreSamples, setImportStatus, 'Failed to load samples')} className={BTN}><RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /><span>Load samples</span></button>
              )}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-[var(--border-hairline)] px-5 py-3">
          <button type="button" onClick={onClose} className="h-8 rounded-[8px] bg-[var(--text-primary)] px-4 text-[12.5px] font-medium text-[#141415] hover:bg-white cursor-pointer">Done</button>
        </div>
      </div>
    </div>
  );
}
