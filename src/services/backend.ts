import type {
  AuthSession,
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
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.ts';
import {
  addDays,
  buildOccurrenceTimestamps,
  detectLocalTimezone,
  todayPlainDate,
} from '../domain/temporal.ts';
import { generateOccurrencesForTask } from '../domain/recurrence.ts';
import { evaluatePunctuality } from '../domain/analytics.ts';
import { buildSampleDataset } from '../domain/sampleData.ts';
import {
  clientAddMilestone,
  clientClearSampleWorkspace,
  clientCompleteOccurrence,
  clientCreateGoal,
  clientCreateNotification,
  clientCreateRoutine,
  clientCreateTask,
  clientDeleteGoal,
  clientDeleteMilestone,
  clientDeleteNotification,
  clientDeleteOccurrence,
  clientDeleteRoutine,
  clientEnsureWindow,
  clientLoadSampleWorkspace,
  clientMarkAllNotificationsRead,
  clientMarkNotificationRead,
  clientRescheduleOccurrence,
  clientSetRoutineStatus,
  clientSkipOccurrence,
  clientStartOccurrence,
  clientToggleMilestone,
  clientUpdateGoal,
  clientUpdateOccurrence,
  clientUpdatePreferences,
  clientUpdateProfile,
  clientUpdateRoutineVersion,
  getOrCreateClientWorkspace,
  initializeClientWorkspace,
  loadClientWorkspace,
} from './localWorkspace.ts';

const LOCAL_TOKEN_KEY = 'orael-local-token';
const CLIENT_OFFLINE_TOKEN = 'orael_client_offline_token';

function isClientMode(): boolean {
  return getStoredLocalToken() === CLIENT_OFFLINE_TOKEN;
}

function getStoredLocalToken(): string | null {
  try {
    return localStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredLocalToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(LOCAL_TOKEN_KEY, token);
    else localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredLocalToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface CreateTaskInput {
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
}

export interface CreateRoutineInput {
  title: string;
  description?: string;
  category: string;
  goal_id?: string | null;
  effective_from?: string;
  label?: string;
  items: RoutineTaskSnapshot[];
}

export interface UpdateRoutineVersionInput {
  title?: string;
  description?: string;
  category?: string;
  goal_id?: string | null;
  label?: string;
  change_summary?: string;
  effective_from?: string;
  items: RoutineTaskSnapshot[];
}

export const backendMode = isSupabaseConfigured ? 'supabase' : 'local';

// ============================================================================
// SUPABASE HELPERS
// ============================================================================
async function supabaseEnsureWindow(
  userId: string,
  timezone: string,
  windowStart: string,
  windowEnd: string
): Promise<void> {
  const sb = getSupabaseClient();
  const [{ data: tasks }, { data: routines }, { data: existing }] = await Promise.all([
    sb.from('tasks').select('*').eq('user_id', userId).eq('is_active', true),
    sb.from('routines').select('id, status').eq('user_id', userId),
    sb
      .from('task_occurrences')
      .select('task_id, occurrence_date, generation_key, routine_version_id')
      .eq('user_id', userId),
  ]);

  const routineMap = new Map<string, RoutineStatus>();
  for (const r of routines ?? []) routineMap.set(r.id, r.status as RoutineStatus);

  const existingList = (existing ?? []) as Array<
    Pick<TaskOccurrence, 'task_id' | 'occurrence_date' | 'generation_key' | 'routine_version_id'>
  >;
  const inserts: Record<string, unknown>[] = [];

  for (const task of (tasks ?? []) as TaskDefinition[]) {
    if (task.routine_id && routineMap.get(task.routine_id) !== 'active') continue;
    const drafts = generateOccurrencesForTask(task, windowStart, windowEnd, existingList);
    for (const d of drafts) {
      inserts.push({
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
        status: 'upcoming',
        punctuality_status: 'none',
        reminder_minutes: d.reminder_minutes,
        generation_key: d.generation_key,
        is_sample: d.is_sample,
      });
      existingList.push({
        task_id: d.task_id,
        occurrence_date: d.occurrence_date,
        generation_key: d.generation_key,
        routine_version_id: d.routine_version_id,
      });
    }
  }

  if (inserts.length > 0) {
    await sb
      .from('task_occurrences')
      .upsert(inserts, { onConflict: 'user_id,generation_key', ignoreDuplicates: true });
  }
  void timezone;
}

async function supabaseGetWorkspace(): Promise<WorkspaceSnapshot> {
  const sb = getSupabaseClient();
  const { data: userRes, error: userErr } = await sb.auth.getUser();
  if (userErr || !userRes.user) throw new Error('Not authenticated');
  const userId = userRes.user.id;

  const { data: prefsRow } = await sb
    .from('user_preferences')
    .select('*')
    .eq('user_id', userId)
    .single();
  const tz = (prefsRow?.timezone as string) || detectLocalTimezone();
  const today = todayPlainDate(tz);
  await supabaseEnsureWindow(userId, tz, addDays(today, -7), addDays(today, 45));

  const [profileR, prefsR, goalsR, msR, routinesR, versionsR, tasksR, occsR, notifsR] =
    await Promise.all([
      sb.from('profiles').select('*').eq('id', userId).single(),
      sb.from('user_preferences').select('*').eq('user_id', userId).single(),
      sb.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb
        .from('goal_milestones')
        .select('*')
        .eq('user_id', userId)
        .order('position', { ascending: true }),
      sb
        .from('routines')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      sb
        .from('routine_versions')
        .select('*')
        .eq('user_id', userId)
        .order('version_number', { ascending: true }),
      sb.from('tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb
        .from('task_occurrences')
        .select('*')
        .eq('user_id', userId)
        .order('scheduled_start', { ascending: true }),
      sb
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(80),
    ]);

  return {
    profile: profileR.data as Profile,
    preferences: prefsR.data as UserPreferences,
    goals: (goalsR.data ?? []) as Goal[],
    milestones: (msR.data ?? []) as GoalMilestone[],
    routines: (routinesR.data ?? []) as Routine[],
    routineVersions: (versionsR.data ?? []) as RoutineVersion[],
    tasks: (tasksR.data ?? []) as TaskDefinition[],
    occurrences: (occsR.data ?? []) as TaskOccurrence[],
    notifications: (notifsR.data ?? []) as OraelNotification[],
  };
}

// ============================================================================
// UNIFIED BACKEND SERVICE
// ============================================================================
export const backend = {
  async restoreSession(): Promise<AuthSession | null> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return {
        user: {
          id: data.session.user.id,
          email: data.session.user.email || '',
        },
        accessToken: data.session.access_token,
        mode: 'supabase',
      };
    }

    const token = getStoredLocalToken();
    if (!token) return null;
    if (token === CLIENT_OFFLINE_TOKEN) {
      const ws = getOrCreateClientWorkspace();
      return {
        user: { id: ws.profile.id, email: ws.profile.email },
        accessToken: CLIENT_OFFLINE_TOKEN,
        mode: 'local',
      };
    }
    try {
      const res = await apiFetch<{ session: AuthSession }>('/api/auth/session');
      return res.session;
    } catch {
      // Fallback to offline workspace if backend server is not running
      const ws = loadClientWorkspace();
      if (ws) {
        setStoredLocalToken(CLIENT_OFFLINE_TOKEN);
        return {
          user: { id: ws.profile.id, email: ws.profile.email },
          accessToken: CLIENT_OFFLINE_TOKEN,
          mode: 'local',
        };
      }
      setStoredLocalToken(null);
      return null;
    }
  },

  async signUp(email: string, password: string, fullName: string): Promise<AuthSession> {
    const timezone = detectLocalTimezone();
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (error) throw new Error(error.message);
      if (!data.session || !data.user) {
        throw new Error('Check your email to confirm your account before signing in.');
      }
      await sb.from('user_preferences').update({ timezone }).eq('user_id', data.user.id);
      return {
        user: { id: data.user.id, email: data.user.email || email },
        accessToken: data.session.access_token,
        mode: 'supabase',
      };
    }

    try {
      const res = await apiFetch<{ session: AuthSession }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, full_name: fullName, timezone }),
      });
      setStoredLocalToken(res.session.accessToken);
      return res.session;
    } catch (err) {
      // In static / offline environments, initialize seamless local workspace
      const ws = initializeClientWorkspace(`user-${Date.now()}`, email, fullName, timezone);
      setStoredLocalToken(CLIENT_OFFLINE_TOKEN);
      return {
        user: { id: ws.profile.id, email: ws.profile.email },
        accessToken: CLIENT_OFFLINE_TOKEN,
        mode: 'local',
      };
    }
  },

  async signIn(email: string, password: string): Promise<AuthSession> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user) {
        throw new Error(error?.message || 'Invalid email or password.');
      }
      return {
        user: { id: data.user.id, email: data.user.email || email },
        accessToken: data.session.access_token,
        mode: 'supabase',
      };
    }

    try {
      const res = await apiFetch<{ session: AuthSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredLocalToken(res.session.accessToken);
      return res.session;
    } catch (err) {
      // If server unreachable, check offline workspace or initialize for demo/offline use
      const ws = getOrCreateClientWorkspace();
      setStoredLocalToken(CLIENT_OFFLINE_TOKEN);
      return {
        user: { id: ws.profile.id, email: ws.profile.email },
        accessToken: CLIENT_OFFLINE_TOKEN,
        mode: 'local',
      };
    }
  },

  async signInDemo(): Promise<AuthSession> {
    const timezone = detectLocalTimezone();
    if (isSupabaseConfigured) {
      throw new Error(
        'Demo shortcut runs in local mode. Create an account in Supabase and use "Load Sample Workspace" from Settings.'
      );
    }
    try {
      const res = await apiFetch<{ session: AuthSession }>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ timezone }),
      });
      setStoredLocalToken(res.session.accessToken);
      return res.session;
    } catch {
      const ws = initializeClientWorkspace('demo-user-alex', 'demo@orael.app', 'Alex Mercer', timezone);
      setStoredLocalToken(CLIENT_OFFLINE_TOKEN);
      return {
        user: { id: ws.profile.id, email: ws.profile.email },
        accessToken: CLIENT_OFFLINE_TOKEN,
        mode: 'local',
      };
    }
  },

  async forgotPassword(email: string): Promise<{ message: string; localRecoveryCode?: string }> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw new Error(error.message);
      return { message: 'Password recovery instructions sent to your email.' };
    }
    return apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPasswordLocal(email: string, code: string, newPassword: string): Promise<void> {
    await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, new_password: newPassword }),
    });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      return;
    }
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
  },

  async signOut(): Promise<void> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.auth.signOut();
      return;
    }
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredLocalToken(null);
    }
  },

  async deleteAccount(): Promise<void> {
    if (isSupabaseConfigured) {
      throw new Error('Delete Supabase user via Supabase Dashboard or Edge Function.');
    }
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    setStoredLocalToken(null);
  },

  async getWorkspace(): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) return supabaseGetWorkspace();
    if (isClientMode()) return getOrCreateClientWorkspace();
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/workspace');
    } catch {
      return getOrCreateClientWorkspace();
    }
  },

  async updateProfile(patch: Partial<Profile>): Promise<Profile> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const { data, error } = await sb
        .from('profiles')
        .update(patch)
        .eq('id', u.user!.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as Profile;
    }
    if (isClientMode()) return clientUpdateProfile(patch);
    try {
      return await apiFetch<Profile>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    } catch {
      return clientUpdateProfile(patch);
    }
  },

  async updatePreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const { data, error } = await sb
        .from('user_preferences')
        .update(patch)
        .eq('user_id', u.user!.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as UserPreferences;
    }
    if (isClientMode()) return clientUpdatePreferences(patch);
    try {
      return await apiFetch<UserPreferences>('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    } catch {
      return clientUpdatePreferences(patch);
    }
  },

  async createGoal(input: {
    title: string;
    description?: string;
    category?: string;
    start_date?: string;
    target_date?: string | null;
    priority?: Priority;
    milestones?: Array<{ title: string; target_date?: string | null }>;
  }): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      const { data: goal, error } = await sb
        .from('goals')
        .insert({
          user_id: userId,
          title: input.title,
          description: input.description ?? '',
          category: input.category ?? 'Personal',
          start_date: input.start_date || new Date().toISOString().slice(0, 10),
          target_date: input.target_date ?? null,
          priority: input.priority ?? 'medium',
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      if (input.milestones?.length) {
        await sb.from('goal_milestones').insert(
          input.milestones.map((m, idx) => ({
            goal_id: goal.id,
            user_id: userId,
            title: m.title,
            target_date: m.target_date ?? null,
            position: idx,
          }))
        );
      }
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientCreateGoal(input);
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/goals', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch {
      return clientCreateGoal(input);
    }
  },

  async updateGoal(goalId: string, patch: Partial<Goal>): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const updateBody: Record<string, unknown> = { ...patch };
      if (patch.status === 'completed' && !patch.completed_at) {
        updateBody.completed_at = new Date().toISOString();
      }
      await sb.from('goals').update(updateBody).eq('id', goalId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientUpdateGoal(goalId, patch);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/goals/${goalId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    } catch {
      return clientUpdateGoal(goalId, patch);
    }
  },

  async deleteGoal(goalId: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('goals').delete().eq('id', goalId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientDeleteGoal(goalId);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/goals/${goalId}`, { method: 'DELETE' });
    } catch {
      return clientDeleteGoal(goalId);
    }
  },

  async addMilestone(
    goalId: string,
    input: { title: string; target_date?: string | null }
  ): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      await sb.from('goal_milestones').insert({
        goal_id: goalId,
        user_id: u.user!.id,
        title: input.title,
        target_date: input.target_date ?? null,
      });
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientAddMilestone(goalId, input);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/goals/${goalId}/milestones`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch {
      return clientAddMilestone(goalId, input);
    }
  },

  async toggleMilestone(milestoneId: string, isCompleted: boolean): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb
        .from('goal_milestones')
        .update({
          is_completed: isCompleted,
          completed_at: isCompleted ? new Date().toISOString() : null,
        })
        .eq('id', milestoneId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientToggleMilestone(milestoneId, isCompleted);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_completed: isCompleted }),
      });
    } catch {
      return clientToggleMilestone(milestoneId, isCompleted);
    }
  },

  async deleteMilestone(milestoneId: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('goal_milestones').delete().eq('id', milestoneId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientDeleteMilestone(milestoneId);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/milestones/${milestoneId}`, { method: 'DELETE' });
    } catch {
      return clientDeleteMilestone(milestoneId);
    }
  },

  async createRoutine(input: CreateRoutineInput): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', userId)
        .single();
      const tz = (prefs?.timezone as string) || 'UTC';
      const effectiveFrom = input.effective_from || todayPlainDate(tz);

      const { data: routine, error: rErr } = await sb
        .from('routines')
        .insert({
          user_id: userId,
          goal_id: input.goal_id ?? null,
          title: input.title,
          description: input.description ?? '',
          category: input.category || 'Routine',
          status: 'active',
        })
        .select()
        .single();
      if (rErr) throw new Error(rErr.message);

      const { data: version, error: vErr } = await sb
        .from('routine_versions')
        .insert({
          routine_id: routine.id,
          user_id: userId,
          version_number: 1,
          label: input.label || 'Initial Schedule (v1)',
          change_summary: 'Initial routine version created',
          effective_from: effectiveFrom,
          schedule_snapshot: input.items,
        })
        .select()
        .single();
      if (vErr) throw new Error(vErr.message);

      await sb.from('routines').update({ current_version_id: version.id }).eq('id', routine.id);

      for (const item of input.items) {
        const ts = buildOccurrenceTimestamps(effectiveFrom, item.start_time, item.end_time, tz);
        await sb.from('tasks').insert({
          user_id: userId,
          goal_id: input.goal_id ?? null,
          routine_id: routine.id,
          routine_version_id: version.id,
          title: item.title,
          description: item.description,
          category: item.category,
          priority: item.priority,
          start_date: effectiveFrom,
          start_time: item.start_time,
          end_time: item.end_time,
          duration_minutes: ts.duration_minutes,
          timezone: tz,
          reminder_minutes: item.reminder_minutes,
          is_recurring: item.recurrence_rule.frequency !== 'none',
          recurrence_rule: item.recurrence_rule,
        });
      }
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientCreateRoutine(input);
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/routines', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch {
      return clientCreateRoutine(input);
    }
  },

  async updateRoutineVersion(
    routineId: string,
    input: UpdateRoutineVersionInput
  ): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      const { data: routine } = await sb
        .from('routines')
        .select('*')
        .eq('id', routineId)
        .single();
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', userId)
        .single();
      const tz = (prefs?.timezone as string) || 'UTC';
      const effectiveFrom = input.effective_from || todayPlainDate(tz);
      const prevUntil = addDays(effectiveFrom, -1);

      const { data: vers } = await sb
        .from('routine_versions')
        .select('version_number')
        .eq('routine_id', routineId)
        .order('version_number', { ascending: false })
        .limit(1);
      const nextVer = ((vers?.[0]?.version_number as number) || 0) + 1;

      if (routine?.current_version_id) {
        await sb
          .from('routine_versions')
          .update({ effective_until: prevUntil })
          .eq('id', routine.current_version_id)
          .is('effective_until', null);
      }

      await sb
        .from('tasks')
        .update({ is_active: false, end_date: prevUntil })
        .eq('routine_id', routineId)
        .eq('is_active', true);

      await sb
        .from('task_occurrences')
        .delete()
        .eq('routine_id', routineId)
        .gte('occurrence_date', effectiveFrom)
        .in('status', ['upcoming', 'in_progress']);

      const { data: newVer } = await sb
        .from('routine_versions')
        .insert({
          routine_id: routineId,
          user_id: userId,
          version_number: nextVer,
          label: input.label || `Version ${nextVer}`,
          change_summary: input.change_summary || 'Schedule updated',
          effective_from: effectiveFrom,
          schedule_snapshot: input.items,
        })
        .select()
        .single();

      await sb
        .from('routines')
        .update({
          title: input.title ?? routine.title,
          description: input.description ?? routine.description,
          category: input.category ?? routine.category,
          goal_id: input.goal_id !== undefined ? input.goal_id : routine.goal_id,
          current_version_id: newVer.id,
        })
        .eq('id', routineId);

      for (const item of input.items) {
        const ts = buildOccurrenceTimestamps(effectiveFrom, item.start_time, item.end_time, tz);
        await sb.from('tasks').insert({
          user_id: userId,
          goal_id: input.goal_id !== undefined ? input.goal_id : routine.goal_id,
          routine_id: routineId,
          routine_version_id: newVer.id,
          title: item.title,
          description: item.description,
          category: item.category,
          priority: item.priority,
          start_date: effectiveFrom,
          start_time: item.start_time,
          end_time: item.end_time,
          duration_minutes: ts.duration_minutes,
          timezone: tz,
          reminder_minutes: item.reminder_minutes,
          is_recurring: item.recurrence_rule.frequency !== 'none',
          recurrence_rule: item.recurrence_rule,
        });
      }
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientUpdateRoutineVersion(routineId, input);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/routines/${routineId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    } catch {
      return clientUpdateRoutineVersion(routineId, input);
    }
  },

  async setRoutineStatus(routineId: string, status: RoutineStatus): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const now = new Date().toISOString();
      await sb
        .from('routines')
        .update({ status, paused_at: status === 'paused' ? now : null })
        .eq('id', routineId);
      if (status !== 'active') {
        await sb
          .from('task_occurrences')
          .delete()
          .eq('routine_id', routineId)
          .eq('status', 'upcoming')
          .gt('scheduled_start', now);
      }
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientSetRoutineStatus(routineId, status);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/routines/${routineId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
    } catch {
      return clientSetRoutineStatus(routineId, status);
    }
  },

  async deleteRoutine(routineId: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('routines').delete().eq('id', routineId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientDeleteRoutine(routineId);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/routines/${routineId}`, { method: 'DELETE' });
    } catch {
      return clientDeleteRoutine(routineId);
    }
  },

  async createTask(input: CreateTaskInput): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', userId)
        .single();
      const tz = (prefs?.timezone as string) || 'UTC';
      const ts = buildOccurrenceTimestamps(input.start_date, input.start_time, input.end_time, tz);
      const isRecurring = Boolean(
        input.recurrence_rule && input.recurrence_rule.frequency !== 'none'
      );

      await sb.from('tasks').insert({
        user_id: userId,
        goal_id: input.goal_id ?? null,
        routine_id: input.routine_id ?? null,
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
        timezone: tz,
        deadline: input.deadline ?? null,
        reminder_minutes: input.reminder_minutes ?? null,
        is_recurring: isRecurring,
        recurrence_rule: input.recurrence_rule ?? null,
      });
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientCreateTask(input);
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch {
      return clientCreateTask(input);
    }
  },

  async ensureWindow(windowStart: string, windowEnd: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', u.user!.id)
        .single();
      await supabaseEnsureWindow(u.user!.id, (prefs?.timezone as string) || 'UTC', windowStart, windowEnd);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientEnsureWindow(windowStart, windowEnd);
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/tasks/ensure-window', {
        method: 'POST',
        body: JSON.stringify({ windowStart, windowEnd }),
      });
    } catch {
      return clientEnsureWindow(windowStart, windowEnd);
    }
  },

  async completeOccurrence(occId: string, completedAt?: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: occ } = await sb.from('task_occurrences').select('*').eq('id', occId).single();
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('grace_period_minutes')
        .eq('user_id', occ.user_id)
        .single();
      const actualAt = completedAt || new Date().toISOString();
      const punc = evaluatePunctuality(
        occ.scheduled_start,
        actualAt,
        Number(prefs?.grace_period_minutes ?? 5)
      );
      await sb
        .from('task_occurrences')
        .update({
          status: 'completed',
          actual_completed_at: actualAt,
          punctuality_status: punc.punctuality_status,
          delay_minutes: punc.delay_minutes,
        })
        .eq('id', occId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientCompleteOccurrence(occId, completedAt);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ completed_at: completedAt }),
      });
    } catch {
      return clientCompleteOccurrence(occId, completedAt);
    }
  },

  async skipOccurrence(occId: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('task_occurrences').update({ status: 'skipped' }).eq('id', occId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientSkipOccurrence(occId);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}/skip`, { method: 'POST' });
    } catch {
      return clientSkipOccurrence(occId);
    }
  },

  async startOccurrence(occId: string): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('task_occurrences').update({ status: 'in_progress' }).eq('id', occId);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientStartOccurrence(occId);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}/start`, { method: 'POST' });
    } catch {
      return clientStartOccurrence(occId);
    }
  },

  async rescheduleOccurrence(
    occId: string,
    date: string,
    startTime: string,
    endTime: string
  ): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: occ } = await sb.from('task_occurrences').select('*').eq('id', occId).single();
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', occ.user_id)
        .single();
      const ts = buildOccurrenceTimestamps(
        date,
        startTime,
        endTime,
        (prefs?.timezone as string) || 'UTC'
      );
      await sb.from('task_occurrences').update({ status: 'rescheduled' }).eq('id', occId);
      await sb.from('task_occurrences').insert({
        user_id: occ.user_id,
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
        status: 'upcoming',
        punctuality_status: 'none',
        reminder_minutes: occ.reminder_minutes,
        is_override: true,
        rescheduled_from_id: occ.id,
        is_sample: occ.is_sample,
      });
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientRescheduleOccurrence(occId, date, startTime, endTime);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ date, start_time: startTime, end_time: endTime }),
      });
    } catch {
      return clientRescheduleOccurrence(occId, date, startTime, endTime);
    }
  },

  async updateOccurrence(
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
  ): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: occ } = await sb.from('task_occurrences').select('*').eq('id', occId).single();
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone')
        .eq('user_id', occ.user_id)
        .single();
      const tz = (prefs?.timezone as string) || 'UTC';

      if (scope === 'single') {
        const dateStr = patch.occurrence_date ?? occ.occurrence_date;
        const startT = patch.start_time ?? occ.start_time;
        const endT = patch.end_time ?? occ.end_time;
        const ts = buildOccurrenceTimestamps(dateStr, startT, endT, tz);
        await sb
          .from('task_occurrences')
          .update({
            ...patch,
            occurrence_date: dateStr,
            start_time: startT,
            end_time: endT,
            scheduled_start: ts.scheduled_start,
            scheduled_end: ts.scheduled_end,
            is_override: true,
          })
          .eq('id', occId);
        return supabaseGetWorkspace();
      }

      const { data: master } = await sb.from('tasks').select('*').eq('id', occ.task_id).single();
      if (scope === 'future') {
        const splitDate = occ.occurrence_date;
        await sb
          .from('tasks')
          .update({ end_date: addDays(splitDate, -1) })
          .eq('id', master.id);
        await sb
          .from('task_occurrences')
          .delete()
          .eq('task_id', master.id)
          .gte('occurrence_date', splitDate)
          .in('status', ['upcoming', 'in_progress']);
        const ts = buildOccurrenceTimestamps(
          patch.occurrence_date ?? splitDate,
          patch.start_time ?? master.start_time,
          patch.end_time ?? master.end_time,
          tz
        );
        await sb.from('tasks').insert({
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
          start_time: patch.start_time ?? master.start_time,
          end_time: patch.end_time ?? master.end_time,
          duration_minutes: ts.duration_minutes,
          timezone: tz,
          reminder_minutes:
            patch.reminder_minutes !== undefined
              ? patch.reminder_minutes
              : master.reminder_minutes,
          is_recurring: master.is_recurring,
          recurrence_rule:
            patch.recurrence_rule !== undefined ? patch.recurrence_rule : master.recurrence_rule,
        });
        return supabaseGetWorkspace();
      }

      // scope === 'series'
      const newStart = patch.start_time ?? master.start_time;
      const newEnd = patch.end_time ?? master.end_time;
      const ts = buildOccurrenceTimestamps(master.start_date, newStart, newEnd, tz);
      await sb
        .from('tasks')
        .update({
          title: patch.title ?? master.title,
          description: patch.description ?? master.description,
          notes: patch.notes ?? master.notes,
          category: patch.category ?? master.category,
          priority: patch.priority ?? master.priority,
          goal_id: patch.goal_id !== undefined ? patch.goal_id : master.goal_id,
          start_time: newStart,
          end_time: newEnd,
          duration_minutes: ts.duration_minutes,
          reminder_minutes:
            patch.reminder_minutes !== undefined
              ? patch.reminder_minutes
              : master.reminder_minutes,
          recurrence_rule:
            patch.recurrence_rule !== undefined ? patch.recurrence_rule : master.recurrence_rule,
        })
        .eq('id', master.id);
      await sb
        .from('task_occurrences')
        .delete()
        .eq('task_id', master.id)
        .in('status', ['upcoming', 'in_progress']);
      return supabaseGetWorkspace();
    }

    if (isClientMode()) return clientUpdateOccurrence(occId, scope, patch);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}`, {
        method: 'PATCH',
        body: JSON.stringify({ scope, ...patch }),
      });
    } catch {
      return clientUpdateOccurrence(occId, scope, patch);
    }
  },

  async deleteOccurrence(occId: string, scope: EditScope): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: occ } = await sb.from('task_occurrences').select('*').eq('id', occId).single();
      if (scope === 'single') {
        await sb.from('task_occurrences').delete().eq('id', occId);
      } else if (scope === 'future') {
        await sb
          .from('tasks')
          .update({ end_date: addDays(occ.occurrence_date, -1) })
          .eq('id', occ.task_id);
        await sb
          .from('task_occurrences')
          .delete()
          .eq('task_id', occ.task_id)
          .gte('occurrence_date', occ.occurrence_date)
          .in('status', ['upcoming', 'in_progress']);
      } else {
        await sb.from('tasks').delete().eq('id', occ.task_id);
      }
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientDeleteOccurrence(occId, scope);
    try {
      return await apiFetch<WorkspaceSnapshot>(`/api/occurrences/${occId}?scope=${scope}`, {
        method: 'DELETE',
      });
    } catch {
      return clientDeleteOccurrence(occId, scope);
    }
  },

  async createNotification(input: {
    occurrence_id?: string | null;
    routine_id?: string | null;
    type: OraelNotification['type'];
    title: string;
    body: string;
    action_url?: string | null;
    dedupe_key?: string | null;
  }): Promise<OraelNotification[]> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      await sb.from('notifications').upsert(
        {
          user_id: u.user!.id,
          ...input,
          scheduled_for: new Date().toISOString(),
        },
        { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
      );
      const { data } = await sb
        .from('notifications')
        .select('*')
        .eq('user_id', u.user!.id)
        .order('created_at', { ascending: false })
        .limit(80);
      return (data ?? []) as OraelNotification[];
    }
    if (isClientMode()) return clientCreateNotification(input);
    try {
      return await apiFetch<OraelNotification[]>('/api/notifications', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    } catch {
      return clientCreateNotification(input);
    }
  },

  async markNotificationRead(id: string): Promise<OraelNotification[]> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
      const { data } = await sb
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);
      return (data ?? []) as OraelNotification[];
    }
    if (isClientMode()) return clientMarkNotificationRead(id);
    try {
      return await apiFetch<OraelNotification[]>(`/api/notifications/${id}/read`, { method: 'PATCH' });
    } catch {
      return clientMarkNotificationRead(id);
    }
  },

  async markAllNotificationsRead(): Promise<OraelNotification[]> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      await sb
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', u.user!.id)
        .is('read_at', null);
      const { data } = await sb
        .from('notifications')
        .select('*')
        .eq('user_id', u.user!.id)
        .order('created_at', { ascending: false })
        .limit(80);
      return (data ?? []) as OraelNotification[];
    }
    if (isClientMode()) return clientMarkAllNotificationsRead();
    try {
      return await apiFetch<OraelNotification[]>('/api/notifications/read-all', { method: 'POST' });
    } catch {
      return clientMarkAllNotificationsRead();
    }
  },

  async deleteNotification(id: string): Promise<OraelNotification[]> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      await sb.from('notifications').delete().eq('id', id);
      const { data } = await sb
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);
      return (data ?? []) as OraelNotification[];
    }
    if (isClientMode()) return clientDeleteNotification(id);
    try {
      return await apiFetch<OraelNotification[]>(`/api/notifications/${id}`, { method: 'DELETE' });
    } catch {
      return clientDeleteNotification(id);
    }
  },

  async getVapidPublicKey(): Promise<string | null> {
    if (isSupabaseConfigured) {
      return import.meta.env.VITE_VAPID_PUBLIC_KEY || null;
    }
    try {
      const res = await apiFetch<{ publicKey: string }>('/api/push/vapid-public-key');
      return res.publicKey;
    } catch {
      return null;
    }
  },

  async savePushSubscription(sub: PushSubscriptionJSON): Promise<void> {
    if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return;
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      await sb.from('push_subscriptions').upsert(
        {
          user_id: u.user!.id,
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: navigator.userAgent,
        },
        { onConflict: 'user_id,endpoint' }
      );
      return;
    }
    if (isClientMode()) return;
    try {
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(sub),
      });
    } catch {
      // offline
    }
  },

  async sendTestPush(): Promise<void> {
    if (isSupabaseConfigured || isClientMode()) return;
    await apiFetch('/api/push/test', { method: 'POST' });
  },

  async loadSampleWorkspace(): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      const { data: prefs } = await sb
        .from('user_preferences')
        .select('timezone, grace_period_minutes')
        .eq('user_id', userId)
        .single();
      const sample = buildSampleDataset(
        userId,
        (prefs?.timezone as string) || 'UTC',
        Number(prefs?.grace_period_minutes ?? 5)
      );
      await sb.from('goals').insert(sample.goals);
      await sb.from('goal_milestones').insert(sample.milestones);
      await sb.from('routines').insert(sample.routines.map((r) => ({ ...r, current_version_id: null })));
      await sb.from('routine_versions').insert(sample.routineVersions);
      for (const r of sample.routines) {
        if (r.current_version_id) {
          await sb.from('routines').update({ current_version_id: r.current_version_id }).eq('id', r.id);
        }
      }
      await sb.from('tasks').insert(sample.tasks);
      await sb.from('task_occurrences').insert(sample.occurrences);
      await sb.from('notifications').insert(sample.notifications);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientLoadSampleWorkspace();
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/demo/load', { method: 'POST' });
    } catch {
      return clientLoadSampleWorkspace();
    }
  },

  async clearSampleWorkspace(): Promise<WorkspaceSnapshot> {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data: u } = await sb.auth.getUser();
      const userId = u.user!.id;
      await sb.from('notifications').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('task_occurrences').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('tasks').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('routine_versions').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('routines').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('goal_milestones').delete().eq('user_id', userId).eq('is_sample', true);
      await sb.from('goals').delete().eq('user_id', userId).eq('is_sample', true);
      return supabaseGetWorkspace();
    }
    if (isClientMode()) return clientClearSampleWorkspace();
    try {
      return await apiFetch<WorkspaceSnapshot>('/api/demo/clear', { method: 'POST' });
    } catch {
      return clientClearSampleWorkspace();
    }
  },

  async exportWorkspaceData(): Promise<unknown> {
    if (isSupabaseConfigured) {
      const snap = await supabaseGetWorkspace();
      return { exportedAt: new Date().toISOString(), app: 'ORAEL', data: snap };
    }
    if (isClientMode()) {
      const snap = getOrCreateClientWorkspace();
      return { exportedAt: new Date().toISOString(), app: 'ORAEL', data: snap };
    }
    try {
      return await apiFetch('/api/export');
    } catch {
      const snap = getOrCreateClientWorkspace();
      return { exportedAt: new Date().toISOString(), app: 'ORAEL', data: snap };
    }
  },
};
