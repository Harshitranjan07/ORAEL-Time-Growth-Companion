import type {
  Goal,
  GoalMilestone,
  PunctualityStatus,
  Routine,
  RoutineVersion,
  TaskOccurrence,
} from '../types/domain.ts';
import { addDays, comparePlainDates, getIsoWeekday, todayPlainDate } from './temporal.ts';

export function evaluatePunctuality(
  scheduledStartISO: string,
  actualCompletedAtISO: string,
  gracePeriodMinutes: number
): { punctuality_status: PunctualityStatus; delay_minutes: number } {
  const scheduledMs = new Date(scheduledStartISO).getTime();
  const actualMs = new Date(actualCompletedAtISO).getTime();
  const delayMinutes = Math.round((actualMs - scheduledMs) / 60000);

  if (delayMinutes < -5) {
    return { punctuality_status: 'early', delay_minutes: delayMinutes };
  }
  if (delayMinutes <= gracePeriodMinutes) {
    return { punctuality_status: 'on_time', delay_minutes: delayMinutes };
  }
  return { punctuality_status: 'late', delay_minutes: delayMinutes };
}

export function getEffectiveOccurrenceStatus(
  occ: TaskOccurrence,
  nowMs: number = Date.now(),
  overdueGraceMinutes: number = 15
): TaskOccurrence['status'] {
  if (
    occ.status === 'completed' ||
    occ.status === 'skipped' ||
    occ.status === 'rescheduled' ||
    occ.status === 'missed'
  ) {
    return occ.status;
  }

  const endMs = new Date(occ.scheduled_end).getTime();
  if (nowMs > endMs + overdueGraceMinutes * 60000) {
    return 'missed';
  }

  return occ.status;
}

export interface GoalProgressSummary {
  goalId: string;
  milestoneProgressPct: number;
  taskProgressPct: number;
  overallProgressPct: number;
  completedMilestones: number;
  totalMilestones: number;
  completedTasks: number;
  totalResolvedAndPlannedTasks: number;
  scheduledMinutes: number;
  investedMinutes: number;
  breakdownLabel: string;
}

export function computeGoalProgress(
  goal: Goal,
  milestones: GoalMilestone[],
  occurrences: TaskOccurrence[],
  routineGoalMap: Map<string, string | null>
): GoalProgressSummary {
  const goalMilestones = milestones.filter((m) => m.goal_id === goal.id);
  const completedMilestones = goalMilestones.filter((m) => m.is_completed).length;
  const totalMilestones = goalMilestones.length;
  const milestoneProgressPct =
    totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0;

  const linkedOccurrences = occurrences.filter((occ) => {
    if (occ.status === 'rescheduled') return false;
    if (occ.goal_id === goal.id) return true;
    if (occ.routine_id && routineGoalMap.get(occ.routine_id) === goal.id) return true;
    return false;
  });

  const completedTasks = linkedOccurrences.filter((o) => o.status === 'completed').length;
  const totalTasks = linkedOccurrences.length;
  const taskProgressPct =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  let scheduledMinutes = 0;
  let investedMinutes = 0;
  for (const occ of linkedOccurrences) {
    const mins = Math.max(
      0,
      Math.round(
        (new Date(occ.scheduled_end).getTime() - new Date(occ.scheduled_start).getTime()) / 60000
      )
    );
    scheduledMinutes += mins;
    if (occ.status === 'completed') investedMinutes += mins;
  }

  let overallProgressPct = 0;
  let breakdownLabel = 'No milestones or scheduled sessions linked yet';
  if (totalMilestones > 0 && totalTasks > 0) {
    overallProgressPct = Math.round(milestoneProgressPct * 0.5 + taskProgressPct * 0.5);
    breakdownLabel = `50% milestones (${completedMilestones}/${totalMilestones}) + 50% sessions (${completedTasks}/${totalTasks})`;
  } else if (totalMilestones > 0) {
    overallProgressPct = milestoneProgressPct;
    breakdownLabel = `Based on ${completedMilestones}/${totalMilestones} completed milestones`;
  } else if (totalTasks > 0) {
    overallProgressPct = taskProgressPct;
    breakdownLabel = `Based on ${completedTasks}/${totalTasks} completed sessions`;
  }

  return {
    goalId: goal.id,
    milestoneProgressPct,
    taskProgressPct,
    overallProgressPct,
    completedMilestones,
    totalMilestones,
    completedTasks,
    totalResolvedAndPlannedTasks: totalTasks,
    scheduledMinutes,
    investedMinutes,
    breakdownLabel,
  };
}

export interface CoreMetrics {
  scheduledCount: number;
  completedCount: number;
  onTimeCount: number;
  lateCount: number;
  skippedCount: number;
  missedCount: number;
  rescheduledCount: number;
  upcomingCount: number;
  completionRatePct: number;
  punctualityRatePct: number;
  plannedMinutes: number;
  completedMinutes: number;
  averageDelayMinutes: number | null;
}

