/**
 * Parse page, limit, skip, and sort options from Express query parameters.
 */
export function parsePagination(query = {}, defaultSort = { createdAt: -1 }) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  const skip = (page - 1) * limit;

  let sort = defaultSort;
  if (query.sort_by) {
    const dir = String(query.sort_order || 'desc').toLowerCase() === 'asc' ? 1 : -1;
    sort = { [String(query.sort_by)]: dir };
  }

  return { page, limit, skip, sort };
}

export function buildPaginationMeta(total, page, limit) {
  return {
    total,
    page,
    limit,
    total_pages: Math.max(1, Math.ceil(total / limit)),
  };
}
