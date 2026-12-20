/**
 * Unicode-safe keyword/phrase matcher that works reliably for:
 * - English / Romanized Hinglish (ASCII)
 * - Hindi (Devanagari script, including matras/combining marks)
 *
 * Standard JS `\b` word boundaries fail on Devanagari characters.
 */
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeJournalText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[-–—]/g, ' ')
    .replace(/\s+/g, ' ');
}

export function countTermMatches(normalizedText: string, term: string, cap = 3): number {
  const needle = normalizeJournalText(term).trim();
  if (!needle) return 0;

  // Phrase match (contains space)
  if (needle.includes(' ')) {
    let idx = 0;
    let hits = 0;
    while (hits < cap) {
      const found = normalizedText.indexOf(needle, idx);
      if (found === -1) break;
      hits += 1;
      idx = found + needle.length;
    }
    return hits;
  }

  // Single token match using Unicode letter/mark/digit boundaries
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(needle)}(?![\\p{L}\\p{M}\\p{N}])`,
    'gu',
  );
  const matches = normalizedText.match(pattern);
  return matches ? Math.min(matches.length, cap) : 0;
}

/** Splits English, Hinglish, and Hindi transcripts into sentences (handles `. ! ? ।`). */
export function splitTranscriptSentences(text: string, minLength = 14): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?।])\s+|(?<=।)(?=\S)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= minLength);
  if (parts.length > 0) return parts;
  return cleaned.length >= Math.min(minLength, 10) ? [cleaned] : [];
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
