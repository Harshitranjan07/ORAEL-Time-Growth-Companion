import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import { useOrael } from '../context/OraelContext.tsx';
import { PerspectiveCard } from '../components/ui/PerspectiveCard.tsx';
import { buildAnalyticsBundle } from '../domain/analytics.ts';

export function AnalyticsView() {
  const { workspace } = useOrael();
  const [sourceMode, setSourceMode] = useState<'auto' | 'real' | 'sample'>('auto');

  if (!workspace) return null;
  const { occurrences, preferences } = workspace;

  const bundle = useMemo(
    () => buildAnalyticsBundle(occurrences, preferences.timezone, sourceMode),
    [occurrences, preferences.timezone, sourceMode]
  );

  const monthDelta =
    bundle.previousMonthMetrics.scheduledCount > 0
      ? bundle.monthlyMetrics.completionRatePct - bundle.previousMonthMetrics.completionRatePct
      : null;

  const piePalette = ['#8B5CF6', '#38BDF8', '#1E3A8A', '#A78BFA', '#0284C7', '#64748B'];

  const heatmapColor = (rate: number, scheduled: number) => {
    if (scheduled === 0) return 'bg-[var(--bg-subtle)] text-[var(--text-tertiary)]';
    if (rate >= 85) return 'bg-gradient-to-br from-[var(--accent)] to-[var(--sky)] text-white';
    if (rate >= 60) return 'bg-[var(--accent-soft)] text-[var(--text-primary)]';
    if (rate >= 30) return 'bg-[var(--sky-soft)] text-[var(--sky)]';
    return 'bg-[var(--rose-soft)] text-[var(--rose)]';
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Productivity Analytics</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Real execution records, punctuality within your {preferences.grace_period_minutes}m grace window, and historical trends.
          </p>
        </div>

        {bundle.sampleCount > 0 && (
          <div className="orael-glass-pill flex items-center gap-1 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => setSourceMode('real')}
              className={`relative rounded-lg px-3 py-1.5 font-medium transition-colors ${
                !bundle.isShowingSamplePreview
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {!bundle.isShowingSamplePreview && (
                <motion.span
                  layoutId="analytics-source-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="orael-glass absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">Personal ({bundle.realCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('sample')}
              className={`relative rounded-lg px-3 py-1.5 font-medium transition-colors ${
                bundle.isShowingSamplePreview
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {bundle.isShowingSamplePreview && (
                <motion.span
                  layoutId="analytics-source-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="orael-glass absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">Sample Preview ({bundle.sampleCount})</span>
            </button>
          </div>
        )}
      </header>

      {bundle.isShowingSamplePreview && (
        <div className="flex items-start gap-2.5 rounded-lg border bg-[var(--bg-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>
            {bundle.hasRealData
              ? 'Viewing Sample Preview data. Switch to Personal above for your actual metrics.'
              : 'Viewing Sample Preview analytics for demonstration. Your personal analytics remain empty until you schedule and complete your own tasks.'}
          </span>
        </div>
      )}

      {/* Daily / Weekly / Monthly Summary Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            title: 'Today',
            m: bundle.todayMetrics,
            sub: `${Math.round(bundle.todayMetrics.completedMinutes / 60 * 10) / 10}h / ${Math.round(bundle.todayMetrics.plannedMinutes / 60 * 10) / 10}h planned`,
          },
          {
            title: 'Last 7 Days',
            m: bundle.weeklyMetrics,
            sub: `${bundle.weeklyMetrics.completedCount} completed · ${bundle.weeklyMetrics.missedCount} missed · ${bundle.weeklyMetrics.rescheduledCount} rescheduled`,
          },
          {
            title: 'Last 30 Days',
            m: bundle.monthlyMetrics,
            sub:
              monthDelta !== null
                ? `${monthDelta >= 0 ? '+' : ''}${monthDelta}% vs previous 30 days`
                : `${bundle.monthlyMetrics.completedCount} sessions completed`,
          },
        ].map((card) => (
          <PerspectiveCard key={card.title} className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">{card.title}</p>
            <div className="mt-2 flex items-baseline justify-between">
              <div>
                <span className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {card.m.completionRatePct}%
                </span>
                <span className="ml-1.5 text-[11px] text-[var(--text-secondary)]">completion</span>
              </div>
              <div>
                <span className="text-base font-semibold tabular-nums text-[var(--sage)]">
                  {card.m.completedCount > 0 ? `${card.m.punctualityRatePct}%` : '—'}
                </span>
                <span className="ml-1 text-[11px] text-[var(--text-secondary)]">on-time</span>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-tertiary)]">{card.sub}</p>
          </PerspectiveCard>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Weekly Completion Bar Chart */}
        <section className="orael-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Weekly Completion Breakdown
          </h2>
          <p className="mb-4 text-[11px] text-[var(--text-secondary)]">
            Completed vs missed and skipped across the past 7 days
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bundle.weeklySeries} barSize={16}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--glass-surface-strong)',
                    backdropFilter: 'blur(28px) saturate(210%)',
                    WebkitBackdropFilter: 'blur(28px) saturate(210%)',
                    borderColor: 'var(--glass-border)',
                    borderRadius: '14px',
                    boxShadow: 'var(--glass-highlight), var(--shadow-sm)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="completed" name="Completed" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="missed" name="Missed" fill="var(--sky)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Punctuality Trend Line */}
        <section className="orael-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Punctuality & Completion Trend
          </h2>
          <p className="mb-4 text-[11px] text-[var(--text-secondary)]">
            Daily on-time rate vs completion rate (%)
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={bundle.weeklySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--glass-surface-strong)',
                    backdropFilter: 'blur(28px) saturate(210%)',
                    WebkitBackdropFilter: 'blur(28px) saturate(210%)',
                    borderColor: 'var(--glass-border)',
                    borderRadius: '14px',
                    boxShadow: 'var(--glass-highlight), var(--shadow-sm)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="completionRatePct"
                  name="Completion %"
                  stroke="var(--accent)"
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="punctualityRatePct"
                  name="Punctuality %"
                  stroke="var(--sky)"
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 30-Day Consistency Heatmap + Time Distribution */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="orael-card p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                30-Day Consistency Heatmap
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Daily completion intensity over the past month
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <span>
                Weekdays: <strong>{bundle.weekdayVsWeekend.weekdayCompletionPct}%</strong>
              </span>
              <span>
                Weekends: <strong>{bundle.weekdayVsWeekend.weekendCompletionPct}%</strong>
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-10 gap-2">
            {bundle.monthlyHeatmap.map((day, idx) => (
              <motion.div
                key={day.date}
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: 0.25,
                  delay: Math.min(idx * 0.01, 0.25),
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={{ scale: 1.08 }}
                title={`${day.date}: ${day.completed}/${day.scheduled} (${day.completionRatePct}%)`}
                className={`flex aspect-square items-center justify-center rounded-lg border border-white/10 text-[10px] font-medium tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-shadow hover:shadow-[var(--shadow-xs)] ${heatmapColor(
                  day.completionRatePct,
                  day.scheduled
                )}`}
              >
                {day.date.slice(-2)}
              </motion.div>
            ))}
          </div>

          {/* Time-of-Day Slot Table */}
          <div className="mt-5 border-t pt-4">
            <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
              Time-of-Day Consistency & Delays
            </h3>
            <div className="space-y-2">
              {bundle.timeSlots.map((slot) => (
                <div key={slot.slot} className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">{slot.label}</span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-[var(--text-tertiary)]">
                      {slot.totalResolved} resolved
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {slot.totalResolved > 0 ? `${slot.completionRatePct}%` : '—'}
                    </span>
                    {slot.avgDelayMinutes > 0 && (
                      <span className="text-[11px] text-[var(--amber)]">
                        +{slot.avgDelayMinutes}m avg delay
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Time Distribution & Insights */}
        <section className="orael-card flex flex-col justify-between p-5 lg:col-span-5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Time Invested by Category
            </h2>
            <p className="mb-3 text-[11px] text-[var(--text-secondary)]">
              Completed hours distribution (last 30 days)
            </p>
            {bundle.categoryDistribution.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                Complete scheduled blocks to view category distribution.
              </p>
            ) : (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={bundle.categoryDistribution}
                      dataKey="minutes"
                      nameKey="category"
                      innerRadius={45}
                      outerRadius={68}
                      paddingAngle={2}
                    >
                      {bundle.categoryDistribution.map((entry, idx) => (
                        <Cell key={entry.category} fill={piePalette[idx % piePalette.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => `${(Number(val) / 60).toFixed(1)}h`}
                      contentStyle={{
                        backgroundColor: 'var(--glass-surface-strong)',
                        backdropFilter: 'blur(28px) saturate(210%)',
                        WebkitBackdropFilter: 'blur(28px) saturate(210%)',
                        borderColor: 'var(--glass-border)',
                        borderRadius: '14px',
                        boxShadow: 'var(--glass-highlight), var(--shadow-sm)',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="mt-2 space-y-1.5">
              {bundle.categoryDistribution.map((item, idx) => (
                <div key={item.category} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: piePalette[idx % piePalette.length] }}
                    />
                    {item.category}
                  </span>
                  <span className="tabular-nums font-medium">
                    {(item.minutes / 60).toFixed(1)}h ({item.completedCount})
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 border-t pt-4">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Pattern Insights
            </h3>
            {bundle.insights.length === 0 ? (
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                ORAEL only surfaces behavioral insights once enough resolved sessions exist across time windows (minimum 5 sessions per window).
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
                {bundle.insights.map((ins, i) => (
                  <li key={i} className="leading-relaxed">
                    • {ins}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
