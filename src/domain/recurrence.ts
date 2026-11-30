import type {
  RecurrenceRule,
  TaskDefinition,
  TaskOccurrence,
} from '../types/domain.ts';
import {
  addDays,
  addMonths,
  buildOccurrenceTimestamps,
  comparePlainDates,
  diffDays,
  getIsoWeekday,
  getTemporal,
  todayPlainDate,
} from './temporal.ts';

/**
 * Resolves the inclusive end date for a recurrence rule, or null if indefinite.
 * Example: startDate = '2026-12-01', durationType = 'for_days', durationCount = 3
 * resolves to '2026-12-03' (schedules Dec 1, Dec 2, Dec 3 and stops afterward).
 */
export function resolveRecurrenceEndDate(
  startDate: string,
  rule: RecurrenceRule | null | undefined,
  explicitTaskEndDate?: string | null
): string | null {
  if (!rule || rule.frequency === 'none') {
    return startDate;
  }

  let ruleEnd: string | null = null;
  const count = Math.max(1, rule.durationCount ?? 1);

  switch (rule.durationType) {
    case 'until_date':
      ruleEnd = rule.endDate || null;
      break;
    case 'for_days':
      ruleEnd = addDays(startDate, count - 1);
      break;
    case 'for_weeks':
      ruleEnd = addDays(startDate, count * 7 - 1);
      break;
    case 'for_months':
      ruleEnd = addDays(addMonths(startDate, count), -1);
      break;
    case 'indefinite':
    default:
      ruleEnd = null;
      break;
  }

  if (explicitTaskEndDate && ruleEnd) {
    return comparePlainDates(explicitTaskEndDate, ruleEnd) <= 0
      ? explicitTaskEndDate
      : ruleEnd;
  }
  return explicitTaskEndDate || ruleEnd;
}

export function doesDateMatchRecurrence(
  dateStr: string,
  startDate: string,
  rule: RecurrenceRule | null | undefined
): boolean {
  if (comparePlainDates(dateStr, startDate) < 0) return false;
  if (!rule || rule.frequency === 'none') {
    return dateStr === startDate;
  }

  const interval = Math.max(1, rule.interval || 1);
  const daysElapsed = diffDays(startDate, dateStr);
  const isoDay = getIsoWeekday(dateStr);
  const startIsoDay = getIsoWeekday(startDate);

  switch (rule.frequency) {
    case 'daily':
      return daysElapsed % interval === 0;

    case 'weekdays':
      return isoDay >= 1 && isoDay <= 5;

    case 'weekly': {
      if (isoDay !== startIsoDay) return false;
      const weeksElapsed = Math.floor(daysElapsed / 7);
      return weeksElapsed % interval === 0;
    }

    case 'selected_weekdays': {
      const targetDays = rule.weekdays && rule.weekdays.length > 0 ? rule.weekdays : [startIsoDay];
      if (!targetDays.includes(isoDay)) return false;
      // Align week count from Monday of startDate's week
      const startWeekMonday = addDays(startDate, -(startIsoDay - 1));
      const dateWeekMonday = addDays(dateStr, -(isoDay - 1));
      const weekDiff = Math.round(diffDays(startWeekMonday, dateWeekMonday) / 7);
      return weekDiff % interval === 0;
    }

    case 'monthly': {
      const T = getTemporal();
      const startPd = T.PlainDate.from(startDate);
      const currPd = T.PlainDate.from(dateStr);
      const monthDiff = (currPd.year - startPd.year) * 12 + (currPd.month - startPd.month);
      if (monthDiff < 0 || monthDiff % interval !== 0) return false;
      const targetDay = rule.monthDay ?? startPd.day;
      const clampedDay = Math.min(targetDay, currPd.daysInMonth);
      return currPd.day === clampedDay;
    }

    case 'custom': {
      if (rule.weekdays && rule.weekdays.length > 0) {
        if (!rule.weekdays.includes(isoDay)) return false;
        const startWeekMonday = addDays(startDate, -(startIsoDay - 1));
        const dateWeekMonday = addDays(dateStr, -(isoDay - 1));
        const weekDiff = Math.round(diffDays(startWeekMonday, dateWeekMonday) / 7);
        return weekDiff % interval === 0;
      }
      return daysElapsed % interval === 0;
    }

    default:
      return dateStr === startDate;
  }
}

export interface GeneratedOccurrenceDraft {
  generation_key: string;
  task_id: string;
  user_id: string;
  goal_id: string | null;
  routine_id: string | null;
  routine_version_id: string | null;
  title: string;
  description: string;
  notes: string;
  category: TaskDefinition['category'];
  priority: TaskDefinition['priority'];
  occurrence_date: string;
  start_time: string;
  end_time: string;
  scheduled_start: string;
  scheduled_end: string;
  reminder_minutes: number | null;
  is_sample: boolean;
}

/**
 * Generates concrete occurrence drafts for a TaskDefinition within [windowStart, windowEnd],
 * deduplicating against existing generation_keys and existing task+date entries.
 */
