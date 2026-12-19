/**
 * @fileoverview Reusable confirmation modal with optional mandatory reason input for destructive or audit actions.
 */
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from './Modal.jsx';

/**
 * Displays a confirmation dialog before executing irreversible or audited operations.
 * @param {object} props
 * @param {boolean} props.open - Controls modal visibility.
 * @param {Function} props.onClose - Callback invoked on cancel/dismiss.
 * @param {Function} props.onConfirm - Callback invoked with trimmed reason string on confirmation.
 * @param {string} [props.title='Confirm Action']
 * @param {string} [props.message='Are you sure you want to proceed?']
 * @param {string} [props.confirmLabel='Confirm']
 * @param {'danger'|'primary'} [props.confirmVariant='danger']
 * @param {boolean} [props.requireReason=false] - Requires non-empty reason text before confirming.
 * @param {string} [props.reasonLabel='Reason']
 * @param {string} [props.reasonPlaceholder='Enter reason...']
 * @returns {JSX.Element}
 */
export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  requireReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Enter reason...',
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const handleConfirm = () => {
    if (requireReason && !reason.trim()) {
      setError('Please enter a reason before continuing.');
      return;
    }
    onConfirm(reason.trim());
    setReason('');
    setError('');
    onClose();
  };

  const btnStyle =
    confirmVariant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : 'bg-teal-600 hover:bg-teal-700 text-white';

  return (
    <Modal
      open={open}
      onClose={() => {
        setReason('');
        setError('');
        onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${btnStyle}`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-md bg-amber-50 text-amber-600 shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="flex-1 text-sm text-slate-600 space-y-3">
          <p>{message}</p>
          {requireReason && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{reasonLabel}</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError('');
                }}
                placeholder={reasonPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
