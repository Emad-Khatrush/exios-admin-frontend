import moment from 'moment';

// An account's statement for the auditor (owner 2026-12-02): quick periods, and the statement as an
// Excel sheet with its title, period, opening balance, every movement with its running balance, and
// the closing balance. Amounts come from the API in minor units (cents).

export type Period = { key: string, label: string, from: string, to: string };

const DAY = 'YYYY-MM-DD';

export const periodPresets = (today: string): Period[] => {
  const t = moment(today, DAY);
  const lastMonth = t.clone().subtract(1, 'month');
  const lastYear = t.clone().subtract(1, 'year');
  return [
    { key: 'today', label: 'اليوم', from: today, to: today },
    { key: 'yesterday', label: 'أمس', from: t.clone().subtract(1, 'day').format(DAY), to: t.clone().subtract(1, 'day').format(DAY) },
    { key: 'week', label: 'آخر 7 أيام', from: t.clone().subtract(6, 'days').format(DAY), to: today },
    { key: 'month', label: 'هذا الشهر', from: t.clone().startOf('month').format(DAY), to: today },
    { key: 'lastMonth', label: 'الشهر الماضي', from: lastMonth.clone().startOf('month').format(DAY), to: lastMonth.clone().endOf('month').format(DAY) },
    { key: 'year', label: 'هذه السنة', from: t.clone().startOf('year').format(DAY), to: today },
    { key: 'lastYear', label: 'السنة الماضية', from: lastYear.clone().startOf('year').format(DAY), to: lastYear.clone().endOf('year').format(DAY) },
  ];
};

type Options = { from: string, to: string, eventLabels: Record<string, string>, decimals?: number };

const money = (minor: number | undefined, decimals = 2) => (minor ? Math.round(minor) / 10 ** decimals : '');
const always = (minor: number | undefined, decimals = 2) => Math.round(minor || 0) / 10 ** decimals;
const noteOf = (row: any) => (row.reversalOf ? 'قيد إلغاء' : row.status === 'reversed' ? 'قيد مُلغى' : '');

// The sheet's rows (array of arrays): what is written to Excel, also what the tests read
export const ledgerSheet = (data: any, { from, to, eventLabels, decimals = 2 }: Options): (string | number)[][] => {
  const { account, opening, closing, movements = [] } = data;
  const foreign = !!account.currency && account.currency !== 'USD';
  const cur = account.currency || 'USD';
  const rows: (string | number)[][] = [
    [`كشف حساب: ${account.code} ${account.name}`],
    [`الفترة: من ${from || 'البداية'} إلى ${to || 'اليوم'}`, '', '', `العملة: ${cur}`],
    [],
    foreign
      ? ['التاريخ', 'رقم القيد', 'البيان', 'نوع العملية', 'مدين ($)', 'دائن ($)', `المبلغ (${cur})`, 'السعر', 'الرصيد ($)', `الرصيد (${cur})`, 'ملاحظة']
      : ['التاريخ', 'رقم القيد', 'البيان', 'نوع العملية', 'مدين', 'دائن', 'الرصيد', 'ملاحظة'],
  ];
  const firstDay = from || movements[0]?.day || '';
  rows.push(foreign
    ? [firstDay, '', 'الرصيد الافتتاحي', '', '', '', '', '', always(opening.usd), always(opening.foreign, decimals), '']
    : [firstDay, '', 'الرصيد الافتتاحي', '', '', '', always(opening.usd), '']);
  let debit = 0;
  let credit = 0;
  movements.forEach((row: any) => {
    debit += row.line.debit || 0;
    credit += row.line.credit || 0;
    const text = row.line.label || row.description || '';
    const kind = eventLabels[row.eventType] || row.eventType || '';
    rows.push(foreign
      ? [row.day, row.number || '', text, kind, money(row.line.debit), money(row.line.credit), money(row.line.amountCurrency, decimals), row.line.rate || '',
        always(row.balanceUsd), always(row.balanceForeign, decimals), noteOf(row)]
      : [row.day, row.number || '', text, kind, money(row.line.debit), money(row.line.credit), always(row.balanceUsd), noteOf(row)]);
  });
  const lastDay = to || movements[movements.length - 1]?.day || '';
  rows.push(foreign
    ? [lastDay, '', 'الرصيد الختامي', '', always(debit), always(credit), '', '', always(closing.usd), always(closing.foreign, decimals), '']
    : [lastDay, '', 'الرصيد الختامي', '', always(debit), always(credit), always(closing.usd), '']);
  rows.push([`عدد الحركات: ${movements.length}`]);
  return rows;
};

// Writes the statement as an .xlsx file, right to left, with readable column widths
export const exportLedgerExcel = async (data: any, options: Options) => {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.aoa_to_sheet(ledgerSheet(data, options));
  const wide = data.account.currency && data.account.currency !== 'USD';
  sheet['!cols'] = (wide ? [12, 18, 48, 20, 12, 12, 14, 8, 14, 14, 12] : [12, 18, 48, 20, 14, 14, 16, 12]).map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'كشف الحساب');
  book.Workbook = { Views: [{ RTL: true }] } as any;
  XLSX.writeFile(book, `كشف-${data.account.code}-${options.from || 'البداية'}-${options.to || 'اليوم'}.xlsx`);
};
