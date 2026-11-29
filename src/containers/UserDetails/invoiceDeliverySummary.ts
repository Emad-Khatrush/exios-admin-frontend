// Cancelled rows remain on the invoice for its audit history, but no longer
// represent goods delivered to the customer.
export const invoiceDeliverySummary = (invoice: { isCanceled?: boolean; list?: any[] }) => {
  const rows = invoice.list || [];
  const delivered = invoice.isCanceled ? [] : rows.filter(row => !row.canceledAt);
  const boxes = delivered.reduce((sum, row) => {
    const count = Number(row.boxesCount);
    return sum + (Number.isFinite(count) && count > 0 ? count : 0);
  }, 0);
  return { packages: delivered.length, boxes, canceledPackages: rows.length - delivered.length };
};

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

type MoneyInvoice = {
  total: number;
  rate?: number;
  amountUSD?: number;
  amountLYD?: number;
  partialDelivery?: boolean;
  isCanceled?: boolean;
  list?: any[];
  settlement?: { paidUSD?: number; paidLYD?: number; paidEquivalentUSD?: number };
  cancellation?: { refundedUSD?: number; refundedLYD?: number; packages?: any[] };
};

// What came back to the wallet for one cancelled package: saved on the row since cancelling by
// package, else in the invoice's cancellation list by tracking number
export const packageRefund = (invoice: MoneyInvoice, pkg: any) => {
  const refunds = Array.isArray(pkg?.refunds) ? pkg.refunds
    : ((invoice.cancellation?.packages || []).find((p: any) => p.trackingNumber && p.trackingNumber === pkg?.trackingNumber)?.refunds || []);
  const sum = (currency: string) => round2(refunds.filter((r: any) => r.currency === currency).reduce((s: number, r: any) => s + Number(r.amount || 0), 0));
  return { USD: sum('USD'), LYD: sum('LYD') };
};

// The money of a delivery invoice before and after its cancelled packages.
// A wallet invoice keeps what was first paid in amountUSD/amountLYD, so the refunds are taken
// off. On credit (partial) delivery the refunded payments are deleted and the settlement is
// already what is left, so the refunds are added back to show what was first paid.
export const invoiceMoney = (invoice: MoneyInvoice) => {
  const rows = invoice.list || [];
  const canceledRows = rows.filter(row => row.canceledAt || invoice.isCanceled);
  const refundedUSD = round2(invoice.cancellation?.refundedUSD || 0);
  const refundedLYD = round2(invoice.cancellation?.refundedLYD || 0);
  const partial = !!invoice.partialDelivery;
  const netUSD = partial ? round2(invoice.settlement?.paidUSD || 0) : round2(Math.max(0, (invoice.amountUSD || 0) - refundedUSD));
  const netLYD = partial ? round2(invoice.settlement?.paidLYD || 0) : round2(Math.max(0, (invoice.amountLYD || 0) - refundedLYD));
  const paidUSD = partial ? round2(netUSD + refundedUSD) : round2(invoice.amountUSD || 0);
  const paidLYD = partial ? round2(netLYD + refundedLYD) : round2(invoice.amountLYD || 0);
  const canceledTotal = round2(canceledRows.reduce((s, row) => s + Number(row.cost || 0), 0));
  // Dinars for one dollar: the rate of the delivery, or what the credit payments came to
  const equivalentLYDinUSD = round2((invoice.settlement?.paidEquivalentUSD || 0) - (invoice.settlement?.paidUSD || 0));
  const rate = Number(invoice.rate) > 0 ? Number(invoice.rate)
    : partial && netLYD > 0 && equivalentLYDinUSD > 0 ? Math.round((netLYD / equivalentLYDinUSD) * 10000) / 10000 : 0;
  return {
    paidUSD, paidLYD, refundedUSD, refundedLYD, netUSD, netLYD, rate,
    hasCancellation: canceledRows.length > 0,
    canceledTotal,
    totalAfter: round2(Math.max(0, Number(invoice.total || 0) - canceledTotal)),
  };
};

