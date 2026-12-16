import ExcelJS from 'exceljs';

function normalizeCell(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val;
  if (typeof val === 'object' && typeof val.toString === 'function') {
    return val.toString();
  }
  return val;
}

/**
 * Generate an Excel (.xlsx) workbook buffer supporting multiple worksheets,
 * typed columns, date/currency formats, and summary totals.
 *
 * @param {{
 *   title: string,
 *   sheets: Array<{
 *     name: string,
 *     rows: Array<Record<string, any>>,
 *     totals?: Record<string, any>
 *   }>
 * }} options
 */
export async function generateWorkbookBuffer({ title = 'TravelPro Report', sheets = [] }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TravelPro ERP';
  workbook.created = new Date();
  workbook.title = title;

  for (const sheetCfg of sheets) {
    const safeName = String(sheetCfg.name || 'Report').replace(/[\\/*?:[\]]/g, '').slice(0, 31);
    const sheet = workbook.addWorksheet(safeName || 'Report');
    const rows = Array.isArray(sheetCfg.rows) ? sheetCfg.rows : [];

    if (rows.length === 0) {
      sheet.addRow(['No records found for selected filters']);
      continue;
    }

    const keys = Object.keys(rows[0]);
    sheet.columns = keys.map((key) => ({
      header: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      key,
      width: Math.max(14, Math.min(34, key.length + 6)),
    }));

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F766E' },
    };

    for (const row of rows) {
      const normalized = {};
      for (const k of keys) {
        normalized[k] = normalizeCell(row[k]);
      }
      const added = sheet.addRow(normalized);
      keys.forEach((k, idx) => {
        const cell = added.getCell(idx + 1);
        if (cell.value instanceof Date) {
          cell.numFmt = 'yyyy-mm-dd';
        } else if (typeof cell.value === 'number' && !Number.isInteger(cell.value)) {
          cell.numFmt = '#,##0.00';
        }
      });
    }

    if (sheetCfg.totals && Object.keys(sheetCfg.totals).length > 0) {
      sheet.addRow([]);
      const totalsRow = sheet.addRow({
        [keys[0]]: 'TOTALS',
        ...sheetCfg.totals,
      });
      totalsRow.font = { bold: true };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
