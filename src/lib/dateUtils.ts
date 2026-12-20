const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Formats a Date object as local YYYY-MM-DD (never shifts across UTC midnight). */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function formatLongDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${WEEKDAYS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatMediumDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatWeekday(dateKey: string): string {
  return WEEKDAYS[parseDateKey(dateKey).getDay()];
}

export function formatMonthTitle(year: number, monthIndex: number): string {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

export function formatMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, monthIndex: (m || 1) - 1 };
}

export function getShortMonthName(monthIndex: number): string {
  return SHORT_MONTHS[monthIndex];
}

export function getFullMonthName(monthIndex: number): string {
  return MONTH_NAMES[monthIndex];
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function getDaysInYear(year: number): number {
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return isLeap ? 366 : 365;
}

/** Returns 0 for Monday .. 6 for Sunday. */
export function getMondayBasedDay(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationHuman(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return secs >= 30 ? `${mins + 1}m` : `${mins}m`;
  return `${secs}s`;
}

export function formatClockTime(timestamp: number): string {
  const d = new Date(timestamp);
  const hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${mins} ${period}`;
}

export function computeLongestStreak(dateKeys: string[]): number {
  if (dateKeys.length === 0) return 0;
  const unique = Array.from(new Set(dateKeys)).sort();
  let best = 1;
  let current = 1;
  for (let i = 1; i < unique.length; i++) {
    const prev = parseDateKey(unique[i - 1]).getTime();
    const next = parseDateKey(unique[i]).getTime();
    const diffDays = Math.round((next - prev) / 86_400_000);
    if (diffDays === 1) {
      current += 1;
      if (current > best) best = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return best;
}

export function computeCurrentStreak(dateKeys: string[], todayKey: string): number {
  if (dateKeys.length === 0) return 0;
  const set = new Set(dateKeys);
  const start = parseDateKey(todayKey);
  // If today isn't recorded yet, allow streak to count up through yesterday.
  if (!set.has(todayKey)) {
    start.setDate(start.getDate() - 1);
  }
  let streak = 0;
  while (set.has(toDateKey(start))) {
    streak += 1;
    start.setDate(start.getDate() - 1);
  }
  return streak;
}

export function getPreviousMonthKey(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  if (monthIndex === 0) return formatMonthKey(year - 1, 11);
  return formatMonthKey(year, monthIndex - 1);
}

export function getPreviousDayKey(dateKey: string): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() - 1);
  return toDateKey(d);
}
