import type {
  CategoryKey,
  JournalEntry,
  KeyMoment,
  MoodBreakdownItem,
  MoodKey,
  MoodPoint,
  RecapCategoryItem,
  RecapPlanItem,
  RecapScope,
  RecapSummary,
  ThemeItem,
} from '../types';
import {
  computeLongestStreak,
  formatDurationHuman,
  formatMonthKey,
  formatMonthTitle,
  formatShortDate,
  formatWeekday,
  getDaysInMonth,
  getDaysInYear,
  getFullMonthName,
  getPreviousMonthKey,
  getShortMonthName,
  parseMonthKey,
} from './dateUtils';
import { CATEGORY_ORDER } from './categories';
import { categorizeTranscript } from './categorizer';
import { inferMoodFromText, MOOD_ORDER, MOODS } from './moods';
import {
  countTermMatches,
  normalizeJournalText,
  splitTranscriptSentences,
} from './textMatch';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'was', 'were', 'are', 'but', 'not', 'you',
  'your', 'from', 'have', 'has', 'had', 'about', 'into', 'just', 'like', 'been', 'will',
  'would', 'could', 'should', 'they', 'them', 'their', 'there', 'here', 'when', 'what',
  'which', 'while', 'where', 'also', 'some', 'more', 'most', 'very', 'really', 'quite',
  'still', 'even', 'only', 'after', 'before', 'then', 'than', 'again', 'back', 'down',
  'over', 'under', 'much', 'many', 'little', 'lot', 'lots', 'kind', 'sort', 'bit',
  'today', 'tonight', 'yesterday', 'tomorrow', 'morning', 'afternoon', 'evening', 'night',
  'day', 'days', 'week', 'month', 'year', 'time', 'times', 'thing', 'things', 'stuff',
  'felt', 'feel', 'feeling', 'feels', 'think', 'thought', 'thoughts', 'know', 'knew',
  'made', 'make', 'making', 'got', 'get', 'getting', 'went', 'going', 'gone', 'came',
  'come', 'coming', 'took', 'take', 'taking', 'said', 'say', 'saying', 'told', 'tell',
  'want', 'wanted', 'need', 'needed', 'tried', 'try', 'trying', 'kept', 'keep', 'started',
  'start', 'pretty', 'around', 'actually', 'maybe', 'almost', 'already', 'always',
  'never', 'usually', 'something', 'anything', 'nothing', 'everything', 'someone',
  'everyone', 'myself', 'himself', 'herself', 'ourselves', 'being', 'doing', 'done',
  'did', 'does', 'dont', "don't", 'didnt', "didn't", 'cant', "can't", 'wont', "won't",
  'thats', "that's", 'its', "it's", 'im', "i'm", 'ive', "i've", 'ill', "i'll", 'id',
  "i'd", 'youre', "you're", 'were', "we're", 'because', 'though', 'although', 'through',
  'since', 'until', 'during', 'between', 'without', 'within', 'along', 'across', 'toward',
  'towards', 'might', 'must', 'seem', 'seemed', 'seems', 'look', 'looked', 'looking',
  'hour', 'hours', 'minute', 'minutes', 'half', 'early', 'late', 'long', 'short',
  'good', 'better', 'best', 'well', 'fine', 'okay', 'sure', 'hard', 'easy', 'nice',
  'great', 'big', 'small', 'whole', 'right', 'left', 'first', 'last', 'next', 'other',
  'same', 'another', 'every', 'both', 'each', 'few', 'such', 'way', 'ways', 'once',
  'spent', 'spend', 'ended', 'end', 'helped', 'help', 'found', 'find', 'remember',
  'probably', 'finally', 'instead', 'especially', 'honestly', 'anyway', 'later', 'soon',
  // Hinglish & Hindi stop words
  'aur', 'hai', 'hain', 'tha', 'thi', 'the', 'mein', 'mai', 'main', 'par', 'pe', 'se',
  'ko', 'ki', 'ka', 'ke', 'nhi', 'nahi', 'nahin', 'bahut', 'bohot', 'aaj', 'kal', 'abhi',
  'phir', 'fir', 'toh', 'bhi', 'kuch', 'ek', 'liye', 'saath', 'sath', 'raha', 'rahi',
  'rahe', 'hua', 'hui', 'hue', 'gaya', 'gayi', 'gaye', 'kya', 'kyunki', 'agar', 'lekin',
  'magar', 'mere', 'meri', 'mera', 'hum', 'tum', 'aap', 'woh', 'wo', 'yeh', 'ye', 'iss',
  'uss', 'kar', 'karke', 'karna', 'karni', 'hoon', 'hun', 'ho', 'hota', 'hoti', 'baad',
  'pehle', 'wala', 'wali', 'wale', 'sab', 'thoda', 'thodi', 'zyada', 'jyada',
  'है', 'हैं', 'था', 'थी', 'थे', 'में', 'पर', 'से', 'को', 'की', 'का', 'के', 'और', 'नहीं',
  'बहुत', 'आज', 'कल', 'अभी', 'फिर', 'तो', 'भी', 'कुछ', 'एक', 'लिए', 'साथ', 'रहा', 'रही',
  'रहे', 'हुआ', 'हुई', 'हुए', 'गया', 'गई', 'गए', 'क्या', 'क्योंकि', 'अगर', 'लेकिन', 'मैं',
  'मेरा', 'मेरी', 'मेरे', 'हम', 'ये', 'वो', 'इस', 'उस', 'ने', 'ही', 'कर', 'करके', 'हो',
  'हूँ', 'हूं', 'बाद', 'पहले', 'सब', 'थोड़ा', 'ज़्यादा', 'ज्यादा', 'वाला', 'वाली',
]);

