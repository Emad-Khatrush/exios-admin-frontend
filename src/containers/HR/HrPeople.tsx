import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, Printer, Trash2 } from 'lucide-react';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import EmployeeCard, { AttendanceStats, CanceledList, DaysTable, MoneyStats, MovesTable, RequestsList } from './EmployeeCard';
import { useLoad } from './useLoad';
import { hrReviewChanged } from './HrReviewBadge';
import { AmountField, CalcLine, calcAmount, kindText, minutesText, money, Num, PLAN_TEXT, RatesLine, Skeleton, WEEKDAYS } from './shared';
import { Calc, Card, Hours, Plan, PlanType, Suggestion } from './types';

// HR (owner 2026-12-19): the employees' cards, and for one person: work system, manual deduction or
// overtime, editing / deleting an approved deduction, fixing a day's times.
type Person = {
  _id: string, name: string, office: string | null, plan: PlanType | null, salary: number, currency: string,
  commissions: number, overtime: number, deductions: number, expectedNet: number, pending: number,
  stats: Card['attendance']['stats'],
}
const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' }).slice(0, 7);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });

const useAction = (after: () => void) => {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean, text: string } | null>(null);
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); after(); hrReviewChanged(); return true; } catch (e) { setMsg({ ok: false, text: requestError(e, 'تعذّر الحفظ') }); return false; } finally { setBusy(false); }
  };
  const Msg = () => (msg ? <p className={msg.ok ? 'hr-ok' : 'hr-error'} role="status">{msg.text}</p> : null);
  return { busy, run, Msg };
};

