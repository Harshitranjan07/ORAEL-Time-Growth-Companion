import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { OraelProvider, useOrael } from './context/OraelContext.tsx';
import { AuthPage } from './components/auth/AuthPage.tsx';
import { OnboardingFlow } from './components/onboarding/OnboardingFlow.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { ToastRegion } from './components/ui/ToastRegion.tsx';
import { TaskEventModal } from './components/modals/TaskEventModal.tsx';
import { RescheduleModal } from './components/modals/RescheduleModal.tsx';
import { GoalModal } from './components/modals/GoalModal.tsx';
import { RoutineModal } from './components/modals/RoutineModal.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { CalendarView } from './views/CalendarView.tsx';
import { GoalsView } from './views/GoalsView.tsx';
import { RoutinesView } from './views/RoutinesView.tsx';
import { TasksView } from './views/TasksView.tsx';
import { AnalyticsView } from './views/AnalyticsView.tsx';
import { SettingsView } from './views/SettingsView.tsx';

function OraelAppContent() {
  const {
    session,
    authLoading,
    workspaceLoading,
    workspace,
    activeView,
    toasts,
    dismissToast,
    routineModalOpen,
    setRoutineModalOpen,
  } = useOrael();

  if (authLoading || (session && workspaceLoading && !workspace)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <div className="w-full max-w-md space-y-3 px-6">
          <div className="h-4 w-24 animate-pulse rounded bg-[var(--bg-muted)]" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-[var(--bg-muted)]" />
          <div className="h-40 w-full animate-pulse rounded-xl bg-[var(--bg-muted)]" />
        </div>
      </div>
    );
  }

  if (!session || !workspace) {
    return (
      <>
        <AuthPage />
        <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!workspace.profile.onboarding_completed) {
    return (
      <>
        <OnboardingFlow />
        <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AppShell>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 10, scale: 0.986 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.992 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: 'transform, opacity' }}
          >
            {activeView === 'overview' && <OverviewView />}
            {activeView === 'calendar' && <CalendarView />}
            {activeView === 'goals' && <GoalsView />}
            {activeView === 'routines' && <RoutinesView />}
            {activeView === 'tasks' && <TasksView />}
            {activeView === 'analytics' && <AnalyticsView />}
            {activeView === 'settings' && <SettingsView />}
          </motion.div>
        </AnimatePresence>
      </AppShell>

      <TaskEventModal />
      <RescheduleModal />
      <GoalModal />
      <RoutineModal open={routineModalOpen} onClose={() => setRoutineModalOpen(false)} />
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <OraelProvider>
        <OraelAppContent />
      </OraelProvider>
    </MotionConfig>
  );
}