/** Semantic topic buckets so recurring themes group cleanly and read like human tags. */
const TOPIC_LEXICON: Array<{ label: string; words: string[] }> = [
  { label: 'Work & projects', words: ['work', 'project', 'design', 'client', 'meeting', 'meetings', 'deadline', 'launch', 'shipped', 'team', 'review', 'presentation', 'sprint', 'code', 'deck', 'prototype', 'office', 'release', 'product', 'kaam', 'naukri', 'boss', 'काम', 'ऑफिस', 'दफ़्तर', 'मीटिंग', 'प्रोजेक्ट', 'नौकरी'] },
  { label: 'Family & home', words: ['mom', 'dad', 'parents', 'sister', 'brother', 'family', 'home', 'kitchen', 'apartment', 'room', 'cooked', 'cooking', 'dinner', 'soup', 'recipe', 'laundry', 'plants', 'porch', 'balcony', 'house', 'ghar', 'mummy', 'papa', 'maa', 'parivaar', 'khana', 'chai', 'roti', 'घर', 'मम्मी', 'पापा', 'माँ', 'परिवार', 'खाना', 'रसोई', 'सफ़ाई'] },
  { label: 'Friends & conversation', words: ['friend', 'friends', 'arjun', 'maya', 'rohan', 'claire', 'sam', 'elena', 'priya', 'coffee', 'brunch', 'talk', 'talked', 'call', 'called', 'laughed', 'visited', 'catch up', 'birthday', 'party', 'dost', 'doston', 'yaar', 'baat hui', 'baat ki', 'दोस्त', 'दोस्तों', 'यार', 'बात हुई', 'बात की'] },
  { label: 'Movement & outdoors', words: ['walk', 'walked', 'walking', 'run', 'ran', 'running', 'park', 'lake', 'trail', 'hike', 'bike', 'cycling', 'swim', 'stretch', 'gym', 'workout', 'outside', 'sunlight', 'breeze', 'weather', 'kasrat', 'yoga', 'baarish', 'वॉक', 'जिम', 'योग', 'कसरत', 'टहलना', 'बारिश'] },
  { label: 'Sleep & energy', words: ['sleep', 'slept', 'nap', 'rest', 'rested', 'energy', 'tired', 'exhausted', 'fatigue', 'awake', 'insomnia', 'early', 'alarm', 'quiet morning', 'recharge', 'slow down', 'neend', 'soya', 'soyi', 'thakan', 'aaram', 'sehat', 'नींद', 'सोया', 'सोई', 'थकान', 'आराम', 'सेहत'] },
  { label: 'Reading & learning', words: ['book', 'books', 'read', 'reading', 'essay', 'podcast', 'chapter', 'notes', 'notebook', 'guitar', 'music', 'piano', 'album', 'movie', 'film', 'gallery', 'museum', 'sketch', 'learned', 'kitaab', 'kitab', 'padhai', 'padha', 'gaana', 'seekha', 'किताब', 'पढ़ा', 'पढ़ाई', 'गाना', 'संगीत', 'फिल्म', 'फ़िल्म'] },
  { label: 'Travel & weekends', words: ['trip', 'train', 'flight', 'drive', 'drove', 'weekend', 'hills', 'coast', 'city', 'station', 'market', 'bakery', 'bag', 'packed', 'hotel', 'cabin', 'road', 'ghoomne', 'ghumne', 'safar', 'chhutti', 'bazaar', 'सफ़र', 'सफर', 'घूमने', 'छुट्टी', 'बाज़ार', 'ट्रेन'] },
  { label: 'Routine & stillness', words: ['routine', 'habit', 'tea', 'coffee', 'silence', 'still', 'journal', 'ritual', 'reset', 'desk', 'clean', 'cleaned', 'organized', 'unplugged', 'offline', 'phone', 'screen', 'chai', 'shanti', 'sukun', 'sukoon', 'dhyan', 'चाय', 'शांति', 'सुकून', 'ध्यान'] },
  { label: 'Planning & direction', words: ['plan', 'plans', 'next year', 'decision', 'goal', 'goals', 'budget', 'money', 'saving', 'move', 'apartment', 'future', 'focus', 'priority', 'priorities', 'boundary', 'boundaries', 'simplify', 'paise', 'paisa', 'kharcha', 'bachat', 'faisla', 'पैसे', 'खर्च', 'बचत', 'बजट', 'योजना', 'फ़ैसला'] },
];

