import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import http from 'node:http';
import App from '../App.tsx';
import { resetDbForTests } from '../../server/db.ts';
import { createRequestHandler } from '../../server/index.ts';

function createLiveServerBridge() {
  const db = resetDbForTests(':memory:');
  const handler = createRequestHandler(db);
  const server = http.createServer(handler);

  return new Promise<{ baseUrl: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Failed to bind');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

describe('ORAEL End-to-End Application Flows (UI + Real SQLite Backend)', () => {
  let bridge: { baseUrl: string; close: () => Promise<void> } | null = null;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    localStorage.clear();
    // Ensure <meta name="color-scheme"> exists in jsdom document.head
    let meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'color-scheme');
      meta.setAttribute('content', 'light dark');
      document.head.appendChild(meta);
    } else {
      meta.setAttribute('content', 'light dark');
    }

    bridge = await createLiveServerBridge();
    const base = bridge.baseUrl;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const target = url.startsWith('/') ? `${base}${url}` : url;
      return originalFetch(target, init);
    }) as typeof fetch;
  });

  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 30));
    globalThis.fetch = originalFetch;
    if (bridge) {
      await bridge.close();
      bridge = null;
    }
  });

  it('registers a user, completes onboarding, schedules a 3-day routine, edits single occurrence, tracks goals/routines/analytics, toggles theme & clears sample data', async () => {
    render(<App />);

    // 1. Auth page loads
    expect(await screen.findByText('ORAEL')).toBeInTheDocument();
    expect(screen.getByText('Make time feel intentional.')).toBeInTheDocument();

    // Switch to Create account & register
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Harshit Tester' } });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'harshit@orael.app' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create ORAEL account' }));

    // 2. Onboarding appears -> complete or skip to enter workspace
    expect(await screen.findByText('Shape your intentional workspace')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));

    // 3. Overview Dashboard renders
    expect(
      await screen.findByRole('heading', { name: /Good (morning|afternoon|evening), Harshit/i })
    ).toBeInTheDocument();
    expect(screen.getByText("Today's Schedule")).toBeInTheDocument();

    // 4. Create a Goal with milestone
    fireEvent.click(screen.getByRole('button', { name: /Create Goal/i }));
    const goalTitleInput = await screen.findByLabelText(/Goal title/i);
    fireEvent.change(goalTitleInput, { target: { value: 'Become a Full Stack Developer' } });
    fireEvent.change(screen.getByPlaceholderText('Milestone 1'), {
      target: { value: 'Build ORAEL Schema' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create goal' }));

    // Navigate to My Goals and toggle milestone
    fireEvent.click(screen.getAllByRole('button', { name: 'My Goals' })[0]);
    const main = screen.getByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Become a Full Stack Developer' })
    ).toBeInTheDocument();
    const milestoneCheckbox = within(main).getByRole('checkbox', { name: /Build ORAEL Schema/i });
    fireEvent.click(milestoneCheckbox);
    await waitFor(() => {
      expect(within(main).getByText(/Real progress: 100%/)).toBeInTheDocument();
    });

    // 5. Schedule 3-day recurring task ("Learn React", 19:00-20:00, Daily, For 3 days) & test Calendar views/navigation
    fireEvent.click(screen.getAllByRole('button', { name: 'Calendar' })[0]);
    const calTabList = await screen.findByRole('tablist', { name: 'Calendar view mode' });
    expect(calTabList).toBeInTheDocument();
    fireEvent.click(within(calTabList).getByRole('tab', { name: 'day' }));
    fireEvent.click(within(calTabList).getByRole('tab', { name: 'month' }));
    fireEvent.click(within(calTabList).getByRole('tab', { name: 'agenda' }));
    fireEvent.click(within(calTabList).getByRole('tab', { name: 'week' }));
    fireEvent.click(within(main).getByRole('button', { name: 'Next period' }));
    fireEvent.click(within(main).getByRole('button', { name: 'Today' }));
    fireEvent.click(within(main).getByRole('button', { name: 'Schedule' }));

    await waitFor(() => {
      expect(document.querySelector('dialog[open]')).toBeTruthy();
    });
    const schedDialog = document.querySelector('dialog[open]') as HTMLElement;
    fireEvent.change(within(schedDialog).getByLabelText(/Title/i), {
      target: { value: 'Learn React' },
    });
    fireEvent.change(within(schedDialog).getByLabelText('Start time'), {
      target: { value: '19:00' },
    });
    fireEvent.change(within(schedDialog).getByLabelText('End time'), {
      target: { value: '20:00' },
    });
    fireEvent.change(within(schedDialog).getByLabelText('Repeat cadence'), {
      target: { value: 'daily' },
    });
    fireEvent.change(within(schedDialog).getByLabelText('Schedule duration'), {
      target: { value: 'for_days' },
    });
    fireEvent.change(within(schedDialog).getByLabelText(/Number of days/i), {
      target: { value: '3' },
    });
    fireEvent.click(within(schedDialog).getByRole('button', { name: 'Schedule activity' }));

    // Check Tasks view: exact 3 occurrences of Learn React generated!
    fireEvent.click(screen.getAllByRole('button', { name: 'Tasks' })[0]);
    expect(await within(main).findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    await waitFor(() => {
      expect(within(main).getAllByRole('button', { name: 'Learn React' })).toHaveLength(3);
    });

    // 6. Edit single occurrence -> rename one to "Learn React Hooks", verify 2 remain "Learn React"
    const reactButtons = within(main).getAllByRole('button', { name: 'Learn React' });
    fireEvent.click(reactButtons[0]);
    await waitFor(() => {
      expect(document.querySelector('dialog[open]')).toBeTruthy();
    });
    const editDialog = document.querySelector('dialog[open]') as HTMLElement;
    fireEvent.change(within(editDialog).getByLabelText(/Title/i), {
      target: { value: 'Learn React Hooks' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(within(main).getByText('Learn React Hooks')).toBeInTheDocument();
      expect(within(main).getAllByText('Learn React')).toHaveLength(2);
    });

    // Complete one occurrence, test search/status filters & Notification Center drawer
    const completeBtn = within(main).getByRole('button', { name: 'Complete Learn React Hooks' });
    fireEvent.click(completeBtn);
    await waitFor(() => {
      expect(within(main).getByText('completed')).toBeInTheDocument();
    });

    fireEvent.change(within(main).getByLabelText('Search tasks'), { target: { value: 'Hooks' } });
    expect(within(main).getByText('Learn React Hooks')).toBeInTheDocument();
    expect(within(main).queryByText('Learn React')).not.toBeInTheDocument();
    fireEvent.change(within(main).getByLabelText('Search tasks'), { target: { value: '' } });

    // Open & close Notification Center drawer
    fireEvent.click(screen.getAllByRole('button', { name: /Notifications/i })[0]);
    expect(await screen.findByRole('region', { name: 'Notification center' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close notifications' }));

    // 7. Routines: create routine and create v2 version
    fireEvent.click(screen.getAllByRole('button', { name: 'Routines' })[0]);
    fireEvent.click(await within(main).findByRole('button', { name: 'New Routine' }));
    await waitFor(() => {
      expect(document.querySelector('dialog[open]')).toBeTruthy();
    });
    const openDialog = document.querySelector('dialog[open]') as HTMLElement;
    fireEvent.change(within(openDialog).getByLabelText(/Routine name/i), {
      target: { value: 'Morning Focus' },
    });
    fireEvent.change(within(openDialog).getByPlaceholderText(/Block 1 title/i), {
      target: { value: 'Deep Reading' },
    });
    fireEvent.click(within(openDialog).getByRole('button', { name: 'Create routine' }));
    expect(await within(main).findByRole('heading', { name: 'Morning Focus' })).toBeInTheDocument();

    fireEvent.click(within(main).getByRole('button', { name: /New version/i }));
    await waitFor(() => {
      expect(document.querySelector('dialog[open]')).toBeTruthy();
    });
    const editVerDialog = document.querySelector('dialog[open]') as HTMLElement;
    fireEvent.change(within(editVerDialog).getByLabelText(/Version label/i), {
      target: { value: 'Shifted Earlier' },
    });
    fireEvent.click(within(editVerDialog).getByRole('button', { name: 'Save as new routine version' }));
    await waitFor(() => {
      expect(within(main).getByText('2 versions')).toBeInTheDocument();
    });

    // Pause & resume routine + verify comparison panel renders
    expect(within(main).getByRole('heading', { name: 'Routine Performance Comparison' })).toBeInTheDocument();
    fireEvent.click(within(main).getByTitle('Pause routine'));
    await waitFor(() => {
      expect(within(main).getByTitle('Resume routine')).toBeInTheDocument();
    });
    fireEvent.click(within(main).getByTitle('Resume routine'));
    await waitFor(() => {
      expect(within(main).getByTitle('Pause routine')).toBeInTheDocument();
    });

    // 8. Analytics: verify personal data shows cleanly
    fireEvent.click(screen.getAllByRole('button', { name: 'Analytics' })[0]);
    expect(
      await within(main).findByRole('heading', { name: 'Productivity Analytics' })
    ).toBeInTheDocument();

    // 9. Settings: Theme switching updates <meta name="color-scheme">, Load & Clear Sample Data preserves real user data
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    expect(
      await within(main).findByRole('heading', { name: 'Time, Formatting & Appearance' })
    ).toBeInTheDocument();

    fireEvent.click(await within(main).findByRole('button', { name: 'Dark' }));
    await waitFor(() => {
      expect(
        document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')
      ).toBe('dark');
    });

    fireEvent.click(within(main).getByRole('button', { name: 'Load Sample Workspace' }));

    // Wait for /api/demo/load to complete and Clear Sample Data button to render inside Settings
    const clearBtnInSettings = await within(main).findByRole('button', {
      name: 'Clear Sample Data',
    });
    fireEvent.click(clearBtnInSettings);
    const dialog = document.querySelector('dialog[open]') as HTMLElement;
    expect(dialog).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear sample data' }));

    await waitFor(() => {
      expect(
        screen.queryByText(/Sample routines and demonstration entries are active/)
      ).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'My Goals' })[0]);
    expect(
      await within(main).findByRole('heading', { name: 'Become a Full Stack Developer' })
    ).toBeInTheDocument();
  });
});
