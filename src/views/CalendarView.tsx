import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useOrael } from '../context/OraelContext.tsx';
import {
  addDays,
  addMonths,
  buildOccurrenceTimestamps,
  formatDateDisplay,
  formatMonthYear,
  formatTimeDisplay,
  formatWeekdayShort,
  getCurrentMinutesInTimezone,
  getMonthGridDates,
  getWeekDates,
  minutesToTimeString,
  parseTimeToMinutes,
  todayPlainDate,
} from '../domain/temporal.ts';
import {
  findConflictingOccurrences,
  layoutDayOccurrences,
} from '../domain/conflicts.ts';
import { getEffectiveOccurrenceStatus } from '../domain/analytics.ts';
import type { TaskOccurrence } from '../types/domain.ts';

type CalendarMode = 'day' | 'week' | 'month' | 'agenda';

const HOUR_HEIGHT = 56;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

interface PendingMove {
  occ: TaskOccurrence;
  targetDate: string;
  targetStart: string;
  targetEnd: string;
  conflicts: TaskOccurrence[];
}

export function CalendarView() {
  const {
    workspace,
    calendarSelectedDate,
    setCalendarSelectedDate,
    openCreateTaskModal,
    openEditOccurrenceModal,
    updateOccurrence,
    completeOccurrence,
    ensureCalendarWindow,
  } = useOrael();

  const tz = workspace?.preferences.timezone || 'UTC';
  const today = todayPlainDate(tz);
  const weekStart = workspace?.preferences.week_start ?? 1;
  const timeFormat = workspace?.preferences.time_format || '12h';
  const dateFormat = workspace?.preferences.date_format || 'MMM d, yyyy';
  const workStartMin = parseTimeToMinutes(workspace?.preferences.working_hours_start || '09:00');
  const workEndMin = parseTimeToMinutes(workspace?.preferences.working_hours_end || '18:00');

  const [mode, setMode] = useState<CalendarMode>('week');
  const [anchorDate, setAnchorDate] = useState<string>(() => calendarSelectedDate || today);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);

  // Drag / Resize live state
  const [dragState, setDragState] = useState<{
    type: 'move' | 'resize';
    occ: TaskOccurrence;
    originX: number;
    originY: number;
    deltaMinutes: number;
    deltaDays: number;
    active: boolean;
  } | null>(null);

  const gridScrollRef = useRef<HTMLDivElement>(null);
  const columnsContainerRef = useRef<HTMLDivElement>(null);
  const ensuredRangesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (calendarSelectedDate) {
      setAnchorDate(calendarSelectedDate);
      setCalendarSelectedDate(null);
    }
  }, [calendarSelectedDate, setCalendarSelectedDate]);

  // Auto-scroll time grid to morning/working hours on mount
  useEffect(() => {
    if ((mode === 'day' || mode === 'week') && gridScrollRef.current) {
      const targetHour = Math.max(0, Math.floor(workStartMin / 60) - 2);
      gridScrollRef.current.scrollTop = targetHour * HOUR_HEIGHT;
    }
  }, [mode, workStartMin]);

  // Materialize occurrences when navigating beyond initial window
  useEffect(() => {
    const start = addDays(anchorDate, -14);
    const end = addDays(anchorDate, 35);
    const key = `${start}:${end}`;
    if (!ensuredRangesRef.current.has(key)) {
      ensuredRangesRef.current.add(key);
      void ensureCalendarWindow(start, end);
    }
  }, [anchorDate, ensureCalendarWindow]);

  const displayedDays = useMemo(() => {
    if (mode === 'day') return [anchorDate];
    if (mode === 'week') return getWeekDates(anchorDate, weekStart);
    if (mode === 'month') return getMonthGridDates(anchorDate, weekStart);
    return Array.from({ length: 14 }, (_, i) => addDays(anchorDate, i));
  }, [mode, anchorDate, weekStart]);

  const occurrencesByDate = useMemo(() => {
    const map = new Map<string, TaskOccurrence[]>();
    for (const occ of workspace?.occurrences ?? []) {
      if (occ.status === 'rescheduled') continue;
      const list = map.get(occ.occurrence_date) || [];
      list.push(occ);
      map.set(occ.occurrence_date, list);
    }
    return map;
  }, [workspace?.occurrences]);

  const navigate = (dir: -1 | 1) => {
    if (mode === 'day') setAnchorDate((d) => addDays(d, dir));
    else if (mode === 'week') setAnchorDate((d) => addDays(d, dir * 7));
    else if (mode === 'month') setAnchorDate((d) => addMonths(d, dir));
    else setAnchorDate((d) => addDays(d, dir * 14));
  };

  // Pointer drag / resize handling
  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (e: PointerEvent) => {
      const dy = e.clientY - dragState.originY;
      const dx = e.clientX - dragState.originX;
      const movedEnough = dragState.active || Math.hypot(dx, dy) > 5;
      const rawMinutes = (dy / HOUR_HEIGHT) * 60;
      const snappedMinutes = Math.round(rawMinutes / 15) * 15;

      let deltaDays = 0;
      if (dragState.type === 'move' && mode === 'week' && columnsContainerRef.current) {
        const colWidth = columnsContainerRef.current.clientWidth / 7;
        if (colWidth > 0) {
          deltaDays = Math.round(dx / colWidth);
        }
      }

      setDragState((prev) =>
        prev
          ? {
              ...prev,
              active: movedEnough,
              deltaMinutes: snappedMinutes,
              deltaDays,
            }
          : null
      );
    };

    const onPointerUp = () => {
      const finished = dragState;
      setDragState(null);

      if (!finished.active) {
        openEditOccurrenceModal(finished.occ);
        return;
      }

      const origStartMin = parseTimeToMinutes(finished.occ.start_time);
      const origEndMin = parseTimeToMinutes(finished.occ.end_time);
      const origDur = Math.max(15, origEndMin - origStartMin);

      let targetDate = finished.occ.occurrence_date;
      let targetStart = finished.occ.start_time;
      let targetEnd = finished.occ.end_time;

      if (finished.type === 'move') {
        if (finished.deltaMinutes === 0 && finished.deltaDays === 0) return;
        targetDate = addDays(finished.occ.occurrence_date, finished.deltaDays);
        const clampedStart = Math.max(0, Math.min(1440 - origDur, origStartMin + finished.deltaMinutes));
        targetStart = minutesToTimeString(clampedStart);
        targetEnd = minutesToTimeString(clampedStart + origDur);
      } else {
        if (finished.deltaMinutes === 0) return;
        const clampedEnd = Math.max(origStartMin + 15, Math.min(1439, origEndMin + finished.deltaMinutes));
        targetEnd = minutesToTimeString(clampedEnd);
      }

      const ts = buildOccurrenceTimestamps(targetDate, targetStart, targetEnd, tz);
      const conflicts = findConflictingOccurrences(
        ts.scheduled_start,
        ts.scheduled_end,
        workspace?.occurrences ?? [],
        finished.occ.id
      );

      if (conflicts.length > 0) {
        setPendingMove({
          occ: finished.occ,
          targetDate,
          targetStart,
          targetEnd,
          conflicts,
        });
      } else {
        void updateOccurrence(finished.occ.id, 'single', {
          occurrence_date: targetDate,
          start_time: targetStart,
          end_time: targetEnd,
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragState, mode, tz, workspace?.occurrences, openEditOccurrenceModal, updateOccurrence]);

  const currentMinutesNow = getCurrentMinutesInTimezone(tz);

  const handleEmptySlotClick = (dateStr: string, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const rawMin = (y / HOUR_HEIGHT) * 60;
    const snapped = Math.max(0, Math.min(23 * 60, Math.floor(rawMin / 30) * 30));
    openCreateTaskModal({
      prefillDate: dateStr,
      prefillStartTime: minutesToTimeString(snapped),
      prefillEndTime: minutesToTimeString(snapped + 60),
    });
  };

  const categoryStyles: Record<string, string> = {
    'Deep Work': 'border-l-[var(--accent)] border-white/25 bg-[var(--accent-soft)] text-[var(--text-primary)]',
    Study: 'border-l-[var(--sky)] border-white/25 bg-[var(--sky-soft)] text-[var(--text-primary)]',
    Health: 'border-l-[var(--sky)] border-white/25 bg-[var(--sky-soft)] text-[var(--text-primary)]',
    Routine: 'border-l-[var(--accent)] border-white/20 bg-[var(--glass-surface-strong)] text-[var(--text-primary)]',
    Personal: 'border-l-[var(--text-secondary)] border-white/20 bg-[var(--glass-surface-strong)] text-[var(--text-primary)]',
    Admin: 'border-l-[var(--text-tertiary)] border-white/20 bg-[var(--glass-surface-strong)] text-[var(--text-primary)]',
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Calendar Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {mode === 'day'
              ? formatDateDisplay(anchorDate, dateFormat)
              : formatMonthYear(anchorDate)}
          </h1>
          <div className="orael-glass-pill flex items-center gap-1 rounded-xl p-1">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Previous period"
              className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-lg"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="orael-btn-ghost rounded-lg px-2.5 py-1 text-xs font-medium"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => navigate(1)}
              aria-label="Next period"
              className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-lg"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Segmented Switch (Liquid Glass Pill) */}
          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="orael-glass-pill flex items-center rounded-xl p-1"
          >
            {(['day', 'week', 'month', 'agenda'] as const).map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(m)}
                  className={`relative rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="cal-view-pill"
                      transition={{ type: 'spring', stiffness: 300, damping: 28, mass: 0.7 }}
                      className="orael-glass absolute inset-0 rounded-lg"
                    />
                  )}
                  <span className="relative z-10">{m}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => openCreateTaskModal({ prefillDate: anchorDate })}
            className="orael-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Schedule
          </button>
        </div>
      </header>

      {/* Conflict Confirmation Banner after Drag/Resize */}
      {pendingMove && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-4 py-2.5 text-xs text-[var(--amber)]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Moving <strong>{pendingMove.occ.title}</strong> to{' '}
              {pendingMove.targetDate} ({pendingMove.targetStart}–{pendingMove.targetEnd}) overlaps{' '}
              {pendingMove.conflicts.map((c) => c.title).join(', ')}.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingMove(null)}
              className="rounded border border-[var(--amber)]/30 px-2.5 py-1 text-xs font-medium"
            >
              Cancel move
            </button>
            <button
              type="button"
              onClick={() => {
                const m = pendingMove;
                setPendingMove(null);
                void updateOccurrence(m.occ.id, 'single', {
                  occurrence_date: m.targetDate,
                  start_time: m.targetStart,
                  end_time: m.targetEnd,
                });
              }}
              className="rounded bg-[var(--amber)] px-2.5 py-1 text-xs font-medium text-white"
            >
              Move anyway
            </button>
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 8, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -5, scale: 0.995 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
      {/* DAY OR WEEK TIME-GRID VIEW */}
      {(mode === 'day' || mode === 'week') && (
        <div className="orael-card overflow-hidden">
          {/* Column Header */}
          <div className="grid border-b bg-[var(--glass-surface-strong)] backdrop-blur-2xl" style={{ gridTemplateColumns: `56px repeat(${displayedDays.length}, minmax(0, 1fr))` }}>
            <div className="border-r py-2.5 text-center text-[10px] font-medium text-[var(--text-tertiary)]">
              {tz.split('/').pop()?.replace(/_/g, ' ')}
            </div>
            {displayedDays.map((dayStr) => {
              const isToday = dayStr === today;
              const dayNum = Number(dayStr.slice(-2));
              return (
                <button
                  key={dayStr}
                  type="button"
                  onClick={() => {
                    setAnchorDate(dayStr);
                    if (mode === 'week') setMode('day');
                  }}
                  className={`flex flex-col items-center justify-center border-r py-2 text-center last:border-r-0 hover:bg-[var(--bg-hover)] ${
                    isToday ? 'bg-[var(--accent-soft)]/35' : ''
                  }`}
                >
                  <span className="text-[10px] font-medium uppercase text-[var(--text-tertiary)]">
                    {formatWeekdayShort(dayStr)}
                  </span>
                  <span
                    className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                      isToday
                        ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {dayNum}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Scrollable 24h Time Grid */}
          <div
            ref={gridScrollRef}
            className="relative max-h-[68vh] overflow-y-auto select-none"
          >
            <div
              className="grid"
              style={{ gridTemplateColumns: `56px minmax(0, 1fr)` }}
            >
              {/* Time Gutter */}
              <div className="relative border-r bg-[var(--glass-surface)] backdrop-blur-xl" style={{ height: `${24 * HOUR_HEIGHT}px` }}>
                {HOURS.map((h) => (
                  <div
                    key={h}
                    className="relative border-b border-transparent"
                    style={{ height: `${HOUR_HEIGHT}px` }}
                  >
                    <span className="absolute -top-2 right-2 text-[10px] tabular-nums text-[var(--text-tertiary)]">
                      {h === 0
                        ? ''
                        : formatTimeDisplay(`${String(h).padStart(2, '0')}:00`, timeFormat)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Day Columns Container */}
              <div
                ref={columnsContainerRef}
                className="relative grid"
                style={{
                  gridTemplateColumns: `repeat(${displayedDays.length}, minmax(0, 1fr))`,
                  height: `${24 * HOUR_HEIGHT}px`,
                }}
              >
                {displayedDays.map((dayStr) => {
                  const dayOccs = occurrencesByDate.get(dayStr) || [];
                  const positioned = layoutDayOccurrences(dayOccs);
                  const isToday = dayStr === today;

                  return (
                    <div
                      key={dayStr}
                      onClick={(e) => handleEmptySlotClick(dayStr, e)}
                      className="relative border-r last:border-r-0"
                    >
                      {/* Non-working hours subtle tint */}
                      {workStartMin > 0 && (
                        <div
                          className="pointer-events-none absolute inset-x-0 top-0 bg-[var(--bg-subtle)] opacity-45"
                          style={{ height: `${(workStartMin / 60) * HOUR_HEIGHT}px` }}
                        />
                      )}
                      {workEndMin < 1440 && (
                        <div
                          className="pointer-events-none absolute inset-x-0 bottom-0 bg-[var(--bg-subtle)] opacity-45"
                          style={{ height: `${((1440 - workEndMin) / 60) * HOUR_HEIGHT}px` }}
                        />
                      )}

                      {/* Hour Grid Lines */}
                      {HOURS.map((h) => (
                        <div
                          key={h}
                          className="pointer-events-none border-b border-[var(--border-subtle)]"
                          style={{ height: `${HOUR_HEIGHT}px` }}
                        />
                      ))}

                      {/* Current Time Indicator */}
                      {isToday && (
                        <div
                          className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                          style={{ top: `${(currentMinutesNow / 60) * HOUR_HEIGHT}px` }}
                        >
                          <span className="-ml-1 h-2 w-2 rounded-full bg-[var(--sky)] shadow-[0_0_8px_var(--sky)]" />
                          <span className="h-[1.5px] flex-1 bg-[var(--sky)]" />
                        </div>
                      )}

                      {/* Event Blocks */}
                      {positioned.map(({ occurrence, column, totalColumns, startMinutes, endMinutes }) => {
                        const isDraggingThis = dragState?.occ.id === occurrence.id && dragState.active;
                        const deltaMin = isDraggingThis ? dragState.deltaMinutes : 0;
                        const displayStartMin =
                          isDraggingThis && dragState.type === 'move'
                            ? Math.max(0, startMinutes + deltaMin)
                            : startMinutes;
                        const displayEndMin =
                          isDraggingThis && dragState.type === 'move'
                            ? Math.min(1440, endMinutes + deltaMin)
                            : isDraggingThis && dragState.type === 'resize'
                              ? Math.max(startMinutes + 15, endMinutes + deltaMin)
                              : endMinutes;

                        const topPx = (displayStartMin / 60) * HOUR_HEIGHT;
                        const heightPx = Math.max(22, ((displayEndMin - displayStartMin) / 60) * HOUR_HEIGHT - 2);
                        const widthPct = 100 / totalColumns;
                        const leftPct = column * widthPct;
                        const effStatus = getEffectiveOccurrenceStatus(occurrence);
                        const isDone = effStatus === 'completed';

                        return (
                          <div
                            key={occurrence.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${occurrence.title}, ${occurrence.start_time} to ${occurrence.end_time}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                openEditOccurrenceModal(occurrence);
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setDragState({
                                type: 'move',
                                occ: occurrence,
                                originX: e.clientX,
                                originY: e.clientY,
                                deltaMinutes: 0,
                                deltaDays: 0,
                                active: false,
                              });
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              transform:
                                isDraggingThis && dragState.type === 'move' && dragState.deltaDays !== 0
                                  ? `translateX(${dragState.deltaDays * 100}%)`
                                  : undefined,
                            }}
                            className={`group absolute z-10 flex cursor-grab flex-col justify-between overflow-hidden rounded-xl border border-l-[3px] px-2.5 py-1.5 text-left backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.28),var(--shadow-xs)] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:z-30 hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.42),var(--shadow-sm)] active:cursor-grabbing ${
                              categoryStyles[occurrence.category] || categoryStyles['Deep Work']
                            } ${isDone ? 'opacity-65' : ''}`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                {isDone && <Check className="h-3 w-3 shrink-0 text-[var(--sage)]" />}
                                <span className={`truncate text-[11px] font-semibold leading-tight ${isDone ? 'line-through' : ''}`}>
                                  {occurrence.title}
                                </span>
                              </div>
                              {heightPx >= 36 && (
                                <p className="mt-0.5 truncate text-[10px] tabular-nums text-[var(--text-secondary)]">
                                  {formatTimeDisplay(minutesToTimeString(displayStartMin), timeFormat)} –{' '}
                                  {formatTimeDisplay(minutesToTimeString(displayEndMin), timeFormat)}
                                </p>
                              )}
                            </div>

                            {/* Bottom Resize Handle */}
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setDragState({
                                  type: 'resize',
                                  occ: occurrence,
                                  originX: e.clientX,
                                  originY: e.clientY,
                                  deltaMinutes: 0,
                                  deltaDays: 0,
                                  active: false,
                                });
                              }}
                              title="Drag to resize duration"
                              className="h-2 w-full cursor-ns-resize opacity-0 group-hover:opacity-100"
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MONTH VIEW */}
      {mode === 'month' && (
        <div className="orael-card overflow-hidden">
          <div className="grid grid-cols-7 border-b bg-[var(--glass-surface-strong)] backdrop-blur-xl">
            {displayedDays.slice(0, 7).map((d) => (
              <div
                key={d}
                className="py-2 text-center text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {formatWeekdayShort(d)}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {displayedDays.map((dayStr) => {
              const dayOccs = (occurrencesByDate.get(dayStr) || []).sort((a, b) =>
                a.start_time.localeCompare(b.start_time)
              );
              const isCurrentMonth = dayStr.slice(0, 7) === anchorDate.slice(0, 7);
              const isToday = dayStr === today;
              const dayNum = Number(dayStr.slice(-2));

              return (
                <div
                  key={dayStr}
                  onClick={() =>
                    openCreateTaskModal({
                      prefillDate: dayStr,
                      prefillStartTime: '09:00',
                      prefillEndTime: '10:00',
                    })
                  }
                  className={`min-h-[104px] cursor-pointer border-r border-b p-1.5 transition-colors hover:bg-[var(--bg-hover)] ${
                    !isCurrentMonth ? 'bg-[var(--bg-subtle)]/40 opacity-55' : ''
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAnchorDate(dayStr);
                        setMode('day');
                      }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                        isToday
                          ? 'bg-[var(--accent)] text-[var(--accent-text)] font-semibold'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                      }`}
                    >
                      {dayNum}
                    </button>
                    {dayOccs.length > 0 && (
                      <span className="text-[10px] tabular-nums text-[var(--text-tertiary)]">
                        {dayOccs.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayOccs.slice(0, 3).map((occ) => (
                      <button
                        key={occ.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditOccurrenceModal(occ);
                        }}
                        className={`block w-full truncate rounded border-l-2 px-1.5 py-0.5 text-left text-[10px] font-medium ${
                          categoryStyles[occ.category] || categoryStyles['Deep Work']
                        } ${occ.status === 'completed' ? 'line-through opacity-60' : ''}`}
                      >
                        {occ.start_time} {occ.title}
                      </button>
                    ))}
                    {dayOccs.length > 3 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAnchorDate(dayStr);
                          setMode('day');
                        }}
                        className="px-1 text-[10px] font-medium text-[var(--accent)]"
                      >
                        +{dayOccs.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* AGENDA VIEW */}
      {mode === 'agenda' && (
        <div className="space-y-3">
          {displayedDays.map((dayStr) => {
            const dayOccs = (occurrencesByDate.get(dayStr) || []).sort((a, b) =>
              a.start_time.localeCompare(b.start_time)
            );
            if (dayOccs.length === 0) return null;
            const isToday = dayStr === today;

            return (
              <section key={dayStr} className="orael-card overflow-hidden">
                <div className="flex items-center justify-between border-b bg-[var(--glass-surface-strong)] px-4 py-2.5 backdrop-blur-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {formatWeekdayShort(dayStr)}, {formatDateDisplay(dayStr, dateFormat)}
                    </span>
                    {isToday && (
                      <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        Today
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateTaskModal({ prefillDate: dayStr })}
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                  >
                    + Add block
                  </button>
                </div>
                <ul className="divide-y">
                  {dayOccs.map((occ) => {
                    const isDone = occ.status === 'completed';
                    return (
                      <li
                        key={occ.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            disabled={isDone}
                            onClick={() => void completeOccurrence(occ.id)}
                            aria-label={`Complete ${occ.title}`}
                            className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border ${
                              isDone
                                ? 'border-[var(--sage)] bg-[var(--sage)] text-white'
                                : 'border-[var(--border-strong)]'
                            }`}
                          >
                            {isDone && <Check className="h-3 w-3" />}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openEditOccurrenceModal(occ)}
                              className={`text-left text-xs font-medium hover:underline ${
                                isDone ? 'line-through text-[var(--text-secondary)]' : ''
                              }`}
                            >
                              {occ.title}
                            </button>
                            <p className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                              <Clock className="h-3 w-3" />
                              {formatTimeDisplay(occ.start_time, timeFormat)} –{' '}
                              {formatTimeDisplay(occ.end_time, timeFormat)}
                              <span>· {occ.category}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] capitalize text-[var(--text-tertiary)]">
                          {occ.status.replace('_', ' ')}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
