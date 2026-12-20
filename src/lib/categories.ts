import type { CategoryKey, MomentKind } from '../types';

export interface CategoryMeta {
  key: CategoryKey;
  label: string;
  shortLabel: string;
  color: string;
  soft: string;
  description: string;
  keywords: string[];
  /** Multi-word phrases carry higher signal than single tokens. */
  phrases: string[];
}

export const CATEGORIES: Record<CategoryKey, CategoryMeta> = {
  work: {
    key: 'work',
    label: 'Work & career',
    shortLabel: 'Work',
    color: '#c98a5b',
    soft: 'rgba(201, 138, 91, 0.14)',
    description: 'Projects, meetings, deadlines, shipping, and team updates',
    phrases: [
      'deep work', 'design system', 'client deadline', 'client review', 'team review',
      'review call', 'review calls', 'back to back', 'close the laptop', 'work sprint',
      'no meetings', 'open email', 'milestone prototype', 'extra scope', 'project brief',
      'project notes', 'navigation model', 'autumn release',
      // Hinglish & Hindi
      'kaam khatam', 'kaam zyada', 'bahut kaam', 'office mein', 'office se', 'client call',
      'काम ज़्यादा', 'काम ज्यादा', 'काम ख़त्म', 'काम खत्म', 'बहुत काम', 'ऑफिस में', 'दफ़्तर में',
    ],
    keywords: [
      'work', 'working', 'project', 'projects', 'meeting', 'meetings', 'deadline', 'deadlines',
      'client', 'clients', 'team', 'review', 'reviews', 'launch', 'launched', 'shipped',
      'shipping', 'release', 'sprint', 'prototype', 'demo', 'design', 'code', 'coding',
      'office', 'laptop', 'email', 'inbox', 'scope', 'presentation', 'deck', 'boss',
      'manager', 'colleague', 'colleagues', 'interview', 'job', 'career', 'task', 'tasks',
      'audit', 'brief', 'busyness',
      // Hinglish & Hindi
      'kaam', 'naukri', 'kaamkaaj', 'dhanda', 'business',
      'काम', 'ऑफिस', 'दफ़्तर', 'दफ्तर', 'नौकरी', 'बॉस', 'मीटिंग', 'क्लाइंट', 'प्रोजेक्ट', 'डेडलाइन', 'टीम',
    ],
  },
  people: {
    key: 'people',
    label: 'People & relationships',
    shortLabel: 'People',
    color: '#cbb36a',
    soft: 'rgba(203, 179, 106, 0.14)',
    description: 'Friends, family, conversations, dinners, and catch-ups',
    phrases: [
      'came over', 'caught up', 'catch up', 'good talk', 'hosted dinner', 'called mom',
      'call with mom', 'old photo', 'photo albums', 'over tea', 'late coffee', 'filter coffee',
      'honest friends', 'brunch plans', 'tough conversation', 'saying no', 'missed home',
      // Hinglish & Hindi
      'baat ki', 'baat hui', 'ghar wale', 'doston ke saath', 'dost ke saath', 'mummy se',
      'papa se', 'maa se', 'behen se', 'bhai se', 'milne gaya', 'milne gayi', 'saath dinner', 'se mila', 'se mili',
      'बात हुई', 'बात की', 'मम्मी से', 'पापा से', 'दोस्तों के साथ', 'परिवार के साथ', 'मिलने गया', 'मिलने गई', 'से मिला', 'से मिली',
    ],
    keywords: [
      'friend', 'friends', 'family', 'mom', 'mother', 'dad', 'father', 'parents',
      'sister', 'brother', 'partner', 'wife', 'husband', 'kid', 'kids', 'maya', 'arjun',
      'rohan', 'priya', 'claire', 'sam', 'elena', 'dinner', 'brunch', 'visited', 'hosted',
      'laughed', 'laughing', 'talked', 'talk', 'talking', 'conversation', 'birthday',
      'party', 'together', 'hug', 'gift', 'someone', 'relationship', 'relationships',
      'kindness', 'support', 'date', 'neighbor', 'neighbors', 'texted', 'met',
      // Hinglish & Hindi
      'mummy', 'papa', 'maa', 'bhai', 'behen', 'dost', 'doston', 'parivaar', 'yaar',
      'rishte', 'rishtedaar', 'shadi', 'shaadi', 'mile', 'milna', 'biwi', 'pati', 'bache', 'bacche',
      'मम्मी', 'पापा', 'माँ', 'भाई', 'बहन', 'दोस्त', 'दोस्तों', 'परिवार', 'घरवाले', 'रिश्ते', 'रिश्तेदार', 'यार', 'शादी', 'मिले',
    ],
  },
  health: {
    key: 'health',
    label: 'Health & movement',
    shortLabel: 'Health',
    color: '#6ba88a',
    soft: 'rgba(107, 168, 138, 0.14)',
    description: 'Walks, runs, sleep, rest, energy, and physical wellbeing',
    phrases: [
      'morning walk', 'slow walk', 'evening run', 'brisk evening', 'park trail', 'ridge trail',
      'bike ride', 'slept well', 'slept poorly', 'sleep routine', 'went to bed', 'low energy',
      'headache', 'good health', 'moving outside', 'morning run', 'five kilometers',
      'alarm went off', 'cool air', 'crisp morning air',
      // Hinglish & Hindi
      'neend nahi', 'neend acchi', 'sar dard', 'sir dard', 'pet dard', 'subah walk',
      'thak gaya', 'thak gayi', 'paani piya', 'sehat acchi', 'subah utha', 'subah uthi',
      'नींद नहीं', 'नींद अच्छी', 'सिर दर्द', 'सिरदर्द', 'पेट दर्द', 'थक गया', 'थक गई', 'सुबह उठा', 'सुबह उठी',
    ],
    keywords: [
      'walk', 'walked', 'walking', 'run', 'ran', 'running', 'hike', 'hiking', 'trail',
      'bike', 'cycling', 'swim', 'swimming', 'gym', 'workout', 'exercise', 'stretch',
      'yoga', 'sleep', 'slept', 'sleeping', 'nap', 'rest', 'rested', 'energy', 'tired',
      'exhausted', 'drained', 'fatigue', 'sick', 'doctor', 'health', 'healthy',
      'body', 'breath', 'breathing', 'water', 'hydration', 'outdoors', 'outside', 'kilometers',
      'steps', 'fitness', 'foggy', 'weary', 'burnout', 'recharged',
      // Hinglish & Hindi
      'neend', 'soya', 'soyi', 'tabiyat', 'bimar', 'bimaar', 'dard', 'dawai', 'dawa',
      'sehat', 'kasrat', 'thakan', 'paani', 'pani', 'bukhar', 'zukam', 'khansi',
      'नींद', 'सोया', 'सोई', 'तबीयत', 'बीमार', 'दर्द', 'डॉक्टर', 'दवाई', 'दवा', 'सेहत', 'कसरत', 'योग', 'व्यायाम', 'टहलना', 'वॉक', 'जिम', 'पानी', 'बुखार',
    ],
  },
  home: {
    key: 'home',
    label: 'Home & errands',
    shortLabel: 'Home',
    color: '#8ea39d',
    soft: 'rgba(142, 163, 157, 0.14)',
    description: 'Cooking, apartment resets, groceries, chores, and daily routines',
    phrases: [
      'farmers market', 'market run', 'tidied the desk', 'watered the plants', 'folded laundry',
      'cooked simple', 'cooking dinner', 'ginger tea', 'masala chai', 'morning coffee',
      'roasted coffee', 'pumpkin soup', 'garlic noodles', 'resetting the apartment',
      'lingering errands', 'kitchen table', 'balcony window', 'packed a small bag',
      // Hinglish & Hindi
      'khana banaya', 'khana khaya', 'ghar ka kaam', 'chai banayi', 'chai pi', 'safai ki',
      'kapde dhoye', 'sabzi laya', 'sabzi layi', 'bazaar gaya', 'bazaar gayi',
      'खाना बनाया', 'खाना खाया', 'घर का काम', 'चाय बनाई', 'चाय पी', 'सफ़ाई की', 'सफाई की', 'कपड़े धोए', 'सब्ज़ी', 'बाज़ार गया', 'बाज़ार गई',
    ],
    keywords: [
      'home', 'house', 'apartment', 'room', 'kitchen', 'desk', 'balcony', 'porch',
      'cooked', 'cooking', 'cook', 'meal', 'meals', 'soup', 'noodles', 'bread', 'fruit',
      'oranges', 'coffee', 'tea', 'chai', 'groceries', 'grocery', 'market', 'errand',
      'errands', 'laundry', 'cleaned', 'cleaning', 'clean', 'tidied', 'tidy', 'organized',
      'dishes', 'plants', 'cinnamon', 'bakery', 'chores', 'shopping', 'buy', 'bought',
      'delivery', 'repair', 'fixed', 'routine',
      // Hinglish & Hindi
      'ghar', 'khana', 'sabzi', 'roti', 'dal', 'chawal', 'nashta', 'safai', 'jhadu',
      'kapde', 'bazaar', 'bazar', 'dukaan', 'kirana', 'paudhe', 'rasoi', 'bartan',
      'घर', 'खाना', 'रोटी', 'दाल', 'चावल', 'चाय', 'नाश्ता', 'सफ़ाई', 'सफाई', 'कपड़े', 'बाज़ार', 'बाजार', 'दुकान', 'किराना', 'रसोई', 'पौधे', 'बर्तन',
    ],
  },
  mind: {
    key: 'mind',
    label: 'Mind & reflection',
    shortLabel: 'Mind',
    color: '#7c98b6',
    soft: 'rgba(124, 152, 182, 0.14)',
    description: 'Inner check-ins, emotions, patterns, boundaries, and clarity',
    phrases: [
      'looking back', 'stopped worrying', 'breathing room', 'clear pattern', 'open thread',
      'airplane mode', 'left my phone', 'instead of scrolling', 'real luxury', 'unplugged',
      'quietly', 'held this winter', 'felt calmer', 'honest instead of guilty',
      'small promises', 'letting go', 'let go', 'slow down', 'kept resurfacing',
      'year end note', 'voice note', 'keep things gentle', 'feeling lighter',
      // Hinglish & Hindi
      'samajh aaya', 'bura laga', 'accha laga', 'acha laga', 'man nahi', 'mann nahi',
      'soch raha', 'soch rahi', 'dimag kharab', 'dil halka', 'chain mila', 'man halka',
      'समझ आया', 'बुरा लगा', 'अच्छा लगा', 'मन नहीं', 'सोच रहा', 'सोच रही', 'दिल हल्का', 'मन हल्का',
    ],
    keywords: [
      'realized', 'noticed', 'pattern', 'patterns', 'thinking', 'thought', 'thoughts',
      'wondering', 'wonder', 'question', 'reflection', 'reflective', 'journal', 'notes',
      'calm', 'calmer', 'peaceful', 'quiet', 'silence', 'still', 'stillness', 'mind',
      'mental', 'stress', 'stressed', 'anxious', 'overwhelmed', 'tense', 'tension',
      'scattered', 'impatient', 'guilty', 'relief', 'relieved', 'grateful', 'thankful',
      'mood', 'heavy', 'flat', 'sad', 'lonely', 'boundary', 'boundaries', 'meaning',
      'perspective', 'honest', 'memory', 'memories', 'chapter', 'reset', 'offline', 'phone',
      // Hinglish & Hindi
      'dimag', 'dimagh', 'mann', 'soch', 'socha', 'ehsaas', 'shaanti', 'shanti', 'sukun',
      'sukoon', 'pareshan', 'pareshaan', 'udaas', 'udas', 'gussa', 'khush', 'khushi',
      'dhyan', 'meditation', 'chinta', 'akelapan',
      'दिमाग', 'मन', 'सोच', 'सोचा', 'एहसास', 'समझ', 'शांति', 'सुकून', 'तनाव', 'परेशान', 'उदास', 'गुस्सा', 'खुश', 'खुशी', 'ध्यान', 'चिंता', 'अकेला',
    ],
  },
  learning: {
    key: 'learning',
    label: 'Learning & craft',
    shortLabel: 'Learning',
    color: '#a38cb3',
    soft: 'rgba(163, 140, 179, 0.14)',
    description: 'Reading, music, writing, films, museums, and creative study',
    phrases: [
      'history essay', 'practicing piano', 'old bookstore', 'jazz record', 'old film',
      'two chapters', 'sketched out', 'clean notebook', 'architecture',
      // Hinglish & Hindi
      'kitab padhi', 'kitaab padhi', 'gaana suna', 'film dekhi', 'movie dekhi', 'kuch seekha',
      'किताब पढ़ी', 'गाना सुना', 'फिल्म देखी', 'फ़िल्म देखी', 'कुछ सीखा',
    ],
    keywords: [
      'book', 'books', 'bookstore', 'read', 'reading', 'chapter', 'chapters', 'essay',
      'article', 'podcast', 'course', 'study', 'studying', 'learned', 'learn', 'learning',
      'notebook', 'write', 'writing', 'sketch', 'sketched', 'draw', 'drawing', 'paint',
      'piano', 'guitar', 'music', 'album', 'record', 'song', 'jazz', 'film', 'movie',
      'documentary', 'museum', 'gallery', 'architecture', 'craft', 'creative', 'idea', 'ideas',
      // Hinglish & Hindi
      'kitaab', 'kitab', 'padha', 'padhi', 'padhai', 'exam', 'class', 'lecture', 'seekha',
      'gaana', 'gana', 'sangeet', 'likha', 'diary', 'kala',
      'किताब', 'पढ़ा', 'पढ़ी', 'पढ़ाई', 'परीक्षा', 'क्लास', 'सीखा', 'सीखना', 'गाना', 'संगीत', 'फ़िल्म', 'फिल्म', 'लिखा', 'कला', 'नोटबुक',
    ],
  },
  money: {
    key: 'money',
    label: 'Plans & finances',
    shortLabel: 'Plans',
    color: '#9ea6b5',
    soft: 'rgba(158, 166, 181, 0.14)',
    description: 'Finances, budgeting, long-range decisions, and next-year goals',
    phrases: [
      'next year', 'priority list', 'one clear priority', 'short plan', 'direction of next year',
      'save money', 'paid off', 'monthly budget',
      // Hinglish & Hindi
      'agle saal', 'aage ka plan', 'paise bachaye', 'zyada kharcha', 'bill bhara', 'rent diya',
      'अगले साल', 'आगे का प्लान', 'पैसे बचाए', 'खर्च ज़्यादा', 'बिल भरा', 'किराया दिया',
    ],
    keywords: [
      'money', 'budget', 'budgets', 'spend', 'spending', 'save', 'saving',
      'savings', 'salary', 'income', 'bill', 'bills', 'tax', 'taxes', 'invest',
      'investing', 'rent', 'cost', 'price', 'paid', 'pay', 'invoice', 'finance',
      'finances', 'financial', 'expense', 'expenses', 'plan', 'plans', 'planning',
      'goal', 'goals', 'decision', 'decided', 'future', 'direction', 'timeline',
      'priority', 'priorities', 'move', 'moving', 'relocate', 'simplify',
      // Hinglish & Hindi
      'paise', 'paisa', 'rupaye', 'rupee', 'kharcha', 'kharch', 'bachat', 'kiraya',
      'tankhwa', 'udhaar', 'emi', 'loan', 'faisla', 'yojana', 'lakshya',
      'पैसे', 'पैसा', 'रुपये', 'ख़र्च', 'खर्च', 'ख़र्चा', 'बचत', 'बजट', 'बिल', 'किराया', 'तनख़्वाह', 'सैलरी', 'उधार', 'लोन', 'निवेश', 'योजना', 'फ़ैसला', 'फैसला', 'लक्ष्य',
    ],
  },
  leisure: {
    key: 'leisure',
    label: 'Rest & leisure',
    shortLabel: 'Leisure',
    color: '#cf8b6b',
    soft: 'rgba(207, 139, 107, 0.14)',
    description: 'Weekends, travel, outings, slow afternoons, and downtime',
    phrases: [
      'train ride', 'weekend train', 'quiet sunday', 'slow weekends', 'slow saturday',
      'holiday drive', 'whole saturday', 'across the bridge', 'before sunset',
      'warm blanket', 'unplug for a full week', 'tiny bakery', 'lake before dinner',
      'older neighborhood', 'saturday market',
      // Hinglish & Hindi
      'ghoomne gaya', 'ghoomne gayi', 'ghumne gaya', 'ghumne gayi', 'bahar gaya', 'bahar gayi',
      'chai peene', 'long drive', 'masti ki', 'aaram kiya', 'chhutti thi',
      'घूमने गया', 'घूमने गई', 'बाहर गया', 'बाहर गई', 'चाय पीने', 'आराम किया', 'छुट्टी थी',
    ],
    keywords: [
      'weekend', 'sunday', 'saturday', 'holiday', 'vacation', 'trip', 'travel', 'train',
      'flight', 'airport', 'drive', 'drove', 'road', 'hills', 'beach', 'coast', 'lake',
      'park', 'bridge', 'station', 'hotel', 'cabin', 'cafe', 'bakery', 'restaurant',
      'sunset', 'rain', 'rainy', 'dusk', 'blanket', 'game', 'games', 'hobby', 'fun',
      'celebrated', 'relax', 'relaxed', 'unplug', 'break', 'unhurried', 'luxury', 'slow',
      // Hinglish & Hindi
      'ghoomne', 'ghumne', 'ghooma', 'ghumi', 'safar', 'gaadi', 'gadi', 'chhutti', 'chutti',
      'itwaar', 'ravivar', 'shanivar', 'baarish', 'barish', 'masti', 'baithak', 'shaam',
      'घूमने', 'घूमा', 'सफ़र', 'सफर', 'ट्रिप', 'ट्रेन', 'गाड़ी', 'छुट्टी', 'रविवार', 'शनिवार', 'बारिश', 'शाम', 'मस्ती', 'टहला',
    ],
  },
};

export const CATEGORY_ORDER: CategoryKey[] = [
  'work',
  'people',
  'health',
  'home',
  'mind',
  'learning',
  'money',
  'leisure',
];

export const MOMENT_KIND_LABELS: Record<MomentKind, string> = {
  event: 'Happened',
  plan: 'Plan',
  reflection: 'Reflection',
};
