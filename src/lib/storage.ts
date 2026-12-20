import type { AppSettings, JournalEntry, RecapSummary } from '../types';

const DB_NAME = 'vesper-voice-journal';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_AUDIO = 'audio';
const STORE_RECAPS = 'recaps';
const SETTINGS_KEY = 'vesper.settings.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  speechLang: 'en-IN',
  aiProvider: 'none',
  apiKey: '',
  aiModel: '',
  proxyUrl: 'http://127.0.0.1:8787',
  autoAnalyzeMood: true,
  samplesCleared: false,
  reminderEnabled: false,
  reminderTime: '21:30',
  lastRemindedDate: '',
  syncUrl: '',
  syncToken: '',
  autoCleanAudio: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof AppSettings, unknown>>;
    const validProviders = new Set(['none', 'proxy', 'gemini', 'openai']);
    const timeStr =
      typeof parsed.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.reminderTime)
        ? parsed.reminderTime
        : DEFAULT_SETTINGS.reminderTime;
    return {
      speechLang:
        typeof parsed.speechLang === 'string' && parsed.speechLang.trim()
          ? parsed.speechLang
          : DEFAULT_SETTINGS.speechLang,
      aiProvider:
        typeof parsed.aiProvider === 'string' && validProviders.has(parsed.aiProvider)
          ? (parsed.aiProvider as AppSettings['aiProvider'])
          : 'none',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      aiModel: typeof parsed.aiModel === 'string' ? parsed.aiModel : '',
      proxyUrl:
        typeof parsed.proxyUrl === 'string' && parsed.proxyUrl.trim()
          ? parsed.proxyUrl
          : DEFAULT_SETTINGS.proxyUrl,
      autoAnalyzeMood:
        typeof parsed.autoAnalyzeMood === 'boolean' ? parsed.autoAnalyzeMood : true,
      samplesCleared: Boolean(parsed.samplesCleared),
      reminderEnabled: Boolean(parsed.reminderEnabled),
      reminderTime: timeStr,
      lastRemindedDate:
        typeof parsed.lastRemindedDate === 'string' ? parsed.lastRemindedDate : '',
      syncUrl: typeof parsed.syncUrl === 'string' ? parsed.syncUrl : '',
      syncToken: typeof parsed.syncToken === 'string' ? parsed.syncToken : '',
      autoCleanAudio:
        typeof parsed.autoCleanAudio === 'boolean' ? parsed.autoCleanAudio : true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
      if (!db.objectStoreNames.contains(STORE_RECAPS)) {
        db.createObjectStore(STORE_RECAPS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllEntries(): Promise<JournalEntry[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_ENTRIES, 'readonly');
  const rows = await reqToPromise<JournalEntry[]>(tx.objectStore(STORE_ENTRIES).getAll());
  return rows.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function saveEntryWithAudio(entry: JournalEntry, audioBlob?: Blob | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ENTRIES, STORE_AUDIO], 'readwrite');
  tx.objectStore(STORE_ENTRIES).put(entry);
  if (audioBlob) {
    tx.objectStore(STORE_AUDIO).put(audioBlob, entry.date);
  }
  await txDone(tx);
}

export async function saveEntriesBatch(
  entries: JournalEntry[],
  audioMap?: Map<string, Blob>,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ENTRIES, STORE_AUDIO], 'readwrite');
  const entryStore = tx.objectStore(STORE_ENTRIES);
  const audioStore = tx.objectStore(STORE_AUDIO);
  for (const entry of entries) {
    entryStore.put(entry);
    const blob = audioMap?.get(entry.date);
    if (blob) {
      audioStore.put(blob, entry.date);
    }
  }
  await txDone(tx);
}

export async function getAudioBlob(date: string): Promise<Blob | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  const result = await reqToPromise<Blob | undefined>(tx.objectStore(STORE_AUDIO).get(date));
  return result ?? null;
}

export async function deleteEntry(date: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ENTRIES, STORE_AUDIO], 'readwrite');
  tx.objectStore(STORE_ENTRIES).delete(date);
  tx.objectStore(STORE_AUDIO).delete(date);
  await txDone(tx);
}

export async function deleteSampleEntries(): Promise<void> {
  const entries = await getAllEntries();
  const samples = entries.filter((e) => e.isSample);
  if (samples.length === 0) return;
  const db = await openDb();
  const tx = db.transaction([STORE_ENTRIES, STORE_AUDIO, STORE_RECAPS], 'readwrite');
  const entryStore = tx.objectStore(STORE_ENTRIES);
  const audioStore = tx.objectStore(STORE_AUDIO);
  for (const s of samples) {
    entryStore.delete(s.date);
    audioStore.delete(s.date);
  }
  tx.objectStore(STORE_RECAPS).clear();
  await txDone(tx);
}

export async function getCachedRecap(id: string): Promise<RecapSummary | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_RECAPS, 'readonly');
  const result = await reqToPromise<RecapSummary | undefined>(tx.objectStore(STORE_RECAPS).get(id));
  return result ?? null;
}

export async function saveCachedRecap(recap: RecapSummary): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_RECAPS, 'readwrite');
  tx.objectStore(STORE_RECAPS).put(recap);
  await txDone(tx);
}

export async function clearCachedRecaps(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_RECAPS, 'readwrite');
  tx.objectStore(STORE_RECAPS).clear();
  await txDone(tx);
}
