export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export type TaskCategory =
  | 'Deep Work'
  | 'Study'
  | 'Health'
  | 'Routine'
  | 'Personal'
  | 'Admin';

export type GoalStatus = 'active' | 'completed' | 'paused' | 'archived';

export type RoutineStatus = 'active' | 'paused' | 'archived' | 'deactivated';

export type OccurrenceStatus =
  | 'upcoming'
  | 'in_progress'
  | 'completed'
  | 'skipped'
  | 'missed'
  | 'rescheduled';

export type PunctualityStatus = 'none' | 'early' | 'on_time' | 'late';

export type ThemePreference = 'system' | 'light' | 'dark';

export type TimeFormat = '12h' | '24h';

export type DateFormat = 'MMM d, yyyy' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd';

export type RecurrenceFrequency =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'selected_weekdays'
  | 'monthly'
  | 'custom';

export type RecurrenceDurationType =
  | 'indefinite'
  | 'until_date'
  | 'for_days'
  | 'for_weeks'
  | 'for_months';

export type EditScope = 'single' | 'future' | 'series';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number; // e.g., every 1 day, every 2 weeks, every 1 month
  weekdays?: number[]; // ISO weekdays: 1 = Mon ... 7 = Sun
  monthDay?: number; // 1..31
  durationType: RecurrenceDurationType;
  endDate?: string | null; // YYYY-MM-DD when durationType === 'until_date'
  durationCount?: number | null; // N days/weeks/months
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_color: string;
  bio: string;
  onboarding_completed: boolean;
  is_demo_account: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  user_id: string;
  timezone: string;
  date_format: DateFormat;
  time_format: TimeFormat;
  week_start: 0 | 1 | 6;
  working_hours_start: string; // HH:mm
  working_hours_end: string; // HH:mm
  grace_period_minutes: number;
  default_reminder_minutes: number;
  theme: ThemePreference;
  notifications_enabled: boolean;
  notify_upcoming: boolean;
  notify_overdue: boolean;
  notify_routine_ending: boolean;
  notify_daily_summary: boolean;
  daily_summary_time: string;
  notify_weekly_summary: boolean;
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: string;
  start_date: string; // YYYY-MM-DD
  target_date: string | null;
  priority: Priority;
  status: GoalStatus;
  is_sample: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalMilestone {
  id: string;
  goal_id: string;
  user_id: string;
  title: string;
  description: string;
  target_date: string | null;
  position: number;
  is_completed: boolean;
  completed_at: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoutineTaskSnapshot {
  task_id?: string;
  title: string;
  description: string;
  category: TaskCategory;
  priority: Priority;
  start_time: string;
  end_time: string;
  reminder_minutes: number | null;
  recurrence_rule: RecurrenceRule;
}

export interface Routine {
  id: string;
  user_id: string;
  goal_id: string | null;
  title: string;
  description: string;
  category: string;
  status: RoutineStatus;
  current_version_id: string | null;
  is_sample: boolean;
  paused_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoutineVersion {
  id: string;
  routine_id: string;
  user_id: string;
  version_number: number;
  label: string;
  change_summary: string;
  effective_from: string; // YYYY-MM-DD
  effective_until: string | null;
  schedule_snapshot: RoutineTaskSnapshot[];
  is_sample: boolean;
  created_at: string;
}

export interface TaskDefinition {
  id: string;
  user_id: string;
  goal_id: string | null;
  routine_id: string | null;
  routine_version_id: string | null;
  title: string;
  description: string;
  notes: string;
  category: TaskCategory;
  priority: Priority;
  start_date: string; // YYYY-MM-DD
  end_date: string | null;
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  duration_minutes: number;
  timezone: string;
  deadline: string | null;
  reminder_minutes: number | null;
  is_recurring: boolean;
  recurrence_rule: RecurrenceRule | null;
  is_active: boolean;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskOccurrence {
  id: string;
  user_id: string;
  task_id: string;
  goal_id: string | null;
  routine_id: string | null;
  routine_version_id: string | null;
  title: string;
  description: string;
  notes: string;
  category: TaskCategory;
  priority: Priority;
  occurrence_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  scheduled_start: string; // ISO timestamptz
  scheduled_end: string; // ISO timestamptz
  original_scheduled_start: string | null;
  actual_completed_at: string | null;
  status: OccurrenceStatus;
  punctuality_status: PunctualityStatus;
  delay_minutes: number | null;
  reminder_minutes: number | null;
  reminder_sent_at: string | null;
  is_override: boolean;
  rescheduled_from_id: string | null;
  generation_key: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export type NotificationType =
  | 'upcoming'
  | 'overdue'
  | 'routine_ending'
  | 'daily_summary'
  | 'weekly_summary'
  | 'system';

export interface OraelNotification {
  id: string;
  user_id: string;
  occurrence_id: string | null;
  routine_id: string | null;
  type: NotificationType;
  title: string;
  body: string;
  action_url: string | null;
  dedupe_key: string | null;
  scheduled_for: string;
  read_at: string | null;
  is_sample: boolean;
  created_at: string;
}

export interface AuthSession {
  user: {
    id: string;
    email: string;
  };
  accessToken: string;
  mode: 'supabase' | 'local';
}

export interface WorkspaceSnapshot {
  profile: Profile;
  preferences: UserPreferences;
  goals: Goal[];
  milestones: GoalMilestone[];
  routines: Routine[];
  routineVersions: RoutineVersion[];
  tasks: TaskDefinition[];
  occurrences: TaskOccurrence[];
  notifications: OraelNotification[];
}
