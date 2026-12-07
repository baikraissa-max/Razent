import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed top-20 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : t.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#FF3030] shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-white shrink-0 mt-0.5" />
          );
        const borderClass =
          t.type === 'success'
            ? 'border-emerald-500/40'
            : t.type === 'error'
            ? 'border-[#FF3030]/50'
            : 'border-[#292929]';
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto razent-card-elevated rounded-xl p-3.5 border ${borderClass} flex items-start gap-3 transition-all`}
          >
            {icon}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{t.title}</p>
              {t.message ? (
                <p className="text-xs text-[#A1A1AA] mt-0.5 leading-relaxed">{t.message}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="text-[#A1A1AA] hover:text-white p-1 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface ConfirmState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void | Promise<void>;
}

export function ConfirmModal({
  state,
  busy,
  onClose,
}: {
  state: ConfirmState | null;
  busy?: boolean;
  onClose: () => void;
}) {
  if (!state || !state.open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className="razent-card-elevated rounded-2xl max-w-md w-full p-6 space-y-4"
      >
        <h3 className="text-lg font-semibold text-white">{state.title}</h3>
        <p className="text-sm text-[#A1A1AA] leading-relaxed">{state.description}</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#A1A1AA] hover:text-white bg-[#090909] border border-[#292929] transition-colors min-h-[44px]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void state.onConfirm()}
            className={`px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors min-h-[44px] disabled:opacity-50 ${
              state.tone === 'danger'
                ? 'bg-[#B51220] hover:bg-[#FF3030]'
                : 'bg-[#FF3030] hover:bg-[#B51220]'
            }`}
          >
            {busy ? 'Memproses...' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