export function calculateCoreMetrics(
  occurrences: TaskOccurrence[],
  nowMs: number = Date.now()
): CoreMetrics {
  let completedCount = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let skippedCount = 0;
  let missedCount = 0;
  let rescheduledCount = 0;
  let upcomingCount = 0;
  let plannedMinutes = 0;
  let completedMinutes = 0;
  let delaySum = 0;
  let delaySamples = 0;

  for (const occ of occurrences) {
    const status = getEffectiveOccurrenceStatus(occ, nowMs);
    const mins = Math.max(
      0,
      Math.round(
        (new Date(occ.scheduled_end).getTime() - new Date(occ.scheduled_start).getTime()) / 60000
      )
    );

    if (status === 'rescheduled') {
      rescheduledCount += 1;
      continue;
    }

    plannedMinutes += mins;

    if (status === 'completed') {
      completedCount += 1;
      completedMinutes += mins;
      if (occ.punctuality_status === 'late') {
        lateCount += 1;
      } else {
        onTimeCount += 1;
      }
      if (typeof occ.delay_minutes === 'number') {
        delaySum += Math.max(0, occ.delay_minutes);
        delaySamples += 1;
      }
    } else if (status === 'skipped') {
      skippedCount += 1;
    } else if (status === 'missed') {
      missedCount += 1;
    } else {
      upcomingCount += 1;
    }
  }

  const actionableTotal = completedCount + missedCount + skippedCount + upcomingCount;
  const resolvedTotal = completedCount + missedCount + skippedCount;

  const completionDenominator = resolvedTotal > 0 ? resolvedTotal : actionableTotal;
  const completionRatePct =
    completionDenominator > 0 ? Math.round((completedCount / completionDenominator) * 100) : 0;

  const punctualityRatePct =
    completedCount > 0 ? Math.round((onTimeCount / completedCount) * 100) : 0;

  return {
    scheduledCount: actionableTotal,
    completedCount,
    onTimeCount,
    lateCount,
    skippedCount,
    missedCount,
    rescheduledCount,
    upcomingCount,
    completionRatePct,
    punctualityRatePct,
    plannedMinutes,
    completedMinutes,
    averageDelayMinutes: delaySamples > 0 ? Math.round(delaySum / delaySamples) : null,
  };
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  scheduled: number;
  completed: number;
  missed: number;
  skipped: number;
  completionRatePct: number;
  punctualityRatePct: number;
}

export interface TimeSlotPerformance {
  slot: string;
  label: string;
  totalResolved: number;
  completed: number;
  missed: number;
  late: number;
  completionRatePct: number;
  avgDelayMinutes: number;
}

export interface AnalyticsBundle {
  hasRealData: boolean;
  isShowingSamplePreview: boolean;
  sampleCount: number;
  realCount: number;
  todayMetrics: CoreMetrics;
  weeklyMetrics: CoreMetrics;
  monthlyMetrics: CoreMetrics;
  previousMonthMetrics: CoreMetrics;
  weeklySeries: DailySeriesPoint[];
  monthlyHeatmap: DailySeriesPoint[];
  timeSlots: TimeSlotPerformance[];
  weekdayVsWeekend: {
    weekdayCompletionPct: number;
    weekdayCount: number;
    weekendCompletionPct: number;
    weekendCount: number;
  };
  categoryDistribution: Array<{
    category: string;
    minutes: number;
    completedCount: number;
  }>;
  insights: string[];
}

