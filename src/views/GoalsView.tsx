import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useOrael } from '../context/OraelContext.tsx';
import { PerspectiveCard } from '../components/ui/PerspectiveCard.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { computeGoalProgress } from '../domain/analytics.ts';
import { formatDateDisplay } from '../domain/temporal.ts';
import type { GoalStatus } from '../types/domain.ts';

export function GoalsView() {
  const {
    workspace,
    setGoalModalOpen,
    updateGoal,
    deleteGoal,
    addMilestone,
    toggleMilestone,
    deleteMilestone,
    openCreateTaskModal,
  } = useOrael();

  const [statusFilter, setStatusFilter] = useState<'all' | GoalStatus>('active');
  const [newMilestoneText, setNewMilestoneText] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!workspace) return null;
  const { goals, milestones, routines, occurrences, preferences } = workspace;

  const routineGoalMap = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const r of routines) m.set(r.id, r.goal_id);
    return m;
  }, [routines]);

  const filteredGoals = useMemo(
    () =>
      statusFilter === 'all' ? goals : goals.filter((g) => g.status === statusFilter),
    [goals, statusFilter]
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">My Goals</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Goal progress is calculated directly from completed milestones and scheduled hours invested.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGoalModalOpen(true)}
          className="orael-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          New Goal
        </button>
      </header>

      <div className="orael-glass-pill inline-flex flex-wrap gap-1 rounded-xl p-1">
        {(['active', 'completed', 'paused', 'archived', 'all'] as const).map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`relative rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                active
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="goals-filter-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="orael-glass absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">{st}</span>
            </button>
          );
        })}
      </div>

      {filteredGoals.length === 0 ? (
        <div className="orael-card flex flex-col items-center justify-center px-6 py-16 text-center">
          <Target className="mb-2 h-6 w-6 text-[var(--text-tertiary)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No goals in this view</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Create a long-term or short-term goal, add milestones, and connect daily sessions to measure real progress.
          </p>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="orael-btn-primary mt-4 rounded-lg px-4 py-2 text-xs"
          >
            Create your first goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredGoals.map((goal) => {
            const prog = computeGoalProgress(goal, milestones, occurrences, routineGoalMap);
            const goalMilestones = milestones.filter((m) => m.goal_id === goal.id);
            const linkedRoutines = routines.filter((r) => r.goal_id === goal.id);
            const completedHistory = occurrences
              .filter(
                (o) =>
                  o.status === 'completed' &&
                  (o.goal_id === goal.id ||
                    (o.routine_id && routineGoalMap.get(o.routine_id) === goal.id))
              )
              .slice(-3)
              .reverse();

            return (
              <PerspectiveCard key={goal.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                        <span className="text-[var(--sky)]">{goal.category}</span>
                        <span className="text-[var(--text-tertiary)]">·</span>
                        <span className="capitalize text-[var(--text-secondary)]">{goal.priority}</span>
                        {goal.is_sample && (
                          <span className="text-[10px] text-[var(--text-tertiary)]">· Sample</span>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                        {goal.title}
                      </h2>
                      {goal.description && (
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {goal.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <select
                        aria-label={`Status for ${goal.title}`}
                        value={goal.status}
                        onChange={(e) =>
                          void updateGoal(goal.id, { status: e.target.value as GoalStatus })
                        }
                        className="rounded-md border px-2 py-1 text-[11px]"
                      >
                        <option value="active">Active</option>
                        <option value="completed">Completed</option>
                        <option value="paused">Paused</option>
                        <option value="archived">Archived</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Delete ${goal.title}`}
                        onClick={() => setConfirmDeleteId(goal.id)}
                        className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md text-[var(--rose)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Progress & Hours Invested */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        Real progress: {prog.overallProgressPct}%
                      </span>
                      <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {(prog.investedMinutes / 60).toFixed(1)}h /{' '}
                        {(prog.scheduledMinutes / 60).toFixed(1)}h invested
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${prog.overallProgressPct}%` }}
                        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                        className="orael-liquid-bar h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--sky)]"
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-[var(--text-tertiary)]">
                      {prog.breakdownLabel}
                    </p>
                  </div>

                  {/* Milestones */}
                  <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        Milestones ({prog.completedMilestones}/{prog.totalMilestones})
                      </h3>
                      {goal.target_date && (
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          Target: {formatDateDisplay(goal.target_date, preferences.date_format)}
                        </span>
                      )}
                    </div>

                    <ul className="-mx-1.5 space-y-0.5">
                      {goalMilestones.map((ms) => (
                        <li
                          key={ms.id}
                          className="group flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-xs">
                            <input
                              type="checkbox"
                              checked={ms.is_completed}
                              onChange={(e) => void toggleMilestone(ms.id, e.target.checked)}
                            />
                            <span
                              className={`truncate ${
                                ms.is_completed
                                  ? 'text-[var(--text-tertiary)] line-through'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {ms.title}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => void deleteMilestone(ms.id)}
                            aria-label={`Remove milestone ${ms.title}`}
                            className="orael-btn-ghost flex h-6 w-6 items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = (newMilestoneText[goal.id] || '').trim();
                        if (!val) return;
                        setNewMilestoneText((p) => ({ ...p, [goal.id]: '' }));
                        void addMilestone(goal.id, val);
                      }}
                      className="mt-2 flex gap-1.5"
                    >
                      <input
                        type="text"
                        placeholder="Add milestone…"
                        value={newMilestoneText[goal.id] || ''}
                        onChange={(e) =>
                          setNewMilestoneText((p) => ({ ...p, [goal.id]: e.target.value }))
                        }
                        className="flex-1 rounded-md border px-2.5 py-1 text-xs"
                      />
                      <button
                        type="submit"
                        className="orael-btn-ghost border px-2.5 py-1 text-xs font-medium"
                      >
                        Add
                      </button>
                    </form>
                  </div>

                  {/* Linked Routines & Recent History */}
                  {(linkedRoutines.length > 0 || completedHistory.length > 0) && (
                    <div className="mt-4 space-y-2 border-t pt-3">
                      {linkedRoutines.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[var(--text-tertiary)]">Routines:</span>
                          {linkedRoutines.map((r) => (
                            <span
                              key={r.id}
                              className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]"
                            >
                              {r.title}
                            </span>
                          ))}
                        </div>
                      )}
                      {completedHistory.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-medium text-[var(--text-tertiary)]">
                            Recent completion history
                          </span>
                          {completedHistory.map((h) => (
                            <div
                              key={h.id}
                              className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]"
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--sage)]" />
                                {h.title}
                              </span>
                              <span className="shrink-0 tabular-nums text-[var(--text-tertiary)]">
                                {h.occurrence_date}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3">
                  <button
                    type="button"
                    onClick={() => openCreateTaskModal({ prefillGoalId: goal.id })}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Schedule session for this goal
                  </button>
                  {goal.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => void updateGoal(goal.id, { status: 'completed' })}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sage)] hover:underline"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Mark achieved
                    </button>
                  )}
                </div>
              </PerspectiveCard>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete goal?"
        description="This removes the goal and its milestones. Scheduled sessions will remain in your history unlinked."
        confirmLabel="Delete goal"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) void deleteGoal(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