const PlanEditor = ({ userId, plans, onSaved }: { userId: string, plans: Plan[], onSaved: () => void }) => {
  const current = plans[plans.length - 1];
  const [p, setP] = useState<Plan>(() => ({
    type: current?.type || 'office', from: today(), office: current?.office || '', days: current?.days || {}, dailyHours: current?.dailyHours || 8,
    checkLocation: current?.checkLocation ?? true, suggestDeductions: current?.suggestDeductions ?? true, remind: current?.remind ?? true, widget: current?.widget ?? true, note: '',
  }));
  const { busy, run, Msg } = useAction(onSaved);
  const set = (patch: Partial<Plan>) => setP({ ...p, ...patch });
  const setDay = (i: number, h: Hours | null) => {
    const days = { ...(p.days || {}) };
    if (h) days[String(i)] = h; else delete days[String(i)];
    set({ days });
  };
  const ownDays = p.type === 'part_time' || p.type === 'office' || p.type === 'remote';
  const submit = (e: FormEvent) => { e.preventDefault(); run(() => api.post(`hr/people/${userId}/plans`, p), 'حُفظ نظام الدوام.'); };

  return (
    <form className="hr-box hr-form" onSubmit={submit} aria-label="نظام الدوام">
      <h2 className="hr-form__wide">نظام الدوام</h2>
      {plans.length > 0 && (
        <ul className="hr-list hr-form__wide">
          {plans.map((x) => (
            <li key={x._id} className="hr-item"><div className="hr-item__main"><span className="hr-item__title">{PLAN_TEXT[x.type]} · من <Num>{x.from}</Num></span>
              <span className="hr-item__sub">{[x.checkLocation === false ? 'بدون موقع' : '', x.suggestDeductions === false ? 'بدون خصم مقترح' : '', x.widget === false ? 'بدون الشريط الجانبي' : '', x.note || ''].filter(Boolean).join(' · ')}</span></div>
              <button type="button" className="hr-btn hr-btn--small hr-btn--danger" aria-label="حذف النظام" onClick={() => run(() => api.delete(`hr/people/${userId}/plans/${x._id}`, {}), 'حُذف.')}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <label>النوع
        <select value={p.type} onChange={(e) => set({ type: e.target.value as PlanType })}>
          {(Object.keys(PLAN_TEXT) as PlanType[]).map((t) => <option key={t} value={t}>{PLAN_TEXT[t]}</option>)}
        </select>
      </label>
      <label>يبدأ من يوم<input type="date" value={p.from} onChange={(e) => set({ from: e.target.value })} required /></label>
      {p.type !== 'none' && (
        <label>المكتب
          <select value={p.office || ''} onChange={(e) => set({ office: e.target.value })}>
            <option value="">مكتبه في النظام</option>
            <option value="tripoli">طرابلس</option>
            <option value="benghazi">بنغازي</option>
          </select>
        </label>
      )}
      {p.type === 'flexible' && <label>ساعات اليوم<input type="number" min={1} max={16} value={p.dailyHours || 8} onChange={(e) => set({ dailyHours: Number(e.target.value) })} /></label>}
      {ownDays && (
        <div className="hr-form__wide">
          <p className="hr-muted">{p.type === 'part_time' ? 'حدد أيامه وساعاته:' : 'اتركها فارغة ليأخذ دوام مكتبه، أو حدد ساعات خاصة لكل يوم:'}</p>
          <div className="hr-days">
            {WEEKDAYS.map((name, i) => {
              const h = p.days?.[String(i)];
              return (
                <div key={i} className="hr-day">
                  <label className="hr-form__check"><input type="checkbox" checked={!!h} onChange={(e) => setDay(i, e.target.checked ? { start: '09:00', end: '17:00' } : null)} /> {name}</label>
                  {h && <>
                    <input type="time" aria-label={`${name} من`} value={h.start} onChange={(e) => setDay(i, { ...h, start: e.target.value })} />
                    <input type="time" aria-label={`${name} إلى`} value={h.end} onChange={(e) => setDay(i, { ...h, end: e.target.value })} />
                  </>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {p.type !== 'none' && (
        <>
          <label className="hr-form__check"><input type="checkbox" checked={p.checkLocation !== false} disabled={p.type === 'remote'} onChange={(e) => set({ checkLocation: e.target.checked })} /> التحقق من الموقع</label>
          <label className="hr-form__check"><input type="checkbox" checked={p.type === 'remote' ? p.suggestDeductions === true : p.suggestDeductions !== false} onChange={(e) => set({ suggestDeductions: e.target.checked })} /> اقتراح الخصم</label>
          <label className="hr-form__check"><input type="checkbox" checked={p.remind !== false} onChange={(e) => set({ remind: e.target.checked })} /> التذكير</label>
          <label className="hr-form__check"><input type="checkbox" checked={p.widget !== false} onChange={(e) => set({ widget: e.target.checked })} /> الشريط الجانبي</label>
        </>
      )}
      <label className="hr-form__wide">ملاحظة<input value={p.note || ''} onChange={(e) => set({ note: e.target.value })} /></label>
      <div className="hr-form__wide" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button type="submit" className="hr-btn hr-btn--main" disabled={busy}>حفظ نظام الدوام</button>
        <Msg />
      </div>
    </form>
  );
};

const ManualForm = ({ userId, onSaved }: { userId: string, onSaved: () => void }) => {
  const [kind, setKind] = useState<'deduction' | 'overtime'>('deduction');
  const [day, setDay] = useState(today());
  const [amount, setAmount] = useState('');
  const [touched, setTouched] = useState(false);
  const [hours, setHours] = useState('');
  const [reason, setReason] = useState('');
  const { busy, run, Msg } = useAction(onSaved);
  // The rates for that day: the salary behind a deduction, the hour's price for overtime
  const { data: calc } = useLoad<Calc>(day ? `hr/people/${userId}/rates?day=${day}` : null);
  const minutes = Math.round(Number(hours) * 60) || 0;
  useEffect(() => {
    // Overtime: the amount follows the hours until the admin writes their own
    if (kind === 'overtime' && !touched && calc) setAmount(minutes ? String(Math.round(calcAmount('overtime', minutes, calc))) : '');
  }, [kind, minutes, calc, touched]);
  const currency = kind === 'overtime' ? calc?.overtimeCurrency || 'LYD' : calc?.currency;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: any = { kind, day, reason, amount: Number(amount) };
    if (kind === 'overtime') body.minutes = minutes;
    if (await run(() => api.post(`hr/people/${userId}/manual`, body), kind === 'overtime' ? 'سُجّل الإضافي في المحاسبة.' : 'سُجّل الخصم في المحاسبة.')) { setAmount(''); setHours(''); setReason(''); setTouched(false); }
  };
  return (
    <form className="hr-box hr-form" onSubmit={submit} aria-label="خصم أو إضافي يدوي">
      <h2 className="hr-form__wide">خصم أو إضافي يدوي</h2>
      <label>النوع<select value={kind} onChange={(e) => { setKind(e.target.value as any); setTouched(false); setAmount(''); }}><option value="deduction">خصم</option><option value="overtime">إضافي</option></select></label>
      <label>اليوم<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></label>
      {kind === 'overtime' && <label>الساعات<input type="number" min={0.25} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} required /></label>}
      <AmountField label={kind === 'overtime' ? 'سينزل في حسابه' : 'سيُخصم من حسابه'} value={amount} onChange={(v) => { setTouched(true); setAmount(v); }} currency={currency} />
      <div className="hr-form__wide">
        {kind === 'overtime'
          ? calc && <CalcLine kind="overtime" minutes={minutes} calc={calc} />
          : calc && calc.salary ? <span className="hr-calc"><span>للمساعدة: يوم الغياب = <b><Num>{Math.round(calc.day)} {calc.currency}</Num></b> · الساعة = <b><Num>{Math.round(calc.hour)} {calc.currency}</Num></b></span><RatesLine calc={calc} /></span>
            : <span className="hr-calc hr-calc--none">لا يوجد راتب في المحاسبة لهذا الموظف، فاكتب المبلغ بيدك.</span>}
      </div>
      <label className="hr-form__wide">السبب<input value={reason} onChange={(e) => setReason(e.target.value)} required /></label>
      <div className="hr-form__wide" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button type="submit" className="hr-btn hr-btn--main" disabled={busy || !/^\d+$/.test(amount) || Number(amount) < 1}>تسجيل</button>
        <Msg />
      </div>
    </form>
  );
};

const ApprovedItem = ({ s, busy, decide }: { s: Suggestion, busy: boolean, decide: (action: 'edit' | 'cancel', amount: string, note: string) => void }) => {
  const [amount, setAmount] = useState(String(s.amount));
  const [note, setNote] = useState('');
  const changed = /^\d+$/.test(amount) && Number(amount) >= 1 && Number(amount) !== s.amount;
  return (
    <li className="hr-item hr-item--money">
      <div className="hr-item__main">
        <span className="hr-item__title">{kindText(s.kind)}{s.minutes && s.kind !== 'absence' ? ` ${minutesText(s.minutes)}` : ''} · <Num>{s.day}</Num></span>
        {!s.kind.startsWith('manual') && <CalcLine kind={s.kind} minutes={s.minutes} calc={s.calc} />}
        {s.history && s.history.length > 1 && <span className="hr-item__sub">{s.history.map((h) => `${h.action === 'edit' ? 'عُدّل' : h.action === 'approve' ? 'اعتُمد' : h.action} ${h.before?.amount != null && h.after?.amount !== h.before?.amount ? `${h.before.amount} → ${h.after?.amount}` : ''}${h.note ? `: ${h.note}` : ''}`).join(' · ')}</span>}
      </div>
      <div className="hr-item__decide">
        <AmountField label="المخصوم من حسابه" value={amount} onChange={setAmount} currency={s.currency} />
        <input className="hr-item__note" aria-label="السبب" placeholder="السبب" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="hr-btn hr-btn--small" disabled={busy || !changed} onClick={() => decide('edit', amount, note)}>حفظ المبلغ</button>
        <button type="button" className="hr-btn hr-btn--small hr-btn--danger" disabled={busy || !note.trim()} onClick={() => decide('cancel', amount, note)}>حذف</button>
      </div>
    </li>
  );
};

const Approved = ({ card, onSaved }: { card: Card, onSaved: () => void }) => {
  const { busy, run, Msg } = useAction(onSaved);
  const rows = card.suggestions.filter((s) => s.status === 'approved');
  if (!rows.length) return null;
  const decide = (id: string) => (action: 'edit' | 'cancel', amount: string, note: string) => run(() => api.post(`hr/suggestions/${id}/decide`, { action, amount: action === 'edit' ? Number(amount) : undefined, note }), action === 'edit' ? 'عُدّل الخصم.' : 'حُذف الخصم.');
  return (
    <section className="hr-box" aria-label="الخصومات المعتمدة">
      <h2>الخصومات المعتمدة: تعديل أو حذف</h2>
      <p className="hr-muted">المبلغ في الخانة هو المخصوم الآن. غيّره (زِد أو أنقص) واضغط «حفظ المبلغ»، ما دام الراتب لم يُصرف. يبقى أثر كل تعديل في السجل.</p>
      <Msg />
      <ul className="hr-list">
        {rows.map((s) => <ApprovedItem key={`${s._id}:${s.amount}`} s={s} busy={busy} decide={decide(s._id)} />)}
      </ul>
    </section>
  );
};

const FixDay = ({ userId, onSaved }: { userId: string, onSaved: () => void }) => {
  const [day, setDay] = useState(today());
  const [rows, setRows] = useState([{ in: '', out: '' }]);
  const [note, setNote] = useState('');
  const { busy, run, Msg } = useAction(onSaved);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.update(`hr/people/${userId}/days/${day}`, { punches: rows.filter((r) => r.in).map((r) => ({ in: r.in, out: r.out || undefined })), note }), 'صُحّح اليوم وأُعيد حسابه.');
  };
  return (
    <form className="hr-box hr-form" onSubmit={submit} aria-label="تصحيح يوم">
      <h2 className="hr-form__wide">تصحيح أوقات يوم</h2>
      <p className="hr-muted hr-form__wide">لمن نسي يسجّل، أو سُجّل له خطأ. يُستبدل ما في اليوم بما تكتبه هنا، ويُعاد حساب الخصم المقترح.</p>
      <label>اليوم<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></label>
      <div className="hr-form__wide hr-periods">
        {rows.map((r, i) => (
          <div key={i} className="hr-period">
            <span className="hr-period__n">الفترة {i + 1}</span>
            <label>دخول<input type="time" value={r.in} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, in: e.target.value } : x)))} /></label>
            <label>خروج<input type="time" value={r.out} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, out: e.target.value } : x)))} /></label>
            {rows.length > 1 && <button type="button" className="hr-btn hr-btn--small hr-btn--danger" aria-label={`حذف الفترة ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={14} /></button>}
          </div>
        ))}
        <button type="button" className="hr-btn hr-btn--small hr-period__add" onClick={() => setRows([...rows, { in: '', out: '' }])}>+ فترة أخرى</button>
      </div>
      <label className="hr-form__wide">السبب<input value={note} onChange={(e) => setNote(e.target.value)} required /></label>
      <div className="hr-form__wide" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button type="submit" className="hr-btn hr-btn--main" disabled={busy}>حفظ التصحيح</button>
        <Msg />
      </div>
    </form>
  );
};

type Section = 'attendance' | 'money' | 'requests' | 'manage' | 'plan';
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');

const PersonView = ({ id, canManage, onBack }: { id: string, canManage: boolean, onBack: () => void }) => {
  const [month, setMonth] = useState(thisMonth());
  const [section, setSection] = useState<Section>('attendance');
  // The API sends the card's fields with the person's plans beside them: { ...card, plans }
  const { data: loaded, error, load, loading } = useLoad<Card & { plans: Plan[] }>(`hr/people/${id}?month=${month}`);
  if (!loaded) {
    return (
      <>
        <div className="hr-noprint"><button type="button" className="hr-btn" onClick={onBack}><ArrowRight size={15} /> كل الموظفين</button></div>
        {error ? <p className="hr-error">{error}</p> : <><Skeleton rows={1} /><Skeleton rows={6} kind="stats" /><Skeleton rows={6} /></>}
      </>
    );
  }
  const card = loaded;
  const plans = loaded.plans || [];
  const pendingRequests = card.requests.filter((r) => r.status === 'pending').length;
  const approved = card.suggestions.filter((s) => s.status === 'approved').length;
  const sections: [Section, string, number?][] = [
    ['attendance', 'الحضور'],
    ['money', 'المال والخصومات', approved || undefined],
    ['requests', 'الطلبات', pendingRequests || undefined],
    ...(canManage ? [['manage', 'إدخال وتصحيح'], ['plan', 'نظام الدوام']] as [Section, string][] : []),
  ];
  return (
    <div className={`hr-fade${loading ? ' hr-reloading' : ''}`} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="hr-noprint"><button type="button" className="hr-btn" onClick={onBack}><ArrowRight size={15} /> كل الموظفين</button></div>

      {/* The screen: header, the money always in view, then one section at a time */}
      <div className="hr-screen-only" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="hr-box hr-person-head" aria-label="الموظف">
          <span className="hr-person-head__avatar" aria-hidden="true">{initials(card.user.name)}</span>
          <div className="hr-person-head__who">
            <h2 className="hr-person-head__name">{card.user.name}</h2>
            <div className="hr-person-head__meta">
              {card.user.customerId && <span className="hr-chip"><Num>{card.user.customerId}</Num></span>}
              {card.user.office && <span className="hr-chip">{card.user.office === 'tripoli' ? 'طرابلس' : card.user.office === 'benghazi' ? 'بنغازي' : card.user.office}</span>}
              <span className={`hr-chip ${card.plan ? 'hr-chip--blue' : 'hr-chip--amber'}`}>{card.plan ? PLAN_TEXT[card.plan.type] : 'لم يُحدَّد نظام دوام'}</span>
              {!card.accounting && <span className="hr-chip hr-chip--amber">غير مسجّل في المحاسبة</span>}
            </div>
          </div>
          <div className="hr-person-head__tools">
            <input type="month" aria-label="الشهر" className="hr-btn" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <button type="button" className="hr-btn" onClick={() => window.print()}><Printer size={15} /> تقرير الشهر PDF</button>
          </div>
        </section>

        <section className="hr-box" aria-label="المال هذا الشهر">
          <h3 className="hr-section-title" style={{ marginTop: 0 }}>المال هذا الشهر</h3>
          <MoneyStats card={card} />
        </section>

        <div className="hr-subtabs" role="tablist" aria-label="أقسام الموظف">
          {sections.map(([key, label, count]) => (
            <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}>
              {label}{count ? <span className="hr-count">{count}</span> : null}
            </button>
          ))}
        </div>

        {section === 'attendance' && (
          <section className="hr-box" aria-label="الحضور">
            <AttendanceStats card={card} />
            <h3 className="hr-section-title">الأيام</h3>
            <DaysTable card={card} />
          </section>
        )}
        {section === 'money' && (
          <>
            {canManage && <Approved card={card} onSaved={load} />}
            <section className="hr-box" aria-label="سجل الحركات">
              <h3 className="hr-section-title" style={{ marginTop: 0 }}>سجل الحركات</h3>
              <MovesTable card={card} />
              {card.suggestions.some((x) => x.status === 'canceled') && <><h3 className="hr-section-title">خصومات أُلغيت</h3><CanceledList card={card} /></>}
            </section>
          </>
        )}
        {section === 'requests' && (
          <section className="hr-box" aria-label="الطلبات">
            <p className="hr-muted" style={{ marginTop: 0 }}>طلبات هذا الشهر. القبول والرفض من تبويب «للمراجعة».</p>
            <RequestsList card={card} />
          </section>
        )}
        {section === 'manage' && canManage && (
          <div className="hr-grid-2">
            <ManualForm userId={id} onSaved={load} />
            <FixDay userId={id} onSaved={load} />
          </div>
        )}
        {section === 'plan' && canManage && <PlanEditor key={plans.map((x) => x._id).join()} userId={id} plans={plans} onSaved={load} />}
      </div>

      {/* The printed month report: everything, all rows */}
      <div className="hr-print-only"><EmployeeCard card={card} forAdmin print /></div>
    </div>
  );
};

const HrPeople = ({ canManage }: { canManage: boolean }) => {
  const [month, setMonth] = useState(thisMonth());
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const { data, error, loading } = useLoad<Person[]>(open ? null : `hr/people?month=${month}`);
  if (open) return <PersonView id={open} canManage={canManage} onBack={() => setOpen(null)} />;
  const rows = (data || []).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <section aria-label="الموظفون" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="hr-head">
        <input className="hr-btn" style={{ fontWeight: 400, minWidth: 220 }} placeholder="ابحث باسم الموظف" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
        <input type="month" className="hr-btn" aria-label="الشهر" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </div>
      {error && <p className="hr-error">{error}</p>}
      {!data && !error && <Skeleton rows={6} kind="cards" />}
      {data && !rows.length && <p className="hr-empty">{q ? 'لا يوجد موظف بهذا الاسم.' : 'لا يوجد موظفون.'}</p>}
      <div className={`hr-people${loading && data ? ' hr-reloading' : ''}`}>
        {rows.map((p) => (
          <button key={p._id} type="button" className="hr-person" onClick={() => setOpen(p._id)}>
            <span className="hr-person__name">{p.name}{p.pending > 0 && <span className="hr-chip hr-chip--amber">{p.pending} للمراجعة</span>}</span>
            <span className="hr-person__row">نظام الدوام <b>{p.plan ? PLAN_TEXT[p.plan] : 'لم يُحدَّد'}</b></span>
            <span className="hr-person__row">الراتب <b><Num>{money(p.salary, p.currency)}</Num></b></span>
            <span className="hr-person__row">العمولات + الإضافي <b><Num>{money(p.commissions + p.overtime, p.currency)}</Num></b></span>
            <span className="hr-person__row">الخصومات <b style={{ color: p.deductions ? '#c8312b' : undefined }}><Num>{money(p.deductions, p.currency)}</Num></b></span>
            <span className="hr-person__row">الصافي المتوقع <b><Num>{money(p.expectedNet, p.currency)}</Num></b></span>
            <span className="hr-person__row">حضور / غياب / تأخير <b><Num>{p.stats.present}</Num> / <Num>{p.stats.absent}</Num> / {minutesText(p.stats.lateMinutes)}</b></span>
          </button>
        ))}
      </div>
    </section>
  );
};

export default HrPeople;
