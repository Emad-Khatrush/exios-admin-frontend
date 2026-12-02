import { ReactNode, useState } from 'react';
import { Alert, Avatar, AvatarGroup, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, IconButton, TextField, Tooltip } from '@mui/material';
import { MdDeleteOutline, MdToll } from 'react-icons/md';
import moment from 'moment';
import Badge from '../../components/Badge/Badge';
import { convertGoogleStorageUrl } from '../../utils/methods';
import { packageCharge, paidInUsd, totalDebts, totalPaid } from './orderConstants';
import PointsRedemptions, { Redemption } from './PointsRedemptions';
import { CancelDialog } from '../Accounting/shared';
import PaymentReturnDialog from './PaymentReturnDialog';
import PackageFees from './PackageFees';
import '../Loyalty/loyalty.scss';

type Category = 'invoice' | 'receivedGoods';

type Props = {
  order: any
  isAdmin: boolean
  payments: any[]
  wallet: { walletUsd: number, walletLyd: number }
  // Open debts of the order's customer; the ones made on this order are shown apart
  debts: any[]
  // Write-offs of the order's claims (accounting), taken off what is left
  writeOffs?: any[]
  // Opens the wallet dialog to pay the purchase invoice or the open packages' shipping (with points
  // inside the dialog for staff who may use them)
  onPay: (category: Category, packages: any[], dueUsd: number) => void
  onDeletePayment: (payment: any) => void
  // An old dinar payment saved without a rate: an admin or the accountant writes it
  canSetRate?: boolean
  onSetRate?: (payment: any, rate: number) => Promise<boolean>
  onPreviewImages: (images: any[]) => void
  onConfirmInvoice: () => void
  onRequestEdit: () => void
  onDecideChanges: (status: 'accepted' | 'rejected') => void
  onAddDebt: () => void
  // Loyalty points: they are paid inside the wallet dialog; `redemptions` are the uses of points on
  // the order (staff with the points permission may cancel one, then `onPointsChanged` reloads)
  canUsePoints?: boolean
  redemptions?: Redemption[]
  onPointsChanged?: () => void
  // Points paid (active redemptions, net of cancels) on the invoice and on each package's shipping,
  // in points: they count as paid, so every due shown or passed on is net of them
  pointsPaid?: { invoice: number, packages: Record<string, number> }
  // A write-off cancelled from its line (accounting cancel: a reversing entry, the amount is owed again)
  onWriteOffCanceled?: () => void
  // Money given back from the invoice's payments to the wallet (owner 2026-11-25): taken off what
  // was paid. `canReturn`: may give money back (payments permission); `onReturned` reloads.
  returns?: any[]
  canReturn?: boolean
  onReturned?: (message: string) => void
}

type Confirm = { title: string, text: ReactNode, action: string, danger?: boolean, run: () => void };

const money = (value: number) => Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (value: number) => `$${money(value)}`;

