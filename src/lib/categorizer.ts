import type {
  CategorizedMoment,
  CategoryKey,
  CategoryScore,
  JournalEntry,
  MomentKind,
} from '../types';
import { CATEGORIES, CATEGORY_ORDER } from './categories';
import {
  countTermMatches,
  normalizeJournalText,
  splitTranscriptSentences,
} from './textMatch';

const PLAN_PATTERNS = [
  /\b(tomorrow|next week|next month|need to|want to|going to|plan to|planning to|should|will try|i want to|i need to|protect the first|hope to|gonna|helping me plan|short plan)\b/i,
  // Hinglish & Hindi future/intention cues
  /\b(kal|agle hafte|agle mahine|karna hai|karni hai|jaunga|jaungi|karunga|karungi|koshish karunga|koshish karungi|plan hai)\b/i,
  /(कल|अगले हफ्ते|अगले महीने|करना है|करनी है|जाऊँगा|जाऊँगी|करूँगा|करूँगी|चाहता हूँ|चाहती हूँ|कोशिश करूँगा|कोशिश करूँगी|योजना है)/u,
];

const REFLECTION_PATTERNS = [
  /\b(realized|realizing|noticed|funny how|i think|i thought|i wonder|wondering|maybe|feeling|felt|grateful|thankful|lucky|proud|honest|looking back|pattern|matters|mattered|luxury|gift|stopped worrying|mistake)\b/i,
  // Hinglish & Hindi reflection cues
  /\b(samajh aaya|ehsaas|lagta hai|lag raha|accha laga|acha laga|bura laga|halka laga|sukun mila|sukoon mila|shukriya|socha|yaad aaya|mehsoos)\b/i,
  /(समझ आया|एहसास|लगता है|लग रहा|अच्छा लगा|बुरा लगा|हल्का लगा|सुकून मिला|शुक्रिया|सोचा|याद आया|महसूस)/u,
];

function scoreCategoryForText(text: string): Record<CategoryKey, number> {
  const normalized = normalizeJournalText(text);
  const scores: Record<CategoryKey, number> = {
    work: 0,
    people: 0,
    health: 0,
    home: 0,
    mind: 0,
    learning: 0,
    money: 0,
    leisure: 0,
  };

  for (const key of CATEGORY_ORDER) {
    const meta = CATEGORIES[key];
    for (const phrase of meta.phrases) {
      const hits = countTermMatches(normalized, phrase, 3);
      if (hits > 0) {
        scores[key] += hits * 2.6;
      }
    }
    for (const kw of meta.keywords) {
      const hits = countTermMatches(normalized, kw, 3);
      if (hits > 0) {
        scores[key] += hits * 1.15;
      }
    }
  }
  return scores;
}

function classifyMomentKind(sentence: string): MomentKind {
  const trimmed = sentence.trim();
  const hasReflection = REFLECTION_PATTERNS.some((re) => re.test(trimmed));
  const hasExplicitFuture =
    /\b(tomorrow|next week|next month|i want to|i need to|need to|plan to|planning to|will try|gonna|kal|agle hafte|agle mahine|karna hai|karni hai|karunga|karungi|jaunga|jaungi)\b/i.test(
      trimmed,
    ) || /(कल|अगले हफ्ते|अगले महीने|करना है|करनी है|करूँगा|करूँगी|जाऊँगा|जाऊँगी|चाहता हूँ|चाहती हूँ)/u.test(trimmed);
  if (/^(realizing|realized|feeling|felt|looking back)\b/i.test(trimmed) && !hasExplicitFuture) {
    return 'reflection';
  }
  const hasPlan = PLAN_PATTERNS.some((re) => re.test(trimmed));
  if (hasPlan) return 'plan';
  if (hasReflection) return 'reflection';
  return 'event';
}

function splitIntoClauses(transcript: string): string[] {
  return splitTranscriptSentences(transcript, 14);
}

function pickBestCategory(
  scores: Record<CategoryKey, number>,
  fallback: CategoryKey = 'mind',
): CategoryKey {
  let best: CategoryKey = fallback;
  let bestVal = 0;
  for (const key of CATEGORY_ORDER) {
    if (scores[key] > bestVal) {
      bestVal = scores[key];
      best = key;
    }
  }
  return best;
}

