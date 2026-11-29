import { Alert, CircularProgress, DialogActions, DialogContent, DialogTitle, FormControl, FormHelperText, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { useEffect, useState } from "react";
import api from "../../api";
import { sys } from "../../containers/Accounting/accountingApi";
import { getErrorMessage } from "../../utils/errorHandler";
import { useOffices } from '../../utils/useOffices';

import './Debts.scss';

type Props = {
  setDialog: (state: any) => void
  orderId?: string
  customerId?: string
  debtType?: string
}

const CreateDebtDialog = (props: Props) => {
  const offices = useOffices().filter((o) => ['tripoli', 'benghazi'].includes(o.code));
  const [form, setForm] = useState<any>({ debtType: props.debtType });
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState<boolean>(false);
  // A purchase debt fills the order's remaining by itself (owner 2026-11-30) until the amount is typed
  const [remaining, setRemaining] = useState<any>(null);
  const [amountTouched, setAmountTouched] = useState(false);
  const [confirmDifference, setConfirmDifference] = useState(false);

  const onChangeHandler = (event: any) => {
    if (event.target.name === 'amount') setAmountTouched(true);
    if (['amount', 'currency'].includes(event.target.name)) setConfirmDifference(false);
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  const orderNumber = (props.orderId || form.orderId || '').trim();
  const isPurchase = form.debtType === 'invoice';
  useEffect(() => {
    setRemaining(null);
    if (!orderNumber || !isPurchase) return;
    let alive = true;
    const timer = setTimeout(() => {
      api.get('balances/purchase-remaining', { orderId: orderNumber })
        .then((res: any) => { if (alive) setRemaining(res.data?.found ? res.data : null); })
        .catch(() => { if (alive) setRemaining(null); });
    }, props.orderId ? 0 : 400);
    return () => { alive = false; clearTimeout(timer); };
  }, [orderNumber, isPurchase, props.orderId]);

  // What the debt should be in the chosen currency: the remaining not yet covered by a debt
  const currency = form.currency || 'USD';
  const expected = remaining && (currency === 'USD' || remaining.rate > 0)
    ? Math.round(Math.max(remaining.gap, 0) * (currency === 'LYD' ? remaining.rate : 1)) / 100 : null;
  useEffect(() => {
    if (expected === null || amountTouched) return;
    setForm((current: any) => ({ ...current, currency, amount: expected }));
  }, [expected, amountTouched, currency]);
  const typed = form.amount === undefined || form.amount === '' ? null : Number(form.amount);
  const difference = expected !== null && typed !== null && Number.isFinite(typed) ? Math.round((typed - expected) * 100) / 100 : 0;
  const unit = currency === 'LYD' ? ' LYD' : '$';
  const show = (cents: number) => `${Math.round(cents) / 100}$`;

  const hasOrder = !!(props.orderId || form.orderId?.trim());
  // Service selling prices do not move a funding account. Linked invoice/shipping
  // debts remain reminders of their original claim.
  const isServiceSale = form.debtType === 'general';
  const needsSource = !hasOrder && !isServiceSale;
  const [sources, setSources] = useState<any[]>([]);
  useEffect(() => {
    if (!needsSource || !form.currency) return setSources([]);
    sys.get('acc/money-accounts', { currency: form.currency })
      .then((res: any) => setSources(res.data.results || []))
      .catch(() => setSources([]));
  }, [needsSource, form.currency]);

  const closeDialog = () => props.setDialog({ customComponentTag: undefined, isOpen: false });

  const onSubmit = async (event: any) => {
    event.preventDefault();
    // A debt that differs from the remaining is saved only after a second, deliberate click
    if (difference !== 0 && !confirmDifference) return setConfirmDifference(true);

    try {
      setIsLoading(true);
      setError(undefined);
      await api.post('balances', { ...form, sourceAccountId: needsSource ? form.sourceAccountId : undefined, balanceType: 'debt', orderId: props.orderId || form.orderId, customerId: props.customerId || form.customerId });
      window.location.reload();
    } catch (error: any) {
      setError(error?.response?.data?.message || 'Something went wrong')
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <DialogTitle>
        <span className="debt-dialog-title">
          <strong>New debt</strong>
          <span>Record money a customer owes the company.</span>
        </span>
      </DialogTitle>

      <DialogContent>
        {error &&
          <Alert severity="error" className="mb-3">{getErrorMessage(error as any)}</Alert>
        }

        <p className="debt-dialog-section">Customer</p>
        <div className="row g-3 mb-2">
          <div className='col-sm-6'>
            <TextField
              fullWidth
              name="orderId"
              label={'Order ID'}
              helperText={!props.orderId ? 'The debt follows this order\'s customer' : undefined}
              onChange={onChangeHandler}
              value={props.orderId}
              disabled={!!props.orderId}
              autoFocus={!props.orderId}
            />
          </div>

          <div className='col-sm-6'>
            <TextField
              fullWidth
              name="customerId"
              label={'Customer code'}
              // With an order the customer comes from the order, so the code is only a cross-check
              required={!hasOrder}
              helperText={!props.customerId ? (hasOrder ? 'Optional with an order' : 'Required without an order') : undefined}
              onChange={onChangeHandler}
              value={props.customerId}
              disabled={!!props.customerId}
            />
          </div>
        </div>

        <p className="debt-dialog-section">Debt</p>
        <div className="row g-3">
          {/* The type first: a purchase debt fills its amount from the order (owner 2026-11-30) */}
          <div className="col-12">
            <FormControl fullWidth required>
              <InputLabel id="create-debt-type">اختار نوع الدين</InputLabel>
              <Select
                labelId="create-debt-type"
                value={form.debtType || ''}
                label={'اختار نوع الدين'}
                name="debtType"
                onChange={onChangeHandler}
                dir="rtl"
              >
                <MenuItem dir="rtl" value={'invoice'}>دين لاجل تسديد فاتورة شراء</MenuItem>
                <MenuItem dir="rtl" value={'receivedGoods'}>دين لاجل تسديد شحن</MenuItem>
                <MenuItem dir="rtl" value={'general'}>دين خدمة — سعر البيع للعميل</MenuItem>
              </Select>
            </FormControl>
          </div>

          <div className="col-sm-6 d-flex">
            <TextField
              fullWidth
              className='connect-field-right'
              name="amount"
              type={'number'}
              inputProps={{ inputMode: 'decimal', step: .01, min: 0 }}
              onWheel={(event: any) => event.target.blur()}
              required={true}
              label={'Amount'}
              value={form.amount ?? ''}
              onChange={onChangeHandler}
            />
            <FormControl style={{ minWidth: '100px' }} required>
              <InputLabel id="create-debt-currency">Currency</InputLabel>
              <Select
                className='connect-field-left'
                labelId="create-debt-currency"
                value={form.currency || ''}
                label={'Currency'}
                name="currency"
                onChange={onChangeHandler}
              >
                <MenuItem value={'USD'}>USD</MenuItem>
                <MenuItem value={'LYD'}>LYD</MenuItem>
              </Select>
            </FormControl>
          </div>

          <div className="col-sm-6">
            <FormControl fullWidth required>
              <InputLabel id="create-debt-office">Office</InputLabel>
              <Select
                labelId="create-debt-office"
                value={form.createdOffice || ''}
                label={'Office'}
                name="createdOffice"
                onChange={onChangeHandler}
              >
                {offices.map((o) => <MenuItem key={o.code} value={o.code}>{o.name}</MenuItem>)}
              </Select>
            </FormControl>
          </div>

          {remaining && (
            <div className="col-12" dir="rtl">
              <Alert severity={difference > 0 ? 'error' : difference < 0 ? 'warning' : 'info'}>
                <div>
                  {remaining.gap > 0
                    ? `الطلبية ${show(remaining.total)} · مدفوع ${show(remaining.paid)} · ديون مفتوحة ${show(remaining.debts)} · المتبقي ${show(remaining.gap)}`
                    : `لا يوجد متبقٍ بلا دين على هذه الطلبية (المتبقي ${show(remaining.remaining)} · ديون مفتوحة ${show(remaining.debts)})`}
                  {currency === 'LYD' && expected !== null && ` = ${expected} LYD بسعر ${remaining.rate}`}
                </div>
                {difference < 0 && <strong>أقل من المتبقي بـ {Math.abs(difference)}{unit}</strong>}
                {difference > 0 && <strong>أكثر من المتبقي بـ {difference}{unit}</strong>}
                {difference !== 0 && confirmDifference && <div>المبلغ لا يساوي المتبقي. راجعه، ثم اضغط «تأكيد رغم الفرق» للحفظ.</div>}
              </Alert>
            </div>
          )}

          {needsSource && (
            <div className="col-12">
              <FormControl fullWidth required disabled={!form.currency}>
                <InputLabel id="create-debt-source">Money came from</InputLabel>
                <Select
                  labelId="create-debt-source"
                  value={form.sourceAccountId || ''}
                  label={'Money came from'}
                  name="sourceAccountId"
                  onChange={onChangeHandler}
                >
                  {sources.map((account) => (
                    <MenuItem key={account._id} value={account._id}>{account.name} · {account.kindLabel}</MenuItem>
                  ))}
                </Select>
                <FormHelperText>{form.currency ? 'The cash box, bank or partner that paid this money for the customer.' : 'Choose the currency first.'}</FormHelperText>
              </FormControl>
            </div>
          )}

          <div className="col-12">
            <TextField
              fullWidth
              multiline
              minRows={3}
              name='notes'
              label='Notes'
              required
              inputProps={{ dir: 'auto' }}
              onChange={onChangeHandler}
            />
          </div>
        </div>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <button type="button" className="debts-btn is-ghost" disabled={isLoading} onClick={closeDialog}>Cancel</button>
        <button type="submit" className="debts-btn is-primary" disabled={isLoading}>
          {isLoading ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : difference !== 0 && confirmDifference ? 'تأكيد رغم الفرق' : 'Create debt'}
        </button>
      </DialogActions>
    </form>
  )
}

export default CreateDebtDialog;
