import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Clock, SkipForward, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useOrael } from '../../context/OraelContext.tsx';
import {
  buildOccurrenceTimestamps,
  formatTimeDisplay,
  minutesToTimeString,
  parseTimeToMinutes,
  todayPlainDate,
} from '../../domain/temporal.ts';
import { describeRecurrenceRule } from '../../domain/recurrence.ts';
import { findConflictingOccurrences } from '../../domain/conflicts.ts';
import type {
  EditScope,
  Priority,
  RecurrenceDurationType,
  RecurrenceFrequency,
  RecurrenceRule,
  TaskCategory,
} from '../../types/domain.ts';

const CATEGORIES: TaskCategory[] = [
  'Deep Work',
  'Study',
  'Health',
  'Routine',
  'Personal',
  'Admin',
];

const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent'];

const WEEKDAY_CHIPS = [
  { day: 1, label: 'M' },
  { day: 2, label: 'T' },
  { day: 3, label: 'W' },
  { day: 4, label: 'T' },
  { day: 5, label: 'F' },
  { day: 6, label: 'S' },
  { day: 7, label: 'S' },
];

export function TaskEventModal() {
  const {
    workspace,
    taskModal,
    closeTaskModal,
    createTask,
    updateOccurrence,
    deleteOccurrence,
    completeOccurrence,
    skipOccurrence,
    setRescheduleTarget,
  } = useOrael();

  const tz = workspace?.preferences.timezone || 'UTC';
  const defaultRem = workspace?.preferences.default_reminder_minutes ?? 10;
  const occ = taskModal?.occurrence;
  const masterTask = occ ? workspace?.tasks.find((t) => t.id === occ.task_id) : undefined;
  const isEdit = taskModal?.mode === 'edit' && Boolean(occ);
  const isRecurringEdit = Boolean(isEdit && masterTask?.is_recurring);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [startDate, setStartDate] = useState(todayPlainDate(tz));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [category, setCategory] = useState<TaskCategory>('Deep Work');
  const [priority, setPriority] = useState<Priority>('medium');
  const [goalId, setGoalId] = useState<string>('');
  const [reminderMinutes, setReminderMinutes] = useState<string>(String(defaultRem));
  const [customReminder, setCustomReminder] = useState<number>(20);
  const [deadline, setDeadline] = useState('');

  // Recurrence state
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('none');
  const [interval, setInterval] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [durationType, setDurationType] = useState<RecurrenceDurationType>('indefinite');
  const [endDate, setEndDate] = useState('');
  const [durationCount, setDurationCount] = useState(3);

  const [editScope, setEditScope] = useState<EditScope>('single');
  const [confirmConflict, setConfirmConflict] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!taskModal) return;
    setConfirmConflict(false);
    setErrorMsg(null);
    setEditScope('single');

    if (taskModal.mode === 'edit' && occ) {
      setTitle(occ.title);
      setDescription(occ.description || '');
      setNotes(occ.notes || '');
      setStartDate(occ.occurrence_date);
      setStartTime(occ.start_time);
      setEndTime(occ.end_time);
      setCategory(occ.category);
      setPriority(occ.priority);
      setGoalId(occ.goal_id || '');
      setDeadline(masterTask?.deadline ? masterTask.deadline.slice(0, 16) : '');

      const rem = occ.reminder_minutes;
      if (rem === null || rem === undefined) {
        setReminderMinutes('none');
      } else if ([0, 5, 10, 15, 30].includes(rem)) {
        setReminderMinutes(String(rem));
      } else {
        setReminderMinutes('custom');
        setCustomReminder(rem);
      }

      const rule = masterTask?.recurrence_rule;
      if (rule) {
        setFrequency(rule.frequency);
        setInterval(rule.interval || 1);
        setWeekdays(rule.weekdays?.length ? rule.weekdays : [1, 3, 5]);
        setDurationType(rule.durationType || 'indefinite');
        setEndDate(rule.endDate || '');
        setDurationCount(rule.durationCount || 3);
      } else {
        setFrequency('none');
      }
    } else {
      const sTime = taskModal.prefillStartTime || '09:00';
      const eTime =
        taskModal.prefillEndTime || minutesToTimeString(parseTimeToMinutes(sTime) + 60);
      setTitle('');
      setDescription('');
      setNotes('');
      setStartDate(taskModal.prefillDate || todayPlainDate(tz));
      setStartTime(sTime);
      setEndTime(eTime);
      setCategory('Deep Work');
      setPriority('medium');
      setGoalId(taskModal.prefillGoalId || '');
      setReminderMinutes(String(defaultRem));
      setDeadline('');
      setFrequency('none');
      setInterval(1);
      setWeekdays([1, 3, 5]);
      setDurationType('indefinite');
      setEndDate('');
      setDurationCount(3);
    }
  }, [taskModal, occ, masterTask, tz, defaultRem]);

  const builtRule: RecurrenceRule | null = useMemo(() => {
    if (frequency === 'none') return null;
    return {
      frequency,
      interval: Math.max(1, interval),
      weekdays: frequency === 'selected_weekdays' || frequency === 'custom' ? weekdays : undefined,
      durationType,
      endDate: durationType === 'until_date' ? endDate || null : null,
      durationCount:
        durationType === 'for_days' ||
        durationType === 'for_weeks' ||
        durationType === 'for_months'
          ? Math.max(1, durationCount)
          : null,
    };
  }, [frequency, interval, weekdays, durationType, endDate, durationCount]);

  const previewTimestamps = useMemo(() => {
    if (!startDate || !startTime || !endTime) return null;
    try {
      return buildOccurrenceTimestamps(startDate, startTime, endTime, tz);
    } catch {
      return null;
    }
  }, [startDate, startTime, endTime, tz]);

  const conflicts = useMemo(() => {
    if (!previewTimestamps || !workspace) return [];
    return findConflictingOccurrences(
      previewTimestamps.scheduled_start,
      previewTimestamps.scheduled_end,
      workspace.occurrences,
      occ?.id
    );
  }, [previewTimestamps, workspace, occ?.id]);

  const resolvedReminder =
    reminderMinutes === 'none'
      ? null
      : reminderMinutes === 'custom'
        ? Math.max(0, customReminder)
        : Number(reminderMinutes);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please enter an activity title.');
      return;
    }
    if (conflicts.length > 0 && !confirmConflict) {
      setConfirmConflict(true);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      if (isEdit && occ) {
        await updateOccurrence(occ.id, isRecurringEdit ? editScope : 'series', {
          title: title.trim(),
          description: description.trim(),
          notes: notes.trim(),
          category,
          priority,
          goal_id: goalId || null,
          occurrence_date: startDate,
          start_time: startTime,
          end_time: endTime,
          reminder_minutes: resolvedReminder,
          recurrence_rule: builtRule,
        });
      } else {
        await createTask({
          title: title.trim(),
          description: description.trim(),
          notes: notes.trim(),
          category,
          priority,
          goal_id: goalId || null,
          start_date: startDate,
          end_date: builtRule?.durationType === 'until_date' ? endDate || null : null,
          start_time: startTime,
          end_time: endTime,
          deadline: deadline ? new Date(deadline).toISOString() : null,
          reminder_minutes: resolvedReminder,
          recurrence_rule: builtRule,
        });
      }
      closeTaskModal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save activity.');
    } finally {
      setSaving(false);
    }
  };

  if (!taskModal) return null;

  return (
    <>
      <Dialog
        open={Boolean(taskModal)}
        onClose={closeTaskModal}
        wide
        title={isEdit ? 'Edit scheduled activity' : 'Schedule activity'}
        subtitle={
          isEdit && occ
            ? `${occ.occurrence_date} · ${formatTimeDisplay(occ.start_time, workspace?.preferences.time_format || '12h')}`
            : 'Plan an intentional time block or recurring schedule.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-[var(--rose)]/30 bg-[var(--rose-soft)] px-3 py-2 text-xs text-[var(--rose)]">
              {errorMsg}
            </div>
          )}

          {isEdit && occ && (
            <div className="orael-surface-subtle flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Status: <strong className="text-[var(--text-primary)]">{occ.status.replace('_', ' ')}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {occ.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => {
                      void completeOccurrence(occ.id).then(closeTaskModal);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--sage-soft)] px-2.5 py-1 text-xs font-medium text-[var(--sage)]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Complete
                  </button>
                )}
                {occ.status !== 'skipped' && occ.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => {
                      void skipOccurrence(occ.id).then(closeTaskModal);
                    }}
                    className="orael-btn-ghost inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    Skip
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    closeTaskModal();
                    setRescheduleTarget(occ);
                  }}
                  className="orael-btn-ghost inline-flex items-center gap-1 border px-2.5 py-1 text-xs"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Reschedule
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--rose)] hover:bg-[var(--rose-soft)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          )}

          {isRecurringEdit && (
            <fieldset className="rounded-lg border p-3">
              <legend className="px-1 text-[11px] font-medium text-[var(--text-secondary)]">
                Apply changes to
              </legend>
              <div className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {(
                  [
                    ['single', 'This occurrence only'],
                    ['future', 'This & future occurrences'],
                    ['series', 'Entire series'],
                  ] as const
                ).map(([val, label]) => (
                  <label
                    key={val}
                    className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                      editScope === val
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="edit-scope"
                      value={val}
                      checked={editScope === val}
                      onChange={() => setEditScope(val)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div>
            <label htmlFor="task-title" className="mb-1 block text-xs font-medium">
              Title <span className="text-[var(--rose)]">*</span>
            </label>
            <input
              id="task-title"
              autoFocus
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Learn React or Morning Deep Work"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="task-date" className="mb-1 block text-xs font-medium">
                Date
              </label>
              <input
                id="task-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="task-start" className="mb-1 block text-xs font-medium">
                Start time
              </label>
              <input
                id="task-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  setConfirmConflict(false);
                }}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="task-end" className="mb-1 block text-xs font-medium">
                End time
              </label>
              <input
                id="task-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  setConfirmConflict(false);
                }}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              />
            </div>
          </div>

          {previewTimestamps?.dst_adjusted && (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                DST transition detected in {tz}. End instant preserves full block duration.
              </span>
            </div>
          )}

          {conflicts.length > 0 && (
            <div className="rounded-lg border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3 py-2.5 text-xs text-[var(--amber)]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <p className="font-medium">
                    Scheduling conflict with {conflicts.length} existing block
                    {conflicts.length > 1 ? 's' : ''}:
                  </p>
                  <ul className="mt-1 list-disc pl-4 text-[11px]">
                    {conflicts.slice(0, 3).map((c) => (
                      <li key={c.id}>
                        {c.title} ({c.start_time}–{c.end_time})
                      </li>
                    ))}
                  </ul>
                  {confirmConflict && (
                    <p className="mt-1.5 font-medium">
                      Click “Save anyway” below to intentionally allow overlap, or adjust the time slot.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="task-category" className="mb-1 block text-xs font-medium">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="mb-1 block text-xs font-medium">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs capitalize"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-goal" className="mb-1 block text-xs font-medium">
                Link to goal
              </label>
              <select
                id="task-goal"
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs"
              >
                <option value="">No linked goal</option>
                {(workspace?.goals ?? [])
                  .filter((g) => g.status !== 'archived')
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-reminder" className="mb-1 block text-xs font-medium">
                Reminder
              </label>
              <div className="flex gap-2">
                <select
                  id="task-reminder"
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(e.target.value)}
                  className="flex-1 rounded-lg border px-2.5 py-2 text-xs"
                >
                  <option value="none">No reminder</option>
                  <option value="0">At start time</option>
                  <option value="5">5 minutes before</option>
                  <option value="10">10 minutes before</option>
                  <option value="15">15 minutes before</option>
                  <option value="30">30 minutes before</option>
                  <option value="custom">Custom minutes</option>
                </select>
                {reminderMinutes === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={180}
                    aria-label="Custom reminder minutes"
                    value={customReminder}
                    onChange={(e) => setCustomReminder(Number(e.target.value))}
                    className="w-20 rounded-lg border px-2.5 py-2 text-xs"
                  />
                )}
              </div>
            </div>

            {!isEdit && (
              <div>
                <label htmlFor="task-deadline" className="mb-1 block text-xs font-medium">
                  Optional deadline
                </label>
                <input
                  id="task-deadline"
                  type="datetime-local"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 text-xs"
                />
              </div>
            )}
          </div>

          {/* Recurrence Section (shown on creation or series/future edit) */}
          {(!isEdit || editScope !== 'single') && (
            <div className="orael-surface-subtle space-y-3 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  Repetition & Duration
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {describeRecurrenceRule(builtRule)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="rec-freq" className="mb-1 block text-[11px] font-medium">
                    Repeat cadence
                  </label>
                  <select
                    id="rec-freq"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  >
                    <option value="none">Does not repeat</option>
                    <option value="daily">Every day</option>
                    <option value="weekdays">Every weekday (Mon–Fri)</option>
                    <option value="weekly">Every week</option>
                    <option value="selected_weekdays">Selected weekdays</option>
                    <option value="monthly">Every month</option>
                    <option value="custom">Custom interval</option>
                  </select>
                </div>

                {frequency !== 'none' && (
                  <div>
                    <label htmlFor="rec-dur-type" className="mb-1 block text-[11px] font-medium">
                      Schedule duration
                    </label>
                    <select
                      id="rec-dur-type"
                      value={durationType}
                      onChange={(e) =>
                        setDurationType(e.target.value as RecurrenceDurationType)
                      }
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                    >
                      <option value="indefinite">Indefinitely until stopped</option>
                      <option value="for_days">For a specific number of days</option>
                      <option value="for_weeks">For a specific number of weeks</option>
                      <option value="for_months">For a specific number of months</option>
                      <option value="until_date">Until a specific end date</option>
                    </select>
                  </div>
                )}
              </div>

              {frequency !== 'none' &&
                (frequency === 'selected_weekdays' || frequency === 'custom') && (
                  <div>
                    <span className="mb-1.5 block text-[11px] font-medium">Active weekdays</span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAY_CHIPS.map((chip) => {
                        const selected = weekdays.includes(chip.day);
                        return (
                          <button
                            key={chip.day}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setWeekdays((prev) =>
                                prev.includes(chip.day)
                                  ? prev.length > 1
                                    ? prev.filter((d) => d !== chip.day)
                                    : prev
                                  : [...prev, chip.day].sort()
                              );
                            }}
                            className={`h-7 w-7 rounded-md border text-xs font-medium transition-colors ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {frequency !== 'none' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {frequency === 'custom' && (
                    <div>
                      <label htmlFor="rec-interval" className="mb-1 block text-[11px] font-medium">
                        Interval (every N {weekdays.length > 0 ? 'weeks' : 'days'})
                      </label>
                      <input
                        id="rec-interval"
                        type="number"
                        min={1}
                        max={30}
                        value={interval}
                        onChange={(e) => setInterval(Math.max(1, Number(e.target.value)))}
                        className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  {(durationType === 'for_days' ||
                    durationType === 'for_weeks' ||
                    durationType === 'for_months') && (
                    <div>
                      <label htmlFor="rec-count" className="mb-1 block text-[11px] font-medium">
                        Number of{' '}
                        {durationType === 'for_days'
                          ? 'days'
                          : durationType === 'for_weeks'
                            ? 'weeks'
                            : 'months'}
                      </label>
                      <input
                        id="rec-count"
                        type="number"
                        min={1}
                        max={365}
                        value={durationCount}
                        onChange={(e) => setDurationCount(Math.max(1, Number(e.target.value)))}
                        className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  {durationType === 'until_date' && (
                    <div>
                      <label htmlFor="rec-end-date" className="mb-1 block text-[11px] font-medium">
                        End date
                      </label>
                      <input
                        id="rec-end-date"
                        type="date"
                        min={startDate}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="task-desc" className="mb-1 block text-xs font-medium">
              Description & notes
            </label>
            <textarea
              id="task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Intention, preparation, or session notes…"
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={closeTaskModal}
              className="orael-btn-ghost border px-3.5 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="orael-btn-primary rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-60"
            >
              {saving
                ? 'Saving…'
                : confirmConflict
                  ? 'Save anyway'
                  : isEdit
                    ? 'Save changes'
                    : 'Schedule activity'}
            </button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete scheduled activity?"
        description={
          isRecurringEdit
            ? `This will remove "${occ?.title}" using scope: ${
                editScope === 'single'
                  ? 'this occurrence only'
                  : editScope === 'future'
                    ? 'this and future occurrences'
                    : 'the entire recurring series'
              }.`
            : `Are you sure you want to delete "${occ?.title}"?`
        }
        confirmLabel="Delete"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          if (occ) {
            void deleteOccurrence(occ.id, isRecurringEdit ? editScope : 'series').then(
              closeTaskModal
            );
          }
        }}
      />
    </>
  );
}
