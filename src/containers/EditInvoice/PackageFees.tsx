import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, TextField } from '@mui/material';
import api from '../../api';
import Badge from '../../components/Badge/Badge';
import { isEarlierDay, operationMoment, todayDay } from '../../utils/operationDay';
import { usePackageSettings } from '../../utils/usePackageSettings';

// The transport and customs fees of the order's packages, each on its own (owner 2026-11-28): what
// is still owed on it, paid from the wallet in the fee's currency, on today or an earlier day an
// admin picks. Not tied to the delivery: a fee left unpaid at delivery, or added after it, is paid here.
type Fee = { packageId: string, trackingNumber: string, received: boolean, field: string, label: string, amount: number, currency: string, usd: number, openUsd: number, creditUsd: number };

const money = (value: number) => Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PackageFees = ({ orderId, isAdmin, refreshKey, wallet, onPaid }: {
  orderId: string, isAdmin: boolean, refreshKey?: any, wallet: { walletUsd: number, walletLyd: number }, onPaid: (message: string) => void
}) => {
  const [fees, setFees] = useState<Fee[]>([]);
  const [paying, setPaying] = useState<Fee | null>(null);
  const [day, setDay] = useState(todayDay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A dinar fee: from the dinar wallet as it is, or from the dollar wallet at the rate typed
  const [payIn, setPayIn] = useState<'LYD' | 'USD'>('LYD');
  const [rate, setRate] = useState('');
  const { rate: todayRate } = usePackageSettings();

  const load = useCallback(() => {
    api.get(`orders/${orderId}/package-fees`).then((res: any) => setFees(res.data?.fees || [])).catch(() => setFees([]));
  }, [orderId]);
  useEffect(load, [load, refreshKey]);

  if (!fees.length) return null;
  const open = (fee: Fee) => { setPaying(fee); setDay(todayDay()); setError(''); setPayIn('LYD'); setRate(todayRate ? String(todayRate) : ''); };
  const pay = async () => {
    if (!paying || busy) return;
    setBusy(true);
    setError('');
    try {
      const res: any = await api.post(`orders/${orderId}/package-fees/pay`, {
        packageId: paying.packageId, field: paying.field, ...(isEarlierDay(day) && { paidAt: operationMoment(day) }),
        ...(paying.currency === 'LYD' && payIn === 'USD' && { payIn: 'USD', rate: Number(rate) }),
      });
      setPaying(null);
      load();
      onPaid(`دُفعت ${paying.label}: ${res.data?.amount} ${res.data?.currency} من المحفظة`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'تعذر دفع الرسم');
    } finally {
      setBusy(false);
    }
  };
  const lydFee = paying?.currency === 'LYD';
  const lyd = lydFee && payIn === 'LYD';
  const rateValue = Number(rate);
  // What leaves the dollar wallet: the dinar fee at the rate typed (nothing paid on it yet), or what is still owed
  const fullyOpen = !!paying && Math.abs(paying.openUsd - paying.usd) < 0.005;
  const usdToPay = !paying ? 0 : lydFee && payIn === 'USD' ? (fullyOpen && rateValue > 0 ? Math.round((paying.amount / rateValue) * 100) / 100 : paying.openUsd) : paying.openUsd;
  const short = paying && (lyd ? wallet.walletLyd <= 0 : wallet.walletUsd < usdToPay - 0.001);
  const rateMissing = lydFee && payIn === 'USD' && !(rateValue > 0);

  return (
    <section className="op-panel op-panel--wide" dir="rtl">
      <header className="op-panel__head">
        <div>
          <h3 className="op-panel__title">رسوم النقل الداخلي والجمرك</h3>
          <p className="op-panel__hint">كل رسم منفصل عن الشحن: يُدفع مع التسليم أو بعده من هنا، ويُضاف أو يُعدَّل من تفاصيل الطرد حتى بعد التسليم.</p>
        </div>
      </header>
      <ul className="op-debts">
        {fees.map((fee) => {
          const settled = fee.openUsd <= 0.005;
          return (
            <li key={`${fee.packageId}-${fee.field}`}>
              <strong><bdi>{money(fee.amount)} {fee.currency}</bdi></strong>
              <span>{fee.label} · <bdi>{fee.trackingNumber || 'بدون رقم تتبع'}</bdi>{!fee.received && ' · لم يُسلَّم بعد'}</span>
              <Badge text={settled ? 'مدفوعة' : `باقٍ $${money(fee.openUsd)}`} color={settled ? 'success' : 'danger'} />
              {fee.creditUsd > 0.005 && <span className="op-muted">زائد ${money(fee.creditUsd)} للعميل</span>}
              {!settled && <Button size="small" variant="outlined" type="button" onClick={() => open(fee)}>دفع من المحفظة</Button>}
            </li>
          );
        })}
      </ul>

      <Dialog open={!!paying} onClose={() => !busy && setPaying(null)} fullWidth maxWidth="xs">
        <DialogTitle dir="rtl">دفع {paying?.label}</DialogTitle>
        <DialogContent dir="rtl">
          {lydFee && (
            <div className="co-choices" role="radiogroup" aria-label="من أي محفظة" style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
              <label><input type="radio" name="fee-pay-in" checked={payIn === 'LYD'} onChange={() => setPayIn('LYD')} disabled={busy} /> من محفظة الدينار كما هي</label>
              <label><input type="radio" name="fee-pay-in" checked={payIn === 'USD'} onChange={() => setPayIn('USD')} disabled={busy} /> من محفظة الدولار بسعر صرف تختاره</label>
            </div>
          )}
          <DialogContentText>
            {paying && (lyd
              ? <>يُخصم من محفظة الدينار ما بقي من <bdi>{money(paying.amount)} LYD</bdi> للطرد <bdi>{paying.trackingNumber}</bdi>.</>
              : <>يُخصم <bdi>${money(usdToPay)}</bdi> من محفظة الدولار للطرد <bdi>{paying.trackingNumber}</bdi>.</>)}
          </DialogContentText>
          {lydFee && payIn === 'USD' && (
            <TextField className="mt-2" label="سعر الصرف (دينار للدولار)" type="number" size="small" value={rate} onChange={(event) => setRate(event.target.value)} disabled={busy}
              error={rateMissing} inputProps={{ inputMode: 'decimal', min: 0.0001, step: 'any', dir: 'ltr' }}
              helperText={todayRate ? `سعر المحاسب ${todayRate}. اكتب غيره إن اتفقت مع العميل.` : 'عدد الدنانير مقابل دولار واحد'} />
          )}
          <p className="op-muted">في المحفظة: <bdi>${money(wallet.walletUsd)}</bdi> و<bdi>{money(wallet.walletLyd)} LYD</bdi></p>
          <TextField className="mt-2" label="تاريخ الدفع" type="date" size="small" value={day} onChange={(event) => event.target.value && setDay(event.target.value)}
            disabled={!isAdmin || busy} InputLabelProps={{ shrink: true }} inputProps={{ max: todayDay(), dir: 'ltr' }}
            helperText={!isAdmin ? 'يغيّره الأدمن فقط' : isEarlierDay(day) ? 'الخصم يُسجَّل بهذا التاريخ' : 'اليوم'} />
          {short && <Alert className="mt-2" severity="warning">رصيد المحفظة قد لا يكفي؛ أودع المبلغ في محفظة العميل أولًا.</Alert>}
          {error && <Alert className="mt-2" severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPaying(null)} disabled={busy}>رجوع</Button>
          <Button variant="contained" onClick={pay} disabled={busy || rateMissing}>{busy ? 'جارٍ الدفع…' : 'دفع'}</Button>
        </DialogActions>
      </Dialog>
    </section>
  );
};

export default PackageFees;
