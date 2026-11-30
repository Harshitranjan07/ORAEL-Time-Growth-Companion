import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { useOrael } from '../../context/OraelContext.tsx';
import { todayPlainDate } from '../../domain/temporal.ts';
import type { Priority } from '../../types/domain.ts';

export function GoalModal() {
  const { workspace, goalModalOpen, setGoalModalOpen, createGoal } = useOrael();
  const tz = workspace?.preferences.timezone || 'UTC';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Career & Engineering');
  const [startDate, setStartDate] = useState(todayPlainDate(tz));
  const [targetDate, setTargetDate] = useState('');
  const [priority, setPriority] = useState<Priority>('high');
  const [milestones, setMilestones] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createGoal({
        title: title.trim(),
        description: description.trim(),
        category: category.trim() || 'Personal',
        start_date: startDate,
        target_date: targetDate || null,
        priority,
        milestones: milestones
          .map((m) => m.trim())
          .filter(Boolean)
          .map((m) => ({ title: m })),
      });
      setTitle('');
      setDescription('');
      setTargetDate('');
      setMilestones(['']);
      setGoalModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={goalModalOpen}
      onClose={() => setGoalModalOpen(false)}
      title="Create goal"
      subtitle="Connect milestones, routines, and time blocks to measure authentic progress."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="goal-title" className="mb-1 block text-xs font-medium">
            Goal title <span className="text-[var(--rose)]">*</span>
          </label>
          <input
            id="goal-title"
            autoFocus
            required
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Become a Full Stack Developer"
            className="w-full rounded-lg border px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="goal-desc" className="mb-1 block text-xs font-medium">
            Description
          </label>
          <textarea
            id="goal-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does achieving this look like?"
            className="w-full rounded-lg border px-3 py-2 text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="goal-cat" className="mb-1 block text-xs font-medium">
              Category
            </label>
            <input
              id="goal-cat"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="goal-start" className="mb-1 block text-xs font-medium">
              Start date
            </label>
            <input
              id="goal-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="goal-target" className="mb-1 block text-xs font-medium">
              Target date
            </label>
            <input
              id="goal-target"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full rounded-lg border px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label htmlFor="goal-prio" className="mb-1 block text-xs font-medium">
            Priority
          </label>
          <select
            id="goal-prio"
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className="w-full rounded-lg border px-3 py-2 text-xs capitalize"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium">Initial milestones</span>
            <button
              type="button"
              onClick={() => setMilestones((m) => [...m, ''])}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Add milestone
            </button>
          </div>
          <div className="space-y-2">
            {milestones.map((ms, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={ms}
                  onChange={(e) =>
                    setMilestones((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Milestone ${idx + 1}`}
                  className="flex-1 rounded-lg border px-3 py-1.5 text-xs"
                />
                {milestones.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove milestone"
                    onClick={() => setMilestones((prev) => prev.filter((_, i) => i !== idx))}
                    className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={() => setGoalModalOpen(false)}
            className="orael-btn-ghost border px-3.5 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="orael-btn-primary rounded-lg px-4 py-2 text-xs font-medium"
          >
            {saving ? 'Creating…' : 'Create goal'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
