import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Temporal as PolyfillTemporal } from 'temporal-polyfill';

if (typeof (globalThis as { Temporal?: unknown }).Temporal === 'undefined') {
  (globalThis as { Temporal?: unknown }).Temporal = PolyfillTemporal;
}
import { getDb } from './db.ts';
import {
  createSessionToken,
  getUserIdForToken,
  hashPassword,
  verifyPassword,
} from './auth.ts';
import { ensureVapidConfig, dispatchWebPushForUser, processDueReminders } from './push.ts';
import {
  clearSampleWorkspaceForUser,
  completeOccurrence,
  createRoutineWithInitialVersion,
  createTaskAndOccurrences,
  deleteOccurrenceWithScope,
  ensureOccurrencesWindow,
  getPreferences,
  getProfile,
  getWorkspaceSnapshot,
  rescheduleOccurrence,
  seedSampleWorkspaceForUser,
  updateOccurrenceWithScope,
  updateRoutineCreatingNewVersion,
} from './workspaceRepo.ts';
import type {
  EditScope,
  RoutineStatus,
  TaskCategory,
  Priority,
  RecurrenceRule,
  RoutineTaskSnapshot,
  TaskOccurrence,
} from '../src/types/domain.ts';

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function parseJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

function extractBearer(req: http.IncomingMessage): string | undefined {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return undefined;
  return auth.slice('Bearer '.length).trim();
}

