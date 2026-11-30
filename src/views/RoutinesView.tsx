import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  GitBranch,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useOrael } from '../context/OraelContext.tsx';
import { PerspectiveCard } from '../components/ui/PerspectiveCard.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { RoutineModal } from '../components/modals/RoutineModal.tsx';
import {
  evaluateRoutineOverallMetrics,
  evaluateRoutineVersionMetrics,
  generateComparisonInsights,
} from '../domain/analytics.ts';
import { describeRecurrenceRule } from '../domain/recurrence.ts';
import type { Routine, RoutineVersion } from '../types/domain.ts';

export function RoutinesView() {
  const {
    workspace,
    setRoutineModalOpen,
    setRoutineStatus,
    deleteRoutine,
  } = useOrael();

  const [editingPair, setEditingPair] = useState<{
    routine: Routine;
    version: RoutineVersion | null;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Comparison state: can compare versions OR routines
  const [compareMode, setCompareMode] = useState<'versions' | 'routines'>('versions');
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');

  if (!workspace) return null;
  const { routines, routineVersions, occurrences, goals } = workspace;

  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  // Default comparison selections cleanly to show e.g. v1 vs v2 immediately if available
  const resolvedLeftId = useMemo(() => {
    if (compareMode === 'versions') {
      if (compareLeftId && routineVersions.some((v) => v.id === compareLeftId)) return compareLeftId;
      return routineVersions[0]?.id || '';
    }
    if (compareLeftId && routines.some((r) => r.id === compareLeftId)) return compareLeftId;
    return routines[0]?.id || '';
  }, [compareMode, compareLeftId, routineVersions, routines]);

  const resolvedRightId = useMemo(() => {
    if (compareMode === 'versions') {
      if (compareRightId && routineVersions.some((v) => v.id === compareRightId)) return compareRightId;
      return routineVersions[1]?.id || routineVersions[0]?.id || '';
    }
    if (compareRightId && routines.some((r) => r.id === compareRightId)) return compareRightId;
    return routines[1]?.id || routines[0]?.id || '';
  }, [compareMode, compareRightId, routineVersions, routines]);

  const comparisonResult = useMemo(() => {
    if (!resolvedLeftId || !resolvedRightId) return null;
    if (compareMode === 'versions') {
      const vA = routineVersions.find((v) => v.id === resolvedLeftId);
      const vB = routineVersions.find((v) => v.id === resolvedRightId);
      if (!vA || !vB) return null;
      const rA = routines.find((r) => r.id === vA.routine_id);
      const rB = routines.find((r) => r.id === vB.routine_id);
      const evalA = evaluateRoutineVersionMetrics(vA, rA, occurrences);
      const evalB = evaluateRoutineVersionMetrics(vB, rB, occurrences);
      return { evalA, evalB, insights: generateComparisonInsights(evalA, evalB) };
    }

    const rA = routines.find((r) => r.id === resolvedLeftId);
    const rB = routines.find((r) => r.id === resolvedRightId);
    if (!rA || !rB) return null;
    const evalA = evaluateRoutineOverallMetrics(rA, occurrences);
    const evalB = evaluateRoutineOverallMetrics(rB, occurrences);
    return { evalA, evalB, insights: generateComparisonInsights(evalA, evalB) };
  }, [compareMode, resolvedLeftId, resolvedRightId, routineVersions, routines, occurrences]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Routines & Versioning</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Refine schedules without losing past completion history or punctuality metrics.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRoutineModalOpen(true)}
          className="orael-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          New Routine
        </button>
      </header>

      {/* Routine List */}
      {routines.length === 0 ? (
        <div className="orael-card flex flex-col items-center justify-center px-6 py-14 text-center">
          <Repeat className="mb-2 h-6 w-6 text-[var(--text-tertiary)]" />
          <p className="text-sm font-medium">No routines yet</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Create structured morning, study, or workout routines with flexible recurrence and full version tracking.
          </p>
          <button
            type="button"
            onClick={() => setRoutineModalOpen(true)}
            className="orael-btn-primary mt-4 rounded-lg px-4 py-2 text-xs"
          >
            Create your first routine
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {routines.map((routine) => {
            const versions = routineVersions
              .filter((v) => v.routine_id === routine.id)
              .sort((a, b) => b.version_number - a.version_number);
            const currentVer =
              versions.find((v) => v.id === routine.current_version_id) || versions[0] || null;
            const overall = evaluateRoutineOverallMetrics(routine, occurrences);
            const linkedGoal = routine.goal_id ? goalMap.get(routine.goal_id) : undefined;

            return (
              <PerspectiveCard key={routine.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-medium capitalize ${
                            routine.status === 'active'
                              ? 'bg-[var(--sage-soft)] text-[var(--sage)]'
                              : routine.status === 'paused'
                                ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-tertiary)]'
                          }`}
                        >
                          {routine.status}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {versions.length} version{versions.length === 1 ? '' : 's'}
                        </span>
                        {routine.is_sample && (
                          <span className="rounded border px-1.5 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                            Sample
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                        {routine.title}
                      </h2>
                      {linkedGoal && (
                        <p className="mt-0.5 text-[11px] text-[var(--accent)]">
                          Goal: {linkedGoal.title}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Edit & create new version"
                        onClick={() => setEditingPair({ routine, version: currentVer })}
                        className="orael-btn-ghost flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium"
                      >
                        <Pencil className="h-3 w-3" />
                        New version
                      </button>
                      {routine.status === 'active' ? (
                        <button
                          type="button"
                          title="Pause routine"
                          onClick={() => void setRoutineStatus(routine.id, 'paused')}
                          className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Resume routine"
                          onClick={() => void setRoutineStatus(routine.id, 'active')}
                          className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md text-[var(--sage)]"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Archive routine"
                        onClick={() => void setRoutineStatus(routine.id, 'archived')}
                        className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete routine"
                        onClick={() => setConfirmDeleteId(routine.id)}
                        className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md text-[var(--rose)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Overall Routine KPIs */}
                  <div className="mt-5 grid grid-cols-3 divide-x border-y py-3 text-center">
                    <div>
                      <p className="text-[10px] text-[var(--text-secondary)]">Completion</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums">
                        {overall.resolvedCount > 0 ? `${overall.metrics.completionRatePct}%` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-secondary)]">Punctuality</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--sky)]">
                        {overall.metrics.completedCount > 0
                          ? `${overall.metrics.punctualityRatePct}%`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-secondary)]">Completed</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums">
                        {overall.metrics.completedCount}
                      </p>
                    </div>
                  </div>

                  {/* Current Version Blocks */}
                  {currentVer && (
                    <div className="mt-4">
                      <p className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        Active schedule (v{currentVer.version_number} · {currentVer.label})
                      </p>
                      <ul className="divide-y">
                        {currentVer.schedule_snapshot.map((item, idx) => (
                          <li
                            key={idx}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                          >
                            <span className="truncate font-medium text-[var(--text-primary)]">{item.title}</span>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-secondary)]">
                              {item.start_time}–{item.end_time} · {describeRecurrenceRule(item.recurrence_rule)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Version History Timeline */}
                <div className="mt-4 border-t pt-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    <GitBranch className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Immutable Version History</span>
                  </div>
                  <div className="space-y-1.5">
                    {versions.map((ver) => {
                      const vm = evaluateRoutineVersionMetrics(ver, routine, occurrences);
                      return (
                        <div
                          key={ver.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--bg-subtle)]/60 px-2.5 py-1.5 text-[11px]"
                        >
                          <div>
                            <span className="font-semibold text-[var(--text-primary)]">
                              v{ver.version_number}
                            </span>{' '}
                            <span className="text-[var(--text-secondary)]">{ver.label}</span>
                            <span className="ml-2 text-[var(--text-tertiary)]">
                              {ver.effective_from} → {ver.effective_until || 'present'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span>
                              Comp:{' '}
                              <strong>
                                {vm.resolvedCount > 0 ? `${vm.metrics.completionRatePct}%` : '—'}
                              </strong>
                            </span>
                            <span>
                              Punc:{' '}
                              <strong className="text-[var(--sage)]">
                                {vm.metrics.completedCount > 0
                                  ? `${vm.metrics.punctualityRatePct}%`
                                  : '—'}
                              </strong>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </PerspectiveCard>
            );
          })}
        </div>
      )}

      {/* Routine Performance Comparison */}
      {(routineVersions.length >= 2 || routines.length >= 2) && (
        <section aria-labelledby="routine-compare-heading" className="orael-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <h2 id="routine-compare-heading" className="text-sm font-semibold text-[var(--text-primary)]">
                Routine Performance Comparison
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Compare historical routine versions or separate routines using recorded outcomes.
              </p>
            </div>
            <div className="orael-glass-pill flex rounded-xl p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setCompareMode('versions');
                  setCompareLeftId('');
                  setCompareRightId('');
                }}
                className={`relative rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  compareMode === 'versions'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {compareMode === 'versions' && (
                  <motion.span
                    layoutId="routines-compare-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="orael-glass absolute inset-0 rounded-lg"
                  />
                )}
                <span className="relative z-10">Compare Versions</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareMode('routines');
                  setCompareLeftId('');
                  setCompareRightId('');
                }}
                className={`relative rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  compareMode === 'routines'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {compareMode === 'routines' && (
                  <motion.span
                    layoutId="routines-compare-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="orael-glass absolute inset-0 rounded-lg"
                  />
                )}
                <span className="relative z-10">Compare Routines</span>
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cmp-a" className="mb-1 block text-xs font-medium">
                Baseline (A)
              </label>
              <select
                id="cmp-a"
                value={resolvedLeftId}
                onChange={(e) => setCompareLeftId(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              >
                {compareMode === 'versions'
                  ? routineVersions.map((v) => {
                      const r = routines.find((rt) => rt.id === v.routine_id);
                      return (
                        <option key={v.id} value={v.id}>
                          {r?.title} · v{v.version_number} ({v.label})
                        </option>
                      );
                    })
                  : routines.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
              </select>
            </div>
            <div>
              <label htmlFor="cmp-b" className="mb-1 block text-xs font-medium">
                Comparison (B)
              </label>
              <select
                id="cmp-b"
                value={resolvedRightId}
                onChange={(e) => setCompareRightId(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              >
                {compareMode === 'versions'
                  ? routineVersions.map((v) => {
                      const r = routines.find((rt) => rt.id === v.routine_id);
                      return (
                        <option key={v.id} value={v.id}>
                          {r?.title} · v{v.version_number} ({v.label})
                        </option>
                      );
                    })
                  : routines.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
              </select>
            </div>
          </div>

          {comparisonResult && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[comparisonResult.evalA, comparisonResult.evalB].map((entry, idx) => (
                  <div key={entry.id} className="orael-surface-subtle p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {idx === 0 ? 'A' : 'B'}: {entry.label}
                      </span>
                      <span className="text-[11px] text-[var(--text-tertiary)]">
                        {entry.resolvedCount} resolved
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {entry.sublabel}
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-[var(--text-secondary)]">Completion</span>
                        <p className="font-semibold tabular-nums">
                          {entry.metrics.completionRatePct}%
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--text-secondary)]">Punctuality</span>
                        <p className="font-semibold tabular-nums text-[var(--sage)]">
                          {entry.metrics.punctualityRatePct}%
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--text-secondary)]">Avg delay</span>
                        <p className="font-semibold tabular-nums">
                          {entry.metrics.averageDelayMinutes !== null
                            ? `${entry.metrics.averageDelayMinutes}m`
                            : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="orael-glass rounded-xl px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
                  Evidence-Based Insights
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-[var(--text-primary)]">
                  {comparisonResult.insights.map((line, i) => (
                    <li key={i}>• {line}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Edit / Create New Routine Version Modal */}
      <RoutineModal
        open={Boolean(editingPair)}
        onClose={() => setEditingPair(null)}
        editingRoutine={editingPair?.routine}
        currentVersion={editingPair?.version}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete routine?"
        description="This permanently removes the routine and its versions."
        confirmLabel="Delete routine"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) void deleteRoutine(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
