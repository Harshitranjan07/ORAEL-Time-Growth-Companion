import { describe, it, expect } from 'vitest';
import {
  buildOccurrenceTimestamps,
  hasDstTransitionConflict,
  getWeekDates,
} from '../temporal.ts';
import {
  generateOccurrencesForTask,
  resolveRecurrenceEndDate,
} from '../recurrence.ts';
import {
  buildAnalyticsBundle,
  computeGoalProgress,
  evaluatePunctuality,
  evaluateRoutineVersionMetrics,
  generateComparisonInsights,
} from '../analytics.ts';
import {
  findConflictingOccurrences,
  layoutDayOccurrences,
} from '../conflicts.ts';
import { buildSampleDataset } from '../sampleData.ts';
import type {
  Goal,
  GoalMilestone,
  Routine,
  RoutineVersion,
  TaskDefinition,
  TaskOccurrence,
} from '../../types/domain.ts';

describe('Temporal & DST handling', () => {
  it('detects spring-forward DST gap in America/New_York', () => {
    // 2025-03-09 02:30 was skipped in America/New_York
    expect(hasDstTransitionConflict('2025-03-09', '02:30', 'America/New_York')).toBe(true);
    expect(hasDstTransitionConflict('2025-03-09', '10:30', 'America/New_York')).toBe(false);
  });

  it('builds valid ISO timestamps even on DST transition days', () => {
    const res = buildOccurrenceTimestamps('2025-03-09', '02:30', '03:30', 'America/New_York');
    expect(res.dst_adjusted).toBe(true);
    expect(new Date(res.scheduled_end).getTime()).toBeGreaterThan(
      new Date(res.scheduled_start).getTime()
    );
  });

  it('computes week dates respecting weekStart preference', () => {
    const monWeek = getWeekDates('2026-11-30', 1); // Monday 2026-11-30
    expect(monWeek[0]).toBe('2026-11-30');
    expect(monWeek[6]).toBe('2026-12-06');

    const sunWeek = getWeekDates('2026-11-30', 0);
    expect(sunWeek[0]).toBe('2026-11-29');
    expect(sunWeek[6]).toBe('2026-12-05');
  });
});

describe('Recurrence Engine', () => {
  const baseTask: TaskDefinition = {
    id: 'task-1',
    user_id: 'user-1',
    goal_id: null,
    routine_id: null,
    routine_version_id: null,
    title: 'Learn React',
    description: '',
    notes: '',
    category: 'Study',
    priority: 'high',
    start_date: '2026-12-01',
    end_date: null,
    start_time: '19:00',
    end_time: '20:00',
    duration_minutes: 60,
    timezone: 'Asia/Kolkata',
    deadline: null,
    reminder_minutes: 10,
    is_recurring: true,
    recurrence_rule: {
      frequency: 'daily',
      interval: 1,
      durationType: 'for_days',
      durationCount: 3,
    },
    is_active: true,
    is_sample: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
  };

  it('schedules a 3-day daily routine for exactly 3 days and stops afterward', () => {
    const endDate = resolveRecurrenceEndDate(baseTask.start_date, baseTask.recurrence_rule);
    expect(endDate).toBe('2026-12-03');

    const occs = generateOccurrencesForTask(baseTask, '2026-12-01', '2026-12-15', []);
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
  });

  it('clamps monthly recurrence cleanly on shorter months like February', () => {
    const monthlyTask: TaskDefinition = {
      ...baseTask,
      start_date: '2026-01-31',
      recurrence_rule: {
        frequency: 'monthly',
        interval: 1,
        monthDay: 31,
        durationType: 'for_months',
        durationCount: 3,
      },
    };
    const occs = generateOccurrencesForTask(monthlyTask, '2026-01-01', '2026-05-01', []);
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });

  it('never generates duplicate occurrences when generation_key already exists', () => {
    const firstBatch = generateOccurrencesForTask(baseTask, '2026-12-01', '2026-12-05', []);
    expect(firstBatch).toHaveLength(3);

    const secondBatch = generateOccurrencesForTask(
      baseTask,
      '2026-12-01',
      '2026-12-05',
      firstBatch.map((d) => ({
        task_id: d.task_id,
        occurrence_date: d.occurrence_date,
        generation_key: d.generation_key,
        routine_version_id: d.routine_version_id,
      }))
    );
    expect(secondBatch).toHaveLength(0);
  });

  it('supports selected weekdays across multi-week durations', () => {
    const mwTask: TaskDefinition = {
      ...baseTask,
      start_date: '2026-11-30', // Monday
      recurrence_rule: {
        frequency: 'selected_weekdays',
        interval: 1,
        weekdays: [1, 3, 5], // Mon, Wed, Fri
        durationType: 'for_weeks',
        durationCount: 2,
      },
    };
    const occs = generateOccurrencesForTask(mwTask, '2026-11-30', '2026-12-30', []);
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      '2026-11-30',
      '2026-12-02',
      '2026-12-04',
      '2026-12-07',
      '2026-12-09',
      '2026-12-11',
    ]);
  });
});