// Total, paid and remaining of one thing the customer pays for, with a bar for the paid part
// What was written off (accounting write-offs of the claim) is no longer owed: it is taken off
// what is left, as in the X-Tracking list. Points paid on it (`points`, in dollars) count as paid:
// shown on their own line in the coin's gold and as a gold part of the bar.
const Balance = ({ title, total, paid, points = 0, lydWithoutRate, empty, note, writeOffs = [], onCancelWriteOff }: { title: string, total: number, paid: number, points?: number, lydWithoutRate: number, empty: string, note?: string, writeOffs?: any[], onCancelWriteOff?: (w: any) => void }) => {
  const writtenOff = writeOffs.reduce((sum, w) => sum + Number(w.usd || 0), 0);
  const remaining = total - paid - points - writtenOff;
  const clamp = (value: number) => Math.min(100, Math.max(0, value));
  const moneyShare = total > 0 ? clamp((paid / total) * 100) : 0;
  const pointsShare = total > 0 ? clamp(((paid + points) / total) * 100) - moneyShare : 0;
  const share = moneyShare + pointsShare;
  const settled = total > 0 && remaining <= 0.005;
  const anyPaid = paid + points > 0;
  return (
    <div className="op-stat">
      <div className="op-stat__head">
        <span className="op-stat__title">{title}</span>
        {total > 0 && <Badge text={settled ? (writtenOff > 0.005 ? 'Closed, rest written off' : 'Settled') : anyPaid ? 'Partly paid' : 'Not paid'} color={settled ? 'success' : anyPaid ? 'warning' : 'danger'} />}
      </div>
      {writeOffs.map((w) => (
        <span key={w._id} className="op-stat__warn" dir="rtl">
          شُطب {usd(w.usd)} ({w.fromDebt ? 'متبقي فاتورة تسليم' : w.number} · {w.day}): {w.reason}
          {onCancelWriteOff && !w.fromDebt && <button type="button" className="op-stat__undo" onClick={() => onCancelWriteOff(w)}>إلغاء الشطب</button>}
        </span>
      ))}
      {total > 0 ? (
        <>
          <strong className="op-stat__value">{remaining > 0.005 ? usd(remaining) : remaining < -0.005 ? `Overpaid ${usd(-remaining)}` : usd(0)}</strong>
          <span className="op-stat__caption">{remaining < -0.005 ? 'more than the total' : 'remaining'}</span>
          <div className="op-bar" role="img" aria-label={`${Math.round(share)}% paid`}>
            <span style={{ width: `${moneyShare}%` }} />
            {pointsShare > 0 && <span className="op-bar__points lp-coin-tokens" style={{ width: `${pointsShare}%` }} />}
          </div>
          <span className="op-stat__line">{usd(paid)} paid of {usd(total)}</span>
          {points > 0.005 && (
            <span className="op-stat__points lp-coin-tokens">
              <MdToll aria-hidden="true" /><bdi dir="ltr">{usd(points)}</bdi> <span dir="rtl">بالنقاط</span>
            </span>
          )}
        </>
      ) : <span className="op-stat__line">{empty}</span>}
      {note && <span className="op-stat__line">{note}</span>}
      {lydWithoutRate > 0 && <span className="op-stat__warn">{money(lydWithoutRate)} LYD was paid with no rate and is not counted here.</span>}
    </div>
  );
};

// Money given back to the wallet, shown on the payments it came from (owner 2026-11-25: a return
// listed apart left the payment looking fully paid). A return is in the currency of the payments it
// takes back; it is set against them newest first, so the most recent payment is the one undone.
// What finds no payment (old payments known to the books only) is listed on its own.
type ReturnPart = { ret: any, amount: number };
const returnedAmount = (r: any) => Number(r.amount ?? r.usd ?? 0);
export const allocateReturns = (payments: any[], returns: any[]) => {
  const byPayment = new Map<string, ReturnPart[]>();
  const left: any[] = [];
  const room = new Map(payments.map((p) => [String(p._id), Number(p.receivedAmount || 0)]));
  const newestFirst = [...payments].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  [...returns].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()).forEach((ret) => {
    let rest = returnedAmount(ret);
    for (const payment of newestFirst) {
      if (rest <= 0.0005) break;
      if (payment.currency !== (ret.currency || 'USD')) continue;
      const free = room.get(String(payment._id)) || 0;
      if (free <= 0.0005) continue;
      const take = Math.min(free, rest);
      room.set(String(payment._id), free - take);
      byPayment.set(String(payment._id), [...(byPayment.get(String(payment._id)) || []), { ret, amount: take }]);
      rest -= take;
    }
    if (rest > 0.0005) left.push({ ...ret, unplaced: rest });
  });
  return { byPayment, left };
};

const ReturnLines = ({ parts, currency, onCancel }: { parts: ReturnPart[], currency: string, onCancel?: (ret: any) => void }) => (
  <ul className="op-returns">
    {parts.map(({ ret, amount }) => (
      <li key={ret._id}>
        <span className="op-returns__amount" dir="ltr">−{money(amount)} {currency}</span>
        <span className="op-returns__what">
          <span className="op-returns__note" dir="auto">{ret.description}</span>
          <span className="op-returns__meta">{ret.number} · {moment(ret.createdAt).format('DD/MM/YYYY')}{ret.createdBy?.firstName ? ` · ${ret.createdBy.firstName}` : ''}{currency === 'LYD' && ret.rate ? ` · rate ${ret.rate}` : ''}</span>
        </span>
        {onCancel && <Button size="small" color="error" type="button" onClick={() => onCancel(ret)}>Cancel</Button>}
      </li>
    ))}
  </ul>
);