export function createRequestHandler(dbOverride?: DatabaseSync) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const db = dbOverride ?? getDb();
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // CORS headers for dev flexibility
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      if (pathname === '/api/health' && method === 'GET') {
        return json(res, 200, { ok: true, mode: 'local-sqlite', timestamp: new Date().toISOString() });
      }

      // ---------------- AUTH ROUTES ----------------
      if (pathname === '/api/auth/signup' && method === 'POST') {
        const body = await parseJsonBody<{
          email?: string;
          password?: string;
          full_name?: string;
          timezone?: string;
        }>(req);
        const email = (body.email || '').trim().toLowerCase();
        const password = body.password || '';
        const fullName = (body.full_name || '').trim();
        const timezone = body.timezone || 'UTC';

        if (!email || !email.includes('@')) {
          return json(res, 400, { error: 'Please provide a valid email address.' });
        }
        if (password.length < 8) {
          return json(res, 400, { error: 'Password must be at least 8 characters.' });
        }

        const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (exists) {
          return json(res, 409, { error: 'An account with this email already exists.' });
        }

        const userId = crypto.randomUUID();
        const now = new Date().toISOString();
        const pwHash = hashPassword(password);

        db.prepare(
          'INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
        ).run(userId, email, pwHash, now);
        db.prepare(
          `INSERT INTO profiles (id, email, full_name, avatar_color, bio, onboarding_completed, is_demo_account, created_at, updated_at)
           VALUES (?, ?, ?, '#6C6899', '', 0, 0, ?, ?)`
        ).run(userId, email, fullName || email.split('@')[0], now, now);
        db.prepare(
          `INSERT INTO user_preferences (user_id, timezone, created_at, updated_at)
           VALUES (?, ?, ?, ?)`
        ).run(userId, timezone, now, now);

        const token = createSessionToken(db, userId);
        return json(res, 201, {
          session: { user: { id: userId, email }, accessToken: token, mode: 'local' },
          profile: getProfile(db, userId),
        });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await parseJsonBody<{ email?: string; password?: string }>(req);
        const email = (body.email || '').trim().toLowerCase();
        const password = body.password || '';

        const user = db
          .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
          .get(email) as { id: string; email: string; password_hash: string } | undefined;

        if (!user || !verifyPassword(password, user.password_hash)) {
          return json(res, 401, { error: 'Invalid email or password.' });
        }

        const token = createSessionToken(db, user.id);
        return json(res, 200, {
          session: { user: { id: user.id, email: user.email }, accessToken: token, mode: 'local' },
          profile: getProfile(db, user.id),
        });
      }

      if (pathname === '/api/auth/demo' && method === 'POST') {
        const body = await parseJsonBody<{ timezone?: string }>(req);
        const timezone = body.timezone || 'UTC';
        const demoEmail = 'demo@orael.app';
        let user = db
          .prepare('SELECT id, email FROM users WHERE email = ?')
          .get(demoEmail) as { id: string; email: string } | undefined;

        if (!user) {
          const userId = crypto.randomUUID();
          const now = new Date().toISOString();
          db.prepare(
            'INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
          ).run(userId, demoEmail, hashPassword(crypto.randomBytes(16).toString('hex')), now);
          db.prepare(
            `INSERT INTO profiles (id, email, full_name, avatar_color, bio, onboarding_completed, is_demo_account, created_at, updated_at)
             VALUES (?, ?, 'Alex Mercer', '#6C6899', 'Productive builder exploring ORAEL.', 1, 1, ?, ?)`
          ).run(userId, demoEmail, now, now);
          db.prepare(
            `INSERT INTO user_preferences (user_id, timezone, created_at, updated_at)
             VALUES (?, ?, ?, ?)`
          ).run(userId, timezone, now, now);
          seedSampleWorkspaceForUser(db, userId);
          user = { id: userId, email: demoEmail };
        } else {
          const prefs = getPreferences(db, user.id);
          if (prefs.timezone !== timezone && timezone !== 'UTC') {
            db.prepare('UPDATE user_preferences SET timezone = ? WHERE user_id = ?').run(
              timezone,
              user.id
            );
          }
        }

        const token = createSessionToken(db, user.id);
        return json(res, 200, {
          session: { user: { id: user.id, email: user.email }, accessToken: token, mode: 'local' },
          profile: getProfile(db, user.id),
        });
      }

      if (pathname === '/api/auth/forgot-password' && method === 'POST') {
        const body = await parseJsonBody<{ email?: string }>(req);
        const email = (body.email || '').trim().toLowerCase();
        const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
          | { id: string }
          | undefined;

        if (!user) {
          // Do not leak email existence in general, return generic confirmation
          return json(res, 200, {
            ok: true,
            message: 'If an account matches that email, recovery instructions have been issued.',
          });
        }

        const resetCode = crypto.randomInt(100000, 999999).toString();
        const now = new Date().toISOString();
        const expires = new Date(Date.now() + 30 * 60_000).toISOString();
        db.prepare(
          'INSERT INTO password_resets (token, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)'
        ).run(resetCode, user.id, expires, now);

        // In local self-hosted dev mode without SMTP, expose the recovery code in response/logs so the flow can be tested cleanly.
        return json(res, 200, {
          ok: true,
          message: 'Recovery code generated (local mode). Enter this 6-digit code to reset your password.',
          localRecoveryCode: resetCode,
        });
      }

      if (pathname === '/api/auth/reset-password' && method === 'POST') {
        const body = await parseJsonBody<{
          email?: string;
          code?: string;
          new_password?: string;
        }>(req);
        const email = (body.email || '').trim().toLowerCase();
        const code = (body.code || '').trim();
        const newPw = body.new_password || '';

        if (newPw.length < 8) {
          return json(res, 400, { error: 'New password must be at least 8 characters.' });
        }

        const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
          | { id: string }
          | undefined;
        if (!user) return json(res, 400, { error: 'Invalid recovery request.' });

        const reset = db
          .prepare(
            'SELECT token, expires_at, used_at FROM password_resets WHERE token = ? AND user_id = ?'
          )
          .get(code, user.id) as
          | { token: string; expires_at: string; used_at: string | null }
          | undefined;

        if (!reset || reset.used_at || new Date(reset.expires_at).getTime() < Date.now()) {
          return json(res, 400, { error: 'Invalid or expired recovery code.' });
        }

        const now = new Date().toISOString();
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(newPw),
          user.id
        );
        db.prepare('UPDATE password_resets SET used_at = ? WHERE token = ?').run(now, code);

        return json(res, 200, { ok: true });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const token = extractBearer(req);
        if (token) {
          db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
        }
        return json(res, 200, { ok: true });
      }

      // Public VAPID key lookup
      if (pathname === '/api/push/vapid-public-key' && method === 'GET') {
        const cfg = ensureVapidConfig(db);
        return json(res, 200, { publicKey: cfg.publicKey });
      }

      // Static frontend serving (must run BEFORE /api auth guard so /, /assets/*, /sw.js load publicly)
      if (!pathname.startsWith('/api')) {
        const distDir = path.resolve(process.cwd(), 'dist');
        if (fs.existsSync(distDir)) {
          const cleanPath = pathname === '/' ? '/index.html' : pathname;
          const filePath = path.join(distDir, cleanPath);
          const resolved =
            fs.existsSync(filePath) && fs.statSync(filePath).isFile()
              ? filePath
              : path.join(distDir, 'index.html');
          const ext = path.extname(resolved);
          const mimeMap: Record<string, string> = {
            '.html': 'text/html; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.woff2': 'font/woff2',
            '.json': 'application/json',
          };
          res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
          fs.createReadStream(resolved).pipe(res);
          return;
        }
      }

      // ---------------- AUTHENTICATED ROUTES ----------------
      const token = extractBearer(req);
      const userId = getUserIdForToken(db, token);
      if (!userId) {
        return json(res, 401, { error: 'Authentication required.' });
      }

      if (pathname === '/api/auth/session' && method === 'GET') {
        const userRow = db.prepare('SELECT id, email FROM users WHERE id = ?').get(userId) as {
          id: string;
          email: string;
        };
        return json(res, 200, {
          session: { user: userRow, accessToken: token, mode: 'local' },
        });
      }

      if (pathname === '/api/auth/change-password' && method === 'POST') {
        const body = await parseJsonBody<{ current_password?: string; new_password?: string }>(req);
        const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as {
          password_hash: string;
        };
        if (!verifyPassword(body.current_password || '', user.password_hash)) {
          return json(res, 400, { error: 'Current password is incorrect.' });
        }
        if ((body.new_password || '').length < 8) {
          return json(res, 400, { error: 'New password must be at least 8 characters.' });
        }
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(body.new_password!),
          userId
        );
        return json(res, 200, { ok: true });
      }

      if (pathname === '/api/auth/account' && method === 'DELETE') {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        return json(res, 200, { ok: true });
      }

      if (pathname === '/api/workspace' && method === 'GET') {
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (pathname === '/api/profile' && method === 'PATCH') {
        const body = await parseJsonBody<{
          full_name?: string;
          avatar_color?: string;
          bio?: string;
          onboarding_completed?: boolean;
        }>(req);
        const current = getProfile(db, userId);
        const now = new Date().toISOString();
        db.prepare(
          `UPDATE profiles
           SET full_name = ?, avatar_color = ?, bio = ?, onboarding_completed = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.full_name ?? current.full_name,
          body.avatar_color ?? current.avatar_color,
          body.bio ?? current.bio,
          body.onboarding_completed !== undefined
            ? body.onboarding_completed
              ? 1
              : 0
            : current.onboarding_completed
              ? 1
              : 0,
          now,
          userId
        );
        return json(res, 200, getProfile(db, userId));
      }

      if (pathname === '/api/preferences' && method === 'PATCH') {
        const body = await parseJsonBody<Record<string, unknown>>(req);
        const current = getPreferences(db, userId);
        const now = new Date().toISOString();
        const next = { ...current, ...body };
        db.prepare(
          `UPDATE user_preferences SET
            timezone = ?, date_format = ?, time_format = ?, week_start = ?,
            working_hours_start = ?, working_hours_end = ?,
            grace_period_minutes = ?, default_reminder_minutes = ?,
            theme = ?, notifications_enabled = ?,
            notify_upcoming = ?, notify_overdue = ?, notify_routine_ending = ?,
            notify_daily_summary = ?, daily_summary_time = ?, notify_weekly_summary = ?,
            updated_at = ?
           WHERE user_id = ?`
        ).run(
          String(next.timezone),
          String(next.date_format),
          String(next.time_format),
          Number(next.week_start),
          String(next.working_hours_start),
          String(next.working_hours_end),
          Number(next.grace_period_minutes),
          Number(next.default_reminder_minutes),
          String(next.theme),
          next.notifications_enabled ? 1 : 0,
          next.notify_upcoming ? 1 : 0,
          next.notify_overdue ? 1 : 0,
          next.notify_routine_ending ? 1 : 0,
          next.notify_daily_summary ? 1 : 0,
          String(next.daily_summary_time),
          next.notify_weekly_summary ? 1 : 0,
          now,
          userId
        );
        return json(res, 200, getPreferences(db, userId));
      }

      // ---------------- GOALS & MILESTONES ----------------
      if (pathname === '/api/goals' && method === 'POST') {
        const body = await parseJsonBody<{
          title: string;
          description?: string;
          category?: string;
          start_date?: string;
          target_date?: string | null;
          priority?: Priority;
          milestones?: Array<{ title: string; target_date?: string | null }>;
        }>(req);
        if (!body.title?.trim()) return json(res, 400, { error: 'Goal title is required.' });
        const now = new Date().toISOString();
        const goalId = crypto.randomUUID();
        const startDate = body.start_date || now.slice(0, 10);

        db.prepare(
          `INSERT INTO goals (id, user_id, title, description, category, start_date, target_date, priority, status, is_sample, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, NULL, ?, ?)`
        ).run(
          goalId,
          userId,
          body.title.trim(),
          body.description ?? '',
          body.category ?? 'Personal',
          startDate,
          body.target_date ?? null,
          body.priority ?? 'medium',
          now,
          now
        );

        if (Array.isArray(body.milestones)) {
          body.milestones.forEach((m, index) => {
            if (!m.title?.trim()) return;
            db.prepare(
              `INSERT INTO goal_milestones (id, goal_id, user_id, title, description, target_date, position, is_completed, completed_at, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, '', ?, ?, 0, NULL, 0, ?, ?)`
            ).run(crypto.randomUUID(), goalId, userId, m.title.trim(), m.target_date ?? null, index, now, now);
          });
        }

        return json(res, 201, getWorkspaceSnapshot(db, userId));
      }

      const goalMatch = pathname.match(/^\/api\/goals\/([^/]+)$/);
      if (goalMatch && method === 'PATCH') {
        const goalId = goalMatch[1];
        const body = await parseJsonBody<{
          title?: string;
          description?: string;
          category?: string;
          start_date?: string;
          target_date?: string | null;
          priority?: Priority;
          status?: 'active' | 'completed' | 'paused' | 'archived';
        }>(req);
        const row = db
          .prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?')
          .get(goalId, userId) as Record<string, unknown> | undefined;
        if (!row) return json(res, 404, { error: 'Goal not found' });

        const now = new Date().toISOString();
        const status = body.status ?? String(row.status);
        const completedAt =
          status === 'completed' ? (row.completed_at ? String(row.completed_at) : now) : null;

        db.prepare(
          `UPDATE goals SET title = ?, description = ?, category = ?, start_date = ?, target_date = ?, priority = ?, status = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(
          body.title ?? String(row.title),
          body.description ?? String(row.description),
          body.category ?? String(row.category),
          body.start_date ?? String(row.start_date),
          body.target_date !== undefined ? body.target_date : (row.target_date as string | null),
          body.priority ?? String(row.priority),
          status,
          completedAt,
          now,
          goalId,
          userId
        );
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (goalMatch && method === 'DELETE') {
        db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(goalMatch[1], userId);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      const goalMsMatch = pathname.match(/^\/api\/goals\/([^/]+)\/milestones$/);
      if (goalMsMatch && method === 'POST') {
        const goalId = goalMsMatch[1];
        const body = await parseJsonBody<{
          title: string;
          description?: string;
          target_date?: string | null;
        }>(req);
        if (!body.title?.trim()) return json(res, 400, { error: 'Milestone title is required.' });
        const maxPos = db
          .prepare('SELECT COALESCE(MAX(position), -1) AS mp FROM goal_milestones WHERE goal_id = ?')
          .get(goalId) as { mp: number };
        const now = new Date().toISOString();
        db.prepare(
          `INSERT INTO goal_milestones (id, goal_id, user_id, title, description, target_date, position, is_completed, completed_at, is_sample, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, ?, ?)`
        ).run(
          crypto.randomUUID(),
          goalId,
          userId,
          body.title.trim(),
          body.description ?? '',
          body.target_date ?? null,
          Number(maxPos.mp) + 1,
          now,
          now
        );
        return json(res, 201, getWorkspaceSnapshot(db, userId));
      }

      const msMatch = pathname.match(/^\/api\/milestones\/([^/]+)$/);
      if (msMatch && method === 'PATCH') {
        const msId = msMatch[1];
        const body = await parseJsonBody<{
          title?: string;
          is_completed?: boolean;
          target_date?: string | null;
        }>(req);
        const row = db
          .prepare('SELECT * FROM goal_milestones WHERE id = ? AND user_id = ?')
          .get(msId, userId) as Record<string, unknown> | undefined;
        if (!row) return json(res, 404, { error: 'Milestone not found' });
        const now = new Date().toISOString();
        const isComp =
          body.is_completed !== undefined ? body.is_completed : Boolean(Number(row.is_completed));
        const completedAt = isComp
          ? row.completed_at
            ? String(row.completed_at)
            : now
          : null;

        db.prepare(
          `UPDATE goal_milestones SET title = ?, target_date = ?, is_completed = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(
          body.title ?? String(row.title),
          body.target_date !== undefined ? body.target_date : (row.target_date as string | null),
          isComp ? 1 : 0,
          completedAt,
          now,
          msId,
          userId
        );
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (msMatch && method === 'DELETE') {
        db.prepare('DELETE FROM goal_milestones WHERE id = ? AND user_id = ?').run(msMatch[1], userId);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      // ---------------- ROUTINES & VERSIONING ----------------
      if (pathname === '/api/routines' && method === 'POST') {
        const body = await parseJsonBody<{
          title: string;
          description?: string;
          category?: string;
          goal_id?: string | null;
          effective_from?: string;
          label?: string;
          items: RoutineTaskSnapshot[];
        }>(req);
        if (!body.title?.trim()) return json(res, 400, { error: 'Routine title is required.' });
        if (!Array.isArray(body.items) || body.items.length === 0) {
          return json(res, 400, { error: 'Add at least one activity to the routine.' });
        }
        createRoutineWithInitialVersion(db, userId, {
          ...body,
          category: body.category || 'Routine',
        });
        return json(res, 201, getWorkspaceSnapshot(db, userId));
      }

      const routineMatch = pathname.match(/^\/api\/routines\/([^/]+)$/);
      if (routineMatch && method === 'PATCH') {
        const routineId = routineMatch[1];
        const body = await parseJsonBody<{
          title?: string;
          description?: string;
          category?: string;
          goal_id?: string | null;
          label?: string;
          change_summary?: string;
          effective_from?: string;
          items: RoutineTaskSnapshot[];
        }>(req);
        updateRoutineCreatingNewVersion(db, userId, routineId, body);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (routineMatch && method === 'DELETE') {
        const routineId = routineMatch[1];
        // Preserve historical completed occurrences if desired? No, delete routine cascades tasks; unlinked occurrences stay or cascade if explicitly deleted
        db.prepare('DELETE FROM routines WHERE id = ? AND user_id = ?').run(routineId, userId);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      const routineStatusMatch = pathname.match(/^\/api\/routines\/([^/]+)\/status$/);
      if (routineStatusMatch && method === 'PATCH') {
        const routineId = routineStatusMatch[1];
        const body = await parseJsonBody<{ status: RoutineStatus }>(req);
        const now = new Date().toISOString();
        const pausedAt = body.status === 'paused' ? now : null;
        db.prepare(
          'UPDATE routines SET status = ?, paused_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
        ).run(body.status, pausedAt, now, routineId, userId);

        if (body.status !== 'active') {
          db.prepare(
            `DELETE FROM task_occurrences WHERE routine_id = ? AND user_id = ? AND status = 'upcoming' AND scheduled_start > ?`
          ).run(routineId, userId, now);
        } else {
          const prefs = getPreferences(db, userId);
          const today = new Date().toISOString().slice(0, 10);
          ensureOccurrencesWindow(db, userId, today, today);
          // Also ensure 30 days ahead in user's tz
          const snap = getWorkspaceSnapshot(db, userId);
          void prefs;
          return json(res, 200, snap);
        }
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      // ---------------- TASKS & OCCURRENCES ----------------
      if (pathname === '/api/tasks' && method === 'POST') {
        const body = await parseJsonBody<{
          title: string;
          description?: string;
          notes?: string;
          category?: TaskCategory;
          priority?: Priority;
          goal_id?: string | null;
          routine_id?: string | null;
          start_date: string;
          end_date?: string | null;
          start_time: string;
          end_time: string;
          deadline?: string | null;
          reminder_minutes?: number | null;
          recurrence_rule?: RecurrenceRule | null;
        }>(req);
        if (!body.title?.trim()) return json(res, 400, { error: 'Task title is required.' });
        createTaskAndOccurrences(db, userId, {
          ...body,
          category: body.category || 'Deep Work',
          priority: body.priority || 'medium',
        });
        return json(res, 201, getWorkspaceSnapshot(db, userId));
      }

      if (pathname === '/api/tasks/ensure-window' && method === 'POST') {
        const body = await parseJsonBody<{ windowStart: string; windowEnd: string }>(req);
        ensureOccurrencesWindow(db, userId, body.windowStart, body.windowEnd);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      const occActionMatch = pathname.match(
        /^\/api\/occurrences\/([^/]+)\/(complete|skip|reschedule|start)$/
      );
      if (occActionMatch && method === 'POST') {
        const occId = occActionMatch[1];
        const action = occActionMatch[2];
        const now = new Date().toISOString();

        if (action === 'complete') {
          const body = await parseJsonBody<{ completed_at?: string }>(req);
          completeOccurrence(db, userId, occId, body.completed_at);
        } else if (action === 'skip') {
          db.prepare(
            `UPDATE task_occurrences SET status = 'skipped', updated_at = ? WHERE id = ? AND user_id = ?`
          ).run(now, occId, userId);
        } else if (action === 'start') {
          db.prepare(
            `UPDATE task_occurrences SET status = 'in_progress', updated_at = ? WHERE id = ? AND user_id = ?`
          ).run(now, occId, userId);
        } else if (action === 'reschedule') {
          const body = await parseJsonBody<{
            date: string;
            start_time: string;
            end_time: string;
          }>(req);
          rescheduleOccurrence(db, userId, occId, body.date, body.start_time, body.end_time);
        }

        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      const occMatch = pathname.match(/^\/api\/occurrences\/([^/]+)$/);
      if (occMatch && method === 'PATCH') {
        const occId = occMatch[1];
        const body = await parseJsonBody<{
          scope?: EditScope;
          title?: string;
          description?: string;
          notes?: string;
          category?: TaskCategory;
          priority?: Priority;
          goal_id?: string | null;
          occurrence_date?: string;
          start_time?: string;
          end_time?: string;
          reminder_minutes?: number | null;
          recurrence_rule?: RecurrenceRule | null;
          status?: TaskOccurrence['status'];
        }>(req);
        updateOccurrenceWithScope(db, userId, occId, body.scope ?? 'single', body);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (occMatch && method === 'DELETE') {
        const scope = (urlObj.searchParams.get('scope') as EditScope) || 'single';
        deleteOccurrenceWithScope(db, userId, occMatch[1], scope);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      // ---------------- NOTIFICATIONS & WEB PUSH ----------------
      if (pathname === '/api/notifications' && method === 'POST') {
        const body = await parseJsonBody<{
          occurrence_id?: string | null;
          routine_id?: string | null;
          type: string;
          title: string;
          body: string;
          action_url?: string | null;
          dedupe_key?: string | null;
        }>(req);
        const now = new Date().toISOString();
        db.prepare(
          `INSERT OR IGNORE INTO notifications (id, user_id, occurrence_id, routine_id, type, title, body, action_url, dedupe_key, scheduled_for, read_at, is_sample, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)`
        ).run(
          crypto.randomUUID(),
          userId,
          body.occurrence_id ?? null,
          body.routine_id ?? null,
          body.type,
          body.title,
          body.body,
          body.action_url ?? null,
          body.dedupe_key ?? null,
          now,
          now
        );
        return json(res, 201, getWorkspaceSnapshot(db, userId).notifications);
      }

      if (pathname === '/api/notifications/read-all' && method === 'POST') {
        const now = new Date().toISOString();
        db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(
          now,
          userId
        );
        return json(res, 200, getWorkspaceSnapshot(db, userId).notifications);
      }

      const notifReadMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
      if (notifReadMatch && method === 'PATCH') {
        const now = new Date().toISOString();
        db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?').run(
          now,
          notifReadMatch[1],
          userId
        );
        return json(res, 200, getWorkspaceSnapshot(db, userId).notifications);
      }

      const notifDelMatch = pathname.match(/^\/api\/notifications\/([^/]+)$/);
      if (notifDelMatch && method === 'DELETE') {
        db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(
          notifDelMatch[1],
          userId
        );
        return json(res, 200, getWorkspaceSnapshot(db, userId).notifications);
      }

      if (pathname === '/api/push/subscribe' && method === 'POST') {
        const body = await parseJsonBody<{
          endpoint: string;
          keys: { p256dh: string; auth: string };
        }>(req);
        if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
          return json(res, 400, { error: 'Invalid push subscription payload.' });
        }
        const now = new Date().toISOString();
        db.prepare(
          `INSERT OR REPLACE INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          userId,
          body.endpoint,
          body.keys.p256dh,
          body.keys.auth,
          String(req.headers['user-agent'] || ''),
          now
        );
        return json(res, 201, { ok: true });
      }

      if (pathname === '/api/push/test' && method === 'POST') {
        const sent = await dispatchWebPushForUser(db, userId, {
          title: 'ORAEL · Notifications Active',
          body: 'Push reminders are connected and ready for your schedule.',
          url: '/?view=settings',
        });
        return json(res, 200, { ok: true, sent });
      }

      // ---------------- SAMPLE DATA & EXPORT ----------------
      if (pathname === '/api/demo/load' && method === 'POST') {
        seedSampleWorkspaceForUser(db, userId);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (pathname === '/api/demo/clear' && method === 'POST') {
        clearSampleWorkspaceForUser(db, userId);
        return json(res, 200, getWorkspaceSnapshot(db, userId));
      }

      if (pathname === '/api/export' && method === 'GET') {
        const snap = getWorkspaceSnapshot(db, userId);
        return json(res, 200, { exportedAt: new Date().toISOString(), app: 'ORAEL', data: snap });
      }

      return json(res, 404, { error: 'Not found' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      return json(res, 500, { error: message });
    }
  };
}

// Start HTTP server only when executed directly as server entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith('server/index.ts');
if (isMain) {
  const port = Number(process.env.PORT || 4310);
  const db = getDb();
  ensureVapidConfig(db);
  const server = http.createServer(createRequestHandler(db));

  const timer = setInterval(() => {
    void processDueReminders(db);
  }, 15_000);
  timer.unref();

  server.listen(port, () => {
    console.log(`[ORAEL API] SQLite backend listening on http://localhost:${port}`);
  });
}
