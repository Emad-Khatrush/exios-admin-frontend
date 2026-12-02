import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Autocomplete, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField } from "@mui/material";
import { Plus, Receipt } from "lucide-react";
import { errorText, newKey, sys, todayLibya } from "../Accounting/accountingApi";
import { resplit, splitBalanced, splitTotalMinor, SplitRow } from "../Accounting/tripSplit";
import type { TripSummary } from "./TripConsolidationPanel";

// Shared costs of a bill of lading (owner 2026-12-02): one cost (the carrier's invoice, the
// clearance...) split over the linked trips by weight, over all of them or only the ones chosen.
// API: /acc/consolidations/:id/costs

export type SharedCostBill = {
  _id: string
  number: string
  day: string
  vendor: string
  status: string
  currency: string
  total: number
  description: string
  paid: boolean
  paidFrom?: string | null
  shares: { tripId: string, voyage: string, amount: number, usd: number }[]
};

export type SharedCosts = {
  locked: boolean
  bills: SharedCostBill[]
  totals: { tripId: string, voyage: string, usd: number }[]
};

export const COST_KINDS: [string, string][] = [['shipping', 'شحن'], ['customs', 'جمارك'], ['clearance', 'تخليص'], ['transport', 'نقل'], ['other', 'أخرى']];

