import type { MoodKey } from '../types';
import { countTermMatches, normalizeJournalText } from './textMatch';

export interface MoodMeta {
  key: MoodKey;
  label: string;
  color: string;
  soft: string;
  /** Numeric emotional valence for timeline charts (-2 low .. +2 energized/grateful). */
  valence: number;
  keywords: string[];
}

export const MOODS: Record<MoodKey, MoodMeta> = {
  grounded: {
    key: 'grounded',
    label: 'Grounded',
    color: '#6ba88a',
    soft: 'rgba(107, 168, 138, 0.14)',
    valence: 1.0,
    keywords: [
      'calm', 'steady', 'peaceful', 'quiet', 'settled', 'clear', 'present', 'walk',
      'routine', 'slept well', 'rested', 'balanced', 'slow', 'focus', 'focused',
      'content', 'easy', 'breath', 'breathing', 'unhurried', 'morning coffee', 'read',
      'reading', 'tea', 'comfortable', 'stable', 'solid', 'composed',
      // Hinglish & Hindi
      'shaant', 'shant', 'shanti', 'shaanti', 'sukun', 'sukoon', 'halka', 'aaram',
      'chai', 'theek tha', 'sab theek', 'accha laga', 'acha laga', 'chain', 'sthir',
      'शांत', 'शांति', 'सुकून', 'आराम', 'स्थिर', 'संतुलित', 'हल्का', 'सब ठीक', 'अच्छा लगा',
    ],
  },
  energized: {
    key: 'energized',
    label: 'Energized',
    color: '#e09a4e',
    soft: 'rgba(224, 154, 78, 0.14)',
    valence: 1.75,
    keywords: [
      'excited', 'energized', 'energy', 'momentum', 'shipped', 'launched', 'finished',
      'breakthrough', 'proud', 'run', 'ran', 'workout', 'gym', 'fast', 'inspired',
      'motivated', 'built', 'created', 'win', 'great', 'crushed', 'clicked', 'flow',
      'electric', 'alive', 'productive', 'progress', 'ready', 'bright', 'ahead',
      // Hinglish & Hindi
      'josh', 'badhiya', 'badiya', 'zabardast', 'maza aaya', 'mazaa', 'khatam kiya',
      'poora hua', 'pura hua', 'ho gaya', 'tezi', 'mast', 'faadu', 'kaafi productive',
      'जोश', 'बढ़िया', 'ज़बरदस्त', 'जबरदस्त', 'मज़ा आया', 'ऊर्जा', 'ख़त्म किया', 'पूरा हुआ', 'मस्त',
    ],
  },
  grateful: {
    key: 'grateful',
    label: 'Grateful',
    color: '#cbb36a',
    soft: 'rgba(203, 179, 106, 0.14)',
    valence: 1.5,
    keywords: [
      'grateful', 'thankful', 'appreciate', 'warm', 'dinner', 'friend', 'friends',
      'family', 'mom', 'dad', 'sister', 'brother', 'partner', 'laughed', 'laughing',
      'kind', 'kindness', 'lucky', 'together', 'hug', 'gift', 'remembered', 'shared',
      'evening', 'sunset', 'smile', 'good talk', 'glad', 'grateful for', 'support',
      // Hinglish & Hindi
      'shukriya', 'dhanyavaad', 'dhanyawad', 'khushi', 'khush', 'apne', 'parivaar',
      'dost', 'doston', 'hansi', 'pyaar', 'pyar', 'mummy', 'papa', 'bahut accha',
      'शुक्रिया', 'धन्यवाद', 'खुशी', 'खुश', 'आभारी', 'हँसी', 'प्यार', 'परिवार', 'दोस्त', 'बहुत अच्छा',
    ],
  },
  reflective: {
    key: 'reflective',
    label: 'Reflective',
    color: '#7c98b6',
    soft: 'rgba(124, 152, 182, 0.14)',
    valence: 0.15,
    keywords: [
      'thinking', 'thought', 'wondering', 'wonder', 'realized', 'noticed', 'maybe',
      'change', 'changing', 'next year', 'memory', 'memories', 'pattern', 'question',
      'honest', 'journal', 'looking back', 'meaning', 'direction', 'shift', 'curious',
      'rain', 'rainy', 'nostalgic', 'quietly', 'uncertain', 'figuring out', 'perspective',
      'pause', 'paused', 'slow down', 'chapter',
      // Hinglish & Hindi
      'socha', 'soch', 'soch raha', 'soch rahi', 'lagta hai', 'ehsaas', 'samajh aaya',
      'yaad', 'zindagi', 'badlav', 'baarish', 'barish', 'kuch ajeeb', 'shayad',
      'सोचा', 'सोच', 'लगता है', 'एहसास', 'समझ आया', 'याद', 'ज़िंदगी', 'जिंदगी', 'बदलाव', 'बारिश', 'शायद',
    ],
  },
  stressed: {
    key: 'stressed',
    label: 'Stressed',
    color: '#cf765c',
    soft: 'rgba(207, 118, 92, 0.14)',
    valence: -1.1,
    keywords: [
      'stressed', 'anxious', 'overwhelmed', 'busy', 'deadline', 'deadlines', 'late',
      'behind', 'rush', 'rushed', 'tense', 'pressure', 'hard day', 'frustrated',
      'meeting', 'meetings', 'inbox', 'noise', 'noisy', 'stretched', 'headache',
      'scattered', 'tight', 'worried', 'worry', 'drained', 'exhausted', 'messy',
      'conflict', 'argument', 'spinning',
      // Hinglish & Hindi
      'tension', 'pareshan', 'pareshaan', 'thakan', 'zyada kaam', 'bhaag daud',
      'bhagdaud', 'gussa', 'chidchid', 'jhanjhat', 'dabav', 'dabaav', 'bahut busy',
      'sar dard', 'dimag kharab', 'chinta',
      'तनाव', 'परेशान', 'थकान', 'ज़्यादा काम', 'ज्यादा काम', 'भागदौड़', 'गुस्सा', 'चिंता', 'दबाव', 'झंझट', 'सिरदर्द',
    ],
  },
  low: {
    key: 'low',
    label: 'Low',
    color: '#948ea6',
    soft: 'rgba(148, 142, 166, 0.14)',
    valence: -1.75,
    keywords: [
      'tired', 'heavy', 'sad', 'lonely', 'down', 'empty', 'flat', 'numb', 'miss',
      'missing', 'disappointed', 'rough', 'foggy', 'burnout', 'burnt out', 'sleepy',
      "couldn't sleep", 'could not sleep', 'insomnia', 'grey', 'gray', 'stuck', 'lost',
      'low energy', 'discouraged', 'ache', 'weary', 'off today',
      // Hinglish & Hindi
      'udaas', 'udas', 'akela', 'akeli', 'bura laga', 'man nahi', 'mann nahi',
      'neend nahi', 'thak gaya', 'thak gayi', 'bojh', 'niraash', 'nirash', 'khaali',
      'bimaar', 'bimar', 'dukh', 'dukhi',
      'उदास', 'अकेला', 'अकेली', 'बुरा लगा', 'मन नहीं', 'नींद नहीं', 'थक गया', 'थक गई', 'बोझ', 'निराश', 'खाली', 'दुखी', 'बीमार',
    ],
  },
};

export const MOOD_ORDER: MoodKey[] = [
  'grounded',
  'energized',
  'grateful',
  'reflective',
  'stressed',
  'low',
];

export function inferMoodFromText(text: string): MoodKey {
  const normalized = normalizeJournalText(text);
  if (!normalized.trim()) return 'reflective';

  const scores: Record<MoodKey, number> = {
    grounded: 0,
    energized: 0,
    grateful: 0,
    reflective: 0.25, // slight default tie-breaker for calm journaling
    stressed: 0,
    low: 0,
  };

  for (const moodKey of MOOD_ORDER) {
    const meta = MOODS[moodKey];
    for (const phrase of meta.keywords) {
      const hits = countTermMatches(normalized, phrase, 3);
      if (hits > 0) {
        scores[moodKey] += phrase.includes(' ') ? hits * 2.2 : hits * 1.15;
      }
    }
  }

  let best: MoodKey = 'reflective';
  let bestScore = -1;
  for (const moodKey of MOOD_ORDER) {
    if (scores[moodKey] > bestScore) {
      bestScore = scores[moodKey];
      best = moodKey;
    }
  }
  return best;
}
