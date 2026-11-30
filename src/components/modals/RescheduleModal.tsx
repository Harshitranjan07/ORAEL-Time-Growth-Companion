import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog } from '../ui/Dialog.tsx';
import { useOrael } from '../../context/OraelContext.tsx';
import { buildOccurrenceTimestamps } from '../../domain/temporal.ts';
import { findConflictingOccurrences } from '../../domain/conflicts.ts';

export function RescheduleModal() {
  const { workspace, rescheduleTarget, setRescheduleTarget, rescheduleOccurrence } = useOrael();
  const tz = workspace?.preferences.timezone || 'UTC';

  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [confirmOverlap, setConfirmOverlap] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!rescheduleTarget) return;
    setDate(rescheduleTarget.occurrence_date);
    setStartTime(rescheduleTarget.start_time);
    setEndTime(rescheduleTarget.end_time);
    setConfirmOverlap(false);
  }, [rescheduleTarget]);

  const conflicts = useMemo(() => {
    if (!rescheduleTarget || !workspace || !date || !startTime || !endTime) return [];
    const ts = buildOccurrenceTimestamps(date, startTime, endTime, tz);
    return findConflictingOccurrences(
      ts.scheduled_start,
      ts.scheduled_end,
      workspace.occurrences,
      rescheduleTarget.id
    );
  }, [rescheduleTarget, workspace, date, startTime, endTime, tz]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (conflicts.length > 0 && !confirmOverlap) {
      setConfirmOverlap(true);
      return;
    }
    setSaving(true);
    try {
      await rescheduleOccurrence(rescheduleTarget.id, date, startTime, endTime);
      setRescheduleTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(rescheduleTarget)}
      onClose={() => setRescheduleTarget(null)}
      title="Reschedule activity"
      subtitle="Original record stays preserved as rescheduled so analytics stay accurate."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="orael-surface-subtle px-3 py-2 text-xs">
          <span className="font-medium text-[var(--text-primary)]">{rescheduleTarget?.title}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="rs-date" className="mb-1 block text-xs font-medium">
              New date
            </label>
            <input
              id="rs-date"
              type="date"
              required
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setConfirmOverlap(false);
              }}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rs-start" className="mb-1 block text-xs font-medium">
              Start time
            </label>
            <input
              id="rs-start"
              type="time"
              required
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setConfirmOverlap(false);
              }}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rs-end" className="mb-1 block text-xs font-medium">
              End time
            </label>
            <input
              id="rs-end"
              type="time"
              required
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setConfirmOverlap(false);
              }}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
        </div>

        {conflicts.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Overlaps with {conflicts.map((c) => `${c.title} (${c.start_time}–${c.end_time})`).join(', ')}.
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={() => setRescheduleTarget(null)}
            className="orael-btn-ghost border px-3.5 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="orael-btn-primary rounded-lg px-4 py-2 text-xs font-medium"
          >
            {saving ? 'Moving…' : confirmOverlap ? 'Reschedule anyway' : 'Confirm reschedule'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
