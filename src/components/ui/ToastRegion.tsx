import { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

interface ToastCardProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

function ToastCard({ toast, onDismiss }: ToastCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute('popover', 'manual');
    try {
      (el as HTMLElement & { showPopover?: () => void }).showPopover?.();
    } catch {
      el.classList.add(':popover-open');
    }

    const timer = setInterval(() => {
      if (!pausedRef.current) {
        onDismiss(toast.id);
      }
    }, 4500);

    return () => {
      clearInterval(timer);
      try {
        (el as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
      } catch {
        el.classList.remove(':popover-open');
      }
    };
  }, [toast.id, onDismiss]);

  const Icon =
    toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info;
  const toneColor =
    toast.tone === 'success'
      ? 'text-[var(--sage)]'
      : toast.tone === 'error'
        ? 'text-[var(--rose)]'
        : 'text-[var(--accent)]';

  return (
    <div
      ref={ref}
      id={`toast-${toast.id}`}
      className="orael-toast pointer-events-auto w-80 max-w-[calc(100vw-24px)]"
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
    >
      <div className="flex items-start gap-2.5 px-3.5 py-3">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${toneColor}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[var(--text-primary)]">{toast.title}</p>
          {toast.message && (
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{toast.message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="Close notification"
          className="orael-btn-ghost flex h-6 w-6 shrink-0 items-center justify-center rounded"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ToastRegion({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <>
      <p className="visually-hidden">Notification announcements</p>
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2"
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </div>
    </>
  );
}
