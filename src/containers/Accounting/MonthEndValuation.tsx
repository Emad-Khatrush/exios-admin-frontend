import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import { acc, errorText, newKey } from './accountingApi';
import { Badge, DataTable, Ltr, Money, Panel, Stat, StatGrid, Sub } from './ui';

type Row = {
  accountId: string; code: string; name: string; currency: string; foreignMinor: number; currentUsd: number;
  targetUsd: number | null; differenceUsd: number | null; rate: number | null; selected: boolean; zeroAmount?: boolean; blocked?: boolean;
};

const numberRates = (typed: Record<string, string>) => Object.fromEntries(Object.entries(typed)
  .filter(([, value]) => Number(value) > 0).map(([currency, value]) => [currency, Number(value)]));

// Month-end valuation (owner 2026-12-15): every non-dollar box and bank at the month's last-day rate;
// the difference is an unrealized gain or loss of that month. The dinars themselves never change.
const MonthEndValuation = ({ month, onApplied }: { month: string; onApplied?: () => void }) => {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [used, setUsed] = useState<Record<string, number>>({});
  const [day, setDay] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [key, setKey] = useState(newKey());

  const load = async (rates: Record<string, number> = {}, previewDay = day) => {
    setError('');
    try {
      const params: any = { month };
      if (Object.keys(rates).length) params.rates = JSON.stringify(rates);
      if (previewDay) params.day = previewDay;
      const res = await acc.get('close/month/valuation', params);
      setData(res.data);
      setUsed(rates);
      setTyped(Object.fromEntries((res.data.currencies || []).map((c: any) => [c.currency, c.rate ? String(c.rate) : ''])));
      setSelected(new Set((res.data.rows || []).filter((r: Row) => r.selected).map((r: Row) => String(r.accountId))));
    } catch (err) { setError(errorText(err)); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); setDone(null); setDay(''); load({}, ''); }, [month]);

  const rows: Row[] = data?.rows || [];
  const totals = useMemo(() => rows.filter((r) => selected.has(String(r.accountId)) && r.differenceUsd).reduce((sum, r) => ({
    gain: sum.gain + Math.max(r.differenceUsd || 0, 0), loss: sum.loss + Math.max(-(r.differenceUsd || 0), 0),
  }), { gain: 0, loss: 0 }), [rows, selected]);
  // A rate typed but not recalculated yet: the table would not match what gets applied
  const dirty = (data?.currencies || []).some((c: any) => Number(typed[c.currency]) > 0 && Number(typed[c.currency]) !== c.rate);
  const canApply = Boolean(data?.canApply) && !dirty && selected.size > 0;

  const apply = async () => {
    setBusy(true); setError('');
    try {
      const res = await acc.post('close/month/valuation', { month, rates: used, accountIds: Array.from(selected), fingerprint: data.fingerprint, idempotencyKey: key });
      setDone(res.data); setConfirm(false); setKey(newKey());
      onApplied?.();
      await load(used);
    } catch (err) { setError(errorText(err)); setConfirm(false); }
    setBusy(false);
  };

  return (
    <Panel title="تقييم العملات آخر الشهر"
      subtitle="الخزائن والبنوك بغير الدولار تُحسب بسعر آخر يوم في الشهر. الفرق ربح أو خسارة غير محققة (420200 / 710400) بتاريخ آخر يوم؛ الدنانير نفسها لا تتغير، ومحافظ العملاء والعهد لا تدخل."
      actions={<Button variant="contained" disabled={!canApply || busy} onClick={() => setConfirm(true)}>اعتماد التقييم</Button>}>
      {error && <Alert severity="error" className="mb-3">{error}</Alert>}
      {done && <Alert severity="success" className="mb-3">سُجّل التقييم بالقيد <RouterLink to={`/accounting/entries/${done.entryId}`}><Ltr>{done.number}</Ltr></RouterLink>.</Alert>}
      {data?.previousMissing && <Alert severity="warning" className="mb-3">شهر <Ltr>{data.previousMissing}</Ltr> لم يُقيَّم وهو مفتوح. قيّم {data.previousMissing} أولاً، لأن كل شهر يبني على رصيد الشهر الذي قبله.</Alert>}
      {data && data.locked && <Alert severity="info" className="mb-3">الشهر مقفل؛ المعاينة للعرض فقط.</Alert>}
      {data && !data.locked && !data.ended && <Alert severity="info" className="mb-3">الاعتماد يكون في آخر يوم من الشهر (<Ltr>{data.monthEnd}</Ltr>) أو بعد آخر يوم؛ الآن معاينة فقط.</Alert>}
      {data && day && <Alert severity="info" className="mb-3">معاينة بيوم <Ltr>{day}</Ltr> للاطلاع فقط؛ التسجيل يكون بآخر يوم في الشهر.</Alert>}
      {data?.valued?.length > 0 && <div className="mb-3"><Badge tone="ok">مُقيَّم</Badge> {data.valued.map((e: any) => <RouterLink key={e._id} to={`/accounting/entries/${e._id}`} className="ms-2"><Ltr>{e.number}</Ltr></RouterLink>)}
        <Sub>إعادة التقييم بعد قيود متأخرة تسجل الفرق الزائد فقط.</Sub></div>}

      {data && (
        <div className="d-flex gap-2 align-items-center flex-wrap mb-3">
          {(data.currencies || []).map((c: any) => (
            <TextField key={c.currency} type="number" size="small" label={`سعر ${c.currency} آخر الشهر`} value={typed[c.currency] ?? ''}
              inputProps={{ min: 0, step: 'any', 'aria-label': `سعر ${c.currency} آخر الشهر` }} style={{ width: 170 }}
              helperText={c.source === 'typed' ? 'سعر مكتوب' : c.source === 'missing' ? 'لا يوجد سعر؛ اكتبه' : `من جدول الأسعار ${c.day || ''}`}
              onChange={(e) => setTyped({ ...typed, [c.currency]: e.target.value })} />
          ))}
          <TextField type="date" size="small" label="معاينة بيوم (اختياري)" InputLabelProps={{ shrink: true }} value={day}
            inputProps={{ min: `${month}-01`, max: data.monthEnd }} onChange={(e) => setDay(e.target.value)} />
          <Button onClick={() => load(numberRates(typed))}>إعادة الحساب</Button>
          {dirty && <Sub>اضغط «إعادة الحساب» بعد تغيير السعر</Sub>}
        </div>
      )}

      {data && (
        <StatGrid>
          <Stat label="ربح غير محقق" value={<Money value={totals.gain} />} />
          <Stat label="خسارة غير محققة" value={<Money value={totals.loss} />} />
          <Stat label="الصافي على ربح الشهر" value={<span data-testid="valuation-net"><Money value={totals.gain - totals.loss} /></span>} tone={totals.gain - totals.loss < 0 ? 'danger' : 'accent'} />
        </StatGrid>
      )}

      <DataTable<Row> rows={rows} loading={!data && !error} rowKey={(r) => String(r.accountId)}
        empty={{ title: 'لا خزائن بعملة غير الدولار فيها رصيد' }}
        selection={{ selected, onChange: setSelected, selectable: (r) => !r.blocked && Boolean(r.differenceUsd) }}
        columns={[
          { key: 'name', header: 'الخزينة', render: (r) => <><div>{r.name}</div><Sub><Ltr>{r.code}</Ltr>{r.zeroAmount && ' · دنانير صفر وعليها دولارات متبقية؛ غير محددة تلقائياً'}{r.blocked && ' · لا يوجد سعر'}</Sub></> },
          { key: 'amount', header: 'الرصيد بالعملة', numeric: true, render: (r) => <Money value={r.foreignMinor} currency={r.currency} /> },
          { key: 'currentUsd', header: 'القيمة الحالية', numeric: true, render: (r) => <Money value={r.currentUsd} /> },
          { key: 'targetUsd', header: 'بسعر آخر الشهر', numeric: true, render: (r) => r.targetUsd === null ? '—' : <Money value={r.targetUsd} /> },
          { key: 'differenceUsd', header: 'الفرق', numeric: true, render: (r) => r.differenceUsd === null ? '—' : <Money value={r.differenceUsd} /> },
        ]} />

      <Dialog open={confirm} onClose={() => !busy && setConfirm(false)} maxWidth="sm" fullWidth dir="rtl">
        <DialogTitle>تقييم العملات آخر {month}</DialogTitle>
        <DialogContent>
          <p>قيد واحد بتاريخ <Ltr>{data?.monthEnd}</Ltr> على {selected.size} خزينة.</p>
          <p>ربح غير محقق <Money value={totals.gain} /> · خسارة غير محققة <Money value={totals.loss} /></p>
          <Alert severity="info">الفرق على الورق فقط: الدنانير لم تُصرف. إن تغيّر السعر، تقييم الشهر القادم يصحّحه.</Alert>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setConfirm(false)}>تراجع</Button>
          <Button variant="contained" disabled={busy} onClick={apply}>{busy ? 'جارٍ التسجيل…' : 'تأكيد التقييم'}</Button>
        </DialogActions>
      </Dialog>
    </Panel>
  );
};

export default MonthEndValuation;
