export interface DailyPrompt {
  en: string;
  hi: string;
}

/** Quiet, unhurried prompts for days you want a gentle starting point. */
export const DAILY_PROMPTS: DailyPrompt[] = [
  {
    en: 'What moment from today is still sitting with you?',
    hi: 'Aaj ka kaunsa pal abhi bhi dimag mein ghoom raha hai?',
  },
  {
    en: 'Where did your energy rise today, and what quietly drained it?',
    hi: 'Aaj kis cheez se energy badhi, aur kisne thaka diya?',
  },
  {
    en: 'Who crossed your mind or made the day a little lighter?',
    hi: 'Aaj kiski yaad aayi ya kisse baat karke halka laga?',
  },
  {
    en: 'If you kept just one sentence from today, what would it be?',
    hi: 'Agar aaj ke din ki sirf ek line yaad rakhni ho, toh kya hogi?',
  },
  {
    en: 'What did you say no to, or wish you had said no to?',
    hi: 'Aaj kis baat ko mana kiya, ya karna chahte the?',
  },
  {
    en: 'What small thing went quietly right today?',
    hi: 'Aaj kaunsi chhoti cheez bina shor ke theek ho gayi?',
  },
  {
    en: 'What is one thing you want to leave behind before tomorrow starts?',
    hi: 'Kal shuru hone se pehle aaj ki kaunsi chinta yahin chhodna chahte ho?',
  },
  {
    en: 'How did your body actually feel today — rested, tense, or steady?',
    hi: 'Aaj shareer aur neend kaisi rahi — aaram tha ya thakan?',
  },
  {
    en: 'Did you notice any old pattern repeating today?',
    hi: 'Kya aaj koi purana pattern dobara nazar aaya?',
  },
  {
    en: 'What are you quietly looking forward to this week?',
    hi: 'Is hafte kis chhoti cheez ka intezaar hai?',
  },
  {
    en: 'Which conversation today felt honest or unfinished?',
    hi: 'Aaj ki kaunsi baat dil se hui ya adhuri lagi?',
  },
  {
    en: 'What would make tomorrow feel 10% calmer?',
    hi: 'Kal ko thoda aur shaant banane ke liye kya badal sakte ho?',
  },
];

/** Deterministic starting prompt index for a given YYYY-MM-DD key. */
export function getDailyPromptIndex(dateKey: string): number {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % DAILY_PROMPTS.length;
}
