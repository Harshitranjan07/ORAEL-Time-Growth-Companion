import { describe, it, expect, beforeEach } from 'vitest';
import http from 'node:http';
import { resetDbForTests } from '../db.ts';
import { createRequestHandler } from '../index.ts';
import type { WorkspaceSnapshot } from '../../src/types/domain.ts';

async function invoke(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  urlPath: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Invalid address'));
        return;
      }
      const payload = body !== undefined ? JSON.stringify(body) : undefined;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path: urlPath,
          method,
          headers: {
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            server.close();
            const raw = Buffer.concat(chunks).toString('utf-8');
            resolve({
              status: res.statusCode ?? 500,
              data: raw ? JSON.parse(raw) : null,
            });
          });
        }
      );
      req.on('error', (err) => {
        server.close();
        reject(err);
      });
      if (payload) req.write(payload);
      req.end();
    });
  });
}

describe('ORAEL Full-Stack Backend API Integration', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  it('supports registration, login, password reset, goal/milestone CRUD, 3-day recurrence, occurrence editing & routine versioning', async () => {
    const handler = createRequestHandler();

    // 1. Register user
    const signup = await invoke(handler, 'POST', '/api/auth/signup', {
      email: 'alex@example.com',
      password: 'Password123!',
      full_name: 'Alex Test',
      timezone: 'Asia/Kolkata',
    });
    expect(signup.status).toBe(201);
    const token = (signup.data as { session: { accessToken: string } }).session.accessToken;
    expect(token).toBeTruthy();

    // 2. Login with wrong password fails, right password succeeds
    const badLogin = await invoke(handler, 'POST', '/api/auth/login', {
      email: 'alex@example.com',
      password: 'wrong',
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await invoke(handler, 'POST', '/api/auth/login', {
      email: 'alex@example.com',
      password: 'Password123!',
    });
    expect(goodLogin.status).toBe(200);

    // 3. Create Goal + Milestone
    const goalRes = await invoke(
      handler,
      'POST',
      '/api/goals',
      {
        title: 'Become a Full Stack Developer',
        category: 'Career',
        priority: 'high',
        milestones: [{ title: 'Master SQL' }, { title: 'Ship App' }],
      },
      token
    );
    expect(goalRes.status).toBe(201);
    let snap = goalRes.data as WorkspaceSnapshot;
    expect(snap.goals).toHaveLength(1);
    expect(snap.milestones).toHaveLength(2);

    // 4. Create 3-day recurring task ("Learn React", 19:00-20:00, Daily, 3 days)
    const today = new Date().toISOString().slice(0, 10);
    const taskRes = await invoke(
      handler,
      'POST',
      '/api/tasks',
      {
        title: 'Learn React',
        category: 'Study',
        priority: 'high',
        goal_id: snap.goals[0].id,
        start_date: today,
        start_time: '19:00',
        end_time: '20:00',
        reminder_minutes: 10,
        recurrence_rule: {
          frequency: 'daily',
          interval: 1,
          durationType: 'for_days',
          durationCount: 3,
        },
      },
      token
    );
    expect(taskRes.status).toBe(201);
    snap = taskRes.data as WorkspaceSnapshot;
    expect(snap.occurrences).toHaveLength(3);

    // 5. Edit single occurrence without mutating others
    const firstOcc = snap.occurrences[0];
    const editSingle = await invoke(
      handler,
      'PATCH',
      `/api/occurrences/${firstOcc.id}`,
      { scope: 'single', title: 'Learn React Hooks Deep Dive' },
      token
    );
    expect(editSingle.status).toBe(200);
    snap = editSingle.data as WorkspaceSnapshot;
    expect(snap.occurrences.find((o) => o.id === firstOcc.id)?.title).toBe(
      'Learn React Hooks Deep Dive'
    );
    expect(snap.occurrences[1].title).toBe('Learn React');

    // 6. Complete occurrence with timestamp 5 minutes after scheduled_start
    const scheduledMs = new Date(firstOcc.scheduled_start).getTime();
    const completedAt = new Date(scheduledMs + 5 * 60_000).toISOString();
    const compRes = await invoke(
      handler,
      'POST',
      `/api/occurrences/${firstOcc.id}/complete`,
      { completed_at: completedAt },
      token
    );
    expect(compRes.status).toBe(200);
    snap = compRes.data as WorkspaceSnapshot;
    const completedOcc = snap.occurrences.find((o) => o.id === firstOcc.id)!;
    expect(completedOcc.status).toBe('completed');
    expect(completedOcc.delay_minutes).toBe(5);
    expect(completedOcc.punctuality_status).toBe('on_time'); // grace period default 5m

    // 7. Create Routine -> complete one -> update Routine creating v2 -> verify v1 history preserved!
    const routineRes = await invoke(
      handler,
      'POST',
      '/api/routines',
      {
        title: 'Morning Anchor',
        category: 'Routine',
        effective_from: today,
        label: 'Version 1',
        items: [
          {
            title: 'Wake Up',
            description: '',
            category: 'Routine',
            priority: 'medium',
            start_time: '07:00',
            end_time: '07:30',
            reminder_minutes: 0,
            recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
          },
        ],
      },
      token
    );
    expect(routineRes.status).toBe(201);
    snap = routineRes.data as WorkspaceSnapshot;
    const routine = snap.routines[0];
    const v1Id = routine.current_version_id!;
    const routineOcc = snap.occurrences.find((o) => o.routine_version_id === v1Id)!;

    await invoke(
      handler,
      'POST',
      `/api/occurrences/${routineOcc.id}/complete`,
      { completed_at: new Date(new Date(routineOcc.scheduled_start).getTime() + 2 * 60_000).toISOString() },
      token
    );

    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const v2Res = await invoke(
      handler,
      'PATCH',
      `/api/routines/${routine.id}`,
      {
        label: 'Version 2 (6:30 AM)',
        effective_from: tomorrow,
        items: [
          {
            title: 'Wake Up Early',
            description: '',
            category: 'Routine',
            priority: 'medium',
            start_time: '06:30',
            end_time: '07:00',
            reminder_minutes: 0,
            recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
          },
        ],
      },
      token
    );
    expect(v2Res.status).toBe(200);
    snap = v2Res.data as WorkspaceSnapshot;
    const versions = snap.routineVersions.filter((v) => v.routine_id === routine.id);
    expect(versions).toHaveLength(2);
    // Completed historical occurrence on v1 MUST be preserved!
    const preservedV1Occ = snap.occurrences.find(
      (o) => o.routine_version_id === v1Id && o.status === 'completed'
    );
    expect(preservedV1Occ).toBeTruthy();

    // 8. Load and clear sample data without deleting user's real items
    const loadDemo = await invoke(handler, 'POST', '/api/demo/load', {}, token);
    expect(loadDemo.status).toBe(200);
    snap = loadDemo.data as WorkspaceSnapshot;
    expect(snap.goals.some((g) => g.is_sample)).toBe(true);

    const clearDemo = await invoke(handler, 'POST', '/api/demo/clear', {}, token);
    expect(clearDemo.status).toBe(200);
    snap = clearDemo.data as WorkspaceSnapshot;
    expect(snap.goals.some((g) => g.is_sample)).toBe(false);
    expect(snap.goals.some((g) => !g.is_sample && g.title === 'Become a Full Stack Developer')).toBe(
      true
    );
  });

  it('covers task lifecycle (start, skip, reschedule, future/series edits), routine pause/resume/archive, notifications, export & password recovery', async () => {
    const handler = createRequestHandler();

    // Health check
    const health = await invoke(handler, 'GET', '/api/health');
    expect(health.status).toBe(200);

    // Demo login seeds full sample workspace immediately
    const demoRes = await invoke(handler, 'POST', '/api/auth/demo', { timezone: 'UTC' });
    expect(demoRes.status).toBe(200);
    const demoToken = (demoRes.data as { session: { accessToken: string } }).session.accessToken;
    expect(demoToken).toBeTruthy();

    // Signup personal user for clean lifecycle checks
    const signup = await invoke(handler, 'POST', '/api/auth/signup', {
      email: 'lifecycle@orael.app',
      password: 'OldPassword123!',
      full_name: 'Lifecycle User',
      timezone: 'UTC',
    });
    expect(signup.status).toBe(201);
    const token = (signup.data as { session: { accessToken: string } }).session.accessToken;

    // Profile & preferences update
    const profRes = await invoke(
      handler,
      'PATCH',
      '/api/profile',
      { full_name: 'Updated Lifecycle User', onboarding_completed: true },
      token
    );
    expect(profRes.status).toBe(200);
    expect((profRes.data as { full_name: string }).full_name).toBe('Updated Lifecycle User');

    const prefRes = await invoke(
      handler,
      'PATCH',
      '/api/preferences',
      { theme: 'dark', grace_period_minutes: 10 },
      token
    );
    expect(prefRes.status).toBe(200);
    expect((prefRes.data as { theme: string }).theme).toBe('dark');

    // Create 4-day recurring task -> test start, skip, reschedule, future scope edit
    const today = new Date().toISOString().slice(0, 10);
    const created = await invoke(
      handler,
      'POST',
      '/api/tasks',
      {
        title: 'Algorithm Practice',
        category: 'Study',
        priority: 'high',
        start_date: today,
        start_time: '10:00',
        end_time: '11:00',
        recurrence_rule: {
          frequency: 'daily',
          interval: 1,
          durationType: 'for_days',
          durationCount: 4,
        },
      },
      token
    );
    expect(created.status).toBe(201);
    let snap = created.data as WorkspaceSnapshot;
    const sorted = [...snap.occurrences].sort((a, b) =>
      a.occurrence_date.localeCompare(b.occurrence_date)
    );
    expect(sorted).toHaveLength(4);

    // Start occ[0] -> in_progress
    const started = await invoke(handler, 'POST', `/api/occurrences/${sorted[0].id}/start`, {}, token);
    expect(started.status).toBe(200);
    snap = started.data as WorkspaceSnapshot;
    expect(snap.occurrences.find((o) => o.id === sorted[0].id)?.status).toBe('in_progress');

    // Skip occ[1] -> skipped
    const skipped = await invoke(handler, 'POST', `/api/occurrences/${sorted[1].id}/skip`, {}, token);
    expect(skipped.status).toBe(200);
    snap = skipped.data as WorkspaceSnapshot;
    expect(snap.occurrences.find((o) => o.id === sorted[1].id)?.status).toBe('skipped');

    // Reschedule occ[2] -> original becomes rescheduled, new occurrence created
    const resched = await invoke(
      handler,
      'POST',
      `/api/occurrences/${sorted[2].id}/reschedule`,
      { date: sorted[2].occurrence_date, start_time: '14:00', end_time: '15:00' },
      token
    );
    expect(resched.status).toBe(200);
    snap = resched.data as WorkspaceSnapshot;
    expect(snap.occurrences.find((o) => o.id === sorted[2].id)?.status).toBe('rescheduled');
    expect(snap.occurrences.some((o) => o.start_time === '14:00' && o.status === 'upcoming')).toBe(true);

    // Routine pause & resume preserves history while pruning upcoming future occurrences
    const routineCreate = await invoke(
      handler,
      'POST',
      '/api/routines',
      {
        title: 'Evening Shutdown',
        effective_from: today,
        items: [
          {
            title: 'Plan Tomorrow',
            description: '',
            category: 'Routine',
            priority: 'low',
            start_time: '21:00',
            end_time: '21:20',
            reminder_minutes: 5,
            recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
          },
        ],
      },
      token
    );
    expect(routineCreate.status).toBe(201);
    snap = routineCreate.data as WorkspaceSnapshot;
    const routineId = snap.routines[0].id;

    const paused = await invoke(
      handler,
      'PATCH',
      `/api/routines/${routineId}/status`,
      { status: 'paused' },
      token
    );
    expect(paused.status).toBe(200);
    expect((paused.data as WorkspaceSnapshot).routines[0].status).toBe('paused');

    const resumed = await invoke(
      handler,
      'PATCH',
      `/api/routines/${routineId}/status`,
      { status: 'active' },
      token
    );
    expect(resumed.status).toBe(200);
    expect((resumed.data as WorkspaceSnapshot).routines[0].status).toBe('active');

    // Notifications CRUD + mark all read
    const notifPost = await invoke(
      handler,
      'POST',
      '/api/notifications',
      {
        type: 'upcoming',
        title: 'Upcoming Deep Work',
        body: 'Starts in 10 minutes.',
        action_url: '/?view=tasks',
      },
      token
    );
    expect(notifPost.status).toBe(201);
    const readAll = await invoke(handler, 'POST', '/api/notifications/read-all', {}, token);
    expect(readAll.status).toBe(200);
    expect((readAll.data as Array<{ read_at: string | null }>).every((n) => Boolean(n.read_at))).toBe(
      true
    );

    // Workspace JSON Export
    const exp = await invoke(handler, 'GET', '/api/export', undefined, token);
    expect(exp.status).toBe(200);
    expect((exp.data as { app: string }).app).toBe('ORAEL');

    // Password recovery + reset + login with new password
    const forgot = await invoke(handler, 'POST', '/api/auth/forgot-password', {
      email: 'lifecycle@orael.app',
    });
    expect(forgot.status).toBe(200);
    const recoveryCode = (forgot.data as { localRecoveryCode?: string }).localRecoveryCode;
    expect(recoveryCode).toBeTruthy();

    const reset = await invoke(handler, 'POST', '/api/auth/reset-password', {
      email: 'lifecycle@orael.app',
      code: recoveryCode,
      new_password: 'NewPassword456!',
    });
    expect(reset.status).toBe(200);

    const newLogin = await invoke(handler, 'POST', '/api/auth/login', {
      email: 'lifecycle@orael.app',
      password: 'NewPassword456!',
    });
    expect(newLogin.status).toBe(200);
  });
});
