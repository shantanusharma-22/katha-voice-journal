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

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function splitSentences(text: string): string[] {
  return splitTranscriptSentences(text, 20);
}

/** Extracts 1–3 concise theme labels for an individual entry. */
export function extractEntryThemes(transcript: string): string[] {
  const normalized = normalizeJournalText(transcript);
  if (!normalized.trim()) return [];

  const scored: Array<{ label: string; score: number }> = [];
  for (const topic of TOPIC_LEXICON) {
    let hits = 0;
    for (const w of topic.words) {
      const m = countTermMatches(normalized, w, 4);
      if (m > 0) hits += w.includes(' ') ? m * 2 : m;
    }
    if (hits > 0) {
      scored.push({ label: topic.label, score: hits });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((s) => s.label);
}

function scoreSentenceSalience(sentence: string, mood: MoodKey): { score: number; reason: string } {
  const lower = sentence.toLowerCase();
  let score = 0;
  let reason = 'Notable reflection';

  for (const marker of SALIENCE_MARKERS) {
    if (lower.includes(marker)) {
      score += 2.6;
      if (['shipped', 'launched', 'finished', 'decided', 'milestone', 'first time'].includes(marker)) {
        reason = 'Milestone moment';
      } else if (['realized', 'learned', 'honest', 'changed', 'turning point'].includes(marker)) {
        reason = 'Personal insight';
      } else if (['grateful', 'laughed', 'favorite', 'best part', 'worth it'].includes(marker)) {
        reason = 'Warm highlight';
      }
    }
  }

  for (const kw of MOODS[mood].keywords.slice(0, 12)) {
    if (lower.includes(kw)) score += 0.9;
  }

  const words = countWords(sentence);
  if (words >= 10 && words <= 34) score += 1.5;
  else if (words > 34) score += 0.6;

  // Mild preference for first-person reflective phrasing
  if (/\b(i realized|i noticed|i decided|i felt|i finally|we spent|the best)\b/.test(lower)) {
    score += 1.2;
  }

  return { score, reason };
}

export function pickEntryHighlight(transcript: string, mood: MoodKey): string {
  const sentences = splitSentences(transcript);
  if (sentences.length === 0) return transcript.trim().slice(0, 180);
  let best = sentences[0];
  let bestScore = -1;
  for (const s of sentences) {
    const { score } = scoreSentenceSalience(s, mood);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

export function analyzeTranscript(
  transcript: string,
  existingMood?: MoodKey,
  moodOverride?: boolean,
  existingCategory?: CategoryKey,
  categoryOverride?: boolean,
): {
  wordCount: number;
  mood: MoodKey;
  themes: string[];
  highlight: string;
  primaryCategory: CategoryKey;
  categoryBreakdown: ReturnType<typeof categorizeTranscript>['categoryBreakdown'];
  categorizedMoments: ReturnType<typeof categorizeTranscript>['categorizedMoments'];
} {
  const wordCount = countWords(transcript);
  const mood = moodOverride && existingMood ? existingMood : inferMoodFromText(transcript);
  const themes = extractEntryThemes(transcript);
  const highlight = pickEntryHighlight(transcript, mood);
  const catResult = categorizeTranscript(transcript, existingCategory, categoryOverride);
  return {
    wordCount,
    mood,
    themes,
    highlight,
    primaryCategory: catResult.primaryCategory,
    categoryBreakdown: catResult.categoryBreakdown,
    categorizedMoments: catResult.categorizedMoments,
  };
}

function buildRecapCategoryBreakdown(entries: JournalEntry[]): RecapCategoryItem[] {
  if (entries.length === 0) return [];
  const tally = new Map<
    CategoryKey,
    { entryDates: Set<string>; momentCount: number; weight: number; moods: MoodKey[] }
  >();

  for (const key of CATEGORY_ORDER) {
    tally.set(key, { entryDates: new Set(), momentCount: 0, weight: 0, moods: [] });
  }

  for (const entry of entries) {
    const breakdown =
      entry.categoryBreakdown && entry.categoryBreakdown.length > 0
        ? entry.categoryBreakdown
        : categorizeTranscript(entry.transcript, entry.primaryCategory, entry.categoryOverride)
            .categoryBreakdown;
    const moments =
      entry.categorizedMoments && entry.categorizedMoments.length > 0
        ? entry.categorizedMoments
        : categorizeTranscript(entry.transcript, entry.primaryCategory, entry.categoryOverride)
            .categorizedMoments;

    for (const item of breakdown) {
      const bucket = tally.get(item.category);
      if (!bucket) continue;
      bucket.entryDates.add(entry.date);
      bucket.weight += item.share;
      bucket.moods.push(entry.mood);
    }
    for (const m of moments) {
      const bucket = tally.get(m.category);
      if (bucket) bucket.momentCount += 1;
    }
  }

  const active = CATEGORY_ORDER.map((category) => {
    const bucket = tally.get(category)!;
    const moodCount = new Map<MoodKey, number>();
    for (const m of bucket.moods) moodCount.set(m, (moodCount.get(m) ?? 0) + 1);
    let dominantMood: MoodKey = 'reflective';
    let best = -1;
    for (const [m, c] of moodCount.entries()) {
      if (c > best) {
        best = c;
        dominantMood = m;
      }
    }
    return {
      category,
      entryCount: bucket.entryDates.size,
      momentCount: bucket.momentCount,
      weight: bucket.weight,
      dominantMood,
    };
  })
    .filter((item) => item.entryCount > 0)
    .sort((a, b) => b.weight - a.weight || b.entryCount - a.entryCount);

  const totalWeight = active.reduce((sum, item) => sum + item.weight, 0) || 1;
  const maxWeight = Math.max(...active.map((i) => i.weight), 1);

  return active.map((item) => ({
    category: item.category,
    entryCount: item.entryCount,
    momentCount: item.momentCount,
    percent: Math.round((item.weight / totalWeight) * 100),
    share: item.weight / maxWeight,
    dominantMood: item.dominantMood,
  }));
}

function buildUpcomingPlans(entries: JournalEntry[], maxCount: number): RecapPlanItem[] {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? 1 : -1));
  const plans: RecapPlanItem[] = [];
  for (const entry of sorted) {
    const moments =
      entry.categorizedMoments ??
      categorizeTranscript(entry.transcript, entry.primaryCategory, entry.categoryOverride)
        .categorizedMoments;
    for (const m of moments) {
      if (m.kind === 'plan') {
        plans.push({ date: entry.date, category: m.category, text: m.text });
        if (plans.length >= maxCount) return plans;
      }
    }
  }
  return plans;
}

/** Collects recurring themes combining curated semantic buckets and notable raw keywords. */
function buildRecurringThemes(entries: JournalEntry[]): ThemeItem[] {
  const topicCounts = new Map<string, { count: number; dates: Set<string>; moods: MoodKey[] }>();

  for (const entry of entries) {
    const normalized = normalizeJournalText(entry.transcript);
    for (const topic of TOPIC_LEXICON) {
      let hits = 0;
      for (const w of topic.words) {
        const m = countTermMatches(normalized, w, 4);
        if (m > 0) hits += w.includes(' ') ? m * 2 : m;
      }
      if (hits > 0) {
        const cur = topicCounts.get(topic.label) ?? { count: 0, dates: new Set<string>(), moods: [] };
        cur.count += hits;
        cur.dates.add(entry.date);
        cur.moods.push(entry.mood);
        topicCounts.set(topic.label, cur);
      }
    }
  }

  // Fallback to frequent content nouns/words when entries are sparse or outside lexicon
  if (topicCounts.size < 3) {
    const wordMap = new Map<string, { count: number; dates: Set<string>; moods: MoodKey[] }>();
    for (const entry of entries) {
      const tokens = entry.transcript
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\s'-]/gu, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
      const seenInEntry = new Set<string>();
      for (const token of tokens) {
        if (seenInEntry.has(token)) continue;
        seenInEntry.add(token);
        const cur = wordMap.get(token) ?? { count: 0, dates: new Set<string>(), moods: [] };
        cur.count += 1;
        cur.dates.add(entry.date);
        cur.moods.push(entry.mood);
        wordMap.set(token, cur);
      }
    }
    for (const [word, info] of wordMap.entries()) {
      if (info.dates.size >= 2 || entries.length <= 2) {
        const label = word.charAt(0).toUpperCase() + word.slice(1);
        if (!topicCounts.has(label)) {
          topicCounts.set(label, info);
        }
      }
    }
  }

  const ranked = Array.from(topicCounts.entries())
    .map(([label, data]) => {
      const moodTallies = new Map<MoodKey, number>();
      for (const m of data.moods) {
        moodTallies.set(m, (moodTallies.get(m) ?? 0) + 1);
      }
      let dominantMood: MoodKey = 'reflective';
      let maxM = -1;
      for (const [m, c] of moodTallies.entries()) {
        if (c > maxM) {
          maxM = c;
          dominantMood = m;
        }
      }
      return {
        label,
        count: data.dates.size,
        mentionScore: data.count,
        entryDates: Array.from(data.dates).sort().reverse(),
        dominantMood,
      };
    })
    .sort((a, b) => b.count - a.count || b.mentionScore - a.mentionScore)
    .slice(0, 6);

  const maxCount = Math.max(...ranked.map((r) => r.count), 1);
  return ranked.map(({ label, count, entryDates, dominantMood }) => ({
    label,
    count,
    entryDates,
    dominantMood,
    share: count / maxCount,
  }));
}

function buildKeyMoments(entries: JournalEntry[], maxCount: number): KeyMoment[] {
  const candidates: Array<KeyMoment & { score: number }> = [];
  for (const entry of entries) {
    const sentences = splitSentences(entry.transcript);
    if (sentences.length === 0) continue;
    let bestSentence = sentences[0];
    let bestInfo = scoreSentenceSalience(sentences[0], entry.mood);
    for (const s of sentences.slice(1)) {
      const info = scoreSentenceSalience(s, entry.mood);
      if (info.score > bestInfo.score) {
        bestInfo = info;
        bestSentence = s;
      }
    }
    candidates.push({
      date: entry.date,
      excerpt: bestSentence,
      mood: entry.mood,
      reason: bestInfo.reason,
      score: bestInfo.score + Math.min(entry.wordCount / 80, 1.2),
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxCount).map(({ date, excerpt, mood, reason }) => ({
    date,
    excerpt,
    mood,
    reason,
  }));
}

function buildMoodBreakdown(entries: JournalEntry[]): MoodBreakdownItem[] {
  if (entries.length === 0) return [];
  const counts = new Map<MoodKey, number>();
  for (const entry of entries) {
    counts.set(entry.mood, (counts.get(entry.mood) ?? 0) + 1);
  }
  return MOOD_ORDER.map((mood) => {
    const count = counts.get(mood) ?? 0;
    return {
      mood,
      count,
      percent: Math.round((count / entries.length) * 100),
    };
  })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
}

function buildMoodTimeline(
  entries: JournalEntry[],
  scope: RecapScope,
  periodKey: string,
): MoodPoint[] {
  if (scope === 'month') {
    const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
    return sorted.map((entry) => ({
      key: entry.date,
      label: String(Number(entry.date.slice(8, 10))),
      fullLabel: formatShortDate(entry.date),
      valence: MOODS[entry.mood].valence,
      mood: entry.mood,
      entryCount: 1,
      dateToOpen: entry.date,
    }));
  }

  // Year scope: aggregate per month that has entries (show all 12 months with data)
  const year = Number(periodKey);
  const points: MoodPoint[] = [];
  for (let m = 0; m < 12; m++) {
    const mk = formatMonthKey(year, m);
    const slice = entries.filter((e) => e.date.startsWith(`${mk}-`));
    if (slice.length === 0) continue;
    const avgValence =
      slice.reduce((sum, e) => sum + MOODS[e.mood].valence, 0) / slice.length;
    const breakdown = buildMoodBreakdown(slice);
    const dominantMood = breakdown[0]?.mood ?? 'reflective';
    points.push({
      key: mk,
      label: getShortMonthName(m),
      fullLabel: `${getFullMonthName(m)} ${year}`,
      valence: Number(avgValence.toFixed(2)),
      mood: dominantMood,
      entryCount: slice.length,
      dateToOpen: slice.sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.date,
    });
  }
  return points;
}

function pickClosingPrompt(dominantMood: MoodKey | null, topTheme: string | null): string {
  if (!dominantMood) return 'Record your first voice note on Today to unlock summaries.';
  const themePhrase = topTheme ? topTheme.toLowerCase().replace(/&/g, 'and') : 'the days ahead';
  switch (dominantMood) {
    case 'stressed':
      return `What could you set down gently around ${themePhrase} in the next chapter?`;
    case 'low':
      return `Which quiet habit brought even a small bit of steadiness when energy ran low?`;
    case 'energized':
      return `Where does this momentum around ${themePhrase} deserve to go next, and where should you pace yourself?`;
    case 'grateful':
      return `Who or what from this stretch do you want to keep closer as the calendar turns?`;
    case 'grounded':
      return `Which small habit around ${themePhrase} felt easiest to protect?`;
    case 'reflective':
    default:
      return `Looking back at the threads around ${themePhrase}, what changed quietly without you forcing it?`;
  }
}

export function generateLocalRecap(
  allEntries: JournalEntry[],
  scope: RecapScope,
  periodKey: string,
): RecapSummary {
  const entries = allEntries
    .filter((e) => (scope === 'month' ? e.date.startsWith(`${periodKey}-`) : e.date.startsWith(`${periodKey}-`)))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const title =
    scope === 'month'
      ? (() => {
          const { year, monthIndex } = parseMonthKey(periodKey);
          return formatMonthTitle(year, monthIndex);
        })()
      : periodKey;

  const totalDaysInPeriod =
    scope === 'month'
      ? (() => {
          const { year, monthIndex } = parseMonthKey(periodKey);
          return getDaysInMonth(year, monthIndex);
        })()
      : getDaysInYear(Number(periodKey));

  // Previous period comparison
  const prevKey =
    scope === 'month' ? getPreviousMonthKey(periodKey) : String(Number(periodKey) - 1);
  const prevCount = allEntries.filter((e) => e.date.startsWith(`${prevKey}-`)).length;
  const deltaEntries = prevCount > 0 ? entries.length - prevCount : null;
  const deltaLabel =
    deltaEntries === null
      ? null
      : deltaEntries === 0
        ? `Same as ${scope === 'month' ? 'last month' : prevKey}`
        : `${deltaEntries > 0 ? '+' : ''}${deltaEntries} vs ${scope === 'month' ? 'last month' : prevKey}`;

  if (entries.length === 0) {
    return {
      id: `${scope}:${periodKey}`,
      scope,
      periodKey,
      title,
      generatedAt: Date.now(),
      source: 'local',
      entryCount: 0,
      totalDaysInPeriod,
      totalDurationSec: 0,
      totalWords: 0,
      avgDurationSec: 0,
      longestStreak: 0,
      activeWeekday: '—',
      dominantMood: null,
      deltaEntries,
      deltaLabel,
      headline: `No voice notes recorded in ${title}`,
      narrative: [
        `Once you capture entries during ${title}, this recap will highlight the emotional arc, key spoken moments, and recurring themes drawn straight from your transcripts.`,
      ],
      moodBreakdown: [],
      moodTimeline: [],
      keyMoments: [],
      themes: [],
      categoryBreakdown: [],
      upcomingPlans: [],
      closingPrompt: pickClosingPrompt(null, null),
    };
  }

  const totalDurationSec = entries.reduce((sum, e) => sum + e.duration, 0);
  const totalWords = entries.reduce((sum, e) => sum + e.wordCount, 0);
  const avgDurationSec = totalDurationSec / entries.length;
  const longestStreak = computeLongestStreak(entries.map((e) => e.date));

  const weekdayCounts = new Map<string, number>();
  for (const e of entries) {
    const day = formatWeekday(e.date);
    weekdayCounts.set(day, (weekdayCounts.get(day) ?? 0) + 1);
  }
  const activeWeekday =
    Array.from(weekdayCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';

  const moodBreakdown = buildMoodBreakdown(entries);
  const dominantMood = moodBreakdown[0]?.mood ?? 'reflective';
  const secondaryMood = moodBreakdown[1]?.mood ?? null;
  const moodTimeline = buildMoodTimeline(entries, scope, periodKey);
  const themes = buildRecurringThemes(entries);
  const keyMoments = buildKeyMoments(entries, scope === 'year' ? 6 : 4);
  const categoryBreakdown = buildRecapCategoryBreakdown(entries);
  const upcomingPlans = buildUpcomingPlans(entries, scope === 'year' ? 6 : 4);

  const topThemes = themes.slice(0, 3).map((t) => t.label.toLowerCase().replace(/&/g, 'and'));
  const dominantLabel = MOODS[dominantMood].label.toLowerCase();
  const secondaryLabel = secondaryMood ? MOODS[secondaryMood].label.toLowerCase() : null;

  // Determine arc (early vs late valence)
  const mid = Math.ceil(entries.length / 2);
  const earlyAvg =
    entries.slice(0, mid).reduce((s, e) => s + MOODS[e.mood].valence, 0) / Math.max(1, mid);
  const lateAvg =
    entries.slice(mid).reduce((s, e) => s + MOODS[e.mood].valence, 0) /
    Math.max(1, entries.length - mid);
  const shift = lateAvg - earlyAvg;

  let arcSentence = `The tone stayed fairly steady from start to finish.`;
  if (entries.length >= 4 && shift > 0.45) {
    arcSentence = `The period opened heavier and gradually steadied, ending on a lighter, clearer register.`;
  } else if (entries.length >= 4 && shift < -0.45) {
    arcSentence = `Energy started high and tapered toward a quieter, more inward stretch near the close.`;
  }

  const headline =
    scope === 'month'
      ? secondaryLabel
        ? `A mostly ${dominantLabel} month with threads of ${secondaryLabel}`
        : `A ${dominantLabel} stretch across ${entries.length} ${entries.length === 1 ? 'note' : 'notes'}`
      : topThemes[0]
        ? `${title} leaned ${dominantLabel}, anchored by ${topThemes[0]}`
        : `${title} in ${entries.length} recorded days`;

  const themeLine =
    topThemes.length === 0
      ? `Most reflections stayed focused on the immediate rhythm of daily life.`
      : topThemes.length === 1
        ? `One subject surfaced repeatedly across your recordings: ${topThemes[0]}.`
        : `Your voice returned most often to ${topThemes.slice(0, -1).join(', ')} and ${topThemes[topThemes.length - 1]}.`;

  const p1 = `You recorded ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} across ${title}, totaling ${formatDurationHuman(totalDurationSec)} and ${totalWords.toLocaleString()} spoken words. Notes were most likely to land on ${activeWeekday}s, with a longest run of ${longestStreak} consecutive ${longestStreak === 1 ? 'day' : 'days'}.`;

  const p2 = `${MOODS[dominantMood].label} was the most common tone (${moodBreakdown[0]?.percent ?? 0}% of entries)${
    secondaryLabel ? `, followed by ${secondaryLabel} (${moodBreakdown[1]?.percent ?? 0}%)` : ''
  }. ${arcSentence} ${themeLine}`;

  return {
    id: `${scope}:${periodKey}`,
    scope,
    periodKey,
    title,
    generatedAt: Date.now(),
    source: 'local',
    entryCount: entries.length,
    totalDaysInPeriod,
    totalDurationSec,
    totalWords,
    avgDurationSec,
    longestStreak,
    activeWeekday,
    dominantMood,
    deltaEntries,
    deltaLabel,
    headline,
    narrative: [p1, p2],
    moodBreakdown,
    moodTimeline,
    keyMoments,
    themes,
    categoryBreakdown,
    upcomingPlans,
    closingPrompt: pickClosingPrompt(dominantMood, themes[0]?.label ?? null),
  };
}
