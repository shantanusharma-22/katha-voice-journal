import type { AppSettings, JournalEntry, RecapSummary } from '../types';

const DB_NAME = 'vesper-voice-journal';
const STORE_ENTRIES = 'entries';
const STORE_AUDIO = 'audio';
const STORE_RECAPS = 'recaps';
const SETTINGS_KEY = 'vesper.settings.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  speechLang: 'en-IN', aiProvider: 'none', apiKey: '', aiModel: '',
  proxyUrl: 'http://127.0.0.1:8787', autoAnalyzeMood: true, samplesCleared: false,
  reminderEnabled: false, reminderTime: '21:30', lastRemindedDate: '',
  syncUrl: '', syncToken: '', autoCleanAudio: true,
  googleDriveClientId: '', googleDriveAutoBackup: false, googleDriveEncrypt: true,
  googleDriveLastBackupAt: 0, googleDriveFileId: '',
};

const str = (v: unknown, fb = '') => (typeof v === 'string' ? v : fb);
const bool = (v: unknown, fb = false) => (typeof v === 'boolean' ? v : fb);
const num = (v: unknown, fb = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw) as Partial<Record<keyof AppSettings, unknown>>;
    const valid = ['none', 'proxy', 'gemini', 'openai'];
    return {
      speechLang: str(p.speechLang).trim() ? str(p.speechLang) : DEFAULT_SETTINGS.speechLang,
      aiProvider: valid.includes(str(p.aiProvider)) ? (p.aiProvider as AppSettings['aiProvider']) : 'none',
      apiKey: str(p.apiKey), aiModel: str(p.aiModel),
      proxyUrl: str(p.proxyUrl).trim() ? str(p.proxyUrl) : DEFAULT_SETTINGS.proxyUrl,
      autoAnalyzeMood: bool(p.autoAnalyzeMood, true),
      samplesCleared: Boolean(p.samplesCleared),
      reminderEnabled: Boolean(p.reminderEnabled),
      reminderTime: /^\d{2}:\d{2}$/.test(str(p.reminderTime)) ? str(p.reminderTime) : DEFAULT_SETTINGS.reminderTime,
      lastRemindedDate: str(p.lastRemindedDate),
      syncUrl: str(p.syncUrl), syncToken: str(p.syncToken),
      autoCleanAudio: bool(p.autoCleanAudio, true),
      googleDriveClientId: str(p.googleDriveClientId),
      googleDriveAutoBackup: Boolean(p.googleDriveAutoBackup),
      googleDriveEncrypt: bool(p.googleDriveEncrypt, true),
      googleDriveLastBackupAt: num(p.googleDriveLastBackupAt),
      googleDriveFileId: str(p.googleDriveFileId),
    };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveSettings(next: AppSettings): void {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) db.createObjectStore(STORE_ENTRIES, { keyPath: 'date' });
      if (!db.objectStoreNames.contains(STORE_AUDIO)) db.createObjectStore(STORE_AUDIO);
      if (!db.objectStoreNames.contains(STORE_RECAPS)) db.createObjectStore(STORE_RECAPS, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); };
  }));
}

const reqP = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const txDone = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });

async function withTx<T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T> | void): Promise<T> {
  const tx = (await openDb()).transaction(stores, mode);
  const result = await fn(tx);
  await txDone(tx);
  return result as T;
}

export const getAllEntries = async (): Promise<JournalEntry[]> =>
  (await withTx<JournalEntry[]>([STORE_ENTRIES], 'readonly', (tx) => reqP(tx.objectStore(STORE_ENTRIES).getAll())))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

export const saveEntryWithAudio = (entry: JournalEntry, audioBlob?: Blob | null) =>
  withTx([STORE_ENTRIES, STORE_AUDIO], 'readwrite', (tx) => {
    tx.objectStore(STORE_ENTRIES).put(entry);
    if (audioBlob) tx.objectStore(STORE_AUDIO).put(audioBlob, entry.date);
  });

export const saveEntriesBatch = (entries: JournalEntry[], audioMap?: Map<string, Blob>) =>
  withTx([STORE_ENTRIES, STORE_AUDIO], 'readwrite', (tx) => {
    for (const e of entries) {
      tx.objectStore(STORE_ENTRIES).put(e);
      const b = audioMap?.get(e.date);
      if (b) tx.objectStore(STORE_AUDIO).put(b, e.date);
    }
  });

export const getAudioBlob = async (date: string): Promise<Blob | null> =>
  (await withTx<Blob | undefined>([STORE_AUDIO], 'readonly', (tx) => reqP(tx.objectStore(STORE_AUDIO).get(date)))) ?? null;

export const deleteEntry = (date: string) =>
  withTx([STORE_ENTRIES, STORE_AUDIO], 'readwrite', (tx) => {
    tx.objectStore(STORE_ENTRIES).delete(date);
    tx.objectStore(STORE_AUDIO).delete(date);
  });

export async function deleteSampleEntries(): Promise<void> {
  const samples = (await getAllEntries()).filter((e) => e.isSample);
  if (!samples.length) return;
  await withTx([STORE_ENTRIES, STORE_AUDIO, STORE_RECAPS], 'readwrite', (tx) => {
    for (const s of samples) { tx.objectStore(STORE_ENTRIES).delete(s.date); tx.objectStore(STORE_AUDIO).delete(s.date); }
    tx.objectStore(STORE_RECAPS).clear();
  });
}

export const getCachedRecap = async (id: string): Promise<RecapSummary | null> =>
  (await withTx<RecapSummary | undefined>([STORE_RECAPS], 'readonly', (tx) => reqP(tx.objectStore(STORE_RECAPS).get(id)))) ?? null;

export const saveCachedRecap = (recap: RecapSummary) =>
  withTx([STORE_RECAPS], 'readwrite', (tx) => { tx.objectStore(STORE_RECAPS).put(recap); });

export const clearCachedRecaps = () =>
  withTx([STORE_RECAPS], 'readwrite', (tx) => { tx.objectStore(STORE_RECAPS).clear(); });
