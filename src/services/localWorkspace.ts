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
} from '../types/domain.ts';
import {
  addDays,
  buildOccurrenceTimestamps,
  detectLocalTimezone,
  todayPlainDate,
} from '../domain/temporal.ts';
import { generateOccurrencesForTask } from '../domain/recurrence.ts';
import { evaluatePunctuality } from '../domain/analytics.ts';
import { buildSampleDataset } from '../domain/sampleData.ts';

const STORAGE_KEY = 'orael_client_workspace_v1';
const DEMO_USER_ID = 'demo-user-orael-offline';

function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createDefaultProfile(
  userId = DEMO_USER_ID,
  email = 'demo@orael.app',
  fullName = 'Alex Mercer'
): Profile {
  const now = new Date().toISOString();
  return {
    id: userId,
    email,
    full_name: fullName,
    avatar_color: '#6C6899',
    bio: 'Productive builder exploring ORAEL.',
    onboarding_completed: true,
    is_demo_account: true,
    created_at: now,
    updated_at: now,
  };
}

export function createDefaultPreferences(
  userId = DEMO_USER_ID,
  timezone = detectLocalTimezone()
): UserPreferences {
  const now = new Date().toISOString();
  return {
    user_id: userId,
    timezone: timezone || 'UTC',
    date_format: 'MMM d, yyyy',
    time_format: '12h',
    week_start: 1,
    working_hours_start: '09:00',
    working_hours_end: '18:00',
    grace_period_minutes: 5,
    default_reminder_minutes: 10,
    theme: 'system',
    notifications_enabled: false,
    notify_upcoming: true,
    notify_overdue: true,
    notify_routine_ending: true,
    notify_daily_summary: false,
    daily_summary_time: '07:30',
    notify_weekly_summary: false,
    created_at: now,
    updated_at: now,
  };
}

export function initializeClientWorkspace(
  userId = DEMO_USER_ID,
  email = 'demo@orael.app',
  fullName = 'Alex Mercer',
  timezone = detectLocalTimezone()
): WorkspaceSnapshot {
  const profile = createDefaultProfile(userId, email, fullName);
  const preferences = createDefaultPreferences(userId, timezone);
  const sample = buildSampleDataset(userId, preferences.timezone, preferences.grace_period_minutes);

  const snapshot: WorkspaceSnapshot = {
    profile,
    preferences,
    goals: sample.goals,
    milestones: sample.milestones,
    routines: sample.routines,
    routineVersions: sample.routineVersions,
    tasks: sample.tasks,
    occurrences: sample.occurrences,
    notifications: sample.notifications,
  };

  saveClientWorkspace(snapshot);
  return snapshot;
}

export function loadClientWorkspace(): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceSnapshot;
  } catch {
    return null;
  }
}

export function saveClientWorkspace(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('Failed to save ORAEL workspace to localStorage:', err);
  }
}

