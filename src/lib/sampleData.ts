import type { JournalEntry, MoodKey } from '../types';
import { fallbackPeaks } from './audioRecorder';
import { parseDateKey } from './dateUtils';
import { analyzeTranscript } from './recapEngine';

interface SeedDraft {
  date: string;
  duration: number;
  hour: number;
  minute: number;
  mood: MoodKey;
  transcript: string;
}

/**
 * Curated sample journal entries across Sep–Dec 2026.
 * Intentionally leaves 2026-12-20 (today) empty so the primary record stage is ready.
 */
const SEED_DRAFTS: SeedDraft[] = [
  // September 2026 (5 entries)
  {
    date: '2026-09-05',
    duration: 142,
    hour: 22,
    minute: 14,
    mood: 'grounded',
    transcript:
      'Took a slow walk around the lake before dinner and left my phone on airplane mode the whole time. Work felt quieter today after I cleaned up my project notes. I made ginger tea around nine and realized how much calmer the evening feels when I do not open email after sunset.',
  },
  {
    date: '2026-09-12',
    duration: 196,
    hour: 21,
    minute: 48,
    mood: 'stressed',
    transcript:
      'Three back-to-back design meetings threw off my morning and left me chasing a tight client deadline all afternoon. I felt tense and scattered by four o clock, though shipping the rough prototype before leaving the desk brought some relief. Tomorrow I want to protect the first two hours with no meetings.',
  },
  {
    date: '2026-09-18',
    duration: 164,
    hour: 22,
    minute: 31,
    mood: 'grateful',
    transcript:
      'Maya came over for dinner and we cooked roasted pumpkin soup while listening to an old jazz record. We laughed about how seriously we took our twenty-something plans. I am grateful for friends who let a quiet evening stay effortless and warm without trying to fill every pause.',
  },
  {
    date: '2026-09-24',
    duration: 128,
    hour: 23,
    minute: 5,
    mood: 'reflective',
    transcript:
      'Rain tapped against the balcony window most of the evening. I kept thinking about the direction of next year and whether I want more calm depth instead of saying yes to every small project. Nothing urgent is decided yet, just noticed the question keeps resurfacing.',
  },
  {
    date: '2026-09-29',
    duration: 185,
    hour: 21,
    minute: 52,
    mood: 'energized',
    transcript:
      'Finally finished the design system audit and ran five kilometers along the park trail right after. My energy felt unusually clear all day. It is funny how moving outside resets both work momentum and how I think about the rest of the week.',
  },

  // October 2026 (6 entries)
  {
    date: '2026-10-04',
    duration: 151,
    hour: 22,
    minute: 8,
    mood: 'grounded',
    transcript:
      'Quiet Sunday reading two chapters of a history essay with morning coffee on the porch. I tidied the desk, watered the plants, and slept well for the first time since Tuesday. Slow weekends keep paying back the whole week ahead.',
  },
  {
    date: '2026-10-09',
    duration: 212,
    hour: 22,
    minute: 40,
    mood: 'stressed',
    transcript:
      'The release slipped by two days and my inbox stayed loud until almost eight. Felt behind on small promises and got a mild headache from staring at screens too long. I need to simplify the priority list tomorrow instead of carrying every open thread at once.',
  },
  {
    date: '2026-10-14',
    duration: 173,
    hour: 21,
    minute: 26,
    mood: 'energized',
    transcript:
      'We launched the autumn release and the team review went better than expected. For the first time in a month I felt proud enough to close the laptop early and grab filter coffee with Arjun. Solid progress feels good when it comes from steady work.',
  },
  {
    date: '2026-10-19',
    duration: 138,
    hour: 23,
    minute: 12,
    mood: 'low',
    transcript:
      'Grey afternoon and low energy from the moment the alarm went off. I missed home a bit after a short call with Mom and ended up feeling foggy through the evening. Did not force much tonight, just folded laundry and went to bed early.',
  },
  {
    date: '2026-10-24',
    duration: 204,
    hour: 22,
    minute: 2,
    mood: 'grateful',
    transcript:
      'Weekend train ride out to the hills with Rohan and Priya. We walked the ridge trail before sunset and found a tiny bakery on the way back to the station. Feeling lucky to have a whole Saturday outdoors away from noise and deadlines.',
  },
  {
    date: '2026-10-30',
    duration: 162,
    hour: 22,
    minute: 45,
    mood: 'reflective',
    transcript:
      'Looking back at October, the weeks where I kept my mornings offline felt twice as steady. I realized I mistake constant busyness for momentum. Maybe November is about picking one clear priority per morning and letting the rest wait.',
  },

  // November 2026 (7 entries)
  {
    date: '2026-11-03',
    duration: 147,
    hour: 21,
    minute: 38,
    mood: 'grounded',
    transcript:
      'Started the month with a twenty-minute morning walk and a clean notebook page. Work stayed focused without rushing. Cooked simple garlic noodles at home and read for an hour before sleep instead of scrolling.',
  },
  {
    date: '2026-11-07',
    duration: 189,
    hour: 22,
    minute: 19,
    mood: 'grateful',
    transcript:
      'Hosted dinner for family on Saturday and Dad brought the old photo albums from the nineties. We spent hours laughing at the kitchen table over tea. Moments like that make the apartment feel completely alive.',
  },
  {
    date: '2026-11-11',
    duration: 158,
    hour: 22,
    minute: 54,
    mood: 'stressed',
    transcript:
      'Back-to-back client reviews pulled me in four directions today and I felt stretched thin by lunch. One tough conversation about boundaries made me uncomfortable, though I am glad I said no to taking on extra scope right before December.',
  },
  {
    date: '2026-11-16',
    duration: 176,
    hour: 21,
    minute: 44,
    mood: 'energized',
    transcript:
      'Everything clicked during my deep-work block this morning. Sketched out the entire navigation model before noon and still had energy for an evening run in cool air. This is the rhythm I want to carry into the end of the year.',
  },
  {
    date: '2026-11-21',
    duration: 134,
    hour: 23,
    minute: 8,
    mood: 'low',
    transcript:
      'Slept poorly last night and carried a heavy, flat mood through most of Saturday. Cancelled brunch plans because I needed silence and stayed indoors with a warm blanket and an old film. Rest felt honest instead of guilty.',
  },
  {
    date: '2026-11-25',
    duration: 168,
    hour: 22,
    minute: 11,
    mood: 'reflective',
    transcript:
      'Took a quiet evening bike ride through the older neighborhood streets and thought about how much changed since January. I stopped worrying about fitting someone else’s timeline. Saying no earlier in the month genuinely opened up breathing room.',
  },
  {
    date: '2026-11-29',
    duration: 192,
    hour: 21,
    minute: 58,
    mood: 'grounded',
    transcript:
      'Wrapped up November by reviewing my notes and resetting the apartment. Walked to the farmers market for oranges and coffee beans, then spent the afternoon practicing piano slowly. Settled and ready for December.',
  },

  // December 2026 (8 entries — leaving Dec 20 open for Today)
  {
    date: '2026-12-02',
    duration: 154,
    hour: 22,
    minute: 5,
    mood: 'grounded',
    transcript:
      'Crisp morning air and a calm start to December. Made hot masala chai, cleared out lingering errands, and kept the desk simple with only one project brief open. My sleep routine has finally been consistent for a week.',
  },
  {
    date: '2026-12-05',
    duration: 215,
    hour: 22,
    minute: 34,
    mood: 'energized',
    transcript:
      'Wrapped the final milestone prototype ahead of schedule and shared the demo with the team. Everyone seemed genuinely relieved by how clean the flow looked. Celebrated with a brisk evening walk across the bridge and a bright mood all night.',
  },
  {
    date: '2026-12-08',
    duration: 141,
    hour: 21,
    minute: 49,
    mood: 'stressed',
    transcript:
      'Year-end inbox pileup caught me off guard and two last-minute review calls dragged past six. I felt drained and impatient while cooking dinner, though writing down a short plan for tomorrow helped loosen the tension.',
  },
  {
    date: '2026-12-11',
    duration: 179,
    hour: 22,
    minute: 22,
    mood: 'grateful',
    transcript:
      'Caught up with Claire and Sam over late coffee near the old bookstore. We talked openly about what actually mattered this year—mostly slow dinners, good health, and honest friends. I walked home feeling deeply warm and grateful.',
  },
  {
    date: '2026-12-13',
    duration: 163,
    hour: 21,
    minute: 31,
    mood: 'grounded',
    transcript:
      'Spent Sunday afternoon offline reading a book about architecture and listening to rain taper into cool dusk. Packed a small bag for a quiet holiday drive next week. Easy, unhurried days feel like the real luxury now.',
  },
  {
    date: '2026-12-15',
    duration: 188,
    hour: 22,
    minute: 17,
    mood: 'reflective',
    transcript:
      'Reviewed my autumn notes before bed and noticed a clear pattern: nearly every stressed day traced back to skipping my morning walk or letting meetings fill the entire day. Realizing that pattern feels like a useful gift to bring into 2027.',
  },
  {
    date: '2026-12-17',
    duration: 146,
    hour: 22,
    minute: 41,
    mood: 'energized',
    transcript:
      'Cleared the last work sprint before the break and took an early morning run while the streets were still quiet. Feeling lighter, proud of the boundaries I held this winter, and excited to finally unplug for a full week.',
  },
  {
    date: '2026-12-19',
    duration: 172,
    hour: 22,
    minute: 28,
    mood: 'grateful',
    transcript:
      'Slow Saturday market run for bread and winter fruit, then called Mom and Sister for almost an hour. The apartment smells like roasted coffee and cinnamon. Tomorrow I want to sit down, record a quiet year-end note, and keep things gentle.',
  },
];

