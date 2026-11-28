import { useCallback, useEffect, useMemo, useState } from 'react';
import moment from 'moment';
import * as XLSX from 'xlsx';
import { Download, ExternalLink, PackageSearch, RotateCw, X } from 'lucide-react';
import api from '../../../api';
import { formatNumber, OFFICES, officeLabel } from '../OrdersControl/controlRules';

import '../OrdersControl/OrdersControl.scss';

// X-Tracking > رسوم الطرود (owner 2026-11-28): every transport and customs fee of the open orders,
// what is still owed on it (from the books), the handed-over-but-unpaid ones first. Paid from the
// order's Payments tab; this page follows them. Data: GET /package-fees/board (utils/packageFees.js).
type FeeStatus = 'unpaid' | 'partial' | 'paid' | 'unposted';
type FeeRow = {
  orderMongoId: string, orderId: string, office: string, orderDate: string, packageId: string, trackingNumber: string,
  received: boolean, deliveredAt: string | null, field: 'domesticFee' | 'customsFee', label: string,
  amount: number, currency: 'LYD' | 'USD', usd: number, status: FeeStatus, openUsd: number, openAmount: number,
  customer: { customerId: string, name: string } | null,
};
type Board = { rows: FeeRow[], totals: { owedLyd: number, owedUsd: number, deliveredUnpaid: number } };

type View = 'owed' | 'deliveredOwed' | 'paid' | 'all';
type Filters = { view: View, field: string, office: string, delivered: string, search: string };
const DEFAULT_FILTERS: Filters = { view: 'owed', field: 'all', office: 'all', delivered: 'all', search: '' };
const STORAGE_KEY = 'xtracking.packageFees.filters';
const PAGE_SIZE = 50;

const STATUS: Record<FeeStatus, { label: string, tone: string }> = {
  unpaid: { label: 'غير مدفوعة', tone: 'is-danger' },
  partial: { label: 'مدفوعة جزئيًا', tone: 'is-warn' },
  paid: { label: 'مدفوعة', tone: 'is-ok' },
  unposted: { label: 'لم تُسجَّل محاسبيًا', tone: 'is-info' },
};
const VIEWS: { value: View, label: string }[] = [
  { value: 'owed', label: 'غير مدفوعة' },
  { value: 'deliveredOwed', label: 'سُلِّمت ولم تُدفع' },
  { value: 'paid', label: 'مدفوعة' },
  { value: 'all', label: 'الكل' },
];
const FIELDS = [{ value: 'domesticFee', label: 'نقل داخلي' }, { value: 'customsFee', label: 'تخليص جمركي' }];

const isOwed = (row: FeeRow) => row.status !== 'paid';
const inView = (row: FeeRow, view: View) => (view === 'all' ? true : view === 'paid' ? !isOwed(row) : view === 'owed' ? isOwed(row) : isOwed(row) && row.received);
const money = (value: number, currency: string) => `${formatNumber(Math.round(value * 100) / 100)} ${currency === 'USD' ? '$' : 'LYD'}`;

const loadFilters = (): Filters => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    return saved ? { ...DEFAULT_FILTERS, ...saved, search: '' } : DEFAULT_FILTERS;
  } catch (error) {
    return DEFAULT_FILTERS;
  }
};