const PaymentRows = ({ rows, isAdmin, onDelete, onPreviewImages, onSetRate, returns = [], onCancelReturn }: { rows: any[], isAdmin: boolean, onDelete: (payment: any) => void, onPreviewImages: (images: any[]) => void, onSetRate?: (payment: any) => void, returns?: any[], onCancelReturn?: (ret: any) => void }) => {
  const { byPayment, left } = allocateReturns(rows, returns);
  if (!rows.length && !left.length) return <p className="op-muted">No payments recorded yet.</p>;
  return (
    <ul className="op-payments">
      {rows.map((payment) => {
        const rate = Number(payment.rate) || 0;
        const back = byPayment.get(String(payment._id)) || [];
        const backTotal = back.reduce((sum, part) => sum + part.amount, 0);
        const kept = Math.max(0, Number(payment.receivedAmount || 0) - backTotal);
        const allBack = back.length > 0 && kept <= 0.005;
        return (
          <li key={payment._id} className={allBack ? 'is-given-back' : undefined}>
            <div className="op-payments__main">
              <strong className={back.length ? 'op-payments__was' : undefined}>{money(payment.receivedAmount)} {payment.currency}</strong>
              {back.length > 0 && <strong className="op-payments__kept">{money(kept)} {payment.currency}</strong>}
              {back.length > 0 && <Badge text={allBack ? 'Given back to the wallet' : `${money(backTotal)} ${payment.currency} given back`} color="warning" />}
              <Badge text={payment.paymentType === 'wallet' ? 'Wallet' : 'Cash'} color={payment.paymentType === 'wallet' ? 'primary' : 'sky'} />
              {payment.currency === 'LYD' && (rate > 0
                ? <span className="op-muted">rate {rate}, counts as {usd(payment.receivedAmount / rate)}{onSetRate && payment.rateSetAt && <> <Button size="small" type="button" onClick={() => onSetRate(payment)}>Change rate</Button></>}</span>
                : <span className="op-payments__warn">no rate{onSetRate && <> <Button size="small" type="button" onClick={() => onSetRate(payment)}>Set rate</Button></>}</span>)}
              {payment.attachments?.length > 0 && (
                <AvatarGroup max={3}>
                  {payment.attachments.map((img: any) => (
                    <Avatar key={img.filename} alt={img.filename} src={convertGoogleStorageUrl(img.path)} onClick={() => onPreviewImages(payment.attachments)} />
                  ))}
                </AvatarGroup>
              )}
              {payment.deliveryInvoice && (
                <Tooltip title="دفعة فاتورة تسليم: تُلغى بإلغاء الفاتورة نفسها من صفحة الفواتير، فترجع القيمة للمحفظة مرة واحدة">
                  <span className="op-muted">Delivery invoice #0{payment.deliveryInvoice.referenceId}</span>
                </Tooltip>
              )}
              {isAdmin && !payment.deliveryInvoice && (
                <Tooltip title="Delete this payment">
                  <IconButton className="op-payments__delete" size="small" color="error" aria-label="Delete this payment" onClick={() => onDelete(payment)}><MdDeleteOutline /></IconButton>
                </Tooltip>
              )}
            </div>
            {(payment.list || []).length > 0 && (
              <ul className="op-payments__packages">
                {payment.list.map((item: any, index: number) => (
                  <li key={item._id || index}>{item.deliveredPackages?.trackingNumber || 'No tracking number'}, {item.deliveredPackages?.weight?.total} {item.deliveredPackages?.weight?.measureUnit}</li>
                ))}
              </ul>
            )}
            {payment.note && <div className="op-payments__note" dir="auto">{payment.note}</div>}
            <span className="op-payments__meta">
              {moment(payment.createdAt).format('DD/MM/YYYY hh:mm A')} by {payment.createdBy ? `${payment.createdBy.firstName} ${payment.createdBy.lastName}` : 'unknown'}
            </span>
            {back.length > 0 && <ReturnLines parts={back} currency={payment.currency} onCancel={isAdmin ? onCancelReturn : undefined} />}
          </li>
        );
      })}
      {left.length > 0 && (
        <li>
          <div className="op-payments__main"><strong>Given back to the wallet</strong><span className="op-muted">from older payments</span></div>
          <ReturnLines parts={left.map((ret) => ({ ret, amount: ret.unplaced }))} currency={left[0].currency || 'USD'} onCancel={isAdmin ? onCancelReturn : undefined} />
        </li>
      )}
    </ul>
  );
};

