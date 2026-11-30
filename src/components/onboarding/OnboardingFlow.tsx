import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Bell, Check, Clock, Repeat, Target } from 'lucide-react';
import { useOrael } from '../../context/OraelContext.tsx';
import { COMMON_TIMEZONES, detectLocalTimezone, todayPlainDate } from '../../domain/temporal.ts';
import type { RecurrenceFrequency } from '../../types/domain.ts';
import { AmbientGlassBackground } from '../ui/AmbientGlassBackground.tsx';

export function OnboardingFlow() {
  const {
    workspace,
    updateProfile,
    updatePreferences,
    createGoal,
    createRoutine,
    enableBrowserNotifications,
    loadSampleWorkspace,
    pushToast,
  } = useOrael();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  // Step 1: Timezone & Working Hours
  const [timezone, setTimezone] = useState(
    workspace?.preferences.timezone || detectLocalTimezone()
  );
  const [workStart, setWorkStart] = useState(workspace?.preferences.working_hours_start || '09:00');
  const [workEnd, setWorkEnd] = useState(workspace?.preferences.working_hours_end || '18:00');
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(
    workspace?.preferences.time_format || '12h'
  );

  // Step 2: First Goal
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState('Career & Engineering');
  const [createdGoalId, setCreatedGoalId] = useState<string | null>(null);

  // Step 3: First Routine
  const [routineTitle, setRoutineTitle] = useState('Daily Focus Block');
  const [routineTaskTitle, setRoutineTaskTitle] = useState('Deep Work Session');
  const [routineStart, setRoutineStart] = useState('09:00');
  const [routineEnd, setRoutineEnd] = useState('10:30');
  const [routineFreq, setRoutineFreq] = useState<RecurrenceFrequency>('weekdays');

  // Step 4: Reminders
  const [defaultReminder, setDefaultReminder] = useState(10);

  const finishOnboarding = async (withSample = false) => {
    setSaving(true);
    try {
      await updatePreferences({
        timezone,
        working_hours_start: workStart,
        working_hours_end: workEnd,
        time_format: timeFormat,
        default_reminder_minutes: defaultReminder,
      });
      if (withSample) {
        await loadSampleWorkspace();
      }
      await updateProfile({ onboarding_completed: true });
      pushToast({ tone: 'success', title: 'Welcome to ORAEL' });
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    setSaving(true);
    try {
      if (step === 0) {
        await updatePreferences({
          timezone,
          working_hours_start: workStart,
          working_hours_end: workEnd,
          time_format: timeFormat,
        });
        setStep(1);
      } else if (step === 1) {
        if (goalTitle.trim()) {
          await createGoal({
            title: goalTitle.trim(),
            category: goalCategory,
            start_date: todayPlainDate(timezone),
            priority: 'high',
          });
        }
        setStep(2);
      } else if (step === 2) {
        if (routineTitle.trim() && routineTaskTitle.trim()) {
          await createRoutine({
            title: routineTitle.trim(),
            category: 'Routine',
            goal_id: createdGoalId,
            effective_from: todayPlainDate(timezone),
            label: 'Initial Schedule (v1)',
            items: [
              {
                title: routineTaskTitle.trim(),
                description: '',
                category: 'Deep Work',
                priority: 'medium',
                start_time: routineStart,
                end_time: routineEnd,
                reminder_minutes: defaultReminder,
                recurrence_rule: {
                  frequency: routineFreq,
                  interval: 1,
                  durationType: 'indefinite',
                },
              },
            ],
          });
        }
        setStep(3);
      } else {
        await finishOnboarding(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const stepsMeta = [
    { label: 'Time & hours', icon: Clock },
    { label: 'First goal', icon: Target },
    { label: 'First routine', icon: Repeat },
    { label: 'Reminders', icon: Bell },
  ];

  return (
    <div className="orael-canvas-bg relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <AmbientGlassBackground />
      <div className="relative z-10 w-full max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium tracking-[0.06em] text-[var(--accent)]">
              ORAEL SETUP
            </p>
            <h1 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
              Shape your intentional workspace
            </h1>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void finishOnboarding(false)}
            className="orael-btn-ghost px-3 py-1.5 text-xs font-medium"
          >
            Skip for now
          </button>
        </div>

        {/* Liquid Glass Stepper */}
        <nav aria-label="Onboarding progress" className="orael-glass-pill mb-5 grid grid-cols-4 gap-1.5 rounded-2xl p-1.5">
          {stepsMeta.map((s, idx) => {
            const Icon = s.icon;
            const active = idx === step;
            const done = idx < step;
            return (
              <div
                key={s.label}
                aria-current={active ? 'step' : undefined}
                className={`relative flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : done
                      ? 'text-[var(--sky)]'
                      : 'text-[var(--text-tertiary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="onboarding-step-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="orael-glass absolute inset-0 rounded-xl"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2 truncate">
                  {done ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--sky)]' : ''}`} />}
                  <span className="truncate font-medium">{s.label}</span>
                </span>
              </div>
            );
          })}
        </nav>

        <div className="orael-card p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.992 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {step === 0 && (
                <div className="space-y-4">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    1. Set your timezone & working hours
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    All calendar schedules, punctuality checks, and DST transitions anchor accurately to your IANA timezone.
                  </p>
                  <div>
                    <label htmlFor="ob-tz" className="mb-1.5 block text-xs font-medium">
                      Timezone
                    </label>
                    <select
                      id="ob-tz"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 text-xs"
                    >
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ob-start" className="mb-1.5 block text-xs font-medium">
                        Working hours start
                      </label>
                      <input
                        id="ob-start"
                        type="time"
                        value={workStart}
                        onChange={(e) => setWorkStart(e.target.value)}
                        className="w-full rounded-lg border px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-end" className="mb-1.5 block text-xs font-medium">
                        Working hours end
                      </label>
                      <input
                        id="ob-end"
                        type="time"
                        value={workEnd}
                        onChange={(e) => setWorkEnd(e.target.value)}
                        className="w-full rounded-lg border px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="mb-1.5 block text-xs font-medium">Time display</span>
                    <div className="flex gap-2">
                      {(['12h', '24h'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setTimeFormat(fmt)}
                          className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium ${
                            timeFormat === fmt
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {fmt === '12h' ? '12-hour (7:30 PM)' : '24-hour (19:30)'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    2. Define your first goal (optional)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Connect daily sessions and routines directly to outcomes so progress reflects real hours invested.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Become a Full Stack Developer',
                      'Maintain a Consistent Workout Routine',
                      'Read 12 Books',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setGoalTitle(preset);
                          setCreatedGoalId(null);
                        }}
                        className="rounded-md border bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                  <div>
                    <label htmlFor="ob-goal" className="mb-1.5 block text-xs font-medium">
                      Goal title
                    </label>
                    <input
                      id="ob-goal"
                      type="text"
                      value={goalTitle}
                      onChange={(e) => setGoalTitle(e.target.value)}
                      placeholder="e.g., Ship my personal product"
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-goal-cat" className="mb-1.5 block text-xs font-medium">
                      Category
                    </label>
                    <input
                      id="ob-goal-cat"
                      type="text"
                      value={goalCategory}
                      onChange={(e) => setGoalCategory(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    3. Create your first structured routine
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Routines preserve historical versions whenever you refine your schedule later.
                  </p>
                  <div>
                    <label htmlFor="ob-routine-name" className="mb-1.5 block text-xs font-medium">
                      Routine name
                    </label>
                    <input
                      id="ob-routine-name"
                      type="text"
                      value={routineTitle}
                      onChange={(e) => setRoutineTitle(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-routine-task" className="mb-1.5 block text-xs font-medium">
                      Core activity
                    </label>
                    <input
                      id="ob-routine-task"
                      type="text"
                      value={routineTaskTitle}
                      onChange={(e) => setRoutineTaskTitle(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label htmlFor="ob-r-start" className="mb-1 block text-xs font-medium">
                        Start
                      </label>
                      <input
                        id="ob-r-start"
                        type="time"
                        value={routineStart}
                        onChange={(e) => setRoutineStart(e.target.value)}
                        className="w-full rounded-lg border px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-r-end" className="mb-1 block text-xs font-medium">
                        End
                      </label>
                      <input
                        id="ob-r-end"
                        type="time"
                        value={routineEnd}
                        onChange={(e) => setRoutineEnd(e.target.value)}
                        className="w-full rounded-lg border px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-r-freq" className="mb-1 block text-xs font-medium">
                        Cadence
                      </label>
                      <select
                        id="ob-r-freq"
                        value={routineFreq}
                        onChange={(e) => setRoutineFreq(e.target.value as RecurrenceFrequency)}
                        className="w-full rounded-lg border px-2.5 py-2 text-xs"
                      >
                        <option value="daily">Every day</option>
                        <option value="weekdays">Every weekday</option>
                        <option value="weekly">Weekly</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    4. Configure reminders & notifications
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Choose your default lead time. Browser permission is requested only if you enable desktop alerts below.
                  </p>
                  <div>
                    <label htmlFor="ob-rem" className="mb-1.5 block text-xs font-medium">
                      Default reminder before activity
                    </label>
                    <select
                      id="ob-rem"
                      value={defaultReminder}
                      onChange={(e) => setDefaultReminder(Number(e.target.value))}
                      className="w-full rounded-lg border px-3 py-2 text-xs"
                    >
                      <option value={0}>At start time</option>
                      <option value={5}>5 minutes before</option>
                      <option value={10}>10 minutes before</option>
                      <option value={15}>15 minutes before</option>
                      <option value={30}>30 minutes before</option>
                    </select>
                  </div>

                  <div className="orael-surface-subtle flex items-center justify-between gap-3 p-3.5">
                    <div>
                      <p className="text-xs font-medium text-[var(--text-primary)]">
                        Enable browser notifications
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Receive real-time alerts for upcoming & overdue tasks.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void enableBrowserNotifications()}
                      className="orael-btn-primary shrink-0 rounded-md px-3 py-1.5 text-xs"
                    >
                      Enable
                    </button>
                  </div>

                  <div className="border-t pt-3">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void finishOnboarding(true)}
                      className="text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Also preload realistic sample routines & goals to explore →
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-6 flex items-center justify-between border-t pt-4">
            <button
              type="button"
              disabled={step === 0 || saving}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="orael-btn-ghost px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleNext()}
              className="orael-btn-primary flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
            >
              <span>{step === 3 ? 'Enter workspace' : 'Continue'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
