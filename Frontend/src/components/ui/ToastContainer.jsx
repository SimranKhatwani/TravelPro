/**
 * @fileoverview Global toast notification overlay consuming `ERPContext` toast state.
 */
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';

/**
 * Renders active Tenant ERP toast notifications fixed to the bottom-right corner.
 * @returns {JSX.Element|null}
 */
export default function ToastContainer() {
  const { toasts, dismissToast } = useERP();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-[60] flex flex-col gap-2 sm:max-w-sm sm:w-full no-print">
      {toasts.map((t) => {
        const isErr = t.type === 'error';
        const isInfo = t.type === 'info';
        return (
          <div
            key={t.id}
            className={`flex items-start gap-3 px-4 py-3.5 rounded-xl border shadow-lg bg-white text-[13.5px] ${
              isErr
                ? 'border-red-200 text-red-900'
                : isInfo
                ? 'border-blue-200 text-blue-900'
                : 'border-emerald-200 text-emerald-900'
            }`}
          >
            {isErr ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            ) : isInfo ? (
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed font-medium">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
