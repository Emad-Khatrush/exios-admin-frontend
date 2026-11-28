import { useEffect, useState, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import axios, { CancelTokenSource } from 'axios';
// The stylesheet is bundled by the frontend build, but TypeScript has no
// ambient declaration for side-effect SCSS imports in this project.
// @ts-ignore -- intentional side-effect stylesheet import
import './UserOrders.scss';
import api, { base } from '../../api';
import { Invoice, Package } from '../../models';
import {
  Dialog,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Backdrop,
  CircularProgress,
  LinearProgress,
  Snackbar,
  Alert,
  AvatarGroup,
  Avatar,
} from '@mui/material';
import { Boxes, ChevronDown, CircleCheck, MapPin, Package as PackageIcon, PackageOpen, Plane, TriangleAlert, Wallet } from 'lucide-react';
import FileViewer from '../../components/FileViewer/FileViewer';
import FlightPdfButton from '../Inventory/FlightPdfButton';
import { convertGoogleStorageUrl } from '../../utils/methods';
import { usePackageSettings } from '../../utils/usePackageSettings';
import { useStaffAccess } from '../../utils/useStaffAccess';
import { isEarlierDay, operationMoment, todayDay } from '../../utils/operationDay';
import PaymentPoints, { pointsOf, remainingAfter, usePointsQuote } from '../Loyalty/PaymentPoints';

// Paying up to this many USD short of (or over) the total is accepted to absorb rounding.
const PAYMENT_TOLERANCE_USD = 2;

type SelectedPackage = {
  id: string;
  cost: number;
  trackingNumber: string;
  weight: number;
  measureUnit: string;
  exiosPrice: number;
  locationPlace?: string;
  boxesCount?: string | number;
  orderId?: string;
  images?: any;
  // The fees in dinars (transport to another office, customs clearance), paid from the dinar wallet
  feeAmount?: number;
  feeCurrency?: string;
  feeLydAmounts?: number[];
  // The fees set in dollars, inside cost (taken out when the fees are left for later)
  feeUsd?: number;
  // Each fee, to list it in the dialog (not sent)
  fees?: { label: string, amount: number, currency: string }[];
  // What loyalty points already paid on the shipping (cost is what is left)
  pointsUsd?: number;
};

type PaymentInput = { amountUSD: string; amountLYD: string };

// The delivery dialog, one decision at a time: the fees (only when there are some), the shipping,
// then a last look at what leaves each wallet
type StepName = 'fees' | 'shipping' | 'review';
const STEP_LABELS: Record<StepName, string> = { fees: 'الرسوم', shipping: 'دفع الشحن', review: 'المراجعة' };

const emptyPayment: PaymentInput = { amountUSD: '', amountLYD: '' };

const toNumber = (value: string | number | undefined) => {
  const parsed = parseFloat(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

// Same rounding as calculateRate on the server (4 decimals)
const calculateRate = (amountLYD: number, remainingUSD: number) => Math.round((amountLYD / remainingUSD) * 10000) / 10000;

const formatMoney = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The fees a package can carry beside its shipping: transport to another office, customs clearance
const feesOf = (pkg: any) => ['domesticFee', 'customsFee'].map((field) => pkg?.deliveredPackages?.[field]).filter((fee) => Number(fee?.amount) > 0);

// What loyalty points already paid on a package's shipping (sent by the server with the packages)
const pointsUsdOf = (pkg: any) => Math.max(Number(pkg?.pointsUsd) || 0, 0);

// The shipping in dollars, less what points already paid on it (never below zero), plus the fees set
// in dollars. A fee in dinars stays in dinars: paid from the dinar wallet on its own, or converted
// at today's rate (spec v8). The server takes the same figure.
const getPackageCost = (pkg: Package): number => {
  const weight = pkg?.deliveredPackages?.weight?.total || 0;
  const price = pkg?.deliveredPackages?.exiosPrice || 0;
  const shipping = Number((weight * price).toFixed(2));
  const feeUsd = feesOf(pkg).filter((fee) => fee.currency === 'USD').reduce((sum, fee) => sum + Number(fee.amount), 0);
  return Number((shipping - Math.min(pointsUsdOf(pkg), shipping) + feeUsd).toFixed(2));
};

const lydFeesOf = (pkg: any) => feesOf(pkg).filter((fee) => fee.currency === 'LYD').reduce((sum, fee) => sum + Number(fee.amount), 0);

const toSelectedPackage = (pkg: any, orderId: string): SelectedPackage => ({
  id: pkg._id,
  cost: getPackageCost(pkg),
  trackingNumber: pkg?.deliveredPackages?.trackingNumber || '',
  weight: pkg?.deliveredPackages?.weight?.total || 0,
  measureUnit: pkg?.deliveredPackages?.weight?.measureUnit || '',
  exiosPrice: pkg?.deliveredPackages?.exiosPrice || 0,
  locationPlace: pkg?.deliveredPackages?.locationPlace || '',
  boxesCount: pkg?.deliveredPackages?.boxesCount || '',
  images: pkg?.images || [],
  orderId,
  feeAmount: lydFeesOf(pkg),
  feeCurrency: lydFeesOf(pkg) > 0 ? 'LYD' : undefined,
  feeLydAmounts: feesOf(pkg).filter(fee => fee.currency === 'LYD').map(fee => Number(fee.amount)),
  feeUsd: feesOf(pkg).filter((fee) => fee.currency === 'USD').reduce((sum, fee) => sum + Number(fee.amount), 0),
  fees: [['domesticFee', 'نقل داخلي'], ['customsFee', 'تخليص جمركي']]
    .filter(([field]) => Number(pkg?.deliveredPackages?.[field]?.amount) > 0)
    .map(([field, label]) => ({ label, amount: Number(pkg.deliveredPackages[field].amount), currency: pkg.deliveredPackages[field].currency === 'USD' ? 'USD' : 'LYD' })),
  pointsUsd: pointsUsdOf(pkg) || undefined,
});

// Received packages were already delivered (and paid for), so they can never be selected again;
// a package closed after a compensation is never handed over
const isSelectable = (pkg: any) => !pkg?.status?.received && !pkg?.deliveredPackages?.compensation?.closed;

const tabs = [
  { value: 'active', label: 'Active', tabType: 'active' },
  { value: 'readyToDeliver', label: 'Ready to deliver', tabType: 'readyForPickup' },
  { value: 'finished', label: 'Finished', tabType: 'finished' },
];

const CustomerOrders = ({ customerId, balances, onDelivered }: any) => {
  const [orders, setOrders] = useState<Invoice[]>([]);
  const [selectedPackages, setSelectedPackages] = useState<SelectedPackage[]>([]);
  const [filter, setFilter] = useState<string>('active');
  const [openDialog, setOpenDialog] = useState<boolean>(false);
  const [isOrdersLoading, setIsOrdersLoading] = useState<boolean>(false);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [isError, setIsError] = useState<boolean>(false);
  const [resMessage, setResMessage] = useState<string>();
  const [payment, setPayment] = useState<PaymentInput>(emptyPayment);
  const [allowPartial, setAllowPartial] = useState(false);
  const [partialRate, setPartialRate] = useState('');
  // «التسليم مع دين متبقٍ» in Settings > Permissions. Staff nobody has configured yet keep what their
  // role gave them: admins and accountants.
  const isAdminOrAccountant = useSelector((state: any) => !!(state.session.account?.roles?.isAdmin || state.session.account?.roles?.isAccountant));
  const staff = useStaffAccess();
  const canCredit = staff.configured ? staff.can('delivery_on_credit') : isAdminOrAccountant;
  // The delivery's day: today, or an earlier day an admin picks (the deduction is dated with it)
  const isAdmin = useSelector((state: any) => !!state.session.account?.roles?.isAdmin);
  const [deliveryDay, setDeliveryDay] = useState(todayDay);
  const deliveredAt = isEarlierDay(deliveryDay) ? { deliveredAt: operationMoment(deliveryDay) } : {};
  const [previewImages, setPreviewImages] = useState<any>();
  // Fees in dinars (transport, customs clearance): paid from the dinar wallet on their own, or converted to dollars
  // The fees of the selected packages (transport, customs; owner 2026-11-28): paid now from the dinar
  // wallet as they are, now from the dollar wallet at the rate the staff types, or left for later
  // (the package goes with its shipping only and the fees stay owed on the order)
  const [feeChoice, setFeeChoice] = useState<'lyd' | 'usd' | 'later'>('lyd');
  const { rate: todayRate } = usePackageSettings();
  const [feeRateInput, setFeeRateInput] = useState('');
  const feeRate = Number(feeRateInput) > 0 ? Number(feeRateInput) : Number(todayRate) || 0;
  // A credit delivery pays the dinar fees in dollars only
  const choice = allowPartial && feeChoice === 'lyd' ? 'usd' : feeChoice;
  const payFees = choice !== 'later';
  const effectiveFeeMode = choice === 'usd' ? 'usd' : 'separate';
  // The steps of the dialog: the fees (when there are any), the shipping, then a last look
  const [step, setStep] = useState(0);
  // Paying with points at delivery: the server allows the loyalty, delivery or payments permission;
  // staff nobody has configured yet keep what their role gives them (this page is staff only)
  const staffAccess = useStaffAccess();
  const canUsePoints = staffAccess.configured ? staffAccess.can('loyalty', 'delivery', 'invoices_payments') : true;

  // A delivery in batches (see runDelivery): its progress, and one left unfinished to resume
  const [progress, setProgress] = useState<{ done: number, total: number } | null>(null);
  const [openDelivery, setOpenDelivery] = useState<any>(null);

  const [ordersError, setOrdersError] = useState<string | null>(null);
  const ordersRequest = useRef<CancelTokenSource | null>(null);
  const latestRequestId = useRef(0);

  const walletUsd = toNumber(balances?.walletUsd);
  const walletLyd = toNumber(balances?.walletLyd);

  const fetchOrders = async (tabType: string): Promise<any[] | undefined> => {
    const requestId = ++latestRequestId.current;
    ordersRequest.current?.cancel();
    const source = axios.CancelToken.source();
    ordersRequest.current = source;

    try {
      setIsOrdersLoading(true);
      setOrdersError(null);
      setOrders([]);
      const res = await base.axios.get(`user/${customerId}/packages`, {
        params: { tabType },
        cancelToken: source.token,
      });
      // Ignore responses from a tab switch that's since been superseded by a newer one.
      if (requestId !== latestRequestId.current) return;
      setOrders(res.data.results || []);
      return res.data.results || [];
    } catch (err: any) {
      if (requestId !== latestRequestId.current) return;
      if (axios.isCancel(err)) return;
      setOrdersError(err?.response?.status === 503
        ? 'The server could not load the packages in time. Please try again.'
        : 'Could not load packages. Please try again.');
      console.error(err);
    } finally {
      if (requestId === latestRequestId.current) setIsOrdersLoading(false);
    }
  };

  useEffect(() => {
    const invalidateRequests = () => {
      ++latestRequestId.current;
      ordersRequest.current?.cancel();
    };
    setFilter('active');
    setSelectedPackages([]);
    fetchOrders('active');
    loadOpenDelivery();
    return () => invalidateRequests();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const handleFilterChange = (newFilter: string) => {
    setFilter(newFilter);
    setSelectedPackages([]);

    const tabType = tabs.find(tab => tab.value === newFilter)?.tabType || 'active';
    fetchOrders(tabType);
  };

  // Each flight's packages open on demand (owner's request 2026-10-04): closed by default, so a
  // customer with many flights is easy to read; selecting a flight works while it is closed
  const [openFlights, setOpenFlights] = useState<Set<string>>(new Set());
  const toggleFlight = (id: string) => setOpenFlights((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const groupedFlights = useMemo(() => {
    const map = new Map();

    orders.forEach((order: any) => {
      (order.paymentList || []).forEach((pkg: any) => {
        const flightId = pkg.flight?._id || 'unassigned';

        if (!map.has(flightId)) {
          map.set(flightId, {
            id: flightId,
            flight: pkg.flight || null,
            packages: [],
          });
        }

        map.get(flightId).packages.push({
          ...pkg,
          orderId: order.orderId,
          orderMongoId: order._id,
        });
      });
    });

    return Array.from(map.values());
  }, [orders]);

  const selectablePackages = useMemo(
    () => groupedFlights.flatMap((group: any) => group.packages.filter(isSelectable)),
    [groupedFlights]
  );

  const isPackageSelected = (id: string) => selectedPackages.some((p) => p.id === id);

  const allSelected = selectablePackages.length > 0 && selectablePackages.every((pkg: any) => isPackageSelected(pkg._id));

  const addPackages = (packages: any[]) => {
    setSelectedPackages(prev => [
      ...prev,
      ...packages
        .filter(pkg => !prev.some(p => p.id === pkg._id))
        .map(pkg => toSelectedPackage(pkg, pkg.orderId)),
    ]);
  };

  const removePackages = (packages: any[]) => {
    const ids = packages.map(pkg => pkg._id);
    setSelectedPackages(prev => prev.filter(p => !ids.includes(p.id)));
  };

  const handlePackageSelect = (pkg: any) => {
    isPackageSelected(pkg._id) ? removePackages([pkg]) : addPackages([pkg]);
  };

  const handleSelectAll = () => {
    allSelected ? removePackages(selectablePackages) : addPackages(selectablePackages);
  };

  const isFlightSelected = (group: any) => {
    const selectable = group.packages.filter(isSelectable);
    return selectable.length > 0 && selectable.every((pkg: any) => isPackageSelected(pkg._id));
  };

  const handleFlightSelect = (group: any) => {
    const selectable = group.packages.filter(isSelectable);
    isFlightSelected(group) ? removePackages(selectable) : addPackages(selectable);
  };

  const selectedHaveFees = selectedPackages.some((pkg) => (pkg.feeUsd || 0) > 0 || (pkg.feeAmount || 0) > 0);

  const totals = useMemo(() => {
    let totalKG = 0;
    let totalCBM = 0;
    let totalFees = 0;
    let feesLYD = 0;

    selectedPackages.forEach(pkg => {
      if (pkg.measureUnit === 'KG') totalKG += pkg.weight;
      if (pkg.measureUnit === 'CBM') totalCBM += pkg.weight;
      totalFees += payFees ? pkg.cost : pkg.cost - (pkg.feeUsd || 0);
      if (payFees && pkg.feeCurrency === 'LYD' && pkg.feeAmount) feesLYD += pkg.feeAmount;
    });
    // Converted at today's rate when paid in dollars; otherwise taken from the dinar wallet as is
    // At the rate typed (the settings' rate until one is typed), as the server converts them
    const feesLydInUsd = feeRate > 0 ? selectedPackages.reduce((sum, pkg) => sum + (pkg.feeLydAmounts || []).reduce((fees, amount) => fees + round2(amount / feeRate), 0), 0) : 0;
    if (effectiveFeeMode === 'usd' && feesLYD) totalFees += feesLydInUsd;
    const feesUsd = selectedPackages.reduce((sum, pkg) => sum + (pkg.feeUsd || 0), 0);
    const allLyd = selectedPackages.reduce((sum, pkg) => sum + (pkg.feeAmount || 0), 0);

    return {
      totalKG, totalCBM, totalFees: Number(totalFees.toFixed(2)), feesLYD: Number(feesLYD.toFixed(2)), separateLYD: effectiveFeeMode === 'separate' ? Number(feesLYD.toFixed(2)) : 0,
      // Every fee of the selection, whatever is chosen: the dinar ones, their dollar value at the rate, the dollar ones
      allFeesLyd: Number(allLyd.toFixed(2)), allFeesLydInUsd: Number(feesLydInUsd.toFixed(2)), allFeesUsd: Number(feesUsd.toFixed(2)),
    };
  }, [selectedPackages, effectiveFeeMode, feeRate, payFees]);

  // ---- Loyalty points on the selected packages' shipping (at most 20%, never the fees) ----
  // A field of the payment (owner's decision): sent with the delivery, which takes both in one
  // transaction. Quoted again whenever the selection changes; the old figures are cleared first.
  const selectedIds = selectedPackages.map((pkg) => pkg.id).join(',');
  const pointsQuote = usePointsQuote(openDialog && canUsePoints && selectedIds ? `user/${customerId}/loyalty/delivery-quote` : null, { packageIds: selectedIds });
  const [pointsInput, setPointsInput] = useState('');
  useEffect(() => { setPointsInput(''); }, [selectedIds]);
  const { points: pointsUsed, usd: pointsUsd } = pointsOf(pointsInput, pointsQuote.quote);
  // What the money pays: the total less the points. The amounts, the rate and the checks use it.
  const dueTotal = remainingAfter(totals.totalFees, pointsUsd);

  // The rate is calculated, never typed (the server calculates it the same way):
  // USD only -> 0, LYD only -> LYD / total, both -> USD is taken first and LYD pays the rest.
  const paymentSummary = useMemo(() => {
    const amountUSD = toNumber(payment.amountUSD);
    const amountLYD = toNumber(payment.amountLYD);
    const remainingUSD = round2(dueTotal - amountUSD);
    const rate = allowPartial ? Number(partialRate) : amountLYD > 0 && remainingUSD > 0 ? calculateRate(amountLYD, remainingUSD) : 0;
    const lydInUsd = rate > 0 ? allowPartial ? amountLYD / rate : remainingUSD : 0;
    const covered = round2(amountUSD + lydInUsd);
    const difference = round2(covered - dueTotal);

    const errors: string[] = [];
    if (amountUSD < 0 || amountLYD < 0) errors.push('المبالغ لا تكون بالسالب.');
    if (amountUSD > walletUsd + 0.001) errors.push(`محفظة الدولار فيها $${formatMoney(walletUsd)} فقط.`);
    if (amountLYD + totals.separateLYD > walletLyd + 0.001) errors.push(totals.separateLYD
      ? `محفظة الدينار فيها ${formatMoney(walletLyd)} LYD، والمطلوب منها ${formatMoney(amountLYD + totals.separateLYD)} LYD (رسوم ${formatMoney(totals.separateLYD)}${amountLYD ? ` + دفعة شحن ${formatMoney(amountLYD)}` : ''}). أودع الدينار الذي استلمته من العميل في محفظته أولًا، أو اختر تحويل الرسوم إلى الدولار.`
      : `محفظة الدينار فيها ${formatMoney(walletLyd)} LYD فقط.`);
    // The dinar fees are taken on their own: typing them in the LYD field as well would charge them twice
    if (amountLYD > 0 && remainingUSD <= 0) errors.push(totals.separateLYD
      ? `رسوم الدينار (${formatMoney(totals.separateLYD)} LYD) تُخصم تلقائيًا من محفظة الدينار. امسح خانة الدينار؛ هي لدفع الشحن بالدينار فقط.`
      : 'مبلغ الدولار يغطي المطلوب كله؛ امسح مبلغ الدينار.');
    // Free shipping (offered with a purchase): packages that cost nothing are delivered with no payment
    // Separate LYD fees are collected automatically from that wallet, outside these inputs.
    if (amountUSD === 0 && amountLYD === 0 && dueTotal > 0 && !allowPartial) errors.push('اكتب المبلغ المدفوع بالدولار أو بالدينار، أو اضغط «الكل بالدولار».');
    if (pointsInput && !pointsQuote.quote) errors.push('جارٍ تحميل نقاط العميل…');
    if (allowPartial && amountLYD > 0 && (!Number.isFinite(rate) || rate <= 0)) errors.push('أدخل سعر صرف صحيحًا للدينار.');
    if (allowPartial && totals.feesLYD > 0 && !todayRate) errors.push('سجل سعر الدينار أولًا لتحويل رسوم الطرود.');
    if (allowPartial && difference > 0) errors.push('الدفعة أكبر من إجمالي الطرود المحددة.');
    if (!allowPartial && amountLYD === 0 && amountUSD > 0) {
      if (difference < -PAYMENT_TOLERANCE_USD) errors.push(`المدفوع أقل من المطلوب بـ $${formatMoney(-difference)} (المسموح فرق $${PAYMENT_TOLERANCE_USD} فقط).`);
      if (difference > PAYMENT_TOLERANCE_USD) errors.push(`المدفوع أكثر من المطلوب بـ $${formatMoney(difference)} (المسموح فرق $${PAYMENT_TOLERANCE_USD} فقط).`);
    }

    return { amountUSD, amountLYD, rate, remainingUSD, lydInUsd, covered, difference, errors };
  }, [payment, dueTotal, totals.feesLYD, totals.separateLYD, walletUsd, walletLyd, allowPartial, partialRate, todayRate, pointsInput, pointsQuote.quote]);

  // The dialog's steps: the fees only when the selection has some
  const steps: StepName[] = selectedHaveFees ? ['fees', 'shipping', 'review'] : ['shipping', 'review'];
  const stepIndex = Math.min(step, steps.length - 1);
  const currentStep = steps[stepIndex];
  // What keeps the fees step from going on
  const feeProblem = !selectedHaveFees || choice === 'later' ? ''
    : choice === 'usd' && totals.allFeesLyd > 0 && !(feeRate > 0) ? 'اكتب سعر الصرف لتحويل رسوم الدينار.'
    : choice === 'lyd' && walletLyd + 0.001 < totals.allFeesLyd ? `محفظة الدينار فيها ${formatMoney(walletLyd)} LYD والرسوم ${formatMoney(totals.allFeesLyd)} LYD. ادفعها بالدولار، أو اتركها لاحقًا، أو أودع الدينار أولًا.`
    : '';
  const canGoOn = currentStep === 'fees' ? !feeProblem : currentStep === 'shipping' ? paymentSummary.errors.length === 0 : true;

  const updatePayment = (field: keyof PaymentInput) => (event: any) => {
    const value = event.target.value;
    setPayment(prev => ({ ...prev, [field]: value }));
  };

  // Points typed (owner's rule 2026-11-19): the money comes down, or back up, so money and points
  // together pay the total exactly, never more. A full payment stays full: dollars alone follow
  // what is due; with dinars, the dollars stay and the dinars pay the rest at the same rate. A
  // part payment is only held to what is due.
  const changePoints = (next: string) => {
    setPointsInput(next);
    const nextDue = remainingAfter(totals.totalFees, pointsOf(next, pointsQuote.quote).usd);
    const { amountUSD, amountLYD, rate, difference } = paymentSummary;
    if (!amountUSD && !amountLYD) return;
    const usd = (value: number) => (value > 0 ? String(round2(value)) : '');
    if (allowPartial) {
      if (amountUSD > nextDue) setPayment(prev => ({ ...prev, amountUSD: usd(nextDue) }));
      return;
    }
    if (amountLYD > 0) {
      const nextUsd = Math.min(amountUSD, nextDue);
      const rest = round2(nextDue - nextUsd);
      setPayment({ amountUSD: usd(nextUsd), amountLYD: rest > 0 && rate > 0 ? usd(rest * rate) : rest > 0 ? payment.amountLYD : '' });
      return;
    }
    const wasFull = Math.abs(difference) <= PAYMENT_TOLERANCE_USD;
    setPayment(prev => ({ ...prev, amountUSD: usd(wasFull ? Math.min(nextDue, walletUsd) : Math.min(amountUSD, nextDue)) }));
  };

  const payFullInUsd = () => {
    setPayment({ amountUSD: String(round2(Math.min(dueTotal, walletUsd))), amountLYD: '' });
  };

  const closeDialog = () => {
    setOpenDialog(false);
    setPayment(emptyPayment);
    setAllowPartial(false);
    setPartialRate('');
    setPointsInput('');
    setDeliveryDay(todayDay());
    setFeeChoice('lyd');
    setFeeRateInput('');
    setStep(0);
  };

  // An unfinished delivery of this customer (the page was closed or the connection cut)
  const loadOpenDelivery = async () => {
    try {
      setOpenDelivery((await api.get(`user/${customerId}/deliveries`)).data.delivery);
    } catch (err) {
      console.error(err);
    }
  };

  // Delivers a started delivery batch after batch (owner's request 2026-11-05): many packages in one
  // request passed the server's 30 seconds. Each batch is all or nothing on the server, so a call
  // whose answer was lost is simply sent again: the delivery only moves forward once.
  const runDelivery = async (job: any) => {
    setProgress({ done: job.done, total: job.total });
    let current = job;
    while (current.status === 'running') {
      let attempt = 0;
      for (;;) {
        try {
          current = (await api.post(`deliveries/${current._id}/next`, {})).data;
          break;
        } catch (err: any) {
          // A lost answer or a busy server is retried; a refusal (4xx) is shown
          const status = err?.response?.status;
          if ((status && status < 500) || attempt >= 2) throw err;
          attempt += 1;
          await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
        }
      }
      setProgress({ done: current.done, total: current.total });
    }
    return current;
  };

  const finishDelivery = (job: any) => {
    setOpenDelivery(job.status === 'running' ? job : null);
    handleFilterChange(filter);
    onDelivered?.();
  };

  const resumeDelivery = async () => {
    if (!openDelivery || isPending) return;
    try {
      setIsPending(true);
      const job = await runDelivery(openDelivery);
      setIsError(false);
      setResMessage(`تم تسليم ${job.done} من ${job.total} شحنة`);
      finishDelivery(job);
    } catch (err: any) {
      setIsError(true);
      setResMessage(`${err?.response?.data?.message || 'توقف التسليم.'} يمكنك الإكمال لاحقاً.`);
      await loadOpenDelivery();
      handleFilterChange(filter);
      onDelivered?.();
    } finally {
      setIsPending(false);
      setProgress(null);
      setIsFinished(true);
    }
  };

  const stopOpenDelivery = async () => {
    if (!openDelivery || isPending) return;
    if (!window.confirm(`إيقاف التسليم؟ ${openDelivery.total - openDelivery.done} شحنة لن تُسلَّم ولن يُخصم ثمنها. ما سُلّم يبقى كما هو.`)) return;
    try {
      setIsPending(true);
      await api.post(`deliveries/${openDelivery._id}/stop`, {});
      setOpenDelivery(null);
      setIsError(false);
      setResMessage(`أُوقف التسليم. سُلّمت ${openDelivery.done} شحنة، والباقي لم يُخصم.`);
    } catch (err: any) {
      setIsError(true);
      setResMessage(err?.response?.data?.message || 'تعذر إيقاف التسليم.');
      await loadOpenDelivery();
    } finally {
      setIsPending(false);
      setIsFinished(true);
    }
  };

  const markAsDelivered = async () => {
    if (isPending || selectedPackages.length === 0 || paymentSummary.errors.length > 0) return;

    // Paid in full: in batches. Credit delivery keeps its single request.
    if (!allowPartial) {
      let started: any = null;
      try {
        setIsPending(true);
        started = (await api.post(`user/${customerId}/deliveries`, {
          selectedPackages: selectedPackages.map(({ images, fees, ...pkg }) => pkg),
          payment: { amountUSD: paymentSummary.amountUSD, amountLYD: paymentSummary.amountLYD, rate: paymentSummary.rate },
          feeMode: effectiveFeeMode,
          ...deliveredAt,
          payFees,
          ...(effectiveFeeMode === 'usd' && totals.feesLYD > 0 && feeRate > 0 && { feeRate }),
          // Paid once at the start over every package, in the start's transaction
          ...(pointsUsed > 0 && { points: pointsUsed }),
        })).data;
        closeDialog();
        const job = await runDelivery(started);
        setIsError(false);
        setResMessage(`تم تسليم ${job.done} شحنة بنجاح`);
        finishDelivery(job);
      } catch (err: any) {
        console.error(err);
        setIsError(true);
        setResMessage(started
          ? `${err?.response?.data?.message || 'انقطع التسليم.'} ما سُلّم محفوظ؛ أكمل الباقي من الشريط أعلى الطلبيات.`
          : err?.response?.data?.message || 'Could not mark the packages as delivered. Please try again.');
        if (started) {
          await loadOpenDelivery();
          handleFilterChange(filter);
          onDelivered?.();
        }
      } finally {
        setIsPending(false);
        setProgress(null);
        setIsFinished(true);
      }
      return;
    }

    try {
      setIsPending(true);
      const delivery = await api.post(`user/${customerId}/markAsDelivered`, {
        // Images are only needed for the preview, so don't send them
        selectedPackages: selectedPackages.map(({ images, fees, ...pkg }) => pkg),
        payment: {
          amountUSD: paymentSummary.amountUSD,
          amountLYD: paymentSummary.amountLYD,
          rate: paymentSummary.rate,
        },
        totalCost: dueTotal,
        feeMode: effectiveFeeMode,
        allowPartial,
        ...deliveredAt,
        payFees,
        ...(effectiveFeeMode === 'usd' && totals.feesLYD > 0 && feeRate > 0 && { feeRate }),
        ...(pointsUsed > 0 && { points: pointsUsed }),
      });

      closeDialog();
      handleFilterChange(filter);
      onDelivered?.();
      setIsError(false);
      setResMessage(allowPartial ? `تم التسليم؛ المتبقي $${formatMoney(delivery.data.remainingUSD)} مرتبط بالفاتورة في قسم الديون.` : 'Packages marked as delivered successfully');
    } catch (err: any) {
      console.error(err);
      setIsError(true);
      setResMessage(err?.response?.data?.message || 'Could not mark the packages as delivered. Please try again.');
    } finally {
      setIsPending(false);
      setIsFinished(true);
    }
  };

  const closeSnackbar = () => {
    setIsFinished(false);
    setIsError(false);
    setResMessage('');
  };

  const canSelect = filter !== 'finished';

  return (
    <div className="customer-orders">
      {openDelivery && !isPending && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={<>
            <Button color="inherit" size="small" onClick={resumeDelivery}>إكمال التسليم</Button>
            <Button color="inherit" size="small" onClick={stopOpenDelivery}>إيقاف الباقي</Button>
          </>}
        >
          تسليم غير مكتمل: سُلّمت {openDelivery.done} من {openDelivery.total} شحنة وخُصم ثمنها. بقيت {openDelivery.total - openDelivery.done} لم تُسلَّم ولم يُخصم ثمنها.
        </Alert>
      )}
      <div className="co-toolbar">
        <div className="co-tabs" role="tablist">
          {tabs.map(tab => (
            <button
              key={tab.value}
              role="tab"
              aria-selected={filter === tab.value}
              className={filter === tab.value ? 'is-active' : ''}
              onClick={() => handleFilterChange(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {groupedFlights.length > 1 && !isOrdersLoading && (
          <button type="button" className="co-btn-ghost" onClick={() => setOpenFlights(openFlights.size ? new Set() : new Set(groupedFlights.map((g: any) => g.id)))}>
            {openFlights.size ? 'Close all' : 'Open all'}
          </button>
        )}

        {canSelect && selectablePackages.length > 0 && !isOrdersLoading && (
          <label className="co-check">
            <input type="checkbox" checked={allSelected} onChange={handleSelectAll} />
            Select all ({selectablePackages.length})
          </label>
        )}
      </div>

      {isOrdersLoading ? (
        <div className="co-skeleton" aria-busy="true" aria-label="Loading orders">
          {[0, 1].map(i => (
            <div key={i} className="co-skeleton-group">
              <div className="co-skeleton-line is-title" />
              <div className="co-skeleton-line" />
              <div className="co-skeleton-line" />
            </div>
          ))}
        </div>
      ) : ordersError ? (
        <Alert severity="error" action={
          <Button color="inherit" onClick={() => handleFilterChange(filter)}>Retry</Button>
        }>{ordersError}</Alert>
      ) : (
        <>
          {orders.length === 0 && (
            <div className="co-empty">
              <PackageOpen size={36} strokeWidth={1.5} />
              <h3>No packages here</h3>
              <p>Packages will show up once this customer has {filter === 'finished' ? 'delivered' : 'active'} orders.</p>
            </div>
          )}

          {groupedFlights.map((group: any) => (
            <section key={group.id} className="co-flight">
              <header className="co-flight-header">
                <div className="co-flight-title" role="button" tabIndex={0} style={{ cursor: 'pointer' }} aria-expanded={openFlights.has(group.id)}
                  onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) toggleFlight(group.id); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFlight(group.id); } }}>
                  <ChevronDown size={18} strokeWidth={2} style={{ transition: 'transform .15s', transform: openFlights.has(group.id) ? 'none' : 'rotate(-90deg)', flexShrink: 0 }} />
                  <span className="co-flight-icon">
                    {group.flight ? <Plane size={18} strokeWidth={2} /> : <PackageIcon size={18} strokeWidth={2} />}
                  </span>
                  <div>
                    {group.flight ? (
                      <>
                        <a href={`/inventory/${group.flight._id || ''}/edit`} target="_blank" rel="noopener noreferrer">
                          Flight {group.flight.voyage}
                        </a>
                        <small>{[group.flight.shippingType, group.flight.inventoryPlace].filter(Boolean).join(' / ')}</small>
                      </>
                    ) : (
                      <span className="co-flight-name">Packages without a flight</span>
                    )}
                    <small style={{ display: 'block' }}>
                      {group.packages.length} {group.packages.length === 1 ? 'package' : 'packages'}
                      {(() => {
                        const chosen = group.packages.filter((pkg: any) => isPackageSelected(pkg._id)).length;
                        return chosen ? ` · ${chosen} selected` : '';
                      })()}
                    </small>
                  </div>
                </div>

                <div className="co-flight-actions">
                  {group.flight?._id && (
                    <FlightPdfButton flightId={group.flight._id} voyage={group.flight.voyage} customerId={customerId} />
                  )}
                  {canSelect && group.packages.some(isSelectable) && (
                  <label className="co-check">
                    <input type="checkbox" checked={isFlightSelected(group)} onChange={() => handleFlightSelect(group)} />
                    Select flight
                  </label>
                  )}
                </div>
              </header>

              {openFlights.has(group.id) && <div className="co-packages">
                {group.packages.map((pkg: any) => {
                  const measureValue = pkg?.deliveredPackages?.weight?.total || 0;
                  const measureUnit = pkg?.deliveredPackages?.weight?.measureUnit || '';
                  const exiosPrice = pkg?.deliveredPackages?.exiosPrice || 0;
                  const selectable = canSelect && isSelectable(pkg);
                  const selected = isPackageSelected(pkg._id);

                  return (
                    <div key={pkg._id} className={`co-package${selected ? ' is-selected' : ''}`}>
                      <div className="co-package-select">
                        {selectable && (
                          <input
                            type="checkbox"
                            aria-label={`Select package ${pkg.deliveredPackages?.trackingNumber || pkg.orderId}`}
                            checked={selected}
                            onChange={() => handlePackageSelect(pkg)}
                          />
                        )}
                      </div>

                      <div className="co-package-main">
                        <div className="co-package-top">
                          <a href={`/invoice/${pkg?.orderMongoId || ''}/edit`} target="_blank" rel="noopener noreferrer">
                            {pkg.orderId}
                          </a>
                          <span className={`co-status ${pkg.status?.received ? 'is-received' : ''}`}>
                            {pkg.status?.received ? 'Received' : 'Active'}
                          </span>
                        </div>
                        <span className="co-tracking">{pkg.deliveredPackages?.trackingNumber || 'No tracking number'}</span>
                        <div className="co-package-meta">
                          {pkg.deliveredPackages?.locationPlace && (
                            <span><MapPin size={14} strokeWidth={2} /> {pkg.deliveredPackages.locationPlace}</span>
                          )}
                          {pkg.deliveredPackages?.boxesCount && (
                            <span><Boxes size={14} strokeWidth={2} /> {pkg.deliveredPackages.boxesCount} boxes</span>
                          )}
                          {/* The fees on it, so they are not forgotten at delivery (owner 2026-11-28) */}
                          {!pkg.status?.received && [['domesticFee', 'نقل داخلي'], ['customsFee', 'تخليص']]
                            .filter(([field]) => Number(pkg.deliveredPackages?.[field]?.amount) > 0)
                            .map(([field, label]) => (
                              <span key={field} className="co-fee-tag" dir="rtl">{label} {formatMoney(Number(pkg.deliveredPackages[field].amount))} {pkg.deliveredPackages[field].currency === 'USD' ? '$' : 'LYD'}</span>
                            ))}
                        </div>
                      </div>

                      <dl className="co-package-figures">
                        <div><dt>Measure</dt><dd>{measureValue} {measureUnit}</dd></div>
                        <div><dt>Price</dt><dd>${exiosPrice}</dd></div>
                        {pointsUsdOf(pkg) > 0 && <div className="co-points-paid"><dt>بالنقاط</dt><dd>−${formatMoney(pointsUsdOf(pkg))}</dd></div>}
                        <div><dt>Cost</dt><dd className="is-strong">${formatMoney(getPackageCost(pkg))}</dd></div>
                      </dl>

                      {pkg.images?.length > 0 && (
                        <AvatarGroup max={3} className="co-package-images">
                          {pkg.images.map((img: any) => (
                            <Avatar
                              key={img.filename}
                              alt={img.filename}
                              src={convertGoogleStorageUrl(img.path)}
                              style={{ cursor: 'pointer' }}
                              onClick={() => setPreviewImages(pkg.images)}
                            />
                          ))}
                        </AvatarGroup>
                      )}
                    </div>
                  );
                })}
              </div>}
            </section>
          ))}

          {selectedPackages.length > 0 && (
            <div className="co-selection-bar">
              <dl>
                <div><dt>Packages</dt><dd>{selectedPackages.length}</dd></div>
                <div><dt>KG</dt><dd>{totals.totalKG.toFixed(2)}</dd></div>
                <div><dt>CBM</dt><dd>{totals.totalCBM.toFixed(2)}</dd></div>
                <div><dt>Total</dt><dd className="is-strong">${formatMoney(totals.totalFees)}</dd></div>
              </dl>
              <div className="co-selection-actions">
                <button className="co-btn-ghost" onClick={() => setSelectedPackages([])}>Clear</button>
                <button className="co-btn-primary" onClick={() => setOpenDialog(true)}>Deliver selected</button>
              </div>
            </div>
          )}
        </>
      )}

      <Dialog open={openDialog} onClose={() => { if (!isPending) closeDialog(); }} maxWidth="sm" fullWidth PaperProps={{ className: 'co-dialog' }}>
        <DialogContent dir="rtl">
          <div className="co-dialog-head co-dialog-head--row">
            <div>
              <h2>تسليم {selectedPackages.length === 1 ? 'طرد واحد' : `${selectedPackages.length} طرود`}</h2>
              <p>الدفع من محفظة العميل.</p>
            </div>
            <TextField
              className="co-delivery-day"
              label="تاريخ التسليم"
              type="date"
              size="small"
              value={deliveryDay}
              onChange={(event) => event.target.value && setDeliveryDay(event.target.value)}
              disabled={!isAdmin || isPending}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: todayDay(), dir: 'ltr' }}
              helperText={!isAdmin ? 'يغيّره الأدمن فقط' : isEarlierDay(deliveryDay) ? 'كل شيء يُسجَّل بهذا التاريخ' : 'اليوم'}
            />
          </div>

          <ol className="co-steps" aria-label="خطوات التسليم">
            {steps.map((name, index) => (
              <li key={name} className={index === stepIndex ? 'is-current' : index < stepIndex ? 'is-done' : ''} aria-current={index === stepIndex ? 'step' : undefined}>
                <button type="button" disabled={index >= stepIndex || isPending} onClick={() => setStep(index)}>
                  <span className="co-steps__mark">{index < stepIndex ? <CircleCheck size={16} aria-hidden="true" /> : index + 1}</span>
                  <span>{STEP_LABELS[name]}</span>
                </button>
              </li>
            ))}
          </ol>

          {currentStep === 'fees' && (
            <section className="co-step" aria-label={STEP_LABELS.fees}>
              <p className="co-step__lead">على الطرود المختارة رسوم غير الشحن. اختر متى وكيف تُدفع.</p>
              <ul className="co-fee-list">
                {selectedPackages.flatMap((pkg) => (pkg.fees || []).map((fee) => (
                  <li key={`${pkg.id}-${fee.label}`}>
                    <span>{fee.label} <bdi className="co-tracking">{pkg.trackingNumber || 'بدون رقم تتبع'}</bdi></span>
                    <strong><bdi>{formatMoney(fee.amount)} {fee.currency}</bdi></strong>
                  </li>
                )))}
              </ul>

              <div className="co-choices" role="radiogroup" aria-label="طريقة دفع الرسوم">
                {totals.allFeesLyd > 0 && !allowPartial && (
                  <label className={`co-choice${choice === 'lyd' ? ' is-chosen' : ''}`}>
                    <input type="radio" name="fee-choice" checked={choice === 'lyd'} onChange={() => setFeeChoice('lyd')} disabled={isPending} />
                    <span className="co-choice__body">
                      <strong>من محفظة الدينار</strong>
                      <span>يُخصم <bdi>{formatMoney(totals.allFeesLyd)} LYD</bdi> كما هي{totals.allFeesUsd > 0 && <>، والرسوم بالدولار (<bdi>${formatMoney(totals.allFeesUsd)}</bdi>) تُضاف لمبلغ الشحن</>}.</span>
                      <span className={walletLyd + 0.001 < totals.allFeesLyd ? 'co-choice__warn' : 'co-choice__note'}>في محفظة الدينار <bdi>{formatMoney(walletLyd)} LYD</bdi>{walletLyd + 0.001 < totals.allFeesLyd ? ' ولا تكفي.' : '.'}</span>
                    </span>
                  </label>
                )}
                {totals.allFeesLyd > 0 ? (
                  <label className={`co-choice${choice === 'usd' ? ' is-chosen' : ''}`}>
                    <input type="radio" name="fee-choice" checked={choice === 'usd'} disabled={isPending}
                      onChange={() => { setFeeChoice('usd'); if (!feeRateInput && todayRate) setFeeRateInput(String(todayRate)); }} />
                    <span className="co-choice__body">
                      <strong>من محفظة الدولار بسعر صرف تختاره</strong>
                      <span>تُحوَّل <bdi>{formatMoney(totals.allFeesLyd)} LYD</bdi> إلى <bdi>${formatMoney(totals.allFeesLydInUsd)}</bdi> وتُضاف لمبلغ الشحن.</span>
                      {choice === 'usd' && (
                        <span className="co-choice__rate">
                          <TextField
                            size="small" type="number" label="سعر الصرف (دينار للدولار)"
                            value={feeRateInput}
                            onChange={(event) => setFeeRateInput(event.target.value)} disabled={isPending}
                            InputLabelProps={{ shrink: true }}
                            inputProps={{ inputMode: 'decimal', min: 0.0001, step: 'any', dir: 'ltr' }}
                            error={!(Number(feeRateInput) > 0)}
                          />
                          <small>{todayRate ? <>سعر المحاسب <bdi>{todayRate}</bdi>. غيّره إن اتفقت مع العميل على سعر آخر.</> : 'اكتب عدد الدنانير مقابل دولار واحد.'}</small>
                        </span>
                      )}
                    </span>
                  </label>
                ) : (
                  <label className={`co-choice${choice !== 'later' ? ' is-chosen' : ''}`}>
                    <input type="radio" name="fee-choice" checked={choice !== 'later'} onChange={() => setFeeChoice('lyd')} disabled={isPending} />
                    <span className="co-choice__body">
                      <strong>الآن مع الشحن</strong>
                      <span>تُضاف <bdi>${formatMoney(totals.allFeesUsd)}</bdi> لمبلغ الشحن بالدولار.</span>
                    </span>
                  </label>
                )}
                <label className={`co-choice${choice === 'later' ? ' is-chosen' : ''}`}>
                  <input type="radio" name="fee-choice" checked={choice === 'later'} onChange={() => setFeeChoice('later')} disabled={isPending} />
                  <span className="co-choice__body">
                    <strong>لاحقًا</strong>
                    <span>يُسلَّم الطرد بالشحن فقط، وتبقى الرسوم على العميل. تُدفع من صفحة الطلبية في تبويب Payments.</span>
                  </span>
                </label>
              </div>
              {feeProblem && <p className="co-step__problem" role="alert"><TriangleAlert size={16} strokeWidth={2} /> {feeProblem}</p>}
            </section>
          )}

          {currentStep === 'shipping' && (
            <section className="co-step" aria-label={STEP_LABELS.shipping}>
              {canCredit && <div className="co-credit-option">
                <div className="co-payment-modes" role="group" aria-label="طريقة السداد">
                  <button type="button" className={!allowPartial ? 'is-active' : ''} aria-pressed={!allowPartial} disabled={isPending} onClick={() => setAllowPartial(false)}>
                    <CircleCheck size={17} aria-hidden="true" /> دفع كامل
                  </button>
                  <button type="button" className={allowPartial ? 'is-active' : ''} aria-pressed={allowPartial} disabled={isPending} onClick={() => setAllowPartial(true)}>
                    <Wallet size={17} aria-hidden="true" /> دفع جزئي
                  </button>
                </div>
                {allowPartial && <p>اكتب المدفوع، وسعر الصرف إن دفع بالدينار. المتبقي يُسجَّل دينًا على العميل.</p>}
              </div>}

              <div className="co-wallets">
                <div>
                  <span><Wallet size={14} strokeWidth={2} /> محفظة الدولار</span>
                  <strong><bdi>${formatMoney(walletUsd)}</bdi></strong>
                </div>
                <div>
                  <span><Wallet size={14} strokeWidth={2} /> محفظة الدينار</span>
                  <strong><bdi>{formatMoney(walletLyd)} LYD</bdi></strong>
                </div>
                <div className="is-due">
                  <span>المطلوب{payFees && totals.allFeesUsd + (effectiveFeeMode === 'usd' ? totals.allFeesLydInUsd : 0) > 0 ? ' مع الرسوم' : ''}</span>
                  <strong><bdi>${formatMoney(totals.totalFees)}</bdi></strong>
                </div>
              </div>
              {totals.separateLYD > 0 && <p className="co-step__note">ورسوم <bdi>{formatMoney(totals.separateLYD)} LYD</bdi> تُخصم وحدها من محفظة الدينار، فلا تكتبها هنا.</p>}

              {canUsePoints && (
                <PaymentPoints
                  quote={pointsQuote.quote} balance={pointsQuote.balance} loading={pointsQuote.loading} failed={pointsQuote.failed}
                  value={pointsInput} onChange={changePoints} totalUsd={totals.totalFees} disabled={isPending}
                />
              )}

              <div className="co-payment-grid">
                <TextField
                  fullWidth
                  label="من محفظة الدولار ($)"
                  type="number"
                  placeholder="0.00"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ inputMode: 'decimal', step: 0.01, min: 0, dir: 'ltr' }}
                  value={payment.amountUSD}
                  onChange={updatePayment('amountUSD')}
                  onWheel={(event: any) => event.target.blur()}
                  helperText={<button type="button" className="co-link-btn" onClick={payFullInUsd}>الكل بالدولار</button>}
                />
                <TextField
                  fullWidth
                  label="من محفظة الدينار (LYD)"
                  type="number"
                  placeholder="0.00"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ inputMode: 'decimal', step: 0.01, min: 0, dir: 'ltr' }}
                  value={payment.amountLYD}
                  onChange={updatePayment('amountLYD')}
                  onWheel={(event: any) => event.target.blur()}
                  helperText={allowPartial ? 'المدفوع فعليًا من محفظة الدينار' : paymentSummary.amountUSD > 0 ? `يدفع الباقي بعد الدولار: $${formatMoney(Math.max(0, paymentSummary.remainingUSD))}` : 'يدفع المطلوب كله'}
                />
                <TextField
                  fullWidth
                  label={allowPartial ? 'سعر الصرف المتفق عليه (دينار للدولار)' : 'سعر الصرف (دينار للدولار)'}
                  type="number"
                  placeholder="—"
                  InputLabelProps={{ shrink: true }}
                  value={allowPartial ? partialRate : paymentSummary.rate > 0 ? paymentSummary.rate : ''}
                  onChange={event => setPartialRate(event.target.value)}
                  disabled={!allowPartial}
                  required={allowPartial && paymentSummary.amountLYD > 0}
                  error={allowPartial && paymentSummary.amountLYD > 0 && !(Number.isFinite(paymentSummary.rate) && paymentSummary.rate > 0)}
                  inputProps={{ ...(allowPartial && { inputMode: 'decimal', min: 0.0001, step: 'any' }), dir: 'ltr' }}
                  helperText={allowPartial ? 'اكتبه إن دفع بالدينار' : 'يُحسب من مبلغ الدينار'}
                />
              </div>

              <dl className="co-breakdown">
                <div><dt>بالدولار</dt><dd><bdi>${formatMoney(paymentSummary.amountUSD)}</bdi></dd></div>
                <div>
                  <dt>بالدينار {paymentSummary.rate > 0 && <small>(<bdi>{formatMoney(paymentSummary.amountLYD)} LYD</bdi> بسعر {paymentSummary.rate})</small>}</dt>
                  <dd><bdi>${formatMoney(paymentSummary.lydInUsd)}</bdi></dd>
                </div>
                <div className="is-total">
                  <dt>المغطّى</dt>
                  <dd><bdi>${formatMoney(paymentSummary.covered)} من ${formatMoney(dueTotal)}</bdi></dd>
                </div>
                {allowPartial && <div className="co-remaining" aria-live="polite"><dt>المتبقي على العميل</dt><dd dir="ltr">{paymentSummary.amountLYD > 0 && !(Number.isFinite(paymentSummary.rate) && paymentSummary.rate > 0) ? '—' : `$${formatMoney(Math.max(0, dueTotal - paymentSummary.covered))}`}</dd></div>}
              </dl>

              {paymentSummary.errors.length > 0 && (
                <ul className="co-errors" role="alert">
                  {paymentSummary.errors.map(error => (
                    <li key={error}><TriangleAlert size={16} strokeWidth={2} /> {error}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {currentStep === 'review' && (
            <section className="co-step" aria-label={STEP_LABELS.review}>
              <dl className="co-review">
                <div><dt>التاريخ</dt><dd>{isEarlierDay(deliveryDay) ? <bdi>{deliveryDay}</bdi> : 'اليوم'}</dd></div>
                <div><dt>يُخصم من محفظة الدولار</dt><dd><bdi>${formatMoney(paymentSummary.amountUSD)}</bdi></dd></div>
                <div><dt>يُخصم من محفظة الدينار</dt><dd><bdi>{formatMoney(paymentSummary.amountLYD + totals.separateLYD)} LYD</bdi></dd></div>
                {pointsUsed > 0 && <div><dt>بالنقاط</dt><dd><bdi>{pointsUsed}</bdi> نقطة (<bdi>${formatMoney(pointsUsd)}</bdi>)</dd></div>}
                {selectedHaveFees && (
                  <div>
                    <dt>الرسوم</dt>
                    <dd>{choice === 'later'
                      ? 'تبقى على العميل'
                      : choice === 'usd' && totals.allFeesLyd > 0 ? <>بالدولار بسعر <bdi>{feeRate}</bdi></> : 'تُدفع الآن'}</dd>
                  </div>
                )}
                {allowPartial && dueTotal - paymentSummary.covered > 0.005 && <div className="is-warn"><dt>يبقى دينًا على العميل</dt><dd><bdi>${formatMoney(dueTotal - paymentSummary.covered)}</bdi></dd></div>}
              </dl>

              <details className="co-selected-list">
                <summary>الطرود ({selectedPackages.length})</summary>
                {selectedPackages.map(pkg => (
                  <div key={pkg.id} className="co-selected-item">
                    <div>
                      <span className="co-tracking">{pkg.trackingNumber || 'بدون رقم تتبع'}</span>
                      <small dir="ltr">
                        {pkg.weight} {pkg.measureUnit} x ${pkg.exiosPrice || 0}
                        {pkg.boxesCount ? `, ${pkg.boxesCount} boxes` : ''}
                        {pkg.locationPlace ? `, ${pkg.locationPlace}` : ''}
                        {pkg.pointsUsd ? `, −$${formatMoney(pkg.pointsUsd)} points` : ''}
                      </small>
                    </div>
                    <strong><bdi>${formatMoney(pkg.cost)}</bdi></strong>
                  </div>
                ))}
              </details>
            </section>
          )}
        </DialogContent>
        <DialogActions className="co-dialog-actions" dir="rtl">
          {stepIndex === 0
            ? <button className="co-btn-ghost" onClick={closeDialog} disabled={isPending}>إلغاء</button>
            : <button className="co-btn-ghost" onClick={() => setStep(stepIndex - 1)} disabled={isPending}>رجوع</button>}
          {currentStep !== 'review'
            ? <button className="co-btn-primary" onClick={() => setStep(stepIndex + 1)} disabled={!canGoOn || isPending}>التالي</button>
            : <button className="co-btn-primary" onClick={markAsDelivered} disabled={paymentSummary.errors.length > 0 || !!feeProblem || isPending}>
              {isPending ? 'جارٍ الحفظ…' : allowPartial ? 'تسليم وتسجيل المتبقي' : 'تأكيد التسليم'}
            </button>}
        </DialogActions>
      </Dialog>

      <Backdrop sx={{ color: '#fff', zIndex: (theme: any) => theme.zIndex.drawer + 1000, flexDirection: 'column', gap: 2 }} open={isPending}>
        {progress ? (
          <div style={{ width: 'min(360px, 80vw)', textAlign: 'center' }}>
            <div style={{ marginBottom: 12, fontSize: 16 }}>جارٍ التسليم: {progress.done} من {progress.total} شحنة</div>
            <LinearProgress variant="determinate" value={progress.total ? (progress.done / progress.total) * 100 : 0} color="inherit" sx={{ height: 8, borderRadius: 4 }} />
            <div style={{ marginTop: 12, fontSize: 13, opacity: 0.85 }}>لا تغلق الصفحة. إن انقطع الاتصال، ما سُلّم محفوظ ويمكن إكمال الباقي.</div>
          </div>
        ) : <CircularProgress color="inherit" />}
      </Backdrop>

      <Snackbar open={isFinished} autoHideDuration={6000} onClose={closeSnackbar}>
        <Alert severity={isError ? 'error' : 'success'} sx={{ width: '100%' }} onClose={closeSnackbar}>
          {resMessage}
        </Alert>
      </Snackbar>

      <FileViewer open={!!previewImages} files={previewImages} onClose={() => setPreviewImages(undefined)} />
    </div>
  );
};

export default CustomerOrders;
