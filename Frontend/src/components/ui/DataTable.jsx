/**
 * @fileoverview Responsive data table supporting client-side search/filter/sort, mobile card rendering,
 * and both client-side and server-side pagination.
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, ArrowUpDown, Loader2 } from 'lucide-react';

/**
 * Reusable tabular data grid with toolbar filters, sortable columns, and responsive mobile card layout.
 * @param {object} props
 * @param {Array<object>} [props.data=[]] - Row objects to display.
 * @param {Array<object>} [props.columns=[]] - Column definitions (`key`, `header`, `sortable`, `align`, `render`).
 * @param {boolean} [props.loading=false] - Shows loading spinner instead of rows/empty state.
 * @param {string} [props.searchPlaceholder='Search records...']
 * @param {string[]} [props.searchKeys=[]] - Object keys searched client-side; defaults to all row keys.
 * @param {Array<object>} [props.filters=[]] - Dropdown filter configs (`key`, `label`, `options`).
 * @param {number[]} [props.pageSizeOptions=[10, 25, 50]]
 * @param {number} [props.defaultPageSize=10]
 * @param {string} [props.emptyTitle='No records found']
 * @param {string} [props.emptyDescription]
 * @param {React.ReactNode} [props.emptyAction=null]
 * @param {React.ReactNode} [props.toolbarExtra=null]
 * @param {object|null} [props.serverPagination=null] - Optional `{ page, total, limit, total_pages, onPageChange }`.
 * @param {string|null} [props.rowKey=null] - Row property used as React key.
 * @param {boolean} [props.compact=false]
 * @param {boolean} [props.noHorizontalScroll=false]
 * @returns {JSX.Element}
 */
