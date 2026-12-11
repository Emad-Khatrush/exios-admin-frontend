import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Tab, Tabs, TextField, Tooltip } from '@mui/material';
import { Archive, ArchiveRestore, HandCoins, Pencil, Plus, Trash2 } from 'lucide-react';
import { EVENT_LABELS, acc, errorText } from './accountingApi';
import { useAccountingData } from './useAccountingData';
import { VENDOR_TYPES, userLabel } from './shared';
import { useBulk } from './bulk';
import { Amount, Badge, DataTable, FilterBar, Ltr, Money, PageHeader, Panel, Stat, StatGrid, Sub } from './ui';

export const VendorsList = () => {
  const navigate = useNavigate();
  const { currencies } = useAccountingData();
  const [allVendors, setVendors] = useState<any[]>([]);
  const [showBankVendors, setShowBankVendors] = useState(false);
  const vendors = allVendors.filter(vendor => showBankVendors || !vendor.bankNameKey);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<any>(null);
  const [message, setMessage] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [linkError, setLinkError] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const edit = (vendor: any) => {
    setLinkError('');
    setForm({ ...vendor, isCustomerVendor: !!vendor.linkedCustomer, linkedCustomerCode: vendor.linkedCustomer?.customerId || '' });
  };
  const verifyCustomer = async () => {
    const code = form.linkedCustomerCode.trim();
    setLinkBusy(true); setLinkError('');
    try {
      const customer = (await acc.get('lookup/customer-code', { code })).data.customer;
      setForm((current: any) => current?.isCustomerVendor && current.linkedCustomerCode.trim() === code ? { ...current, linkedCustomer: customer } : current);
    } catch (err) { setLinkError(errorText(err)); } finally { setLinkBusy(false); }
  };

  const load = async () => {
    try {
      setIsLoading(true);
      setVendors((await acc.get('vendors', { search: search || undefined })).data.results);
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err) });
    }
    setIsLoading(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const run = async (action: () => Promise<any>, text: string) => {
    try { await action(); setMessage({ type: 'success', text }); await load(); return true; } catch (err) { setMessage({ type: 'error', text: errorText(err) }); return false; }
  };

  const save = async () => {
    const body = { name: form.name, type: form.type, phone: form.phone, country: form.country, defaultCurrency: form.defaultCurrency, note: form.note,
      isCustomerVendor: form.isCustomerVendor, linkedCustomerCode: form.isCustomerVendor ? form.linkedCustomerCode.trim() : '' };
    setSaving(true);
    try { if (await run(() => (form._id ? acc.patch(`vendors/${form._id}`, body) : acc.post('vendors', body)), 'تم حفظ المورد.')) setForm(null); }
    finally { setSaving(false); }
  };

  const bulk = useBulk<any>({
    rows: vendors, rowKey: (row) => row._id, rowLabel: (row) => row.name, onDone: load,
    actions: [
      {
        key: 'archive', label: 'أرشفة', done: 'أُرشف', applies: (row) => row.isActive,
        run: (row) => acc.post(`vendors/${row._id}/archive`),
        confirm: (count) => `سيُؤرشف ${count} مورداً. المورد الذي له مستحقات يُرفض ويبقى كما هو.`,
      },
      {
        key: 'unarchive', label: 'إلغاء الأرشفة', done: 'أُعيد', applies: (row) => !row.isActive,
        run: (row) => acc.post(`vendors/${row._id}/unarchive`),
        confirm: (count) => `سيعود ${count} مورداً إلى شاشات الإدخال.`,
      },
      {
        key: 'delete', label: 'حذف', done: 'حُذف', danger: true, applies: (row) => !row.seedKey,
        run: (row) => acc.delete(`vendors/${row._id}`),
        confirm: (count) => `سيُحذف ${count} مورداً نهائياً. المورد الذي له فواتير أو دفعات يُرفض ويبقى كما هو.`,
      },
    ],
  });

  const totalOwed = vendors.reduce((sum, v) => sum + (v.owed || 0), 0);

  return (
    <>
      <PageHeader
        title="الموردون"
        subtitle="شركات الشحن والموردون ومقدمو الخدمات، مع ما تدين به الشركة لكل منهم."
        actions={<Button variant="contained" startIcon={<Plus size={16} />} onClick={() => edit({ name: '', type: 'supplier', phone: '', country: '', defaultCurrency: 'USD', note: '', linkedCustomer: null })}>مورد جديد</Button>}
      />
      {message && <Alert severity={message.type} className="mb-3" onClose={() => setMessage(null)}>{message.text}</Alert>}
      <Panel flush>
        <div className="px-3">
          <FilterBar>
            <TextField placeholder="ابحث بالاسم" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
            <Button variant="outlined" onClick={load}>بحث</Button>
            <FormControlLabel control={<Checkbox checked={showBankVendors} onChange={(_, checked) => setShowBankVendors(checked)} />} label="إظهار موردي مطابقة البنوك" />
          </FilterBar>
        </div>
        {bulk.bar}
        <DataTable
          selection={bulk.selection}
          loading={isLoading}
          rows={vendors}
          rowKey={(row: any) => row._id}
          getRowHref={(row: any) => `/accounting/vendors/${row._id}`}
          onRowClick={(row: any) => navigate(`/accounting/vendors/${row._id}`)}
          rowTone={(row: any) => (row.isActive ? undefined : 'muted')}
          empty={{ title: 'لا يوجد موردون', hint: showBankVendors ? 'أضف مورداً، أو عدّل البحث.' : 'عدّل البحث أو فعّل إظهار موردي مطابقة البنوك.' }}
          columns={[
            {
              key: 'name', header: 'المورد', sortValue: (row: any) => row.name, render: (row: any) => (
                <>
                  {row.name}
                  <Sub>
                    {VENDOR_TYPES[row.type]}
                    {row.seedKey && <> · <Badge tone="muted">من النظام</Badge></>}
                    {row.bankNameKey && <> · <Badge tone="muted">من مطابقة البنوك</Badge></>}
                    {row.linkedCustomer && <> · <Badge tone="info">عميل أيضاً {row.linkedCustomer.customerId}</Badge></>}
                    {!row.isActive && <> · <Badge tone="muted">مؤرشف</Badge></>}
                  </Sub>
                </>
              ),
            },
            { key: 'currency', header: 'العملة المعتادة', hideOnMobile: true, render: (row: any) => <Ltr>{row.defaultCurrency}</Ltr> },
            { key: 'owed', header: 'مستحق له', numeric: true, sortValue: (row: any) => row.owed || 0, render: (row: any) => <Money value={row.owed} strong={row.owed > 0} /> },
            {
              key: 'actions', header: '', align: 'end', render: (row: any) => (
                <span onClick={(e) => e.stopPropagation()}>
                  {row.owed > 0 && <Tooltip title="دفع للمورد"><IconButton size="small" color="primary" onClick={() => navigate(`/accounting/payments/new?vendorId=${row._id}`)}><HandCoins size={15} /></IconButton></Tooltip>}
                  <Tooltip title="تعديل"><IconButton size="small" onClick={() => edit(row)}><Pencil size={15} /></IconButton></Tooltip>
                  {row.isActive
                    ? <Tooltip title="أرشفة (لا مستحقات)"><IconButton size="small" onClick={() => run(() => acc.post(`vendors/${row._id}/archive`), 'تمت أرشفة المورد.')}><Archive size={15} /></IconButton></Tooltip>
                    : <Tooltip title="إلغاء الأرشفة"><IconButton size="small" onClick={() => run(() => acc.post(`vendors/${row._id}/unarchive`), 'أُعيد المورد.')}><ArchiveRestore size={15} /></IconButton></Tooltip>}
                  {!row.seedKey && <Tooltip title="حذف (فقط إن لم يُستخدم)"><IconButton size="small" onClick={() => window.confirm(`حذف ${row.name}؟`) && run(() => acc.delete(`vendors/${row._id}`), 'تم حذف المورد.')}><Trash2 size={15} /></IconButton></Tooltip>}
                </span>
              ),
            },
          ]}
          footer={vendors.length ? { name: 'إجمالي المستحق للموردين المعروضين', owed: <Money value={totalOwed} strong /> } : undefined}
        />
      </Panel>

      <Dialog open={!!form} onClose={saving ? undefined : () => setForm(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{form?._id ? 'تعديل مورد' : 'مورد جديد'}</DialogTitle>
        {form && (
          <DialogContent>
            <TextField fullWidth className="mt-2" label="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextField select fullWidth className="mt-3" label="النوع" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(VENDOR_TYPES).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
            <TextField select fullWidth className="mt-3" label="العملة المعتادة" value={form.defaultCurrency} onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}>
              {currencies.filter((c) => c.isActive).map((c) => <MenuItem key={c.code} value={c.code}>{c.code} · {c.name}</MenuItem>)}
            </TextField>
            <TextField fullWidth className="mt-3" label="الهاتف" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <TextField fullWidth className="mt-3" label="الدولة" value={form.country || ''} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            <div className="mt-3">
              <FormControlLabel control={<Checkbox checked={!!form.isCustomerVendor} disabled={saving || linkBusy}
                onChange={e => { setLinkError(''); setForm({ ...form, isCustomerVendor: e.target.checked, linkedCustomer: null, linkedCustomerCode: '' }); }} />} label="مورد وعميل في نفس الوقت" />
              {form.isCustomerVendor && <>
                <TextField fullWidth label="كود العميل" placeholder="T388" value={form.linkedCustomerCode} disabled={saving || linkBusy}
                  onChange={e => { setLinkError(''); setForm({ ...form, linkedCustomerCode: e.target.value, linkedCustomer: null }); }} />
                <Button className="mt-2" disabled={saving || linkBusy || !form.linkedCustomerCode.trim()} onClick={verifyCustomer}>التحقق من العميل</Button>
                {form.linkedCustomer && <Alert severity="success" className="mt-2">{userLabel(form.linkedCustomer)}</Alert>}
                {linkError && <Alert severity="error" className="mt-2">{linkError}</Alert>}
              </>}
            </div>
            <TextField fullWidth className="mt-3" label="ملاحظة" value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </DialogContent>
        )}
        <DialogActions>
          <Button disabled={saving} onClick={() => setForm(null)}>إلغاء</Button>
          <Button variant="contained" disabled={saving || linkBusy || !form?.name || (form?.isCustomerVendor && !form?.linkedCustomer)} onClick={save}>حفظ</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

// What is owed to the supplier in each document currency (owner 2026-12-11): the latest balance of
// each currency in the movements (newest first), without the settled ones; nothing for a supplier
// dealt with in dollars only, whose card already shows it
export const nativeOwed = (movements?: { currency: string; balance: number }[]) => {
  const latest = new Map<string, number>();
  for (const row of movements || []) if (!latest.has(row.currency)) latest.set(row.currency, row.balance);
  const owed = Array.from(latest, ([currency, balance]) => ({ currency, balance })).filter(row => row.balance);
  return owed.every(row => row.currency === 'USD') ? [] : owed;
};

export const VendorStatement = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [showCanceled, setShowCanceled] = useState(false);
  const [view, setView] = useState('original');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setData((previous: any) => previous?.vendor?._id === id ? previous : null);
    setLoading(true); setError('');
    acc.get(`vendors/${id}/statement`, showCanceled ? { showCanceled: 'true' } : undefined)
      .then((res: any) => { if (active) setData(res.data); })
      .catch((err: any) => { if (active) setError(errorText(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, showCanceled]);

  if (error) return <Alert severity="error">{error}</Alert>;

  return (
    <>
      <PageHeader
        title={data?.vendor.name || 'كشف حساب مورد'}
        subtitle={data ? `${VENDOR_TYPES[data.vendor.type]} · كشف ما تدين به الشركة لهذا المورد` : undefined}
        actions={data && <>
          <Button variant="outlined" onClick={() => navigate(`/accounting/bills/new?vendorId=${data.vendor._id}`)}>فاتورة جديدة</Button>
          <Button variant="contained" onClick={() => navigate(`/accounting/payments/new?vendorId=${data.vendor._id}`)}>دفع</Button>
        </>}
      />
      {data && (
        <StatGrid>
          <Stat label="مستحق للمورد" value={<Money value={data.owed} />} tone={data.owed > 0 ? 'warn' : 'accent'}
            hint={nativeOwed(data.currencyReport?.movements).map(row => <div key={row.currency}><Amount value={row.balance} currency={row.currency} /></div>)} />
          <Stat label="فواتير مفتوحة" value={data.openBills.length} />
          <Stat label="دفعة مقدمة لدى المورد" value={<Money value={data.advance} />} />
        </StatGrid>
      )}
      <Panel>
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
          <Tabs value={view} onChange={(_, value) => setView(value)} variant="scrollable">
            <Tab value="original" label="بعملات المستندات" />
            <Tab value="ledger" label="الدفتر بالدولار" />
          </Tabs>
          <FormControlLabel control={<Checkbox size="small" checked={showCanceled} onChange={event => setShowCanceled(event.target.checked)} />} label="إظهار الملغى" />
        </div>
      </Panel>
      {view === 'original' && <VendorCurrencyReport key={id} report={data?.currencyReport} loading={loading} />}
      {view === 'ledger' && <>
      {data?.openBills.length > 0 && (
        <Panel flush title="الفواتير المفتوحة">
          <DataTable
            rows={data.openBills}
            rowKey={(row: any) => row._id}
            getRowHref={(row: any) => `/accounting/bills/${row._id}`}
            onRowClick={(row: any) => navigate(`/accounting/bills/${row._id}`)}
            columns={[
              { key: 'number', header: 'الفاتورة', render: (row: any) => <><Ltr>{row.number}</Ltr>{row.vendorRef && <Sub>رقم المورد <Ltr>{row.vendorRef}</Ltr></Sub>}</> },
              { key: 'day', header: 'التاريخ', render: (row: any) => <Ltr>{row.day}</Ltr> },
              { key: 'total', header: 'الإجمالي', numeric: true, render: (row: any) => <Amount value={row.total} currency={row.currency} /> },
              { key: 'open', header: 'المتبقي', numeric: true, render: (row: any) => <Money value={row.open} strong /> },
            ]}
          />
        </Panel>
      )}
      <Panel flush title="الحركات">
        <DataTable
          loading={loading}
          rows={data?.movements || []}
          rowTone={(row: any) => row.status === 'reversed' || row.reversalOf ? 'canceled' : undefined}
          rowKey={(row: any, index: number) => `${row._id}-${index}`}
          getRowHref={(row: any) => `/accounting/entries/${row._id}`}
          onRowClick={(row: any) => navigate(`/accounting/entries/${row._id}`)}
          empty={{ title: 'لا توجد حركات بعد' }}
          columns={[
            { key: 'day', header: 'التاريخ', width: 110, render: (row: any) => <Ltr>{row.day}</Ltr> },
            { key: 'description', header: 'البيان', render: (row: any) => <><div>{row.line.label || row.description}</div><Sub><Ltr>{row.number}</Ltr> · {EVENT_LABELS[row.eventType] || row.eventType}</Sub>{row.reversalOf ? <Badge tone="muted">قيد عكسي</Badge> : row.status === 'reversed' ? <Badge tone="muted">ملغى</Badge> : row.eventType === 'BILL_VENDOR_CORRECTION' ? <Badge tone="info">تصحيح مورد</Badge> : null}</> },
            { key: 'billed', header: 'مطالبات / تسويات', numeric: true, render: (row: any) => <Money value={row.line.credit} hideZero /> },
            { key: 'paid', header: 'مدفوعات / تسويات', numeric: true, render: (row: any) => <Money value={row.line.debit} hideZero /> },
            { key: 'owed', header: 'الرصيد المستحق', numeric: true, render: (row: any) => <Money value={row.owed} strong /> },
          ]}
        />
      </Panel>
      </>}
    </>
  );
};

export const VendorCurrencyReport = ({ report, loading }: { report: any; loading: boolean }) => {
  const [currency, setCurrency] = useState('');
  const filter = (rows: any[]) => (rows || []).filter(row => !currency || row.currency === currency);
  const canceled = (row: any) => row.status === 'canceled' ? 'canceled' as const : undefined;
  return <>
    <Panel title="تقرير المورد بعملات المستندات">
      <TextField select size="small" fullWidth label="عملة التقرير" InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }} value={currency} onChange={event => setCurrency(event.target.value)} sx={{ maxWidth: 280 }}>
        <MenuItem value="">كل عملة بشكل مستقل</MenuItem>
        {(report?.currencies || []).map((code: string) => <MenuItem key={code} value={code}>{code}</MenuItem>)}
      </TextField>
      <p className="acc-muted mt-2 mb-0">الفاتورة والدفعة تظهران بعملتيهما الأصليتين؛ لا تُطرح العملات المختلفة من بعضها. المتبقي المعادل بعملة الفاتورة محسوب بقيمتها الدفترية المسجلة، وليس بسعر اليوم. الملغى لا يدخل في الإجماليات.</p>
    </Panel>
    {Array.from(new Set<string>(filter(report?.movements).map((row: any) => row.currency))).map(code => (
      <Panel key={code} title={`الحركات بعملتها — ${code}`} flush>
        <DataTable loading={loading} rows={filter(report?.movements).filter((row: any) => row.currency === code)}
          rowKey={(row: any, index: number) => `${row._id}-${index}`}
          rowTone={(row: any) => row.status === 'reversed' || row.reversalOf ? 'canceled' : undefined}
          getRowHref={(row: any) => `/accounting/entries/${row._id}`} columns={[
          { key: 'day', header: 'التاريخ', width: 110, render: (row: any) => <Ltr>{row.day}</Ltr> },
          { key: 'number', header: 'البيان', render: (row: any) => <><div>{row.description}</div><Sub><Ltr>{row.number}</Ltr> · {EVENT_LABELS[row.eventType] || row.eventType}</Sub>{row.reversalOf ? <Badge tone="muted">قيد عكسي</Badge> : row.status === 'reversed' ? <Badge tone="muted">ملغى</Badge> : null}</> },
          { key: 'billed', header: 'مطالبات / تسويات', numeric: true, render: (row: any) => row.billed ? <Amount value={row.billed} currency={code} /> : '' },
          { key: 'paid', header: 'مدفوعات / تسويات', numeric: true, render: (row: any) => row.paid ? <Amount value={row.paid} currency={code} /> : '' },
          { key: 'balance', header: 'الرصيد المستحق', numeric: true, render: (row: any) => <strong><Amount value={row.balance} currency={code} /></strong> },
        ]} />
      </Panel>
    ))}
    <Panel title="الإجماليات حسب العملة" flush>
      <DataTable loading={loading} rows={filter(report?.totals)} rowKey={(row: any) => row.currency} empty={{ title: 'لا توجد مستندات فعّالة بهذه العملة' }} columns={[
        { key: 'currency', header: 'العملة', render: (row: any) => <Ltr>{row.currency}</Ltr> },
        { key: 'billed', header: 'الفواتير', numeric: true, render: (row: any) => <Amount value={row.billed} currency={row.currency} /> },
        { key: 'open', header: 'المتبقي المعادل بعملة الفاتورة', numeric: true, render: (row: any) => <Amount value={row.openEquivalent} currency={row.currency} /> },
        { key: 'payments', header: 'الدفعات المسجلة', numeric: true, render: (row: any) => <Amount value={row.payments} currency={row.currency} /> },
        { key: 'credits', header: 'إشعارات دائنة', numeric: true, render: (row: any) => <Amount value={row.creditNotes} currency={row.currency} /> },
        { key: 'receipts', header: 'المسترد من المورد', numeric: true, render: (row: any) => <Amount value={row.receipts} currency={row.currency} /> },
      ]} />
    </Panel>
    <Panel title="الفواتير بعملتها" flush>
      <DataTable loading={loading} rows={filter(report?.invoices)} rowKey={(row: any) => row._id} rowTone={canceled} getRowHref={(row: any) => row.url} empty={{ title: 'لا توجد فواتير بهذه العملة' }} columns={[
        { key: 'day', header: 'التاريخ', render: (row: any) => <Ltr>{row.day}</Ltr> },
        { key: 'number', header: 'الفاتورة', render: (row: any) => <><Ltr>{row.number}</Ltr>{row.isCreditNote && <Sub>إشعار دائن</Sub>}{row.paidBeforeCount && <Sub>مسددة قبل الجرد</Sub>}{row.status === 'canceled' && <Badge tone="muted">ملغاة</Badge>}</> },
        { key: 'amount', header: 'المبلغ الأصلي', numeric: true, render: (row: any) => <Amount value={row.total} currency={row.currency} /> },
        { key: 'open', header: 'المتبقي المعادل بعملتها', numeric: true, render: (row: any) => row.openEquivalent == null ? '—' : <Amount value={row.openEquivalent} currency={row.currency} /> },
        { key: 'usd', header: 'المتبقي الدفتري USD', numeric: true, hideOnMobile: true, render: (row: any) => row.openUsd == null ? '—' : <Money value={row.openUsd} /> },
      ]} />
    </Panel>
    <Panel title="الدفعات والاستردادات بعملتها" flush>
      <DataTable loading={loading} rows={filter(report?.settlements)} rowKey={(row: any) => row._id} rowTone={canceled} getRowHref={(row: any) => row.url || undefined} empty={{ title: 'لا توجد دفعات أو استردادات بهذه العملة' }} columns={[
        { key: 'day', header: 'التاريخ', render: (row: any) => <Ltr>{row.day}</Ltr> },
        { key: 'number', header: 'المستند', render: (row: any) => <><Ltr>{row.number}</Ltr>{row.status === 'canceled' && <Badge tone="muted">ملغى</Badge>}{row.isHistorical && <Sub>سداد تاريخي</Sub>}</> },
        { key: 'kind', header: 'النوع', render: (row: any) => row.kind === 'receipt' ? 'استرداد من المورد' : row.kind === 'advance_allocation' ? 'استخدام دفعة مقدمة — ليس دفعًا جديدًا' : 'دفعة للمورد' },
        { key: 'amount', header: 'المبلغ الأصلي', numeric: true, render: (row: any) => Number.isFinite(row.amount) ? <Amount value={row.amount} currency={row.currency} /> : '—' },
        { key: 'note', header: 'الملاحظة', render: (row: any) => row.note || '—' },
      ]} />
    </Panel>
  </>;
};
