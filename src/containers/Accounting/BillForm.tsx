import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert, Autocomplete, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, MenuItem, TextField,
} from '@mui/material';
import { Plus, X } from 'lucide-react';
import { CURRENCY_DECIMALS, acc, errorText, newKey, sys } from './accountingApi';
import { accountLabel, useAccountingData } from './useAccountingData';
import { RemotePicker, VENDOR_TYPES, orderLabel, today, tripLabel, useVendors } from './shared';
import CustodyHolderPicker, { custodyExceeded } from './CustodyHolderPicker';
import { Amount, Badge, Ltr, Money, PageHeader, Panel } from './ui';
import { TARGET_LABELS } from './Bills';
import { beforeCountText, isBeforeCount, useCountDay } from '../../utils/useCountDay';
import DayField from './DayField';
import ReceiptPicker, { attachReceipts } from './ReceiptPicker';
import { resplit, splitBalanced as isSplitBalanced, splitTotalMinor } from './tripSplit';
const blankLine = (target = 'expense') => ({
  key: newKey(), description: '', amount: '', target, office: '', accountId: '', trip: null as any, order: null as any, packageId: '', packages: [] as any[],
  // A trip line made by splitting the carrier's invoice over the trips of one bill of lading
  consolidationId: '',
  asset: { name: '', usefulLifeMonths: '', salvageValue: '' }, prepaid: { expenseAccountId: '', months: '', startMonth: '' },
});

