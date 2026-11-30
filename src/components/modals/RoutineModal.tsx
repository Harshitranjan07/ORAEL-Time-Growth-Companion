import React, { useEffect, useId, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { useOrael } from '../../context/OraelContext.tsx';
import { todayPlainDate } from '../../domain/temporal.ts';
import type {
  Priority,
  RecurrenceDurationType,
  RecurrenceFrequency,
  Routine,
  RoutineTaskSnapshot,
  RoutineVersion,
  TaskCategory,
} from '../../types/domain.ts';

interface RoutineModalProps {
  open: boolean;
  onClose: () => void;
  editingRoutine?: Routine | null;
  currentVersion?: RoutineVersion | null;
}

function emptyItem(): RoutineTaskSnapshot {
  return {
    title: '',
    description: '',
    category: 'Routine',
    priority: 'medium',
    start_time: '07:00',
    end_time: '07:45',
    reminder_minutes: 10,
    recurrence_rule: {
      frequency: 'daily',
      interval: 1,
      durationType: 'indefinite',
    },
  };
}

export function RoutineModal({
  open,
  onClose,
  editingRoutine,
  currentVersion,
}: RoutineModalProps) {
  const { workspace, createRoutine, updateRoutineVersion } = useOrael();
  const uid = useId();
  const tz = workspace?.preferences.timezone || 'UTC';
  const isVersioning = Boolean(editingRoutine);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Routine');
  const [goalId, setGoalId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayPlainDate(tz));
  const [versionLabel, setVersionLabel] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [items, setItems] = useState<RoutineTaskSnapshot[]>([emptyItem()]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingRoutine) {
      setTitle(editingRoutine.title);
      setDescription(editingRoutine.description);
      setCategory(editingRoutine.category);
      setGoalId(editingRoutine.goal_id || '');
      setEffectiveFrom(todayPlainDate(tz));
      const nextVer = (currentVersion?.version_number ?? 1) + 1;
      setVersionLabel(`Version ${nextVer}`);
      setChangeSummary('Updated routine cadence and time blocks');
      setItems(
        currentVersion?.schedule_snapshot?.length
          ? currentVersion.schedule_snapshot.map((s) => ({ ...s }))
          : [emptyItem()]
      );
    } else {
      setTitle('');
      setDescription('');
      setCategory('Routine');
      setGoalId('');
      setEffectiveFrom(todayPlainDate(tz));
      setVersionLabel('Version 1');
      setChangeSummary('');
      setItems([emptyItem()]);
    }
  }, [open, editingRoutine, currentVersion, tz]);

  const updateItem = (idx: number, patch: Partial<RoutineTaskSnapshot>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((it) => it.title.trim());
    if (!title.trim() || validItems.length === 0) return;

    setSaving(true);
    try {
      if (editingRoutine) {
        await updateRoutineVersion(editingRoutine.id, {
          title: title.trim(),
          description: description.trim(),
          category,
          goal_id: goalId || null,
          effective_from: effectiveFrom,
          label: versionLabel.trim() || undefined,
          change_summary: changeSummary.trim() || 'Schedule refined',
          items: validItems,
        });
      } else {
        await createRoutine({
          title: title.trim(),
          description: description.trim(),
          category,
          goal_id: goalId || null,
          effective_from: effectiveFrom,
          label: versionLabel.trim() || 'Initial Schedule (v1)',
          items: validItems,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title={isVersioning ? `Update routine · Create new version` : 'Create structured routine'}
      subtitle={
        isVersioning
          ? 'Past completed history and punctuality records on earlier versions remain untouched.'
          : 'Group recurring blocks into a versioned routine you can pause, refine, and compare.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-title`} className="mb-1 block text-xs font-medium">
              Routine name <span className="text-[var(--rose)]">*</span>
            </label>
            <input
              id={`${uid}-title`}
              autoFocus
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Daily Morning Anchor"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor={`${uid}-goal`} className="mb-1 block text-xs font-medium">
              Linked goal
            </label>
            <select
              id={`${uid}-goal`}
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${uid}-effective`} className="mb-1 block text-xs font-medium">
              Effective from
            </label>
            <input
              id={`${uid}-effective`}
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-ver-label`} className="mb-1 block text-xs font-medium">
              Version label
            </label>
            <input
              id={`${uid}-ver-label`}
              type="text"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
              placeholder="e.g., Thu–Sun Shift"
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-cat`} className="mb-1 block text-xs font-medium">
              Category
            </label>
            <input
              id={`${uid}-cat`}
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
        </div>

        {isVersioning && (
          <div>
            <label htmlFor={`${uid}-change`} className="mb-1 block text-xs font-medium">
              What changed in this version?
            </label>
            <input
              id={`${uid}-change`}
              type="text"
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Scheduled routine blocks ({items.length})
            </span>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, emptyItem()])}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Add block
            </button>
          </div>

          {items.map((item, idx) => (
            <div key={idx} className="orael-surface-subtle space-y-2.5 p-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  placeholder={`Block ${idx + 1} title (e.g., Learn React)`}
                  value={item.title}
                  onChange={(e) => updateItem(idx, { title: e.target.value })}
                  className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs"
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove block"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--rose)]" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <input
                  type="time"
                  aria-label="Start time"
                  value={item.start_time}
                  onChange={(e) => updateItem(idx, { start_time: e.target.value })}
                  className="rounded-lg border px-2 py-1.5 text-xs"
                />
                <input
                  type="time"
                  aria-label="End time"
                  value={item.end_time}
                  onChange={(e) => updateItem(idx, { end_time: e.target.value })}
                  className="rounded-lg border px-2 py-1.5 text-xs"
                />
                <select
                  aria-label="Category"
                  value={item.category}
                  onChange={(e) => updateItem(idx, { category: e.target.value as TaskCategory })}
                  className="rounded-lg border px-2 py-1.5 text-xs"
                >
                  {(['Routine', 'Deep Work', 'Study', 'Health', 'Personal', 'Admin'] as const).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
                <select
                  aria-label="Frequency"
                  value={item.recurrence_rule.frequency}
                  onChange={(e) =>
                    updateItem(idx, {
                      recurrence_rule: {
                        ...item.recurrence_rule,
                        frequency: e.target.value as RecurrenceFrequency,
                        weekdays:
                          e.target.value === 'selected_weekdays'
                            ? item.recurrence_rule.weekdays || [1, 2, 3, 4, 5]
                            : undefined,
                      },
                    })
                  }
                  className="rounded-lg border px-2 py-1.5 text-xs"
                >
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="weekly">Weekly</option>
                  <option value="selected_weekdays">Selected days</option>
                  <option value="monthly">Monthly</option>
                </select>
                <select
                  aria-label="Duration"
                  value={item.recurrence_rule.durationType}
                  onChange={(e) =>
                    updateItem(idx, {
                      recurrence_rule: {
                        ...item.recurrence_rule,
                        durationType: e.target.value as RecurrenceDurationType,
                        durationCount:
                          e.target.value === 'for_days' ||
                          e.target.value === 'for_weeks' ||
                          e.target.value === 'for_months'
                            ? item.recurrence_rule.durationCount || 3
                            : null,
                      },
                    })
                  }
                  className="rounded-lg border px-2 py-1.5 text-xs"
                >
                  <option value="indefinite">Ongoing</option>
                  <option value="for_days">For N days</option>
                  <option value="for_weeks">For N weeks</option>
                  <option value="for_months">For N months</option>
                </select>
              </div>

              {(item.recurrence_rule.durationType === 'for_days' ||
                item.recurrence_rule.durationType === 'for_weeks' ||
                item.recurrence_rule.durationType === 'for_months') && (
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[var(--text-secondary)]">
                    Repeat count:
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={item.recurrence_rule.durationCount || 3}
                    onChange={(e) =>
                      updateItem(idx, {
                        recurrence_rule: {
                          ...item.recurrence_rule,
                          durationCount: Math.max(1, Number(e.target.value)),
                        },
                      })
                    }
                    className="w-20 rounded-lg border px-2 py-1 text-xs"
                  />
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {item.recurrence_rule.durationType.replace('for_', '')}
                  </span>
                </div>
              )}

              {item.recurrence_rule.frequency === 'selected_weekdays' && (
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    [1, 'Mon'],
                    [2, 'Tue'],
                    [3, 'Wed'],
                    [4, 'Thu'],
                    [5, 'Fri'],
                    [6, 'Sat'],
                    [7, 'Sun'],
                  ].map(([dayNum, label]) => {
                    const num = Number(dayNum);
                    const active = (item.recurrence_rule.weekdays || []).includes(num);
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          const curr = item.recurrence_rule.weekdays || [];
                          const next = curr.includes(num)
                            ? curr.length > 1
                              ? curr.filter((d) => d !== num)
                              : curr
                            : [...curr, num].sort();
                          updateItem(idx, {
                            recurrence_rule: { ...item.recurrence_rule, weekdays: next },
                          });
                        }}
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                <div className="flex items-center gap-2">
                  <span>Priority:</span>
                  <select
                    value={item.priority}
                    onChange={(e) => updateItem(idx, { priority: e.target.value as Priority })}
                    className="rounded border px-1.5 py-0.5 text-[11px]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span>Reminder:</span>
                  <select
                    value={item.reminder_minutes ?? 'none'}
                    onChange={(e) =>
                      updateItem(idx, {
                        reminder_minutes:
                          e.target.value === 'none' ? null : Number(e.target.value),
                      })
                    }
                    className="rounded border px-1.5 py-0.5 text-[11px]"
                  >
                    <option value="none">None</option>
                    <option value="0">At start</option>
                    <option value="5">5m before</option>
                    <option value="10">10m before</option>
                    <option value="15">15m before</option>
                    <option value="30">30m before</option>
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={onClose}
            className="orael-btn-ghost border px-3.5 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="orael-btn-primary rounded-lg px-4 py-2 text-xs font-medium"
          >
            {saving
              ? 'Saving…'
              : isVersioning
                ? 'Save as new routine version'
                : 'Create routine'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
