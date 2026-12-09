// src/pages/UserInvoices.tsx

import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { Ban, Download, FileText } from 'lucide-react';
import moment from 'moment';
import api from '../../api'; // adjust to your actual path
import { useReactToPrint } from 'react-to-print';
import InvoicePDFPreview from './InvoicePDFPreview';
// @ts-ignore
import './CashflowUser.scss';
// @ts-ignore
import './UserInvoices.scss';
import { User } from '../../models';
import { formatMoney } from './statementUtils';
import { POINTS_PER_USD, invoiceDeliverySummary, invoiceMoney, invoicePoints, packageFeesText, packageRefund } from './invoiceDeliverySummary';

const pointsCount = (usd: number) => Math.round(usd * POINTS_PER_USD).toLocaleString('en-US');

type Invoice = {
  _id: string;
  total: number;
  currency: 'USD' | 'EURO' | 'LYD';
  category: 'invoice' | 'shipment';
  rate: number;
  note?: string;
  createdAt: string;
  list: any[];
  referenceId: number
  // Loyalty points that paid the shipping before the delivery, in dollars (total is the rest)
  pointsUsd?: number;
  amountUSD?: number;
  amountLYD?: number;
  partialDelivery?: boolean;
  settlement?: { paidUSD: number; paidLYD: number; paidEquivalentUSD?: number; remainingUSD: number; writtenOffUSD?: number; paymentStatus: string };
  customer: User
  isCanceled?: boolean;
  canceledAt?: string;
  canceledBy?: { firstName?: string, lastName?: string };
  cancellation?: { refundedUSD?: number, refundedLYD?: number, packages?: any[] };
};

type Props = {
  customerId: string
  onInvoiceCanceled?: () => void
}

const packageIdOf = (pkg: any) => String(pkg.packageId || pkg.trackingNumber || '');
// The packages of an invoice not cancelled yet
const openPackages = (invoice?: Invoice | null) => (invoice?.list || []).filter((pkg: any) => !pkg.canceledAt);

