import type { JournalEntry, MoodKey } from '../types';
import { countTermMatches, normalizeJournalText } from './textMatch';

export interface PersonMention {
  name: string;
  count: number;
  entryDates: string[];
  dominantMood: MoodKey;
  lastMentioned: string;
  aliases: string[];
}

const KINSHIP_CANONICAL: Array<{ name: string; aliases: string[] }> = [
  { name: 'Mom', aliases: ['mom', 'mother', 'mummy', 'maa', 'मम्मी', 'माँ'] },
  { name: 'Dad', aliases: ['dad', 'father', 'papa', 'पापा'] },
  { name: 'Sister', aliases: ['sister', 'behen', 'didi', 'बहन', 'दीदी'] },
  { name: 'Brother', aliases: ['brother', 'bhai', 'भाई'] },
  { name: 'Partner', aliases: ['partner', 'wife', 'husband', 'biwi', 'pati'] },
];

const IGNORED_PROPER_NOUNS = new Set([
  'I', 'A', 'An', 'The', 'This', 'That', 'These', 'Those', 'Today', 'Tonight',
  'Yesterday', 'Tomorrow', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
  'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December', 'Winter',
  'Spring', 'Summer', 'Autumn', 'Morning', 'Evening', 'Afternoon', 'Night',
  'Quiet', 'Slow', 'Good', 'Great', 'Real', 'Easy', 'Grey', 'Crisp', 'Packed',
  'Spent', 'Took', 'Walked', 'Cooked', 'Hosted', 'Started', 'Cleared', 'Wrapped',
  'Reviewed', 'Caught', 'Everything', 'Moments', 'Rest', 'Work', 'Maybe', 'Nothing',
  'Someone', 'Everyone', 'Three', 'Back', 'Rain', 'Feeling', 'Looking', 'Saying',
  'Realizing', 'Aaj', 'Kal', 'Shaam', 'Subah', 'Phir', 'Maine', 'Hum', 'Friends',
  'Family', 'Hindi', 'English', 'Hinglish', 'Office', 'Home', 'Dinner', 'Coffee',
  'India', 'Did', 'Had', 'Was', 'Were', 'Are', 'Not', 'But', 'And', 'For', 'With',
  'Settled', 'Tired', 'Calm', 'Lighter', 'Happy', 'Sad', 'Quietly', 'Finally', 'Honest',
  'Simple', 'Better', 'Always', 'Still', 'Really', 'Mostly', 'First', 'Last', 'Next',
]);

function pickDominantMood(moods: MoodKey[]): MoodKey {
  const counts = new Map<MoodKey, number>();
  for (const m of moods) counts.set(m, (counts.get(m) ?? 0) + 1);
  let best: MoodKey = 'reflective';
  let max = -1;
  for (const [m, c] of counts.entries()) {
    if (c > max) {
      max = c;
      best = m;
    }
  }
  return best;
}

/**
 * Extracts recurring people mentioned across journal entries (kinship aliases in
 * English/Hindi/Hinglish plus proper names found inside transcripts).
 */
export function extractPeopleMentions(entries: JournalEntry[], maxPeople = 8): PersonMention[] {
  const map = new Map<
    string,
    { dates: Set<string>; moods: MoodKey[]; aliases: Set<string> }
  >();

  const record = (name: string, date: string, mood: MoodKey, alias: string) => {
    const existing = map.get(name) ?? { dates: new Set(), moods: [], aliases: new Set() };
    existing.dates.add(date);
    existing.moods.push(mood);
    existing.aliases.add(alias);
    map.set(name, existing);
  };

  for (const entry of entries) {
    const normalized = normalizeJournalText(entry.transcript);
    if (!normalized) continue;

    // 1. Kinship terms across EN/Hinglish/Hindi
    for (const group of KINSHIP_CANONICAL) {
      for (const alias of group.aliases) {
        if (countTermMatches(normalized, alias, 1) > 0) {
          record(group.name, entry.date, entry.mood, alias);
          break;
        }
      }
    }

    // 2. Capitalized proper nouns appearing in mid-sentence or paired with social verbs
    const midSentenceRegex = /(?:^|[\s,(—-])([A-Z][a-z]{2,15})(?=['’]s|\b)/g;
    let match: RegExpExecArray | null;
    while ((match = midSentenceRegex.exec(entry.transcript)) !== null) {
      const candidate = match[1];
      if (IGNORED_PROPER_NOUNS.has(candidate)) continue;
      // Only skip pure sentence-start words unless we also recognize them as people elsewhere
      const prevChar = match.index > 0 ? entry.transcript[match.index - 1] : '.';
      const isSentenceStart = match.index === 0 || /[.!?\n]/.test(prevChar);
      if (isSentenceStart) {
        // Check if followed by social cue ("came over", "brought", "and")
        const tail = entry.transcript.slice(match.index + match[0].length, match.index + match[0].length + 22);
        if (!/^\s+(came|called|and|brought|visited|said|told|asked|texted|met)/i.test(tail)) {
          continue;
        }
      }
      record(candidate, entry.date, entry.mood, candidate.toLowerCase());
    }
  }

  return Array.from(map.entries())
    .map(([name, info]) => {
      const sortedDates = Array.from(info.dates).sort().reverse();
      return {
        name,
        count: sortedDates.length,
        entryDates: sortedDates,
        dominantMood: pickDominantMood(info.moods),
        lastMentioned: sortedDates[0],
        aliases: Array.from(info.aliases),
      };
    })
    .sort((a, b) => b.count - a.count || (a.lastMentioned < b.lastMentioned ? 1 : -1))
    .slice(0, maxPeople);
}
