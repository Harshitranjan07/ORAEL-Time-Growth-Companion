import type {
  OraelNotification,
  TaskDefinition,
  TaskOccurrence,
  UserPreferences,
} from '../types/domain.ts';
import { findEndingSoonTasks } from '../domain/recurrence.ts';
import { formatTimeDisplay, todayPlainDate } from '../domain/temporal.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function registerOraelServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return reg;
  } catch {
    return null;
  }
}

export async function requestNotificationPermissionAndSubscribe(
  getVapidKey: () => Promise<string | null>,
  saveSubscription: (sub: PushSubscriptionJSON) => Promise<void>
): Promise<{ permission: NotificationPermission | 'unsupported'; pushSubscribed: boolean }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', pushSubscribed: false };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, pushSubscribed: false };
  }

  let pushSubscribed = false;
  try {
    const reg = await registerOraelServiceWorker();
    if (reg && 'PushManager' in window) {
      const vapidPublicKey = await getVapidKey();
      if (vapidPublicKey) {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          });
        }
        await saveSubscription(sub.toJSON());
        pushSubscribed = true;
      }
    }
  } catch {
    // Browser notifications still work cleanly even when push relay is absent
  }

  return { permission, pushSubscribed };
}

export async function showBrowserNotification(
  title: string,
  body: string,
  tag?: string,
  url: string = '/'
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, {
        body,
        tag: tag || 'orael',
        icon: '/orael-icon.svg',
        data: { url },
      });
      return;
    }
  } catch {
    // Fallback to window Notification
  }

  try {
    new Notification(title, { body, tag: tag || 'orael', icon: '/orael-icon.svg' });
  } catch {
    // ignore
  }
}

export interface PendingNotificationCandidate {
  occurrence_id?: string | null;
  routine_id?: string | null;
  type: OraelNotification['type'];
  title: string;
  body: string;
  action_url: string;
  dedupe_key: string;
}

export function evaluateDueNotifications(
  occurrences: TaskOccurrence[],
  tasks: TaskDefinition[],
  existingNotifications: OraelNotification[],
  preferences: UserPreferences,
  nowMs: number = Date.now()
): PendingNotificationCandidate[] {
  if (!preferences.notifications_enabled) return [];

  const existingKeys = new Set(existingNotifications.map((n) => n.dedupe_key).filter(Boolean));
  const candidates: PendingNotificationCandidate[] = [];
  const today = todayPlainDate(preferences.timezone);

  // 1. Upcoming task reminders
  if (preferences.notify_upcoming) {
    for (const occ of occurrences) {
      if (occ.status !== 'upcoming' && occ.status !== 'in_progress') continue;
      if (occ.reminder_minutes === null || occ.reminder_minutes === undefined) continue;

      const startMs = new Date(occ.scheduled_start).getTime();
      const triggerMs = startMs - occ.reminder_minutes * 60_000;
      const windowEndMs = startMs + 5 * 60_000;

      if (nowMs >= triggerMs && nowMs <= windowEndMs) {
        const dedupe_key = `upcoming:${occ.id}:${occ.scheduled_start}`;
        if (!existingKeys.has(dedupe_key)) {
          const timeLabel = formatTimeDisplay(occ.start_time, preferences.time_format);
          candidates.push({
            occurrence_id: occ.id,
            routine_id: occ.routine_id,
            type: 'upcoming',
            title: `Upcoming: ${occ.title}`,
            body:
              occ.reminder_minutes === 0
                ? `Scheduled to start now (${timeLabel}).`
                : `Starts in ${occ.reminder_minutes} min at ${timeLabel}.`,
            action_url: `/?view=calendar&date=${occ.occurrence_date}`,
            dedupe_key,
          });
        }
      }
    }
  }

  // 2. Overdue task alerts (past scheduled_end within last 3 hours)
  if (preferences.notify_overdue) {
    for (const occ of occurrences) {
      if (occ.status !== 'upcoming' && occ.status !== 'in_progress') continue;
      const endMs = new Date(occ.scheduled_end).getTime();
      if (nowMs > endMs + 60_000 && nowMs <= endMs + 3 * 3600_000) {
        const dedupe_key = `overdue:${occ.id}:${occ.scheduled_end}`;
        if (!existingKeys.has(dedupe_key)) {
          candidates.push({
            occurrence_id: occ.id,
            routine_id: occ.routine_id,
            type: 'overdue',
            title: `Overdue: ${occ.title}`,
            body: `Scheduled window ended at ${formatTimeDisplay(occ.end_time, preferences.time_format)}. Mark completed, skip, or reschedule.`,
            action_url: `/?view=tasks`,
            dedupe_key,
          });
        }
      }
    }
  }

  // 3. Routine-ending reminders (fixed-duration recurring schedules ending today/tomorrow)
  if (preferences.notify_routine_ending) {
    const endingSoon = findEndingSoonTasks(tasks, preferences.timezone);
    for (const item of endingSoon) {
      const dedupe_key = `routine_ending:${item.task.id}:${item.endsOn}`;
      if (!existingKeys.has(dedupe_key)) {
        candidates.push({
          routine_id: item.task.routine_id,
          type: 'routine_ending',
          title: `Schedule ending soon: ${item.task.title}`,
          body:
            item.daysRemaining === 0
              ? `Today (${item.endsOn}) is the final scheduled day for this series.`
              : `Ends tomorrow (${item.endsOn}). Extend or create a new routine version if needed.`,
          action_url: `/?view=routines`,
          dedupe_key,
        });
      }
    }
  }

  // 4. Daily schedule summary
  if (preferences.notify_daily_summary) {
    const dedupe_key = `daily_summary:${today}`;
    if (!existingKeys.has(dedupe_key)) {
      const todaysTasks = occurrences.filter(
        (o) => o.occurrence_date === today && o.status !== 'rescheduled'
      );
      if (todaysTasks.length > 0) {
        candidates.push({
          type: 'daily_summary',
          title: `Today's Intentional Plan (${todaysTasks.length} blocks)`,
          body: `First block: ${todaysTasks[0].title} at ${formatTimeDisplay(todaysTasks[0].start_time, preferences.time_format)}.`,
          action_url: `/?view=overview`,
          dedupe_key,
        });
      }
    }
  }

  return candidates;
}