const SALIENCE_MARKERS = [
  'realized', 'finally', 'first time', 'proud', 'decided', 'finished', 'shipped',
  'launched', 'grateful', 'laughed', 'best part', 'favorite', 'turning point',
  'changed', 'remember', 'promise', 'honest', 'breakthrough', 'surprised',
  'relief', 'relieved', 'stopped worrying', 'said yes', 'said no', 'let go',
  'stood out', 'worth it', 'learned', 'quietly', 'milestone', 'clicked',
];

export const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
export const splitSentences = (text: string) => splitTranscriptSentences(text, 20);

const topicHits = (norm: string, words: string[]) =>
  words.reduce((h, w) => { const m = countTermMatches(norm, w, 4); return h + (m > 0 ? (w.includes(' ') ? m * 2 : m) : 0); }, 0);

const dominantOf = (moods: MoodKey[]): MoodKey => {
  const tally = new Map<MoodKey, number>();
  moods.forEach((m) => tally.set(m, (tally.get(m) ?? 0) + 1));
  return Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'reflective';
};

export function extractEntryThemes(transcript: string): string[] {
  const norm = normalizeJournalText(transcript);
  if (!norm.trim()) return [];
  return TOPIC_LEXICON.map((t) => ({ label: t.label, score: topicHits(norm, t.words) }))
    .filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map((s) => s.label);
}

