import { useMemo } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  Clock,
  Plus,
  Repeat,
  SkipForward,
  Target,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useOrael } from '../context/OraelContext.tsx';
import { PerspectiveCard } from '../components/ui/PerspectiveCard.tsx';
import {
  buildAnalyticsBundle,
  calculateCoreMetrics,
  getEffectiveOccurrenceStatus,
} from '../domain/analytics.ts';
import {
  addDays,
  formatDateDisplay,
  formatTimeDisplay,
  formatWeekdayShort,
  getGreeting,
  todayPlainDate,
} from '../domain/temporal.ts';

export function OverviewView() {
  const {
    workspace,
    setActiveView,
    openCreateTaskModal,
    openEditOccurrenceModal,
    setGoalModalOpen,
    setRoutineModalOpen,
    completeOccurrence,
    skipOccurrence,
    setRescheduleTarget,
  } = useOrael();

  if (!workspace) return null;
  const { profile, preferences, goals, routines, occurrences } = workspace;
  const tz = preferences.timezone;
  const today = todayPlainDate(tz);
  const greeting = getGreeting(tz);

  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const routineMap = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);

  const todaysSchedule = useMemo(
    () =>
      occurrences
        .filter((o) => o.occurrence_date === today && o.status !== 'rescheduled')
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [occurrences, today]
  );

  const todayMetrics = useMemo(() => calculateCoreMetrics(todaysSchedule), [todaysSchedule]);

  const upcomingList = useMemo(() => {
    const nowMs = Date.now();
    return occurrences
      .filter(
        (o) =>
          (o.status === 'upcoming' || o.status === 'in_progress') &&
          new Date(o.scheduled_end).getTime() >= nowMs
      )
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start))
      .slice(0, 4);
  }, [occurrences]);

  const analyticsBundle = useMemo(
    () => buildAnalyticsBundle(occurrences, tz, 'auto'),
    [occurrences, tz]
  );

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      const dayOccs = occurrences.filter((o) => o.occurrence_date === date);
      const metrics = calculateCoreMetrics(dayOccs);
      return {
        date,
        short: formatWeekdayShort(date),
        ...metrics,
      };
    });
  }, [occurrences, today]);

  const maxWeekScheduled = Math.max(1, ...weekDays.map((d) => d.scheduledCount));

  // SVG Radial ring math
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (todayMetrics.completionRatePct / 100) * ringCircumference;

  return (
    <div className="space-y-8">
      {/* Minimal Header */}
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--sky)]">
            {formatDateDisplay(today, preferences.date_format)} · {tz.split('/').pop()?.replace(/_/g, ' ')}
          </p>
          <h1 className="mt-1.5 text-[24px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
            {greeting}, {profile.full_name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {todayMetrics.scheduledCount === 0
              ? 'Your day is open — plan an intentional session.'
              : `${todayMetrics.completedCount} of ${todayMetrics.scheduledCount} completed · ${
                  todayMetrics.completedCount > 0
                    ? `${todayMetrics.punctualityRatePct}% on-time`
                    : `${todayMetrics.upcomingCount} scheduled ahead`
                }`}
          </p>
        </div>

        {/* Clean Uncluttered Liquid Glass Action Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateTaskModal({ prefillDate: today })}
            className="orael-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Task
          </button>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="orael-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
          >
            <Target className="h-3.5 w-3.5 text-[var(--accent)]" />
            Create Goal
          </button>
          <button
            type="button"
            onClick={() => setRoutineModalOpen(true)}
            className="orael-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
          >
            <Repeat className="h-3.5 w-3.5 text-[var(--sky)]" />
            Create Routine
          </button>
          <button
            type="button"
            onClick={() => setActiveView('calendar')}
            className="orael-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
          >
            <CalendarIcon className="h-3.5 w-3.5 text-[var(--sky)]" />
            Schedule Activity
          </button>
        </div>
      </header>

      {/* Top Spatial Row: 3D Completion Ring + Weekly Cadence */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Daily Progress 3D Card */}
        <PerspectiveCard className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-5">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-tr from-[var(--accent-soft)] to-[var(--sky-soft)] blur-md opacity-80"
              />
              <svg className="relative z-10 h-24 w-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                <defs>
                  <linearGradient id="orael-ring-progress" x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="var(--accent)" />
                    <stop offset="100%" stopColor="var(--sky)" />
                  </linearGradient>
                </defs>
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="7"
                />
                <motion.circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#orael-ring-progress)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-semibold tabular-nums tracking-tight">
                  {todayMetrics.completionRatePct}%
                </span>
                <span className="text-[10px] text-[var(--text-tertiary)]">done</span>
              </div>
            </div>

            <div className="grid flex-1 grid-cols-2 gap-y-4 gap-x-3">
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Completed</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">
                  {todayMetrics.completedCount}
                  <span className="ml-0.5 text-xs font-normal text-[var(--text-tertiary)]">
                    /{todayMetrics.scheduledCount}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Remaining</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">
                  {todayMetrics.upcomingCount}
                </p>
              </div>
              <div className="col-span-2 border-t pt-3 flex items-center justify-between">
                <span className="text-[11px] text-[var(--text-secondary)]">Punctuality</span>
                <span className="text-xs font-semibold tabular-nums text-[var(--sky)]">
                  {todayMetrics.completedCount > 0 ? `${todayMetrics.punctualityRatePct}% on time` : '—'}
                </span>
              </div>
            </div>
          </div>
        </PerspectiveCard>

        {/* Weekly Overview Card */}
        <PerspectiveCard className="flex flex-col justify-between p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Weekly Overview
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {analyticsBundle.isShowingSamplePreview
                  ? 'Sample preview · 7-day cadence'
                  : 'Scheduled vs completed over 7 days'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('analytics')}
              className="text-xs font-medium text-[var(--sky)] hover:underline"
            >
              Analytics →
            </button>
          </div>

          <div className="mt-5 grid grid-cols-7 items-end gap-3">
            {weekDays.map((day) => {
              const schedPct = Math.round((day.scheduledCount / maxWeekScheduled) * 100);
              const compPct = Math.round((day.completedCount / maxWeekScheduled) * 100);
              const isToday = day.date === today;

              return (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.completedCount}/${day.scheduledCount} completed`}
                  className="flex flex-col items-center gap-2"
                >
                  <div className="relative flex h-20 w-5 items-end justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      style={{ height: `${Math.max(day.scheduledCount > 0 ? 12 : 0, schedPct)}%` }}
                      className="absolute bottom-0 w-full rounded-full bg-[var(--navy-soft)]"
                    />
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.max(day.completedCount > 0 ? 12 : 0, compPct)}%` }}
                      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                      className="orael-liquid-bar relative z-10 w-full rounded-full bg-gradient-to-t from-[var(--accent)] to-[var(--sky)]"
                    />
                  </div>
                  <span
                    className={`text-[10px] font-medium ${
                      isToday ? 'font-semibold text-[var(--sky)]' : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {day.short}
                  </span>
                </div>
              );
            })}
          </div>
        </PerspectiveCard>
      </div>

      {/* Main Content Row: Today's Schedule + Upcoming */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Today's Schedule */}
        <section aria-labelledby="today-schedule-heading" className="orael-card p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="today-schedule-heading" className="text-sm font-semibold text-[var(--text-primary)]">
              Today&apos;s Schedule
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('calendar')}
              className="text-xs font-medium text-[var(--sky)] hover:underline"
            >
              Open calendar →
            </button>
          </div>

          {todaysSchedule.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Clock className="mb-2 h-5 w-5 text-[var(--text-tertiary)]" />
              <p className="text-xs font-medium text-[var(--text-primary)]">No activities scheduled today</p>
              <button
                type="button"
                onClick={() => openCreateTaskModal({ prefillDate: today })}
                className="orael-btn-primary mt-3 rounded-lg px-3.5 py-1.5 text-xs"
              >
                Schedule first block
              </button>
            </div>
          ) : (
            <ul className="-mx-2 divide-y">
              {todaysSchedule.map((occ, index) => {
                const effStatus = getEffectiveOccurrenceStatus(occ);
                const linkedGoal = occ.goal_id ? goalMap.get(occ.goal_id) : undefined;
                const linkedRoutine = occ.routine_id ? routineMap.get(occ.routine_id) : undefined;
                const isDone = effStatus === 'completed';
                const isSkipped = effStatus === 'skipped';

                return (
                  <motion.li
                    key={occ.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.35,
                      delay: Math.min(index * 0.04, 0.24),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-3 transition-all hover:bg-[var(--bg-hover)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <button
                        type="button"
                        aria-label={isDone ? `Completed ${occ.title}` : `Complete ${occ.title}`}
                        disabled={isDone}
                        onClick={() => void completeOccurrence(occ.id)}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all ${
                          isDone
                            ? 'border-transparent bg-gradient-to-br from-[var(--accent)] to-[var(--sky)] text-white'
                            : 'border-[var(--border-strong)] hover:border-[var(--sky)]'
                        }`}
                      >
                        {isDone && <Check className="h-3 w-3" />}
                      </button>

                      <span className="hidden w-28 shrink-0 text-[11px] tabular-nums text-[var(--text-tertiary)] sm:inline">
                        {formatTimeDisplay(occ.start_time, preferences.time_format)}
                      </span>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openEditOccurrenceModal(occ)}
                          className={`block truncate text-left text-[13px] font-medium hover:underline ${
                            isDone || isSkipped
                              ? 'text-[var(--text-tertiary)] line-through'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {occ.title}
                        </button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                          <span className="tabular-nums sm:hidden">
                            {formatTimeDisplay(occ.start_time, preferences.time_format)}
                          </span>
                          {(linkedRoutine || linkedGoal) && (
                            <span className="truncate text-[var(--accent)]">
                              {linkedRoutine ? linkedRoutine.title : linkedGoal?.title}
                            </span>
                          )}
                          {occ.reminder_minutes !== null && occ.reminder_minutes !== undefined && (
                            <span className="inline-flex items-center gap-0.5 text-[var(--text-tertiary)]">
                              <Bell className="h-2.5 w-2.5" />
                              {occ.reminder_minutes === 0 ? 'At start' : `${occ.reminder_minutes}m`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {effStatus === 'completed' && (
                        <span
                          className={`text-[11px] font-medium ${
                            occ.punctuality_status === 'late'
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--sky)]'
                          }`}
                        >
                          {occ.punctuality_status === 'late' && occ.delay_minutes
                            ? `+${occ.delay_minutes}m`
                            : 'On time'}
                        </span>
                      )}
                      {effStatus === 'missed' && (
                        <span className="text-[11px] font-medium text-[var(--rose)]">Missed</span>
                      )}
                      {effStatus === 'skipped' && (
                        <span className="text-[11px] text-[var(--text-tertiary)]">Skipped</span>
                      )}
                      {(effStatus === 'upcoming' || effStatus === 'in_progress' || effStatus === 'missed') && (
                        <div className="flex items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => void skipOccurrence(occ.id)}
                            title="Skip"
                            aria-label={`Skip ${occ.title}`}
                            className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                          >
                            <SkipForward className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescheduleTarget(occ)}
                            title="Reschedule"
                            aria-label={`Reschedule ${occ.title}`}
                            className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                          >
                            <Clock className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Upcoming Activities */}
        <section aria-labelledby="upcoming-heading" className="orael-card p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="upcoming-heading" className="text-sm font-semibold text-[var(--text-primary)]">
              Upcoming Activities
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('tasks')}
              className="text-xs font-medium text-[var(--sky)] hover:underline"
            >
              View all
            </button>
          </div>

          {upcomingList.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
              Nothing upcoming in the queue.
            </p>
          ) : (
            <ul className="-mx-2 divide-y">
              {upcomingList.map((occ, index) => (
                <motion.li
                  key={occ.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.35,
                    delay: Math.min(index * 0.04, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openEditOccurrenceModal(occ)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-3 text-left transition-all hover:bg-[var(--bg-hover)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--sky)]" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {occ.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {occ.occurrence_date === today
                            ? 'Today'
                            : formatDateDisplay(occ.occurrence_date, preferences.date_format)}{' '}
                          · {formatTimeDisplay(occ.start_time, preferences.time_format)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-tertiary)]">
                      {occ.category}
                    </span>
                  </button>
                </motion.li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
