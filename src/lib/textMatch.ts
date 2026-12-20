/**
 * Unicode-safe keyword/phrase matcher that works reliably for:
 * - English / Romanized Hinglish (ASCII)
 * - Hindi (Devanagari script, including matras/combining marks)
 *
 * Standard JS `\b` word boundaries fail on Devanagari characters.
 */
const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const normalizeJournalText = (text: string) =>
  text.toLowerCase().replace(/[’‘]/g, "'").replace(/[-–—]/g, ' ').replace(/\s+/g, ' ');

export function countTermMatches(normalizedText: string, term: string, cap = 3): number {
  const needle = normalizeJournalText(term).trim();
  if (!needle) return 0;
  if (needle.includes(' ')) {
    let idx = 0, hits = 0;
    while (hits < cap && (idx = normalizedText.indexOf(needle, idx)) !== -1) { hits++; idx += needle.length; }
    return hits;
  }
  const m = normalizedText.match(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(needle)}(?![\\p{L}\\p{M}\\p{N}])`, 'gu'));
  return m ? Math.min(m.length, cap) : 0;
}

export function splitTranscriptSentences(text: string, minLength = 14): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.split(/(?<=[.!?।])\s+|(?<=।)(?=\S)/).map((s) => s.trim()).filter((s) => s.length >= minLength);
  return parts.length ? parts : cleaned.length >= Math.min(minLength, 10) ? [cleaned] : [];
}

/** Basic bilingual alias expansion so searching "kaam" or "office" also finds Hindi/English notes. */
export const BILINGUAL_ALIASES: Array<string[]> = [
  ['work', 'kaam', 'काम', 'office', 'ऑफिस', 'दफ़्तर', 'naukri', 'नौकरी'],
  ['family', 'parivaar', 'परिवार', 'ghar wale', 'घरवाले'],
  ['mom', 'mother', 'mummy', 'maa', 'मम्मी', 'माँ'],
  ['dad', 'father', 'papa', 'पापा'],
  ['friend', 'friends', 'dost', 'doston', 'yaar', 'दोस्त', 'दोस्तों', 'यार'],
  ['home', 'ghar', 'घर'],
  ['food', 'dinner', 'khana', 'खाना'],
  ['sleep', 'slept', 'neend', 'नींद', 'सोया', 'सोई'],
  ['walk', 'walking', 'टहलना', 'वॉक'],
  ['stress', 'stressed', 'tension', 'pareshan', 'तनाव', 'परेशान'],
  ['calm', 'peace', 'shanti', 'shaanti', 'sukoon', 'sukun', 'शांति', 'सुकून'],
  ['happy', 'khush', 'khushi', 'खुश', 'खुशी'],
  ['sad', 'udaas', 'उदास'],
  ['money', 'paisa', 'paise', 'kharcha', 'पैसे', 'पैसा', 'खर्च', 'बजट'],
  ['book', 'read', 'reading', 'kitab', 'kitaab', 'padha', 'किताब', 'पढ़ा'],
  ['rain', 'rainy', 'baarish', 'barish', 'बारिश'],
  ['tea', 'chai', 'चाय'],
  ['rest', 'aaram', 'आराम'],
  ['holiday', 'vacation', 'chhutti', 'chutti', 'छुट्टी'],
  ['plan', 'plans', 'yojana', 'योजना'],
];

export function expandSearchToken(token: string): string[] {
  const t = token.toLowerCase().trim();
  if (!t) return [];
  for (const group of BILINGUAL_ALIASES) {
    if (group.some((g) => g.toLowerCase() === t)) {
      return group.map((g) => g.toLowerCase());
    }
  }
  return [t];
}
