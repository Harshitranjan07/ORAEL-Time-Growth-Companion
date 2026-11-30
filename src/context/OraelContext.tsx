import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AuthSession,
  EditScope,
  Goal,
  OraelNotification,
  Priority,
  Profile,
  RoutineStatus,
  TaskOccurrence,
  UserPreferences,
  WorkspaceSnapshot,
} from '../types/domain.ts';
import {
  backend,
  type CreateRoutineInput,
  type CreateTaskInput,
  type UpdateRoutineVersionInput,
} from '../services/backend.ts';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient.ts';
import {
  evaluateDueNotifications,
  registerOraelServiceWorker,
  requestNotificationPermissionAndSubscribe,
  showBrowserNotification,
} from '../services/notifications.ts';
import { applyThemeMeta } from '../components/ui/ThemeToggle.tsx';
import type { ToastItem } from '../components/ui/ToastRegion.tsx';

export type AppView =
  | 'overview'
  | 'calendar'
  | 'goals'
  | 'routines'
  | 'tasks'
  | 'analytics'
  | 'settings';

export interface TaskModalDraft {
  mode: 'create' | 'edit';
  occurrence?: TaskOccurrence;
  prefillDate?: string;
  prefillStartTime?: string;
  prefillEndTime?: string;
  prefillGoalId?: string | null;
}

