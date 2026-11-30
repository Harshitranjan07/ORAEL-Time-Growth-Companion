import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../../types/domain.ts';

const STORAGE_KEY = 'orael-color-scheme';

export function applyThemeMeta(theme: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (!meta) return;

  if (theme === 'system') {
    meta.setAttribute('content', 'light dark');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  } else {
    meta.setAttribute('content', theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }
}

export function getStoredTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore
  }
  return 'system';
}

export function getResolvedRenderedScheme(): 'light' | 'dark' {
  const stored = getStoredTheme();
  if (stored === 'light' || stored === 'dark') return stored;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

interface ThemeToggleProps {
  compact?: boolean;
  onThemeChanged?: (next: ThemePreference) => void;
}

/**
 * Two-state theme toggle following modern-web-guidance `dark-mode-toggle`:
 * Toggles to the opposite of the currently rendered scheme, removing the stored override
 * whenever returning to match the system preference.
 */
export function ThemeToggle({ compact = false, onThemeChanged }: ThemeToggleProps) {
  const [rendered, setRendered] = useState<'light' | 'dark'>(() => getResolvedRenderedScheme());

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setRendered(getResolvedRenderedScheme());
    mq.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const handleToggle = () => {
    const current = getResolvedRenderedScheme();
    const target: 'light' | 'dark' = current === 'dark' ? 'light' : 'dark';
    const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const systemScheme: 'light' | 'dark' = sysDark ? 'dark' : 'light';

    const nextPref: ThemePreference = target === systemScheme ? 'system' : target;
    applyThemeMeta(nextPref);
    setRendered(target);
    onThemeChanged?.(nextPref);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={rendered === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={rendered === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="orael-btn-ghost flex h-8 items-center gap-2.5 rounded-md px-2 text-xs font-medium"
    >
      <span className="theme-icon-to-dark inline-flex items-center">
        <Moon className="h-4 w-4" />
      </span>
      <span className="theme-icon-to-light inline-flex items-center">
        <Sun className="h-4 w-4" />
      </span>
      {!compact && (
        <span className="truncate">
          {rendered === 'dark' ? 'Light theme' : 'Dark theme'}
        </span>
      )}
    </button>
  );
}
