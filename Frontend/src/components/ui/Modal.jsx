/**
 * @fileoverview Accessible modal dialog component with Escape-key dismissal and configurable width presets.
 */
import { useEffect } from 'react';
import { X } from 'lucide-react';

const SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
  full: 'max-w-6xl',
};

/**
 * Renders a centered backdrop modal dialog when `open` is true.
 * @param {object} props
 * @param {boolean} props.open - Controls modal visibility.
 * @param {Function} props.onClose - Callback invoked on close button or Escape key press.
 * @param {string} props.title - Dialog heading.
 * @param {string} [props.subtitle] - Optional secondary heading text.
 * @param {'sm'|'md'|'lg'|'xl'|'full'} [props.size='lg'] - Width preset.
 * @param {React.ReactNode} props.children - Scrollable modal body.
 * @param {React.ReactNode} [props.footer] - Optional sticky action footer.
 * @returns {JSX.Element|null}
 */
export default function Modal({ open, onClose, title, subtitle, size = 'lg', children, footer }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-2.5 sm:p-4 overflow-y-auto no-print">
      <div
        className={`w-full ${SIZES[size] || SIZES.lg} bg-white border border-slate-200/90 rounded-2xl shadow-2xl flex flex-col max-h-[92dvh]`}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/80 shrink-0 gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1 text-sm">{children}</div>

        {footer && (
          <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-200/80 bg-slate-50/80 rounded-b-2xl flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