const PackageFeesBoard = () => {
  const [data, setData] = useState<Board | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      setData((await api.get('package-fees/board')).data);
    } catch (err: any) {
      setError(err?.response?.status === 403 ? 'ليست لديك صلاحية متابعة رسوم الطرود.' : 'تعذر تحميل الرسوم. حاول مرة أخرى.');
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setPage(1);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, search: '' }));
    } catch (err) {
      // Not important: the filters just won't be remembered
    }
  };

  const rows = useMemo(() => data?.rows || [], [data]);
  // Everything but the view, so each view button can show its count
  const base = useMemo(() => {
    const term = filters.search.trim().toLowerCase();
    return rows.filter((row) => (filters.field === 'all' || row.field === filters.field)
      && (filters.office === 'all' || row.office === filters.office)
      && (filters.delivered === 'all' || (filters.delivered === 'yes') === row.received)
      && (!term || [row.orderId, row.trackingNumber, row.customer?.customerId, row.customer?.name].some((value) => String(value || '').toLowerCase().includes(term))));
  }, [rows, filters.field, filters.office, filters.delivered, filters.search]);
  const filtered = useMemo(() => base.filter((row) => inView(row, filters.view)), [base, filters.view]);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((view) => [view.value, base.filter((row) => inView(row, view.value)).length])), [base]);
  const owedShown = useMemo(() => ({
    LYD: filtered.filter(isOwed).filter((r) => r.currency === 'LYD').reduce((s, r) => s + r.openAmount, 0),
    USD: filtered.filter(isOwed).filter((r) => r.currency === 'USD').reduce((s, r) => s + r.openAmount, 0),
  }), [filtered]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportExcel = () => {
    const sheet = XLSX.utils.json_to_sheet(filtered.map((row) => ({
      'الزبون': row.customer?.name || '', 'رمز الزبون': row.customer?.customerId || '', 'الطلبية': row.orderId, 'المكتب': officeLabel(row.office),
      'الطرد': row.trackingNumber, 'سُلِّم': row.received ? 'نعم' : 'لا', 'الرسم': row.label, 'المبلغ': row.amount, 'العملة': row.currency,
      'الباقي': row.openAmount, 'الحالة': STATUS[row.status].label,
    })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'رسوم الطرود');
    XLSX.writeFile(book, `رسوم الطرود ${moment().format('DD-MM-YYYY')}.xlsx`);
  };

  const chips = [
    filters.field !== 'all' && { label: FIELDS.find((f) => f.value === filters.field)?.label || '', clear: { field: 'all' } },
    filters.office !== 'all' && { label: officeLabel(filters.office), clear: { office: 'all' } },
    filters.delivered !== 'all' && { label: filters.delivered === 'yes' ? 'مُسلَّمة' : 'لم تُسلَّم', clear: { delivered: 'all' } },
    filters.search && { label: `بحث: ${filters.search}`, clear: { search: '' } },
  ].filter(Boolean) as { label: string, clear: Partial<Filters> }[];

  const tile = (label: string, value: string, note: string, tone: string, view: View) => (
    <button type="button" className={`oc-tile ${tone} ${filters.view === view ? 'is-active' : ''}`} aria-pressed={filters.view === view} onClick={() => update({ view })}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </button>
  );
  const totals = data?.totals;

  return (
    <div className="oc" dir="rtl" lang="ar">
      <header className="oc-head">
        <div>
          <h1>رسوم الطرود</h1>
          <p>رسوم النقل الداخلي والتخليص الجمركي على الطرود: ما دُفع منها وما بقي على العملاء. تُدفع من صفحة الطلبية في تبويب Payments.</p>
        </div>
        <div className="oc-head-actions">
          <button type="button" className="oc-btn" onClick={load} disabled={isLoading}>
            <RotateCw size={15} strokeWidth={2} />
            تحديث
          </button>
          <button type="button" className="oc-btn is-primary" onClick={exportExcel} disabled={filtered.length === 0}>
            <Download size={15} strokeWidth={2} />
            تصدير Excel
          </button>
        </div>
      </header>

      {error &&
        <div className="oc-note is-error" role="alert">
          <span>{error}</span>
          <button type="button" className="oc-btn is-small" onClick={load}>إعادة المحاولة</button>
        </div>
      }

      {totals && (
        <section className="oc-tiles" aria-label="ملخص">
          {tile('سُلِّمت ولم تُدفع', formatNumber(totals.deliveredUnpaid), 'الطرد خرج والرسوم ما وصلت بعد', 'is-danger', 'deliveredOwed')}
          {tile('غير مدفوع بالدينار', money(totals.owedLyd, 'LYD'), 'كل الرسوم بالدينار الباقية على العملاء', 'is-warn', 'owed')}
          {tile('غير مدفوع بالدولار', money(totals.owedUsd, 'USD'), 'كل الرسوم بالدولار الباقية على العملاء', 'is-warn', 'owed')}
          {tile('مدفوعة', formatNumber(rows.filter((r) => !isOwed(r)).length), 'رسوم دُفعت بالكامل', 'is-ok', 'paid')}
        </section>
      )}

      <section className="oc-panel" aria-label="الفلاتر">
        <div className="oc-stages" role="group" aria-label="الحالة">
          {VIEWS.map((view) => (
            <button key={view.value} type="button" aria-pressed={filters.view === view.value} onClick={() => update({ view: view.value })}>
              {view.label} <em>{counts[view.value] || 0}</em>
            </button>
          ))}
        </div>
        <div className="oc-filters">
          <label className="oc-field">
            <span>بحث</span>
            <input type="search" value={filters.search} placeholder="الاسم، رمز العميل، رقم الطلبية أو التتبع" onChange={(event) => update({ search: event.target.value })} />
          </label>
          <label className="oc-field">
            <span>نوع الرسم</span>
            <select value={filters.field} onChange={(event) => update({ field: event.target.value })}>
              <option value="all">الكل</option>
              {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </label>
          <label className="oc-field">
            <span>المكتب</span>
            <select value={filters.office} onChange={(event) => update({ office: event.target.value })}>
              <option value="all">كل المكاتب</option>
              {OFFICES.map((office) => <option key={office.value} value={office.value}>{office.label}</option>)}
            </select>
          </label>
          <label className="oc-field">
            <span>الطرد</span>
            <select value={filters.delivered} onChange={(event) => update({ delivered: event.target.value })}>
              <option value="all">مُسلَّم وغير مُسلَّم</option>
              <option value="yes">مُسلَّم</option>
              <option value="no">لم يُسلَّم بعد</option>
            </select>
          </label>
        </div>
      </section>

      {chips.length > 0 &&
        <div className="oc-active-filters">
          <span>الفلاتر المطبقة:</span>
          {chips.map((chip) => (
            <button key={chip.label} type="button" onClick={() => update(chip.clear)} aria-label={`إزالة ${chip.label}`}>
              {chip.label}
              <X size={12} strokeWidth={2.5} />
            </button>
          ))}
          <button type="button" onClick={() => update({ ...DEFAULT_FILTERS, view: filters.view })}>مسح الكل</button>
        </div>
      }

      {isLoading && !data ? (
        <div className="oc-skeleton" aria-busy="true" aria-label="جارٍ التحميل">
          {Array.from({ length: 6 }).map((_, i) => <i key={i} />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="oc-empty">
          <PackageSearch size={30} strokeWidth={1.5} />
          <strong>{rows.length === 0 ? 'لا توجد رسوم على الطرود' : filters.view === 'owed' || filters.view === 'deliveredOwed' ? 'لا توجد رسوم غير مدفوعة' : 'لا توجد نتائج مطابقة'}</strong>
          <p>{rows.length === 0 ? 'تُضاف رسوم النقل الداخلي أو التخليص من تفاصيل الطرد في صفحة الطلبية.' : 'غيّر الفلاتر أو اختر «الكل».'}</p>
        </div>
      ) : (
        <>
          <div className="oc-results-head">
            <span>
              <strong>{formatNumber(filtered.length)}</strong> رسم
              {(owedShown.LYD > 0 || owedShown.USD > 0) && <>، الباقي منها <strong>{[owedShown.LYD > 0 && money(owedShown.LYD, 'LYD'), owedShown.USD > 0 && money(owedShown.USD, 'USD')].filter(Boolean).join(' و')}</strong></>}
            </span>
            {isLoading && <span>جارٍ التحديث…</span>}
          </div>

          <div className="oc-table-wrap">
            <table className="oc-table">
              <thead>
                <tr>
                  <th>الزبون</th>
                  <th>الطلبية</th>
                  <th>الطرد</th>
                  <th>الرسم</th>
                  <th className="is-num">المبلغ</th>
                  <th className="is-num">الباقي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={`${row.packageId}-${row.field}`}>
                    <td>
                      <div className="oc-cell">
                        <strong>{row.customer?.name || 'غير معروف'}</strong>
                        <small>{row.customer?.customerId}</small>
                      </div>
                    </td>
                    <td>
                      <div className="oc-cell">
                        <a href={`/invoice/${row.orderMongoId}/edit`} target="_blank" rel="noreferrer" className="oc-mono" title="فتح الطلبية للدفع">
                          {row.orderId} <ExternalLink size={11} strokeWidth={2} />
                        </a>
                        <small>{officeLabel(row.office)}</small>
                      </div>
                    </td>
                    <td>
                      <div className="oc-cell">
                        {row.trackingNumber ? <span className="oc-mono">{row.trackingNumber}</span> : <small>-</small>}
                        <small>{row.received ? `سُلِّم${row.deliveredAt ? ` ${moment(row.deliveredAt).format('DD/MM/YYYY')}` : ''}` : 'لم يُسلَّم بعد'}</small>
                      </div>
                    </td>
                    <td>{row.label}</td>
                    <td className="is-num">{money(row.amount, row.currency)}</td>
                    <td className="is-num">{isOwed(row) ? <strong>{money(row.openAmount, row.currency)}</strong> : '-'}</td>
                    <td><span className={`oc-issue ${STATUS[row.status].tone}`}>{STATUS[row.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="oc-pagination">
              <button type="button" className="oc-btn is-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
              <span>صفحة {page} من {pages}</span>
              <button type="button" className="oc-btn is-small" disabled={page >= pages} onClick={() => setPage(page + 1)}>التالي</button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default PackageFeesBoard;
