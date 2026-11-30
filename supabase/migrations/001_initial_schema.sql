-- ============================================================================
-- ORAEL — Supabase PostgreSQL Relational Schema, Indexes, Triggers & RLS
-- ============================================================================

create extension if not exists "pgcrypto";

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  avatar_color text not null default '#6C6899',
  bio text not null default '',
  onboarding_completed boolean not null default false,
  is_demo_account boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. USER PREFERENCES
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null default 'UTC',
  date_format text not null default 'MMM d, yyyy',
  time_format text not null default '12h' check (time_format in ('12h', '24h')),
  week_start integer not null default 1 check (week_start in (0, 1, 6)),
  working_hours_start text not null default '09:00',
  working_hours_end text not null default '18:00',
  grace_period_minutes integer not null default 5 check (grace_period_minutes >= 0 and grace_period_minutes <= 60),
  default_reminder_minutes integer not null default 10,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  notifications_enabled boolean not null default false,
  notify_upcoming boolean not null default true,
  notify_overdue boolean not null default true,
  notify_routine_ending boolean not null default true,
  notify_daily_summary boolean not null default true,
  daily_summary_time text not null default '07:30',
  notify_weekly_summary boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- 3. GOALS
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'Personal',
  start_date date not null default current_date,
  target_date date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'active' check (status in ('active', 'completed', 'paused', 'archived')),
  is_sample boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goals_user_status on public.goals(user_id, status);
create trigger trg_goals_updated_at
  before update on public.goals
  for each row execute function public.set_updated_at();

-- 4. GOAL MILESTONES
create table if not exists public.goal_milestones (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  target_date date,
  position integer not null default 0,
  is_completed boolean not null default false,
  completed_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goal_milestones_goal on public.goal_milestones(goal_id, position);
create index if not exists idx_goal_milestones_user on public.goal_milestones(user_id);
create trigger trg_goal_milestones_updated_at
  before update on public.goal_milestones
  for each row execute function public.set_updated_at();

-- 5. ROUTINES
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  title text not null,
  description text not null default '',
  category text not null default 'Routine',
  status text not null default 'active' check (status in ('active', 'paused', 'archived', 'deactivated')),
  current_version_id uuid,
  is_sample boolean not null default false,
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_routines_user_status on public.routines(user_id, status);
create trigger trg_routines_updated_at
  before update on public.routines
  for each row execute function public.set_updated_at();

-- 6. ROUTINE VERSIONS (Immutable historical snapshots)
create table if not exists public.routine_versions (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  version_number integer not null,
  label text not null default '',
  change_summary text not null default '',
  effective_from date not null,
  effective_until date,
  schedule_snapshot jsonb not null default '[]'::jsonb,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  unique (routine_id, version_number)
);

alter table public.routines
  drop constraint if exists fk_routines_current_version;
alter table public.routines
  add constraint fk_routines_current_version
  foreign key (current_version_id) references public.routine_versions(id) on delete set null;

create index if not exists idx_routine_versions_routine on public.routine_versions(routine_id, version_number);
create index if not exists idx_routine_versions_user on public.routine_versions(user_id);

-- 7. TASKS (Master recurring definitions and standalone task blueprints)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  routine_id uuid references public.routines(id) on delete cascade,
  routine_version_id uuid references public.routine_versions(id) on delete set null,
  title text not null,
  description text not null default '',
  notes text not null default '',
  category text not null default 'Deep Work',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  start_date date not null,
  end_date date,
  start_time text not null,
  end_time text not null,
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  timezone text not null default 'UTC',
  deadline timestamptz,
  reminder_minutes integer,
  is_recurring boolean not null default false,
  recurrence_rule jsonb,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_user_active on public.tasks(user_id, is_active);
create index if not exists idx_tasks_routine on public.tasks(routine_id, routine_version_id);
create index if not exists idx_tasks_goal on public.tasks(goal_id);
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 8. TASK OCCURRENCES (Concrete scheduled instances for calendar, punctuality & history)
create table if not exists public.task_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  routine_id uuid references public.routines(id) on delete set null,
  routine_version_id uuid references public.routine_versions(id) on delete set null,
  title text not null,
  description text not null default '',
  notes text not null default '',
  category text not null default 'Deep Work',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  occurrence_date date not null,
  start_time text not null,
  end_time text not null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  original_scheduled_start timestamptz,
  actual_completed_at timestamptz,
  status text not null default 'upcoming' check (status in ('upcoming', 'in_progress', 'completed', 'skipped', 'missed', 'rescheduled')),
  punctuality_status text not null default 'none' check (punctuality_status in ('none', 'early', 'on_time', 'late')),
  delay_minutes integer,
  reminder_minutes integer,
  reminder_sent_at timestamptz,
  is_override boolean not null default false,
  rescheduled_from_id uuid references public.task_occurrences(id) on delete set null,
  generation_key text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_occurrences_generation_key
  on public.task_occurrences(user_id, generation_key)
  where generation_key is not null;
create index if not exists idx_occurrences_user_date on public.task_occurrences(user_id, occurrence_date);
create index if not exists idx_occurrences_user_scheduled on public.task_occurrences(user_id, scheduled_start, scheduled_end);
create index if not exists idx_occurrences_routine_version on public.task_occurrences(routine_version_id, status);
create index if not exists idx_occurrences_goal on public.task_occurrences(goal_id, status);
create trigger trg_task_occurrences_updated_at
  before update on public.task_occurrences
  for each row execute function public.set_updated_at();

-- 9. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  occurrence_id uuid references public.task_occurrences(id) on delete cascade,
  routine_id uuid references public.routines(id) on delete cascade,
  type text not null check (type in ('upcoming', 'overdue', 'routine_ending', 'daily_summary', 'weekly_summary', 'system')),
  title text not null,
  body text not null,
  action_url text,
  dedupe_key text,
  scheduled_for timestamptz not null default now(),
  read_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_notifications_dedupe
  on public.notifications(user_id, dedupe_key)
  where dedupe_key is not null;
create index if not exists idx_notifications_user_read on public.notifications(user_id, read_at, created_at desc);

-- 10. PUSH SUBSCRIPTIONS (Web Push)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions(user_id);

-- Auto-create profile and preferences when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', '')
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.goals enable row level security;
alter table public.goal_milestones enable row level security;
alter table public.routines enable row level security;
alter table public.routine_versions enable row level security;
alter table public.tasks enable row level security;
alter table public.task_occurrences enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "profiles_own_all" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "preferences_own_all" on public.user_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "goals_own_all" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "goal_milestones_own_all" on public.goal_milestones
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "routines_own_all" on public.routines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "routine_versions_own_all" on public.routine_versions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "tasks_own_all" on public.tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "task_occurrences_own_all" on public.task_occurrences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "notifications_own_all" on public.notifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "push_subscriptions_own_all" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
