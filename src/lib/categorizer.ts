import type { CategorizedMoment, CategoryKey, CategoryScore, JournalEntry, MomentKind } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from './categories';
import { countTermMatches, normalizeJournalText, splitTranscriptSentences } from './textMatch';

const PLAN_RE = [
  /\b(tomorrow|next week|next month|need to|want to|going to|plan to|planning to|should|will try|i want to|i need to|protect the first|hope to|gonna|helping me plan|short plan)\b/i,
  /\b(kal|agle hafte|agle mahine|karna hai|karni hai|jaunga|jaungi|karunga|karungi|koshish karunga|koshish karungi|plan hai)\b/i,
  /(कल|अगले हफ्ते|अगले महीने|करना है|करनी है|जाऊँगा|जाऊँगी|करूँगा|करूँगी|चाहता हूँ|चाहती हूँ|कोशिश करूँगा|कोशिश करूँगी|योजना है)/u,
];
const EXPLICIT_FUTURE_RE = /\b(tomorrow|next week|next month|i want to|i need to|need to|plan to|planning to|will try|gonna|kal|agle hafte|agle mahine|karna hai|karni hai|karunga|karungi|jaunga|jaungi)\b|(कल|अगले हफ्ते|अगले महीने|करना है|करनी है|करूँगा|करूँगी|जाऊँगा|जाऊँगी|चाहता हूँ|चाहती हूँ)/iu;
const REFLECT_RE = [
  /\b(realized|realizing|noticed|funny how|i think|i thought|i wonder|wondering|maybe|feeling|felt|grateful|thankful|lucky|proud|honest|looking back|pattern|matters|mattered|luxury|gift|stopped worrying|mistake)\b/i,
  /\b(samajh aaya|ehsaas|lagta hai|lag raha|accha laga|acha laga|bura laga|halka laga|sukun mila|sukoon mila|shukriya|socha|yaad aaya|mehsoos)\b/i,
  /(समझ आया|एहसास|लगता है|लग रहा|अच्छा लगा|बुरा लगा|हल्का लगा|सुकून मिला|शुक्रिया|सोचा|याद आया|महसूस)/u,
];

function scoreCategories(text: string): Record<CategoryKey, number> {
  const norm = normalizeJournalText(text);
  const scores = { work: 0, people: 0, health: 0, home: 0, mind: 0, learning: 0, money: 0, leisure: 0 } as Record<CategoryKey, number>;
  for (const k of CATEGORY_ORDER) {
    for (const p of CATEGORIES[k].phrases) scores[k] += countTermMatches(norm, p, 3) * 2.6;
    for (const w of CATEGORIES[k].keywords) scores[k] += countTermMatches(norm, w, 3) * 1.15;
  }
  return scores;
}

const bestCategory = (scores: Record<CategoryKey, number>): CategoryKey =>
  CATEGORY_ORDER.reduce((best, k) => (scores[k] > scores[best] ? k : best), 'mind' as CategoryKey);

function classifyKind(s: string): MomentKind {
  const t = s.trim();
  if (/^(realizing|realized|feeling|felt|looking back)\b/i.test(t) && !EXPLICIT_FUTURE_RE.test(t)) return 'reflection';
  return PLAN_RE.some((re) => re.test(t)) ? 'plan' : REFLECT_RE.some((re) => re.test(t)) ? 'reflection' : 'event';
}

export function categorizeTranscript(transcript: string, existingPrimary?: CategoryKey, categoryOverride?: boolean) {
  const trimmed = transcript.trim();
  const fallback: CategoryKey = categoryOverride && existingPrimary ? existingPrimary : 'mind';
  if (!trimmed) return { primaryCategory: fallback, categoryBreakdown: [{ category: fallback, count: 1, share: 100 }], categorizedMoments: [] as CategorizedMoment[] };

  const whole = scoreCategories(trimmed);
  const clauses = splitTranscriptSentences(trimmed, 14);
  const counts = new Map<CategoryKey, number>();
  const categorizedMoments: CategorizedMoment[] = clauses.slice(0, 6).map((text, idx) => {
    const local = scoreCategories(text);
    const category = Math.max(...Object.values(local)) > 0 ? bestCategory(local) : Math.max(...Object.values(whole)) > 0 ? bestCategory(whole) : 'mind';
    counts.set(category, (counts.get(category) ?? 0) + 1);
    return { id: `m-${idx}`, category, kind: classifyKind(text), text };
  });

  const active = CATEGORY_ORDER.map((category) => ({ category, weight: whole[category], count: counts.get(category) ?? 0 }))
    .filter((x) => x.weight >= 1.1 || x.count > 0)
    .sort((a, b) => b.weight - a.weight || b.count - a.count);
  if (!active.length) return { primaryCategory: fallback, categoryBreakdown: [{ category: fallback, count: Math.max(1, clauses.length), share: 100 }], categorizedMoments };

  const top = active.slice(0, 4);
  const total = top.reduce((s, x) => s + Math.max(x.weight, 0.8), 0);
  let rem = 100;
  const categoryBreakdown: CategoryScore[] = top.map((x, i) => {
    const share = i === top.length - 1 ? rem : Math.min(rem, Math.max(5, Math.round((Math.max(x.weight, 0.8) / total) * 100)));
    rem = Math.max(0, rem - share);
    return { category: x.category, count: Math.max(1, x.count), share };
  });
  return { primaryCategory: categoryOverride && existingPrimary ? existingPrimary : top[0].category, categoryBreakdown, categorizedMoments };
}

export const detectLiveCategories = (text: string, maxItems = 3): CategoryKey[] => {
  if (text.trim().length < 8) return [];
  const s = scoreCategories(text);
  return CATEGORY_ORDER.filter((k) => s[k] >= 1.1).sort((a, b) => s[b] - s[a]).slice(0, maxItems);
};

export function ensureEntryCategorized(entry: JournalEntry): { entry: JournalEntry; changed: boolean } {
  if (entry.primaryCategory && entry.categoryBreakdown?.length && Array.isArray(entry.categorizedMoments)) return { entry, changed: false };
  const r = categorizeTranscript(entry.transcript, entry.primaryCategory, entry.categoryOverride);
  return { changed: true, entry: { ...entry, ...r } };
}