const MOOD_CHORDS: Record<MoodKey, number[]> = {
  grounded: [196.0, 246.94, 293.66],   // G major calm
  energized: [261.63, 329.63, 392.0],  // C major warm
  grateful: [220.0, 277.18, 329.63],   // A major soft
  reflective: [220.0, 261.63, 329.63], // A minor quiet
  stressed: [196.0, 233.08, 293.66],   // G minor muted
  low: [164.81, 196.0, 246.94],        // E minor deep
};

/** Generates a gentle 6-second ambient PCM WAV chord so sample playback & scrubbing work offline. */
export function synthesizeMoodWav(mood: MoodKey, seed: number): Blob {
  const sampleRate = 8000;
  const seconds = 6;
  const numSamples = sampleRate * seconds;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const freqs = MOOD_CHORDS[mood];
  const detune = ((seed % 7) - 3) * 0.6;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Soft fade in/out + gentle pulsing envelope resembling tape tone
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (seconds - t) / 1.1);
    const swell = 0.65 + 0.35 * Math.sin((t * Math.PI * 2) / 3.2 + seed);
    let sample = 0;
    for (let f = 0; f < freqs.length; f++) {
      sample += Math.sin(2 * Math.PI * (freqs[f] + detune) * t) / freqs.length;
    }
    const pcm = Math.max(-1, Math.min(1, sample * 0.22 * fadeIn * fadeOut * swell));
    view.setInt16(44 + i * 2, Math.round(pcm * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function buildSampleSeed(): { entries: JournalEntry[]; audioMap: Map<string, Blob> } {
  const audioMap = new Map<string, Blob>();
  const entries: JournalEntry[] = SEED_DRAFTS.map((draft, idx) => {
    const dt = parseDateKey(draft.date);
    dt.setHours(draft.hour, draft.minute, 0, 0);
    const analysis = analyzeTranscript(draft.transcript, draft.mood, true);
    const blob = synthesizeMoodWav(draft.mood, idx + 3);
    audioMap.set(draft.date, blob);

    return {
      date: draft.date,
      createdAt: dt.getTime(),
      updatedAt: dt.getTime(),
      duration: draft.duration,
      mimeType: 'audio/wav',
      peaks: fallbackPeaks(72, (idx + 1) * 137),
      transcript: draft.transcript,
      wordCount: analysis.wordCount,
      transcriptionStatus: 'complete',
      mood: draft.mood,
      moodOverride: false,
      primaryCategory: analysis.primaryCategory,
      categoryOverride: false,
      categoryBreakdown: analysis.categoryBreakdown,
      categorizedMoments: analysis.categorizedMoments,
      themes: analysis.themes,
      highlight: analysis.highlight,
      isSample: true,
      hasAudio: true,
    };
  });

  return { entries, audioMap };
}
