import * as webPush from 'web-push';
import type { DatabaseSync } from 'node:sqlite';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function ensureVapidConfig(db: DatabaseSync): VapidConfig {
  const envPublic = process.env.VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:notifications@orael.app';

  if (envPublic && envPrivate) {
    webPush.setVapidDetails(subject, envPublic, envPrivate);
    return { publicKey: envPublic, privateKey: envPrivate, subject };
  }

  const storedPub = db
    .prepare('SELECT value FROM server_meta WHERE key = ?')
    .get('vapid_public_key') as { value: string } | undefined;
  const storedPriv = db
    .prepare('SELECT value FROM server_meta WHERE key = ?')
    .get('vapid_private_key') as { value: string } | undefined;

  if (storedPub?.value && storedPriv?.value) {
    webPush.setVapidDetails(subject, storedPub.value, storedPriv.value);
    return { publicKey: storedPub.value, privateKey: storedPriv.value, subject };
  }

  const keys = webPush.generateVAPIDKeys();
  db.prepare('INSERT OR REPLACE INTO server_meta (key, value) VALUES (?, ?)').run(
    'vapid_public_key',
    keys.publicKey
  );
  db.prepare('INSERT OR REPLACE INTO server_meta (key, value) VALUES (?, ?)').run(
    'vapid_private_key',
    keys.privateKey
  );
  webPush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
  return { publicKey: keys.publicKey, privateKey: keys.privateKey, subject };
}

export async function dispatchWebPushForUser(
  db: DatabaseSync,
  userId: string,
  payload: { title: string; body: string; url?: string; occurrenceId?: string }
): Promise<number> {
  ensureVapidConfig(db);
  const subs = db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
    .all(userId) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;

  let sent = 0;
  for (const sub of subs) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload)
      );
      sent += 1;
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
      }
    }
  }
  return sent;
}

export async function processDueReminders(db: DatabaseSync): Promise<void> {
  const now = new Date();
  const rows = db
    .prepare(
      `SELECT o.id, o.user_id, o.title, o.scheduled_start, o.start_time, o.reminder_minutes, p.notifications_enabled, p.notify_upcoming
       FROM task_occurrences o
       JOIN user_preferences p ON p.user_id = o.user_id
       WHERE o.status IN ('upcoming', 'in_progress')
         AND o.reminder_minutes IS NOT NULL
         AND o.reminder_sent_at IS NULL
         AND p.notifications_enabled = 1
         AND p.notify_upcoming = 1`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    title: string;
    scheduled_start: string;
    start_time: string;
    reminder_minutes: number;
  }>;

  for (const occ of rows) {
    const startMs = new Date(occ.scheduled_start).getTime();
    const triggerMs = startMs - occ.reminder_minutes * 60_000;
    if (triggerMs <= now.getTime() + 15_000 && triggerMs >= now.getTime() - 120_000) {
      const dedupeKey = `upcoming:${occ.id}:${occ.scheduled_start}`;
      const body =
        occ.reminder_minutes === 0
          ? 'Scheduled to start right now.'
          : `Starts in ${occ.reminder_minutes} min (${occ.start_time}).`;
      const notifId = crypto.randomUUID();
      try {
        db.prepare(
          `INSERT OR IGNORE INTO notifications
           (id, user_id, occurrence_id, routine_id, type, title, body, action_url, dedupe_key, scheduled_for, read_at, is_sample, created_at)
           VALUES (?, ?, ?, NULL, 'upcoming', ?, ?, ?, ?, ?, NULL, 0, ?)`
        ).run(
          notifId,
          occ.user_id,
          occ.id,
          `Upcoming: ${occ.title}`,
          body,
          `/?view=calendar&occurrence=${occ.id}`,
          dedupeKey,
          now.toISOString(),
          now.toISOString()
        );
        db.prepare('UPDATE task_occurrences SET reminder_sent_at = ? WHERE id = ?').run(
          now.toISOString(),
          occ.id
        );
        await dispatchWebPushForUser(db, occ.user_id, {
          title: `ORAEL · ${occ.title}`,
          body,
          url: `/?view=calendar&occurrence=${occ.id}`,
          occurrenceId: occ.id,
        });
      } catch {
        // Ignore transient push errors
      }
    }
  }
}
