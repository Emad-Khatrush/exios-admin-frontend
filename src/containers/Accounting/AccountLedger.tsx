import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Chip } from '@mui/material';
import { Download, Printer } from 'lucide-react';
import moment from 'moment';
import { exportLedgerExcel, periodPresets } from './ledgerExport';
import { CURRENCY_DECIMALS, EVENT_LABELS, acc, errorText, todayLibya } from './accountingApi';
import { AccountRef, Badge, DataTable, Ltr, Money, Open, PageHeader, Panel, ShowCanceled, Stat, StatGrid, Sub } from './ui';
import DayField from './DayField';
const AccountLedger = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  // A report that links here passes its own period, so the figures match
  const [params] = useSearchParams();
  const hasLinkedPeriod = params.has('from') || params.has('to');
  const [from, setFrom] = useState(() => hasLinkedPeriod ? params.get('from') || '' : moment(todayLibya(), 'YYYY-MM-DD').subtract(2, 'days').format('YYYY-MM-DD'));
  const [to, setTo] = useState(() => hasLinkedPeriod ? params.get('to') || '' : todayLibya());
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [showCanceled, setShowCanceled] = useState(false);

  // The period the shown statement was read for: what Excel and print say
  const [shown, setShown] = useState({ from, to });
  const [exporting, setExporting] = useState(false);

  const load = async (withCanceled = showCanceled, range = { from, to }) => {
    try {
      setIsLoading(true);
      setError('');
      setData((await acc.get(`reports/account-ledger/${id}`, { from: range.from || undefined, to: range.to || undefined, showCanceled: withCanceled || undefined })).data);
      setShown(range);
    } catch (err) {
      setError(errorText(err));
    }
    setIsLoading(false);
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  if (error) return <Alert severity="error">{error}</Alert>;
  const account = data?.account;
  const foreign = !account?.isGroup && account?.currency && account.currency !== 'USD';
  const decimals = CURRENCY_DECIMALS[account?.currency] ?? 2;
  // Dollar accounts (receivables, revenue...) whose operations were typed in another currency
  const hasOriginal = (data?.movements || []).some((row: any) => row.original?.amount);

  const pickPeriod = (period: { from: string, to: string }) => {
    setFrom(period.from);
    setTo(period.to);
    load(showCanceled, period);
  };
  const downloadExcel = async () => {
    setExporting(true);
    try { await exportLedgerExcel(data, { ...shown, eventLabels: EVENT_LABELS, decimals }); }
    catch { window.alert('تعذّر تجهيز ملف Excel. حاول مرة أخرى.'); }
    finally { setExporting(false); }
  };

  return (
    <>
      {/* Printed (or saved as PDF) for the auditor: who, which period, the balances (owner 2026-12-02) */}
      {data && (
        <div className="acc-print-only acc-ledger-print">
          <h2>كشف حساب: {account.code} {account.name}</h2>
          <p>الفترة: من <bdi>{shown.from || 'البداية'}</bdi> إلى <bdi>{shown.to || 'اليوم'}</bdi> · العملة: {account.currency || 'USD'}</p>
          <p>الرصيد الافتتاحي: <Money value={data.opening.usd} />{foreign && <> (<Money value={data.opening.foreign} currency={account.currency} decimals={decimals} tone="plain" />)</>}
            {' · '}الرصيد الختامي: <Money value={data.closing.usd} />{foreign && <> (<Money value={data.closing.foreign} currency={account.currency} decimals={decimals} tone="plain" />)</>}
            {' · '}عدد الحركات: {data.movements.length}</p>
          <p className="acc-ledger-print__stamp">طُبع في <bdi>{moment().format('YYYY-MM-DD HH:mm')}</bdi></p>
        </div>
      )}
      <PageHeader title={account ? <AccountRef code={account.code} name={account.name} /> : 'كشف الحساب'} subtitle={account?.isGroup ? 'حركات كل الحسابات تحت هذه المجموعة برصيد جارٍ (مدين ناقص دائن).' : 'كل حركات الحساب برصيد جارٍ (مدين ناقص دائن).'} />
      {data && (
        <StatGrid>
          <Stat label="الرصيد الافتتاحي" value={<Money value={data.opening.usd} />} />
          <Stat label="الرصيد الختامي" value={<Money value={data.closing.usd} />} hint={foreign ? <Money value={data.closing.foreign} currency={account.currency} decimals={decimals} tone="plain" /> : undefined} tone="accent" />
          <Stat label="عدد الحركات" value={data.movements.length} />
        </StatGrid>
      )}
      <Panel flush>
        {/* Two clear rows (owner 2026-12-02): the quick periods, then the dates with the exports apart */}
        <div className="acc-ledger-toolbar acc-noprint">
          <div className="acc-ledger-toolbar__periods" role="group" aria-label="فترة سريعة">
            <span className="acc-ledger-toolbar__label">الفترة</span>
            {periodPresets(todayLibya()).map((period) => (
              <Chip key={period.key} label={period.label} clickable variant={shown.from === period.from && shown.to === period.to ? 'filled' : 'outlined'}
                color={shown.from === period.from && shown.to === period.to ? 'primary' : 'default'}
                onClick={() => pickPeriod(period)} />
            ))}
          </div>
          <div className="acc-ledger-toolbar__row">
            <div className="acc-ledger-toolbar__dates">
              <DayField label="من" InputLabelProps={{ shrink: true }} value={from} onChange={(e) => setFrom(e.target.value)} />
              <DayField label="إلى" InputLabelProps={{ shrink: true }} value={to} onChange={(e) => setTo(e.target.value)} />
              <Button variant="contained" disableElevation onClick={() => load()}>عرض</Button>
              <ShowCanceled checked={showCanceled} onChange={(value) => { setShowCanceled(value); load(value); }} />
            </div>
            <div className="acc-ledger-toolbar__exports">
              <Button variant="outlined" startIcon={<Download size={16} />} disabled={!data || exporting} onClick={downloadExcel}>{exporting ? 'جارٍ تجهيز الملف…' : 'Excel'}</Button>
              <Button variant="outlined" startIcon={<Printer size={16} />} disabled={!data} onClick={() => window.print()}>طباعة / PDF</Button>
            </div>
          </div>
        </div>
        {data?.truncated && <Alert severity="info" className="mx-3 mb-2">تُعرض أول 5000 حركة فقط. ضيّق الفترة.</Alert>}
        <DataTable
          loading={isLoading}
          rows={data?.movements || []}
          rowKey={(row: any, index: number) => `${row._id}-${index}`}
          getRowHref={(row: any) => `/accounting/entries/${row._id}`}
          onRowClick={(row: any) => navigate(`/accounting/entries/${row._id}`)}
          rowTone={(row: any) => row.reversalOf ? 'reversal' : row.status === 'reversed' ? 'canceled' : undefined}
          empty={{ title: 'لا توجد حركات في هذه الفترة' }}
          columns={[
            { key: 'day', header: 'التاريخ', width: 110, sortValue: (row: any) => `${row.day}:${row.createdAt || ''}:${row._id}:${String(row.sequence ?? 0).padStart(8, '0')}`, render: (row: any) => <Ltr>{row.day}</Ltr> },
            {
              key: 'description', header: 'البيان', render: (row: any) => (
                <>
                  {row.reversalOf ? <div className="mb-1"><Badge tone="warn">قيد إلغاء — عكس العملية الأصلية</Badge></div>
                    : row.status === 'reversed' ? <div className="mb-1"><Badge tone="danger">قيد مُلغى</Badge></div> : null}
                  <div>{row.line.label || row.description}</div>
                  <Sub><Ltr>{row.number}</Ltr> · {EVENT_LABELS[row.eventType] || row.eventType}</Sub>
                  {row.reversalOf && <Sub><Open to={`/accounting/entries/${row.reversalOf}`}>عرض القيد الأصلي</Open></Sub>}
                </>
              ),
            },
            ...(account?.isGroup ? [{ key: 'account', header: 'الحساب', hideOnMobile: true, render: (row: any) => <AccountRef code={row.account?.code} name={row.account?.name} /> }] : []),
            { key: 'debit', header: 'مدين', numeric: true, render: (row: any) => <Money value={row.line.debit} tone="debit" hideZero /> },
            { key: 'credit', header: 'دائن', numeric: true, render: (row: any) => <Money value={row.line.credit} tone="credit" hideZero /> },
            ...(foreign
              ? [{ key: 'foreign', header: `بالعملة (${account.currency})`, numeric: true, render: (row: any) => <><Money value={row.line.amountCurrency} currency={account.currency} decimals={decimals} tone="plain" />{row.line.rate ? <Sub>بسعر <Ltr>{row.line.rate}</Ltr></Sub> : null}</> }]
              : hasOriginal ? [{
                key: 'original', header: 'بعملة العملية', numeric: true, hideOnMobile: true,
                render: (row: any) => (row.original?.amount ? <><Money value={row.original.amount} currency={row.original.currency} decimals={CURRENCY_DECIMALS[row.original.currency]} tone="plain" />{row.original.rate ? <Sub>بسعر <Ltr>{row.original.rate}</Ltr></Sub> : null}</> : null),
              }] : []),
            { key: 'balance', header: foreign ? 'الرصيد بالدولار' : 'الرصيد', numeric: true, render: (row: any) => <span className="acc-ledger-balance"><Money value={row.balanceUsd} strong /></span> },
            ...(foreign ? [{ key: 'balanceForeign', header: `الرصيد (${account.currency})`, numeric: true, render: (row: any) => <span className="acc-ledger-balance"><Money value={row.balanceForeign} currency={account.currency} decimals={decimals} strong /></span> }] : []),
          ]}
        />
      </Panel>
    </>
  );
};

export default AccountLedger;
