/**
 * @fileoverview Reusable error alert banner with retry action and workspace loading state spinner.
 */
import { AlertCircle, RefreshCw } from 'lucide-react';

/**
 * Renders an inline error banner with an optional Retry button when `message` is truthy.
 * @param {object} props
 * @param {string} props.message - Error message to display; renders nothing when empty.
 * @param {Function} [props.onRetry] - Optional retry callback.
 * @returns {JSX.Element|null}
 */
export function ErrorState({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-between gap-3 text-sm text-red-800">
      <div className="flex items-center gap-2.5">
        <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 rounded-xl hover:bg-red-100 text-red-700 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry
        </button>
      )}
    </div>
  );
}

/**
 * Renders a centered loading card while workspace data is fetched.
 * @param {object} [props]
 * @param {string} [props.label='Loading workspace data...']
 * @returns {JSX.Element}
 */
export function LoadingState({ label = 'Loading workspace data...' }) {
  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 text-center text-sm text-slate-500">
      <div className="inline-block w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mb-3" />
      <div className="font-medium">{label}</div>
    </div>
  );
}
