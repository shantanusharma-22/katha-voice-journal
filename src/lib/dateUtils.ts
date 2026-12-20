const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const toDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const getTodayKey = () => toDateKey(new Date());
export const parseDateKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, 12); };

export const formatLongDate = (k: string) => { const d = parseDateKey(k); return `${WEEKDAYS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const formatMediumDate = (k: string) => { const d = parseDateKey(k); return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const formatShortDate = (k: string) => { const d = parseDateKey(k); return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`; };
export const formatWeekday = (k: string) => WEEKDAYS[parseDateKey(k).getDay()];
export const formatMonthTitle = (y: number, m: number) => `${MONTH_NAMES[m]} ${y}`;
export const formatMonthKey = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;
export const parseMonthKey = (mk: string) => { const [y, m] = mk.split('-').map(Number); return { year: y, monthIndex: (m || 1) - 1 }; };
export const getShortMonthName = (m: number) => SHORT_MONTHS[m];
export const getFullMonthName = (m: number) => MONTH_NAMES[m];
export const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
export const getDaysInYear = (y: number) => ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365);
export const getMondayBasedDay = (d: Date) => (d.getDay() + 6) % 7;

export const formatDuration = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const formatDurationHuman = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${r >= 30 ? m + 1 : m}m` : `${r}s`;
};

export const formatClockTime = (ts: number) => {
  const d = new Date(ts), h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export function computeLongestStreak(dateKeys: string[]): number {
  const uniq = Array.from(new Set(dateKeys)).sort();
  let best = uniq.length ? 1 : 0, cur = 1;
  for (let i = 1; i < uniq.length; i++) {
    const diff = Math.round((parseDateKey(uniq[i]).getTime() - parseDateKey(uniq[i - 1]).getTime()) / 86_400_000);
    cur = diff === 1 ? cur + 1 : diff > 1 ? 1 : cur;
    if (cur > best) best = cur;
  }
  return best;
}

export function computeCurrentStreak(dateKeys: string[], todayKey: string): number {
  const set = new Set(dateKeys);
  const d = parseDateKey(todayKey);
  if (!set.has(todayKey)) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (set.has(toDateKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

export const getPreviousMonthKey = (mk: string) => {
  const { year, monthIndex } = parseMonthKey(mk);
  return monthIndex === 0 ? formatMonthKey(year - 1, 11) : formatMonthKey(year, monthIndex - 1);
};

export const getPreviousDayKey = (k: string) => { const d = parseDateKey(k); d.setDate(d.getDate() - 1); return toDateKey(d); };