function scoreSentenceSalience(sentence: string, mood: MoodKey): { score: number; reason: string } {
  const lower = sentence.toLowerCase();
  let score = 0, reason = 'Notable reflection';
  for (const m of SALIENCE_MARKERS) {
    if (!lower.includes(m)) continue;
    score += 2.6;
    if (['shipped', 'launched', 'finished', 'decided', 'milestone', 'first time'].includes(m)) reason = 'Milestone moment';
    else if (['realized', 'learned', 'honest', 'changed', 'turning point'].includes(m)) reason = 'Personal insight';
    else if (['grateful', 'laughed', 'favorite', 'best part', 'worth it'].includes(m)) reason = 'Warm highlight';
  }
  for (const kw of MOODS[mood].keywords.slice(0, 12)) if (lower.includes(kw)) score += 0.9;
  const words = countWords(sentence);
  score += words >= 10 && words <= 34 ? 1.5 : words > 34 ? 0.6 : 0;
  if (/\b(i realized|i noticed|i decided|i felt|i finally|we spent|the best)\b/.test(lower)) score += 1.2;
  return { score, reason };
}

export function pickEntryHighlight(transcript: string, mood: MoodKey): string {
  const s = splitSentences(transcript);
  if (!s.length) return transcript.trim().slice(0, 180);
  return s.map((t) => ({ t, score: scoreSentenceSalience(t, mood).score })).sort((a, b) => b.score - a.score)[0].t;
}

export function analyzeTranscript(transcript: string, existingMood?: MoodKey, moodOverride?: boolean, existingCategory?: CategoryKey, categoryOverride?: boolean) {
  const mood = moodOverride && existingMood ? existingMood : inferMoodFromText(transcript);
  const cat = categorizeTranscript(transcript, existingCategory, categoryOverride);
  return { wordCount: countWords(transcript), mood, themes: extractEntryThemes(transcript), highlight: pickEntryHighlight(transcript, mood), ...cat };
}

function buildRecapCategoryBreakdown(entries: JournalEntry[]): RecapCategoryItem[] {
  if (!entries.length) return [];
  const tally = new Map(CATEGORY_ORDER.map((k) => [k, { dates: new Set<string>(), momentCount: 0, weight: 0, moods: [] as MoodKey[] }]));
  for (const e of entries) {
    const fallback = !e.categoryBreakdown?.length || !e.categorizedMoments?.length ? categorizeTranscript(e.transcript, e.primaryCategory, e.categoryOverride) : null;
    for (const item of e.categoryBreakdown?.length ? e.categoryBreakdown : fallback!.categoryBreakdown) {
      const b = tally.get(item.category);
      if (b) { b.dates.add(e.date); b.weight += item.share; b.moods.push(e.mood); }
    }
    for (const m of e.categorizedMoments?.length ? e.categorizedMoments : fallback!.categorizedMoments) {
      const b = tally.get(m.category);
      if (b) b.momentCount++;
    }
  }
  const active = CATEGORY_ORDER.map((category) => {
    const b = tally.get(category)!;
    return { category, entryCount: b.dates.size, momentCount: b.momentCount, weight: b.weight, dominantMood: dominantOf(b.moods) };
  }).filter((i) => i.entryCount > 0).sort((a, b) => b.weight - a.weight || b.entryCount - a.entryCount);
  const totalW = active.reduce((s, i) => s + i.weight, 0) || 1;
  const maxW = Math.max(...active.map((i) => i.weight), 1);
  return active.map((i) => ({ category: i.category, entryCount: i.entryCount, momentCount: i.momentCount, percent: Math.round((i.weight / totalW) * 100), share: i.weight / maxW, dominantMood: i.dominantMood }));
}

function buildUpcomingPlans(entries: JournalEntry[], maxCount: number): RecapPlanItem[] {
  const plans: RecapPlanItem[] = [];
  for (const e of [...entries].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    const moments = e.categorizedMoments ?? categorizeTranscript(e.transcript, e.primaryCategory, e.categoryOverride).categorizedMoments;
    for (const m of moments) {
      if (m.kind === 'plan' && plans.push({ date: e.date, category: m.category, text: m.text }) >= maxCount) return plans;
    }
  }
  return plans;
}

