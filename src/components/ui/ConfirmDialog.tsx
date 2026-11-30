import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = 'confirm-dialog-title';

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="orael-dialog max-w-md"
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          {danger && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--rose-soft)] text-[var(--rose)]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div>
            <h1 id={titleId} className="text-sm font-semibold text-[var(--text-primary)]">
              {title}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {description}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="orael-btn-ghost border px-3.5 py-1.5 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 ${
              danger ? 'bg-[var(--rose)]' : 'bg-[var(--accent)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
