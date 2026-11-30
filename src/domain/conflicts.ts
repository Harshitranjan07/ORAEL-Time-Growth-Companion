import type { TaskOccurrence } from '../types/domain.ts';

const NON_BLOCKING_STATUSES = new Set(['skipped', 'rescheduled']);

export function findConflictingOccurrences(
  candidateStartISO: string,
  candidateEndISO: string,
  occurrences: TaskOccurrence[],
  excludeOccurrenceId?: string
): TaskOccurrence[] {
  const candStart = new Date(candidateStartISO).getTime();
  const candEnd = new Date(candidateEndISO).getTime();

  return occurrences.filter((occ) => {
    if (excludeOccurrenceId && occ.id === excludeOccurrenceId) return false;
    if (NON_BLOCKING_STATUSES.has(occ.status)) return false;
    const occStart = new Date(occ.scheduled_start).getTime();
    const occEnd = new Date(occ.scheduled_end).getTime();
    return candStart < occEnd && candEnd > occStart;
  });
}

export interface PositionedOccurrence {
  occurrence: TaskOccurrence;
  column: number;
  totalColumns: number;
  startMinutes: number;
  endMinutes: number;
}

/**
 * Interval-graph layout engine so overlapping calendar blocks appear neatly side-by-side
 * instead of occluding one another.
 */
export function layoutDayOccurrences(occurrences: TaskOccurrence[]): PositionedOccurrence[] {
  if (occurrences.length === 0) return [];

  const items = occurrences
    .map((occ) => {
      const [sh, sm] = occ.start_time.split(':').map(Number);
      const [eh, em] = occ.end_time.split(':').map(Number);
      const startMinutes = (sh || 0) * 60 + (sm || 0);
      let endMinutes = (eh || 0) * 60 + (em || 0);
      if (endMinutes <= startMinutes) endMinutes = Math.min(1440, startMinutes + 45);
      return {
        occurrence: occ,
        startMinutes,
        endMinutes: Math.max(startMinutes + 20, endMinutes),
      };
    })
    .sort((a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes);

  // Build collision clusters
  const clusters: (typeof items)[] = [];
  let currentCluster: typeof items = [];
  let clusterMaxEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMinutes < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMinutes;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedOccurrence[] = [];

  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    const assigned: Array<{ item: (typeof items)[number]; column: number }> = [];

    for (const item of cluster) {
      let colIndex = columnEnds.findIndex((end) => end <= item.startMinutes);
      if (colIndex === -1) {
        colIndex = columnEnds.length;
        columnEnds.push(item.endMinutes);
      } else {
        columnEnds[colIndex] = item.endMinutes;
      }
      assigned.push({ item, column: colIndex });
    }

    const totalColumns = Math.max(1, columnEnds.length);
    for (const entry of assigned) {
      positioned.push({
        occurrence: entry.item.occurrence,
        column: entry.column,
        totalColumns,
        startMinutes: entry.item.startMinutes,
        endMinutes: entry.item.endMinutes,
      });
    }
  }

  return positioned;
}