function buildRecurringThemes(entries: JournalEntry[]): ThemeItem[] {
  const topics = new Map<string, { count: number; dates: Set<string>; moods: MoodKey[] }>();
  const bump = (label: string, date: string, mood: MoodKey, delta = 1) => {
    const c = topics.get(label) ?? { count: 0, dates: new Set<string>(), moods: [] };
    c.count += delta; c.dates.add(date); c.moods.push(mood); topics.set(label, c);
  };
  for (const e of entries) {
    const norm = normalizeJournalText(e.transcript);
    for (const t of TOPIC_LEXICON) {
      const hits = topicHits(norm, t.words);
      if (hits > 0) bump(t.label, e.date, e.mood, hits);
    }
  }
  if (topics.size < 3) {
    const words = new Map<string, { count: number; dates: Set<string>; moods: MoodKey[] }>();
    for (const e of entries) {
      const seen = new Set<string>();
      for (const tok of e.transcript.toLowerCase().replace(/[^\p{L}\p{M}\s'-]/gu, ' ').split(/\s+/)) {
        if (tok.length < 3 || STOP_WORDS.has(tok) || seen.has(tok)) continue;
        seen.add(tok);
        const c = words.get(tok) ?? { count: 0, dates: new Set<string>(), moods: [] };
        c.count++; c.dates.add(e.date); c.moods.push(e.mood); words.set(tok, c);
      }
    }
    for (const [w, info] of words) {
      const lbl = w.charAt(0).toUpperCase() + w.slice(1);
      if ((info.dates.size >= 2 || entries.length <= 2) && !topics.has(lbl)) topics.set(lbl, info);
    }
  }
  const ranked = Array.from(topics.entries()).map(([label, d]) => ({
    label, count: d.dates.size, mentionScore: d.count, entryDates: Array.from(d.dates).sort().reverse(), dominantMood: dominantOf(d.moods),
  })).sort((a, b) => b.count - a.count || b.mentionScore - a.mentionScore).slice(0, 6);
  const maxC = Math.max(...ranked.map((r) => r.count), 1);
  return ranked.map(({ mentionScore: _, ...r }) => ({ ...r, share: r.count / maxC }));
}

function buildKeyMoments(entries: JournalEntry[], maxCount: number): KeyMoment[] {
  return entries.flatMap((e) => {
    const s = splitSentences(e.transcript);
    if (!s.length) return [];
    const best = s.map((excerpt) => ({ excerpt, ...scoreSentenceSalience(excerpt, e.mood) })).sort((a, b) => b.score - a.score)[0];
    return [{ date: e.date, excerpt: best.excerpt, mood: e.mood, reason: best.reason, score: best.score + Math.min(e.wordCount / 80, 1.2) }];
  }).sort((a, b) => b.score - a.score).slice(0, maxCount).map(({ score: _, ...m }) => m);
}

function buildMoodBreakdown(entries: JournalEntry[]): MoodBreakdownItem[] {
  if (!entries.length) return [];
  const counts = new Map<MoodKey, number>();
  entries.forEach((e) => counts.set(e.mood, (counts.get(e.mood) ?? 0) + 1));
  return MOOD_ORDER.map((mood) => ({ mood, count: counts.get(mood) ?? 0, percent: Math.round(((counts.get(mood) ?? 0) / entries.length) * 100) }))
    .filter((i) => i.count > 0).sort((a, b) => b.count - a.count);
}

function buildMoodTimeline(entries: JournalEntry[], scope: RecapScope, periodKey: string): MoodPoint[] {
  if (scope === 'month') {
    return [...entries].sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => ({
      key: e.date, label: String(Number(e.date.slice(8, 10))), fullLabel: formatShortDate(e.date),
      valence: MOODS[e.mood].valence, mood: e.mood, entryCount: 1, dateToOpen: e.date,
    }));
  }
  const year = Number(periodKey);
  return Array.from({ length: 12 }, (_, m): MoodPoint | null => {
    const mk = formatMonthKey(year, m);
    const slice = entries.filter((e) => e.date.startsWith(`${mk}-`));
    if (!slice.length) return null;
    const avg = slice.reduce((s, e) => s + MOODS[e.mood].valence, 0) / slice.length;
    return {
      key: mk, label: getShortMonthName(m), fullLabel: `${getFullMonthName(m)} ${year}`,
      valence: Number(avg.toFixed(2)), mood: buildMoodBreakdown(slice)[0]?.mood ?? 'reflective',
      entryCount: slice.length, dateToOpen: [...slice].sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.date,
    };
  }).filter((p): p is MoodPoint => p !== null);
}

function pickClosingPrompt(dominantMood: MoodKey | null, topTheme: string | null): string {
  if (!dominantMood) return 'Record your first voice note on Today to unlock summaries.';
  const theme = topTheme ? topTheme.toLowerCase().replace(/&/g, 'and') : 'the days ahead';
  const prompts: Record<MoodKey, string> = {
    stressed: `What could you set down gently around ${theme} in the next chapter?`,
    low: 'Which quiet habit brought even a small bit of steadiness when energy ran low?',
    energized: `Where does this momentum around ${theme} deserve to go next, and where should you pace yourself?`,
    grateful: 'Who or what from this stretch do you want to keep closer as the calendar turns?',
    grounded: `Which small habit around ${theme} felt easiest to protect?`,
    reflective: `Looking back at the threads around ${theme}, what changed quietly without you forcing it?`,
  };
  return prompts[dominantMood];
}

export function generateLocalRecap(allEntries: JournalEntry[], scope: RecapScope, periodKey: string): RecapSummary {
  const entries = allEntries.filter((e) => e.date.startsWith(`${periodKey}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const title = scope === 'month' ? formatMonthTitle(parseMonthKey(periodKey).year, parseMonthKey(periodKey).monthIndex) : periodKey;
  const totalDaysInPeriod = scope === 'month' ? getDaysInMonth(parseMonthKey(periodKey).year, parseMonthKey(periodKey).monthIndex) : getDaysInYear(Number(periodKey));
  const prevKey = scope === 'month' ? getPreviousMonthKey(periodKey) : String(Number(periodKey) - 1);
  const prevCount = allEntries.filter((e) => e.date.startsWith(`${prevKey}-`)).length;
  const deltaEntries = prevCount > 0 ? entries.length - prevCount : null;
  const deltaLabel = deltaEntries === null ? null : deltaEntries === 0 ? `Same as ${scope === 'month' ? 'last month' : prevKey}` : `${deltaEntries > 0 ? '+' : ''}${deltaEntries} vs ${scope === 'month' ? 'last month' : prevKey}`;

  if (!entries.length) {
    return {
      id: `${scope}:${periodKey}`, scope, periodKey, title, generatedAt: Date.now(), source: 'local',
      entryCount: 0, totalDaysInPeriod, totalDurationSec: 0, totalWords: 0, avgDurationSec: 0, longestStreak: 0,
      activeWeekday: '—', dominantMood: null, deltaEntries, deltaLabel,
      headline: `No voice notes recorded in ${title}`,
      narrative: [`Once you capture entries during ${title}, this recap will highlight the emotional arc, key spoken moments, and recurring themes drawn straight from your transcripts.`],
      moodBreakdown: [], moodTimeline: [], keyMoments: [], themes: [], categoryBreakdown: [], upcomingPlans: [],
      closingPrompt: pickClosingPrompt(null, null),
    };
  }

  const totalDurationSec = entries.reduce((s, e) => s + e.duration, 0);
  const totalWords = entries.reduce((s, e) => s + e.wordCount, 0);
  const longestStreak = computeLongestStreak(entries.map((e) => e.date));
  const wdCounts = new Map<string, number>();
  entries.forEach((e) => wdCounts.set(formatWeekday(e.date), (wdCounts.get(formatWeekday(e.date)) ?? 0) + 1));
  const activeWeekday = Array.from(wdCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';

  const moodBreakdown = buildMoodBreakdown(entries);
  const dominantMood = moodBreakdown[0]?.mood ?? 'reflective';
  const secondaryLabel = moodBreakdown[1] ? MOODS[moodBreakdown[1].mood].label.toLowerCase() : null;
  const themes = buildRecurringThemes(entries);
  const topThemes = themes.slice(0, 3).map((t) => t.label.toLowerCase().replace(/&/g, 'and'));
  const domLabel = MOODS[dominantMood].label.toLowerCase();

  const mid = Math.ceil(entries.length / 2);
  const shift = entries.slice(mid).reduce((s, e) => s + MOODS[e.mood].valence, 0) / Math.max(1, entries.length - mid) -
    entries.slice(0, mid).reduce((s, e) => s + MOODS[e.mood].valence, 0) / Math.max(1, mid);
  const arcSentence = entries.length >= 4 && shift > 0.45
    ? 'The period opened heavier and gradually steadied, ending on a lighter, clearer register.'
    : entries.length >= 4 && shift < -0.45
      ? 'Energy started high and tapered toward a quieter, more inward stretch near the close.'
      : 'The tone stayed fairly steady from start to finish.';

  const headline = scope === 'month'
    ? (secondaryLabel ? `A mostly ${domLabel} month with threads of ${secondaryLabel}` : `A ${domLabel} stretch across ${entries.length} ${entries.length === 1 ? 'note' : 'notes'}`)
    : (topThemes[0] ? `${title} leaned ${domLabel}, anchored by ${topThemes[0]}` : `${title} in ${entries.length} recorded days`);
  const themeLine = !topThemes.length
    ? 'Most reflections stayed focused on the immediate rhythm of daily life.'
    : topThemes.length === 1
      ? `One subject surfaced repeatedly across your recordings: ${topThemes[0]}.`
      : `Your voice returned most often to ${topThemes.slice(0, -1).join(', ')} and ${topThemes[topThemes.length - 1]}.`;

  return {
    id: `${scope}:${periodKey}`, scope, periodKey, title, generatedAt: Date.now(), source: 'local',
    entryCount: entries.length, totalDaysInPeriod, totalDurationSec, totalWords, avgDurationSec: totalDurationSec / entries.length,
    longestStreak, activeWeekday, dominantMood, deltaEntries, deltaLabel, headline,
    narrative: [
      `You recorded ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} across ${title}, totaling ${formatDurationHuman(totalDurationSec)} and ${totalWords.toLocaleString()} spoken words. Notes were most likely to land on ${activeWeekday}s, with a longest run of ${longestStreak} consecutive ${longestStreak === 1 ? 'day' : 'days'}.`,
      `${MOODS[dominantMood].label} was the most common tone (${moodBreakdown[0]?.percent ?? 0}% of entries)${secondaryLabel ? `, followed by ${secondaryLabel} (${moodBreakdown[1]?.percent ?? 0}%)` : ''}. ${arcSentence} ${themeLine}`,
    ],
    moodBreakdown, moodTimeline: buildMoodTimeline(entries, scope, periodKey),
    keyMoments: buildKeyMoments(entries, scope === 'year' ? 6 : 4), themes,
    categoryBreakdown: buildRecapCategoryBreakdown(entries),
    upcomingPlans: buildUpcomingPlans(entries, scope === 'year' ? 6 : 4),
    closingPrompt: pickClosingPrompt(dominantMood, themes[0]?.label ?? null),
  };
}
