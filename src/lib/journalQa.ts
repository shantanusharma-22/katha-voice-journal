import type { CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from './categories';
import { formatDurationHuman, formatMediumDate } from './dateUtils';
import { extractPeopleMentions } from './entityTracker';
import { MOOD_ORDER, MOODS } from './moods';
import { countTermMatches, expandSearchToken, normalizeJournalText } from './textMatch';

export interface JournalQaCitation {
  date: string;
  mood: MoodKey;
  category: CategoryKey;
  excerpt: string;
}

export interface JournalQaResult {
  question: string;
  answer: string;
  citations: JournalQaCitation[];
}

function filterByTimePhrase(question: string, entries: JournalEntry[], todayKey: string): {
  subset: JournalEntry[];
  periodLabel: string | null;
} {
  const lower = question.toLowerCase();
  const [yStr, mStr] = todayKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;

  if (/\b(this month|is mahine)\b|इस महीने/.test(lower)) {
    const prefix = `${year}-${String(monthIdx + 1).padStart(2, '0')}-`;
    return {
      subset: entries.filter((e) => e.date.startsWith(prefix)),
      periodLabel: 'this month',
    };
  }
  if (/\b(last month|pichle mahine)\b|पिछले महीने/.test(lower)) {
    const prev = new Date(year, monthIdx - 1, 1, 12, 0, 0);
    const prefix = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-`;
    return {
      subset: entries.filter((e) => e.date.startsWith(prefix)),
      periodLabel: 'last month',
    };
  }
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const yr = yearMatch[1];
    return {
      subset: entries.filter((e) => e.date.startsWith(`${yr}-`)),
      periodLabel: `in ${yr}`,
    };
  }
  return { subset: entries, periodLabel: null };
}

function toCitation(entry: JournalEntry): JournalQaCitation {
  return {
    date: entry.date,
    mood: entry.mood,
    category: entry.primaryCategory ?? 'mind',
    excerpt: entry.highlight || entry.transcript.slice(0, 140),
  };
}

function withArticle(word: string): string {
  return /^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`;
}

/**
 * Local, deterministic, zero-hallucination "Ask my journal" engine supporting
 * English, Hinglish, and Hindi voice questions with clickable citations.
 */
export function askJournalLocally(
  question: string,
  allEntries: JournalEntry[],
  todayKey: string,
): JournalQaResult {
  const qClean = question.trim();
  if (!qClean) {
    return {
      question: qClean,
      answer: 'Ask a question by speaking or typing, like “When was I most stressed?” or “What did I talk about with Mom?”',
      citations: [],
    };
  }

  const { subset, periodLabel } = filterByTimePhrase(qClean, allEntries, todayKey);
  const pool = subset.length > 0 ? subset : allEntries;
  const qNorm = normalizeJournalText(qClean);
  const periodSuffix = periodLabel ? ` ${periodLabel}` : '';

  // 1. Mood-focused question ("When was I most stressed / grateful / happy / low?")
  const moodHints: Array<{ mood: MoodKey; terms: string[] }> = [
    { mood: 'stressed', terms: ['stressed', 'stress', 'tension', 'anxious', 'overwhelmed', 'pareshan', 'तनाव', 'परेशान'] },
    { mood: 'low', terms: ['low', 'sad', 'down', 'tired', 'udaas', 'heavy', 'उदास', 'अकेला'] },
    { mood: 'grateful', terms: ['grateful', 'happy', 'best', 'thankful', 'khush', 'khushi', 'खुश', 'शुक्रिया'] },
    { mood: 'energized', terms: ['energized', 'productive', 'motivated', 'proud', 'josh', 'जोश', 'बढ़िया'] },
    { mood: 'grounded', terms: ['calm', 'peaceful', 'grounded', 'steady', 'shant', 'sukun', 'sukoon', 'शांत', 'सुकून'] },
    { mood: 'reflective', terms: ['reflective', 'thinking', 'thoughtful', 'soch', 'सोच'] },
  ];

  const matchedMood = moodHints.find((h) => h.terms.some((t) => countTermMatches(qNorm, t, 1) > 0));
  if (matchedMood && /\b(when|which|how many|most|kab|kitni|kitne|kaunse)\b|कब|कितनी|कितने|कौन/u.test(qNorm)) {
    const hits = pool.filter((e) => e.mood === matchedMood.mood);
    if (hits.length === 0) {
      return {
        question: qClean,
        answer: `You have no ${MOODS[matchedMood.mood].label.toLowerCase()} entries logged${periodSuffix}.`,
        citations: [],
      };
    }
    const dates = hits.slice(0, 3).map((h) => formatMediumDate(h.date)).join(', ');
    return {
      question: qClean,
      answer: `Found ${hits.length} ${MOODS[matchedMood.mood].label.toLowerCase()} ${
        hits.length === 1 ? 'entry' : 'entries'
      }${periodSuffix}. Most recent: ${dates}.`,
      citations: hits.slice(0, 4).map(toCitation),
    };
  }

  // 2. Person question ("What did I talk about with Arjun / Mom / Claire?")
  const people = extractPeopleMentions(pool, 20);
  const matchedPerson = people.find(
    (p) =>
      countTermMatches(qNorm, p.name, 1) > 0 ||
      p.aliases.some((a) => countTermMatches(qNorm, a, 1) > 0),
  );
  if (matchedPerson) {
    const hits = pool.filter((e) => matchedPerson.entryDates.includes(e.date));
    const moodWord = MOODS[matchedPerson.dominantMood].label.toLowerCase();
    return {
      question: qClean,
      answer: `${matchedPerson.name} appears in ${hits.length} ${
        hits.length === 1 ? 'note' : 'notes'
      }${periodSuffix}, most often with ${withArticle(moodWord)} tone.`,
      citations: hits.slice(0, 4).map(toCitation),
    };
  }

  // 3. Summary / time / count questions ("How much did I record?")
  if (/\b(how many|total|how much|summary|stats|kitne|kitna)\b|कितने|कितना/u.test(qNorm)) {
    const totalSec = pool.reduce((s, e) => s + e.duration, 0);
    const totalWords = pool.reduce((s, e) => s + e.wordCount, 0);
    return {
      question: qClean,
      answer: `Across ${pool.length} ${pool.length === 1 ? 'entry' : 'entries'}${periodSuffix}, you recorded ${formatDurationHuman(
        totalSec,
      )} and ${totalWords.toLocaleString()} spoken words.`,
      citations: pool.slice(0, 3).map(toCitation),
    };
  }

  // 4. Category question ("How was my work / sleep / health / finances?")
  const matchedCat = CATEGORY_ORDER.find((c) => {
    const meta = CATEGORIES[c];
    return (
      countTermMatches(qNorm, meta.shortLabel, 1) > 0 ||
      meta.keywords.slice(0, 12).some((k) => countTermMatches(qNorm, k, 1) > 0)
    );
  });
  if (matchedCat) {
    const hits = pool.filter(
      (e) =>
        e.primaryCategory === matchedCat ||
        (e.categoryBreakdown ?? []).some((b) => b.category === matchedCat && b.share >= 20),
    );
    if (hits.length > 0) {
      const moodCounts = new Map<MoodKey, number>();
      for (const h of hits) moodCounts.set(h.mood, (moodCounts.get(h.mood) ?? 0) + 1);
      const topMood =
        Array.from(moodCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'reflective';
      return {
        question: qClean,
        answer: `${CATEGORIES[matchedCat].label} came up in ${hits.length} ${
          hits.length === 1 ? 'entry' : 'entries'
        }${periodSuffix}, leaning ${MOODS[topMood].label.toLowerCase()}.`,
        citations: hits.slice(0, 4).map(toCitation),
      };
    }
  }

  // 5. Fallback: bilingual keyword relevance scoring across transcripts
  const rawTokens = qNorm
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !['what', 'when', 'where', 'with', 'about', 'that', 'this', 'have', 'from', 'were', 'was', 'did', 'does', 'how', 'most', 'kya', 'kab', 'mera', 'meri'].includes(t));

  const scored = pool
    .map((entry) => {
      const hay = normalizeJournalText(
        `${entry.transcript} ${entry.themes.join(' ')} ${MOODS[entry.mood].label} ${
          entry.primaryCategory ? CATEGORIES[entry.primaryCategory].label : ''
        }`,
      );
      let score = 0;
      for (const tok of rawTokens) {
        const candidates = expandSearchToken(tok);
        if (candidates.some((cand) => hay.includes(cand))) {
          score += 1;
        }
      }
      return { entry, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.entry.date < b.entry.date ? 1 : -1));

  if (scored.length === 0) {
    return {
      question: qClean,
      answer: `Nothing in your saved transcripts matched “${qClean}”. Try naming a person, mood, or category.`,
      citations: [],
    };
  }

  return {
    question: qClean,
    answer: `Found ${scored.length} related ${
      scored.length === 1 ? 'entry' : 'entries'
    }${periodSuffix}. The closest match is from ${formatMediumDate(scored[0].entry.date)}.`,
    citations: scored.slice(0, 4).map((s) => toCitation(s.entry)),
  };
}
