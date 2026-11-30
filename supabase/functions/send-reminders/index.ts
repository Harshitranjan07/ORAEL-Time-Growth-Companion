// Supabase Edge Function: Scheduled Reminder & Web Push Dispatcher
// Deploy with: supabase functions deploy send-reminders
// Configure secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_SERVICE_ROLE_KEY
// Schedule with pg_cron or Supabase Cron to invoke every minute.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface PushSub {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, serviceKey);

  const now = new Date();
  const windowEnd = new Date(now.getTime() + 65_000).toISOString();

  // Fetch upcoming occurrences whose reminder window falls within the next minute
  const { data: occurrences, error } = await supabase
    .from('task_occurrences')
    .select('id, user_id, title, scheduled_start, start_time, reminder_minutes, reminder_sent_at')
    .in('status', ['upcoming', 'in_progress'])
    .not('reminder_minutes', 'is', null)
    .is('reminder_sent_at', null)
    .lte('scheduled_start', new Date(now.getTime() + 60 * 60_000).toISOString());

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const due = (occurrences ?? []).filter((occ) => {
    const startMs = new Date(occ.scheduled_start).getTime();
    const leadMs = (occ.reminder_minutes ?? 0) * 60_000;
    const triggerAt = startMs - leadMs;
    return triggerAt <= now.getTime() + 30_000 && triggerAt >= now.getTime() - 120_000;
  });

  let createdNotifications = 0;

  for (const occ of due) {
    const dedupeKey = `upcoming:${occ.id}:${occ.scheduled_start}`;
    const leadText =
      occ.reminder_minutes === 0
        ? 'Starting now'
        : `Starts in ${occ.reminder_minutes} min (${occ.start_time})`;

    const { error: notifErr } = await supabase.from('notifications').upsert(
      {
        user_id: occ.user_id,
        occurrence_id: occ.id,
        type: 'upcoming',
        title: `Upcoming: ${occ.title}`,
        body: leadText,
        action_url: `/?view=calendar&occurrence=${occ.id}`,
        dedupe_key: dedupeKey,
        scheduled_for: now.toISOString(),
      },
      { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
    );

    if (!notifErr) {
      createdNotifications += 1;
      await supabase
        .from('task_occurrences')
        .update({ reminder_sent_at: now.toISOString() })
        .eq('id', occ.id);
    }

    // Look up registered push subscriptions for this user
    const { data: subs } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .eq('user_id', occ.user_id);

    // Note: In Deno Edge Runtime, sign VAPID JWT & encrypt payload using Web Push protocol
    // or forward to a web-push relay service configured via PUSH_RELAY_URL.
    const relayUrl = Deno.env.get('PUSH_RELAY_URL');
    if (relayUrl && subs && (subs as PushSub[]).length > 0) {
      await fetch(relayUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: subs,
          payload: {
            title: `ORAEL · ${occ.title}`,
            body: leadText,
            url: `/?view=calendar&occurrence=${occ.id}`,
            occurrenceId: occ.id,
          },
        }),
      }).catch(() => {});
    }
  }

  return new Response(
    JSON.stringify({
      checkedAt: now.toISOString(),
      windowEnd,
      dueCount: due.length,
      createdNotifications,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
});