export function clearClientWorkspace(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getOrCreateClientWorkspace(): WorkspaceSnapshot {
  const existing = loadClientWorkspace();
  if (existing) return existing;
  return initializeClientWorkspace();
}

export function clientEnsureWindow(
  windowStart: string,
  windowEnd: string
): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const routinesMap = new Map<string, RoutineStatus>();
  for (const r of ws.routines) {
    routinesMap.set(r.id, r.status);
  }

  const existingOccurrences = ws.occurrences.map((o) => ({
    task_id: o.task_id,
    occurrence_date: o.occurrence_date,
    generation_key: o.generation_key,
    routine_version_id: o.routine_version_id,
  }));

  const nowIso = new Date().toISOString();
  const newOccurrences: TaskOccurrence[] = [...ws.occurrences];

  for (const task of ws.tasks) {
    if (!task.is_active) continue;
    if (task.routine_id) {
      const status = routinesMap.get(task.routine_id);
      if (status && status !== 'active') continue;
    }

    const drafts = generateOccurrencesForTask(task, windowStart, windowEnd, existingOccurrences);
    for (const d of drafts) {
      const id = uid('occ');
      const occ: TaskOccurrence = {
        id,
        user_id: d.user_id,
        task_id: d.task_id,
        goal_id: d.goal_id,
        routine_id: d.routine_id,
        routine_version_id: d.routine_version_id,
        title: d.title,
        description: d.description,
        notes: d.notes,
        category: d.category,
        priority: d.priority,
        occurrence_date: d.occurrence_date,
        start_time: d.start_time,
        end_time: d.end_time,
        scheduled_start: d.scheduled_start,
        scheduled_end: d.scheduled_end,
        original_scheduled_start: d.scheduled_start,
        actual_completed_at: null,
        status: 'upcoming',
        punctuality_status: 'none',
        delay_minutes: null,
        reminder_minutes: d.reminder_minutes,
        reminder_sent_at: null,
        is_override: false,
        rescheduled_from_id: null,
        generation_key: d.generation_key,
        is_sample: d.is_sample,
        created_at: nowIso,
        updated_at: nowIso,
      };
      newOccurrences.push(occ);
      existingOccurrences.push({
        task_id: occ.task_id,
        occurrence_date: occ.occurrence_date,
        generation_key: occ.generation_key,
        routine_version_id: occ.routine_version_id,
      });
    }
  }

  const updated: WorkspaceSnapshot = {
    ...ws,
    occurrences: newOccurrences,
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientUpdateProfile(patch: Partial<Profile>): Profile {
  const ws = getOrCreateClientWorkspace();
  const updated: Profile = {
    ...ws.profile,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  saveClientWorkspace({ ...ws, profile: updated });
  return updated;
}

export function clientUpdatePreferences(patch: Partial<UserPreferences>): UserPreferences {
  const ws = getOrCreateClientWorkspace();
  const updated: UserPreferences = {
    ...ws.preferences,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  saveClientWorkspace({ ...ws, preferences: updated });
  return updated;
}

export function clientCreateGoal(input: {
  title: string;
  description?: string;
  category?: string;
  start_date?: string;
  target_date?: string | null;
  priority?: Priority;
  milestones?: Array<{ title: string; target_date?: string | null }>;
}): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const goalId = uid('goal');

  const newGoal: Goal = {
    id: goalId,
    user_id: ws.profile.id,
    title: input.title,
    description: input.description ?? '',
    category: input.category ?? 'Personal',
    start_date: input.start_date || todayPlainDate(ws.preferences.timezone),
    target_date: input.target_date ?? null,
    priority: input.priority ?? 'medium',
    status: 'active',
    is_sample: false,
    completed_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const newMilestones: GoalMilestone[] = (input.milestones ?? []).map((m, idx) => ({
    id: uid('ms'),
    goal_id: goalId,
    user_id: ws.profile.id,
    title: m.title,
    description: '',
    target_date: m.target_date ?? null,
    position: idx,
    is_completed: false,
    completed_at: null,
    is_sample: false,
    created_at: nowIso,
    updated_at: nowIso,
  }));

  const updated: WorkspaceSnapshot = {
    ...ws,
    goals: [newGoal, ...ws.goals],
    milestones: [...ws.milestones, ...newMilestones],
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientUpdateGoal(goalId: string, patch: Partial<Goal>): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updatedGoals = ws.goals.map((g) => {
    if (g.id !== goalId) return g;
    const isNowCompleted = patch.status === 'completed' && g.status !== 'completed';
    return {
      ...g,
      ...patch,
      completed_at: isNowCompleted ? nowIso : (patch.status && patch.status !== 'completed' ? null : g.completed_at),
      updated_at: nowIso,
    };
  });
  const updated: WorkspaceSnapshot = { ...ws, goals: updatedGoals };
  saveClientWorkspace(updated);
  return updated;
}

export function clientDeleteGoal(goalId: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const updated: WorkspaceSnapshot = {
    ...ws,
    goals: ws.goals.filter((g) => g.id !== goalId),
    milestones: ws.milestones.filter((m) => m.goal_id !== goalId),
    tasks: ws.tasks.map((t) => (t.goal_id === goalId ? { ...t, goal_id: null } : t)),
    occurrences: ws.occurrences.map((o) => (o.goal_id === goalId ? { ...o, goal_id: null } : o)),
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientAddMilestone(
  goalId: string,
  input: { title: string; target_date?: string | null }
): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const newMs: GoalMilestone = {
    id: uid('ms'),
    goal_id: goalId,
    user_id: ws.profile.id,
    title: input.title,
    description: '',
    target_date: input.target_date ?? null,
    position: ws.milestones.filter((m) => m.goal_id === goalId).length,
    is_completed: false,
    completed_at: null,
    is_sample: false,
    created_at: nowIso,
    updated_at: nowIso,
  };
  const updated: WorkspaceSnapshot = {
    ...ws,
    milestones: [...ws.milestones, newMs],
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientToggleMilestone(milestoneId: string, isCompleted: boolean): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updatedMilestones = ws.milestones.map((m) => {
    if (m.id !== milestoneId) return m;
    return {
      ...m,
      is_completed: isCompleted,
      completed_at: isCompleted ? nowIso : null,
      updated_at: nowIso,
    };
  });
  const updated: WorkspaceSnapshot = { ...ws, milestones: updatedMilestones };
  saveClientWorkspace(updated);
  return updated;
}

export function clientDeleteMilestone(milestoneId: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const updated: WorkspaceSnapshot = {
    ...ws,
    milestones: ws.milestones.filter((m) => m.id !== milestoneId),
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientCreateRoutine(input: {
  title: string;
  description?: string;
  category: string;
  goal_id?: string | null;
  effective_from?: string;
  label?: string;
  items: RoutineTaskSnapshot[];
}): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const routineId = uid('routine');
  const versionId = uid('ver');
  const effectiveFrom = input.effective_from || todayPlainDate(ws.preferences.timezone);

  const routine: Routine = {
    id: routineId,
    user_id: ws.profile.id,
    goal_id: input.goal_id ?? null,
    title: input.title,
    description: input.description ?? '',
    category: input.category || 'Routine',
    status: 'active',
    current_version_id: versionId,
    is_sample: false,
    paused_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const version: RoutineVersion = {
    id: versionId,
    routine_id: routineId,
    user_id: ws.profile.id,
    version_number: 1,
    label: input.label || 'Initial Schedule (v1)',
    change_summary: 'Initial routine version created',
    effective_from: effectiveFrom,
    effective_until: null,
    schedule_snapshot: input.items,
    is_sample: false,
    created_at: nowIso,
  };

  const newTasks: TaskDefinition[] = [];
  for (const item of input.items) {
    const ts = buildOccurrenceTimestamps(effectiveFrom, item.start_time, item.end_time, ws.preferences.timezone);
    const taskId = uid('task');
    newTasks.push({
      id: taskId,
      user_id: ws.profile.id,
      goal_id: input.goal_id ?? null,
      routine_id: routineId,
      routine_version_id: versionId,
      title: item.title,
      description: item.description,
      notes: '',
      category: item.category,
      priority: item.priority,
      start_date: effectiveFrom,
      end_date: null,
      start_time: item.start_time,
      end_time: item.end_time,
      duration_minutes: ts.duration_minutes,
      timezone: ws.preferences.timezone,
      deadline: null,
      reminder_minutes: item.reminder_minutes,
      is_recurring: item.recurrence_rule.frequency !== 'none',
      recurrence_rule: item.recurrence_rule,
      is_active: true,
      is_sample: false,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  const updated: WorkspaceSnapshot = {
    ...ws,
    routines: [routine, ...ws.routines],
    routineVersions: [...ws.routineVersions, version],
    tasks: [...ws.tasks, ...newTasks],
  };

  saveClientWorkspace(updated);
  return clientEnsureWindow(effectiveFrom, addDays(effectiveFrom, 45));
}

export function clientUpdateRoutineVersion(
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
): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const existingRoutine = ws.routines.find((r) => r.id === routineId);
  if (!existingRoutine) return ws;

  const nowIso = new Date().toISOString();
  const effectiveFrom = input.effective_from || todayPlainDate(ws.preferences.timezone);
  const prevUntil = addDays(effectiveFrom, -1);

  const currentVers = ws.routineVersions.filter((v) => v.routine_id === routineId);
  const maxVer = currentVers.reduce((max, v) => Math.max(max, v.version_number), 0);
  const nextVer = maxVer + 1;
  const newVerId = uid('ver');

  // Close previous version
  const updatedVersions = ws.routineVersions.map((v) => {
    if (v.routine_id === routineId && v.id === existingRoutine.current_version_id && !v.effective_until) {
      return { ...v, effective_until: prevUntil };
    }
    return v;
  });

  // Deactivate old active tasks
  const updatedTasks = ws.tasks.map((t) => {
    if (t.routine_id === routineId && t.is_active) {
      return { ...t, is_active: false, end_date: prevUntil, updated_at: nowIso };
    }
    return t;
  });

  // Remove unstarted future occurrences from effectiveFrom onward
  const filteredOccurrences = ws.occurrences.filter((o) => {
    if (o.routine_id === routineId && o.occurrence_date >= effectiveFrom) {
      return o.status !== 'upcoming' && o.status !== 'in_progress';
    }
    return true;
  });

  const newVersion: RoutineVersion = {
    id: newVerId,
    routine_id: routineId,
    user_id: ws.profile.id,
    version_number: nextVer,
    label: input.label || `Version ${nextVer}`,
    change_summary: input.change_summary || 'Schedule updated',
    effective_from: effectiveFrom,
    effective_until: null,
    schedule_snapshot: input.items,
    is_sample: false,
    created_at: nowIso,
  };
  updatedVersions.push(newVersion);

  const updatedRoutines = ws.routines.map((r) => {
    if (r.id !== routineId) return r;
    return {
      ...r,
      title: input.title ?? r.title,
      description: input.description ?? r.description,
      category: input.category ?? r.category,
      goal_id: input.goal_id !== undefined ? input.goal_id : r.goal_id,
      current_version_id: newVerId,
      updated_at: nowIso,
    };
  });

  const createdTasks: TaskDefinition[] = [];
  for (const item of input.items) {
    const ts = buildOccurrenceTimestamps(effectiveFrom, item.start_time, item.end_time, ws.preferences.timezone);
    createdTasks.push({
      id: uid('task'),
      user_id: ws.profile.id,
      goal_id: input.goal_id !== undefined ? input.goal_id : existingRoutine.goal_id,
      routine_id: routineId,
      routine_version_id: newVerId,
      title: item.title,
      description: item.description,
      notes: '',
      category: item.category,
      priority: item.priority,
      start_date: effectiveFrom,
      end_date: null,
      start_time: item.start_time,
      end_time: item.end_time,
      duration_minutes: ts.duration_minutes,
      timezone: ws.preferences.timezone,
      deadline: null,
      reminder_minutes: item.reminder_minutes,
      is_recurring: item.recurrence_rule.frequency !== 'none',
      recurrence_rule: item.recurrence_rule,
      is_active: true,
      is_sample: false,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  const updatedWorkspace: WorkspaceSnapshot = {
    ...ws,
    routines: updatedRoutines,
    routineVersions: updatedVersions,
    tasks: [...updatedTasks, ...createdTasks],
    occurrences: filteredOccurrences,
  };

  saveClientWorkspace(updatedWorkspace);
  return clientEnsureWindow(effectiveFrom, addDays(effectiveFrom, 45));
}

export function clientSetRoutineStatus(routineId: string, status: RoutineStatus): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updatedRoutines = ws.routines.map((r) => {
    if (r.id !== routineId) return r;
    return {
      ...r,
      status,
      paused_at: status === 'paused' ? nowIso : (status === 'active' ? null : r.paused_at),
      updated_at: nowIso,
    };
  });
  const updated: WorkspaceSnapshot = { ...ws, routines: updatedRoutines };
  saveClientWorkspace(updated);
  return updated;
}

export function clientDeleteRoutine(routineId: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const updated: WorkspaceSnapshot = {
    ...ws,
    routines: ws.routines.filter((r) => r.id !== routineId),
    routineVersions: ws.routineVersions.filter((v) => v.routine_id !== routineId),
    tasks: ws.tasks.filter((t) => t.routine_id !== routineId),
    occurrences: ws.occurrences.filter((o) => o.routine_id !== routineId),
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientCreateTask(input: {
  title: string;
  description?: string;
  notes?: string;
  category: TaskCategory;
  priority: Priority;
  goal_id?: string | null;
  routine_id?: string | null;
  start_date: string;
  end_date?: string | null;
  start_time: string;
  end_time: string;
  deadline?: string | null;
  reminder_minutes?: number | null;
  recurrence_rule?: RecurrenceRule | null;
}): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const taskId = uid('task');
  const ts = buildOccurrenceTimestamps(
    input.start_date,
    input.start_time,
    input.end_time,
    ws.preferences.timezone
  );

  const isRecurring = Boolean(
    input.recurrence_rule && input.recurrence_rule.frequency !== 'none'
  );

  const newTask: TaskDefinition = {
    id: taskId,
    user_id: ws.profile.id,
    goal_id: input.goal_id ?? null,
    routine_id: input.routine_id ?? null,
    routine_version_id: null,
    title: input.title,
    description: input.description ?? '',
    notes: input.notes ?? '',
    category: input.category,
    priority: input.priority,
    start_date: input.start_date,
    end_date: input.end_date ?? null,
    start_time: input.start_time,
    end_time: input.end_time,
    duration_minutes: ts.duration_minutes,
    timezone: ws.preferences.timezone,
    deadline: input.deadline ?? null,
    reminder_minutes: input.reminder_minutes ?? null,
    is_recurring: isRecurring,
    recurrence_rule: input.recurrence_rule ?? null,
    is_active: true,
    is_sample: false,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const updated: WorkspaceSnapshot = {
    ...ws,
    tasks: [newTask, ...ws.tasks],
  };
  saveClientWorkspace(updated);

  const today = todayPlainDate(ws.preferences.timezone);
  const windowEnd = addDays(input.start_date > today ? input.start_date : today, 45);
  return clientEnsureWindow(input.start_date, windowEnd);
}

export function clientCompleteOccurrence(occId: string, completedAt?: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const actualAt = completedAt || nowIso;

  const updatedOccurrences = ws.occurrences.map((o) => {
    if (o.id !== occId) return o;
    const punc = evaluatePunctuality(o.scheduled_start, actualAt, ws.preferences.grace_period_minutes);
    return {
      ...o,
      status: 'completed' as const,
      actual_completed_at: actualAt,
      punctuality_status: punc.punctuality_status,
      delay_minutes: punc.delay_minutes,
      updated_at: nowIso,
    };
  });

  const updated: WorkspaceSnapshot = { ...ws, occurrences: updatedOccurrences };
  saveClientWorkspace(updated);
  return updated;
}

export function clientSkipOccurrence(occId: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updatedOccurrences = ws.occurrences.map((o) => {
    if (o.id !== occId) return o;
    return { ...o, status: 'skipped' as const, updated_at: nowIso };
  });
  const updated: WorkspaceSnapshot = { ...ws, occurrences: updatedOccurrences };
  saveClientWorkspace(updated);
  return updated;
}

export function clientStartOccurrence(occId: string): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updatedOccurrences = ws.occurrences.map((o) => {
    if (o.id !== occId) return o;
    return { ...o, status: 'in_progress' as const, updated_at: nowIso };
  });
  const updated: WorkspaceSnapshot = { ...ws, occurrences: updatedOccurrences };
  saveClientWorkspace(updated);
  return updated;
}

export function clientRescheduleOccurrence(
  occId: string,
  date: string,
  startTime: string,
  endTime: string
): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const occ = ws.occurrences.find((o) => o.id === occId);
  if (!occ) return ws;

  const nowIso = new Date().toISOString();
  const ts = buildOccurrenceTimestamps(date, startTime, endTime, ws.preferences.timezone);
  const newOccId = uid('occ');

  const newOcc: TaskOccurrence = {
    id: newOccId,
    user_id: ws.profile.id,
    task_id: occ.task_id,
    goal_id: occ.goal_id,
    routine_id: occ.routine_id,
    routine_version_id: occ.routine_version_id,
    title: occ.title,
    description: occ.description,
    notes: occ.notes,
    category: occ.category,
    priority: occ.priority,
    occurrence_date: date,
    start_time: startTime,
    end_time: endTime,
    scheduled_start: ts.scheduled_start,
    scheduled_end: ts.scheduled_end,
    original_scheduled_start: ts.scheduled_start,
    actual_completed_at: null,
    status: 'upcoming',
    punctuality_status: 'none',
    delay_minutes: null,
    reminder_minutes: occ.reminder_minutes,
    reminder_sent_at: null,
    is_override: true,
    rescheduled_from_id: occ.id,
    generation_key: null,
    is_sample: occ.is_sample,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const updatedOccurrences = ws.occurrences.map((o) => {
    if (o.id !== occId) return o;
    return { ...o, status: 'rescheduled' as const, updated_at: nowIso };
  });
  updatedOccurrences.push(newOcc);

  const updated: WorkspaceSnapshot = { ...ws, occurrences: updatedOccurrences };
  saveClientWorkspace(updated);
  return updated;
}

export function clientUpdateOccurrence(
  occId: string,
  scope: EditScope,
  patch: Partial<{
    title: string;
    description: string;
    notes: string;
    category: TaskCategory;
    priority: Priority;
    goal_id: string | null;
    occurrence_date: string;
    start_time: string;
    end_time: string;
    reminder_minutes: number | null;
    recurrence_rule: RecurrenceRule | null;
    status: TaskOccurrence['status'];
  }>
): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const occ = ws.occurrences.find((o) => o.id === occId);
  if (!occ) return ws;

  const nowIso = new Date().toISOString();
  if (scope === 'single') {
    const dateStr = patch.occurrence_date ?? occ.occurrence_date;
    const startT = patch.start_time ?? occ.start_time;
    const endT = patch.end_time ?? occ.end_time;
    const ts = buildOccurrenceTimestamps(dateStr, startT, endT, ws.preferences.timezone);

    const updatedOccurrences = ws.occurrences.map((o) => {
      if (o.id !== occId) return o;
      return {
        ...o,
        ...patch,
        occurrence_date: dateStr,
        start_time: startT,
        end_time: endT,
        scheduled_start: ts.scheduled_start,
        scheduled_end: ts.scheduled_end,
        is_override: true,
        updated_at: nowIso,
      };
    });
    const updated: WorkspaceSnapshot = { ...ws, occurrences: updatedOccurrences };
    saveClientWorkspace(updated);
    return updated;
  }

  const master = ws.tasks.find((t) => t.id === occ.task_id);
  if (!master) return ws;

  if (scope === 'future') {
    const splitDate = occ.occurrence_date;
    const prevEndDate = addDays(splitDate, -1);

    const updatedTasks = ws.tasks.map((t) => {
      if (t.id === master.id) {
        return { ...t, end_date: prevEndDate, updated_at: nowIso };
      }
      return t;
    });

    const filteredOccurrences = ws.occurrences.filter((o) => {
      if (o.task_id === master.id && o.occurrence_date >= splitDate) {
        return o.status !== 'upcoming' && o.status !== 'in_progress';
      }
      return true;
    });

    const ts = buildOccurrenceTimestamps(
      patch.occurrence_date ?? splitDate,
      patch.start_time ?? master.start_time,
      patch.end_time ?? master.end_time,
      ws.preferences.timezone
    );

    const newTask: TaskDefinition = {
      id: uid('task'),
      user_id: master.user_id,
      goal_id: patch.goal_id !== undefined ? patch.goal_id : master.goal_id,
      routine_id: master.routine_id,
      routine_version_id: master.routine_version_id,
      title: patch.title ?? master.title,
      description: patch.description ?? master.description,
      notes: patch.notes ?? master.notes,
      category: patch.category ?? master.category,
      priority: patch.priority ?? master.priority,
      start_date: patch.occurrence_date ?? splitDate,
      end_date: null,
      start_time: patch.start_time ?? master.start_time,
      end_time: patch.end_time ?? master.end_time,
      duration_minutes: ts.duration_minutes,
      timezone: ws.preferences.timezone,
      deadline: master.deadline,
      reminder_minutes: patch.reminder_minutes !== undefined ? patch.reminder_minutes : master.reminder_minutes,
      is_recurring: master.is_recurring,
      recurrence_rule: patch.recurrence_rule !== undefined ? patch.recurrence_rule : master.recurrence_rule,
      is_active: true,
      is_sample: false,
      created_at: nowIso,
      updated_at: nowIso,
    };

    updatedTasks.push(newTask);
    const updatedWs: WorkspaceSnapshot = {
      ...ws,
      tasks: updatedTasks,
      occurrences: filteredOccurrences,
    };
    saveClientWorkspace(updatedWs);
    return clientEnsureWindow(newTask.start_date, addDays(newTask.start_date, 45));
  }

  // scope === 'all'
  const ts = buildOccurrenceTimestamps(
    master.start_date,
    patch.start_time ?? master.start_time,
    patch.end_time ?? master.end_time,
    ws.preferences.timezone
  );

  const updatedTasks = ws.tasks.map((t) => {
    if (t.id !== master.id) return t;
    return {
      ...t,
      title: patch.title ?? t.title,
      description: patch.description ?? t.description,
      notes: patch.notes ?? t.notes,
      category: patch.category ?? t.category,
      priority: patch.priority ?? t.priority,
      goal_id: patch.goal_id !== undefined ? patch.goal_id : t.goal_id,
      start_time: patch.start_time ?? t.start_time,
      end_time: patch.end_time ?? t.end_time,
      duration_minutes: ts.duration_minutes,
      reminder_minutes: patch.reminder_minutes !== undefined ? patch.reminder_minutes : t.reminder_minutes,
      recurrence_rule: patch.recurrence_rule !== undefined ? patch.recurrence_rule : t.recurrence_rule,
      updated_at: nowIso,
    };
  });

  const updatedOccurrences = ws.occurrences.map((o) => {
    if (o.task_id !== master.id) return o;
    if (o.status === 'completed' || o.status === 'skipped') return o;
    const occTs = buildOccurrenceTimestamps(
      o.occurrence_date,
      patch.start_time ?? o.start_time,
      patch.end_time ?? o.end_time,
      ws.preferences.timezone
    );
    return {
      ...o,
      title: patch.title ?? o.title,
      description: patch.description ?? o.description,
      notes: patch.notes ?? o.notes,
      category: patch.category ?? o.category,
      priority: patch.priority ?? o.priority,
      goal_id: patch.goal_id !== undefined ? patch.goal_id : o.goal_id,
      start_time: patch.start_time ?? o.start_time,
      end_time: patch.end_time ?? o.end_time,
      scheduled_start: occTs.scheduled_start,
      scheduled_end: occTs.scheduled_end,
      reminder_minutes: patch.reminder_minutes !== undefined ? patch.reminder_minutes : o.reminder_minutes,
      updated_at: nowIso,
    };
  });

  const updated: WorkspaceSnapshot = {
    ...ws,
    tasks: updatedTasks,
    occurrences: updatedOccurrences,
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientDeleteOccurrence(occId: string, scope: EditScope): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const occ = ws.occurrences.find((o) => o.id === occId);
  if (!occ) return ws;

  const nowIso = new Date().toISOString();
  if (scope === 'single') {
    const updated: WorkspaceSnapshot = {
      ...ws,
      occurrences: ws.occurrences.filter((o) => o.id !== occId),
    };
    saveClientWorkspace(updated);
    return updated;
  }

  if (scope === 'future') {
    const splitDate = occ.occurrence_date;
    const prevEndDate = addDays(splitDate, -1);
    const updatedTasks = ws.tasks.map((t) => {
      if (t.id === occ.task_id) {
        return { ...t, end_date: prevEndDate, updated_at: nowIso };
      }
      return t;
    });
    const updatedOccurrences = ws.occurrences.filter((o) => {
      if (o.task_id === occ.task_id && o.occurrence_date >= splitDate) {
        return o.status !== 'upcoming' && o.status !== 'in_progress';
      }
      return true;
    });
    const updated: WorkspaceSnapshot = {
      ...ws,
      tasks: updatedTasks,
      occurrences: updatedOccurrences,
    };
    saveClientWorkspace(updated);
    return updated;
  }

  // scope === 'all'
  const updated: WorkspaceSnapshot = {
    ...ws,
    tasks: ws.tasks.filter((t) => t.id !== occ.task_id),
    occurrences: ws.occurrences.filter((o) => o.task_id !== occ.task_id),
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientCreateNotification(input: {
  occurrence_id?: string | null;
  routine_id?: string | null;
  type: OraelNotification['type'];
  title: string;
  body: string;
  action_url?: string | null;
  dedupe_key?: string | null;
}): OraelNotification[] {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  if (input.dedupe_key && ws.notifications.some((n) => n.dedupe_key === input.dedupe_key)) {
    return ws.notifications;
  }

  const notif: OraelNotification = {
    id: uid('notif'),
    user_id: ws.profile.id,
    occurrence_id: input.occurrence_id ?? null,
    routine_id: input.routine_id ?? null,
    type: input.type,
    title: input.title,
    body: input.body,
    action_url: input.action_url ?? null,
    dedupe_key: input.dedupe_key ?? null,
    is_sample: false,
    scheduled_for: nowIso,
    read_at: null,
    created_at: nowIso,
  };

  const updatedNotifs = [notif, ...ws.notifications].slice(0, 80);
  saveClientWorkspace({ ...ws, notifications: updatedNotifs });
  return updatedNotifs;
}

export function clientMarkNotificationRead(id: string): OraelNotification[] {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updated = ws.notifications.map((n) => (n.id === id ? { ...n, read_at: nowIso } : n));
  saveClientWorkspace({ ...ws, notifications: updated });
  return updated;
}

export function clientMarkAllNotificationsRead(): OraelNotification[] {
  const ws = getOrCreateClientWorkspace();
  const nowIso = new Date().toISOString();
  const updated = ws.notifications.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }));
  saveClientWorkspace({ ...ws, notifications: updated });
  return updated;
}

export function clientDeleteNotification(id: string): OraelNotification[] {
  const ws = getOrCreateClientWorkspace();
  const updated = ws.notifications.filter((n) => n.id !== id);
  saveClientWorkspace({ ...ws, notifications: updated });
  return updated;
}

export function clientLoadSampleWorkspace(): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const sample = buildSampleDataset(ws.profile.id, ws.preferences.timezone, ws.preferences.grace_period_minutes);
  const updated: WorkspaceSnapshot = {
    ...ws,
    goals: sample.goals,
    milestones: sample.milestones,
    routines: sample.routines,
    routineVersions: sample.routineVersions,
    tasks: sample.tasks,
    occurrences: sample.occurrences,
    notifications: sample.notifications,
  };
  saveClientWorkspace(updated);
  return updated;
}

export function clientClearSampleWorkspace(): WorkspaceSnapshot {
  const ws = getOrCreateClientWorkspace();
  const updated: WorkspaceSnapshot = {
    ...ws,
    goals: ws.goals.filter((g) => !g.is_sample),
    milestones: ws.milestones.filter((m) => !m.is_sample),
    routines: ws.routines.filter((r) => !r.is_sample),
    routineVersions: ws.routineVersions.filter((v) => !v.is_sample),
    tasks: ws.tasks.filter((t) => !t.is_sample),
    occurrences: ws.occurrences.filter((o) => !o.is_sample),
    notifications: ws.notifications.filter((n) => !n.is_sample),
  };
  saveClientWorkspace(updated);
  return updated;
}