export function generateOccurrencesForTask(
  task: TaskDefinition,
  windowStart: string,
  windowEnd: string,
  existingOccurrences: Pick<TaskOccurrence, 'task_id' | 'occurrence_date' | 'generation_key' | 'routine_version_id'>[]
): GeneratedOccurrenceDraft[] {
  if (!task.is_active) return [];

  const effectiveEnd = resolveRecurrenceEndDate(
    task.start_date,
    task.recurrence_rule,
    task.end_date
  );

  const rangeStart =
    comparePlainDates(windowStart, task.start_date) > 0 ? windowStart : task.start_date;

  let rangeEnd = windowEnd;
  if (effectiveEnd && comparePlainDates(effectiveEnd, rangeEnd) < 0) {
    rangeEnd = effectiveEnd;
  }

  if (comparePlainDates(rangeStart, rangeEnd) > 0) {
    return [];
  }

  const existingKeys = new Set<string>();
  const existingTaskDates = new Set<string>();
  for (const occ of existingOccurrences) {
    if (occ.generation_key) existingKeys.add(occ.generation_key);
    existingTaskDates.add(`${occ.task_id}:${occ.occurrence_date}`);
  }

  const drafts: GeneratedOccurrenceDraft[] = [];
  let cursor = rangeStart;
  let guard = 0;

  while (comparePlainDates(cursor, rangeEnd) <= 0 && guard < 400) {
    guard += 1;
    if (doesDateMatchRecurrence(cursor, task.start_date, task.recurrence_rule)) {
      const versionPart = task.routine_version_id ?? 'standalone';
      const generation_key = `${task.id}:${cursor}:${versionPart}`;
      const taskDateKey = `${task.id}:${cursor}`;

      if (!existingKeys.has(generation_key) && !existingTaskDates.has(taskDateKey)) {
        const { scheduled_start, scheduled_end } = buildOccurrenceTimestamps(
          cursor,
          task.start_time,
          task.end_time,
          task.timezone
        );

        drafts.push({
          generation_key,
          task_id: task.id,
          user_id: task.user_id,
          goal_id: task.goal_id,
          routine_id: task.routine_id,
          routine_version_id: task.routine_version_id,
          title: task.title,
          description: task.description,
          notes: task.notes,
          category: task.category,
          priority: task.priority,
          occurrence_date: cursor,
          start_time: task.start_time,
          end_time: task.end_time,
          scheduled_start,
          scheduled_end,
          reminder_minutes: task.reminder_minutes,
          is_sample: task.is_sample,
        });
      }
    }
    cursor = addDays(cursor, 1);
  }

  return drafts;
}

export function describeRecurrenceRule(rule: RecurrenceRule | null | undefined): string {
  if (!rule || rule.frequency === 'none') return 'Does not repeat';

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let freqText = 'Daily';
  switch (rule.frequency) {
    case 'daily':
      freqText = rule.interval > 1 ? `Every ${rule.interval} days` : 'Every day';
      break;
    case 'weekdays':
      freqText = 'Every weekday (Mon–Fri)';
      break;
    case 'weekly':
      freqText = rule.interval > 1 ? `Every ${rule.interval} weeks` : 'Every week';
      break;
    case 'selected_weekdays': {
      const days = (rule.weekdays ?? []).map((d) => dayNames[d - 1]).filter(Boolean);
      freqText = days.length > 0 ? `Weekly on ${days.join(', ')}` : 'Selected weekdays';
      break;
    }
    case 'monthly':
      freqText = rule.interval > 1 ? `Every ${rule.interval} months` : 'Every month';
      break;
    case 'custom':
      if (rule.weekdays && rule.weekdays.length > 0) {
        const days = rule.weekdays.map((d) => dayNames[d - 1]).filter(Boolean);
        freqText = `Every ${rule.interval} wk on ${days.join(', ')}`;
      } else {
        freqText = `Every ${rule.interval} days`;
      }
      break;
  }

  let durationText = '';
  switch (rule.durationType) {
    case 'for_days':
      durationText = ` · for ${rule.durationCount} day${rule.durationCount === 1 ? '' : 's'}`;
      break;
    case 'for_weeks':
      durationText = ` · for ${rule.durationCount} week${rule.durationCount === 1 ? '' : 's'}`;
      break;
    case 'for_months':
      durationText = ` · for ${rule.durationCount} month${rule.durationCount === 1 ? '' : 's'}`;
      break;
    case 'until_date':
      durationText = rule.endDate ? ` · until ${rule.endDate}` : '';
      break;
    case 'indefinite':
      durationText = ' · ongoing';
      break;
  }

  return `${freqText}${durationText}`;
}

export function findEndingSoonTasks(
  tasks: TaskDefinition[],
  timezone: string
): Array<{ task: TaskDefinition; endsOn: string; daysRemaining: number }> {
  const today = todayPlainDate(timezone);
  const results: Array<{ task: TaskDefinition; endsOn: string; daysRemaining: number }> = [];

  for (const task of tasks) {
    if (!task.is_active || !task.is_recurring || !task.recurrence_rule) continue;
    const endDate = resolveRecurrenceEndDate(task.start_date, task.recurrence_rule, task.end_date);
    if (!endDate) continue;
    const daysRemaining = diffDays(today, endDate);
    if (daysRemaining >= 0 && daysRemaining <= 1) {
      results.push({ task, endsOn: endDate, daysRemaining });
    }
  }
  return results;
}
