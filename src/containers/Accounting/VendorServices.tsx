import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Autocomplete, Button, Chip, MenuItem, TextField } from '@mui/material';
import { Plus } from 'lucide-react';
import { acc, errorText, newKey } from './accountingApi';
import { createDocument } from './documentSave';
import { accountLabel, useAccountingData } from './useAccountingData';
import { CancelDialog, today, useVendors } from './shared';
import StatementTwinNotice, { twinPayload, useStatementTwins } from './StatementTwinNotice';
import { AccountRef, Amount, DataTable, Ltr, Money, PageHeader, Panel, StatusBadge, Sub } from './ui';
import { ListFilters, queryOf, recentFrom } from './ListFilters';
import DayField from './DayField';
import DocumentReceipts from './DocumentReceipts';
import { balanceOf, suggestedCommission, suggestedRevenueCode } from './vendorServiceRules';

// A service done for a supplier (owner 2026-12-02): a transfer, a purchase, a clearance... anything
// we do for him from the money he handed us first («استلام من مورد»). What we pay out for him leaves
// one of our banks (optional), and our fee is revenue on the account chosen. What it paid out is
// matched to its statement line like a payment.

const SERVICE_TYPES = ['حوالة', 'شراء', 'تخليص', 'شحن', 'دفع لطرف ثالث'];

export const VendorServicesList = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<any[]>([]);
  const [cancel, setCancel] = useState<any>(null);
  const { vendors } = useVendors();
  const blank = { vendorId: '', from: recentFrom(), to: '', search: '' };
  const [filters, setFilters] = useState<any>(blank);
  const load = (current = filters) => acc.get('vendor-services', { ...queryOf(current), limit: 200 }).then((res: any) => setRows(res.data.results)).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);
  return (
    <Panel flush title="خدمات للموردين" subtitle="خدمة نقدّمها لمورد (حوالة، شراء، تخليص...) من المال الذي سلّمه لنا: ما ندفعه عنه يخرج من بنوكنا، وأجرتنا إيراد."
      actions={<Button size="small" startIcon={<Plus size={14} />} onClick={() => navigate('/accounting/vendor-services/new')}>خدمة جديدة</Button>}>
      <div className="px-3">
        <ListFilters value={filters} onChange={setFilters} onApply={load} blank={blank}>
          <TextField size="small" select label="المورد" value={filters.vendorId} onChange={(e) => setFilters({ ...filters, vendorId: e.target.value })} style={{ minWidth: 180 }}>
            <MenuItem value="">كل الموردين</MenuItem>
            {vendors.map((v: any) => <MenuItem key={v._id} value={v._id}>{v.name}</MenuItem>)}
          </TextField>
        </ListFilters>
      </div>
      <DataTable
        dense rows={rows} rowKey={(row: any) => row._id}
        rowTone={(row: any) => (row.status === 'canceled' ? 'canceled' : undefined)}
        empty={{ title: 'لا خدمات للموردين' }}
        columns={[
          { key: 'day', header: 'التاريخ', width: 110, render: (row: any) => <Ltr>{row.day}</Ltr> },
          { key: 'vendor', header: 'المورد', render: (row: any) => <>{row.vendorId?.name}<Sub>{row.serviceName || 'خدمة'} · <Ltr>{row.number}</Ltr>{row.note ? ` · ${row.note}` : ''}</Sub></> },
          { key: 'from', header: 'دُفع من', hideOnMobile: true, render: (row: any) => (row.fromAccountId ? <AccountRef code={row.fromAccountId.code} name={row.fromAccountId.name} /> : <span className="acc-muted">أجرة فقط</span>) },
          { key: 'amount', header: 'المدفوع عنه', numeric: true, render: (row: any) => (row.amount ? <Amount value={row.amount} currency={row.currency} /> : '-') },
          { key: 'commission', header: 'أجرتنا', numeric: true, render: (row: any) => <Money value={row.commissionUsd} /> },
          { key: 'revenue', header: 'الإيراد في', hideOnMobile: true, render: (row: any) => (row.revenueAccountId ? <AccountRef code={row.revenueAccountId.code} name={row.revenueAccountId.name} /> : null) },
          { key: 'receipts', header: 'الإيصالات', hideOnMobile: true, render: (row: any) => <DocumentReceipts model="AccountingSupplierService" id={row._id} files={row.attachments} canAdd={row.status === 'posted'} /> },
          { key: 'status', header: 'الحالة', render: (row: any) => <StatusBadge status={row.status} /> },
          { key: 'actions', header: '', align: 'end', render: (row: any) => (row.status === 'posted' ? <Button size="small" color="error" onClick={() => setCancel(row)}>إلغاء</Button> : null) },
        ]}
      />
      {cancel && <CancelDialog open onClose={() => setCancel(null)} onDone={() => load()} model="AccountingSupplierService" id={cancel._id} title={`الخدمة ${cancel.number}`} />}
    </Panel>
  );
};