export function buildAnalyticsBundle(
  allOccurrences: TaskOccurrence[],
  timezone: string,
  mode: 'real' | 'sample' | 'auto' = 'auto',
  nowMs: number = Date.now()
): AnalyticsBundle {
  const realOccurrences = allOccurrences.filter((o) => !o.is_sample);
  const sampleOccurrences = allOccurrences.filter((o) => o.is_sample);

  const hasRealData = realOccurrences.length > 0;
  const useSample =
    mode === 'sample' ? true : mode === 'real' ? false : !hasRealData && sampleOccurrences.length > 0;

  const dataset = useSample ? sampleOccurrences : realOccurrences;
  const today = todayPlainDate(timezone);
  const weekStart = addDays(today, -6);
  const monthStart = addDays(today, -29);
  const prevMonthStart = addDays(today, -59);
  const prevMonthEnd = addDays(today, -30);

  const filterRange = (start: string, end: string) =>
    dataset.filter(
      (o) =>
        comparePlainDates(o.occurrence_date, start) >= 0 &&
        comparePlainDates(o.occurrence_date, end) <= 0
    );

  const todayOccs = filterRange(today, today);
  const weekOccs = filterRange(weekStart, today);
  const monthOccs = filterRange(monthStart, today);
  const prevMonthOccs = filterRange(prevMonthStart, prevMonthEnd);

  const buildSeries = (start: string, daysCount: number): DailySeriesPoint[] => {
    const out: DailySeriesPoint[] = [];
    for (let i = 0; i < daysCount; i += 1) {
      const date = addDays(start, i);
      const dayOccs = dataset.filter((o) => o.occurrence_date === date);
      const m = calculateCoreMetrics(dayOccs, nowMs);
      out.push({
        date,
        label: date.slice(5),
        scheduled: m.scheduledCount,
        completed: m.completedCount,
        missed: m.missedCount,
        skipped: m.skippedCount,
        completionRatePct: m.completionRatePct,
        punctualityRatePct: m.punctualityRatePct,
      });
    }
    return out;
  };

  // Time-of-day buckets across last 30 days
  const buckets = [
    { slot: 'morning', label: 'Morning (05:00–12:00)', minH: 5, maxH: 12 },
    { slot: 'afternoon', label: 'Afternoon (12:00–17:00)', minH: 12, maxH: 17 },
    { slot: 'evening', label: 'Evening (17:00–21:00)', minH: 17, maxH: 21 },
    { slot: 'night', label: 'Night (21:00–05:00)', minH: 21, maxH: 29 },
  ];

  const timeSlots: TimeSlotPerformance[] = buckets.map((b) => {
    const bucketOccs = monthOccs.filter((o) => {
      if (o.status === 'rescheduled') return false;
      const hour = Number(o.start_time.split(':')[0] ?? 0);
      const normH = hour < 5 ? hour + 24 : hour;
      return normH >= b.minH && normH < b.maxH;
    });
    const resolved = bucketOccs.filter((o) => {
      const s = getEffectiveOccurrenceStatus(o, nowMs);
      return s === 'completed' || s === 'missed' || s === 'skipped';
    });
    const m = calculateCoreMetrics(resolved, nowMs);
    return {
      slot: b.slot,
      label: b.label,
      totalResolved: resolved.length,
      completed: m.completedCount,
      missed: m.missedCount,
      late: m.lateCount,
      completionRatePct: m.completionRatePct,
      avgDelayMinutes: m.averageDelayMinutes ?? 0,
    };
  });

  const resolvedMonth = monthOccs.filter((o) => {
    const s = getEffectiveOccurrenceStatus(o, nowMs);
    return s === 'completed' || s === 'missed' || s === 'skipped';
  });

  const weekdayOccs = resolvedMonth.filter((o) => getIsoWeekday(o.occurrence_date) <= 5);
  const weekendOccs = resolvedMonth.filter((o) => getIsoWeekday(o.occurrence_date) >= 6);
  const weekdayM = calculateCoreMetrics(weekdayOccs, nowMs);
  const weekendM = calculateCoreMetrics(weekendOccs, nowMs);

  // Category distribution for completed sessions in the last 30 days
  const catMap = new Map<string, { minutes: number; completedCount: number }>();
  for (const occ of monthOccs) {
    if (occ.status !== 'completed') continue;
    const mins = Math.max(
      0,
      Math.round(
        (new Date(occ.scheduled_end).getTime() - new Date(occ.scheduled_start).getTime()) / 60000
      )
    );
    const curr = catMap.get(occ.category) ?? { minutes: 0, completedCount: 0 };
    curr.minutes += mins;
    curr.completedCount += 1;
    catMap.set(occ.category, curr);
  }
  const categoryDistribution = Array.from(catMap.entries())
    .map(([category, val]) => ({ category, ...val }))
    .sort((a, b) => b.minutes - a.minutes);

  // Generate strict evidence-backed insights ONLY when sample size >= 5
  const insights: string[] = [];
  const morning = timeSlots.find((t) => t.slot === 'morning');
  const evening = timeSlots.find((t) => t.slot === 'evening');
  if (morning && evening && morning.totalResolved >= 5 && evening.totalResolved >= 5) {
    if (morning.completionRatePct - evening.completionRatePct >= 10) {
      insights.push(
        `Your morning sessions have a ${morning.completionRatePct}% completion rate (${morning.completed}/${morning.totalResolved}) vs ${evening.completionRatePct}% in the evening.`
      );
    } else if (evening.completionRatePct - morning.completionRatePct >= 10) {
      insights.push(
        `Your evening sessions have a ${evening.completionRatePct}% completion rate (${evening.completed}/${evening.totalResolved}) vs ${morning.completionRatePct}% in the morning.`
      );
    }
    if (evening.late >= 3 && evening.avgDelayMinutes > morning.avgDelayMinutes + 3) {
      insights.push(
        `Your evening schedule shows more delays, averaging +${evening.avgDelayMinutes} min when late.`
      );
    }
  }

  if (weekdayOccs.length >= 5 && weekendOccs.length >= 4) {
    if (weekdayM.completionRatePct - weekendM.completionRatePct >= 10) {
      insights.push(
        `You are most consistent on weekdays (${weekdayM.completionRatePct}% across ${weekdayOccs.length} sessions) compared to weekends (${weekendM.completionRatePct}% across ${weekendOccs.length}).`
      );
    }
  }

  const mostMissedSlot = [...timeSlots]
    .filter((s) => s.totalResolved >= 5 && s.missed >= 2)
    .sort((a, b) => b.missed / b.totalResolved - a.missed / a.totalResolved)[0];
  if (mostMissedSlot) {
    insights.push(
      `Most missed activities occur during ${mostMissedSlot.label.toLowerCase()} (${mostMissedSlot.missed} missed of ${mostMissedSlot.totalResolved}).`
    );
  }

  return {
    hasRealData,
    isShowingSamplePreview: useSample,
    sampleCount: sampleOccurrences.length,
    realCount: realOccurrences.length,
    todayMetrics: calculateCoreMetrics(todayOccs, nowMs),
    weeklyMetrics: calculateCoreMetrics(weekOccs, nowMs),
    monthlyMetrics: calculateCoreMetrics(monthOccs, nowMs),
    previousMonthMetrics: calculateCoreMetrics(prevMonthOccs, nowMs),
    weeklySeries: buildSeries(weekStart, 7),
    monthlyHeatmap: buildSeries(monthStart, 30),
    timeSlots,
    weekdayVsWeekend: {
      weekdayCompletionPct: weekdayM.completionRatePct,
      weekdayCount: weekdayOccs.length,
      weekendCompletionPct: weekendM.completionRatePct,
      weekendCount: weekendOccs.length,
    },
    categoryDistribution,
    insights,
  };
}

