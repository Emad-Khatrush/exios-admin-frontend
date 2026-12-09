// src/components/InvoicePDFPreview.tsx

import { forwardRef, Fragment } from 'react';
import moment from 'moment';
import { User } from '../../models';
import { POINTS_PER_USD, invoiceDeliverySummary, invoiceFees, invoiceMoney, invoicePoints, packageFees, packageRefund } from './invoiceDeliverySummary';
// @ts-ignore
import './InvoicePDFPreview.scss';

type Invoice = {
  _id: string;
  total: number;
  currency: 'USD' | 'EURO' | 'LYD';
  category: 'invoice' | 'shipment';
  rate: number;
  list: any[];
  // Loyalty points that paid the shipping before the delivery, in dollars (total is the rest)
  pointsUsd?: number;
  note?: string;
  createdAt: string;
  referenceId: number;
  amountUSD?: number;
  amountLYD?: number;
  partialDelivery?: boolean;
  settlement?: { paidUSD: number; paidLYD: number; paidEquivalentUSD?: number; remainingUSD: number; paymentStatus: string };
  customer: User
  isCanceled?: boolean;
  cancellation?: { refundedUSD?: number; refundedLYD?: number; packages?: any[] };
};

type Props = {
  invoice: Invoice;
};

const money = (value: number) =>
  Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });


