/**
 * @fileoverview Semantic status pill badge mapping ERP workflow statuses to colors and Lucide icons.
 */
import { CheckCircle2, Clock, AlertCircle, XCircle, FileText } from 'lucide-react';

const STATUS_MAP = {
  // Positive / Settled / Active
  paid: { label: 'Paid', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  success: { label: 'Success', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  completed: { label: 'Completed', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  active: { label: 'Active', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  verified: { label: 'Verified', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  approved: { label: 'Approved', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  posted: { label: 'Posted', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  balanced: { label: 'Balanced', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  unbalanced: { label: 'Unbalanced', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: AlertCircle },
  settled: { label: 'Settled', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  matched: { label: 'Matched', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  sandbox_sent: { label: 'Sandbox Sent', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  issued: { label: 'Issued', text: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: CheckCircle2 },
  confirmed: { label: 'Confirmed', text: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: CheckCircle2 },
  ticketed: { label: 'Ticketed', text: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: CheckCircle2 },
  converted: { label: 'Converted', text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: CheckCircle2 },
  quoted: { label: 'Quoted', text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: FileText },
  sent: { label: 'Sent', text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: FileText },
  revised: { label: 'Revised', text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: FileText },
  in_progress: { label: 'In Progress', text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: Clock },

  // Pending / Partial
  partially_paid: { label: 'Partially Paid', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  partially_settled: { label: 'Partially Settled', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  partially_refunded: { label: 'Partially Refunded', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  pending: { label: 'Pending', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  unmatched: { label: 'Unmatched', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  new: { label: 'New', text: 'text-slate-700', bg: 'bg-slate-100 border-slate-200', icon: FileText },
  draft: { label: 'Draft', text: 'text-slate-600', bg: 'bg-slate-100 border-slate-200', icon: FileText },

  // Danger / Reversed / Inactive
  overdue: { label: 'Overdue', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: AlertCircle },
  failed: { label: 'Failed', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: AlertCircle },
  lost: { label: 'Lost', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  cancelled: { label: 'Cancelled', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  rejected: { label: 'Rejected', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  reversed: { label: 'Reversed', text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  refunded: { label: 'Refunded', text: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: CheckCircle2 },
  expired: { label: 'Expired', text: 'text-slate-500', bg: 'bg-slate-100 border-slate-200', icon: XCircle },
  inactive: { label: 'Inactive', text: 'text-slate-500', bg: 'bg-slate-100 border-slate-200', icon: XCircle },
  archived: { label: 'Archived', text: 'text-slate-500', bg: 'bg-slate-100 border-slate-200', icon: XCircle },
};

/**
 * Displays a styled badge for normalized entity/transaction status strings.
 * @param {object} props
 * @param {string} props.status - Raw status string (case- and space-insensitive).
 * @returns {JSX.Element}
 */
export default function StatusLabel({ status }) {
  const raw = String(status ?? '-');
  const normalized = raw.toLowerCase().replace(/\s+/g, '_');
  const cfg = STATUS_MAP[normalized] || {
    label: raw.replace(/_/g, ' '),
    text: 'text-slate-700',
    bg: 'bg-slate-100 border-slate-200',
    icon: FileText,
  };
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold border rounded-full ${cfg.bg} ${cfg.text} whitespace-nowrap`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}
