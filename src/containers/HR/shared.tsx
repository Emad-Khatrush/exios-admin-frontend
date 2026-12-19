import { ReactNode, useEffect, useState } from 'react';
import { Calc, PlanType } from './types';

// HR (owner 2026-12-19): the words and small helpers the HR pages share
export const PLAN_TEXT: Record<PlanType, string> = {
  office: 'في المكتب (دوام ثابت)',
  part_time: 'دوام جزئي / ساعات معينة',
  flexible: 'ساعات مرنة',
  remote: 'من المنزل',
  none: 'بدون دوام',
};
export const REQUEST_TEXT: Record<string, string> = { permission: 'إذن', overtime: 'إضافي', annual: 'إجازة سنوية', sick: 'إجازة مرضية' };
export const STATUS_TEXT: Record<string, string> = { pending: 'ينتظر الموافقة', approved: 'مقبول', rejected: 'مرفوض', canceled: 'ملغى', suggested: 'مقترح' };
export const KIND_TEXT: Record<string, string> = { late: 'تأخير', early: 'خروج مبكر', absence: 'غياب', short: 'نقص ساعات' };
export const kindText = (kind: string) => KIND_TEXT[kind] || (kind.startsWith('manual') ? 'خصم يدوي' : kind);
export const WHY_OFF: Record<string, string> = { none: 'بدون دوام', holiday: 'عطلة رسمية', leave: 'إجازة', weekend: 'يوم عطلة' };
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const Num = ({ children }: { children: ReactNode }) => <bdi dir="ltr" className="lp-num">{children}</bdi>;
export const money = (n?: number | null, currency = '') => (n == null ? '—' : `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`);
export const minutesText = (m?: number | null) => {
  if (!m) return '0 د';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} س${r ? ` ${r} د` : ''}` : `${r} د`;
};
export const timeOf = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tripoli' }) : '—');

// The phone's location for a check in / out: never blocks — refused, slow or missing gives null
export const currentPlace = (): Promise<{ lat: number, lng: number, accuracy: number } | null> => new Promise((resolve) => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
  const timer = setTimeout(() => resolve(null), 9000);
  navigator.geolocation.getCurrentPosition(
    (p) => { clearTimeout(timer); resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }); },
    () => { clearTimeout(timer); resolve(null); },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
  );
});

// ---- How an amount is worked out (owner 2026-12-19: "clear what goes to the account and on what") ----
const n2 = (n: number) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

// The salary behind the rates: salary ÷ work days = a day ÷ hours = an hour
export const RatesLine = ({ calc }: { calc: Calc }) => (
  <span className="hr-calc__base">
    الراتب <Num>{n2(calc.salary)} {calc.currency}</Num> ÷ <Num>{calc.workDays}</Num> يوم عمل = <Num>{n2(calc.day)}</Num> لليوم ÷ <Num>{n2(calc.dayMinutes / 60)}</Num> ساعات = <Num>{n2(calc.hour)}</Num> للساعة
  </span>
);

// What the system worked out for a deduction (late / early / short / absence) or an overtime
export const calcAmount = (kind: string, minutes: number, calc: Calc) => (
  kind === 'absence' ? calc.day
    : kind === 'overtime' ? (minutes / 60) * (calc.overtimeHourly || 0)
      : minutes * calc.minute
);

export const CalcLine = ({ kind, minutes, calc }: { kind: string, minutes?: number, calc?: Calc | null }) => {
  // Overtime does not depend on the salary: hours × the fixed amount an hour from the settings
  if (kind === 'overtime' && calc) {
    const h = (minutes || 0) / 60;
    const exact = h * (calc.overtimeHourly || 0);
    return (
      <span className="hr-calc">
        <span><Num>{n2(h)}</Num> ساعة × <Num>{n2(calc.overtimeHourly)} {calc.overtimeCurrency}</Num> للساعة = <Num>{n2(exact)}</Num> ← يُقرَّب إلى <b><Num>{Math.round(exact)} {calc.overtimeCurrency}</Num></b></span>
        <span className="hr-calc__base">سعر ساعة الإضافي من الإعدادات</span>
      </span>
    );
  }
  if (!calc) return <span className="hr-calc hr-calc--none">لا يوجد راتب في المحاسبة لهذا الموظف، فاكتب المبلغ بيدك.</span>;
  if (!calc.salary) return <span className="hr-calc hr-calc--none">راتبه في المحاسبة 0، فاكتب المبلغ بيدك.</span>;
  const m = minutes || 0;
  const exact = calcAmount(kind, m, calc);
  const how = kind === 'absence'
    ? <>يوم كامل = <Num>{n2(calc.day)}</Num></>
    : <><Num>{m}</Num> دقيقة × <Num>{n2(calc.hour)}</Num> للساعة ÷ 60 = <Num>{n2(exact)}</Num></>;
  return (
    <span className="hr-calc">
      <span>{how} ← يُقرَّب إلى <b><Num>{Math.round(exact)} {calc.currency}</Num></b></span>
      <RatesLine calc={calc} />
    </span>
  );
};

// One amount the admin decides: written in the field (prefilled with what the system worked out), the
// calculation under it; more or less is fine, whole numbers only
export const AmountField = ({ label, value, onChange, currency }: { label: string, value: string, onChange: (v: string) => void, currency?: string }) => (
  <label className="hr-amount">
    <span>{label}</span>
    <span className="hr-amount__box">
      <input aria-label={label} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.trim())} />
      {currency && <bdi dir="ltr">{currency}</bdi>}
    </span>
  </label>
);


// ---- The office's location (settings): the browser's location with the real reason when it fails ----
export type PlaceResult = { place: { lat: number, lng: number, accuracy: number } } | { error: string };
// Chrome (Windows) can call the error «denied» and then, for the same ask, the place a moment later:
// so an error waits a little for a place before it is the answer
export const geoTiming = { lateWait: 4000 };
const askOnce = (high: boolean, timeout: number) => new Promise<PlaceResult>((resolve) => {
  let done = false;
  let wait: ReturnType<typeof setTimeout> | undefined;
  const finish = (r: PlaceResult) => { if (done) return; done = true; if (wait) clearTimeout(wait); resolve(r); };
  navigator.geolocation.getCurrentPosition(
    (p) => finish({ place: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) } }),
    (e) => {
      const error = e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout';
      if (!wait && !done) wait = setTimeout(() => finish({ error }), geoTiming.lateWait);
    },
    { enableHighAccuracy: high, timeout, maximumAge: 0 },
  );
});
export const PLACE_ERRORS: Record<string, string> = {
  insecure: 'المتصفح لا يعطي الموقع إلا على رابط https أو localhost. افتح لوحة الإدارة من رابطها الأصلي، أو الصق الموقع من خرائط Google.',
  unsupported: 'هذا المتصفح لا يدعم تحديد الموقع. الصق الموقع من خرائط Google.',
  denied: 'إذن الموقع مرفوض في المتصفح: اضغط علامة القفل بجانب الرابط ← الموقع ← سماح، ثم أعد المحاولة. أو الصق الموقع من خرائط Google.',
  unavailable: 'الجهاز لا يعرف موقعه. في ويندوز: الإعدادات ← الخصوصية والأمان ← الموقع ← شغّله. أو افتح الصفحة من الهاتف داخل المكتب، أو الصق الموقع من خرائط Google.',
  timeout: 'تأخر الجهاز في تحديد الموقع. أعد المحاولة، أو الصق الموقع من خرائط Google.',
};
// quick: for a check in / out (about 15 s at most); otherwise the settings' patient try
export const locateHere = async ({ quick = false } = {}): Promise<PlaceResult> => {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return { error: 'insecure' };
  if (typeof navigator === 'undefined' || !navigator.geolocation) return { error: 'unsupported' };
  const first = await askOnce(true, quick ? 6000 : 10000);
  // A computer without GPS often fails the precise try but answers the rough one (Wi-Fi)
  // Chrome on Windows can answer «denied» to the first ask even when allowed, then give the place: so one more try whatever the error
  if ('error' in first) return askOnce(false, quick ? 9000 : 20000);
  return first;
};

// For the employee after a check in / out without a place: why, and how to fix it next time
export const PUNCH_PLACE_ERRORS: Record<string, string> = {
  denied: 'المتصفح رفض إعطاء موقعك. اضغط علامة القفل بجانب الرابط ← الموقع ← سماح، ثم حدّث الصفحة. وإن كان مسموحاً: في ويندوز الإعدادات ← الخصوصية والأمان ← الموقع ← شغّل «السماح لتطبيقات سطح المكتب».',
  unavailable: 'جهازك لا يعرف موقعه. في ويندوز: الإعدادات ← الخصوصية والأمان ← الموقع ← شغّله، أو سجّل من الهاتف.',
  timeout: 'تأخر الجهاز في تحديد الموقع. جرّب مرة أخرى أو سجّل من الهاتف.',
  insecure: 'الموقع لا يعمل إلا على رابط https الأصلي للوحة الإدارة.',
  unsupported: 'هذا المتصفح لا يدعم تحديد الموقع. استعمل Chrome أو الهاتف.',
};
// Short, for the admin's tables
export const PLACE_ERROR_SHORT: Record<string, string> = {
  denied: 'رفض إذن الموقع', unavailable: 'الجهاز لا يعرف موقعه', timeout: 'تأخر الموقع', insecure: 'رابط غير آمن', unsupported: 'المتصفح لا يدعم الموقع', unknown: 'سبب غير معروف',
};

// "32.887, 13.191", or a Google Maps link (…/@32.887,13.191,17z or ?q=32.887,13.191) → the point
export const parsePlace = (text: string): { lat: number, lng: number } | null => {
  const s = decodeURIComponent(String(text || '').trim());
  const m = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    || s.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    || s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
    || s.match(/^(-?\d+(?:\.\d+)?)\s*[,،\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
};

// ---- Large data: placeholders while loading, and long lists shown a page at a time ----
// Grey boxes the size of what is coming, so the page does not jump when the data arrives
export const Skeleton = ({ rows = 4, kind = 'rows' }: { rows?: number, kind?: 'rows' | 'stats' | 'cards' }) => (
  <div className={`hr-skeleton hr-skeleton--${kind}`} aria-busy="true" aria-label="جاري التحميل">
    {Array.from({ length: rows }, (_, i) => <span key={i} />)}
  </div>
);

// The first `size` rows, and «عرض المزيد» for the next page; back to the first page when the list changes
export const usePaged = <T,>(rows: T[], size = 50) => {
  const [count, setCount] = useState(size);
  useEffect(() => { setCount(size); }, [rows, size]);
  const visible = rows.length > count ? rows.slice(0, count) : rows;
  const left = rows.length - visible.length;
  const More = () => (left > 0 ? (
    <div className="hr-more hr-noprint">
      <button type="button" className="hr-btn hr-btn--small" onClick={() => setCount((c) => c + size)}>عرض المزيد ({left} متبقي)</button>
      <span className="hr-muted">يظهر {visible.length} من {rows.length}</span>
    </div>
  ) : null);
  return { visible, More, left };
};

// A distance for people: meters under a kilometer, then kilometers (1.2 كم, 1,658 كم)
export const distanceText = (meters?: number | null) => {
  if (meters == null || !Number.isFinite(Number(meters))) return '';
  const m = Math.round(Number(meters));
  if (m < 1000) return `${m} م`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km).toLocaleString('en-US')} كم`;
};
