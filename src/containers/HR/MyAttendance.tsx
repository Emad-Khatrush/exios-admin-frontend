import { FormEvent, useState } from 'react';
import { LogIn, LogOut, Printer, Send } from 'lucide-react';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import EmployeeCard, { AttendanceStats, DaysTable, MoneyStats, MovesTable } from './EmployeeCard';
import { useLoad } from './useLoad';
import { Me } from './types';
import { useAttendance } from './useAttendance';
import { distanceText, minutesText, money, Num, PLAN_TEXT, REQUEST_TEXT, Skeleton, STATUS_TEXT, timeOf, WHY_OFF } from './shared';
import './hr.scss';

// HR (owner 2026-12-19): «حضوري» — every staff member's own page: check in / out, ask for a
// permission (hours), overtime, or leave (only when the admin turned leave on), and their month card.
type Kind = 'permission' | 'overtime' | 'annual' | 'sick';

const RequestForm = ({ leave, onDone }: { leave: boolean, onDone: () => void }) => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
  const [kind, setKind] = useState<Kind>('permission');
  const [day, setDay] = useState(today);
  const [to, setTo] = useState(today);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean, text: string } | null>(null);
  const hours = kind === 'permission' || kind === 'overtime';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const body: Record<string, string> = { kind, day, reason };
    if (hours) Object.assign(body, { from, until });
    else body.to = to;
    try {
      if (file) {
        // A file goes as multipart through fetch (never axios: its JSON header breaks the upload)
        const data = new FormData();
        Object.entries(body).forEach(([k, v]) => data.append(k, v));
        data.append('file', file);
        const res: any = await api.fetchFormData('hr/me/requests', 'POST', data);
        if (!res || res instanceof Error || res.success === false) throw new Error(res?.message || 'تعذّر إرسال الطلب');
      } else {
        await api.post('hr/me/requests', body);
      }
      setMsg({ ok: true, text: 'أُرسل الطلب، وينتظر موافقة المدير.' });
      setReason(''); setFrom(''); setUntil(''); setFile(null);
      onDone();
    } catch (err: any) {
      setMsg({ ok: false, text: err?.response ? requestError(err, 'تعذّر إرسال الطلب') : err?.message || 'تعذّر إرسال الطلب' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="hr-box hr-form" onSubmit={submit} aria-label="طلب جديد">
      <h2 className="hr-form__wide">طلب جديد</h2>
      <label>النوع
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="permission">إذن (ساعات)</option>
          <option value="overtime">إضافي اشتغلته</option>
          {leave && <option value="annual">إجازة سنوية</option>}
          {leave && <option value="sick">إجازة مرضية</option>}
        </select>
      </label>
      <label>{hours ? 'اليوم' : 'من يوم'}<input type="date" value={day} onChange={(e) => { setDay(e.target.value); if (to < e.target.value) setTo(e.target.value); }} required /></label>
      {hours ? (
        <>
          <label>من ساعة<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
          <label>إلى ساعة<input type="time" value={until} onChange={(e) => setUntil(e.target.value)} required /></label>
        </>
      ) : (
        <label>إلى يوم<input type="date" value={to} min={day} onChange={(e) => setTo(e.target.value)} required /></label>
      )}
      {kind === 'sick' && <label>صورة التقرير الطبي<input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>}
      <label className="hr-form__wide">السبب<textarea value={reason} onChange={(e) => setReason(e.target.value)} required={hours} maxLength={1000} /></label>
      <div className="hr-form__wide" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="submit" className="hr-btn hr-btn--main" disabled={busy}><Send size={15} /> {busy ? 'جاري الإرسال…' : 'أرسل الطلب'}</button>
        {msg && <p className={msg.ok ? 'hr-ok' : 'hr-error'} role="status">{msg.text}</p>}
      </div>
    </form>
  );
};

type MySection = 'month' | 'requests' | 'moves';
const thisMonthIs = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' }).slice(0, 7);
const longDate = () => new Date().toLocaleDateString('ar-LY', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Tripoli' });

const MyAttendance = () => {
  const { me, busy, error, punch, reload, placeNote } = useAttendance();
  const [month, setMonth] = useState(thisMonthIs());
  const [section, setSection] = useState<MySection>('month');
  const [cancelError, setCancelError] = useState('');
  // Another month is loaded apart, so the side panel (today) is never replaced by an old month
  const other = useLoad<Me>(month !== thisMonthIs() ? `hr/me?month=${month}` : null);
  if (!me) {
    return (
      <div className="hr-page">
        <Skeleton rows={1} /><Skeleton rows={6} kind="stats" /><Skeleton rows={6} />
      </div>
    );
  }
  // Off (owner 2026-12-19): nothing for the employees until the owner turns it on
  if (me.enabled === false) {
    return (
      <div className="hr-page">
        <div className="hr-box hr-empty" role="status">نظام الحضور غير مفعّل بعد.</div>
      </div>
    );
  }
  const card = month === thisMonthIs() ? me.card : other.data?.card || null;
  const reloadAll = async () => { await reload(); if (month !== thisMonthIs()) other.load(); };
  const cancel = async (id: string) => {
    setCancelError('');
    try { await api.post(`hr/me/requests/${id}/cancel`, {}); await reloadAll(); } catch (e) { setCancelError(requestError(e, 'تعذّر الإلغاء')); }
  };
  const r = me.rule;
  const hasHours = !!me.plan && me.plan.type !== 'none';
  const statusText = me.status === 'in' ? 'أنت في الدوام' : me.status === 'done' ? 'سجّلت خروجك' : r.kind === 'off' ? 'لا دوام اليوم' : 'لم تسجّل وصولك اليوم';
  const pending = me.requests.filter((q) => q.status === 'pending').length;
  const sections: [MySection, string, number?][] = [['month', 'حضوري هذا الشهر'], ['requests', 'طلباتي', pending || undefined], ['moves', 'حركاتي المالية']];
  const name = me.card.user.name.split(/\s+/)[0];

  return (
    <div className="hr-page">
      <div className="hr-screen-only" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Today: the one thing to do, big and first */}
        <section className={`hr-box hr-hero hr-hero--${me.status}${me.lateNow > 0 && me.status === 'out' && r.kind === 'work' ? ' hr-hero--late' : ''}`} aria-label="اليوم">
          <div className="hr-hero__text">
            <span className="hr-muted">مرحباً {name} · {longDate()}</span>
            <strong className="hr-hero__status">{statusText}</strong>
            <span className="hr-hero__meta">
              {r.kind === 'off' ? WHY_OFF[r.why || ''] || 'عطلة' : r.kind === 'quota' ? `ساعات مرنة: ${minutesText(r.minutes)} في اليوم` : <>دوامك اليوم <Num>{r.start} – {r.end}</Num></>}
              {me.plan && <span className="hr-chip hr-chip--blue">{PLAN_TEXT[me.plan.type]}</span>}
              {me.lateNow > 0 && me.status === 'out' && r.kind === 'work' && <span className="hr-chip hr-chip--red">متأخر {minutesText(me.lateNow)}</span>}
            </span>
            {me.punches.length > 0 && (
              <span className="hr-hero__punches">
                {me.punches.map((p, i) => (
                  <span key={i} className="hr-chip">
                    <Num>{timeOf(p.in)} → {p.out ? timeOf(p.out) : '…'}</Num>
                    {(p.inPlace?.inside === false || p.outPlace?.inside === false) && <span className="hr-chip hr-chip--red">خارج المكتب{(p.inPlace?.distance ?? p.outPlace?.distance) ? <> (<Num>{distanceText(p.inPlace?.distance ?? p.outPlace?.distance)}</Num>)</> : null}</span>}
                  </span>
                ))}
              </span>
            )}
            {!me.plan && <span className="hr-muted">لم يحدد المدير نظام دوامك بعد، فلا يُحسب عليك تأخير ولا غياب.</span>}
            {error && <span className="hr-error">{error}</span>}
            {placeNote && <span className="hr-place-note" role="status">{placeNote}</span>}
          </div>
          {hasHours && (
            me.status === 'in'
              ? <button type="button" className="hr-hero__btn hr-hero__btn--out" disabled={busy} onClick={() => punch('out')}><LogOut size={22} /> {busy ? 'جاري التسجيل…' : 'خرجت'}</button>
              : <button type="button" className="hr-hero__btn" disabled={busy} onClick={() => punch('in')}><LogIn size={22} /> {busy ? 'جاري التسجيل…' : me.status === 'done' ? 'رجعت' : 'وصلت'}</button>
          )}
        </section>

        <div className="hr-head">
          <h1>حضوري</h1>
          <div className="hr-person-head__tools">
            <input type="month" aria-label="الشهر" className="hr-btn" value={month} max={thisMonthIs()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <button type="button" className="hr-btn" onClick={() => window.print()} disabled={!card}><Printer size={15} /> تقرير الشهر PDF</button>
          </div>
        </div>

        {!card ? (other.error ? <p className="hr-error">{other.error}</p> : <><Skeleton rows={6} kind="stats" /><Skeleton rows={6} /></>) : (
          <div className={`hr-fade${other.loading ? ' hr-reloading' : ''}`} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="hr-box" aria-label="راتبي هذا الشهر">
              <h3 className="hr-section-title" style={{ marginTop: 0 }}>راتبي {month === thisMonthIs() ? 'هذا الشهر' : <>شهر <Num>{month}</Num></>}</h3>
              <MoneyStats card={card} />
            </section>

            <div className="hr-subtabs" role="tablist" aria-label="أقسام حضوري">
              {sections.map(([key, label, count]) => (
                <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}>
                  {label}{count ? <span className="hr-count">{count}</span> : null}
                </button>
              ))}
            </div>

            {section === 'month' && (
              <section className="hr-box" aria-label="حضوري هذا الشهر">
                <AttendanceStats card={card} />
                <h3 className="hr-section-title">الأيام</h3>
                <DaysTable card={card} />
              </section>
            )}
            {section === 'requests' && (
              <>
                {me.leave && (
                  <section className="hr-box" aria-label="رصيد الإجازات">
                    <h3 className="hr-section-title" style={{ marginTop: 0 }}>رصيد الإجازات هذه السنة</h3>
                    <dl className="hr-stats">
                      <div><dt>السنوية المتبقية</dt><dd className="is-main"><Num>{me.leave.annual.left}</Num> <span className="hr-muted">من {me.leave.annual.allowed}</span></dd></div>
                      <div><dt>المرضية المتبقية</dt><dd className="is-main"><Num>{me.leave.sick.left}</Num> <span className="hr-muted">من {me.leave.sick.allowed}</span></dd></div>
                    </dl>
                  </section>
                )}
                <div className="hr-grid-2">
                  {hasHours ? <RequestForm leave={!!me.leave} onDone={reloadAll} /> : <p className="hr-empty">الطلبات متاحة بعد أن يحدد المدير نظام دوامك.</p>}
                  <section className="hr-box" aria-label="طلباتي">
                    <h3 className="hr-section-title" style={{ marginTop: 0 }}>طلباتي</h3>
                    {cancelError && <p className="hr-error">{cancelError}</p>}
                    {!me.requests.length ? <p className="hr-empty">لا توجد طلبات بعد.</p> : (
                      <ul className="hr-list">
                        {me.requests.map((q) => (
                          <li key={q._id} className="hr-item">
                            <div className="hr-item__main">
                              <span className="hr-item__title">{REQUEST_TEXT[q.kind]} · <Num>{q.day}{q.to && q.to !== q.day ? ` → ${q.to}` : ''}</Num>{q.from && <> · <Num>{q.from} – {q.until}</Num></>}</span>
                              <span className="hr-item__sub">{q.reason}{q.note ? ` · رد المدير: ${q.note}` : ''}{q.status === 'approved' && q.amount ? ` · ${money(q.amount)}` : ''}</span>
                            </div>
                            <span className={`hr-chip ${q.status === 'approved' ? 'hr-chip--green' : q.status === 'pending' ? 'hr-chip--amber' : 'hr-chip--red'}`}>{STATUS_TEXT[q.status]}</span>
                            {q.status === 'pending' && <button type="button" className="hr-btn hr-btn--small hr-btn--danger" onClick={() => cancel(q._id)}>إلغاء</button>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </>
            )}
            {section === 'moves' && (
              <section className="hr-box" aria-label="حركاتي المالية">
                <p className="hr-muted" style={{ marginTop: 0 }}>العمولات والإضافي والخصومات المعتمدة هذا الشهر، مع سبب كل واحدة.</p>
                <MovesTable card={card} />
              </section>
            )}
          </div>
        )}
      </div>
      {card && <div className="hr-print-only"><EmployeeCard card={card} print /></div>}
    </div>
  );
};

export default MyAttendance;
