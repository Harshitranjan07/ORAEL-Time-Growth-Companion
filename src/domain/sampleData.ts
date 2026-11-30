import type {
  Goal,
  GoalMilestone,
  OraelNotification,
  Routine,
  RoutineVersion,
  TaskDefinition,
  TaskOccurrence,
} from '../types/domain.ts';
import { addDays, buildOccurrenceTimestamps, todayPlainDate } from './temporal.ts';
import { doesDateMatchRecurrence } from './recurrence.ts';
import { evaluatePunctuality } from './analytics.ts';

export interface SampleDataset {
  goals: Goal[];
  milestones: GoalMilestone[];
  routines: Routine[];
  routineVersions: RoutineVersion[];
  tasks: TaskDefinition[];
  occurrences: TaskOccurrence[];
  notifications: OraelNotification[];
}

function makeUuid(prefix: number, index: number): string {
  const p = String(prefix).padStart(4, '0');
  const i = String(index).padStart(12, '0');
  return `00000000-0000-4000-${p}-${i}`;
}

export function buildSampleDataset(
  userId: string,
  timezone: string,
  gracePeriodMinutes = 5
): SampleDataset {
  const today = todayPlainDate(timezone);
  const nowIso = new Date().toISOString();

  // Goals
  const goalFullStackId = makeUuid(1001, 1);
  const goalWorkoutId = makeUuid(1001, 2);
  const goalReadingId = makeUuid(1001, 3);

  const goals: Goal[] = [
    {
      id: goalFullStackId,
      user_id: userId,
      title: 'Become a Full Stack Developer',
      description: 'Master TypeScript, React architecture, relational databases, and production deployments.',
      category: 'Career & Engineering',
      start_date: addDays(today, -21),
      target_date: addDays(today, 90),
      priority: 'high',
      status: 'active',
      is_sample: true,
      completed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: goalWorkoutId,
      user_id: userId,
      title: 'Maintain a Consistent Workout Routine',
      description: 'Four intentional strength and mobility sessions every week.',
      category: 'Health',
      start_date: addDays(today, -21),
      target_date: addDays(today, 60),
      priority: 'medium',
      status: 'active',
      is_sample: true,
      completed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: goalReadingId,
      user_id: userId,
      title: 'Read 12 Books This Year',
      description: '30 minutes of deliberate reading before sleep.',
      category: 'Personal Growth',
      start_date: addDays(today, -21),
      target_date: addDays(today, 180),
      priority: 'low',
      status: 'active',
      is_sample: true,
      completed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const milestones: GoalMilestone[] = [
    {
      id: makeUuid(1002, 1),
      goal_id: goalFullStackId,
      user_id: userId,
      title: 'TypeScript & React State Patterns',
      description: 'Build 3 custom hooks and strict typed domain models.',
      target_date: addDays(today, -10),
      position: 0,
      is_completed: true,
      completed_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: makeUuid(1002, 2),
      goal_id: goalFullStackId,
      user_id: userId,
      title: 'PostgreSQL Schema & Row Level Security',
      description: 'Design normalized tables, indexes, and RLS policies.',
      target_date: addDays(today, -2),
      position: 1,
      is_completed: true,
      completed_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: makeUuid(1002, 3),
      goal_id: goalFullStackId,
      user_id: userId,
      title: 'Deploy Production SaaS Application',
      description: 'End-to-end tests, CI pipeline, and push notifications.',
      target_date: addDays(today, 18),
      position: 2,
      is_completed: false,
      completed_at: null,
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: makeUuid(1002, 4),
      goal_id: goalWorkoutId,
      user_id: userId,
      title: 'Complete 3 Consecutive Weeks of 4x Training',
      description: 'Track strength progressions without missing consecutive days.',
      target_date: addDays(today, 7),
      position: 0,
      is_completed: true,
      completed_at: new Date(Date.now() - 3 * 86400_000).toISOString(),
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: makeUuid(1002, 5),
      goal_id: goalReadingId,
      user_id: userId,
      title: 'Finish 4 Design & Systems Books',
      description: 'Notes captured in personal library.',
      target_date: addDays(today, 30),
      position: 0,
      is_completed: false,
      completed_at: null,
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  // Routines + Versions (including v1 & v2 for Morning Anchor so routine comparison works out of the box!)
  const routineMorningId = makeUuid(1003, 1);
  const routineStudyId = makeUuid(1003, 2);
  const routineExerciseId = makeUuid(1003, 3);

  const morningV1Id = makeUuid(1004, 1);
  const morningV2Id = makeUuid(1004, 2);
  const studyV1Id = makeUuid(1004, 3);
  const exerciseV1Id = makeUuid(1004, 4);

  const routines: Routine[] = [
    {
      id: routineMorningId,
      user_id: userId,
      goal_id: null,
      title: 'Daily Morning Anchor',
      description: 'Consistent morning start with hydration, breakfast, and focused desk launch.',
      category: 'Routine',
      status: 'active',
      current_version_id: morningV2Id,
      is_sample: true,
      paused_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: routineStudyId,
      user_id: userId,
      goal_id: goalFullStackId,
      title: 'Full Stack Evening Study',
      description: 'Focused React, TypeScript, and systems design study block.',
      category: 'Study',
      status: 'active',
      current_version_id: studyV1Id,
      is_sample: true,
      paused_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: routineExerciseId,
      user_id: userId,
      goal_id: goalWorkoutId,
      title: 'Strength & Mobility Training',
      description: 'Evening compound training and mobility sessions.',
      category: 'Health',
      status: 'active',
      current_version_id: exerciseV1Id,
      is_sample: true,
      paused_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const routineVersions: RoutineVersion[] = [
    {
      id: morningV1Id,
      routine_id: routineMorningId,
      user_id: userId,
      version_number: 1,
      label: 'Early Prototype (07:30 start)',
      change_summary: 'Initial schedule starting at 07:30 AM',
      effective_from: addDays(today, -20),
      effective_until: addDays(today, -11),
      schedule_snapshot: [
        {
          title: 'Wake Up & Hydrate',
          description: 'Morning reset without screens',
          category: 'Routine',
          priority: 'medium',
          start_time: '07:30',
          end_time: '08:00',
          reminder_minutes: 0,
          recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'until_date', endDate: addDays(today, -11) },
        },
        {
          title: 'Breakfast',
          description: 'Protein breakfast & coffee',
          category: 'Routine',
          priority: 'low',
          start_time: '08:15',
          end_time: '08:45',
          reminder_minutes: 5,
          recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'until_date', endDate: addDays(today, -11) },
        },
      ],
      is_sample: true,
      created_at: nowIso,
    },
    {
      id: morningV2Id,
      routine_id: routineMorningId,
      user_id: userId,
      version_number: 2,
      label: 'Refined 07:00 Anchor',
      change_summary: 'Shifted earlier to 07:00 AM for calmer morning margin',
      effective_from: addDays(today, -10),
      effective_until: null,
      schedule_snapshot: [
        {
          title: 'Wake Up & Hydrate',
          description: 'Morning reset without screens',
          category: 'Routine',
          priority: 'medium',
          start_time: '07:00',
          end_time: '07:45',
          reminder_minutes: 0,
          recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
        },
        {
          title: 'Breakfast',
          description: 'Balanced breakfast & daily plan review',
          category: 'Routine',
          priority: 'low',
          start_time: '08:00',
          end_time: '08:45',
          reminder_minutes: 5,
          recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
        },
      ],
      is_sample: true,
      created_at: nowIso,
    },
    {
      id: studyV1Id,
      routine_id: routineStudyId,
      user_id: userId,
      version_number: 1,
      label: 'Daily 7:30 PM Sprint',
      change_summary: 'Evening deep study slot linked to Full Stack goal',
      effective_from: addDays(today, -14),
      effective_until: null,
      schedule_snapshot: [
        {
          title: 'Study React & System Architecture',
          description: 'Build patterns & database labs',
          category: 'Study',
          priority: 'high',
          start_time: '19:30',
          end_time: '20:45',
          reminder_minutes: 10,
          recurrence_rule: { frequency: 'weekdays', interval: 1, durationType: 'indefinite' },
        },
      ],
      is_sample: true,
      created_at: nowIso,
    },
    {
      id: exerciseV1Id,
      routine_id: routineExerciseId,
      user_id: userId,
      version_number: 1,
      label: '4-Day Evening Split',
      change_summary: 'Mon, Wed, Fri, Sat 6:00 PM training',
      effective_from: addDays(today, -14),
      effective_until: null,
      schedule_snapshot: [
        {
          title: 'Exercise — Strength & Mobility',
          description: '45m progressive overload + 15m mobility',
          category: 'Health',
          priority: 'high',
          start_time: '18:00',
          end_time: '19:00',
          reminder_minutes: 15,
          recurrence_rule: {
            frequency: 'selected_weekdays',
            interval: 1,
            weekdays: [1, 3, 5, 6],
            durationType: 'indefinite',
          },
        },
      ],
      is_sample: true,
      created_at: nowIso,
    },
  ];

  // Tasks (Blueprints)
  const taskSpecs: Array<{
    id: string;
    title: string;
    description: string;
    category: TaskDefinition['category'];
    priority: TaskDefinition['priority'];
    start_time: string;
    end_time: string;
    duration_minutes: number;
    goal_id: string | null;
    routine_id: string | null;
    routine_version_id: string | null;
    start_date: string;
    end_date: string | null;
    is_recurring: boolean;
    recurrence_rule: TaskDefinition['recurrence_rule'];
    is_active: boolean;
    reminder_minutes: number | null;
  }> = [
    {
      id: makeUuid(1005, 1),
      title: 'Wake Up & Hydrate',
      description: 'Early morning reset (v1)',
      category: 'Routine',
      priority: 'medium',
      start_time: '07:30',
      end_time: '08:00',
      duration_minutes: 30,
      goal_id: null,
      routine_id: routineMorningId,
      routine_version_id: morningV1Id,
      start_date: addDays(today, -20),
      end_date: addDays(today, -11),
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'until_date', endDate: addDays(today, -11) },
      is_active: false,
      reminder_minutes: 0,
    },
    {
      id: makeUuid(1005, 2),
      title: 'Wake Up & Hydrate',
      description: 'Quiet start, sunlight, and hydration before opening laptop',
      category: 'Routine',
      priority: 'medium',
      start_time: '07:00',
      end_time: '07:45',
      duration_minutes: 45,
      goal_id: null,
      routine_id: routineMorningId,
      routine_version_id: morningV2Id,
      start_date: addDays(today, -10),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 0,
    },
    {
      id: makeUuid(1005, 3),
      title: 'Breakfast & Day Review',
      description: 'Review top 3 priorities over breakfast',
      category: 'Routine',
      priority: 'low',
      start_time: '08:00',
      end_time: '08:45',
      duration_minutes: 45,
      goal_id: null,
      routine_id: routineMorningId,
      routine_version_id: morningV2Id,
      start_date: addDays(today, -10),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 5,
    },
    {
      id: makeUuid(1005, 4),
      title: 'Start Work — Deep Focus Block',
      description: 'Core engineering implementation without Slack/email checks',
      category: 'Deep Work',
      priority: 'high',
      start_time: '09:00',
      end_time: '12:30',
      duration_minutes: 210,
      goal_id: goalFullStackId,
      routine_id: null,
      routine_version_id: null,
      start_date: addDays(today, -14),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'weekdays', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 10,
    },
    {
      id: makeUuid(1005, 5),
      title: 'Lunch & Walk',
      description: 'Step away from desk for midday reset',
      category: 'Personal',
      priority: 'low',
      start_time: '13:00',
      end_time: '13:45',
      duration_minutes: 45,
      goal_id: null,
      routine_id: null,
      routine_version_id: null,
      start_date: addDays(today, -14),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 5,
    },
    {
      id: makeUuid(1005, 6),
      title: 'Continue Work — Reviews & Architecture',
      description: 'PR reviews, backend integration, and documentation',
      category: 'Deep Work',
      priority: 'medium',
      start_time: '14:00',
      end_time: '17:00',
      duration_minutes: 180,
      goal_id: goalFullStackId,
      routine_id: null,
      routine_version_id: null,
      start_date: addDays(today, -14),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'weekdays', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 10,
    },
    {
      id: makeUuid(1005, 7),
      title: 'Exercise — Strength & Mobility',
      description: 'Compound lifts and shoulder/hip mobility',
      category: 'Health',
      priority: 'high',
      start_time: '18:00',
      end_time: '19:00',
      duration_minutes: 60,
      goal_id: goalWorkoutId,
      routine_id: routineExerciseId,
      routine_version_id: exerciseV1Id,
      start_date: addDays(today, -14),
      end_date: null,
      is_recurring: true,
      recurrence_rule: {
        frequency: 'daily',
        interval: 1,
        durationType: 'indefinite',
      },
      is_active: true,
      reminder_minutes: 15,
    },
    {
      id: makeUuid(1005, 8),
      title: 'Study — React & TypeScript Architecture',
      description: 'Dedicated evening learning sprint',
      category: 'Study',
      priority: 'high',
      start_time: '19:30',
      end_time: '20:30',
      duration_minutes: 60,
      goal_id: goalFullStackId,
      routine_id: routineStudyId,
      routine_version_id: studyV1Id,
      start_date: addDays(today, -14),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 10,
    },
    {
      id: makeUuid(1005, 9),
      title: 'Wind Down & Reading',
      description: '30m reading before sleep',
      category: 'Personal',
      priority: 'medium',
      start_time: '22:00',
      end_time: '22:30',
      duration_minutes: 30,
      goal_id: goalReadingId,
      routine_id: null,
      routine_version_id: null,
      start_date: addDays(today, -10),
      end_date: null,
      is_recurring: true,
      recurrence_rule: { frequency: 'daily', interval: 1, durationType: 'indefinite' },
      is_active: true,
      reminder_minutes: 15,
    },
  ];

  const tasks: TaskDefinition[] = taskSpecs.map((spec) => ({
    ...spec,
    user_id: userId,
    notes: '',
    timezone,
    deadline: null,
    is_sample: true,
    created_at: nowIso,
    updated_at: nowIso,
  }));

  // Build deterministic realistic occurrences across [today - 20, today + 14]
  const occurrences: TaskOccurrence[] = [];
  let occCounter = 1;

  const pushOccurrence = (
    task: TaskDefinition,
    dateStr: string,
    status: TaskOccurrence['status'],
    delayOffsetMinutes: number | null
  ) => {
    const { scheduled_start, scheduled_end } = buildOccurrenceTimestamps(
      dateStr,
      task.start_time,
      task.end_time,
      timezone
    );
    let actual_completed_at: string | null = null;
    let punctuality_status: TaskOccurrence['punctuality_status'] = 'none';
    let delay_minutes: number | null = null;

    if (status === 'completed') {
      const startMs = new Date(scheduled_start).getTime();
      const offset = delayOffsetMinutes ?? 0;
      actual_completed_at = new Date(startMs + offset * 60000).toISOString();
      const punc = evaluatePunctuality(scheduled_start, actual_completed_at, gracePeriodMinutes);
      punctuality_status = punc.punctuality_status;
      delay_minutes = punc.delay_minutes;
    }

    occurrences.push({
      id: makeUuid(1006, occCounter++),
      user_id: userId,
      task_id: task.id,
      goal_id: task.goal_id,
      routine_id: task.routine_id,
      routine_version_id: task.routine_version_id,
      title: task.title,
      description: task.description,
      notes: task.notes,
      category: task.category,
      priority: task.priority,
      occurrence_date: dateStr,
      start_time: task.start_time,
      end_time: task.end_time,
      scheduled_start,
      scheduled_end,
      original_scheduled_start: scheduled_start,
      actual_completed_at,
      status,
      punctuality_status,
      delay_minutes,
      reminder_minutes: task.reminder_minutes,
      reminder_sent_at: null,
      is_override: false,
      rescheduled_from_id: null,
      generation_key: `${task.id}:${dateStr}:${task.routine_version_id ?? 'standalone'}`,
      is_sample: true,
      created_at: nowIso,
      updated_at: nowIso,
    });
  };

  // Morning v1 (-20 to -11): 70% completion, slightly more late completions
  for (let d = -20; d <= -11; d += 1) {
    const dateStr = addDays(today, d);
    const wakeV1 = tasks[0];
    const mod = Math.abs(d) % 5;
    if (mod === 0) {
      pushOccurrence(wakeV1, dateStr, 'missed', null);
    } else if (mod === 2) {
      pushOccurrence(wakeV1, dateStr, 'completed', 12);
    } else {
      pushOccurrence(wakeV1, dateStr, 'completed', 3);
    }
  }

  // Current active tasks (-10 to +10)
  for (let d = -10; d <= 10; d += 1) {
    const dateStr = addDays(today, d);
    for (const task of tasks.slice(1)) {
      if (!doesDateMatchRecurrence(dateStr, task.start_date, task.recurrence_rule)) {
        continue;
      }
      const idx = tasks.indexOf(task);
      const isPast = d < 0;
      const isToday = d === 0;

      if (isToday) {
        // Morning items completed today, midday/evening upcoming so Overview feels alive
        if (idx <= 3) {
          pushOccurrence(task, dateStr, 'completed', idx === 3 ? 3 : 1);
        } else {
          pushOccurrence(task, dateStr, 'upcoming', null);
        }
      } else if (isPast) {
        const seed = (Math.abs(d) * 7 + idx * 3) % 12;
        const isEvening = Number(task.start_time.split(':')[0]) >= 18;
        if (seed === 0) {
          pushOccurrence(task, dateStr, 'missed', null);
        } else if (seed === 1) {
          pushOccurrence(task, dateStr, 'skipped', null);
        } else if (seed === 2) {
          pushOccurrence(task, dateStr, 'rescheduled', null);
        } else if (isEvening && seed % 3 === 0) {
          pushOccurrence(task, dateStr, 'completed', 9);
        } else if (seed % 4 === 0) {
          pushOccurrence(task, dateStr, 'completed', 7);
        } else {
          pushOccurrence(task, dateStr, 'completed', 2);
        }
      } else {
        pushOccurrence(task, dateStr, 'upcoming', null);
      }
    }
  }

  const notifications: OraelNotification[] = [
    {
      id: makeUuid(1007, 1),
      user_id: userId,
      occurrence_id: null,
      routine_id: routineMorningId,
      type: 'daily_summary',
      title: 'Sample Workspace Active',
      body: 'Explore routines, calendar drag-and-drop, and analytics. Clear sample data anytime in Settings.',
      action_url: '/?view=settings',
      dedupe_key: `sample:welcome:${today}`,
      scheduled_for: nowIso,
      read_at: null,
      is_sample: true,
      created_at: nowIso,
    },
  ];

  return {
    goals,
    milestones,
    routines,
    routineVersions,
    tasks,
    occurrences,
    notifications,
  };
}