const CHANGE_STATUS: Record<string, { label: string, color: 'success' | 'danger' }> = {
  accepted: { label: 'Accepted', color: 'success' },
  rejected: { label: 'Rejected', color: 'danger' },
};

const ItemLines = ({ items }: { items: any[] }) => (
  <ul className="op-change__items">
    {(items || []).map((item: any, index: number) => <li key={index} dir="auto">{item.quantity} x {item.unitPrice} $ - {item.description}</li>)}
  </ul>
);

// Requested and past changes to the confirmed invoice
const InvoiceChanges = ({ order, isAdmin, ask, onDecideChanges }: Pick<Props, 'order' | 'isAdmin' | 'onDecideChanges'> & { ask: (confirm: Confirm) => void }) => {
  const requested = order.requestedEditDetails && Object.keys(order.requestedEditDetails).length > 0 ? order.requestedEditDetails : null;
  const history = [...(order.editedAmounts || [])].sort((a: any, b: any) => (new Date(b.createdAt) as any) - (new Date(a.createdAt) as any));
  if (!requested && !history.length) return null;
  return (
    <section className="op-panel op-panel--wide">
      <h3 className="op-panel__title">Invoice changes</h3>
      {requested && (
        <div className="op-change">
          <Badge color="primary" text="Waiting for approval from admins" />
          <p className="op-change__meta">{moment(requested.createdAt).format('DD/MM/YYYY hh:mm A')}, new total {requested.amount} $</p>
          <ItemLines items={requested.items} />
          {isAdmin && (
            <div className="op-actions op-actions--start">
              <Button
                variant="contained" size="small" type="button"
                onClick={() => ask({ title: 'Accept the new invoice?', text: `The invoice total becomes ${requested.amount} $ and its items are replaced.`, action: 'Accept', run: () => onDecideChanges('accepted') })}
              >
                Accept new invoice
              </Button>
              <Button
                variant="outlined" color="error" size="small" type="button"
                onClick={() => ask({ title: 'Reject the requested change?', text: 'The invoice stays as it is.', action: 'Reject', danger: true, run: () => onDecideChanges('rejected') })}
              >
                Reject
              </Button>
            </div>
          )}
        </div>
      )}
      {history.map((change: any, index: number) => (
        <div className="op-change" key={change._id || index}>
          <Badge color={CHANGE_STATUS[change.status]?.color || 'danger'} text={CHANGE_STATUS[change.status]?.label || change.status} />
          <p className="op-change__meta">
            {moment(change.createdAt).format('DD/MM/YYYY hh:mm A')}, <s>{change.oldAmount} $</s> to {change.newAmount} $
          </p>
          <ItemLines items={change.items} />
        </div>
      ))}
    </section>
  );
};

const DEBT_STATUS: Record<string, string> = { open: 'Open', overdue: 'Overdue', waitingApproval: 'Waiting approval', closed: 'Closed', lost: 'Lost' };