interface OraelContextValue {
  session: AuthSession | null;
  authLoading: boolean;
  workspaceLoading: boolean;
  workspace: WorkspaceSnapshot | null;
  activeView: AppView;
  setActiveView: (v: AppView) => void;
  calendarSelectedDate: string | null;
  setCalendarSelectedDate: (d: string | null) => void;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  taskModal: TaskModalDraft | null;
  openCreateTaskModal: (prefill?: Partial<TaskModalDraft>) => void;
  openEditOccurrenceModal: (occ: TaskOccurrence) => void;
  closeTaskModal: () => void;
  rescheduleTarget: TaskOccurrence | null;
  setRescheduleTarget: (occ: TaskOccurrence | null) => void;
  goalModalOpen: boolean;
  setGoalModalOpen: (v: boolean) => void;
  routineModalOpen: boolean;
  setRoutineModalOpen: (v: boolean) => void;
  notificationsOpen: boolean;
  setNotificationsOpen: (v: boolean) => void;
  unreadNotificationsCount: number;
  hasSampleData: boolean;
  // Actions
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  enableBrowserNotifications: () => Promise<NotificationPermission | 'unsupported'>;
  createTask: (input: CreateTaskInput) => Promise<void>;
  completeOccurrence: (occId: string, completedAt?: string) => Promise<void>;
  skipOccurrence: (occId: string) => Promise<void>;
  startOccurrence: (occId: string) => Promise<void>;
  rescheduleOccurrence: (
    occId: string,
    date: string,
    startTime: string,
    endTime: string
  ) => Promise<void>;
  updateOccurrence: (
    occId: string,
    scope: EditScope,
    patch: Parameters<typeof backend.updateOccurrence>[2]
  ) => Promise<void>;
  deleteOccurrence: (occId: string, scope: EditScope) => Promise<void>;
  createGoal: (input: {
    title: string;
    description?: string;
    category?: string;
    start_date?: string;
    target_date?: string | null;
    priority?: Priority;
    milestones?: Array<{ title: string; target_date?: string | null }>;
  }) => Promise<void>;
  updateGoal: (goalId: string, patch: Partial<Goal>) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  addMilestone: (goalId: string, title: string, targetDate?: string | null) => Promise<void>;
  toggleMilestone: (milestoneId: string, isCompleted: boolean) => Promise<void>;
  deleteMilestone: (milestoneId: string) => Promise<void>;
  createRoutine: (input: CreateRoutineInput) => Promise<void>;
  updateRoutineVersion: (routineId: string, input: UpdateRoutineVersionInput) => Promise<void>;
  setRoutineStatus: (routineId: string, status: RoutineStatus) => Promise<void>;
  deleteRoutine: (routineId: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  loadSampleWorkspace: () => Promise<void>;
  clearSampleWorkspace: () => Promise<void>;
  ensureCalendarWindow: (windowStart: string, windowEnd: string) => Promise<void>;
}

const OraelContext = createContext<OraelContextValue | null>(null);

export function OraelProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);

  const [activeView, setActiveView] = useState<AppView>('overview');
  const [calendarSelectedDate, setCalendarSelectedDate] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [taskModal, setTaskModal] = useState<TaskModalDraft | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<TaskOccurrence | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const seenNotifDedupeRef = useRef<Set<string>>(new Set());

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadWorkspace = useCallback(async () => {
    setWorkspaceLoading(true);
    try {
      const snap = await backend.getWorkspace();
      setWorkspace(snap);
      if (snap.preferences?.theme) {
        applyThemeMeta(snap.preferences.theme);
      }
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Unable to load workspace',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setWorkspaceLoading(false);
    }
  }, [pushToast]);

  // Restore session on boot + listen for Supabase auth changes + SW messages
  useEffect(() => {
    let mounted = true;
    void registerOraelServiceWorker();

    (async () => {
      try {
        const s = await backend.restoreSession();
        if (!mounted) return;
        setSession(s);
        if (s) {
          await loadWorkspace();
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();

    let unsubscribeSupabase: (() => void) | undefined;
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      const { data } = sb.auth.onAuthStateChange((_event, sbSession) => {
        if (!sbSession) {
          setSession(null);
          setWorkspace(null);
        }
      });
      unsubscribeSupabase = () => data.subscription.unsubscribe();
    }

    const onSwMsg = (event: MessageEvent) => {
      if (event.data?.type === 'ORAEL_NOTIFICATION_CLICK') {
        setActiveView('calendar');
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMsg);

    return () => {
      mounted = false;
      unsubscribeSupabase?.();
      navigator.serviceWorker?.removeEventListener('message', onSwMsg);
    };
  }, [loadWorkspace]);

  // Active timezone-aware client notification scheduler (15s interval)
  useEffect(() => {
    if (!workspace || !session) return;

    const tick = async () => {
      const candidates = evaluateDueNotifications(
        workspace.occurrences,
        workspace.tasks,
        workspace.notifications,
        workspace.preferences
      );
      for (const c of candidates) {
        if (seenNotifDedupeRef.current.has(c.dedupe_key)) continue;
        seenNotifDedupeRef.current.add(c.dedupe_key);
        try {
          const updated = await backend.createNotification(c);
          setWorkspace((prev) => (prev ? { ...prev, notifications: updated } : prev));
          await showBrowserNotification(`ORAEL · ${c.title}`, c.body, c.dedupe_key, c.action_url);
        } catch {
          // ignore transient sync error
        }
      }
    };

    void tick();
    const interval = setInterval(() => {
      void tick();
    }, 15_000);
    return () => clearInterval(interval);
  }, [workspace, session]);

  const signIn = async (email: string, password: string) => {
    const s = await backend.signIn(email, password);
    setSession(s);
    await loadWorkspace();
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const s = await backend.signUp(email, password, fullName);
    setSession(s);
    await loadWorkspace();
  };

  const signInDemo = async () => {
    const s = await backend.signInDemo();
    setSession(s);
    await loadWorkspace();
    pushToast({
      tone: 'info',
      title: 'Demo workspace loaded',
      message: 'Sample routines and analytics preview are ready.',
    });
  };

  const signOut = async () => {
    await backend.signOut();
    setSession(null);
    setWorkspace(null);
    setActiveView('overview');
  };

  const applySnap = (snap: WorkspaceSnapshot) => {
    setWorkspace(snap);
  };

  const updateProfile = async (patch: Partial<Profile>) => {
    const updated = await backend.updateProfile(patch);
    setWorkspace((prev) => (prev ? { ...prev, profile: updated } : prev));
  };

  const updatePreferences = async (patch: Partial<UserPreferences>) => {
    const updated = await backend.updatePreferences(patch);
    if (patch.theme) applyThemeMeta(patch.theme);
    setWorkspace((prev) => (prev ? { ...prev, preferences: updated } : prev));
  };

  const enableBrowserNotifications = async () => {
    const result = await requestNotificationPermissionAndSubscribe(
      () => backend.getVapidPublicKey(),
      (sub) => backend.savePushSubscription(sub)
    );
    if (result.permission === 'granted') {
      await updatePreferences({ notifications_enabled: true });
      pushToast({
        tone: 'success',
        title: 'Notifications enabled',
        message: result.pushSubscribed
          ? 'Browser & background push notifications are active.'
          : 'Browser notifications are active while ORAEL is open.',
      });
    } else if (result.permission === 'denied') {
      pushToast({
        tone: 'error',
        title: 'Permission blocked by browser',
        message: 'Allow notifications in your browser site settings to receive reminders.',
      });
    }
    return result.permission;
  };

  const createTask = async (input: CreateTaskInput) => {
    const snap = await backend.createTask(input);
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Scheduled', message: input.title });
  };

  const completeOccurrence = async (occId: string, completedAt?: string) => {
    const snap = await backend.completeOccurrence(occId, completedAt);
    applySnap(snap);
    const done = snap.occurrences.find((o) => o.id === occId);
    const puncText =
      done?.punctuality_status === 'late' && done.delay_minutes
        ? `Completed (+${done.delay_minutes}m after start)`
        : 'Completed on time';
    pushToast({ tone: 'success', title: done?.title || 'Task completed', message: puncText });
  };

  const skipOccurrence = async (occId: string) => {
    const snap = await backend.skipOccurrence(occId);
    applySnap(snap);
    pushToast({ tone: 'info', title: 'Marked as skipped' });
  };

  const startOccurrence = async (occId: string) => {
    const snap = await backend.startOccurrence(occId);
    applySnap(snap);
  };

  const rescheduleOccurrence = async (
    occId: string,
    date: string,
    startTime: string,
    endTime: string
  ) => {
    const snap = await backend.rescheduleOccurrence(occId, date, startTime, endTime);
    applySnap(snap);
    pushToast({
      tone: 'success',
      title: 'Rescheduled',
      message: `Moved to ${date} at ${startTime}.`,
    });
  };

  const updateOccurrence = async (
    occId: string,
    scope: EditScope,
    patch: Parameters<typeof backend.updateOccurrence>[2]
  ) => {
    const snap = await backend.updateOccurrence(occId, scope, patch);
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Schedule updated' });
  };

  const deleteOccurrence = async (occId: string, scope: EditScope) => {
    const snap = await backend.deleteOccurrence(occId, scope);
    applySnap(snap);
    pushToast({ tone: 'info', title: 'Removed from schedule' });
  };

  const createGoal = async (input: Parameters<typeof backend.createGoal>[0]) => {
    const snap = await backend.createGoal(input);
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Goal created', message: input.title });
  };

  const updateGoal = async (goalId: string, patch: Partial<Goal>) => {
    const snap = await backend.updateGoal(goalId, patch);
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Goal updated' });
  };

  const deleteGoal = async (goalId: string) => {
    const snap = await backend.deleteGoal(goalId);
    applySnap(snap);
    pushToast({ tone: 'info', title: 'Goal deleted' });
  };

  const addMilestone = async (goalId: string, title: string, targetDate?: string | null) => {
    const snap = await backend.addMilestone(goalId, { title, target_date: targetDate ?? null });
    applySnap(snap);
  };

  const toggleMilestone = async (milestoneId: string, isCompleted: boolean) => {
    const snap = await backend.toggleMilestone(milestoneId, isCompleted);
    applySnap(snap);
  };

  const deleteMilestone = async (milestoneId: string) => {
    const snap = await backend.deleteMilestone(milestoneId);
    applySnap(snap);
  };

  const createRoutine = async (input: CreateRoutineInput) => {
    const snap = await backend.createRoutine(input);
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Routine created', message: input.title });
  };

  const updateRoutineVersion = async (routineId: string, input: UpdateRoutineVersionInput) => {
    const snap = await backend.updateRoutineVersion(routineId, input);
    applySnap(snap);
    pushToast({
      tone: 'success',
      title: 'New routine version saved',
      message: 'Historical performance from previous versions has been preserved.',
    });
  };

  const setRoutineStatus = async (routineId: string, status: RoutineStatus) => {
    const snap = await backend.setRoutineStatus(routineId, status);
    applySnap(snap);
    pushToast({ tone: 'info', title: `Routine ${status}` });
  };

  const deleteRoutine = async (routineId: string) => {
    const snap = await backend.deleteRoutine(routineId);
    applySnap(snap);
    pushToast({ tone: 'info', title: 'Routine deleted' });
  };

  const markNotificationRead = async (id: string) => {
    const notifications = await backend.markNotificationRead(id);
    setWorkspace((prev) => (prev ? { ...prev, notifications } : prev));
  };

  const markAllNotificationsRead = async () => {
    const notifications = await backend.markAllNotificationsRead();
    setWorkspace((prev) => (prev ? { ...prev, notifications } : prev));
  };

  const deleteNotification = async (id: string) => {
    const notifications = await backend.deleteNotification(id);
    setWorkspace((prev) => (prev ? { ...prev, notifications } : prev));
  };

  const loadSampleWorkspace = async () => {
    const snap = await backend.loadSampleWorkspace();
    applySnap(snap);
    pushToast({
      tone: 'info',
      title: 'Sample workspace added',
      message: 'Sample records are labeled separately from personal performance.',
    });
  };

  const clearSampleWorkspace = async () => {
    const snap = await backend.clearSampleWorkspace();
    applySnap(snap);
    pushToast({ tone: 'success', title: 'Sample data cleared' });
  };

  const ensureCalendarWindow = async (windowStart: string, windowEnd: string) => {
    const snap = await backend.ensureWindow(windowStart, windowEnd);
    applySnap(snap);
  };

  const unreadNotificationsCount = useMemo(
    () => (workspace?.notifications ?? []).filter((n: OraelNotification) => !n.read_at).length,
    [workspace?.notifications]
  );

  const hasSampleData = useMemo(() => {
    if (!workspace) return false;
    return (
      workspace.goals.some((g) => g.is_sample) ||
      workspace.routines.some((r) => r.is_sample) ||
      workspace.occurrences.some((o) => o.is_sample)
    );
  }, [workspace]);

  const value: OraelContextValue = {
    session,
    authLoading,
    workspaceLoading,
    workspace,
    activeView,
    setActiveView,
    calendarSelectedDate,
    setCalendarSelectedDate,
    toasts,
    pushToast,
    dismissToast,
    taskModal,
    openCreateTaskModal: (prefill) =>
      setTaskModal({
        mode: 'create',
        ...prefill,
      }),
    openEditOccurrenceModal: (occ) =>
      setTaskModal({
        mode: 'edit',
        occurrence: occ,
      }),
    closeTaskModal: () => setTaskModal(null),
    rescheduleTarget,
    setRescheduleTarget,
    goalModalOpen,
    setGoalModalOpen,
    routineModalOpen,
    setRoutineModalOpen,
    notificationsOpen,
    setNotificationsOpen,
    unreadNotificationsCount,
    hasSampleData,
    signIn,
    signUp,
    signInDemo,
    signOut,
    refreshWorkspace: loadWorkspace,
    updateProfile,
    updatePreferences,
    enableBrowserNotifications,
    createTask,
    completeOccurrence,
    skipOccurrence,
    startOccurrence,
    rescheduleOccurrence,
    updateOccurrence,
    deleteOccurrence,
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    toggleMilestone,
    deleteMilestone,
    createRoutine,
    updateRoutineVersion,
    setRoutineStatus,
    deleteRoutine,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    loadSampleWorkspace,
    clearSampleWorkspace,
    ensureCalendarWindow,
  };

  return <OraelContext.Provider value={value}>{children}</OraelContext.Provider>;
}

export function useOrael(): OraelContextValue {
  const ctx = useContext(OraelContext);
  if (!ctx) throw new Error('useOrael must be used inside OraelProvider');
  return ctx;
}