const BillForm = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [params] = useSearchParams();
  const { accounts, offices, currencies } = useAccountingData();
  // ?vendorId: opened from a vendor's page, that vendor is filled in
  const vendorParam = !id ? params.get('vendorId') : null;
  const { vendors, reload: reloadVendors } = useVendors(vendorParam);
  const [form, setForm] = useState<any>({
    vendorId: !id ? params.get('vendorId') || '' : '', withoutVendor: false, vendorRef: '', day: today(), currency: 'USD', rate: '', note: '',
    isCreditNote: !!params.get('creditFor'), originalBillId: params.get('creditFor') || '', payNow: false, paidBeforeCount: false, paidImmediatelyFrom: '', employee: null,
  });
  const [lines, setLines] = useState<any[]>([blankLine(params.get('tripId') ? 'trip' : params.get('orderId') ? 'order' : 'expense')]);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // The receipt of a bill paid on the spot, attached to the payment made with it (owner 2026-12-02)
  const [receipts, setReceipts] = useState<File[]>([]);
  const [newVendor, setNewVendor] = useState<any>(null);
  const idempotencyKey = useRef(newKey());
  const [duplicateReview, setDuplicateReview] = useState<any>(null);
  const [duplicateReason, setDuplicateReason] = useState('');
  const [postedBill, setPostedBill] = useState<any>(null);
  const [loadingBill, setLoadingBill] = useState(!!id);
  const [editLock, setEditLock] = useState('');
  const [editReason, setEditReason] = useState('');
  const [financialReview, setFinancialReview] = useState<any>(null);
  const [historicalPayment, setHistoricalPayment] = useState('preserve');
  // A bill paid when it was entered: what was actually paid stays (default), or the payment was a
  // typing mistake too and follows the new value (owner 2026-11-28)
  const [paidOnSpot, setPaidOnSpot] = useState<'keep' | 'follow'>('keep');
  // ?duplicate=<id>: a new bill filled from an existing one (owner 2026-11-28)
  const duplicateOf = !id ? params.get('duplicate') : null;
  // An assumed historical payment marked unpaid earlier, which can be put back
  const [restorable, setRestorable] = useState<any>(null);
  const commitBusy = useRef(false);

  // The vendor filled in from its page brings its usual currency, as picking it does
  const vendorDefaulted = useRef(false);
  useEffect(() => {
    if (!vendorParam || vendorDefaulted.current || duplicateOf) return;
    const vendor = vendors.find((v) => v._id === vendorParam);
    if (!vendor) return;
    vendorDefaulted.current = true;
    if (vendor.defaultCurrency) setForm((prev: any) => (prev.vendorId === vendorParam ? { ...prev, currency: vendor.defaultCurrency } : prev));
  }, [vendors, vendorParam, duplicateOf]);

  const expenseAccounts = useMemo(() => accounts.filter((a) => a.type === 'expense' && !a.isGroup && a.isActive), [accounts]);
  const assetAccounts = useMemo(() => accounts.filter((a) => a.type === 'asset' && !a.isGroup && a.isActive && !a.isCash && a.code.startsWith('15')), [accounts]);
  const payAccounts = useMemo(() => accounts.filter((a) => a.isActive && !a.isGroup && (a.isCash || a.requires?.includes('employee'))), [accounts]);
  const payAccount = payAccounts.find((a) => a._id === form.paidImmediatelyFrom);
  // Paid on or before the count day: accounting takes it from the opening balance by itself
  const count = useCountDay();
  const paidBeforeCount = !form.isCreditNote && (form.payNow || form.paidBeforeCount) && isBeforeCount(count, form.day);

  // Prefilled from the "add expense" buttons (?tripId), or a draft / the original bill of a credit note
  useEffect(() => {
    const tripId = params.get('tripId');
    if (tripId) {
      acc.get('trips', { limit: 200 }).then((res: any) => {
        const trip = res.data.results.find((t: any) => t._id === tripId);
        if (trip) setLines([{ ...blankLine('trip'), trip }]);
      }).catch(() => {});
    }
    // From the accounting tab of an order: ?orderId (the document id) and ?orderNumber (to find it)
    const orderId = params.get('orderId');
    if (orderId && params.get('orderNumber')) {
      acc.get('lookup/orders', { search: params.get('orderNumber') }).then((res: any) => {
        const order = res.data.results.find((o: any) => o._id === orderId);
        if (order) setLines([{ ...blankLine('order'), order }]);
      }).catch(() => {});
    }
    const loadId = id || params.get('creditFor') || duplicateOf;
    if (!loadId) return;
    setLoadingBill(true);
    acc.get(`bills/${loadId}`).then((res: any) => {
      const { bill, trips, orders } = res.data;
      setPostedBill(id && bill.status === 'posted' ? bill : null);
      setRestorable(id ? res.data.restorableHistoricalPayment || null : null);
      setEditLock(id ? res.data.editLock || '' : '');
      const findById = (list: any[], value: any) => list.find((item) => item._id === value) || null;
      setForm((prev: any) => ({
        ...prev, vendorId: bill.vendorId?._id || bill.vendorId, currency: bill.currency, rate: bill.rate || '',
        ...(id ? { vendorRef: bill.vendorRef || '', day: bill.day, note: bill.note || '', isCreditNote: bill.isCreditNote, originalBillId: bill.originalBillId || '' }
          // A copy: a new bill of today, not a credit note, without the vendor's number of the original
          : duplicateOf ? { note: bill.note || '', isCreditNote: false, originalBillId: '' }
          : { isCreditNote: true }),
      }));
      const loaded = bill.lines.map((line: any) => ({
        ...blankLine(line.target), savedId: id ? line._id : undefined, description: line.description, amount: id || duplicateOf ? String(line.amount) : '', office: line.office || '',
        accountId: line.accountId || '', costCategory: line.costCategory || '', trip: findById(trips, line.tripId), order: findById(orders, line.orderId), packageId: line.packageId || '',
        // A credit note does not carry the split; the bill itself and its copy keep it
        consolidationId: (id || duplicateOf) && line.target === 'trip' && line.consolidationId ? String(line.consolidationId?._id || line.consolidationId) : '',
        asset: { name: line.asset?.name || '', usefulLifeMonths: line.asset?.usefulLifeMonths || '', salvageValue: line.asset?.salvageValue || '' },
        prepaid: { expenseAccountId: line.prepaid?.expenseAccountId || '', months: line.prepaid?.months || '', startMonth: line.prepaid?.startMonth || '' },
      }));
      setLines(loaded);
      loaded.forEach((line: any, index: number) => {
        if (line.target === 'customs') loadPackages(line.key, bill.lines[index].orderId, line.packageId);
      });
    }).catch((err: any) => setError(errorText(err))).finally(() => setLoadingBill(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, duplicateOf]);

  const update = (key: string, change: any) => setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...change } : line)));
  // A customs line names the package cleared: the order's packages, the only one picked by itself
  const loadPackages = (key: string, orderId?: string, keep = '') => {
    if (!orderId) return update(key, { packages: [], packageId: '' });
    sys.get(`acc/orders/${orderId}/packages-state`)
      .then((res: any) => {
        const packages = res.data.results || [];
        update(key, { packages, packageId: keep || (packages.length === 1 ? packages[0]._id : '') });
      })
      .catch(() => update(key, { packages: [] }));
  };
  const total = lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const rateValue = Number(form.rate) || (form.currency === 'USD' ? 1 : 0);
  // The bill of lading the bill was split over: the server recomputes the weights itself on post
  const billConsolidationId = lines.find((line) => line.target === 'trip' && line.consolidationId)?.consolidationId || '';

  // Split one trip line over the trips of its trip's bill of lading (by chargeable weight, editable)
  const [split, setSplit] = useState<any>(null);
  const [splitLoading, setSplitLoading] = useState('');
  const decimals = CURRENCY_DECIMALS[form.currency] ?? 2;
  const splitSumMinor = split ? splitTotalMinor(split.trips, decimals) : 0;
  const splitBalanced = !!split && isSplitBalanced(split.lineAmount, split.trips, decimals);
  // A trip ticked or unticked (owner 2026-12-02: sometimes the cost is for two of the trips only):
  // the weight split is done again over the ticked ones
  const toggleSplitTrip = (tripId: string) => setSplit((prev: any) => ({
    ...prev, trips: resplit(prev.lineAmount, prev.trips.map((t: any) => (String(t.tripId) === tripId ? { ...t, included: !t.included } : t)), decimals),
  }));
  const splitNoWeight = split ? split.trips.filter((t: any) => t.included && !(Number(t.weight) > 0)) : [];
  const startSplit = async (line: any) => {
    if (!line.trip?._id) return;
    if (!(Number(line.amount) > 0)) { setError('اكتب مبلغ السطر (فاتورة الناقل كاملة) أولاً ثم وزّعه على رحلات البوليصة.'); return; }
    setError(''); setSplitLoading(line.key);
    try {
      const found = (await acc.get('trip-consolidations', { tripId: line.trip._id })).data?.results || [];
      const consolidation = found[0];
      if (!consolidation) {
        setError(`الرحلة ${line.trip.voyage || ''} غير مربوطة ببوليصة مجمّعة. اربطها برحلات البوليصة من صفحة الرحلة أولاً.`);
        return;
      }
      const res = (await acc.get(`trip-consolidations/${consolidation._id}/split`, { amount: Number(line.amount) })).data;
      const tripsById = Object.fromEntries((consolidation.trips || []).map((t: any) => [String(t._id), t]));
      setSplit({
        lineKey: line.key, lineAmount: Number(line.amount), consolidationId: res.consolidationId || consolidation._id,
        billOfLading: res.billOfLading || consolidation.billOfLading || '', missingWeight: res.missingWeight || [],
        trips: resplit(Number(line.amount), (res.trips || []).map((t: any) => ({
          ...t, tripId: String(t.tripId), included: true, trip: tripsById[String(t.tripId)] || { _id: t.tripId, voyage: t.voyage }, amount: String(t.amount ?? ''),
        })), decimals),
      });
    } catch (err) { setError(errorText(err)); }
    finally { setSplitLoading(''); }
  };
  const confirmSplit = () => {
    if (!splitBalanced) return;
    setLines((prev) => prev.flatMap((line) => {
      if (line.key !== split.lineKey) return [line];
      return split.trips.filter((t: any) => t.included && Number(t.amount) > 0).map((t: any) => ({
        ...blankLine('trip'), description: [line.description.trim(), t.voyage || t.trip?.voyage].filter(Boolean).join(' · '),
        amount: String(Number(t.amount)), costCategory: line.costCategory || '', trip: t.trip, consolidationId: split.consolidationId,
      }));
    }));
    setSplit(null);
  };

  const body = () => ({
    withoutVendor: form.withoutVendor || undefined,
    vendorId: form.vendorId, vendorRef: form.vendorRef || undefined, day: form.day, currency: form.currency,
    rate: Number(form.rate) || undefined, note: form.note || undefined, idempotencyKey: idempotencyKey.current,
    isCreditNote: form.isCreditNote || undefined, originalBillId: form.isCreditNote ? form.originalBillId : undefined,
    paidImmediatelyFrom: form.payNow && !form.paidBeforeCount && !form.isCreditNote ? form.paidImmediatelyFrom : undefined,
    paidBeforeCount: form.paidBeforeCount && !form.isCreditNote ? true : undefined,
    employeeId: form.payNow && payAccount?.requires?.includes('employee') ? form.employee?._id : undefined,
    lines: lines.map((line) => ({
      ...(postedBill && line.savedId ? { _id: line.savedId } : {}),
      description: line.description, amount: Number(line.amount), target: line.target, office: line.office || undefined,
      quantity: line.target === 'stock' ? Number(line.quantity) : undefined,
      confirmCompanyOwned: line.target === 'stock' ? !!line.confirmCompanyOwned : undefined,
      tripId: line.target === 'trip' ? line.trip?._id : undefined,
      costCategory: line.target === 'trip' ? line.costCategory || undefined : undefined,
      consolidationId: line.target === 'trip' && line.consolidationId ? line.consolidationId : undefined,
      orderId: ['order', 'customs'].includes(line.target) ? line.order?._id : undefined,
      packageId: line.target === 'customs' ? line.packageId || undefined : undefined,
      accountId: ['expense', 'asset'].includes(line.target) ? line.accountId : undefined,
      asset: line.target === 'asset' ? { name: line.asset.name, usefulLifeMonths: Number(line.asset.usefulLifeMonths), salvageValue: Number(line.asset.salvageValue) || 0 } : undefined,
      prepaid: line.target === 'prepaid' ? { expenseAccountId: line.prepaid.expenseAccountId, months: Number(line.prepaid.months), startMonth: line.prepaid.startMonth || undefined } : undefined,
    })),
    consolidation: billConsolidationId ? { consolidationId: billConsolidationId } : undefined,
    ...(postedBill ? { updatedAt: postedBill.updatedAt, reason: editReason, historicalPayment, paidOnSpot } : {}),
  });

  // The preview again with the other choice for a bill paid on the spot (its fingerprint changes)
  const choosePaidOnSpot = async (value: 'keep' | 'follow') => {
    if (!financialReview || value === paidOnSpot) return;
    setPaidOnSpot(value);
    try {
      setIsSaving(true); setError('');
      const input = { ...financialReview.input, paidOnSpot: value };
      setFinancialReview({ ...(await acc.post(`bills/${id}/edit-preview`, input)).data, input });
    } catch (err) { setError(errorText(err)); }
    finally { setIsSaving(false); }
  };

  const save = async (asDraft: boolean, decision?: any) => {
    if (loadingBill || editLock || (postedBill && !editReason.trim())) return;
    if (form.withoutVendor && (!form.payNow || !form.paidImmediatelyFrom || form.paidBeforeCount)) {
      setError('اختر حساب الدفع الفعلي للمصروف بدون مورد محدد. المصروف الآجل يحتاج موردًا.');
      return;
    }
    try {
      setIsSaving(true);
      setError('');
      const input = { ...body(), ...(decision || {}) };
      if (postedBill) {
        const preview = (await acc.post(`bills/${id}/edit-preview`, input)).data;
        if (!decision && preview.duplicates?.results?.length) {
          setDuplicateReview({ ...preview.duplicates, input, asDraft: false }); setDuplicateReason(''); return;
        }
        setDuplicateReview(null);
        setFinancialReview({ ...preview, input });
        return;
      }
      if (!decision) {
        const preview = (await acc.post('bills/duplicate-preview', { ...input, excludeId: id })).data;
        if (preview.results.length) { setDuplicateReview({ ...preview, input, asDraft }); setDuplicateReason(''); return; }
      }
      let saved;
      if (id) {
        await acc.patch(`bills/${id}`, input);
        saved = asDraft ? { _id: id } : (await acc.post(`bills/${id}/post`)).data;
      } else {
        saved = (await acc.post('bills', { ...input, asDraft })).data;
      }
      // The receipt of a bill paid on the spot goes on its payment; the bill is posted even if this fails
      if (!asDraft && receipts.length) {
        const receiptError = await attachReceipts(saved.paymentId, receipts);
        if (receiptError) window.alert(`رُحّلت الفاتورة، لكن تعذر إرفاق الإيصال: ${receiptError} أرفقه من الدفعة في صفحة الفاتورة.`);
      }
      navigate(`/accounting/bills/${saved._id}`);
    } catch (err) {
      setError(errorText(err));
    }
    finally { setIsSaving(false); }
  };

  const commitEdit = async () => {
    if (commitBusy.current || !financialReview) return;
    commitBusy.current = true; setIsSaving(true); setError('');
    try {
      await acc.post(`bills/${id}/edit-posted`, { ...financialReview.input, fingerprint: financialReview.fingerprint });
      const returnTo = params.get('returnTo');
      navigate(returnTo?.startsWith('/inventory/') ? returnTo : `/accounting/bills/${id}`);
    } catch (err) { setError(errorText(err)); }
    finally { commitBusy.current = false; setIsSaving(false); }
  };

  const addVendor = async () => {
    try {
      const res = await acc.post('vendors', newVendor);
      await reloadVendors();
      setForm({ ...form, vendorId: res.data._id, currency: postedBill ? form.currency : newVendor.defaultCurrency });
      setNewVendor(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const officeSelect = (line: any) => (
    <TextField select label="المكتب" value={line.office} onChange={(e) => update(line.key, { office: e.target.value })} style={{ minWidth: 130 }}>
      {offices.filter((o) => o.isActive).map((o) => <MenuItem key={o.code} value={o.code}>{o.name}</MenuItem>)}
    </TextField>
  );

  return (
    <>
      <PageHeader
        title={postedBill ? `تعديل الفاتورة ${postedBill.number}` : form.isCreditNote ? 'إشعار دائن (مرتجع من المورد)' : id ? 'تعديل مسودة فاتورة' : 'فاتورة مورد جديدة'}
        subtitle="كل سطر يُحمَّل على رحلة أو طلب شراء أو مصروف أو أصل ثابت أو مصروف مقدم. تكاليف الرحلات والطلبات تبقى «قيد التنفيذ» حتى يُعترف بإيرادها."
      />
      {error && <Alert severity="error" className="mb-3">{error}</Alert>}
      {editLock && <Alert severity="warning" className="mb-3">{editLock}؛ تعديل الفاتورة غير متاح.</Alert>}
      {loadingBill && <p role="status">جارٍ تحميل الفاتورة…</p>}
      <Dialog open={!!financialReview} onClose={() => !isSaving && setFinancialReview(null)} fullWidth maxWidth="sm" dir="rtl" aria-labelledby="bill-edit-preview-title">
        <DialogTitle id="bill-edit-preview-title">معاينة أثر تعديل الفاتورة</DialogTitle>
        <DialogContent>
          {error && <Alert severity="error" className="mb-3">{error}</Alert>}
          {financialReview && <>
            <Alert severity="info" className="mb-3">{financialReview.historicalPayment === 'unpaid'
              ? 'سيُلغى أثر السداد التاريخي المفترض وتبقى التكلفة على الفاتورة. لا تتحرك الخزينة أو البنك؛ تسجل الدفعة الحقيقية لاحقًا على نفس الفاتورة.'
              : financialReview.historicalPayment === 'settle'
              ? 'يُعدَّل السداد التاريخي المفترض ليساوي قيمة الفاتورة الجديدة فتُغلق بالكامل. الفرق يُسجَّل على الرصيد الافتتاحي؛ لا تتحرك أي خزينة أو بنك.'
              : financialReview.historicalPayment === 'restore'
              ? 'يُسترجع السداد التاريخي كما كان قبل تحويل الفاتورة إلى غير مدفوعة، ويُلغى قيد التصحيح. لا تتحرك الخزينة أو البنك.'
              : financialReview.autoPayment
              ? `تُلغى الدفعة ${financialReview.autoPayment.number} وتُسجَّل دفعة جديدة بالقيمة والتاريخ المصححين من نفس الخزينة أو البنك، فتبقى الفاتورة مسددة بالكامل.`
              : 'يُحفظ التعديل وسببه وتُحدّث التكلفة. مبالغ الدفعات السابقة وعملاتها وحساباتها تبقى كما هي؛ قد ينتج متبقٍ للمورد أو رصيد لنا عنده.'}</Alert>
            {financialReview.spotPayment && (
              <div className="acc-choice-group mb-3" role="radiogroup" aria-label="الدفعة الفورية">
                <p className="mb-2"><strong>الفاتورة دُفعت عند إدخالها</strong> (الدفعة {financialReview.spotPayment.number}: <Amount value={financialReview.spotPayment.amount} currency={financialReview.spotPayment.currency} />). ماذا حدث فعلًا؟</p>
                <label className="d-flex gap-2 align-items-start mb-2">
                  <input type="radio" name="paid-on-spot" checked={paidOnSpot === 'keep'} disabled={isSaving} onChange={() => choosePaidOnSpot('keep')} />
                  <span><strong>المدفوع فعلًا كما هو</strong><br /><span className="acc-muted">تغيّرت قيمة الفاتورة فقط. الفرق يبقى للمورد (دفع جزئي) أو لنا عنده، والخزينة لا تتحرك.</span></span>
                </label>
                <label className="d-flex gap-2 align-items-start">
                  <input type="radio" name="paid-on-spot" checked={paidOnSpot === 'follow'} disabled={isSaving} onChange={() => choosePaidOnSpot('follow')} />
                  <span><strong>مبلغ الدفعة كان خطأ كتابة أيضًا</strong><br /><span className="acc-muted">دُفعت القيمة الجديدة نفسها: تُصحَّح الدفعة معها وتتحرك الخزينة أو البنك بالفرق.</span></span>
                </label>
              </div>
            )}
            <dl className="mb-3">
              <dt>القيمة الحالية</dt><dd><Amount value={financialReview.oldTotal} currency={financialReview.oldCurrency} /></dd>
              <dt>القيمة بعد التعديل</dt><dd><Amount value={financialReview.newTotal} currency={financialReview.newCurrency} /></dd>
              <dt>المسدّد والتسويات السابقة</dt><dd><Money value={financialReview.settledUsd} /></dd>
              {!!financialReview.removedSettlementUsd && <>
                <dt>السداد التاريخي المفترض المراد تصحيحه</dt><dd><Money value={financialReview.removedSettlementUsd} /></dd>
                <dt>المسدّد بعد التصحيح</dt><dd><Money value={financialReview.remainingSettlementUsd} /></dd>
                <dt>الحساب المقابل لتصحيح السداد</dt><dd>{financialReview.settlementCounterpart}{financialReview.settlementFromOpening ? ' · أُقفل المعلّق سابقًا في الافتتاحي' : ''}</dd>
                <dt>تاريخ قيد تصحيح السداد</dt><dd><Ltr>{financialReview.settlementCorrectionDay}</Ltr></dd>
                <dt>أثر التصحيح على الخزينة والبنك</dt><dd><Money value={0} /></dd>
              </>}
              {!!financialReview.settlementAdjustmentUsd && <>
                <dt>{financialReview.settlementAdjustmentUsd > 0 ? 'زيادة السداد التاريخي' : 'تخفيض السداد التاريخي'}</dt><dd><Money value={Math.abs(financialReview.settlementAdjustmentUsd)} /></dd>
                <dt>المسدّد بعد التسوية</dt><dd><Money value={financialReview.remainingSettlementUsd} /></dd>
                <dt>الحساب المقابل للفرق</dt><dd>{financialReview.settlementCounterpart}</dd>
                <dt>تاريخ قيد التسوية</dt><dd><Ltr>{financialReview.settlementCorrectionDay}</Ltr></dd>
                <dt>أثر التسوية على الخزينة والبنك</dt><dd><Money value={0} /></dd>
              </>}
              {financialReview.autoPayment && <>
                <dt>الدفعة الفورية {financialReview.autoPayment.number}</dt>
                <dd><Amount value={financialReview.autoPayment.oldAmount} currency={financialReview.autoPayment.currency} /> ← <Amount value={financialReview.autoPayment.newAmount} currency={financialReview.autoPayment.currency} /></dd>
                {financialReview.autoPayment.oldDay !== financialReview.autoPayment.newDay && <><dt>تاريخ الدفعة</dt><dd><Ltr>{financialReview.autoPayment.oldDay}</Ltr> ← <Ltr>{financialReview.autoPayment.newDay}</Ltr></dd></>}
              </>}
              {!!financialReview.restoredSettlementUsd && <>
                <dt>السداد التاريخي المسترجع</dt><dd><Money value={financialReview.restoredSettlementUsd} /></dd>
                <dt>المسدّد بعد الاسترجاع</dt><dd><Money value={financialReview.remainingSettlementUsd} /></dd>
                <dt>أثر الاسترجاع على الخزينة والبنك</dt><dd><Money value={0} /></dd>
              </>}
              <dt>{financialReview.newOpen < 0 ? 'رصيد لنا عند المورد بعد التعديل' : 'المتبقي للمورد بعد التعديل'}</dt><dd><Money value={Math.abs(financialReview.newOpen)} strong /></dd>
              <dt>التغير في التكلفة بالدولار</dt><dd><Money value={financialReview.costDelta} /></dd>
              <dt>تاريخ الفاتورة بعد التعديل</dt><dd><Ltr>{financialReview.day}</Ltr></dd>
            </dl>
            <p className="acc-muted">سبب التعديل: {financialReview.input.reason}</p>
          </>}
        </DialogContent>
        <DialogActions><Button disabled={isSaving} onClick={() => setFinancialReview(null)}>العودة للتعديل</Button>
          <Button variant="contained" disabled={isSaving} onClick={commitEdit}>{isSaving ? 'جارٍ الحفظ…' : 'اعتماد التعديل'}</Button></DialogActions>
      </Dialog>
      <Dialog open={!!duplicateReview} onClose={() => !isSaving && setDuplicateReview(null)} fullWidth maxWidth="md" dir="rtl">
        <DialogTitle>{postedBill ? 'راجع التكلفة المشابهة قبل اعتماد التعديل' : 'راجع التكلفة الموجودة قبل إنشاء فاتورة أخرى'}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" className="mb-3">تشابه البيانات لا يثبت التكرار. إذا كانت نفس العملية، استخدم الفاتورة المسجلة؛ لا تسجل تكلفة أو سداداً جديداً.</Alert>
          {(duplicateReview?.results || []).map((row: any) => <Panel key={row.key} title={`${row.number} · ${row.amount} ${row.currency}`}>
            <p>{row.reason} · {row.day}</p><Button onClick={() => navigate(row.url)}>فتح العملية المسجلة</Button>
            {!postedBill && row.billId && duplicateReview.input.lines.length === 1 && duplicateReview.input.lines[0].orderId && <Button disabled={isSaving || duplicateReason.trim().length < 10} onClick={async () => {
              setIsSaving(true); try {
                await acc.post(`bills/${row.billId}/link-order`, { orderId: duplicateReview.input.lines[0].orderId, reason: duplicateReason });
                navigate(`/accounting/bills/${row.billId}`);
              } catch (err) { setError(errorText(err)); } finally { setIsSaving(false); }
            }}>ربط الفاتورة الموجودة بالطلبية دون تكلفة جديدة</Button>}
          </Panel>)}
          <TextField label="سبب الربط أو سبب أنها عملية شراء مستقلة" multiline minRows={2} fullWidth value={duplicateReason} onChange={e => setDuplicateReason(e.target.value)} />
        </DialogContent>
        <DialogActions><Button disabled={isSaving} onClick={() => setDuplicateReview(null)}>العودة للتعديل</Button>
          {duplicateReview?.canConfirmIndependent && <Button disabled={isSaving || duplicateReason.trim().length < 10} onClick={() => save(duplicateReview.asDraft, { duplicateDecision: 'independent', duplicateReason, duplicateFingerprint: duplicateReview.fingerprint })}>تأكيد أنها عملية مستقلة وحفظ</Button>}
        </DialogActions>
      </Dialog>

      <fieldset disabled={isSaving || loadingBill || !!editLock} className="border-0 p-0 m-0 w-100">
      <Panel title="بيانات الفاتورة">
        {!id && !form.isCreditNote && <FormControlLabel control={<Checkbox checked={form.withoutVendor}
          onChange={(e) => { setForm({ ...form, withoutVendor: e.target.checked, vendorId: '', payNow: e.target.checked || form.payNow, paidBeforeCount: false }); setError(''); }} />}
          label="مصروف مباشر بدون مورد محدد" />}
        {form.withoutVendor && <Alert severity="info" className="mb-3">للمصاريف المدفوعة فقط. اختر حساب الدفع ووجهة كل سطر؛ أما المبلغ المستحق لجهة لاحقًا فيحتاج تحديد المورد.</Alert>}
        <div className="acc-form-grid">
          {!form.withoutVendor && <div className="d-flex gap-1 align-items-start" style={{ gridColumn: 'span 2' }}>
            <Autocomplete size="small" style={{ flex: 1 }} options={vendors} disabled={form.isCreditNote && !id}
              value={vendors.find((v) => v._id === form.vendorId) || null}
              getOptionLabel={(v: any) => `${v.name} · ${VENDOR_TYPES[v.type] || v.type}`} isOptionEqualToValue={(a: any, b: any) => a._id === b._id}
              onChange={(_, v: any) => setForm({ ...form, vendorId: v?._id || '', currency: postedBill ? form.currency : v?.defaultCurrency || form.currency })}
              renderInput={(p) => <TextField {...p} label="المورد" />} />
            {!form.isCreditNote && <Button onClick={() => setNewVendor({ name: '', type: 'supplier', defaultCurrency: 'USD' })}>جديد</Button>}
          </div>}
          <TextField label="رقم فاتورة المورد" value={form.vendorRef} onChange={(e) => setForm({ ...form, vendorRef: e.target.value })} />
          <DayField label="التاريخ" InputLabelProps={{ shrink: true }} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
          <TextField select label="العملة" value={form.currency} disabled={form.isCreditNote && !id} onChange={(e) => setForm({ ...form, currency: e.target.value, paidImmediatelyFrom: '' })}>
            {currencies.filter((c) => c.isActive).map((c) => <MenuItem key={c.code} value={c.code}>{c.code} · {c.name}</MenuItem>)}
          </TextField>
          {form.currency !== 'USD' && (
            <TextField type="number" label={`السعر (${form.currency} لكل دولار)`} value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} helperText="فارغ = سعر تاريخ العملية" />
          )}
        </div>
      </Panel>

      <Panel title="السطور" actions={<span className="acc-muted">الإجمالي <Amount value={total} currency={form.currency} /></span>}>
        <div className="acc-lines">
          {lines.map((line) => (
            <div key={line.key} className="acc-line">
              <div className="d-flex gap-2 flex-wrap align-items-start">
                <TextField select label="يُحمَّل على" value={line.target} onChange={(e) => update(line.key, { target: e.target.value })} style={{ width: 170 }} disabled={form.isCreditNote}>
                  {Object.entries(TARGET_LABELS).filter(([value]) => !postedBill || ['trip', 'order', 'expense', 'customs'].includes(value)).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                </TextField>
                <TextField label="الوصف" value={line.description} onChange={(e) => update(line.key, { description: e.target.value })} style={{ flex: 1, minWidth: 200 }} />
                <TextField type="number" label={`المبلغ (${form.currency})`} value={line.amount} onChange={(e) => update(line.key, { amount: e.target.value })} style={{ width: 160 }}
                  helperText={form.currency !== 'USD' && rateValue && Number(line.amount) ? <>≈ <Money value={Math.round((Number(line.amount) / rateValue) * 100)} /></> : undefined} />
                <IconButton size="small" aria-label="حذف السطر" disabled={lines.length <= 1} onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}><X size={16} /></IconButton>
              </div>
              <div className="d-flex gap-2 flex-wrap mt-2">
                {line.target === 'stock' && <>
                  <TextField type="number" label="كمية بضائع الشركة" value={line.quantity || ''} onChange={e => update(line.key, { quantity: e.target.value })} />
                  {officeSelect(line)}
                  <FormControlLabel control={<Checkbox checked={!!line.confirmCompanyOwned} onChange={e => update(line.key, { confirmCompanyOwned: e.target.checked })} />} label="البضاعة تملكها الشركة" />
                </>}
                {line.target === 'trip' && (
                  <div style={{ minWidth: 320, flex: 1 }}>
                    <RemotePicker endpoint="trips" minLength={0} label="الرحلة" value={line.trip} getLabel={tripLabel} disabled={form.isCreditNote}
                      onChange={(trip) => update(line.key, { trip, ...(trip?._id !== line.trip?._id ? { consolidationId: '' } : {}) })} />
                  </div>
                )}
                {line.target === 'trip' && line.consolidationId && <Badge tone="info">من توزيع بوليصة مجمّعة</Badge>}
                {line.target === 'trip' && line.trip?._id && !line.consolidationId && !form.isCreditNote && (
                  <Button size="small" variant="outlined" disabled={!!splitLoading} onClick={() => startSplit(line)}>
                    {splitLoading === line.key ? 'جارٍ البحث…' : 'وزّع على رحلات البوليصة'}
                  </Button>
                )}
                {line.target === 'trip' && (
                  <TextField select size="small" label="نوع التكلفة" value={line.costCategory || ''} onChange={(e) => update(line.key, { costCategory: e.target.value })} style={{ minWidth: 150 }}>
                    <MenuItem value="">غير مصنف</MenuItem>
                    {[['shipping', 'شحن'], ['customs', 'جمارك'], ['clearance', 'تخليص'], ['transport', 'نقل'], ['other', 'أخرى']].map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                  </TextField>
                )}
                {line.target === 'order' && (
                  <div style={{ minWidth: 320, flex: 1 }}>
                    <RemotePicker endpoint="lookup/orders" label="رقم الطلب" value={line.order} getLabel={orderLabel} onChange={(order) => update(line.key, { order })} disabled={form.isCreditNote} />
                  </div>
                )}
                {line.target === 'customs' && (
                  <>
                    <div style={{ minWidth: 320, flex: 1 }}>
                      <RemotePicker endpoint="lookup/orders" label="رقم الطلب" value={line.order} getLabel={orderLabel} onChange={(order) => { update(line.key, { order }); loadPackages(line.key, order?._id); }} disabled={form.isCreditNote} />
                    </div>
                    <TextField select size="small" label="الطرد المُخلَّص" value={line.packageId || ''} onChange={(e) => update(line.key, { packageId: e.target.value })} style={{ minWidth: 220 }} disabled={!line.order || form.isCreditNote}
                      helperText="التكلفة تنتظر حتى يُسلَّم الطرد ويُدفع ما بِيع به التخليص">
                      {(line.packages || []).map((p: any) => <MenuItem key={p._id} value={p._id}><Ltr>{p.tracking || p._id}</Ltr></MenuItem>)}
                    </TextField>
                  </>
                )}
                {line.target === 'expense' && (
                  <>
                    <Autocomplete size="small" style={{ minWidth: 300, flex: 1 }} options={expenseAccounts} disabled={form.isCreditNote}
                      value={expenseAccounts.find((a) => a._id === line.accountId) || null}
                      getOptionLabel={(a: any) => accountLabel(a)} isOptionEqualToValue={(a: any, b: any) => a._id === b._id}
                      onChange={(_, a: any) => update(line.key, { accountId: a?._id || '' })}
                      renderInput={(p) => <TextField {...p} label="حساب المصروف" />} />
                    {officeSelect(line)}
                  </>
                )}
                {line.target === 'asset' && (
                  <>
                    <TextField select label="حساب الأصل" value={line.accountId} onChange={(e) => update(line.key, { accountId: e.target.value })} style={{ minWidth: 220 }}>
                      {assetAccounts.map((a) => <MenuItem key={a._id} value={a._id}>{accountLabel(a)}</MenuItem>)}
                    </TextField>
                    <TextField label="اسم الأصل" value={line.asset.name} onChange={(e) => update(line.key, { asset: { ...line.asset, name: e.target.value } })} />
                    <TextField type="number" label="العمر (بالأشهر)" value={line.asset.usefulLifeMonths} onChange={(e) => update(line.key, { asset: { ...line.asset, usefulLifeMonths: e.target.value } })} style={{ width: 150 }} />
                    <TextField type="number" label="قيمة الخردة ($)" value={line.asset.salvageValue} onChange={(e) => update(line.key, { asset: { ...line.asset, salvageValue: e.target.value } })} style={{ width: 150 }} />
                    {officeSelect(line)}
                  </>
                )}
                {line.target === 'prepaid' && (
                  <>
                    <Autocomplete size="small" style={{ minWidth: 280 }} options={expenseAccounts}
                      value={expenseAccounts.find((a) => a._id === line.prepaid.expenseAccountId) || null}
                      getOptionLabel={(a: any) => accountLabel(a)} isOptionEqualToValue={(a: any, b: any) => a._id === b._id}
                      onChange={(_, a: any) => update(line.key, { prepaid: { ...line.prepaid, expenseAccountId: a?._id || '' } })}
                      renderInput={(p) => <TextField {...p} label="يُوزَّع على مصروف" />} />
                    <TextField type="number" label="عدد الأشهر" value={line.prepaid.months} onChange={(e) => update(line.key, { prepaid: { ...line.prepaid, months: e.target.value } })} style={{ width: 120 }} />
                    <TextField type="month" label="أول شهر" InputLabelProps={{ shrink: true }} value={line.prepaid.startMonth} onChange={(e) => update(line.key, { prepaid: { ...line.prepaid, startMonth: e.target.value } })} />
                    {officeSelect(line)}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        {!form.isCreditNote && <Button className="mt-2" startIcon={<Plus size={16} />} onClick={() => setLines((prev) => [...prev, blankLine(prev[prev.length - 1]?.target)])}>إضافة سطر</Button>}
      </Panel>

      <Panel>
        {postedBill?.isHistorical && postedBill?.paymentId && !postedBill?.paidBeforeCount && <div className="mb-3">
          <TextField select fullWidth label="معالجة السداد التاريخي" value={historicalPayment} onChange={e => setHistoricalPayment(e.target.value)}>
            <MenuItem value="preserve">الاحتفاظ بالسداد المسجل كما هو (قد يبقى فرق على الفاتورة)</MenuItem>
            <MenuItem value="settle">مدفوعة بالكامل بالقيمة الجديدة — تعديل السداد التاريخي ليساوي الفاتورة</MenuItem>
            <MenuItem value="unpaid">لم تُدفع فعليًا — إظهار المستحق للمورد</MenuItem>
          </TextField>
          <p className="acc-muted mt-2 mb-0">اختر حسب هذه الفاتورة. الاحتفاظ بالسداد لا يغيّر المبلغ المدفوع؛ يظهر فرق القيمة أو العملة في المعاينة. «مدفوعة بالكامل بالقيمة الجديدة» تُغلقها وتحمّل الفرق على الرصيد الافتتاحي دون أي خزينة أو بنك، ويمكن اختيارها أيضًا لفاتورة عُدّلت سابقًا وبقي عليها فرق. تحويلها إلى غير مدفوعة متاح للسداد الافتراضي من المعلّق فقط؛ أي حركة بنك أو خزينة فعلية تحتاج مراجعة مستقلة.</p>
        </div>}
        {postedBill?.isHistorical && !postedBill?.paymentId && restorable && <div className="mb-3">
          <TextField select fullWidth label="معالجة السداد التاريخي" value={historicalPayment === 'restore' ? 'restore' : 'preserve'} onChange={e => setHistoricalPayment(e.target.value)}>
            <MenuItem value="preserve">إبقاؤها غير مدفوعة</MenuItem>
            <MenuItem value="restore">استرجاع السداد التاريخي كما كان (<Money value={restorable.amountUsd} />)</MenuItem>
          </TextField>
          <p className="acc-muted mt-2 mb-0">حُوّلت هذه الفاتورة سابقًا إلى «لم تُدفع فعليًا». الاسترجاع يُلغي ذلك التصحيح ويعيد السداد التاريخي المفترض، دون أي حركة على الخزينة أو البنك. لا يتاح إذا سُجّلت على الفاتورة دفعة أو تسوية بعد ذلك.</p>
        </div>}
        {!form.isCreditNote && !postedBill && (
          <div className="d-flex gap-2 flex-wrap align-items-center mb-3">
            <FormControlLabel control={<Checkbox checked={form.payNow} disabled={form.withoutVendor} onChange={(e) => setForm({ ...form, payNow: e.target.checked, paidBeforeCount: false })} />} label="دُفعت الآن من" />
            {form.payNow && (
              <>
                <TextField select value={form.paidImmediatelyFrom} onChange={(e) => setForm({ ...form, paidImmediatelyFrom: e.target.value })} style={{ minWidth: 280 }} label="حساب الدفع">
                  {payAccounts.filter((a) => !a.currency || a.currency === form.currency).map((a) => <MenuItem key={a._id} value={a._id}>{accountLabel(a)}</MenuItem>)}
                </TextField>
                {payAccount?.requires?.includes('employee') && (
                  <CustodyHolderPicker accountId={form.paidImmediatelyFrom} value={form.employee} amount={total} billCurrency={form.currency} onChange={(employee) => setForm((f: any) => ({ ...f, employee }))} />
                )}
              </>
            )}
          </div>
        )}
        {paidBeforeCount && count && <Alert severity="info" className="mb-3">{beforeCountText(count)}</Alert>}
        {/* Paid on the spot: its receipt goes on the payment made with the bill (owner 2026-12-02) */}
        {!form.isCreditNote && !postedBill && form.payNow && form.paidImmediatelyFrom && !paidBeforeCount && (
          <div className="mb-3"><ReceiptPicker files={receipts} onChange={setReceipts} disabled={isSaving} /></div>
        )}
        <TextField label="ملاحظة" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} fullWidth />
        {postedBill && <TextField label="سبب التعديل" required fullWidth multiline minRows={2} className="mt-3" value={editReason}
          inputProps={{ maxLength: 1000 }} onChange={event => setEditReason(event.target.value)} />}
        <div className="d-flex justify-content-end gap-2 mt-3">
          <Button onClick={() => navigate(-1)}>رجوع</Button>
          {!form.isCreditNote && !postedBill && <Button variant="outlined" disabled={isSaving} onClick={() => save(true)}>حفظ كمسودة</Button>}
          <Button variant="contained" disabled={isSaving || loadingBill || !!editLock || (!form.vendorId && !form.withoutVendor) || (!!postedBill && !editReason.trim())
            || (form.payNow && !form.paidBeforeCount && !form.isCreditNote && !!payAccount?.requires?.includes('employee') && (!form.employee || custodyExceeded(form.employee, total)))} onClick={() => save(false)}>{isSaving ? 'جارٍ المعالجة…' : postedBill ? 'معاينة التعديل' : 'ترحيل'}</Button>
        </div>
      </Panel>

      </fieldset>

      <Dialog open={!!split} onClose={() => setSplit(null)} fullWidth maxWidth="sm" dir="rtl" aria-labelledby="bill-split-title">
        <DialogTitle id="bill-split-title">توزيع السطر على رحلات البوليصة{split?.billOfLading ? <> <Ltr>{split.billOfLading}</Ltr></> : null}</DialogTitle>
        {split && (
          <DialogContent>
            <p className="acc-muted">يُقسَّم مبلغ السطر <Amount value={split.lineAmount} currency={form.currency} /> بالوزن على الرحلات المختارة. ألغِ اختيار رحلة لا يخصها المصروف، ويمكنك تعديل المبالغ؛ مجموعها يجب أن يساوي مبلغ السطر.</p>
            {splitNoWeight.length > 0 && <Alert severity="warning" className="mb-3">
              {splitNoWeight.length === split.trips.filter((t: any) => t.included).length ? 'الرحلات المختارة بلا وزن مسجّل' : 'بعض الرحلات المختارة بلا وزن مسجّل'}، فلا تأخذ شيئاً بالوزن. اكتب مبلغها بنفسك إن كان يخصها.
            </Alert>}
            {split.trips.map((t: any, index: number) => (
              <div key={String(t.tripId)} className={`acc-split-row${t.included ? '' : ' is-off'}`}>
                <Checkbox size="small" checked={!!t.included} onChange={() => toggleSplitTrip(String(t.tripId))}
                  inputProps={{ 'aria-label': `توزيع على الرحلة ${t.voyage || t.trip?.voyage || ''}` }} />
                <div style={{ flex: 1, minWidth: 140 }}>
                  <strong><Ltr>{t.voyage || t.trip?.voyage}</Ltr></strong>
                  <div className="acc-muted small">الوزن <Ltr>{Number(t.weight || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}</Ltr>
                    {t.included ? <> · النسبة <Ltr>{(Number(t.ratio || 0) * 100).toFixed(1)}%</Ltr></> : ' · غير مشمولة'}
                    {t.included && !(Number(t.weight) > 0) && ' · بلا وزن'}</div>
                </div>
                <TextField type="number" size="small" label={`المبلغ (${form.currency})`} value={t.included ? t.amount : ''} disabled={!t.included} style={{ width: 150 }} inputProps={{ min: 0 }}
                  onChange={(e) => setSplit({ ...split, trips: split.trips.map((row: any, i: number) => (i === index ? { ...row, amount: e.target.value } : row)) })} />
              </div>
            ))}
            <p className={splitBalanced ? 'acc-muted mb-0' : 'text-danger mb-0'}>
              المجموع <Amount value={splitSumMinor / 10 ** decimals} currency={form.currency} /> من <Amount value={split.lineAmount} currency={form.currency} />
              {!splitBalanced && ' — يجب أن يساوي مبلغ السطر.'}
            </p>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setSplit(null)}>إلغاء</Button>
          <Button variant="contained" disabled={!splitBalanced} onClick={confirmSplit}>توزيع السطر</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!newVendor} onClose={() => setNewVendor(null)} maxWidth="xs" fullWidth>
        <DialogTitle>مورد جديد</DialogTitle>
        {newVendor && (
          <DialogContent>
            <TextField fullWidth className="mt-2" label="الاسم" value={newVendor.name} onChange={(e) => setNewVendor({ ...newVendor, name: e.target.value })} />
            <TextField select fullWidth className="mt-3" label="النوع" value={newVendor.type} onChange={(e) => setNewVendor({ ...newVendor, type: e.target.value })}>
              {Object.entries(VENDOR_TYPES).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
            <TextField select fullWidth className="mt-3" label="العملة المعتادة" value={newVendor.defaultCurrency} onChange={(e) => setNewVendor({ ...newVendor, defaultCurrency: e.target.value })}>
              {currencies.filter((c) => c.isActive).map((c) => <MenuItem key={c.code} value={c.code}>{c.code} · {c.name}</MenuItem>)}
            </TextField>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setNewVendor(null)}>إلغاء</Button>
          <Button variant="contained" disabled={!newVendor?.name} onClick={addVendor}>إضافة</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default BillForm;
