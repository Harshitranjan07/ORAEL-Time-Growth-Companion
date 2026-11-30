import type { Temporal as PolyfillTemporal } from 'temporal-polyfill';
import type { DateFormat, TimeFormat } from '../types/domain.ts';

type TemporalNamespace = typeof PolyfillTemporal;

export function getTemporal(): TemporalNamespace {
  const globalT = (globalThis as { Temporal?: TemporalNamespace }).Temporal;
  if (globalT) return globalT;
  throw new Error('Temporal API not initialized. Call ensureGlobalTemporal() at startup.');
}

export async function ensureGlobalTemporal(): Promise<void> {
  if (typeof (globalThis as { Temporal?: unknown }).Temporal === 'undefined') {
    const mod = await import('temporal-polyfill');
    (globalThis as { Temporal?: unknown }).Temporal = mod.Temporal;
  }
}

export function detectLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function todayPlainDate(timezone: string): string {
  const T = getTemporal();
  try {
    return T.Now.plainDateISO(timezone).toString();
  } catch {
    return T.Now.plainDateISO('UTC').toString();
  }
}

export function nowZonedDateTime(timezone: string) {
  const T = getTemporal();
  try {
    return T.Now.zonedDateTimeISO(timezone);
  } catch {
    return T.Now.zonedDateTimeISO('UTC');
  }
}

export function addDays(dateStr: string, days: number): string {
  const T = getTemporal();
  return T.PlainDate.from(dateStr).add({ days }).toString();
}

export function addMonths(dateStr: string, months: number): string {
  const T = getTemporal();
  return T.PlainDate.from(dateStr).add({ months }, { overflow: 'constrain' }).toString();
}

export function diffDays(startDateStr: string, endDateStr: string): number {
  const T = getTemporal();
  const start = T.PlainDate.from(startDateStr);
  const end = T.PlainDate.from(endDateStr);
  return start.until(end, { largestUnit: 'day' }).days;
}

export function comparePlainDates(a: string, b: string): number {
  const T = getTemporal();
  return T.PlainDate.compare(T.PlainDate.from(a), T.PlainDate.from(b));
}

/** ISO weekday: 1 = Monday ... 7 = Sunday */
export function getIsoWeekday(dateStr: string): number {
  const T = getTemporal();
  return T.PlainDate.from(dateStr).dayOfWeek;
}

/** JS/Sunday-based weekday: 0 = Sunday ... 6 = Saturday */
export function getSunWeekday(dateStr: string): number {
  const iso = getIsoWeekday(dateStr);
  return iso === 7 ? 0 : iso;
}

export function getWeekDates(anchorDateStr: string, weekStart: 0 | 1 | 6): string[] {
  const T = getTemporal();
  const anchor = T.PlainDate.from(anchorDateStr);
  const currentDaySun = anchor.dayOfWeek === 7 ? 0 : anchor.dayOfWeek;
  const delta = (currentDaySun - weekStart + 7) % 7;
  const start = anchor.subtract({ days: delta });
  return Array.from({ length: 7 }, (_, i) => start.add({ days: i }).toString());
}

export function getMonthGridDates(anchorDateStr: string, weekStart: 0 | 1 | 6): string[] {
  const T = getTemporal();
  const anchor = T.PlainDate.from(anchorDateStr);
  const firstOfMonth = T.PlainDate.from({ year: anchor.year, month: anchor.month, day: 1 });
  const firstDaySun = firstOfMonth.dayOfWeek === 7 ? 0 : firstOfMonth.dayOfWeek;
  const leadingDays = (firstDaySun - weekStart + 7) % 7;
  const gridStart = firstOfMonth.subtract({ days: leadingDays });
  return Array.from({ length: 42 }, (_, i) => gridStart.add({ days: i }).toString());
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return h * 60 + m;
}