const InvoicePDFPreview = forwardRef<HTMLDivElement, Props>(({ invoice }, ref) => {
  const list = invoice.list || [];
  // The printed invoice shows what is left after cancelled packages, and never the exchange rate
  const sums = invoiceMoney(invoice);
  const partlyCanceled = !invoice.isCanceled && sums.hasCancellation;
  const paidUSD = partlyCanceled ? sums.netUSD : sums.paidUSD;
  const paidLYD = partlyCanceled ? sums.netLYD : sums.paidLYD;
  const refundText = (item: any) => {
    const back = packageRefund(invoice, item);
    return [back.USD ? `${money(back.USD)} USD` : '', back.LYD ? `${money(back.LYD)} LYD` : ''].filter(Boolean).join(' + ') || '0.00 USD';
  };
  const fullName = `${invoice.customer?.firstName || ''} ${invoice.customer?.lastName || ''}`.trim();
  const delivery = invoiceDeliverySummary(invoice);
  const points = invoicePoints(invoice);
  // The transport and customs fees paid with the delivery, shown apart from the shipping
  const fees = invoiceFees(invoice);
  const pointsCount = (usd: number) => Math.round(usd * POINTS_PER_USD).toLocaleString('en-US');

  return (
    <div ref={ref} className={`invoice-doc ${invoice.isCanceled ? 'is-canceled' : ''}`}>
      {invoice.isCanceled && <div className="invoice-doc__stamp" aria-hidden>CANCELLED · ملغاة</div>}

      <header className="invoice-doc__head">
        <div className="invoice-doc__brand">
          <img src="/images/exios-logo.png" alt="Exios Company Logo" />
          <div>
            <p className="invoice-doc__company">Exios Shipping</p>
            <p className="invoice-doc__company-ar" dir="rtl">شركة إكسيوس للشحن</p>
            <p className="invoice-doc__muted">Tripoli, Bab Bin Ghashir</p>
            <p className="invoice-doc__muted">0912068211 - 0919734019</p>
          </div>
        </div>

        <div className="invoice-doc__title-block">
          <h1 className="invoice-doc__title">Freight Invoice</h1>
          <p className="invoice-doc__title-ar" dir="rtl">فاتورة شحن</p>
          <dl className="invoice-doc__meta">
            <div><dt>Invoice no.</dt><dd className="invoice-doc__mono">#0{invoice.referenceId}</dd></div>
            <div><dt>Date</dt><dd>{moment(invoice.createdAt).format('DD/MM/YYYY')}</dd></div>
          </dl>
        </div>
      </header>

      <section className="invoice-doc__parties">
        <div>
          <p className="invoice-doc__label">Billed to</p>
          <p className="invoice-doc__strong">{fullName || '-'}</p>
          <p className="invoice-doc__muted">Client code <span className="invoice-doc__mono">{invoice.customer?.customerId || '-'}</span></p>
        </div>
        <div>
          <p className="invoice-doc__label">{partlyCanceled ? 'Paid after cancelling' : 'Paid from wallet'}</p>
          <p className="invoice-doc__strong">
            {money(paidUSD)} USD
            {paidLYD > 0 && <span className="invoice-doc__plus"> + {money(paidLYD)} LYD</span>}
          </p>
        </div>
      </section>

      {list.length > 0 ? (
        <table className="invoice-doc__table">
          <thead>
            <tr>
              <th>#</th>
              <th>Order</th>
              <th>Tracking number</th>
              <th className="is-num">Weight / size</th>
              <th className="is-num">Boxes</th>
              <th className="is-num">Cost</th>
            </tr>
          </thead>
          <tbody>
            {list.map((item: any, index: number) => {
              const struck = item.canceledAt && !invoice.isCanceled ? { textDecoration: 'line-through', opacity: 0.55 } : undefined;
              const fees = packageFees(item).fees;
              return (<Fragment key={item.packageId || index}>
              <tr className={fees.length ? 'has-fees' : undefined} style={struck}>
                <td className="invoice-doc__muted">{index + 1}</td>
                <td className="invoice-doc__mono">{item.orderId || '-'}</td>
                <td className="invoice-doc__mono">
                  {item.trackingNumber || 'N/A'}{item.canceledAt && !invoice.isCanceled ? ' · ملغى' : ''}
                  {item.canceledAt && !invoice.isCanceled && <div style={{ textDecoration: 'none', fontSize: '0.85em' }}>Refunded / مسترجع: {refundText(item)}</div>}
                </td>
                <td className="is-num">{item.weight?.total ?? '-'} {item.weight?.measureUnit || ''}</td>
                <td className="is-num">{item.boxesCount || '-'}</td>
                <td className="is-num invoice-doc__strong">
                  {money(packageFees(item).shipping)} {invoice.currency}
                </td>
              </tr>
              {/* The fees on their own row under the package: inside the Cost column they widened the
                  table past the page (2026-12-09) */}
              {fees.length > 0 && (
                <tr className="invoice-doc__fee-row" style={struck}>
                  <td />
                  <td colSpan={5}>
                    {fees.map((fee) => (
                      <div key={fee.field} className="invoice-doc__fee">
                        + <bdi>{fee.label}</bdi>: {money(fee.amount)} {fee.currency}{fee.paidUSD !== undefined ? ` (${money(fee.paidUSD)} USD)` : ''}
                      </div>
                    ))}
                  </td>
                </tr>
              )}
              </Fragment>);
            })}
          </tbody>
        </table>
      ) : (
        <p className="invoice-doc__muted">No packages listed.</p>
      )}

      <section className="invoice-doc__summary">
        <div className="invoice-doc__notes">
          {invoice.note &&
            <>
              <p className="invoice-doc__label">Note</p>
              <p>{invoice.note}</p>
            </>
          }
        </div>
        <dl className="invoice-doc__totals">
          <div><dt>Delivered packages</dt><dd>{delivery.packages}</dd></div>
          <div><dt>Delivered boxes</dt><dd>{delivery.boxes}</dd></div>
          {delivery.canceledPackages > 0 && <div><dt>Cancelled packages</dt><dd>{delivery.canceledPackages}</dd></div>}
          {partlyCanceled && <div><dt>Total before cancelling</dt><dd>{money(invoice.total)} {invoice.currency}</dd></div>}
          {partlyCanceled && <div><dt>Cancelled</dt><dd>− {money(sums.canceledTotal)} {invoice.currency}</dd></div>}
          {partlyCanceled && sums.paidUSD > 0 && <div><dt>Refunded USD</dt><dd>{money(sums.refundedUSD)} USD</dd></div>}
          {partlyCanceled && sums.paidLYD > 0 && <div><dt>Refunded LYD</dt><dd>{money(sums.refundedLYD)} LYD</dd></div>}
          {fees.hasFees && <div><dt>Shipping / الشحن</dt><dd>{money(fees.shipping)} {invoice.currency}</dd></div>}
          {fees.feesUSD > 0 && <div><dt>Fees / الرسوم</dt><dd>{money(fees.feesUSD)} {invoice.currency}</dd></div>}
          {points.usd > 0 && <div><dt>Subtotal</dt><dd>{money(points.before)} {invoice.currency}</dd></div>}
          {points.usd > 0 && <div><dt>Points ({pointsCount(points.usd)})</dt><dd>− {money(points.usd)} {invoice.currency}</dd></div>}
          <div className="is-total"><dt>Total</dt><dd>{money(partlyCanceled ? sums.totalAfter : invoice.total)} {invoice.currency}</dd></div>
          {fees.feesLYD > 0 && <div className="is-total"><dt>Fees in LYD / رسوم بالدينار</dt><dd>{money(fees.feesLYD)} LYD</dd></div>}
          {partlyCanceled && <div className="is-total"><dt>Paid / المدفوع</dt><dd>{[paidUSD > 0 || !paidLYD ? `${money(paidUSD)} USD` : '', paidLYD > 0 ? `${money(paidLYD)} LYD` : ''].filter(Boolean).join(' + ')}</dd></div>}
          {invoice.partialDelivery && <div className="is-total"><dt>Remaining / المتبقي</dt><dd>{money(invoice.settlement?.remainingUSD || 0)} USD</dd></div>}
        </dl>
      </section>

      <section className="invoice-doc__sign" dir="rtl">
        <p className="invoice-doc__terms">
          بتوقيعكم على هذه الفاتورة، فإنكم تقرّون بالاطلاع والموافقة على شروط وسياسات الشركة، وتؤكدون استلام البضائع بحالة سليمة وخالية من أي تلف، ولا يحق المطالبة بأي تعويض لاحق.
        </p>
        <div className="invoice-doc__signature">
          <span>اسم المستلم والتوقيع</span>
        </div>
      </section>

      <footer className="invoice-doc__foot">
        <span>Generated {moment().format('DD/MM/YYYY HH:mm')}</span>
        <span>www.exioslibya.com</span>
      </footer>
    </div>
  );
});

export default InvoicePDFPreview;