const UserInvoices = ({ customerId, onInvoiceCanceled }: Props) => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [printRequested, setPrintRequested] = useState(false);
  const [invoiceToCancel, setInvoiceToCancel] = useState<Invoice | null>(null);
  const [isCanceling, setIsCanceling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelResult, setCancelResult] = useState<any>(null);
  // The packages to cancel (owner's request 2026-10-04): one shipment among several, or all of them
  const [cancelIds, setCancelIds] = useState<string[]>([]);
  const canCancel = useSelector((state: any) => {
    const roles = state.session.account?.roles;
    return !!(roles?.isAdmin || roles?.isAccountant);
  });
  const componentRef = useRef<HTMLDivElement>(null);

  const openCancel = (invoice: Invoice) => {
    setInvoiceToCancel(invoice);
    setCancelIds(openPackages(invoice).map(packageIdOf));
    setCancelError('');
    setCancelResult(null);
  };

  const closeCancel = () => {
    if (isCanceling) return;
    setInvoiceToCancel(null);
    setCancelResult(null);
  };

  const cancelInvoice = async () => {
    if (!invoiceToCancel) return;
    try {
      setIsCanceling(true);
      setCancelError('');
      const response = await api.post(`invoices/${invoiceToCancel._id}/cancel`, { packageIds: cancelIds });
      setCancelResult(response.data.results);
      fetchInvoices();
      onInvoiceCanceled?.();
    } catch (error: any) {
      console.error('Error cancelling invoice:', error);
      setCancelError(error?.response?.data?.message || 'Could not cancel this invoice. Please try again.');
    }
    setIsCanceling(false);
  };

  useEffect(() => {
    fetchInvoices();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const response = await api.get(`invoices/customer/${customerId}`);
      setInvoices(response.data.results);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching invoices:', error);
      setLoading(false);
    }
  };

  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: selectedInvoice
      ? `Invoice-0${selectedInvoice.referenceId}-${selectedInvoice.customer?.customerId || ''}`
      : 'Invoice',
    pageStyle: '@page { size: A4 portrait; margin: 0; } html, body { margin: 0; }',
  });

  // Print after React has rendered the selected invoice into the hidden container
  useEffect(() => {
    if (!printRequested || !selectedInvoice) return;
    handlePrint?.();
    setPrintRequested(false);
  }, [printRequested, selectedInvoice, handlePrint]);

  const handleDownload = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setPrintRequested(true);
  };

  return (
    <section className="invoices">
      <header className="invoices__header">
        <div>
          <h5 className="invoices__title">Freight invoices</h5>
          <p className="invoices__subtitle">
            {loading ? 'Loading invoices…' : `${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'}, newest first`}
          </p>
        </div>
      </header>

      {loading ? (
        <div className="invoices__grid">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="invoice-card invoice-card--skeleton">
              <span className="skeleton" style={{ width: '45%', height: 18 }} />
              <span className="skeleton" style={{ width: '70%', height: 12 }} />
              <span className="skeleton" style={{ width: '100%', height: 56 }} />
              <span className="skeleton" style={{ width: '100%', height: 64 }} />
            </div>
          ))}
        </div>
      ) : invoices.length === 0 ? (
        <div className="cashflow__empty">
          <FileText size={28} strokeWidth={1.5} />
          <p className="m-0 fw-semibold">No invoices yet</p>
          <p className="m-0">An invoice is created when this customer's packages are delivered from the wallet.</p>
        </div>
      ) : (
        <div className="invoices__grid">
          {invoices.map((invoice, index) => {
            const delivery = invoiceDeliverySummary(invoice);
            const money = invoiceMoney(invoice);
            const partlyCanceled = !invoice.isCanceled && money.hasCancellation;
            // After a partial cancellation the card shows what is left; the cancelled part is listed below
            const paidUSD = partlyCanceled ? money.netUSD : money.paidUSD;
            const paidLYD = partlyCanceled ? money.netLYD : money.paidLYD;
            const hasLYD = money.paidLYD > 0;
            const points = invoicePoints(invoice);
            return (
              <article
                key={invoice._id}
                className={`invoice-card ${invoice.isCanceled ? 'is-canceled' : ''}`}
                style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
              >
                <div className="invoice-card__top">
                  <div>
                    <h6 className="invoice-card__number">
                      Invoice <span>#0{invoice.referenceId}</span>
                    </h6>
                    <p className="invoice-card__meta">
                      {moment(invoice.createdAt).format('DD MMM YYYY, HH:mm')}
                    </p>
                  </div>
                  {invoice.isCanceled && <span className="invoice-canceled-tag">Cancelled</span>}
                  {!invoice.isCanceled && invoice.list.some((pkg: any) => pkg.canceledAt) && <span className="invoice-canceled-tag">Partly cancelled</span>}
                  {invoice.partialDelivery && !invoice.isCanceled && <span className="invoice-card__label" dir="rtl">{Number(invoice.settlement?.remainingUSD) > 0 ? paidUSD || paidLYD ? 'مدفوعة جزئيًا' : 'غير مدفوعة' : Number(invoice.settlement?.writtenOffUSD) > 0 ? `مسددة مع شطب ${invoice.settlement?.writtenOffUSD} USD` : 'مدفوعة بالكامل'}</span>}
                </div>

                <div className="invoice-card__figures">
                  <div className="invoice-card__total">
                    <span className="invoice-card__label">Total</span>
                    <span className="invoice-card__total-value">{formatMoney(partlyCanceled ? money.totalAfter : invoice.total, invoice.currency)}</span>
                    {partlyCanceled && <span className="invoice-card__was">before cancelling {formatMoney(invoice.total, invoice.currency)}</span>}
                  </div>
                  <div>
                    <span className="invoice-card__label">{partlyCanceled ? 'Paid after cancelling' : 'Paid from wallet'}</span>
                    <span className="invoice-card__value">{formatMoney(paidUSD, 'USD')}</span>
                    {hasLYD && <span className="invoice-card__value">{formatMoney(paidLYD, 'LYD')}</span>}
                    {/* On screen only: the printed invoice carries no exchange rate */}
                    {hasLYD && money.rate > 0 && <span className="invoice-card__rate">Rate 1 USD = {money.rate} LYD</span>}
                  </div>
                  {points.usd > 0 && <div>
                    <span className="invoice-card__label">Paid with points</span>
                    <span className="invoice-card__value">{formatMoney(points.usd, 'USD')}</span>
                    <span className="invoice-card__rate">{pointsCount(points.usd)} points</span>
                  </div>}
                  {invoice.partialDelivery && <div dir="rtl"><span className="invoice-card__label">المتبقي للسداد</span><strong className="invoice-card__value">{formatMoney(invoice.settlement?.remainingUSD || 0, 'USD')}</strong></div>}
                </div>

                {partlyCanceled &&
                  <div className="invoice-canceled-note">
                    <ul className="invoice-cancel-lines">
                      {invoice.list.filter((pkg: any) => pkg.canceledAt).map((pkg: any, k: number) => {
                        const back = packageRefund(invoice, pkg);
                        return (
                          <li key={pkg.packageId || k}>
                            <span>Cancelled {pkg.trackingNumber || 'N/A'} ({formatMoney(pkg.cost || 0, invoice.currency)})</span>
                            <span>refunded {[back.USD ? formatMoney(back.USD, 'USD') : '', back.LYD ? formatMoney(back.LYD, 'LYD') : ''].filter(Boolean).join(' + ') || formatMoney(0, 'USD')}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <dl className="invoice-cancel-sum">
                      {money.paidUSD > 0 && <><dt>USD</dt><dd>paid {formatMoney(money.paidUSD, 'USD')} − refunded {formatMoney(money.refundedUSD, 'USD')} = <b>{formatMoney(money.netUSD, 'USD')}</b></dd></>}
                      {money.paidLYD > 0 && <><dt>LYD</dt><dd>paid {formatMoney(money.paidLYD, 'LYD')} − refunded {formatMoney(money.refundedLYD, 'LYD')} = <b>{formatMoney(money.netLYD, 'LYD')}</b></dd></>}
                    </dl>
                  </div>
                }
                {invoice.isCanceled &&
                  <p className="invoice-canceled-note">
                    Cancelled{invoice.canceledAt ? ` on ${moment(invoice.canceledAt).format('DD/MM/YYYY HH:mm')}` : ''}
                    {invoice.canceledBy?.firstName ? ` by ${invoice.canceledBy.firstName} ${invoice.canceledBy.lastName || ''}` : ''}.
                    {' '}Refunded {formatMoney(invoice.cancellation?.refundedUSD || 0, 'USD')} and {formatMoney(invoice.cancellation?.refundedLYD || 0, 'LYD')} to the wallet.
                  </p>
                }

                <div className="invoice-card__packages">
                  <p className="invoice-card__label">
                    {delivery.packages} delivered {delivery.packages === 1 ? 'package' : 'packages'} · {delivery.boxes} boxes
                    {delivery.canceledPackages > 0 && <> · {delivery.canceledPackages} cancelled</>}
                  </p>
                  <ul>
                    {invoice.list.map((pkg: any, pkgIndex: number) => (
                      <li key={pkg.packageId || pkgIndex} style={pkg.canceledAt ? { opacity: 0.55, textDecoration: 'line-through' } : undefined}>
                        <span className="invoice-card__tracking">{pkg.trackingNumber || 'N/A'}{pkg.canceledAt && !invoice.isCanceled ? ' (cancelled)' : ''}</span>
                        <span className="invoice-card__pkg-meta">
                          {pkg?.weight?.total ?? 0} {pkg?.weight?.measureUnit || ''}
                          {pkg.boxesCount && pkg.boxesCount !== '-' ? `, ${pkg.boxesCount} boxes` : ''}
                        </span>
                        <span className="invoice-card__pkg-cost">{formatMoney(pkg.cost || 0, invoice.currency)}</span>
                        {packageFeesText(pkg) && <span className="invoice-card__pkg-fees" dir="rtl">رسوم: {packageFeesText(pkg)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>

                {invoice.note && <p className="invoice-card__note">{invoice.note}</p>}

                <div className="invoice-card__actions">
                  <button type="button" className="invoice-btn" onClick={() => handleDownload(invoice)}>
                    <Download size={15} strokeWidth={2} />
                    Download PDF
                  </button>
                  {canCancel && !invoice.isCanceled &&
                    <button type="button" className="invoice-btn invoice-btn--danger" onClick={() => openCancel(invoice)}>
                      <Ban size={15} strokeWidth={2} />
                      {invoice.list.some((pkg: any) => pkg.canceledAt) ? 'Cancel packages' : 'Cancel invoice'}
                    </button>
                  }
                </div>
              </article>
            );
          })}
        </div>
      )}

        <Dialog open={!!invoiceToCancel} onClose={closeCancel} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontWeight: 600, fontSize: '1.05rem' }}>
            {cancelResult ? (cancelResult.whole ? 'Invoice cancelled' : 'Packages cancelled') : `Cancel invoice #0${invoiceToCancel?.referenceId}`}
          </DialogTitle>
          <DialogContent>
            {!cancelResult ? (
              <>
                <dl className="cashflow-confirm">
                  <dt>Customer paid</dt>
                  <dd>{invoiceToCancel && formatMoney(invoiceMoney(invoiceToCancel).netUSD, 'USD')}, {invoiceToCancel && formatMoney(invoiceMoney(invoiceToCancel).netLYD, 'LYD')}</dd>
                  <dt>To cancel</dt>
                  <dd>{cancelIds.length} of {openPackages(invoiceToCancel).length} packages</dd>
                </dl>
                <p className="cashflow-confirm__hint">Choose the packages to cancel. Only what was paid for them goes back to the wallet:</p>
                <div className="invoice-cancel-pick">
                  {openPackages(invoiceToCancel).map((pkg: any) => {
                    const id = packageIdOf(pkg);
                    return (
                      <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                        <input type="checkbox" checked={cancelIds.includes(id)}
                          onChange={() => setCancelIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))} />
                        <span style={{ flex: 1 }}>{pkg.trackingNumber || 'N/A'}</span>
                        <span>{invoiceToCancel?.partialDelivery ? `${formatMoney(pkg.paidUSD || 0, 'USD')} / ${formatMoney(pkg.paidLYD || 0, 'LYD')}` : formatMoney(pkg.cost || 0, invoiceToCancel?.currency || 'USD')}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="cashflow-confirm__hint">For each package cancelled:</p>
                <ul className="cashflow-confirm__hint invoice-cancel-steps">
                  <li>The wallet payment is cancelled and the amount goes back to the customer's wallet.</li>
                  {invoiceToCancel?.partialDelivery && <li dir="rtl">يُلغى الدين المتبقي للطرود المحددة وتُعاد الدفعات الفعلية، بما فيها الأقساط اللاحقة.</li>}
                  <li>The package goes back to Libya on, Received off.</li>
                  <li>The order goes back to وصلت البضائع, ready for pickup again.</li>
                </ul>
              </>
            ) : (
              <>
                <dl className="cashflow-confirm">
                  <dt>Refunded USD</dt>
                  <dd className="is-in">{formatMoney(cancelResult.refundedUSD || 0, 'USD')}</dd>
                  <dt>Refunded LYD</dt>
                  <dd className="is-in">{formatMoney(cancelResult.refundedLYD || 0, 'LYD')}</dd>
                </dl>
                {cancelResult.packages?.some((pkg: any) => (!invoiceToCancel?.partialDelivery && !pkg.refunds?.length) || !pkg.statusUpdated) &&
                  <p className="cashflow-confirm__error">
                    Check these tracking numbers by hand:{' '}
                    {cancelResult.packages
                      .filter((pkg: any) => (!invoiceToCancel?.partialDelivery && !pkg.refunds?.length) || !pkg.statusUpdated)
                      .map((pkg: any) => `${pkg.trackingNumber || 'N/A'} (${!pkg.refunds?.length ? 'no wallet payment found' : 'package not found in order'})`)
                      .join(', ')}
                  </p>
                }
              </>
            )}
            {cancelError && <p className="cashflow-confirm__error" role="alert">{cancelError}</p>}
          </DialogContent>
          <DialogActions>
            {cancelResult ? (
              <Button onClick={closeCancel}>Done</Button>
            ) : (
              <>
                <Button disabled={isCanceling} onClick={closeCancel}>Keep invoice</Button>
                <Button disabled={isCanceling || !cancelIds.length} color="error" variant="contained" disableElevation onClick={cancelInvoice}>
                  {isCanceling ? 'Cancelling…' : cancelIds.length === openPackages(invoiceToCancel).length ? 'Cancel the whole invoice' : `Cancel ${cancelIds.length} ${cancelIds.length === 1 ? 'package' : 'packages'}`}
                </Button>
              </>
            )}
          </DialogActions>
        </Dialog>

      {/* Hidden render for PDF preview */}
      <div style={{ display: 'none' }}>
        {selectedInvoice && (
          <div ref={componentRef}>
            <InvoicePDFPreview invoice={selectedInvoice} />
          </div>
        )}
      </div>
    </section>
  );
};

export default UserInvoices;
