/**
 * @fileoverview Standardized page title, subtitle, and primary action bar header component.
 */

/**
 * Renders a consistent page header hidden during print (`no-print`).
 * @param {object} props
 * @param {string} props.title - Primary page heading.
 * @param {string} [props.subtitle] - Optional contextual description.
 * @param {React.ReactNode} [props.actions] - Optional right-aligned action buttons.
 * @returns {JSX.Element}
 */
export default function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-5 sm:mb-6 no-print">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
          {title}
        </h1>
        {subtitle && <p className="text-[13px] sm:text-sm text-slate-500 mt-1 leading-relaxed">{subtitle}</p>}
      </div>
      {actions && <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}