describe('Punctuality, Analytics & Sample Separation', () => {
  it('computes punctuality respecting grace period', () => {
    const scheduled = '2026-11-30T13:30:00.000Z'; // 19:00 IST
    // 19:05 IST (+5 min) within 5-min grace period -> on_time
    expect(evaluatePunctuality(scheduled, '2026-11-30T13:35:00.000Z', 5)).toEqual({
      punctuality_status: 'on_time',
      delay_minutes: 5,
    });
    // 19:08 IST (+8 min) -> late
    expect(evaluatePunctuality(scheduled, '2026-11-30T13:38:00.000Z', 5)).toEqual({
      punctuality_status: 'late',
      delay_minutes: 8,
    });
    // 18:50 IST (-10 min) -> early
    expect(evaluatePunctuality(scheduled, '2026-11-30T13:20:00.000Z', 5)).toEqual({
      punctuality_status: 'early',
      delay_minutes: -10,
    });
  });

  it('does not treat rescheduled tasks as missed and isolates sample analytics from real user metrics', () => {
    const sample = buildSampleDataset('u-1', 'UTC', 5);
    const bundleAuto = buildAnalyticsBundle(sample.occurrences, 'UTC', 'auto');
    expect(bundleAuto.hasRealData).toBe(false);
    expect(bundleAuto.isShowingSamplePreview).toBe(true);

    // Add 1 real occurrence that was rescheduled and 1 completed
    const realOccs: TaskOccurrence[] = [
      {
        ...sample.occurrences[0],
        id: 'real-1',
        is_sample: false,
        status: 'rescheduled',
        punctuality_status: 'none',
        delay_minutes: null,
      },
      {
        ...sample.occurrences[0],
        id: 'real-2',
        is_sample: false,
        status: 'completed',
        punctuality_status: 'on_time',
        delay_minutes: 2,
      },
    ];

    const bundleReal = buildAnalyticsBundle([...sample.occurrences, ...realOccs], 'UTC', 'real');
    expect(bundleReal.hasRealData).toBe(true);
    expect(bundleReal.isShowingSamplePreview).toBe(false);
    expect(bundleReal.monthlyMetrics.completedCount).toBe(1);
    expect(bundleReal.monthlyMetrics.rescheduledCount).toBe(1);
    expect(bundleReal.monthlyMetrics.missedCount).toBe(0);
    expect(bundleReal.monthlyMetrics.completionRatePct).toBe(100);
  });

  it('compares two routine versions accurately and guards against low sample sizes', () => {
    const sample = buildSampleDataset('u-1', 'UTC', 5);
    const morningRoutine = sample.routines[0] as Routine;
    const v1 = sample.routineVersions[0] as RoutineVersion;
    const v2 = sample.routineVersions[1] as RoutineVersion;

    const evalV1 = evaluateRoutineVersionMetrics(v1, morningRoutine, sample.occurrences);
    const evalV2 = evaluateRoutineVersionMetrics(v2, morningRoutine, sample.occurrences);
    expect(evalV1.resolvedCount).toBeGreaterThan(0);
    expect(evalV2.resolvedCount).toBeGreaterThan(0);

    const insights = generateComparisonInsights(evalV1, evalV2);
    expect(insights.length).toBeGreaterThan(0);
  });

  it('computes meaningful goal progress from real milestones and linked occurrences', () => {
    const goal: Goal = {
      id: 'g1',
      user_id: 'u1',
      title: 'Full Stack',
      description: '',
      category: 'Career',
      start_date: '2026-11-01',
      target_date: '2026-12-31',
      priority: 'high',
      status: 'active',
      is_sample: false,
      completed_at: null,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    };
    const milestones: GoalMilestone[] = [
      {
        id: 'm1',
        goal_id: 'g1',
        user_id: 'u1',
        title: 'Schema',
        description: '',
        target_date: null,
        position: 0,
        is_completed: true,
        completed_at: '2026-11-10T00:00:00Z',
        is_sample: false,
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-10T00:00:00Z',
      },
      {
        id: 'm2',
        goal_id: 'g1',
        user_id: 'u1',
        title: 'Deploy',
        description: '',
        target_date: null,
        position: 1,
        is_completed: false,
        completed_at: null,
        is_sample: false,
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-01T00:00:00Z',
      },
    ];
    const progress = computeGoalProgress(goal, milestones, [], new Map());
    expect(progress.milestoneProgressPct).toBe(50);
    expect(progress.overallProgressPct).toBe(50);
  });
});

describe('Conflict Detection & Overlap Layout', () => {
  it('detects overlapping events while ignoring skipped/rescheduled ones', () => {
    const sample = buildSampleDataset('u1', 'UTC', 5);
    const base = sample.occurrences[0];
    const occA: TaskOccurrence = {
      ...base,
      id: 'a',
      start_time: '09:00',
      end_time: '10:30',
      scheduled_start: '2026-12-01T09:00:00Z',
      scheduled_end: '2026-12-01T10:30:00Z',
      status: 'upcoming',
    };
    const occB: TaskOccurrence = {
      ...base,
      id: 'b',
      start_time: '10:00',
      end_time: '11:00',
      scheduled_start: '2026-12-01T10:00:00Z',
      scheduled_end: '2026-12-01T11:00:00Z',
      status: 'skipped',
    };
    const conflicts = findConflictingOccurrences(
      '2026-12-01T09:30:00Z',
      '2026-12-01T10:15:00Z',
      [occA, occB]
    );
    expect(conflicts.map((c) => c.id)).toEqual(['a']);

    const layout = layoutDayOccurrences([occA, { ...occB, status: 'upcoming' }]);
    expect(layout).toHaveLength(2);
    expect(layout[0].totalColumns).toBe(2);
    expect(layout[0].column).not.toBe(layout[1].column);
  });
});