// Loyalty points (100 points = $1) that paid the shipping of a delivery invoice's packages before
// it: the invoice total is what was left after them. Counted on the packages still delivered (a
// cancelled package keeps its points on the package, not on this invoice); a whole cancelled
// invoice shows what it carried. `before` is the shipping before the points.
export const POINTS_PER_USD = 100;
export const invoicePoints = (invoice: MoneyInvoice & { pointsUsd?: number }) => {
  const rows = invoice.list || [];
  const kept = invoice.isCanceled ? rows : rows.filter(row => !row.canceledAt);
  const fromRows = rows.some(row => Number(row?.pointsUsd) > 0);
  const usd = round2(fromRows
    ? kept.reduce((s, row) => s + Math.max(Number(row?.pointsUsd) || 0, 0), 0)
    : (kept.length === rows.length ? Math.max(Number(invoice.pointsUsd) || 0, 0) : 0));
  const money = invoiceMoney(invoice);
  const total = !invoice.isCanceled && money.hasCancellation ? money.totalAfter : Number(invoice.total || 0);
  return { usd, points: Math.round(usd * POINTS_PER_USD), before: round2(total + usd), after: round2(total) };
};

// The fees a package paid with its delivery (transport to another office, customs clearance), apart
// from its shipping. A dollar fee, or a dinar fee paid in dollars, is inside the row's cost; a dinar
// fee paid from the dinar wallet is not (it is in the invoice's amountLYD). `shipping` is before
// the loyalty points, as the Cost column shows it. Older rows without the fee's dollar value find it
// from weight × price.
const FEE_LABELS: [string, string][] = [['domesticFee', 'نقل داخلي / Transport'], ['customsFee', 'تخليص جمركي / Customs']];
export type PackageFee = { field: string; label: string; amount: number; currency: string; paidUSD?: number };
export const packageFees = (row: any) => {
  const before = round2(Number(row?.cost || 0) + Math.max(Number(row?.pointsUsd) || 0, 0));
  const present = FEE_LABELS.filter(([field]) => Number(row?.[field]?.amount) > 0);
  const inCost = (f: any) => f.currency !== 'LYD' || f.paidIn === 'USD';
  // The dollars a fee inside the cost took, when known
  const savedUsd = (f: any) => (f.currency !== 'LYD' ? Number(f.amount) : Number(f.usd) > 0 ? Number(f.usd) : undefined);
  const known = present.map(([field]) => row[field]).filter((f) => inCost(f) && savedUsd(f) !== undefined)
    .reduce((s, f) => s + Number(savedUsd(f)), 0);
  // A dinar fee paid in dollars without its saved dollar value: what the cost has above the shipping
  const weightPrice = round2(Number(row?.weight?.total || 0) * Number(row?.exiosPrice || 0));
  const derived = Number(row?.exiosPrice) > 0 ? Math.max(0, round2(before - weightPrice - known)) : 0;
  let feesUSD = 0;
  let feesLYD = 0;
  const fees: PackageFee[] = present.map(([field, label]) => {
    const f = row[field];
    const currency = f.currency === 'LYD' ? 'LYD' : 'USD';
    const item: PackageFee = { field, label, amount: Number(f.amount), currency };
    if (currency === 'USD') feesUSD += Number(f.amount);
    else if (f.paidIn === 'USD') {
      item.paidUSD = round2(savedUsd(f) ?? derived);
      feesUSD += item.paidUSD;
    } else feesLYD += Number(f.amount);
    return item;
  });
  feesUSD = round2(feesUSD);
  return { shipping: round2(before - feesUSD), feesUSD, feesLYD: round2(feesLYD), fees };
};

// The fees of a delivery invoice's packages still delivered (all of them on a cancelled invoice)
export const invoiceFees = (invoice: { isCanceled?: boolean; list?: any[] }) => {
  const rows = invoice.list || [];
  const kept = invoice.isCanceled ? rows : rows.filter(row => !row.canceledAt);
  const sums = kept.map(packageFees).reduce((s, p) => ({ shipping: s.shipping + p.shipping, feesUSD: s.feesUSD + p.feesUSD, feesLYD: s.feesLYD + p.feesLYD }), { shipping: 0, feesUSD: 0, feesLYD: 0 });
  return { shipping: round2(sums.shipping), feesUSD: round2(sums.feesUSD), feesLYD: round2(sums.feesLYD), hasFees: kept.some(row => packageFees(row).fees.length > 0) };
};

// The fees of one invoice line in one short text, e.g. "Includes تخليص جمركي / Customs 5 USD"
export const packageFeesText = (row: any) => packageFees(row).fees
  .map((fee) => `${fee.label} ${round2(fee.amount)} ${fee.currency}${fee.paidUSD !== undefined ? ` (${fee.paidUSD} USD)` : ''}`)
  .join(' · ');
