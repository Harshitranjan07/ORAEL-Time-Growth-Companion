import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  EditScope,
  Goal,
  GoalMilestone,
  OraelNotification,
  Priority,
  Profile,
  RecurrenceRule,
  Routine,
  RoutineStatus,
  RoutineTaskSnapshot,
  RoutineVersion,
  TaskCategory,
  TaskDefinition,
  TaskOccurrence,
  UserPreferences,
  WorkspaceSnapshot,
} from '../src/types/domain.ts';
import {
  addDays,
  buildOccurrenceTimestamps,
  todayPlainDate,
} from '../src/domain/temporal.ts';
import { generateOccurrencesForTask } from '../src/domain/recurrence.ts';
import { evaluatePunctuality } from '../src/domain/analytics.ts';
import { buildSampleDataset } from '../src/domain/sampleData.ts';

function boolFromInt(v: unknown): boolean {
  return Boolean(Number(v));
}

function intFromBool(v: boolean): number {
  return v ? 1 : 0;
}

export function getProfile(db: DatabaseSync, userId: string): Profile {
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(userId) as Record<string, unknown>;
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name ?? ''),
    avatar_color: String(row.avatar_color ?? '#6C6899'),
    bio: String(row.bio ?? ''),
    onboarding_completed: boolFromInt(row.onboarding_completed),
    is_demo_account: boolFromInt(row.is_demo_account),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getPreferences(db: DatabaseSync, userId: string): UserPreferences {
  const row = db
    .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
    .get(userId) as Record<string, unknown>;
  return {
    user_id: String(row.user_id),
    timezone: String(row.timezone || 'UTC'),
    date_format: (row.date_format as UserPreferences['date_format']) || 'MMM d, yyyy',
    time_format: (row.time_format as UserPreferences['time_format']) || '12h',
    week_start: (Number(row.week_start ?? 1) as 0 | 1 | 6),
    working_hours_start: String(row.working_hours_start || '09:00'),
    working_hours_end: String(row.working_hours_end || '18:00'),
    grace_period_minutes: Number(row.grace_period_minutes ?? 5),
    default_reminder_minutes: Number(row.default_reminder_minutes ?? 10),
    theme: (row.theme as UserPreferences['theme']) || 'system',
    notifications_enabled: boolFromInt(row.notifications_enabled),
    notify_upcoming: boolFromInt(row.notify_upcoming),
    notify_overdue: boolFromInt(row.notify_overdue),
    notify_routine_ending: boolFromInt(row.notify_routine_ending),
    notify_daily_summary: boolFromInt(row.notify_daily_summary),
    daily_summary_time: String(row.daily_summary_time || '07:30'),
    notify_weekly_summary: boolFromInt(row.notify_weekly_summary),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapGoal(row: Record<string, unknown>): Goal {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'Personal'),
    start_date: String(row.start_date),
    target_date: row.target_date ? String(row.target_date) : null,
    priority: row.priority as Priority,
    status: row.status as Goal['status'],
    is_sample: boolFromInt(row.is_sample),
    completed_at: row.completed_at ? String(row.completed_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapMilestone(row: Record<string, unknown>): GoalMilestone {
  return {
    id: String(row.id),
    goal_id: String(row.goal_id),
    user_id: String(row.user_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    target_date: row.target_date ? String(row.target_date) : null,
    position: Number(row.position ?? 0),
    is_completed: boolFromInt(row.is_completed),
    completed_at: row.completed_at ? String(row.completed_at) : null,
    is_sample: boolFromInt(row.is_sample),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapRoutine(row: Record<string, unknown>): Routine {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: row.goal_id ? String(row.goal_id) : null,
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'Routine'),
    status: row.status as RoutineStatus,
    current_version_id: row.current_version_id ? String(row.current_version_id) : null,
    is_sample: boolFromInt(row.is_sample),
    paused_at: row.paused_at ? String(row.paused_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapRoutineVersion(row: Record<string, unknown>): RoutineVersion {
  let snapshot: RoutineTaskSnapshot[] = [];
  try {
    snapshot = JSON.parse(String(row.schedule_snapshot || '[]'));
  } catch {
    snapshot = [];
  }
  return {
    id: String(row.id),
    routine_id: String(row.routine_id),
    user_id: String(row.user_id),
    version_number: Number(row.version_number),
    label: String(row.label ?? ''),
    change_summary: String(row.change_summary ?? ''),
    effective_from: String(row.effective_from),
    effective_until: row.effective_until ? String(row.effective_until) : null,
    schedule_snapshot: snapshot,
    is_sample: boolFromInt(row.is_sample),
    created_at: String(row.created_at),
  };
}

function mapTask(row: Record<string, unknown>): TaskDefinition {
  let rule: RecurrenceRule | null = null;
  if (row.recurrence_rule) {
    try {
      rule = JSON.parse(String(row.recurrence_rule));
    } catch {
      rule = null;
    }
  }
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: row.goal_id ? String(row.goal_id) : null,
    routine_id: row.routine_id ? String(row.routine_id) : null,
    routine_version_id: row.routine_version_id ? String(row.routine_version_id) : null,
    title: String(row.title),
    description: String(row.description ?? ''),
    notes: String(row.notes ?? ''),
    category: row.category as TaskCategory,
    priority: row.priority as Priority,
    start_date: String(row.start_date),
    end_date: row.end_date ? String(row.end_date) : null,
    start_time: String(row.start_time),
    end_time: String(row.end_time),
    duration_minutes: Number(row.duration_minutes ?? 60),
    timezone: String(row.timezone || 'UTC'),
    deadline: row.deadline ? String(row.deadline) : null,
    reminder_minutes:
      row.reminder_minutes !== null && row.reminder_minutes !== undefined
        ? Number(row.reminder_minutes)
        : null,
    is_recurring: boolFromInt(row.is_recurring),
    recurrence_rule: rule,
    is_active: boolFromInt(row.is_active),
    is_sample: boolFromInt(row.is_sample),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapOccurrence(row: Record<string, unknown>): TaskOccurrence {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    task_id: String(row.task_id),
    goal_id: row.goal_id ? String(row.goal_id) : null,
    routine_id: row.routine_id ? String(row.routine_id) : null,
    routine_version_id: row.routine_version_id ? String(row.routine_version_id) : null,
    title: String(row.title),
    description: String(row.description ?? ''),
    notes: String(row.notes ?? ''),
    category: row.category as TaskCategory,
    priority: row.priority as Priority,
    occurrence_date: String(row.occurrence_date),
    start_time: String(row.start_time),
    end_time: String(row.end_time),
    scheduled_start: String(row.scheduled_start),
    scheduled_end: String(row.scheduled_end),
    original_scheduled_start: row.original_scheduled_start
      ? String(row.original_scheduled_start)
      : null,
    actual_completed_at: row.actual_completed_at ? String(row.actual_completed_at) : null,
    status: row.status as TaskOccurrence['status'],
    punctuality_status: row.punctuality_status as TaskOccurrence['punctuality_status'],
    delay_minutes:
      row.delay_minutes !== null && row.delay_minutes !== undefined
        ? Number(row.delay_minutes)
        : null,
    reminder_minutes:
      row.reminder_minutes !== null && row.reminder_minutes !== undefined
        ? Number(row.reminder_minutes)
        : null,
    reminder_sent_at: row.reminder_sent_at ? String(row.reminder_sent_at) : null,
    is_override: boolFromInt(row.is_override),
    rescheduled_from_id: row.rescheduled_from_id ? String(row.rescheduled_from_id) : null,
    generation_key: row.generation_key ? String(row.generation_key) : null,
    is_sample: boolFromInt(row.is_sample),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapNotification(row: Record<string, unknown>): OraelNotification {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    occurrence_id: row.occurrence_id ? String(row.occurrence_id) : null,
    routine_id: row.routine_id ? String(row.routine_id) : null,
    type: row.type as OraelNotification['type'],
    title: String(row.title),
    body: String(row.body),
    action_url: row.action_url ? String(row.action_url) : null,
    dedupe_key: row.dedupe_key ? String(row.dedupe_key) : null,
    scheduled_for: String(row.scheduled_for),
    read_at: row.read_at ? String(row.read_at) : null,
    is_sample: boolFromInt(row.is_sample),
    created_at: String(row.created_at),
  };
}

export function ensureOccurrencesWindow(
  db: DatabaseSync,
  userId: string,
  windowStart: string,
  windowEnd: string
): void {
  const tasks = (
    db.prepare('SELECT * FROM tasks WHERE user_id = ? AND is_active = 1').all(userId) as Record<
      string,
      unknown
    >[]
  ).map(mapTask);

  const routines = (
    db.prepare('SELECT id, status FROM routines WHERE user_id = ?').all(userId) as Array<{
      id: string;
      status: RoutineStatus;
    }>
  ).reduce((acc, r) => {
    acc.set(r.id, r.status);
    return acc;
  }, new Map<string, RoutineStatus>());

  const existing = db
    .prepare(
      'SELECT task_id, occurrence_date, generation_key, routine_version_id FROM task_occurrences WHERE user_id = ?'
    )
    .all(userId) as Array<
    Pick<TaskOccurrence, 'task_id' | 'occurrence_date' | 'generation_key' | 'routine_version_id'>
  >;

  const nowIso = new Date().toISOString();
  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO task_occurrences (
      id, user_id, task_id, goal_id, routine_id, routine_version_id,
      title, description, notes, category, priority,
      occurrence_date, start_time, end_time, scheduled_start, scheduled_end,
      original_scheduled_start, actual_completed_at, status, punctuality_status, delay_minutes,
      reminder_minutes, reminder_sent_at, is_override, rescheduled_from_id, generation_key,
      is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'upcoming', 'none', NULL, ?, NULL, 0, NULL, ?, ?, ?, ?)`
  );

  for (const task of tasks) {
    if (task.routine_id) {
      const rStatus = routines.get(task.routine_id);
      if (rStatus && rStatus !== 'active') continue;
    }

    const drafts = generateOccurrencesForTask(task, windowStart, windowEnd, existing);
    for (const d of drafts) {
      const id = crypto.randomUUID();
      insertStmt.run(
        id,
        d.user_id,
        d.task_id,
        d.goal_id,
        d.routine_id,
        d.routine_version_id,
        d.title,
        d.description,
        d.notes,
        d.category,
        d.priority,
        d.occurrence_date,
        d.start_time,
        d.end_time,
        d.scheduled_start,
        d.scheduled_end,
        d.scheduled_start,
        d.reminder_minutes,
        d.generation_key,
        intFromBool(d.is_sample),
        nowIso,
        nowIso
      );
      existing.push({
        task_id: d.task_id,
        occurrence_date: d.occurrence_date,
        generation_key: d.generation_key,
        routine_version_id: d.routine_version_id,
      });
    }
  }
}

export function getWorkspaceSnapshot(db: DatabaseSync, userId: string): WorkspaceSnapshot {
  const profile = getProfile(db, userId);
  const preferences = getPreferences(db, userId);
  const today = todayPlainDate(preferences.timezone);
  ensureOccurrencesWindow(db, userId, addDays(today, -7), addDays(today, 45));

  const goals = (
    db
      .prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapGoal);

  const milestones = (
    db
      .prepare('SELECT * FROM goal_milestones WHERE user_id = ? ORDER BY position ASC, created_at ASC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapMilestone);

  const routines = (
    db
      .prepare('SELECT * FROM routines WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapRoutine);

  const routineVersions = (
    db
      .prepare('SELECT * FROM routine_versions WHERE user_id = ? ORDER BY version_number ASC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapRoutineVersion);

  const tasks = (
    db
      .prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapTask);

  const occurrences = (
    db
      .prepare('SELECT * FROM task_occurrences WHERE user_id = ? ORDER BY scheduled_start ASC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapOccurrence);

  const notifications = (
    db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80')
      .all(userId) as Record<string, unknown>[]
  ).map(mapNotification);

  return {
    profile,
    preferences,
    goals,
    milestones,
    routines,
    routineVersions,
    tasks,
    occurrences,
    notifications,
  };
}

export function seedSampleWorkspaceForUser(db: DatabaseSync, userId: string): void {
  const prefs = getPreferences(db, userId);
  const sample = buildSampleDataset(userId, prefs.timezone, prefs.grace_period_minutes);

  // Clear existing sample records first so reloads stay clean
  clearSampleWorkspaceForUser(db, userId);

  const insertGoal = db.prepare(
    `INSERT INTO goals (id, user_id, title, description, category, start_date, target_date, priority, status, is_sample, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  );

  const idMap = new Map<string, string>();
  const mapId = (oldId: string | null): string | null => {
    if (!oldId) return null;
    let next = idMap.get(oldId);
    if (!next) {
      next = crypto.randomUUID();
      idMap.set(oldId, next);
    }
    return next;
  };

  for (const g of sample.goals) {
    const newId = mapId(g.id)!;
    insertGoal.run(
      newId,
      userId,
      g.title,
      g.description,
      g.category,
      g.start_date,
      g.target_date,
      g.priority,
      g.status,
      g.completed_at,
      g.created_at,
      g.updated_at
    );
  }

  const insertMilestone = db.prepare(
    `INSERT INTO goal_milestones (id, goal_id, user_id, title, description, target_date, position, is_completed, completed_at, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const m of sample.milestones) {
    insertMilestone.run(
      mapId(m.id)!,
      mapId(m.goal_id)!,
      userId,
      m.title,
      m.description,
      m.target_date,
      m.position,
      intFromBool(m.is_completed),
      m.completed_at,
      m.created_at,
      m.updated_at
    );
  }

  const insertRoutine = db.prepare(
    `INSERT INTO routines (id, user_id, goal_id, title, description, category, status, current_version_id, is_sample, paused_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  );
  for (const r of sample.routines) {
    insertRoutine.run(
      mapId(r.id)!,
      userId,
      mapId(r.goal_id),
      r.title,
      r.description,
      r.category,
      r.status,
      mapId(r.current_version_id),
      r.paused_at,
      r.created_at,
      r.updated_at
    );
  }

  const insertVersion = db.prepare(
    `INSERT INTO routine_versions (id, routine_id, user_id, version_number, label, change_summary, effective_from, effective_until, schedule_snapshot, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  for (const v of sample.routineVersions) {
    insertVersion.run(
      mapId(v.id)!,
      mapId(v.routine_id)!,
      userId,
      v.version_number,
      v.label,
      v.change_summary,
      v.effective_from,
      v.effective_until,
      JSON.stringify(v.schedule_snapshot),
      v.created_at
    );
  }

  const insertTask = db.prepare(
    `INSERT INTO tasks (id, user_id, goal_id, routine_id, routine_version_id, title, description, notes, category, priority, start_date, end_date, start_time, end_time, duration_minutes, timezone, deadline, reminder_minutes, is_recurring, recurrence_rule, is_active, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const t of sample.tasks) {
    insertTask.run(
      mapId(t.id)!,
      userId,
      mapId(t.goal_id),
      mapId(t.routine_id),
      mapId(t.routine_version_id),
      t.title,
      t.description,
      t.notes,
      t.category,
      t.priority,
      t.start_date,
      t.end_date,
      t.start_time,
      t.end_time,
      t.duration_minutes,
      t.timezone,
      t.deadline,
      t.reminder_minutes,
      intFromBool(t.is_recurring),
      t.recurrence_rule ? JSON.stringify(t.recurrence_rule) : null,
      intFromBool(t.is_active),
      t.created_at,
      t.updated_at
    );
  }

  const insertOcc = db.prepare(
    `INSERT INTO task_occurrences (id, user_id, task_id, goal_id, routine_id, routine_version_id, title, description, notes, category, priority, occurrence_date, start_time, end_time, scheduled_start, scheduled_end, original_scheduled_start, actual_completed_at, status, punctuality_status, delay_minutes, reminder_minutes, reminder_sent_at, is_override, rescheduled_from_id, generation_key, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const o of sample.occurrences) {
    const mappedTaskId = mapId(o.task_id)!;
    const mappedVerId = mapId(o.routine_version_id);
    insertOcc.run(
      mapId(o.id)!,
      userId,
      mappedTaskId,
      mapId(o.goal_id),
      mapId(o.routine_id),
      mappedVerId,
      o.title,
      o.description,
      o.notes,
      o.category,
      o.priority,
      o.occurrence_date,
      o.start_time,
      o.end_time,
      o.scheduled_start,
      o.scheduled_end,
      o.original_scheduled_start,
      o.actual_completed_at,
      o.status,
      o.punctuality_status,
      o.delay_minutes,
      o.reminder_minutes,
      o.reminder_sent_at,
      intFromBool(o.is_override),
      null,
      `${mappedTaskId}:${o.occurrence_date}:${mappedVerId ?? 'standalone'}`,
      o.created_at,
      o.updated_at
    );
  }

  const insertNotif = db.prepare(
    `INSERT OR IGNORE INTO notifications (id, user_id, occurrence_id, routine_id, type, title, body, action_url, dedupe_key, scheduled_for, read_at, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  for (const n of sample.notifications) {
    insertNotif.run(
      mapId(n.id)!,
      userId,
      mapId(n.occurrence_id),
      mapId(n.routine_id),
      n.type,
      n.title,
      n.body,
      n.action_url,
      n.dedupe_key,
      n.scheduled_for,
      n.read_at,
      n.created_at
    );
  }
}

export function clearSampleWorkspaceForUser(db: DatabaseSync, userId: string): void {
  db.prepare('DELETE FROM notifications WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM task_occurrences WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM tasks WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM routine_versions WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM routines WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM goal_milestones WHERE user_id = ? AND is_sample = 1').run(userId);
  db.prepare('DELETE FROM goals WHERE user_id = ? AND is_sample = 1').run(userId);
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  notes?: string;
  category: TaskCategory;
  priority: Priority;
  goal_id?: string | null;
  routine_id?: string | null;
  routine_version_id?: string | null;
  start_date: string;
  end_date?: string | null;
  start_time: string;
  end_time: string;
  deadline?: string | null;
  reminder_minutes?: number | null;
  recurrence_rule?: RecurrenceRule | null;
}

export function createTaskAndOccurrences(
  db: DatabaseSync,
  userId: string,
  payload: CreateTaskPayload
): { task: TaskDefinition; occurrences: TaskOccurrence[] } {
  const prefs = getPreferences(db, userId);
  const nowIso = new Date().toISOString();
  const taskId = crypto.randomUUID();
  const ts = buildOccurrenceTimestamps(
    payload.start_date,
    payload.start_time,
    payload.end_time,
    prefs.timezone
  );

  const isRecurring = Boolean(
    payload.recurrence_rule && payload.recurrence_rule.frequency !== 'none'
  );

  db.prepare(
    `INSERT INTO tasks (
      id, user_id, goal_id, routine_id, routine_version_id,
      title, description, notes, category, priority,
      start_date, end_date, start_time, end_time, duration_minutes,
      timezone, deadline, reminder_minutes, is_recurring, recurrence_rule,
      is_active, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
  ).run(
    taskId,
    userId,
    payload.goal_id ?? null,
    payload.routine_id ?? null,
    payload.routine_version_id ?? null,
    payload.title,
    payload.description ?? '',
    payload.notes ?? '',
    payload.category,
    payload.priority,
    payload.start_date,
    payload.end_date ?? null,
    payload.start_time,
    payload.end_time,
    ts.duration_minutes,
    prefs.timezone,
    payload.deadline ?? null,
    payload.reminder_minutes ?? null,
    intFromBool(isRecurring),
    payload.recurrence_rule ? JSON.stringify(payload.recurrence_rule) : null,
    nowIso,
    nowIso
  );

  const today = todayPlainDate(prefs.timezone);
  const windowEnd = addDays(
    payload.start_date > today ? payload.start_date : today,
    45
  );
  ensureOccurrencesWindow(db, userId, payload.start_date, windowEnd);

  const task = mapTask(
    db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as Record<string, unknown>
  );
  const occurrences = (
    db
      .prepare('SELECT * FROM task_occurrences WHERE task_id = ? ORDER BY scheduled_start ASC')
      .all(taskId) as Record<string, unknown>[]
  ).map(mapOccurrence);

  return { task, occurrences };
}

export function createRoutineWithInitialVersion(
  db: DatabaseSync,
  userId: string,
  input: {
    title: string;
    description?: string;
    category: string;
    goal_id?: string | null;
    effective_from?: string;
    label?: string;
    items: RoutineTaskSnapshot[];
  }
): { routine: Routine; version: RoutineVersion } {
  const prefs = getPreferences(db, userId);
  const nowIso = new Date().toISOString();
  const routineId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const effectiveFrom = input.effective_from || todayPlainDate(prefs.timezone);

  db.prepare(
    `INSERT INTO routines (id, user_id, goal_id, title, description, category, status, current_version_id, is_sample, paused_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, 0, NULL, ?, ?)`
  ).run(
    routineId,
    userId,
    input.goal_id ?? null,
    input.title,
    input.description ?? '',
    input.category || 'Routine',
    nowIso,
    nowIso
  );

  db.prepare(
    `INSERT INTO routine_versions (id, routine_id, user_id, version_number, label, change_summary, effective_from, effective_until, schedule_snapshot, is_sample, created_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, NULL, ?, 0, ?)`
  ).run(
    versionId,
    routineId,
    userId,
    input.label || 'Initial Schedule (v1)',
    'Initial routine version created',
    effectiveFrom,
    JSON.stringify(input.items),
    nowIso
  );

  db.prepare('UPDATE routines SET current_version_id = ? WHERE id = ?').run(versionId, routineId);

  for (const item of input.items) {
    createTaskAndOccurrences(db, userId, {
      title: item.title,
      description: item.description,
      category: item.category,
      priority: item.priority,
      goal_id: input.goal_id ?? null,
      routine_id: routineId,
      routine_version_id: versionId,
      start_date: effectiveFrom,
      start_time: item.start_time,
      end_time: item.end_time,
      reminder_minutes: item.reminder_minutes,
      recurrence_rule: item.recurrence_rule,
    });
  }

  return {
    routine: mapRoutine(
      db.prepare('SELECT * FROM routines WHERE id = ?').get(routineId) as Record<string, unknown>
    ),
    version: mapRoutineVersion(
      db.prepare('SELECT * FROM routine_versions WHERE id = ?').get(versionId) as Record<
        string,
        unknown
      >
    ),
  };
}

/**
 * Routine Versioning Engine:
 * Preserves the previous routine_version and all completed/skipped/missed/past history,
 * closes effective_until on the previous version, cleans only unstarted future occurrences,
 * creates a new immutable routine_version, and materializes future tasks under the new version.
 */
export function updateRoutineCreatingNewVersion(
  db: DatabaseSync,
  userId: string,
  routineId: string,
  input: {
    title?: string;
    description?: string;
    category?: string;
    goal_id?: string | null;
    label?: string;
    change_summary?: string;
    effective_from?: string;
    items: RoutineTaskSnapshot[];
  }
): { routine: Routine; version: RoutineVersion } {
  const existingRow = db
    .prepare('SELECT * FROM routines WHERE id = ? AND user_id = ?')
    .get(routineId, userId) as Record<string, unknown> | undefined;
  if (!existingRow) throw new Error('Routine not found');

  const existingRoutine = mapRoutine(existingRow);
  const prefs = getPreferences(db, userId);
  const nowIso = new Date().toISOString();
  const effectiveFrom = input.effective_from || todayPlainDate(prefs.timezone);
  const prevEffectiveUntil = addDays(effectiveFrom, -1);

  const latestVer = db
    .prepare(
      'SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM routine_versions WHERE routine_id = ?'
    )
    .get(routineId) as { max_ver: number };
  const nextVerNumber = Number(latestVer.max_ver) + 1;

  // 1. Close previous version without overwriting its historical snapshot
  if (existingRoutine.current_version_id) {
    db.prepare(
      `UPDATE routine_versions
       SET effective_until = CASE WHEN effective_from <= ? THEN ? ELSE effective_from END
       WHERE id = ? AND effective_until IS NULL`
    ).run(prevEffectiveUntil, prevEffectiveUntil, existingRoutine.current_version_id);
  }

  // 2. Deactivate old active task blueprints belonging to prior versions and delete ONLY unstarted future occurrences from effectiveFrom onward
  db.prepare(
    `UPDATE tasks SET is_active = 0, end_date = ?, updated_at = ?
     WHERE routine_id = ? AND user_id = ? AND is_active = 1`
  ).run(prevEffectiveUntil, nowIso, routineId, userId);

  db.prepare(
    `DELETE FROM task_occurrences
     WHERE routine_id = ? AND user_id = ?
       AND occurrence_date >= ?
       AND status IN ('upcoming', 'in_progress')`
  ).run(routineId, userId, effectiveFrom);

  // 3. Create new immutable routine_version
  const newVersionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO routine_versions (id, routine_id, user_id, version_number, label, change_summary, effective_from, effective_until, schedule_snapshot, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, ?)`
  ).run(
    newVersionId,
    routineId,
    userId,
    nextVerNumber,
    input.label || `Version ${nextVerNumber}`,
    input.change_summary || 'Schedule updated',
    effectiveFrom,
    JSON.stringify(input.items),
    nowIso
  );

  // 4. Update master routine metadata
  const goalId = input.goal_id !== undefined ? input.goal_id : existingRoutine.goal_id;
  db.prepare(
    `UPDATE routines
     SET title = ?, description = ?, category = ?, goal_id = ?, current_version_id = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    input.title ?? existingRoutine.title,
    input.description ?? existingRoutine.description,
    input.category ?? existingRoutine.category,
    goalId,
    newVersionId,
    nowIso,
    routineId,
    userId
  );

  // 5. Create new task definitions + occurrences linked to newVersionId
  for (const item of input.items) {
    createTaskAndOccurrences(db, userId, {
      title: item.title,
      description: item.description,
      category: item.category,
      priority: item.priority,
      goal_id: goalId,
      routine_id: routineId,
      routine_version_id: newVersionId,
      start_date: effectiveFrom,
      start_time: item.start_time,
      end_time: item.end_time,
      reminder_minutes: item.reminder_minutes,
      recurrence_rule: item.recurrence_rule,
    });
  }

  return {
    routine: mapRoutine(
      db.prepare('SELECT * FROM routines WHERE id = ?').get(routineId) as Record<string, unknown>
    ),
    version: mapRoutineVersion(
      db.prepare('SELECT * FROM routine_versions WHERE id = ?').get(newVersionId) as Record<
        string,
        unknown
      >
    ),
  };
}

export function completeOccurrence(
  db: DatabaseSync,
  userId: string,
  occId: string,
  completedAtISO?: string
): TaskOccurrence {
  const row = db
    .prepare('SELECT * FROM task_occurrences WHERE id = ? AND user_id = ?')
    .get(occId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Occurrence not found');

  const occ = mapOccurrence(row);
  const prefs = getPreferences(db, userId);
  const actualAt = completedAtISO || new Date().toISOString();
  const punc = evaluatePunctuality(occ.scheduled_start, actualAt, prefs.grace_period_minutes);
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE task_occurrences
     SET status = 'completed', actual_completed_at = ?, punctuality_status = ?, delay_minutes = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(actualAt, punc.punctuality_status, punc.delay_minutes, nowIso, occId, userId);

  return mapOccurrence(
    db.prepare('SELECT * FROM task_occurrences WHERE id = ?').get(occId) as Record<string, unknown>
  );
}

export function rescheduleOccurrence(
  db: DatabaseSync,
  userId: string,
  occId: string,
  newDate: string,
  newStartTime: string,
  newEndTime: string
): { previous: TaskOccurrence; rescheduled: TaskOccurrence } {
  const row = db
    .prepare('SELECT * FROM task_occurrences WHERE id = ? AND user_id = ?')
    .get(occId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Occurrence not found');

  const occ = mapOccurrence(row);
  const prefs = getPreferences(db, userId);
  const nowIso = new Date().toISOString();
  const ts = buildOccurrenceTimestamps(newDate, newStartTime, newEndTime, prefs.timezone);

  // If this was already an isolated reschedule/single task without changing series history,
  // record original as 'rescheduled' and insert a fresh linked occurrence so analytics accurately tracks rescheduled vs missed!
  db.prepare(
    `UPDATE task_occurrences SET status = 'rescheduled', updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(nowIso, occId, userId);

  const newId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO task_occurrences (
      id, user_id, task_id, goal_id, routine_id, routine_version_id,
      title, description, notes, category, priority,
      occurrence_date, start_time, end_time, scheduled_start, scheduled_end,
      original_scheduled_start, actual_completed_at, status, punctuality_status, delay_minutes,
      reminder_minutes, reminder_sent_at, is_override, rescheduled_from_id, generation_key,
      is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'upcoming', 'none', NULL, ?, NULL, 1, ?, NULL, ?, ?, ?)`
  ).run(
    newId,
    userId,
    occ.task_id,
    occ.goal_id,
    occ.routine_id,
    occ.routine_version_id,
    occ.title,
    occ.description,
    occ.notes,
    occ.category,
    occ.priority,
    newDate,
    newStartTime,
    newEndTime,
    ts.scheduled_start,
    ts.scheduled_end,
    ts.scheduled_start,
    occ.reminder_minutes,
    occ.id,
    intFromBool(occ.is_sample),
    nowIso,
    nowIso
  );

  return {
    previous: mapOccurrence(
      db.prepare('SELECT * FROM task_occurrences WHERE id = ?').get(occId) as Record<string, unknown>
    ),
    rescheduled: mapOccurrence(
      db.prepare('SELECT * FROM task_occurrences WHERE id = ?').get(newId) as Record<string, unknown>
    ),
  };
}

export function updateOccurrenceWithScope(
  db: DatabaseSync,
  userId: string,
  occId: string,
  scope: EditScope,
  patch: {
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
  }
): void {
  const row = db
    .prepare('SELECT * FROM task_occurrences WHERE id = ? AND user_id = ?')
    .get(occId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Occurrence not found');

  const occ = mapOccurrence(row);
  const prefs = getPreferences(db, userId);
  const nowIso = new Date().toISOString();

  if (scope === 'single') {
    const dateStr = patch.occurrence_date ?? occ.occurrence_date;
    const startTime = patch.start_time ?? occ.start_time;
    const endTime = patch.end_time ?? occ.end_time;
    const ts = buildOccurrenceTimestamps(dateStr, startTime, endTime, prefs.timezone);

    db.prepare(
      `UPDATE task_occurrences
       SET title = ?, description = ?, notes = ?, category = ?, priority = ?,
           goal_id = ?, occurrence_date = ?, start_time = ?, end_time = ?,
           scheduled_start = ?, scheduled_end = ?, reminder_minutes = ?,
           status = ?, is_override = 1, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      patch.title ?? occ.title,
      patch.description ?? occ.description,
      patch.notes ?? occ.notes,
      patch.category ?? occ.category,
      patch.priority ?? occ.priority,
      patch.goal_id !== undefined ? patch.goal_id : occ.goal_id,
      dateStr,
      startTime,
      endTime,
      ts.scheduled_start,
      ts.scheduled_end,
      patch.reminder_minutes !== undefined ? patch.reminder_minutes : occ.reminder_minutes,
      patch.status ?? occ.status,
      nowIso,
      occId,
      userId
    );
    return;
  }

  const taskRow = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
    .get(occ.task_id, userId) as Record<string, unknown> | undefined;
  if (!taskRow) return;
  const masterTask = mapTask(taskRow);

  if (scope === 'future') {
    const splitDate = occ.occurrence_date;
    const prevEndDate = addDays(splitDate, -1);

    if (prevEndDate < masterTask.start_date) {
      db.prepare('UPDATE tasks SET is_active = 0, updated_at = ? WHERE id = ?').run(
        nowIso,
        masterTask.id
      );
    } else {
      db.prepare('UPDATE tasks SET end_date = ?, updated_at = ? WHERE id = ?').run(
        prevEndDate,
        nowIso,
        masterTask.id
      );
    }

    db.prepare(
      `DELETE FROM task_occurrences
       WHERE task_id = ? AND user_id = ? AND occurrence_date >= ? AND status IN ('upcoming', 'in_progress')`
    ).run(masterTask.id, userId, splitDate);

    createTaskAndOccurrences(db, userId, {
      title: patch.title ?? masterTask.title,
      description: patch.description ?? masterTask.description,
      notes: patch.notes ?? masterTask.notes,
      category: patch.category ?? masterTask.category,
      priority: patch.priority ?? masterTask.priority,
      goal_id: patch.goal_id !== undefined ? patch.goal_id : masterTask.goal_id,
      routine_id: masterTask.routine_id,
      routine_version_id: masterTask.routine_version_id,
      start_date: patch.occurrence_date ?? splitDate,
      start_time: patch.start_time ?? masterTask.start_time,
      end_time: patch.end_time ?? masterTask.end_time,
      reminder_minutes:
        patch.reminder_minutes !== undefined ? patch.reminder_minutes : masterTask.reminder_minutes,
      recurrence_rule:
        patch.recurrence_rule !== undefined ? patch.recurrence_rule : masterTask.recurrence_rule,
    });
    return;
  }

  // scope === 'series': update master blueprint and uncompleted upcoming instances while keeping historical completed/missed/skipped timestamps untouched!
  const newStart = patch.start_time ?? masterTask.start_time;
  const newEnd = patch.end_time ?? masterTask.end_time;
  const ts = buildOccurrenceTimestamps(masterTask.start_date, newStart, newEnd, prefs.timezone);

  db.prepare(
    `UPDATE tasks
     SET title = ?, description = ?, notes = ?, category = ?, priority = ?,
         goal_id = ?, start_time = ?, end_time = ?, duration_minutes = ?,
         reminder_minutes = ?, recurrence_rule = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    patch.title ?? masterTask.title,
    patch.description ?? masterTask.description,
    patch.notes ?? masterTask.notes,
    patch.category ?? masterTask.category,
    patch.priority ?? masterTask.priority,
    patch.goal_id !== undefined ? patch.goal_id : masterTask.goal_id,
    newStart,
    newEnd,
    ts.duration_minutes,
    patch.reminder_minutes !== undefined ? patch.reminder_minutes : masterTask.reminder_minutes,
    patch.recurrence_rule !== undefined
      ? patch.recurrence_rule
        ? JSON.stringify(patch.recurrence_rule)
        : null
      : masterTask.recurrence_rule
        ? JSON.stringify(masterTask.recurrence_rule)
        : null,
    nowIso,
    masterTask.id,
    userId
  );

  // Re-generate upcoming instances cleanly
  db.prepare(
    `DELETE FROM task_occurrences
     WHERE task_id = ? AND user_id = ? AND status IN ('upcoming', 'in_progress')`
  ).run(masterTask.id, userId);

  const today = todayPlainDate(prefs.timezone);
  ensureOccurrencesWindow(db, userId, masterTask.start_date, addDays(today, 45));
}

export function deleteOccurrenceWithScope(
  db: DatabaseSync,
  userId: string,
  occId: string,
  scope: EditScope
): void {
  const row = db
    .prepare('SELECT * FROM task_occurrences WHERE id = ? AND user_id = ?')
    .get(occId, userId) as Record<string, unknown> | undefined;
  if (!row) return;
  const occ = mapOccurrence(row);
  const nowIso = new Date().toISOString();

  if (scope === 'single') {
    db.prepare('DELETE FROM task_occurrences WHERE id = ? AND user_id = ?').run(occId, userId);
    return;
  }

  if (scope === 'future') {
    const prevEnd = addDays(occ.occurrence_date, -1);
    db.prepare('UPDATE tasks SET end_date = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      prevEnd,
      nowIso,
      occ.task_id,
      userId
    );
    db.prepare(
      `DELETE FROM task_occurrences WHERE task_id = ? AND user_id = ? AND occurrence_date >= ? AND status IN ('upcoming', 'in_progress')`
    ).run(occ.task_id, userId, occ.occurrence_date);
    return;
  }

  // scope === 'series'
  db.prepare('DELETE FROM task_occurrences WHERE task_id = ? AND user_id = ?').run(
    occ.task_id,
    userId
  );
  db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(occ.task_id, userId);
}