export function minutesToTimeString(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function hasDstTransitionConflict(
  dateStr: string,
  timeStr: string,
  timezone: string
): boolean {
  const T = getTemporal();
  try {
    T.ZonedDateTime.from(`${dateStr}T${timeStr}[${timezone}]`, {
      disambiguation: 'reject',
    });
    return false;
  } catch (err) {
    return err instanceof RangeError;
  }
}

export function buildOccurrenceTimestamps(
  dateStr: string,
  startTime: string,
  endTime: string,
  timezone: string
): {
  scheduled_start: string;
  scheduled_end: string;
  duration_minutes: number;
  dst_adjusted: boolean;
} {
  const T = getTemporal();
  const safeTz = timezone || 'UTC';
  const dst_adjusted =
    hasDstTransitionConflict(dateStr, startTime, safeTz) ||
    hasDstTransitionConflict(dateStr, endTime, safeTz);

  const startZdt = T.ZonedDateTime.from(`${dateStr}T${startTime}[${safeTz}]`, {
    disambiguation: 'compatible',
  });

  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const isOvernight = endMin <= startMin;
  const endDateStr = isOvernight ? addDays(dateStr, 1) : dateStr;

  let endZdt = T.ZonedDateTime.from(`${endDateStr}T${endTime}[${safeTz}]`, {
    disambiguation: 'compatible',
  });

  const wallMinutes = isOvernight ? 1440 - startMin + endMin : endMin - startMin;
  if (endZdt.epochMilliseconds <= startZdt.epochMilliseconds) {
    endZdt = startZdt.add({ minutes: Math.max(15, wallMinutes) });
  }

  const startMs = startZdt.epochMilliseconds;
  const endMs = endZdt.epochMilliseconds;
  const duration_minutes = Math.max(15, Math.round((endMs - startMs) / 60000));

  return {
    scheduled_start: startZdt.toInstant().toString(),
    scheduled_end: endZdt.toInstant().toString(),
    duration_minutes,
    dst_adjusted,
  };
}

export function formatTimeDisplay(timeStr: string, timeFormat: TimeFormat): string {
  const T = getTemporal();
  const [hStr, mStr] = timeStr.split(':');
  const hour = Number(hStr ?? 0);
  const minute = Number(mStr ?? 0);
  const plainTime = T.PlainTime.from({ hour, minute });
  return plainTime.toLocaleString('en-US', {
    hour: timeFormat === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export function formatInstantTime(
  isoString: string,
  timezone: string,
  timeFormat: TimeFormat
): string {
  try {
    const T = getTemporal();
    const zdt = T.Instant.from(isoString).toZonedDateTimeISO(timezone || 'UTC');
    return zdt.toLocaleString('en-US', {
      hour: timeFormat === '24h' ? '2-digit' : 'numeric',
      minute: '2-digit',
      hour12: timeFormat === '12h',
    });
  } catch {
    return '';
  }
}

export function formatDateDisplay(dateStr: string, dateFormat: DateFormat): string {
  const T = getTemporal();
  const pd = T.PlainDate.from(dateStr);
  const y = String(pd.year);
  const m = String(pd.month).padStart(2, '0');
  const d = String(pd.day).padStart(2, '0');

  switch (dateFormat) {
    case 'dd/MM/yyyy':
      return `${d}/${m}/${y}`;
    case 'MM/dd/yyyy':
      return `${m}/${d}/${y}`;
    case 'yyyy-MM-dd':
      return `${y}-${m}-${d}`;
    case 'MMM d, yyyy':
    default:
      return pd.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
  }
}

export function formatMonthYear(dateStr: string): string {
  const T = getTemporal();
  return T.PlainDate.from(dateStr).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatWeekdayShort(dateStr: string): string {
  const T = getTemporal();
  return T.PlainDate.from(dateStr).toLocaleString('en-US', { weekday: 'short' });
}

export function getGreeting(timezone: string): string {
  const hour = nowZonedDateTime(timezone).hour;
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getCurrentMinutesInTimezone(timezone: string): number {
  const zdt = nowZonedDateTime(timezone);
  return zdt.hour * 60 + zdt.minute;
}

export const COMMON_TIMEZONES: string[] = (() => {
  try {
    const intlWithSupported = Intl as unknown as {
      supportedValuesOf?: (key: string) => string[];
    };
    if (typeof intlWithSupported.supportedValuesOf === 'function') {
      return intlWithSupported.supportedValuesOf('timeZone');
    }
  } catch {
    // Fallback list below
  }
  return [
    'UTC',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'America/Toronto',
    'America/Sao_Paulo',
    'Europe/London',
    'Europe/Paris',
    'Europe/Berlin',
    'Europe/Madrid',
    'Asia/Dubai',
    'Asia/Kolkata',
    'Asia/Singapore',
    'Asia/Tokyo',
    'Asia/Seoul',
    'Australia/Sydney',
    'Pacific/Auckland',
  ];
})();
