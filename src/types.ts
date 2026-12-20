export type MoodKey =
  | 'grounded'
  | 'energized'
  | 'grateful'
  | 'reflective'
  | 'stressed'
  | 'low';

export type CategoryKey =
  | 'work'
  | 'people'
  | 'health'
  | 'home'
  | 'mind'
  | 'learning'
  | 'money'
  | 'leisure';

export type MomentKind = 'event' | 'plan' | 'reflection';

export interface CategoryScore {
  category: CategoryKey;
  count: number;
  share: number; // 0..100 integer percent
}

export interface CategorizedMoment {
  id: string;
  category: CategoryKey;
  kind: MomentKind;
  text: string;
}

export type TabId = 'today' | 'calendar' | 'recaps';

export type RecapScope = 'month' | 'year';

export type AiProvider = 'none' | 'proxy' | 'gemini' | 'openai';

export type TranscriptionStatus = 'complete' | 'empty' | 'unsupported' | 'pending';

export interface JournalEntry {
  /** Local date key in YYYY-MM-DD format (one voice note per day). */
  date: string;
  createdAt: number;
  updatedAt: number;
  /** Duration in seconds. */
  duration: number;
  /** MIME type of the stored audio blob. */
  mimeType: string;
  /** Normalized amplitude peaks (0.05..1) for waveform rendering & scrubbing. */
  peaks: number[];
  /** Full transcribed text from speech-to-text. */
  transcript: string;
  wordCount: number;
  transcriptionStatus: TranscriptionStatus;
  /** Auto-detected (or manually overridden) primary mood. */
  mood: MoodKey;
  /** Optional confidence/override flag. */
  moodOverride?: boolean;
  /** Auto-detected (or manually overridden) dominant life category. */
  primaryCategory?: CategoryKey;
  /** Optional flag when user manually picked the primary category. */
  categoryOverride?: boolean;
  /** Proportional breakdown across all categories mentioned in the entry. */
  categoryBreakdown?: CategoryScore[];
  /** Sentence-level extracted happenings, plans, and reflections tagged by category. */
  categorizedMoments?: CategorizedMoment[];
  /** Short themes extracted from the entry transcript. */
  themes: string[];
  /** One standout sentence pulled from the entry. */
  highlight: string;
  /** Whether this entry was seeded as a sample on first run. */
  isSample?: boolean;
  /** Whether audio exists in the IndexedDB audio store. */
  hasAudio: boolean;
}

export interface KeyMoment {
  date: string;
  excerpt: string;
  mood: MoodKey;
  reason: string;
}

export interface ThemeItem {
  label: string;
  count: number;
  entryDates: string[];
  dominantMood: MoodKey;
  share: number; // 0..1 relative to max theme count
}

export interface RecapCategoryItem {
  category: CategoryKey;
  entryCount: number;
  momentCount: number;
  percent: number; // share of total category weight across entries
  share: number; // 0..1 relative to top category
  dominantMood: MoodKey;
}

export interface RecapPlanItem {
  date: string;
  category: CategoryKey;
  text: string;
}

export interface MoodBreakdownItem {
  mood: MoodKey;
  count: number;
  percent: number;
}

export interface MoodPoint {
  key: string; // YYYY-MM-DD for month, YYYY-MM for year
  label: string; // "12" or "Sep"
  fullLabel: string;
  valence: number; // -2..2
  mood: MoodKey;
  entryCount: number;
  dateToOpen?: string;
}

export interface RecapSummary {
  id: string; // "month:2026-12" | "year:2026"
  scope: RecapScope;
  periodKey: string; // "2026-12" | "2026"
  title: string; // "December 2026" | "2026"
  generatedAt: number;
  source: 'local' | 'gemini' | 'openai';
  entryCount: number;
  totalDaysInPeriod: number;
  totalDurationSec: number;
  totalWords: number;
  avgDurationSec: number;
  longestStreak: number;
  activeWeekday: string;
  dominantMood: MoodKey | null;
  deltaEntries: number | null;
  deltaLabel: string | null;
  headline: string;
  narrative: string[];
  moodBreakdown: MoodBreakdownItem[];
  moodTimeline: MoodPoint[];
  keyMoments: KeyMoment[];
  themes: ThemeItem[];
  categoryBreakdown: RecapCategoryItem[];
  upcomingPlans: RecapPlanItem[];
  closingPrompt: string;
}

export interface AppSettings {
  speechLang: string;
  aiProvider: AiProvider;
  apiKey: string;
  aiModel: string;
  proxyUrl: string;
  autoAnalyzeMood: boolean;
  samplesCleared: boolean;
  reminderEnabled: boolean;
  reminderTime: string; // "HH:MM" 24-hour local time
  lastRemindedDate: string; // "YYYY-MM-DD"
  syncUrl: string;
  syncToken: string;
  autoCleanAudio: boolean;
  googleDriveClientId: string;
  googleDriveAutoBackup: boolean;
  googleDriveEncrypt: boolean;
  googleDriveLastBackupAt: number;
  googleDriveFileId: string;
}
