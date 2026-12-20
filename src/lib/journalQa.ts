import type { CategoryKey, JournalEntry, MoodKey } from '../types';
import { CATEGORIES, CATEGORY_ORDER } from './categories';
import { formatDurationHuman, formatMediumDate } from './dateUtils';
import { extractPeopleMentions } from './entityTracker';
import { MOODS } from './moods';
import { countTermMatches, expandSearchToken, normalizeJournalText } from './textMatch';

export interface JournalQaCitation { date: string; mood: MoodKey; category: CategoryKey; excerpt: string }
export interface JournalQaResult { question: string; answer: string; citations: JournalQaCitation[] }

const MOOD_HINTS: Array<{ mood: MoodKey; terms: string[] }> = [
  { mood: 'stressed', terms: ['stressed', 'stress', 'tension', 'anxious', 'overwhelmed', 'pareshan', 'तनाव', 'परेशान'] },
  { mood: 'low', terms: ['low', 'sad', 'down', 'tired', 'udaas', 'heavy', 'उदास', 'अकेला'] },
  { mood: 'grateful', terms: ['grateful', 'happy', 'best', 'thankful', 'khush', 'khushi', 'खुश', 'शुक्रिया'] },
  { mood: 'energized', terms: ['energized', 'productive', 'motivated', 'proud', 'josh', 'जोश', 'बढ़िया'] },
  { mood: 'grounded', terms: ['calm', 'peaceful', 'grounded', 'steady', 'shant', 'sukun', 'sukoon', 'शांत', 'सुकून'] },
  { mood: 'reflective', terms: ['reflective', 'thinking', 'thoughtful', 'soch', 'सोच'] },
];
const Q_STOP = new Set(['what', 'when', 'where', 'with', 'about', 'that', 'this', 'have', 'from', 'were', 'was', 'did', 'does', 'how', 'most', 'kya', 'kab', 'mera', 'meri']);

const toCitation = (e: JournalEntry): JournalQaCitation => ({
  date: e.date, mood: e.mood, category: e.primaryCategory ?? 'mind', excerpt: e.highlight || e.transcript.slice(0, 140),
});
const withArticle = (w: string) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;

function filterTime(q: string, entries: JournalEntry[], todayKey: string) {
  const lower = q.toLowerCase();
  const [y, m] = todayKey.split('-').map(Number);
  if (/\b(this month|is mahine)\b|इस महीने/.test(lower)) return { subset: entries.filter((e) => e.date.startsWith(`${y}-${String(m).padStart(2, '0')}-`)), label: ' this month' };
  if (/\b(last month|pichle mahine)\b|पिछले महीने/.test(lower)) {
    const p = new Date(y, m - 2, 1, 12);
    return { subset: entries.filter((e) => e.date.startsWith(`${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}-`)), label: ' last month' };
  }
  const yr = lower.match(/\b(20\d{2})\b/)?.[1];
  return yr ? { subset: entries.filter((e) => e.date.startsWith(`${yr}-`)), label: ` in ${yr}` } : { subset: entries, label: '' };
}

export function askJournalLocally(question: string, allEntries: JournalEntry[], todayKey: string): JournalQaResult {
  const q = question.trim();
  if (!q) return { question: q, answer: 'Ask a question by speaking or typing, like “When was I most stressed?” or “What did I talk about with Mom?”', citations: [] };
  const { subset, label: suf } = filterTime(q, allEntries, todayKey);
  const pool = subset.length ? subset : allEntries;
  const qNorm = normalizeJournalText(q);

  const moodHit = MOOD_HINTS.find((h) => h.terms.some((t) => countTermMatches(qNorm, t, 1) > 0));
  if (moodHit && /\b(when|which|how many|most|kab|kitni|kitne|kaunse)\b|कब|कितनी|कितने|कौन/u.test(qNorm)) {
    const hits = pool.filter((e) => e.mood === moodHit.mood);
    const lbl = MOODS[moodHit.mood].label.toLowerCase();
    return hits.length
      ? { question: q, answer: `Found ${hits.length} ${lbl} ${hits.length === 1 ? 'entry' : 'entries'}${suf}. Most recent: ${hits.slice(0, 3).map((h) => formatMediumDate(h.date)).join(', ')}.`, citations: hits.slice(0, 4).map(toCitation) }
      : { question: q, answer: `You have no ${lbl} entries logged${suf}.`, citations: [] };
  }

  const person = extractPeopleMentions(pool, 20).find((p) => [p.name, ...p.aliases].some((a) => countTermMatches(qNorm, a, 1) > 0));
  if (person) {
    const hits = pool.filter((e) => person.entryDates.includes(e.date));
    return { question: q, answer: `${person.name} appears in ${hits.length} ${hits.length === 1 ? 'note' : 'notes'}${suf}, most often with ${withArticle(MOODS[person.dominantMood].label.toLowerCase())} tone.`, citations: hits.slice(0, 4).map(toCitation) };
  }

  if (/\b(how many|total|how much|summary|stats|kitne|kitna)\b|कितने|कितना/u.test(qNorm)) {
    const sec = pool.reduce((s, e) => s + e.duration, 0), words = pool.reduce((s, e) => s + e.wordCount, 0);
    return { question: q, answer: `Across ${pool.length} ${pool.length === 1 ? 'entry' : 'entries'}${suf}, you recorded ${formatDurationHuman(sec)} and ${words.toLocaleString()} spoken words.`, citations: pool.slice(0, 3).map(toCitation) };
  }

  const cat = CATEGORY_ORDER.find((c) => countTermMatches(qNorm, CATEGORIES[c].shortLabel, 1) > 0 || CATEGORIES[c].keywords.slice(0, 12).some((k) => countTermMatches(qNorm, k, 1) > 0));
  if (cat) {
    const hits = pool.filter((e) => e.primaryCategory === cat || (e.categoryBreakdown ?? []).some((b) => b.category === cat && b.share >= 20));
    if (hits.length) {
      const tallies = new Map<MoodKey, number>();
      hits.forEach((h) => tallies.set(h.mood, (tallies.get(h.mood) ?? 0) + 1));
      const top = Array.from(tallies.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'reflective';
      return { question: q, answer: `${CATEGORIES[cat].label} came up in ${hits.length} ${hits.length === 1 ? 'entry' : 'entries'}${suf}, leaning ${MOODS[top].label.toLowerCase()}.`, citations: hits.slice(0, 4).map(toCitation) };
    }
  }

  const tokens = qNorm.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter((t) => t.length >= 3 && !Q_STOP.has(t));
  const scored = pool.map((entry) => {
    const hay = normalizeJournalText(`${entry.transcript} ${entry.themes.join(' ')} ${MOODS[entry.mood].label} ${entry.primaryCategory ? CATEGORIES[entry.primaryCategory].label : ''}`);
    return { entry, score: tokens.reduce((s, tok) => s + (expandSearchToken(tok).some((c) => hay.includes(c)) ? 1 : 0), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || (a.entry.date < b.entry.date ? 1 : -1));

  return scored.length
    ? { question: q, answer: `Found ${scored.length} related ${scored.length === 1 ? 'entry' : 'entries'}${suf}. The closest match is from ${formatMediumDate(scored[0].entry.date)}.`, citations: scored.slice(0, 4).map((s) => toCitation(s.entry)) }
    : { question: q, answer: `Nothing in your saved transcripts matched “${q}”. Try naming a person, mood, or category.`, citations: [] };
}
