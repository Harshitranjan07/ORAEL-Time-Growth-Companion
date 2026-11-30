import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Bell, Download, LogOut, Sparkles, Trash2 } from 'lucide-react';
import { useOrael } from '../context/OraelContext.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { COMMON_TIMEZONES, detectLocalTimezone } from '../domain/temporal.ts';
import { backend, backendMode } from '../services/backend.ts';
import { getNotificationPermissionState } from '../services/notifications.ts';
import type { DateFormat, ThemePreference, TimeFormat } from '../types/domain.ts';

export function SettingsView() {
  const {
    workspace,
    updateProfile,
    updatePreferences,
    enableBrowserNotifications,
    loadSampleWorkspace,
    clearSampleWorkspace,
    hasSampleData,
    pushToast,
    signOut,
  } = useOrael();

  if (!workspace) return null;
  const { profile, preferences } = workspace;

  const [fullName, setFullName] = useState(profile.full_name);
  const [bio, setBio] = useState(profile.bio);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [permState, setPermState] = useState(() => getNotificationPermissionState());
  const [confirmClearSample, setConfirmClearSample] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({ full_name: fullName.trim(), bio: bio.trim() });
      pushToast({ tone: 'success', title: 'Profile updated' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await backend.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      pushToast({ tone: 'success', title: 'Password updated' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Password update failed',
        message: err instanceof Error ? err.message : 'Check your current password.',
      });
    } finally {
      setChangingPw(false);
    }
  };

  const handleExportJson = async () => {
    const data = await backend.exportWorkspaceData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orael-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', title: 'Exported JSON backup' });
  };

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Title',
      'Category',
      'Priority',
      'Start',
      'End',
      'Status',
      'Punctuality',
      'DelayMinutes',
      'ActualCompletedAt',
      'IsSample',
    ];
    const rows = workspace.occurrences.map((o) =>
      [
        o.occurrence_date,
        `"${o.title.replace(/"/g, '""')}"`,
        o.category,
        o.priority,
        o.start_time,
        o.end_time,
        o.status,
        o.punctuality_status,
        o.delay_minutes ?? '',
        o.actual_completed_at ?? '',
        o.is_sample,
      ].join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orael-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', title: 'Exported CSV history' });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Settings</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Profile, timezone, scheduling preferences, notifications, and data ownership.
        </p>
      </header>

      {/* Profile */}
      <section className="orael-card p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Profile</h2>
        <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="st-name" className="mb-1 block text-xs font-medium">
                Full name
              </label>
              <input
                id="st-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="st-email" className="mb-1 block text-xs font-medium">
                Email
              </label>
              <input
                id="st-email"
                type="email"
                disabled
                value={profile.email}
                className="w-full rounded-lg border bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="st-bio" className="mb-1 block text-xs font-medium">
              Personal focus note
            </label>
            <input
              id="st-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="What are you optimizing this season?"
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="orael-btn-primary rounded-lg px-3.5 py-1.5 text-xs"
            >
              {savingProfile ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </section>

      {/* Time, Calendar & Theme Preferences */}
      <section className="orael-card space-y-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Time, Formatting & Appearance
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="st-tz" className="text-xs font-medium">
                Timezone
              </label>
              <button
                type="button"
                onClick={() => void updatePreferences({ timezone: detectLocalTimezone() })}
                className="text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                Auto-detect
              </button>
            </div>
            <select
              id="st-tz"
              value={preferences.timezone}
              onChange={(e) => void updatePreferences({ timezone: e.target.value })}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="st-date-fmt" className="mb-1 block text-xs font-medium">
              Date format
            </label>
            <select
              id="st-date-fmt"
              value={preferences.date_format}
              onChange={(e) =>
                void updatePreferences({ date_format: e.target.value as DateFormat })
              }
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              <option value="MMM d, yyyy">Nov 30, 2026 (MMM d, yyyy)</option>
              <option value="dd/MM/yyyy">30/11/2026 (dd/MM/yyyy)</option>
              <option value="MM/dd/yyyy">11/30/2026 (MM/dd/yyyy)</option>
              <option value="yyyy-MM-dd">2026-11-30 (ISO)</option>
            </select>
          </div>

          <div>
            <label htmlFor="st-time-fmt" className="mb-1 block text-xs font-medium">
              Time format
            </label>
            <select
              id="st-time-fmt"
              value={preferences.time_format}
              onChange={(e) =>
                void updatePreferences({ time_format: e.target.value as TimeFormat })
              }
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              <option value="12h">12-hour (7:30 PM)</option>
              <option value="24h">24-hour (19:30)</option>
            </select>
          </div>

          <div>
            <label htmlFor="st-week-start" className="mb-1 block text-xs font-medium">
              Week starts on
            </label>
            <select
              id="st-week-start"
              value={preferences.week_start}
              onChange={(e) =>
                void updatePreferences({ week_start: Number(e.target.value) as 0 | 1 | 6 })
              }
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
              <option value={6}>Saturday</option>
            </select>
          </div>

          <div>
            <label htmlFor="st-grace" className="mb-1 block text-xs font-medium">
              Punctuality grace period (minutes)
            </label>
            <input
              id="st-grace"
              type="number"
              min={0}
              max={60}
              value={preferences.grace_period_minutes}
              onChange={(e) =>
                void updatePreferences({
                  grace_period_minutes: Math.max(0, Math.min(60, Number(e.target.value))),
                })
              }
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="st-def-rem" className="mb-1 block text-xs font-medium">
              Default reminder lead time
            </label>
            <select
              id="st-def-rem"
              value={preferences.default_reminder_minutes}
              onChange={(e) =>
                void updatePreferences({ default_reminder_minutes: Number(e.target.value) })
              }
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              <option value={0}>At start time</option>
              <option value={5}>5 minutes before</option>
              <option value={10}>10 minutes before</option>
              <option value={15}>15 minutes before</option>
              <option value={30}>30 minutes before</option>
            </select>
          </div>
        </div>

        {/* 3-State Theme Selector */}
        <div className="border-t pt-4">
          <span className="mb-2 block text-xs font-medium">Theme preference</span>
          <div className="orael-glass-pill grid grid-cols-3 gap-1 rounded-xl p-1">
            {(
              [
                ['system', 'System'],
                ['light', 'Light'],
                ['dark', 'Dark'],
              ] as const
            ).map(([val, label]) => {
              const active = preferences.theme === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => void updatePreferences({ theme: val as ThemePreference })}
                  className={`relative rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="settings-theme-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="orael-glass absolute inset-0 rounded-lg"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Notifications & Push */}
      <section className="orael-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Smart Notifications & Web Push
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Permission status: <strong className="capitalize">{permState}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void enableBrowserNotifications().then((next) => setPermState(next));
              }}
              className="orael-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
            >
              <Bell className="h-3.5 w-3.5" />
              {permState === 'granted' ? 'Sync Push Subscription' : 'Enable Browser Notifications'}
            </button>
            {backendMode === 'local' && permState === 'granted' && (
              <button
                type="button"
                onClick={() => {
                  void backend.sendTestPush().then(() =>
                    pushToast({ tone: 'info', title: 'Test push dispatched' })
                  );
                }}
                className="orael-btn-ghost border px-3 py-1.5 text-xs font-medium"
              >
                Send test push
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ['notifications_enabled', 'Enable reminder engine'],
              ['notify_upcoming', 'Upcoming task reminders'],
              ['notify_overdue', 'Overdue task alerts'],
              ['notify_routine_ending', 'Routine-ending reminders'],
              ['notify_daily_summary', 'Daily schedule summary'],
              ['notify_weekly_summary', 'Weekly performance summary'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(preferences[key])}
                onChange={(e) =>
                  void updatePreferences({ [key]: e.target.checked })
                }
              />
            </label>
          ))}
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
          Browser notifications require explicit user permission and HTTPS (or <code className="font-mono">localhost</code>). Background Web Push when the tab is closed uses VAPID keys and the registered Service Worker (<code className="font-mono">/sw.js</code>).
        </p>
      </section>

      {/* Data & Sample Workspace */}
      <section className="orael-card space-y-3 p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Data Export & Sample Workspace
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="orael-btn-ghost inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="orael-btn-ghost inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV History
          </button>
          {!hasSampleData ? (
            <button
              type="button"
              onClick={() => void loadSampleWorkspace()}
              className="orael-btn-ghost inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              Load Sample Workspace
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearSample(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--rose)]/30 px-3 py-1.5 text-xs font-medium text-[var(--rose)] hover:bg-[var(--rose-soft)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Sample Data
            </button>
          )}
        </div>
      </section>

      {/* Account Management */}
      <section className="orael-card space-y-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Account & Security</h2>
        <form onSubmit={handlePasswordChange} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {backendMode === 'local' && (
            <input
              type="password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="rounded-lg border px-3 py-2 text-xs"
            />
          )}
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (8+ chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded-lg border px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={changingPw}
            className="orael-btn-ghost border px-3 py-2 text-xs font-medium"
          >
            {changingPw ? 'Updating…' : 'Update password'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <button
            type="button"
            onClick={() => void signOut()}
            className="orael-btn-ghost inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>

          {backendMode === 'local' && (
            <button
              type="button"
              onClick={() => setConfirmDeleteAccount(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--rose)] hover:bg-[var(--rose-soft)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete account
            </button>
          )}
        </div>
      </section>

      {/* About ORAEL Section */}
      <section className="orael-glass rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-glass)] bg-[var(--bg-glass-subtle)] shadow-sm">
            <Sparkles className="h-5 w-5 text-[var(--sky)]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-[var(--fg-primary)]">About ORAEL</h3>
            <p className="text-xs text-[var(--fg-muted)]">Make time feel intentional.</p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
          ORAEL is an intelligent personal time-management and goal-analysis workspace engineered for high-focus builders. 
          Unlike standard checklists or static calendars, ORAEL introduces immutable routine versioning, punctuality delay metrics, 
          and milestone-grounded goal trajectories wrapped in an Apple Liquid Glass and pure OLED dark interface.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="rounded-lg bg-[var(--bg-glass-subtle)] border border-[var(--border-glass)] p-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-[var(--fg-muted)]">Version</span>
            <span className="text-xs font-semibold text-[var(--fg-primary)]">v1.0.0 Stable</span>
          </div>
          <div className="rounded-lg bg-[var(--bg-glass-subtle)] border border-[var(--border-glass)] p-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-[var(--fg-muted)]">Engine</span>
            <span className="text-xs font-semibold text-[var(--fg-primary)]">Temporal & SQLite</span>
          </div>
          <div className="rounded-lg bg-[var(--bg-glass-subtle)] border border-[var(--border-glass)] p-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-[var(--fg-muted)]">Theme</span>
            <span className="text-xs font-semibold text-[var(--fg-primary)]">Liquid Glass OLED</span>
          </div>
          <div className="rounded-lg bg-[var(--bg-glass-subtle)] border border-[var(--border-glass)] p-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-[var(--fg-muted)]">License</span>
            <span className="text-xs font-semibold text-[var(--fg-primary)]">MIT Open Source</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[11px] text-[var(--fg-muted)]">
          <span>Crafted with intention by Harshit Ranjan</span>
          <a
            href="https://github.com/Harshitranjan07/ORAEL-Time-Growth-Companion"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[var(--sky)] hover:underline"
          >
            GitHub Repository →
          </a>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearSample}
        title="Clear all sample data?"
        description="Removes all sample goals, routines, and demo task history while keeping every personal item you created."
        confirmLabel="Clear sample data"
        onCancel={() => setConfirmClearSample(false)}
        onConfirm={() => {
          setConfirmClearSample(false);
          void clearSampleWorkspace();
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Permanently delete your account?"
        description="This permanently erases your profile, goals, routines, tasks, and analytics history. This cannot be undone."
        confirmLabel="Delete account"
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={() => {
          setConfirmDeleteAccount(false);
          void backend.deleteAccount().then(() => signOut());
        }}
      />
    </div>
  );
}
