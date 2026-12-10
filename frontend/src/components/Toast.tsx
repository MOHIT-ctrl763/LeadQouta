import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast, type ToastVariant } from '../context/ToastContext';

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: string; IconComponent: typeof Info }
> = {
  success: {
    container: 'border-emerald-200 bg-white text-slate-900',
    icon: 'text-emerald-600',
    IconComponent: CheckCircle2,
  },
  error: {
    container: 'border-rose-200 bg-white text-slate-900',
    icon: 'text-rose-600',
    IconComponent: AlertCircle,
  },
  warning: {
    container: 'border-amber-200 bg-white text-slate-900',
    icon: 'text-amber-600',
    IconComponent: AlertTriangle,
  },
  info: {
    container: 'border-brand-200 bg-white text-slate-900',
    icon: 'text-brand-700',
    IconComponent: Info,
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        const Icon = style.IconComponent;

        return (
          <div
            key={toast.id}
            role="status"
            className={`animate-toast-enter pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg ${style.container}`}
          >
            <Icon
              className={`mt-0.5 h-5 w-5 shrink-0 ${style.icon}`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">
                {toast.title}
              </p>
              {toast.message && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={`Dismiss notification: ${toast.title}`}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