// Payments of an order: what is owed and paid at the top, then the payments of the purchase
// invoice, the shipping payments and the debts made on it
const OrderPayments = (props: Props) => {
  const { order, isAdmin, payments, wallet, debts } = props;
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [rateFor, setRateFor] = useState<{ payment: any, rate: string, due: number } | null>(null);

  const packages: any[] = order.paymentList || [];
  const returns = props.returns || [];
  const returnsOf = (category: Category) => returns.filter((r) => (r.category || 'invoice') === category);
  const returnedUsd = (category: Category) => returnsOf(category).reduce((sum, r) => sum + Number(r.usd || 0), 0);
  // What was paid, less what was given back to the wallet since
  const paidOnInvoice = paidInUsd(payments, 'invoice');
  const invoicePaid = { ...paidOnInvoice, usd: paidOnInvoice.usd - returnedUsd('invoice') };
  const [returning, setReturning] = useState<Category | null>(null);
  const [cancelingReturn, setCancelingReturn] = useState<any>(null);
  const paidOnShipping = paidInUsd(payments, 'receivedGoods');
  const shippingPaid = { ...paidOnShipping, usd: paidOnShipping.usd - returnedUsd('receivedGoods') };
  // Points paid, in dollars: on the purchase invoice (PUR claim) and on the packages' shipping (SHP claims)
  const invoicePoints = Number(props.pointsPaid?.invoice || 0) / 100;
  const pointsOnPackage = (row: any) => Number(props.pointsPaid?.packages?.[String(row?._id)] || 0) / 100;
  const shippingPoints = packages.reduce((sum, row) => sum + pointsOnPackage(row), 0);
  const invoiceTotal = Number(order.totalInvoice || 0);
  // A package closed after a compensation is billed only the shipping already paid; the rest was
  // cancelled (as in the accounting). Payments are kept per order, so they go to the open packages first.
  const isClosed = (row: any) => !!row?.deliveredPackages?.compensation?.closed;
  const openCharge = packages.filter((row) => !isClosed(row)).reduce((sum, row) => sum + packageCharge(row), 0);
  const closedCharge = packages.filter(isClosed).reduce((sum, row) => sum + packageCharge(row), 0);
  const shippingTotal = openCharge + Math.min(closedCharge, Math.max(0, shippingPaid.usd + shippingPoints - openCharge));
  const cancelledShipping = closedCharge - (shippingTotal - openCharge);
  const writeOffs = props.writeOffs || [];
  const [cancelingWriteOff, setCancelingWriteOff] = useState<any>(null);
  const invoiceWriteOffs = writeOffs.filter((w) => w.kind === 'invoice');
  const shippingWriteOffs = writeOffs.filter((w) => w.kind === 'receivedGoods');
  const invoiceDue = Math.max(0, invoiceTotal - invoicePaid.usd - invoicePoints - invoiceWriteOffs.reduce((sum, w) => sum + Number(w.usd || 0), 0));


  const onOrder = debts.filter((debt) => String(debt.order?._id || debt.order || '') === String(order._id));
  const elsewhere = debts.filter((debt) => !onOrder.includes(debt));
  const otherTotals = totalDebts(elsewhere);
  const locked = order.invoiceConfirmed || order.requestedEditDetails;
  const walletEmpty = wallet.walletUsd <= 0 && wallet.walletLyd <= 0;
  // A shipping-only order has no purchase invoice: its part is hidden (unless an old payment sits on it)
  const invoicePayments = payments.filter((payment) => payment.category === 'invoice');
  const hasInvoice = !!order.isPayment || invoicePayments.length > 0;

  const deletePayment = (payment: any) => setConfirm({
    title: 'Delete this payment?',
    text: payment.paymentType === 'wallet'
      ? <>The payment of <strong>{money(payment.receivedAmount)} {payment.currency}</strong> is removed from the order and the amount goes back to the customer&apos;s wallet.</>
      : <>The cash payment of <strong>{money(payment.receivedAmount)} {payment.currency}</strong> is removed from the order.</>,
    action: 'Delete payment',
    danger: true,
    run: () => props.onDeletePayment(payment),
  });

  // The rate that makes the payment settle what is still due on its part of the order
  const openRate = (payment: any) => {
    // What is due without this payment (a rate written before counts it already)
    const own = Number(payment.rate) > 0 ? Number(payment.receivedAmount) / Number(payment.rate) : 0;
    const due = (payment.category === 'receivedGoods' ? shippingTotal - shippingPaid.usd - shippingPoints : invoiceTotal - invoicePaid.usd - invoicePoints) + own;
    setRateFor({ payment, due, rate: due > 0 ? String(Math.round((Number(payment.receivedAmount) / due) * 10000) / 10000) : '' });
  };
  const rateProps = props.canSetRate && props.onSetRate ? { onSetRate: openRate } : {};

  // The uses of points on the order, listed once (each use's own claim is in `pointsPaid`)
  const pointsLine = (
    <PointsRedemptions orderId={String(order._id)} redemptions={props.redemptions || []} canCancel={!!props.canUsePoints} onChanged={() => props.onPointsChanged?.()} />
  );
  const hasRedemptions = (props.redemptions || []).length > 0;

  // What was received in each currency, less what was given back in it
  const paidTotals = (category: Category) => {
    const { totalUsd, totalLyd, totalEuro } = totalPaid(payments, category);
    const back = (currency: string) => returnsOf(category).filter((r) => (r.currency || 'USD') === currency).reduce((sum, r) => sum + returnedAmount(r), 0);
    const usdNet = totalUsd - back('USD');
    const lydNet = totalLyd - back('LYD');
    const backText = [back('USD') && `${money(back('USD'))} $`, back('LYD') && `${money(back('LYD'))} LYD`].filter(Boolean).join(' + ');
    const received = [totalUsd && `${money(usdNet)} $`, totalLyd && `${money(lydNet)} LYD`, totalEuro && `${money(totalEuro)} EURO`].filter(Boolean).join(' + ');
    return received ? `${received}${backText ? ` (${backText} given back)` : ''}` : '';
  };

  return (
    <div className="op-payments-grid">
      <section className="op-stats op-panel--wide">
        {hasInvoice && <Balance title="Purchase invoice" total={invoiceTotal} paid={invoicePaid.usd} points={invoicePoints} lydWithoutRate={invoicePaid.lydWithoutRate} empty="This order has no invoice total." writeOffs={invoiceWriteOffs} onCancelWriteOff={props.onWriteOffCanceled ? setCancelingWriteOff : undefined} />}
        <Balance title="Shipping" total={shippingTotal} paid={shippingPaid.usd} points={shippingPoints} lydWithoutRate={shippingPaid.lydWithoutRate} writeOffs={shippingWriteOffs} onCancelWriteOff={props.onWriteOffCanceled ? setCancelingWriteOff : undefined}
          empty={closedCharge > 0 ? 'Compensated and closed: nothing left to pay.' : 'No package has a weight and a price yet.'}
          note={cancelledShipping > 0.005 ? `${usd(cancelledShipping)} of unpaid shipping cancelled: the package was compensated and closed.` : undefined} />
        <div className="op-stat">
          <div className="op-stat__head"><span className="op-stat__title">Customer wallet</span></div>
          <strong className="op-stat__value">{usd(wallet.walletUsd)}</strong>
          <span className="op-stat__caption">and {money(wallet.walletLyd)} LYD</span>
          {order.user?._id && <a className="op-stat__link" href={`/user/${order.user._id}`} target="_blank" rel="noreferrer">Open the wallet</a>}
        </div>
        <div className="op-stat">
          <div className="op-stat__head">
            <span className="op-stat__title">Debts on this order</span>
            {onOrder.length > 0 && <Badge text={`${onOrder.length} open`} color="danger" />}
          </div>
          <strong className="op-stat__value">{onOrder.length ? onOrder.map((debt) => `${money(debt.amount)} ${debt.currency}`).join(' + ') : 'None'}</strong>
          <span className="op-stat__line">
            {elsewhere.length ? `${elsewhere.length} other open debt${elsewhere.length === 1 ? '' : 's'} of this customer: ${money(otherTotals.totalLyd)} LYD, ${money(otherTotals.totalUsd)} USD` : 'The customer has no other open debts.'}
          </span>
        </div>
      </section>

      <InvoiceChanges order={order} isAdmin={isAdmin} ask={setConfirm} onDecideChanges={props.onDecideChanges} />

      {hasInvoice && <section className="op-panel">
        <header className="op-panel__head">
          <div>
            <h3 className="op-panel__title">Purchase invoice</h3>
            <p className="op-panel__hint">
              Total <strong>{usd(invoiceTotal)}</strong>
              {paidTotals('invoice') && <>, received {paidTotals('invoice')}</>}
            </p>
          </div>
          <Badge text={order.invoiceConfirmed ? 'Confirmed' : 'Not confirmed'} color={order.invoiceConfirmed ? 'success' : 'warning'} />
        </header>
        <div className="op-actions op-actions--start">
          <Button variant="contained" size="small" type="button" onClick={() => props.onPay('invoice', [], invoiceDue)} disabled={walletEmpty}>Pay from wallet</Button>
          {props.canReturn && invoicePaid.usd > 0.005 && (
            <Button variant="outlined" size="small" type="button" onClick={() => setReturning('invoice')}>Give money back</Button>
          )}
          {isAdmin && (locked ? (
            <Button variant="outlined" size="small" type="button" onClick={props.onRequestEdit}>Request invoice edit</Button>
          ) : (
            <Button
              variant="outlined" size="small" type="button"
              onClick={() => setConfirm({
                title: 'Confirm this invoice?',
                text: <>The invoice is confirmed at <strong>{usd(invoiceTotal)}</strong>. Its items are locked after this; a later change needs an edit request.</>,
                action: 'Confirm invoice',
                run: props.onConfirmInvoice,
              })}
            >
              Confirm invoice
            </Button>
          ))}
          {walletEmpty && <span className="op-muted">The wallet is empty</span>}
        </div>
        {hasRedemptions && pointsLine}
        <PaymentRows rows={invoicePayments} isAdmin={isAdmin} onDelete={deletePayment} onPreviewImages={props.onPreviewImages} {...rateProps}
          returns={returnsOf('invoice')} onCancelReturn={setCancelingReturn} />
      </section>}

      <section className="op-panel">
        <header className="op-panel__head">
          <div>
            <h3 className="op-panel__title">Shipping payments</h3>
            <p className="op-panel__hint">
              Total <strong>{usd(shippingTotal)}</strong>
              {paidTotals('receivedGoods') && <>, received {paidTotals('receivedGoods')}</>}
            </p>
          </div>
        </header>
        {/* Shipping is paid only at delivery, from the delivery screen (owner, 2026-11-21): paid here,
            the delivery asked the full amount again and the customer paid twice. The fees are paid
            on their own below (owner 2026-11-28). */}
        <p className="op-muted">Shipping is paid when the packages are delivered, from the delivery screen. Transport and customs fees are included in the total and paid on their own below.</p>
        {!hasInvoice && hasRedemptions && pointsLine}
        <PaymentRows rows={payments.filter((payment) => payment.category === 'receivedGoods')} isAdmin={isAdmin} onDelete={deletePayment} onPreviewImages={props.onPreviewImages} {...rateProps}
          returns={returnsOf('receivedGoods')} onCancelReturn={setCancelingReturn} />
        {/* Old payments made before delivery can have left extra on the shipping: it can go back */}
        {props.canReturn && shippingPaid.usd > 0.005 && (
          <div className="op-actions op-actions--start">
            <Button variant="outlined" size="small" type="button" onClick={() => setReturning('receivedGoods')}>Give money back</Button>
          </div>
        )}

      </section>

      <PackageFees orderId={String(order._id)} isAdmin={isAdmin} wallet={wallet} refreshKey={`${payments.length}:${order.updatedAt || ''}`}
        onPaid={(message) => props.onReturned?.(message)} />

      <section className="op-panel op-panel--wide">
        <header className="op-panel__head">
          <div>
            <h3 className="op-panel__title">Debts on this order</h3>
            <p className="op-panel__hint">What the customer took on credit for this order and has not paid back.</p>
          </div>
          <Button variant="outlined" size="small" type="button" onClick={props.onAddDebt}>Add debt</Button>
        </header>
        {onOrder.length === 0 && <p className="op-muted">No open debt is linked to this order.</p>}
        <ul className="op-debts">
          {onOrder.map((debt: any) => (
            <li key={debt._id}>
              <strong>{money(debt.amount)} {debt.currency}</strong>
              <Badge text={DEBT_STATUS[debt.status] || debt.status} color={debt.status === 'open' ? 'warning' : 'danger'} />
              {Number(debt.initialAmount) > Number(debt.amount) && <span className="op-muted">of {money(debt.initialAmount)} {debt.currency}, {money(debt.initialAmount - debt.amount)} paid back</span>}
              <span className="op-muted">{moment(debt.createdAt).format('DD/MM/YYYY')}</span>
              {debt.notes && <span className="op-debts__note" dir="auto">{debt.notes}</span>}
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={!!rateFor} onClose={() => setRateFor(null)} fullWidth maxWidth="xs">
        <DialogTitle>{Number(rateFor?.payment?.rate) > 0 ? 'Change the rate of this payment' : 'Rate of this payment'}</DialogTitle>
        {rateFor && (
          <DialogContent>
            <DialogContentText>
              <strong>{money(rateFor.payment.receivedAmount)} {rateFor.payment.currency}</strong>{Number(rateFor.payment.rate) > 0 ? <> are counted at {rateFor.payment.rate}.</> : <> were saved without the rate they were counted at, so the order cannot count them.</>}
              Write the dinars per dollar the customer was charged. The accounting books post the payment again at this rate.
            </DialogContentText>
            <TextField
              className="mt-3" fullWidth autoFocus type="number" label="Rate (LYD per 1 USD)" value={rateFor.rate} inputProps={{ min: 0, step: 'any' }}
              onChange={(event) => setRateFor({ ...rateFor, rate: event.target.value })}
              helperText={Number(rateFor.rate) > 0 ? `Counts as ${usd(Number(rateFor.payment.receivedAmount) / Number(rateFor.rate))}${rateFor.due > 0 ? ` of the ${usd(rateFor.due)} still due` : ''}` : 'Required'}
            />
            {(() => {
              const counts = Number(rateFor.rate) > 0 ? Number(rateFor.payment.receivedAmount) / Number(rateFor.rate) : null;
              const closing = rateFor.due > 0 ? Math.round((Number(rateFor.payment.receivedAmount) / rateFor.due) * 10000) / 10000 : null;
              const gap = counts === null || rateFor.due <= 0 ? 0 : counts - rateFor.due;
              // More than rounding: the customer keeps the difference, or still owes it
              if (gap > 0.05) return <Alert severity="warning" className="mt-2">At this rate the customer paid {usd(gap)} more than is due, and keeps it as a credit. If the dinars closed the invoice, the rate is {closing}: the whole gap is then exchange profit.</Alert>;
              if (gap < -0.05) return <Alert severity="warning" className="mt-2">At this rate {usd(-gap)} stays owed. The rate that closes it exactly is {closing}.</Alert>;
              return rateFor.due > 0 ? <Alert severity="info" className="mt-2">This rate settles exactly what is due. The difference from what the dinars cost is exchange profit or loss.</Alert> : null;
            })()}
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setRateFor(null)}>Back</Button>
          <Button variant="contained" disabled={!(Number(rateFor?.rate) > 0)} onClick={async () => { if (rateFor && await props.onSetRate?.(rateFor.payment, Number(rateFor.rate))) setRateFor(null); }}>Save rate</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!confirm} onClose={() => setConfirm(null)} fullWidth maxWidth="xs">
        <DialogTitle>{confirm?.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>{confirm?.text}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>Back</Button>
          <Button variant="contained" color={confirm?.danger ? 'error' : 'primary'} autoFocus onClick={() => { confirm?.run(); setConfirm(null); }}>{confirm?.action}</Button>
        </DialogActions>
      </Dialog>
      <PaymentReturnDialog orderId={order._id} category={returning || 'invoice'} open={!!returning} onClose={() => setReturning(null)} onDone={(message) => props.onReturned?.(message)} />
      {/* Cancelling a return made by mistake: the wallet gives it back (accounting cancel: a reversing entry) */}
      {cancelingReturn && (
        <CancelDialog open model="AccountingPaymentReturn" id={cancelingReturn._id} title={`إرجاع المبلغ ${cancelingReturn.number} (${cancelingReturn.currency === 'LYD' ? `${money(cancelingReturn.amount)} LYD` : usd(cancelingReturn.usd)})`}
          askConfirm="أؤكد الإلغاء حتى لو صار رصيد محفظة العميل سالباً"
          onClose={() => setCancelingReturn(null)} onDone={() => props.onReturned?.('أُلغي الإرجاع وخُصم المبلغ من المحفظة')} />
      )}
      {/* Cancelling a write-off: the amount is owed again (refused once something was paid after it) */}
      {cancelingWriteOff && (
        <CancelDialog open model="AccountingClaimWriteOff" id={cancelingWriteOff._id} title={`الشطب ${cancelingWriteOff.number} (${usd(cancelingWriteOff.usd)})`}
          onClose={() => setCancelingWriteOff(null)} onDone={() => props.onWriteOffCanceled?.()} />
      )}
    </div>
  );
};

export default OrderPayments;
