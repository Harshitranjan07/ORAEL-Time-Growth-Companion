import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

let supportsDisplayTransitionCache: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransitionCache = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  closeOnBackdrop?: boolean;
  children: React.ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  wide = false,
  closeOnBackdrop = true,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  const requestAnimatedClose = React.useCallback(async () => {
    const dlg = dialogRef.current;
    if (!dlg || !dlg.open) return;

    if (!supportsTopLayerExit()) {
      dlg.setAttribute('data-closing', '');
      const anims = dlg.getAnimations ? dlg.getAnimations({ subtree: true }) : [];
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise<void>((r) => setTimeout(r, 350)),
        ]);
      }
      if (dlg.hasAttribute('data-closing')) {
        dlg.removeAttribute('data-closing');
      }
    }

    if (dlg.open) {
      dlg.returnValue = '';
      dlg.close();
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open && !dlg.open) {
      dlg.removeAttribute('data-closing');
      dlg.showModal();
    } else if (!open && dlg.open) {
      void requestAnimatedClose();
    }
  }, [open, requestAnimatedClose]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      void requestAnimatedClose();
    };

    // Progressive fallback for browsers lacking <dialog closedby="any">
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return (
        e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!closeOnBackdrop) return;
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!closeOnBackdrop) return;
      if (pressedOutside && isOutside(e)) {
        void requestAnimatedClose();
      }
      pressedOutside = false;
    };

    dlg.addEventListener('cancel', handleCancel);
    dlg.addEventListener('pointerdown', onPointerDown);
    dlg.addEventListener('pointerup', onPointerUp);
    return () => {
      dlg.removeEventListener('cancel', handleCancel);
      dlg.removeEventListener('pointerdown', onPointerDown);
      dlg.removeEventListener('pointerup', onPointerUp);
    };
  }, [closeOnBackdrop, requestAnimatedClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`orael-dialog ${wide ? 'orael-dialog-wide' : ''}`}
      {...({ closedby: closeOnBackdrop ? 'any' : 'closerequest' } as Record<string, string>)}
    >
      <div className="relative flex max-h-[min(90dvh,840px)] flex-col overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
        />
        <header className="flex items-start justify-between gap-4 border-b bg-white/[0.03] px-5 py-4 backdrop-blur-md">
          <div className="min-w-0">
            <h1 id={titleId} className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void requestAnimatedClose()}
            aria-label="Close dialog"
            className="orael-btn-ghost flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}
