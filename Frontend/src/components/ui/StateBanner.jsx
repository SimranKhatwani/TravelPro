import { AlertCircle, RefreshCw } from 'lucide-react';

export function ErrorState({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-3 text-xs text-red-800">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-200 rounded hover:bg-red-100 text-red-700 font-medium shrink-0"
        >
          <RefreshCw className="w-3 h-3" /> Retry
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label = 'Loading data from backend...' }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
      <div className="inline-block w-5 h-5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mb-2" />
      <div>{label}</div>
    </div>
  );
}
