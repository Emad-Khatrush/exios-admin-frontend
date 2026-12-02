import * as XLSX from 'xlsx';

// One row of the China warehouse Excel as the API takes it (smart shipment import, owner 2026-12-01).
// Columns are found by their header words, so a reordered or extended file still reads the same.
export type RawRow = {
  line: number
  date: string // YYYY-MM-DD
  rawCode: string
  rawTracking: string
  boxes: number
  weight: number
  cbm: number
  rawMethod: string
  remark2: string
};

type Field = 'date' | 'code' | 'tracking' | 'boxes' | 'weight' | 'cbm' | 'method';

const COLUMNS: Record<Field, { words: string[], label: string }> = {
  date: { words: ['日期', 'date'], label: 'التاريخ' },
  code: { words: ['客户代码', 'client code'], label: 'كود العميل' },
  tracking: { words: ['订单号', 'order number'], label: 'رقم التتبع' },
  boxes: { words: ['包裹件数', 'boxes'], label: 'عدد الصناديق' },
  weight: { words: ['g.w', '重量', '毛重', 'weight', 'kg'], label: 'الوزن' },
  cbm: { words: ['cbm', '体积', 'volume', 'm3'], label: 'الحجم' },
  method: { words: ['air/sea', '空运/海运', '运输方式', 'method', 'shipping'], label: 'طريقة الشحن' },
};
const REQUIRED: Field[] = ['date', 'code', 'tracking'];

const text = (value: unknown) => String(value ?? '').trim();
const number = (value: unknown) => {
  const n = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};
const pad = (n: number) => String(n).padStart(2, '0');

// Excel keeps dates as day numbers; some files type them as text
const dateOf = (value: unknown): string => {
  if (typeof value === 'number' && value > 0) {
    const d = XLSX.SSF.parse_date_code(value);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : '';
  }
  const match = text(value).match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  return match ? `${match[1]}-${pad(Number(match[2]))}-${pad(Number(match[3]))}` : '';
};

const findColumns = (header: unknown[]) => {
  const names = header.map((cell) => text(cell).toLowerCase().replace(/\s+/g, ' '));
  const columns = {} as Record<Field, number>;
  (Object.keys(COLUMNS) as Field[]).forEach((field) => {
    columns[field] = names.findIndex((name) => COLUMNS[field].words.some((word) => name.includes(word)));
  });
  const remarks = names.map((name, index) => (/remark|备注/.test(name) ? index : -1)).filter((index) => index >= 0);
  return { columns, remark2: remarks[1] ?? -1 };
};

const sheetRows = (sheet: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, blankrows: true });

// A row the user hid, by an Excel filter or by hand, is not part of what they want entered (owner
// 2026-12-01). The rows list starts at the sheet's first used row.
const hiddenRow = (sheet: XLSX.WorkSheet) => {
  const start = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r : 0;
  return (index: number) => !!sheet['!rows']?.[start + index]?.hidden;
};

export const readWorkbook = (data: ArrayBuffer): { rows: RawRow[], error?: string, warnings: string[], hiddenSkipped: number } => {
  let book: XLSX.WorkBook;
  try {
    // cellStyles: also reads which rows are hidden
    book = XLSX.read(new Uint8Array(data), { type: 'array', cellStyles: true });
  } catch {
    return { rows: [], error: 'تعذر قراءة الملف، تأكد أنه ملف إكسل', warnings: [], hiddenSkipped: 0 };
  }
  // Only the first sheet of the file; any other sheet is not read (owner 2026-12-01)
  const mainSheet = book.Sheets[book.SheetNames[0]];
  const main = mainSheet ? sheetRows(mainSheet) : [];
  const isHidden = mainSheet ? hiddenRow(mainSheet) : () => false;
  let hiddenSkipped = 0;
  const headerIndex = main.slice(0, 10).findIndex((row) => findColumns(row).columns.code >= 0 && findColumns(row).columns.tracking >= 0);
  const { columns, remark2 } = findColumns(main[Math.max(headerIndex, 0)] || []);
  const missing = REQUIRED.find((field) => columns[field] < 0);
  if (missing) return { rows: [], error: `لم أجد عمود ${COLUMNS[missing].label} في الملف`, warnings: [], hiddenSkipped: 0 };
  // Optional columns not found would read as zeros and «unknown»: said before anything is uploaded
  const warnings: string[] = [];
  if (columns.weight < 0 && columns.cbm < 0) warnings.push('لم أجد عمود الوزن ولا عمود الحجم: ستكون كل الأوزان صفرًا');
  if (columns.method < 0) warnings.push('لم أجد عمود طريقة الشحن: ستكون كل الطلبيات «غير معروف»');

  const cell = (row: unknown[], index: number) => (index >= 0 ? row[index] : '');
  const rows: RawRow[] = [];
  main.slice(headerIndex + 1).forEach((row, index) => {
    const rawCode = text(cell(row, columns.code));
    const rawTracking = text(cell(row, columns.tracking));
    const date = dateOf(cell(row, columns.date));
    if (!rawCode && !rawTracking) return;
    if (isHidden(headerIndex + 1 + index)) { hiddenSkipped += 1; return; }
    rows.push({
      line: headerIndex + index + 2, date, rawCode, rawTracking,
      boxes: number(cell(row, columns.boxes)), weight: number(cell(row, columns.weight)), cbm: number(cell(row, columns.cbm)),
      rawMethod: text(cell(row, columns.method)), remark2: text(cell(row, remark2)),
    });
  });

  return { rows, warnings, hiddenSkipped };
};

// Rows the API would refuse (no date): shown before upload so staff fix them in the file
export const rowsWithoutDate = (rows: RawRow[]) => rows.filter((row) => !row.date);