export interface RoutineComparisonEntry {
  id: string;
  label: string;
  sublabel: string;
  metrics: CoreMetrics;
  resolvedCount: number;
}

export function evaluateRoutineVersionMetrics(
  version: RoutineVersion,
  routine: Routine | undefined,
  occurrences: TaskOccurrence[],
  nowMs: number = Date.now()
): RoutineComparisonEntry {
  const versionOccs = occurrences.filter((o) => o.routine_version_id === version.id);
  const metrics = calculateCoreMetrics(versionOccs, nowMs);
  return {
    id: version.id,
    label: `${routine?.title ?? 'Routine'} · v${version.version_number}`,
    sublabel: version.label || `Effective from ${version.effective_from}`,
    metrics,
    resolvedCount: metrics.completedCount + metrics.missedCount + metrics.skippedCount,
  };
}

export function evaluateRoutineOverallMetrics(
  routine: Routine,
  occurrences: TaskOccurrence[],
  nowMs: number = Date.now()
): RoutineComparisonEntry {
  const routineOccs = occurrences.filter((o) => o.routine_id === routine.id);
  const metrics = calculateCoreMetrics(routineOccs, nowMs);
  return {
    id: routine.id,
    label: routine.title,
    sublabel: `${routine.category} · ${routine.status}`,
    metrics,
    resolvedCount: metrics.completedCount + metrics.missedCount + metrics.skippedCount,
  };
}

export function generateComparisonInsights(
  a: RoutineComparisonEntry,
  b: RoutineComparisonEntry
): string[] {
  const insights: string[] = [];
  if (a.resolvedCount < 3 || b.resolvedCount < 3) {
    insights.push(
      `Insufficient resolved history for full comparison (${a.label}: ${a.resolvedCount} resolved, ${b.label}: ${b.resolvedCount} resolved — at least 3 each needed).`
    );
    return insights;
  }

  const compDiff = b.metrics.completionRatePct - a.metrics.completionRatePct;
  const puncDiff = b.metrics.punctualityRatePct - a.metrics.punctualityRatePct;

  if (Math.abs(compDiff) >= 5) {
    const winner = compDiff > 0 ? b : a;
    insights.push(
      `${winner.label} achieved a +${Math.abs(compDiff)}% higher completion rate (${winner.metrics.completionRatePct}% vs ${compDiff > 0 ? a.metrics.completionRatePct : b.metrics.completionRatePct}%).`
    );
  } else {
    insights.push(`Both schedules show comparable completion consistency (${a.metrics.completionRatePct}% vs ${b.metrics.completionRatePct}%).`);
  }

  if (Math.abs(puncDiff) >= 5 && a.metrics.completedCount >= 3 && b.metrics.completedCount >= 3) {
    const winner = puncDiff > 0 ? b : a;
    insights.push(
      `${winner.label} improved punctuality by +${Math.abs(puncDiff)}% (${winner.metrics.punctualityRatePct}% on-time).`
    );
  }

  return insights;
}
