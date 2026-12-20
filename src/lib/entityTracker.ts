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

const KINSHIP = [
  { name: 'Mom', aliases: ['mom', 'mother', 'mummy', 'maa', 'मम्मी', 'माँ'] },
  { name: 'Dad', aliases: ['dad', 'father', 'papa', 'पापा'] },
  { name: 'Sister', aliases: ['sister', 'behen', 'didi', 'बहन', 'दीदी'] },
  { name: 'Brother', aliases: ['brother', 'bhai', 'भाई'] },
  { name: 'Partner', aliases: ['partner', 'wife', 'husband', 'biwi', 'pati'] },
];

const IGNORED = new Set([
  'I', 'A', 'An', 'The', 'This', 'That', 'These', 'Those', 'Today', 'Tonight', 'Yesterday', 'Tomorrow',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February',
  'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Winter', 'Spring', 'Summer', 'Autumn', 'Morning', 'Evening', 'Afternoon', 'Night', 'Quiet', 'Slow',
  'Good', 'Great', 'Real', 'Easy', 'Grey', 'Crisp', 'Packed', 'Spent', 'Took', 'Walked', 'Cooked',
  'Hosted', 'Started', 'Cleared', 'Wrapped', 'Reviewed', 'Caught', 'Everything', 'Moments', 'Rest',
  'Work', 'Maybe', 'Nothing', 'Someone', 'Everyone', 'Three', 'Back', 'Rain', 'Feeling', 'Looking',
  'Saying', 'Realizing', 'Aaj', 'Kal', 'Shaam', 'Subah', 'Phir', 'Maine', 'Hum', 'Friends', 'Family',
  'Hindi', 'English', 'Hinglish', 'Office', 'Home', 'Dinner', 'Coffee', 'India', 'Did', 'Had', 'Was',
  'Were', 'Are', 'Not', 'But', 'And', 'For', 'With', 'Settled', 'Tired', 'Calm', 'Lighter', 'Happy',
  'Sad', 'Quietly', 'Finally', 'Honest', 'Simple', 'Better', 'Always', 'Still', 'Really', 'Mostly',
  'First', 'Last', 'Next',
]);

export function extractPeopleMentions(entries: JournalEntry[], maxPeople = 8): PersonMention[] {
  const map = new Map<string, { dates: Set<string>; moods: MoodKey[]; aliases: Set<string> }>();
  const add = (name: string, date: string, mood: MoodKey, alias: string) => {
    const cur = map.get(name) ?? { dates: new Set(), moods: [], aliases: new Set() };
    cur.dates.add(date); cur.moods.push(mood); cur.aliases.add(alias);
    map.set(name, cur);
  };

  for (const entry of entries) {
    const norm = normalizeJournalText(entry.transcript);
    if (!norm) continue;
    for (const g of KINSHIP) {
      const hit = g.aliases.find((a) => countTermMatches(norm, a, 1) > 0);
      if (hit) add(g.name, entry.date, entry.mood, hit);
    }
    const re = /(?:^|[\s,(—-])([A-Z][a-z]{2,15})(?=['’]s|\b)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(entry.transcript)) !== null) {
      const name = m[1];
      if (IGNORED.has(name)) continue;
      const start = m.index === 0 || /[.!?\n]/.test(entry.transcript[m.index - 1]);
      if (start && !/^\s+(came|called|and|brought|visited|said|told|asked|texted|met)/i.test(entry.transcript.slice(m.index + m[0].length, m.index + m[0].length + 22))) continue;
      add(name, entry.date, entry.mood, name.toLowerCase());
    }
  }

  return Array.from(map.entries()).map(([name, info]) => {
    const entryDates = Array.from(info.dates).sort().reverse();
    const counts = new Map<MoodKey, number>();
    info.moods.forEach((m) => counts.set(m, (counts.get(m) ?? 0) + 1));
    const dominantMood = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'reflective';
    return { name, count: entryDates.length, entryDates, dominantMood, lastMentioned: entryDates[0], aliases: Array.from(info.aliases) };
  }).sort((a, b) => b.count - a.count || (a.lastMentioned < b.lastMentioned ? 1 : -1)).slice(0, maxPeople);
}