export const VendorServiceForm = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { accounts } = useAccountingData();
  const { vendors } = useVendors(params.get('vendorId'));
  const [vendorId, setVendorId] = useState(params.get('vendorId') || '');
  const [form, setForm] = useState<any>({ day: today(), serviceName: '', fromAccountId: '', amount: '', commission: '', bankFee: '', rate: '', note: '' });
  // The fee follows what is left, and the revenue account the service type, until the person picks their own
  const [commissionTyped, setCommissionTyped] = useState(false);
  const [revenueId, setRevenueId] = useState('');
  const [revenuePicked, setRevenuePicked] = useState(false);
  // His balance with us, signed: + we hold his money, - he owes us (a service done before he paid)
  const [balance, setBalance] = useState(0);
  const held = Math.max(balance, 0);
  const [twinChoice, setTwinChoice] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const idempotencyKey = useRef(newKey());
  const fromAccounts = useMemo(() => accounts.filter((a) => a.isActive && !a.isGroup && a.isCash), [accounts]);
  const incomeAccounts = useMemo(() => accounts.filter((a) => a.isActive && !a.isGroup && a.type === 'income'), [accounts]);
  const from = fromAccounts.find((a) => a._id === form.fromAccountId);
  const currency = from?.currency || 'USD';
  const paysOut = Number(form.amount) > 0;
  const { twins, checking } = useStatementTwins(paysOut ? form.fromAccountId : '', -Number(form.amount || 0), form.day);

  useEffect(() => {
    if (!vendorId) { setBalance(0); return; }
    acc.get(`vendors/${vendorId}/open-bills`).then((res: any) => setBalance(balanceOf(res.data.advance))).catch(() => setBalance(0));
  }, [vendorId]);

  useEffect(() => {
    if (commissionTyped) return;
    setForm((f: any) => ({ ...f, commission: suggestedCommission(held, f.amount, currency) }));
  }, [held, form.amount, currency, commissionTyped]);

  useEffect(() => {
    if (revenuePicked) return;
    const code = suggestedRevenueCode(form.serviceName);
    const account = incomeAccounts.find((a) => a.code === code);
    if (account) setRevenueId(account._id);
  }, [form.serviceName, incomeAccounts, revenuePicked]);

  const total = (Number(form.amount) || 0) + (Number(form.commission) || 0);
  // After the service (in dollars, for a dollar payment): + still his with us, - what he owes us until he pays
  const after = currency === 'USD' ? Math.round((balance - total) * 100) / 100 : null;
  const ready = !!vendorId && !!form.serviceName.trim() && !!revenueId && total > 0 && Number(form.commission || 0) >= 0
    && (!paysOut || !!form.fromAccountId) && !(twins.length > 0 && !twinChoice) && !checking;

  const save = async () => {
    try {
      setIsSaving(true);
      setError('');
      await createDocument('vendor-services', {
        vendorId, day: form.day, serviceName: form.serviceName.trim(), revenueAccountId: revenueId,
        fromAccountId: paysOut || Number(form.bankFee) > 0 ? form.fromAccountId : undefined, amount: Number(form.amount) || 0,
        commission: Number(form.commission) || 0, bankFee: Number(form.bankFee) || undefined, rate: Number(form.rate) || undefined, note: form.note || undefined,
        ...twinPayload(twinChoice), idempotencyKey: idempotencyKey.current,
      }, () => setWaiting(true));
      navigate('/accounting/payments');
    } catch (err) {
      setError(errorText(err));
    }
    setWaiting(false);
    setIsSaving(false);
  };

  return (
    <>
      <PageHeader title="خدمة لمورد" subtitle="خدمة تقدّمها لمورد (حوالة، شراء، تخليص...): ما دفعته عنه، وأجرتك تُسجَّل إيراداً. تُخصم من رصيده لديك إن سلّمك مالاً، وإلا تبقى ديناً عليه حتى يدفع وتسجّل دفعه من «استلام من مورد»." />
      {error && <Alert severity="error" className="mb-3">{error}</Alert>}
      {waiting && <Alert severity="info" className="mb-3">العملية تأخذ وقتًا أطول من المعتاد. جارٍ التأكد من تسجيلها؛ لا تغلق الصفحة ولا تُعد الإدخال.</Alert>}
      <Panel title="الخدمة">
        <div className="acc-form-grid">
          <Autocomplete size="small" options={vendors} value={vendors.find((v) => v._id === vendorId) || null}
            getOptionLabel={(v: any) => v.name} isOptionEqualToValue={(a: any, b: any) => a._id === b._id}
            onChange={(_, v: any) => setVendorId(v?._id || '')} renderInput={(p) => <TextField {...p} label="المورد" />} />
          <DayField label="التاريخ" InputLabelProps={{ shrink: true }} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
          <TextField label="نوع الخدمة" value={form.serviceName} onChange={(e) => setForm({ ...form, serviceName: e.target.value })}
            helperText={<span className="d-inline-flex flex-wrap gap-1">{SERVICE_TYPES.map((t) => <Chip key={t} size="small" label={t} onClick={() => setForm({ ...form, serviceName: t })} />)}</span>} />
          <TextField select label="أجرتنا تُسجَّل في" value={revenueId} onChange={(e) => { setRevenuePicked(true); setRevenueId(e.target.value); }}>
            {incomeAccounts.map((a) => <MenuItem key={a._id} value={a._id}>{accountLabel(a)}</MenuItem>)}
          </TextField>
        </div>
        {vendorId && (
          <p className="acc-muted mt-2">
            {balance > 0 ? <>رصيد المورد لدينا: <Money value={Math.round(balance * 100)} /></>
              : balance < 0 ? <>على المورد لك من قبل: <Money value={Math.round(-balance * 100)} /></>
                : 'لا رصيد للمورد لدينا.'}
          </p>
        )}
      </Panel>
      <Panel title="المبالغ" subtitle="ما دفعته عنه يخرج من الحساب الذي تختاره (اتركه صفراً إن كانت الخدمة أجرة فقط). الأجرة تُحسب من الباقي ويمكنك تعديلها.">
        <div className="acc-form-grid">
          <TextField select label="دُفع من" value={form.fromAccountId} onChange={(e) => setForm({ ...form, fromAccountId: e.target.value })} helperText={paysOut ? ' ' : 'غير لازم لأجرة فقط'}>
            <MenuItem value="">-</MenuItem>
            {fromAccounts.map((a) => <MenuItem key={a._id} value={a._id}>{accountLabel(a)}</MenuItem>)}
          </TextField>
          <TextField type="number" label={`المبلغ المدفوع عنه (${currency})`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <TextField type="number" label="أجرتنا ($)" value={form.commission}
            onChange={(e) => { setCommissionTyped(true); setForm({ ...form, commission: e.target.value }); }}
            helperText={commissionTyped ? <Button size="small" onClick={() => setCommissionTyped(false)}>احسبها من الباقي</Button> : 'تُحسب من الباقي، ويمكنك تعديلها'} />
          {form.fromAccountId && <TextField type="number" label={`عمولة البنك (${currency}، اختياري)`} value={form.bankFee} onChange={(e) => setForm({ ...form, bankFee: e.target.value })} />}
          {currency !== 'USD' && paysOut && <TextField type="number" label="السعر (فارغ = سعر تاريخ العملية)" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />}
        </div>
        {vendorId && after !== null && total > 0 && (after >= 0
          ? <Alert severity="success" className="mt-2">تُخصم الخدمة من رصيده لدينا، ويبقى له: <Money value={Math.round(after * 100)} /></Alert>
          : <Alert severity="info" className="mt-2">سيصبح على المورد لك <Money value={Math.round(-after * 100)} /> حتى يدفع. عندما يدفع، سجّل المبلغ من «استلام من مورد» فيُسدَّد هذا الدين تلقائياً.</Alert>)}
        <StatementTwinNotice twins={twins} currency={currency} value={twinChoice}
          onChange={(choice, line) => { setTwinChoice(choice); if (line?.day) setForm((f: any) => ({ ...f, day: line.day })); }} />
      </Panel>
      <Panel>
        <TextField label="ملاحظة" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} fullWidth />
        <div className="d-flex justify-content-end gap-2 mt-3">
          <Button onClick={() => navigate(-1)}>رجوع</Button>
          <Button variant="contained" disabled={isSaving || !ready} onClick={save}>ترحيل الخدمة</Button>
        </div>
      </Panel>
    </>
  );
};
