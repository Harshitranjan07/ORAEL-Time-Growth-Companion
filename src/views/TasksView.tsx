import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Check,
  Clock,
  Play,
  Plus,
  Search,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useOrael } from '../context/OraelContext.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { getEffectiveOccurrenceStatus } from '../domain/analytics.ts';
import {
  formatDateDisplay,
  formatInstantTime,
  formatTimeDisplay,
  todayPlainDate,
} from '../domain/temporal.ts';
import type { OccurrenceStatus, Priority, TaskCategory } from '../types/domain.ts';

type StatusTab = 'all' | 'today' | OccurrenceStatus;

export function TasksView() {
  const {
    workspace,
    openCreateTaskModal,
    openEditOccurrenceModal,
    completeOccurrence,
    skipOccurrence,
    startOccurrence,
    setRescheduleTarget,
    deleteOccurrence,
  } = useOrael();

  const [tab, setTab] = useState<StatusTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TaskCategory>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [goalFilter, setGoalFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!workspace) return null;
  const { occurrences, goals, routines, preferences } = workspace;
  const tz = preferences.timezone;
  const today = todayPlainDate(tz);

  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const routineMap = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return occurrences
      .map((occ) => ({ occ, effectiveStatus: getEffectiveOccurrenceStatus(occ) }))
      .filter(({ occ, effectiveStatus }) => {
        if (tab === 'today' && occ.occurrence_date !== today) return false;
        if (tab !== 'all' && tab !== 'today' && effectiveStatus !== tab) return false;
        if (categoryFilter !== 'all' && occ.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && occ.priority !== priorityFilter) return false;
        if (goalFilter !== 'all' && occ.goal_id !== goalFilter) return false;
        if (q) {
          const haystack = `${occ.title} ${occ.description} ${occ.notes}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.occ.scheduled_start.localeCompare(a.occ.scheduled_start));
  }, [occurrences, tab, today, categoryFilter, priorityFilter, goalFilter, searchQuery]);

  const statusBadge = (status: OccurrenceStatus) => {
    switch (status) {
      case 'completed':
        return 'bg-[var(--sage-soft)] text-[var(--sage)]';
      case 'missed':
        return 'bg-[var(--rose-soft)] text-[var(--rose)]';
      case 'in_progress':
        return 'bg-[var(--accent-soft)] text-[var(--accent)]';
      case 'rescheduled':
        return 'bg-[var(--amber-soft)] text-[var(--amber)]';
      case 'skipped':
        return 'bg-[var(--bg-subtle)] text-[var(--text-tertiary)]';
      default:
        return 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]';
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Tasks</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Scheduled occurrences vs actual completion timestamps with priority and goal links.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateTaskModal()}
          className="orael-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          New Task
        </button>
      </header>

      {/* Search & Filters */}
      <div role="search" className="orael-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]" />
            <input
              type="search"
              aria-label="Search tasks"
              placeholder="Search tasks, notes, or descriptions…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border py-2 pr-3 pl-8 text-xs"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | TaskCategory)}
            className="rounded-lg border px-2.5 py-2 text-xs"
          >
            <option value="all">All categories</option>
            {(['Deep Work', 'Study', 'Health', 'Routine', 'Personal', 'Admin'] as const).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | Priority)}
            className="rounded-lg border px-2.5 py-2 text-xs"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by goal"
            value={goalFilter}
            onChange={(e) => setGoalFilter(e.target.value)}
            className="rounded-lg border px-2.5 py-2 text-xs"
          >
            <option value="all">All goals</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1 border-t pt-2.5">
          {(
            [
              ['all', 'All'],
              ['today', 'Today'],
              ['upcoming', 'Upcoming'],
              ['in_progress', 'In Progress'],
              ['completed', 'Completed'],
              ['skipped', 'Skipped'],
              ['missed', 'Missed'],
              ['rescheduled', 'Rescheduled'],
            ] as const
          ).map(([val, label]) => {
            const active = tab === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setTab(val)}
                className={`relative rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="tasks-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="orael-glass absolute inset-0 rounded-lg"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Task List */}
      <div className="orael-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">No matching tasks</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Try adjusting your filters or create a new scheduled task.
            </p>
          </div>
        ) : (
          <ul className="divide-y">
            {filtered.slice(0, 80).map(({ occ, effectiveStatus }, index) => {
              const goal = occ.goal_id ? goalMap.get(occ.goal_id) : undefined;
              const routine = occ.routine_id ? routineMap.get(occ.routine_id) : undefined;
              const isDone = effectiveStatus === 'completed';

              return (
                <motion.li
                  key={occ.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.32,
                    delay: Math.min(index * 0.03, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="group flex flex-col justify-between gap-3 px-4 py-3.5 transition-all hover:bg-[var(--bg-hover)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      disabled={isDone}
                      onClick={() => void completeOccurrence(occ.id)}
                      aria-label={`Complete ${occ.title}`}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isDone
                          ? 'border-[var(--sage)] bg-[var(--sage)] text-white'
                          : 'border-[var(--border-strong)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {isDone && <Check className="h-3 w-3" />}
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditOccurrenceModal(occ)}
                          className={`text-left text-[13px] font-medium hover:underline ${
                            isDone ? 'line-through text-[var(--text-secondary)]' : ''
                          }`}
                        >
                          {occ.title}
                        </button>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${statusBadge(
                            effectiveStatus
                          )}`}
                        >
                          {effectiveStatus.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] capitalize text-[var(--text-tertiary)]">
                          · {occ.priority}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                        <span className="tabular-nums">
                          Scheduled: {formatDateDisplay(occ.occurrence_date, preferences.date_format)}{' '}
                          · {formatTimeDisplay(occ.start_time, preferences.time_format)}–
                          {formatTimeDisplay(occ.end_time, preferences.time_format)}
                        </span>
                        {occ.actual_completed_at && (
                          <span className="tabular-nums text-[var(--sage)]">
                            Actual: {formatInstantTime(occ.actual_completed_at, tz, preferences.time_format)}
                            {typeof occ.delay_minutes === 'number' && occ.delay_minutes > 0
                              ? ` (+${occ.delay_minutes}m)`
                              : ''}
                          </span>
                        )}
                        {goal && <span className="text-[var(--accent)]">Goal: {goal.title}</span>}
                        {routine && <span>Routine: {routine.title}</span>}
                        {occ.reminder_minutes !== null && occ.reminder_minutes !== undefined && (
                          <span className="inline-flex items-center gap-0.5 text-[var(--text-tertiary)]">
                            <Bell className="h-2.5 w-2.5" />
                            {occ.reminder_minutes === 0 ? 'At start' : `${occ.reminder_minutes}m`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 pl-8 transition-opacity sm:pl-0 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {effectiveStatus === 'upcoming' && (
                      <button
                        type="button"
                        title="Mark in progress"
                        onClick={() => void startOccurrence(occ.id)}
                        className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {effectiveStatus !== 'completed' && effectiveStatus !== 'rescheduled' && (
                      <>
                        <button
                          type="button"
                          title="Skip"
                          onClick={() => void skipOccurrence(occ.id)}
                          className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reschedule"
                          onClick={() => setRescheduleTarget(occ)}
                          className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                        >
                          <Clock className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => setConfirmDeleteId(occ.id)}
                      className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md text-[var(--rose)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete this task occurrence?"
        description="Removes this occurrence from your schedule."
        confirmLabel="Delete"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) void deleteOccurrence(confirmDeleteId, 'single');
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
