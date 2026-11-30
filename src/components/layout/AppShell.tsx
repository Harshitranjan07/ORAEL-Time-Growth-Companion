import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useOrael, type AppView } from '../../context/OraelContext.tsx';
import { ThemeToggle } from '../ui/ThemeToggle.tsx';
import { OraelLogo3D } from '../ui/OraelLogo3D.tsx';
import { AmbientGlassBackground } from '../ui/AmbientGlassBackground.tsx';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
  { id: 'goals', label: 'My Goals', icon: Target },
  { id: 'routines', label: 'Routines', icon: Repeat },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'analytics', label: 'Analytics', icon: LineChart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    workspace,
    activeView,
    setActiveView,
    openCreateTaskModal,
    notificationsOpen,
    setNotificationsOpen,
    unreadNotificationsCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    hasSampleData,
    clearSampleWorkspace,
    updatePreferences,
    signOut,
  } = useOrael();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orael-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Mobile native swipeable drawer refs
  const drawerRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('orael-sidebar-collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Global keyboard shortcuts (skip when typing inside inputs)
  useEffect(() => {
    let gPrefix = false;
    let gTimer: number | undefined;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        openCreateTaskModal();
        return;
      }

      if (e.key === 'g') {
        gPrefix = true;
        window.clearTimeout(gTimer);
        gTimer = window.setTimeout(() => {
          gPrefix = false;
        }, 700);
        return;
      }

      if (gPrefix) {
        gPrefix = false;
        const map: Record<string, AppView> = {
          o: 'overview',
          c: 'calendar',
          g: 'goals',
          r: 'routines',
          t: 'tasks',
          a: 'analytics',
          s: 'settings',
        };
        const view = map[e.key.toLowerCase()];
        if (view) {
          e.preventDefault();
          setActiveView(view);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(gTimer);
    };
  }, [openCreateTaskModal, setActiveView]);

  // Mobile swipeable drawer lifecycle (per navigation-drawer guide)
  useEffect(() => {
    const dlg = drawerRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dlg || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(320, window.innerWidth);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && dlg.open) {
          dlg.close();
          setMobileDrawerOpen(false);
        }
      },
      { root: dlg, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    const onScrollFallback = () => {
      if (!CSS.supports('animation-timeline: scroll()')) {
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / Math.max(1, sheet.offsetWidth)));
        dlg.style.setProperty('--drawer-backdrop', String(ratio));
      }
    };
    scroller.addEventListener('scroll', onScrollFallback, { passive: true });

    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', onScrollFallback);
    };
  }, []);

  const openMobileDrawer = async () => {
    const dlg = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!dlg || !scroller) return;
    setMobileDrawerOpen(true);
    dlg.showModal();
    if (!CSS.supports('scroll-initial-target', 'nearest')) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' as ScrollBehavior });
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r()))
      );
    }
    scroller.scrollTo({ left: 0, behavior: 'auto' });
  };

  const closeMobileDrawer = () => {
    const dlg = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!dlg || !scroller) return;
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  };

  const profile = workspace?.profile;
  const initials = (profile?.full_name || profile?.email || 'O')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="orael-canvas-bg relative flex min-h-screen text-[var(--text-primary)]">
      <AmbientGlassBackground />
      {/* Desktop Floating Apple Liquid Glass Menu Bar */}
      <aside
        aria-label="Primary navigation"
        className={`orael-menubar relative z-10 hidden md:flex md:flex-col md:sticky md:top-3 md:my-3 md:ml-3 md:h-[calc(100vh-24px)] md:shrink-0 md:rounded-3xl md:overflow-hidden md:transition-[width] md:duration-300 md:ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'md:w-[68px]' : 'md:w-[228px]'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
        />
        <div className="flex h-14 items-center justify-between px-3.5">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <OraelLogo3D size={28} />
            {!collapsed && (
              <span className="truncate text-[13px] font-semibold tracking-[0.12em] text-[var(--text-primary)]">
                ORAEL
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="orael-btn-ghost flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="px-3 pt-2">
          <button
            type="button"
            onClick={() => openCreateTaskModal()}
            className={`orael-btn-primary flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs ${
              collapsed ? 'px-0' : 'px-3'
            }`}
            title="New task or activity (N)"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>New Activity</span>}
          </button>
        </div>

        <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                  collapsed ? 'justify-center' : ''
                } ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 290, damping: 28, mass: 0.7 }}
                    className="absolute inset-0 rounded-xl border border-white/15 bg-gradient-to-r from-[var(--accent-soft)] to-[var(--sky-soft)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                  />
                )}
                <Icon className={`relative z-10 h-4 w-4 shrink-0 ${active ? 'text-[var(--sky)]' : ''}`} />
                {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="space-y-1 border-t p-2.5">
          <button
            type="button"
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            title="Notifications"
            className={`orael-btn-ghost flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-medium ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Notifications</span>}
            </span>
            {unreadNotificationsCount > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--sky)] px-1.5 py-0.5 text-[10px] font-semibold text-[#05070B]">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'}`}>
            <ThemeToggle
              compact={collapsed}
              onThemeChanged={(next) => {
                void updatePreferences({ theme: next });
              }}
            />
          </div>

          <div
            className={`mt-1 flex items-center gap-2 rounded-lg px-2 py-1.5 ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="flex min-w-0 items-center gap-2 text-left"
              title={profile?.full_name || profile?.email}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--sky)] text-[11px] font-semibold text-white">
                {initials}
              </span>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {profile?.full_name || 'Account'}
                  </p>
                  <p className="truncate text-[10px] text-[var(--text-tertiary)]">
                    {profile?.email}
                  </p>
                </div>
              )}
            </button>
            {!collapsed && (
              <button
                type="button"
                onClick={() => void signOut()}
                title="Sign out"
                aria-label="Sign out"
                className="orael-btn-ghost flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Mobile Floating Liquid Glass Header */}
        <header className="orael-menubar sticky top-2.5 z-20 mx-3 mt-2.5 flex h-13 items-center justify-between rounded-2xl px-3.5 md:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void openMobileDrawer()}
              aria-label="Open menu"
              aria-expanded={mobileDrawerOpen}
              aria-controls="mobile-nav-drawer"
              className="orael-btn-ghost flex h-9 w-9 items-center justify-center rounded-xl"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <OraelLogo3D size={24} />
            <span className="text-xs font-semibold tracking-[0.08em]">ORAEL</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNotificationsOpen(!notificationsOpen)}
              aria-label="Notifications"
              className="orael-btn-ghost relative flex h-9 w-9 items-center justify-center rounded-lg"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              aria-label="New activity"
              className="orael-btn-primary flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
        </header>

        {/* Sample Data Transparency Strip (Liquid Glass Pill) */}
        {hasSampleData && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-4 w-full max-w-[1080px] px-5 sm:px-8"
          >
            <div className="orael-glass-pill flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2 text-xs">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--sky)]" />
                <span>
                  Sample routines and demonstration entries are active (isolated from personal metrics).
                </span>
              </div>
              <button
                type="button"
                onClick={() => void clearSampleWorkspace()}
                className="font-medium text-[var(--sky)] hover:underline"
              >
                Clear sample data
              </button>
            </div>
          </motion.div>
        )}

        <main className="mx-auto w-full max-w-[1080px] flex-1 px-5 py-7 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>

      {/* Floating Apple-Style Liquid Glass Mobile Dock */}
      <nav
        aria-label="Mobile quick navigation"
        className="orael-menubar fixed right-3 bottom-3 left-3 z-20 flex h-14 items-center justify-around rounded-2xl px-2 md:hidden"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={{ type: 'spring', stiffness: 290, damping: 28, mass: 0.7 }}
                  className="absolute inset-x-1 inset-y-0.5 rounded-xl border border-white/15 bg-gradient-to-r from-[var(--accent-soft)] to-[var(--sky-soft)] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]"
                />
              )}
              <Icon className={`relative z-10 h-4 w-4 ${active ? 'text-[var(--sky)]' : ''}`} />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Swipeable Navigation Drawer */}
      <dialog
        ref={drawerRef}
        id="mobile-nav-drawer"
        aria-label="Navigation drawer"
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeMobileDrawer();
          }
        }}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeMobileDrawer();
          }
        }}
        className="orael-drawer"
      >
        <div ref={scrollerRef} className="orael-drawer-scroller">
          <nav ref={sheetRef} className="orael-drawer-sheet p-4">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-[0.06em]">ORAEL</span>
              <button
                type="button"
                autoFocus
                onClick={closeMobileDrawer}
                aria-label="Close menu"
                className="orael-btn-ghost flex h-8 w-8 items-center justify-center rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      closeMobileDrawer();
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[var(--accent)]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="space-y-2 border-t pt-3">
              <ThemeToggle
                onThemeChanged={(next) => {
                  void updatePreferences({ theme: next });
                }}
              />
              <button
                type="button"
                onClick={() => {
                  closeMobileDrawer();
                  void signOut();
                }}
                className="orael-btn-ghost flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-[var(--rose)]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </nav>
        </div>
      </dialog>

      {/* In-App Notification Center Liquid Glass Slide-Over */}
      <AnimatePresence>
        {notificationsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-40 flex justify-end bg-black/35 backdrop-blur-sm"
            onClick={() => setNotificationsOpen(false)}
          >
            <motion.section
              aria-label="Notification center"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 280, damping: 30, mass: 0.75 }}
              onClick={(e) => e.stopPropagation()}
              className="orael-menubar flex h-full w-full max-w-sm flex-col rounded-l-2xl border-y-0 border-r-0 shadow-[var(--shadow-md)]"
            >
            <header className="flex items-center justify-between border-b px-4 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Notifications</h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {unreadNotificationsCount} unread
                </p>
              </div>
              <div className="flex items-center gap-1">
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="orael-btn-ghost px-2 py-1 text-[11px] font-medium text-[var(--accent)]"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                  className="orael-btn-ghost flex h-7 w-7 items-center justify-center rounded-md"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="flex-1 divide-y overflow-y-auto">
              {(workspace?.notifications ?? []).length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <Bell className="mb-2 h-6 w-6 text-[var(--text-tertiary)]" />
                  <p className="text-xs font-medium text-[var(--text-primary)]">All caught up</p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Reminders for upcoming activities, overdue sessions, and routine endings will appear here.
                  </p>
                </div>
              ) : (
                (workspace?.notifications ?? []).map((n, index) => (
                  <motion.div
                    key={n.id}
                    initial={{ opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: 0.26,
                      delay: Math.min(index * 0.035, 0.2),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className={`flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-[var(--bg-hover)] ${
                      n.read_at ? 'opacity-70' : 'bg-[var(--accent-soft)]/35'
                    }`}
                  >
                    <div
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        n.read_at ? 'bg-transparent' : 'bg-[var(--accent)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          void markNotificationRead(n.id);
                          if (n.action_url?.includes('calendar')) setActiveView('calendar');
                          else if (n.action_url?.includes('routines')) setActiveView('routines');
                          else if (n.action_url?.includes('tasks')) setActiveView('tasks');
                          else if (n.action_url?.includes('settings')) setActiveView('settings');
                          setNotificationsOpen(false);
                        }}
                        className="w-full text-left"
                      >
                        <p className="text-xs font-medium text-[var(--text-primary)]">{n.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {n.body}
                        </p>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteNotification(n.id)}
                      aria-label="Delete notification"
                      className="orael-btn-ghost flex h-6 w-6 shrink-0 items-center justify-center rounded"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </motion.div>
                ))
              )}
            </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