const money = (value: number, currency = 'USD') =>
  `${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const statusOf = (bill: SharedCostBill) => {
  if (bill.status === 'canceled') return { text: 'ملغاة', tone: '' };
  return bill.paid ? { text: bill.paidFrom ? `مدفوعة من ${bill.paidFrom}` : 'مدفوعة', tone: 'is-ok' } : { text: 'دين على المورد', tone: 'is-warn' };
};

// The list under the trips table
export const SharedCostsList = ({ costs, isLoading, error, onAdd }: {
  costs: SharedCosts | null, isLoading: boolean, error: string, onAdd: () => void
}) => (
  <div className="inv-cons-costs">
    <div className="inv-cons-subhead">
      <div>
        <h3>المصاريف المشتركة</h3>
        <p>فاتورة واحدة (شحن البوليصة، التخليص...) تُقسَّم على رحلات البوليصة بالوزن، وتختار الرحلات التي تخصها.</p>
      </div>
      <button type="button" className="inv-btn is-primary" onClick={onAdd}>
        <Plus size={15} strokeWidth={2} /> إضافة مصروف مشترك
      </button>
    </div>

    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {isLoading ? (
      <div className="inv-cons-skeleton" aria-label="جارٍ التحميل"><i /><i /></div>
    ) : !costs?.bills.length ? (
      <div className="inv-empty">
        <Receipt size={22} strokeWidth={1.75} />
        <strong>لا مصاريف مشتركة بعد</strong>
        <p>أضف فاتورة الناقل أو التخليص مرة واحدة، فتُقسَّم على الرحلات تلقائياً.</p>
      </div>
    ) : (
      <ul className="inv-cons-bills">
        {costs.bills.map((bill) => {
          const status = statusOf(bill);
          return (
            <li key={bill._id} className={bill.status === 'canceled' ? 'is-canceled' : ''}>
              <div className="inv-cons-bill-main">
                <div>
                  <strong>{bill.description || 'مصروف مشترك'}</strong>
                  <span className="inv-cons-meta">
                    <Link to={`/accounting/bills/${bill._id}`}><bdi>{bill.number}</bdi></Link> · {bill.vendor || 'بدون مورد'} · <bdi>{bill.day}</bdi>
                  </span>
                </div>
                <div className="inv-cons-bill-amount">
                  <strong dir="ltr">{money(bill.total, bill.currency)}</strong>
                  <span className={`inv-badge ${status.tone}`}>{status.text}</span>
                </div>
              </div>
              <div className="inv-cons-shares">
                {bill.shares.map((share) => (
                  <span key={String(share.tripId)}><bdi>{share.voyage}</bdi> <b dir="ltr">{money(share.amount, bill.currency)}</b></span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    )}
  </div>
);

type Options = { vendors: any[], accounts: any[], currencies: { code: string }[] };

export const AddSharedCostDialog = ({ consolidationId, billOfLading, trips, currentTripId, onClose, onDone }: {
  consolidationId: string, billOfLading?: string, trips: TripSummary[], currentTripId: string, onClose: () => void, onDone: () => void
}) => {
  const [options, setOptions] = useState<Options | null>(null);
  const [vendor, setVendor] = useState<any>(null);
  const [vendorText, setVendorText] = useState('');
  const [withoutVendor, setWithoutVendor] = useState(false);
  const [kind, setKind] = useState('shipping');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState('');
  const [day, setDay] = useState(todayLibya());
  const [payFrom, setPayFrom] = useState('');
  const [rows, setRows] = useState<SplitRow[]>(() => trips.map((trip) => ({
    tripId: trip._id, voyage: trip.voyage, weight: Number(trip.weight || 0), ratio: 0, amount: '', included: true,
  })));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(newKey());

  useEffect(() => {
    sys.get('acc/options')
      .then(({ data }: any) => setOptions({ vendors: data?.vendors || [], currencies: data?.currencies || [], accounts: (data?.accounts || []).filter((a: any) => !a.requires?.includes('employee')) }))
      .catch((err: any) => setError(errorText(err, 'تعذّر تحميل الموردين والحسابات')));
  }, []);

  const account = options?.accounts.find((a) => a._id === payFrom);
  const shownCurrency = account ? (account.currency || 'USD') : currency;
  const total = Number(amount) || 0;
  // The split follows the amount and the trips ticked; a typed share stays until one of them changes
  useEffect(() => { setRows((prev) => resplit(total, prev)); }, [total]);
  const toggle = (tripId: string) => setRows((prev) => resplit(total, prev.map((row) => (row.tripId === tripId ? { ...row, included: !row.included } : row))));
  const typeShare = (tripId: string, value: string) => setRows((prev) => prev.map((row) => (row.tripId === tripId ? { ...row, amount: value } : row)));

  const chosen = rows.filter((row) => row.included);
  const noWeight = chosen.filter((row) => !(row.weight > 0));
  const sumMinor = splitTotalMinor(rows);
  const balanced = total > 0 && splitBalanced(total, rows);
  const typedNewVendor = !vendor && vendorText.trim().length >= 2;
  const needsRate = !account && shownCurrency !== 'USD';
  const problem = !(total > 0) ? 'اكتب المبلغ'
    : !chosen.length ? 'اختر رحلة واحدة على الأقل'
      : !balanced ? 'مجموع حصص الرحلات يجب أن يساوي المبلغ'
        : withoutVendor && payFrom ? ''
          : !vendor && !typedNewVendor ? (payFrom ? 'اختر المورد، أو علّم «بدون مورد محدد»' : 'غير المدفوع يبقى ديناً على مورد: اختر المورد') : '';

  const weightTotal = chosen.reduce((sum, row) => sum + row.weight, 0);

  const save = async () => {
    if (problem) { setError(problem); return; }
    try {
      setIsSaving(true);
      setError('');
      await sys.post(`acc/consolidations/${consolidationId}/costs`, {
        withoutVendor: withoutVendor || undefined,
        vendorId: withoutVendor ? undefined : vendor?._id,
        vendorName: withoutVendor || vendor ? undefined : vendorText.trim(),
        costCategory: kind,
        description: description.trim(),
        amount: total,
        currency: shownCurrency,
        // Blank: that day's rate (as a trip's own cost)
        rate: needsRate && Number(rate) > 0 ? Number(rate) : undefined,
        payFromAccountId: payFrom || undefined,
        day,
        shares: chosen.map((row) => ({ tripId: row.tripId, amount: Number(row.amount) || 0 })),
        idempotencyKey: key.current,
      });
      onDone();
    } catch (err: any) {
      setError(errorText(err, 'تعذّر حفظ المصروف المشترك'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !isSaving && onClose()} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: '12px' }, dir: 'rtl' }}>
      <DialogTitle sx={{ fontWeight: 700 }}>
        مصروف مشترك على البوليصة {billOfLading ? <bdi>{billOfLading}</bdi> : null}
      </DialogTitle>
      <DialogContent>
        {!options && !error ? <div className="inv-cons-skeleton"><i /><i /><i /></div> : (
          <div className="inv-cons-dialog">
            <div className="inv-cons-fields">
              <TextField select size="small" label="نوع التكلفة" value={kind} onChange={(e) => setKind(e.target.value)}>
                {COST_KINDS.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
              <TextField size="small" label="الوصف" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="شحن البوليصة، تخليص..." inputProps={{ dir: 'auto' }} />
              <div className="inv-cons-money">
                <TextField size="small" type="number" label="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} inputProps={{ min: 0, dir: 'ltr' }}
                  onWheel={(event: any) => event.target.blur()} />
                <TextField select size="small" label="العملة" value={shownCurrency} disabled={!!account} onChange={(e) => setCurrency(e.target.value)} sx={{ minWidth: 96 }}>
                  {(options?.currencies?.length ? options.currencies : [{ code: 'USD' }]).map((c) => <MenuItem key={c.code} value={c.code}>{c.code}</MenuItem>)}
                </TextField>
              </div>
              {/* Paid or owed first: only a paid cost may go without a supplier (an unpaid one is owed to someone) */}
              <TextField select size="small" label="دُفع من" value={payFrom} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
                onChange={(e) => { setPayFrom(e.target.value); if (!e.target.value) setWithoutVendor(false); }}
                helperText={payFrom ? 'يُدفع الآن من هذا الحساب' : 'يبقى ديناً على المورد حتى تدفعه من دفعات الموردين'}>
                <MenuItem value="">لم يُدفع بعد (فاتورة مورد)</MenuItem>
                {(options?.accounts || []).map((a) => <MenuItem key={a._id} value={a._id}>{a.name} ({a.currency || 'USD'})</MenuItem>)}
              </TextField>
              {payFrom && (
                <FormControlLabel sx={{ m: 0, mt: -1 }} control={<Checkbox size="small" checked={withoutVendor}
                  onChange={(e) => { setWithoutVendor(e.target.checked); setVendor(null); setVendorText(''); }} />}
                  label="مدفوع بدون مورد محدد" />
              )}
              {!withoutVendor && (
                <Autocomplete size="small" freeSolo options={options?.vendors || []} value={vendor} inputValue={vendorText}
                  getOptionLabel={(o: any) => (typeof o === 'string' ? o : o?.name || '')}
                  isOptionEqualToValue={(a: any, b: any) => a._id === b._id}
                  onInputChange={(_, text) => setVendorText(text)}
                  onChange={(_, picked: any) => setVendor(picked && typeof picked !== 'string' ? picked : null)}
                  renderInput={(params) => <TextField {...params} label="المورد" placeholder="الناقل، المخلّص..."
                    helperText={typedNewVendor ? 'سيُضاف مورداً جديداً' : payFrom ? undefined : 'الدين يُسجَّل على هذا المورد'} />} />
              )}
              {needsRate && (
                <TextField size="small" type="number" label={`سعر الصرف (${shownCurrency} مقابل 1 دولار)`} value={rate} onChange={(e) => setRate(e.target.value)} inputProps={{ min: 0, dir: 'ltr' }}
                  helperText="اتركه فارغاً لسعر ذلك اليوم" />
              )}
              <TextField size="small" type="date" label="التاريخ" value={day} onChange={(e) => setDay(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: todayLibya() }} />
            </div>

            <div className="inv-cons-split">
              <div className="inv-cons-split-head">
                <strong>التوزيع على الرحلات</strong>
                <span>بالوزن على الرحلات المختارة · ألغِ اختيار رحلة لا يخصها المصروف</span>
              </div>
              {noWeight.length > 0 && (
                <div className="inv-warn-note">
                  {noWeight.length === chosen.length ? 'الرحلات المختارة بلا وزن مسجّل بعد: اكتب حصة كل رحلة بنفسك.' : `${noWeight.map((row) => row.voyage).join('، ')} بلا وزن مسجّل، فلا تأخذ شيئاً بالوزن.`}
                </div>
              )}
              <ul>
                {rows.map((row) => (
                  <li key={row.tripId} className={row.included ? '' : 'is-off'}>
                    <Checkbox size="small" checked={row.included} onChange={() => toggle(row.tripId)} inputProps={{ 'aria-label': `توزيع على الرحلة ${row.voyage}` }} />
                    <div className="inv-cons-split-trip">
                      <strong><bdi>{row.voyage}</bdi>{row.tripId === currentTripId && <small> هذه الرحلة</small>}</strong>
                      <span>
                        <bdi>{row.weight ? row.weight.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'بلا وزن'}</bdi>
                        {row.included && weightTotal > 0 && <> · <bdi>{(row.ratio * 100).toFixed(1)}%</bdi></>}
                        {!row.included && ' · غير مشمولة'}
                      </span>
                      <i className="inv-cons-bar"><b style={{ width: `${row.included ? Math.round(row.ratio * 100) : 0}%` }} /></i>
                    </div>
                    <TextField size="small" type="number" label={shownCurrency} value={row.included ? row.amount : ''} disabled={!row.included}
                      onChange={(e) => typeShare(row.tripId, e.target.value)} inputProps={{ min: 0, dir: 'ltr', 'aria-label': `حصة الرحلة ${row.voyage}` }} sx={{ width: 140 }} />
                  </li>
                ))}
              </ul>
              <p className={total > 0 && !balanced ? 'is-error' : ''}>
                المجموع <b dir="ltr">{money(sumMinor / 100, shownCurrency)}</b> من <b dir="ltr">{money(total, shownCurrency)}</b>
              </p>
            </div>
          </div>
        )}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        {problem && (amount || vendorText) && !error && <span className="inv-cons-problem">{problem}</span>}
        <button type="button" className="inv-btn is-ghost" disabled={isSaving} onClick={onClose}>إلغاء</button>
        <button type="button" className="inv-btn is-primary" disabled={isSaving || !options || !!problem} onClick={save}>
          {isSaving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : payFrom ? 'حفظ ودفع' : 'حفظ كدين على المورد'}
        </button>
      </DialogActions>
    </Dialog>
  );
};