export default function DataTable({
  data = [],
  columns = [],
  loading = false,
  searchPlaceholder = 'Search records...',
  searchKeys = [],
  filters = [],
  pageSizeOptions = [10, 25, 50],
  defaultPageSize = 10,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or create a new record.',
  emptyAction = null,
  toolbarExtra = null,
  serverPagination = null, // { page, total, limit, total_pages, onPageChange }
  rowKey = null,
  compact = false,
  noHorizontalScroll = false,
}) {
  const [search, setSearch] = useState('');
  const [filterValues, setFilterValues] = useState({});
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const filteredData = useMemo(() => {
    return data.filter((row) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const keys = searchKeys.length > 0 ? searchKeys : Object.keys(row);
        const match = keys.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
        if (!match) return false;
      }
      for (const f of filters) {
        const val = filterValues[f.key];
        if (val && val !== 'ALL' && String(row[f.key]) !== String(val)) {
          return false;
        }
      }
      return true;
    });
  }, [data, search, searchKeys, filters, filterValues]);

  const sortedData = useMemo(() => {
    if (!sortConfig.key) return filteredData;
    const { key, direction } = sortConfig;
    return [...filteredData].sort((a, b) => {
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return direction === 'asc' ? av - bv : bv - av;
      }
      return direction === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [filteredData, sortConfig]);

  const totalPages = serverPagination
    ? Math.max(1, serverPagination.total_pages || 1)
    : Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = serverPagination ? serverPagination.page : Math.min(page, totalPages);
  const paginated = serverPagination
    ? sortedData
    : sortedData.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' }
    );
  };

  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="px-3.5 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-slate-50/80 border border-slate-200/90 rounded-xl text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
            />
          </div>

          {filters.map((f) => (
            <select
              key={f.key}
              value={filterValues[f.key] || 'ALL'}
              onChange={(e) => {
                setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }));
                setPage(1);
              }}
              className="w-full sm:w-auto px-3 py-2 text-sm bg-white border border-slate-200/90 rounded-xl text-slate-700 font-medium focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              <option value="ALL">All {f.label}</option>
              {f.options.map((opt) => (
                <option key={opt.value ?? opt} value={opt.value ?? opt}>
                  {opt.label ?? opt}
                </option>
              ))}
            </select>
          ))}
        </div>

        {toolbarExtra && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">{toolbarExtra}</div>}
      </div>

      {/* Desktop / Tablet Table View */}
      <div className={`hidden md:block ${noHorizontalScroll ? 'overflow-x-hidden' : 'overflow-x-auto'}`}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/90">
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => col.sortable && toggleSort(col.key)}
                  className={`${compact ? 'px-2.5 lg:px-3 py-2.5 text-[11px]' : 'px-3 sm:px-4 py-3 sm:py-3.5 text-[11px] sm:text-xs'} font-semibold text-slate-500 uppercase tracking-wider ${compact ? 'whitespace-normal' : 'whitespace-nowrap'} ${
                    col.sortable ? 'cursor-pointer hover:text-slate-900 select-none' : ''
                  } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.header}
                    {col.sortable && <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {!loading && paginated.length > 0 && (
            <tbody className={`divide-y divide-slate-100 ${compact ? 'text-[13px]' : 'text-[13px] sm:text-sm'} text-slate-700`}>
              {paginated.map((row, idx) => (
                <tr
                  key={(rowKey && row[rowKey]) || row._id || row.id || idx}
                  className="hover:bg-slate-50/90 transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`${compact ? 'px-2.5 lg:px-3 py-2.5' : 'px-3 sm:px-4 py-3 sm:py-3.5'} ${col.align === 'right' ? 'text-right tabular-nums whitespace-nowrap' : ''} ${col.className || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '-'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>

      {/* Mobile Card View */}
      {!loading && paginated.length > 0 && (
        <div className="md:hidden divide-y divide-slate-100">
          {paginated.map((row, idx) => {
            const actionCol = columns.find(
              (c) => c.key === 'actions' || String(c.header).toLowerCase() === 'actions'
            );
            const nonActionCols = columns.filter((c) => c !== actionCol);
            const primaryCol = nonActionCols[0];
            const statusCol = nonActionCols.find(
              (c, i) => i > 0 && (String(c.key).toLowerCase().includes('status') || String(c.header).toLowerCase() === 'status')
            );
            const detailCols = nonActionCols.filter((c, i) => i > 0 && c !== statusCol);

            return (
              <div
                key={(rowKey && row[rowKey]) || row._id || row.id || idx}
                className="p-3.5 space-y-2.5 text-[13px] text-slate-700"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 font-semibold text-slate-900 break-words">
                    {primaryCol
                      ? primaryCol.render
                        ? primaryCol.render(row)
                        : row[primaryCol.key] ?? '-'
                      : '-'}
                  </div>
                  {statusCol && (
                    <div className="shrink-0">
                      {statusCol.render ? statusCol.render(row) : row[statusCol.key] ?? '-'}
                    </div>
                  )}
                </div>

                {detailCols.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                    {detailCols.map((col) => (
                      <div
                        key={col.key}
                        className="grid grid-cols-[100px_minmax(0,1fr)] sm:block gap-2 items-start min-w-0"
                      >
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 leading-tight pt-0.5 sm:block">
                          {col.header}
                        </span>
                        <div className="text-[13px] text-slate-700 min-w-0 break-words sm:mt-0.5">
                          {col.render ? col.render(row) : row[col.key] ?? '-'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {actionCol && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5">
                    {actionCol.render ? actionCol.render(row) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Centered Loading & Empty States (outside scrollable table container so never cut off) */}
      {loading ? (
        <div className="px-4 py-12 text-center text-slate-500">
          <div className="inline-flex items-center gap-2.5 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Loading records...</span>
          </div>
        </div>
      ) : paginated.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <div className="max-w-sm mx-auto">
            <p className="text-base font-semibold text-slate-800">{emptyTitle}</p>
            <p className="text-sm text-slate-500 mt-1">{emptyDescription}</p>
            {emptyAction && <div className="mt-4">{emptyAction}</div>}
          </div>
        </div>
      ) : null}

      <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-t border-slate-200/80 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs sm:text-[13px] text-slate-600">
        <div className="flex items-center gap-2.5">
          <span>Rows:</span>
          {!serverPagination && (
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[13px] font-medium"
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
          <span className="text-slate-500 tabular-nums">
            Showing {paginated.length} of {serverPagination ? serverPagination.total : sortedData.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() =>
              serverPagination
                ? serverPagination.onPageChange(safePage - 1)
                : setPage((p) => Math.max(1, p - 1))
            }
            className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100 transition-colors"
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 font-medium tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() =>
              serverPagination
                ? serverPagination.onPageChange(safePage + 1)
                : setPage((p) => Math.min(totalPages, p + 1))
            }
            className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100 transition-colors"
            aria-label="Next page"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
