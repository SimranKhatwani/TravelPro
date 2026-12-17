import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, ArrowUpDown, Loader2 } from 'lucide-react';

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
      <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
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
              className="px-3 py-2 text-sm bg-white border border-slate-200/90 rounded-xl text-slate-700 font-medium focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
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

        {toolbarExtra && <div className="flex items-center gap-2.5">{toolbarExtra}</div>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/90">
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => col.sortable && toggleSort(col.key)}
                  className={`px-4 py-3.5 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap ${
                    col.sortable ? 'cursor-pointer hover:text-slate-900 select-none' : ''
                  } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {col.header}
                    {col.sortable && <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-14 text-center text-slate-500">
                  <div className="inline-flex items-center gap-2.5 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                    <span>Loading records...</span>
                  </div>
                </td>
              </tr>
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-14 text-center">
                  <div className="max-w-sm mx-auto">
                    <p className="text-base font-semibold text-slate-800">{emptyTitle}</p>
                    <p className="text-sm text-slate-500 mt-1">{emptyDescription}</p>
                    {emptyAction && <div className="mt-4">{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              paginated.map((row, idx) => (
                <tr
                  key={(rowKey && row[rowKey]) || row._id || row.id || idx}
                  className="hover:bg-slate-50/90 transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3.5 ${col.align === 'right' ? 'text-right tabular-nums' : ''} ${col.className || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '-'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-3.5 border-t border-slate-200/80 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-600">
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
