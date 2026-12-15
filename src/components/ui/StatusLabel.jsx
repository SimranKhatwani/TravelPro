import { CheckCircle2, Clock, AlertCircle, XCircle, FileText } from 'lucide-react';

const STATUS_MAP = {
  Paid: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  'Fully Paid': { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Completed: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Active: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Received: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Processed: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Verified: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Accepted: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Posted: { text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  Issued: { text: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: CheckCircle2 },
  Confirmed: { text: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: CheckCircle2 },
  Converted: { text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: CheckCircle2 },
  'Partially Paid': { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  Unpaid: { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  Pending: { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  'Pending Review': { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  Receivable: { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  Payable: { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  Sent: { text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: FileText },
  'Quotation Sent': { text: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: FileText },
  Enquiry: { text: 'text-slate-700', bg: 'bg-slate-100 border-slate-200', icon: FileText },
  Draft: { text: 'text-slate-600', bg: 'bg-slate-100 border-slate-200', icon: FileText },
  Overdue: { text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: AlertCircle },
  Cancelled: { text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  Rejected: { text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  Reversed: { text: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  Inactive: { text: 'text-slate-500', bg: 'bg-slate-100 border-slate-200', icon: XCircle },
};

export default function StatusLabel({ status }) {
  const cfg = STATUS_MAP[status] || {
    text: 'text-slate-700',
    bg: 'bg-slate-100 border-slate-200',
    icon: FileText,
  };
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded ${cfg.bg} ${cfg.text} whitespace-nowrap`}>
      <Icon className="w-3 h-3 shrink-0" />
      <span>{status}</span>
    </span>
  );
}