/**
 * Automatically categorizes an entire transcript into:
 * - primaryCategory (dominant life area)
 * - categoryBreakdown (proportional percentages across detected areas)
 * - categorizedMoments (sentence-level events, plans, and reflections tagged by category)
 */
export function categorizeTranscript(
  transcript: string,
  existingPrimary?: CategoryKey,
  categoryOverride?: boolean,
): {
  primaryCategory: CategoryKey;
  categoryBreakdown: CategoryScore[];
  categorizedMoments: CategorizedMoment[];
} {
  const trimmed = transcript.trim();
  if (!trimmed) {
    const fallback = categoryOverride && existingPrimary ? existingPrimary : 'mind';
    return {
      primaryCategory: fallback,
      categoryBreakdown: [{ category: fallback, count: 1, share: 100 }],
      categorizedMoments: [],
    };
  }

  const wholeScores = scoreCategoryForText(trimmed);
  const clauses = splitIntoClauses(trimmed);

  const momentCounts = new Map<CategoryKey, number>();
  const categorizedMoments: CategorizedMoment[] = clauses.slice(0, 6).map((sentence, idx) => {
    const localScores = scoreCategoryForText(sentence);
    const localMax = Math.max(...Object.values(localScores));
    const category =
      localMax > 0 ? pickBestCategory(localScores, 'mind') : pickBestCategory(wholeScores, 'mind');
    momentCounts.set(category, (momentCounts.get(category) ?? 0) + 1);
    return {
      id: `m-${idx}`,
      category,
      kind: classifyMomentKind(sentence),
      text: sentence,
    };
  });

  // Build proportional breakdown combining whole-transcript signal and sentence count
  const active = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    weight: wholeScores[cat],
    count: momentCounts.get(cat) ?? 0,
  }))
    .filter((item) => item.weight >= 1.1 || item.count > 0)
    .sort((a, b) => b.weight - a.weight || b.count - a.count);

  if (active.length === 0) {
    const fallback = categoryOverride && existingPrimary ? existingPrimary : 'mind';
    return {
      primaryCategory: fallback,
      categoryBreakdown: [{ category: fallback, count: Math.max(1, clauses.length), share: 100 }],
      categorizedMoments,
    };
  }

  const topCategories = active.slice(0, 4);
  const totalWeight = topCategories.reduce((sum, item) => sum + Math.max(item.weight, 0.8), 0);

  let remaining = 100;
  const categoryBreakdown: CategoryScore[] = topCategories.map((item, idx) => {
    const rawShare =
      idx === topCategories.length - 1
        ? remaining
        : Math.max(5, Math.round((Math.max(item.weight, 0.8) / totalWeight) * 100));
    const share = Math.min(remaining, rawShare);
    remaining = Math.max(0, remaining - share);
    return {
      category: item.category,
      count: Math.max(1, item.count),
      share,
    };
  });

  const primaryCategory =
    categoryOverride && existingPrimary
      ? existingPrimary
      : topCategories[0].category;

  return {
    primaryCategory,
    categoryBreakdown,
    categorizedMoments,
  };
}

/** Fast live helper for showing detected categories while the user speaks. */
export function detectLiveCategories(liveTranscript: string, maxItems = 3): CategoryKey[] {
  if (!liveTranscript || liveTranscript.trim().length < 8) return [];
  const scores = scoreCategoryForText(liveTranscript);
  return CATEGORY_ORDER.filter((k) => scores[k] >= 1.1)
    .sort((a, b) => scores[b] - scores[a])
    .slice(0, maxItems);
}

/** Ensures an entry has up-to-date categorization fields (safe for auto-migration). */
export function ensureEntryCategorized(entry: JournalEntry): {
  entry: JournalEntry;
  changed: boolean;
} {
  if (
    entry.primaryCategory &&
    Array.isArray(entry.categoryBreakdown) &&
    entry.categoryBreakdown.length > 0 &&
    Array.isArray(entry.categorizedMoments)
  ) {
    return { entry, changed: false };
  }
  const result = categorizeTranscript(
    entry.transcript,
    entry.primaryCategory,
    entry.categoryOverride,
  );
  return {
    changed: true,
    entry: {
      ...entry,
      primaryCategory: result.primaryCategory,
      categoryBreakdown: result.categoryBreakdown,
      categorizedMoments: result.categorizedMoments,
    },
  };
}
