import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import api from '../../api';
import { useStaffAccess } from '../../utils/useStaffAccess';
import { requestError } from '../Loyalty/PaymentPoints';
import { useLoad } from './useLoad';
import { hrReviewChanged, useHrReviewCount } from './HrReviewBadge';
import HrPeople from './HrPeople';
import HrLogs from './HrLogs';
import HrSettings from './HrSettings';
import { AmountField, CalcLine, calcAmount, kindText, minutesText, money, Num, PLACE_ERROR_SHORT, PLAN_TEXT, REQUEST_TEXT, Skeleton, WHY_OFF } from './shared';
import { useAttendanceOn } from './useAttendance';
import { HrRequest, Suggestion, TodayRow } from './types';
import './hr.scss';

// HR (owner 2026-12-19): the admin's page. hr_view sees everything; hr_manage also decides, fixes
// and changes settings (the API refuses the rest either way).
type Tab = 'today' | 'review' | 'people' | 'logs' | 'settings';

const todayIs = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('ar-LY', { weekday: 'long', timeZone: 'UTC' });

const Today = () => {
  const [day, setDay] = useState(todayIs());
  const isToday = day === todayIs();
  const { data, error, loading, load } = useLoad<{ day: string, rows: TodayRow[] }>(`hr/today?day=${day}`);
  // Only today changes by itself
  useEffect(() => { if (!isToday) return undefined; const t = setInterval(load, 60 * 1000); return () => clearInterval(t); }, [load, isToday]);
  const rows = data?.day === day ? data.rows : data?.rows || [];
  const count = (f: (r: TodayRow) => boolean) => rows.filter(f).length;
  return (
    <section className="hr-box" aria-label="اليوم الآن">
      <div className="hr-head">
        <h2>{isToday ? 'اليوم الآن' : 'يوم'} <span className="hr-muted">{dayName(day)} <Num>{day}</Num></span></h2>
        <div className="hr-daynav">
          <button type="button" className="hr-btn hr-btn--small" aria-label="اليوم السابق" onClick={() => setDay(shift(day, -1))}><ChevronRight size={16} /></button>
          <input type="date" className="hr-btn hr-btn--small" aria-label="اختر اليوم" value={day} max={todayIs()} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button type="button" className="hr-btn hr-btn--small" aria-label="اليوم التالي" disabled={isToday} onClick={() => setDay(shift(day, 1))}><ChevronLeft size={16} /></button>
          {!isToday && <button type="button" className="hr-btn hr-btn--small" onClick={() => setDay(todayIs())}>اليوم</button>}
          <button type="button" className="hr-btn hr-btn--small" aria-label="تحديث" onClick={load} disabled={loading}><RefreshCw size={14} /></button>
        </div>
      </div>
      {error && <p className="hr-error">{error}</p>}
      {!data && !error ? <><Skeleton rows={5} kind="stats" /><div style={{ height: 12 }} /><Skeleton rows={6} /></> : (
        <div className={loading ? 'hr-reloading' : 'hr-fade'}>
          <dl className="hr-stats" style={{ marginBottom: 12 }}>
            {isToday ? (
              <>
                <div><dt>في الدوام</dt><dd className="is-good"><Num>{count((r) => r.status === 'in')}</Num></dd></div>
                <div><dt>لم يسجّل بعد (بعد السماح)</dt><dd className="is-bad"><Num>{count((r) => r.notYet)}</Num></dd></div>
                <div><dt>خرج</dt><dd><Num>{count((r) => r.status === 'done')}</Num></dd></div>
                <div><dt>خارج المكتب</dt><dd className="is-bad"><Num>{count((r) => r.outside)}</Num></dd></div>
                <div><dt>نشط الآن على النظام</dt><dd className="is-main"><Num>{count((r) => r.activeNow)}</Num></dd></div>
              </>
            ) : (
              <>
                <div><dt>حضر</dt><dd className="is-good"><Num>{count((r) => !!r.firstIn)}</Num></dd></div>
                <div><dt>غاب</dt><dd className="is-bad"><Num>{count((r) => !!r.absent)}</Num></dd></div>
                <div><dt>تأخّر</dt><dd className="is-bad"><Num>{count((r) => r.late > 0)}</Num></dd></div>
                <div><dt>خارج المكتب</dt><dd className="is-bad"><Num>{count((r) => r.outside)}</Num></dd></div>
                <div><dt>استعمل النظام</dt><dd className="is-main"><Num>{count((r) => !!r.firstSeen)}</Num></dd></div>
              </>
            )}
          </dl>
          {!rows.length ? <p className="hr-empty">لا يوجد موظفون.</p> : (
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead><tr><th>الموظف</th><th>نظام الدوام</th><th>الدوام</th><th>الحالة</th><th>وصل</th><th>خرج</th><th>تأخير</th><th>النشاط على النظام</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} className={r.rule.kind === 'off' ? 'is-off' : r.notYet || r.absent ? 'is-bad' : ''}>
                      <td><span className={`hr-dot${r.activeNow ? ' hr-dot--on' : ''}`} title={r.activeNow ? 'نشط الآن' : ''} /> {r.name}</td>
                      <td>{r.plan ? PLAN_TEXT[r.plan] : <span className="hr-muted">لم يُحدَّد</span>}</td>
                      <td>{r.rule.kind === 'off' ? WHY_OFF[r.rule.why || ''] || 'عطلة' : r.rule.start ? <Num>{r.rule.start} – {r.rule.end}</Num> : 'مرن'}</td>
                      <td>
                        {r.notYet ? <span className="hr-chip hr-chip--red">لم يسجّل وصوله</span>
                          : r.absent ? <span className="hr-chip hr-chip--red">غائب</span>
                            : r.status === 'in' ? <span className="hr-chip hr-chip--green">{isToday ? 'في الدوام' : 'لم يسجّل الخروج'}</span>
                              : r.status === 'done' ? <span className="hr-chip">{isToday ? 'خرج' : 'حضر'}</span> : <span className="hr-muted">—</span>}
                        {r.outside && <span className="hr-chip hr-chip--red" style={{ marginInlineStart: 4 }}>خارج المكتب</span>}
                        {r.noLocation && <span className="hr-chip hr-chip--amber" style={{ marginInlineStart: 4 }}>بدون موقع{r.placeError ? `: ${PLACE_ERROR_SHORT[r.placeError] || r.placeError}` : ''}</span>}
                      </td>
                      <td><Num>{r.firstIn || '—'}</Num></td>
                      <td><Num>{r.lastOut || '—'}</Num></td>
                      <td>{r.late ? <span className="hr-chip hr-chip--red">{minutesText(r.late)}</span> : ''}</td>
                      <td>{r.firstSeen ? <><Num>{r.firstSeen} – {r.lastSeen}</Num> <span className="hr-muted">({minutesText(r.activeMinutes)})</span></> : <span className="hr-muted">لا نشاط</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <p className="hr-muted">النشاط يقيس استعمال النظام فقط، ولا يصلح وحده سبباً للخصم.</p>
    </section>
  );
};

const OvertimeItem = ({ r, canManage, busy, act }: { r: HrRequest, canManage: boolean, busy: boolean, act: (body: any) => void }) => {
  const [hours, setHours] = useState(String(Math.round(((r.minutes || 0) / 60) * 100) / 100));
  const [amount, setAmount] = useState(r.amount != null ? String(r.amount) : '');
  const [touched, setTouched] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const minutes = Math.round(Number(hours) * 60) || 0;
  const changeHours = (v: string) => {
    setHours(v);
    // Until the admin writes an amount themselves, it follows the hours
    if (!touched && r.calc) setAmount(String(Math.round(calcAmount('overtime', Math.round(Number(v) * 60) || 0, r.calc))));
  };
  const approve = () => {
    if (!/^\d+$/.test(amount) || Number(amount) < 1) { setError('اكتب المبلغ رقماً صحيحاً أكبر من صفر'); return; }
    if (minutes < 1) { setError('اكتب الساعات'); return; }
    setError('');
    act({ approve: true, minutes, amount: Number(amount), note });
  };
  return (
    <li className="hr-item hr-item--money">
      <div className="hr-item__main">
        <span className="hr-item__title">{r.name} · إضافي · <Num>{r.day}</Num>{r.from && <> · <Num>{r.from} – {r.until}</Num></>} ({minutesText(r.minutes)})</span>
        {r.reason && <span className="hr-item__sub">{r.reason}</span>}
        <CalcLine kind="overtime" minutes={minutes} calc={r.calc} />
      </div>
      {canManage && (
        <div className="hr-item__decide">
          <label className="hr-amount"><span>الساعات</span><span className="hr-amount__box"><input aria-label="الساعات" inputMode="decimal" value={hours} onChange={(e) => changeHours(e.target.value)} /></span></label>
          <AmountField label="سينزل في حسابه" value={amount} onChange={(v) => { setTouched(true); setAmount(v); }} currency={r.calc?.overtimeCurrency || 'LYD'} />
          <input className="hr-item__note" aria-label="ملاحظة" placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="hr-btn hr-btn--small hr-btn--ok" disabled={busy} onClick={approve}>قبول</button>
          <button type="button" className="hr-btn hr-btn--small hr-btn--danger" disabled={busy} onClick={() => act({ approve: false, note })}>رفض</button>
          {error && <p className="hr-error" role="alert">{error}</p>}
        </div>
      )}
    </li>
  );
};

const SuggestionItem = ({ s, canManage, busy, act }: { s: Suggestion, canManage: boolean, busy: boolean, act: (body: any) => void }) => {
  const [amount, setAmount] = useState(String(s.amount));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const decide = (action: 'approve' | 'cancel') => {
    if (action === 'cancel' && !note.trim()) { setError('اكتب سبب الإلغاء في خانة الملاحظة'); return; }
    if (action === 'approve' && (!/^\d+$/.test(amount) || Number(amount) < 1)) { setError('اكتب المبلغ رقماً صحيحاً أكبر من صفر'); return; }
    setError('');
    act({ action, amount: action === 'approve' ? Number(amount) : undefined, note });
  };
  return (
    <li className="hr-item hr-item--money">
      <div className="hr-item__main">
        <span className="hr-item__title">{s.name} · {kindText(s.kind)}{s.minutes && s.kind !== 'absence' ? ` ${minutesText(s.minutes)}` : ''} · <Num>{s.day}</Num></span>
        <CalcLine kind={s.kind} minutes={s.minutes} calc={s.calc} />
      </div>
      {canManage ? (
        <div className="hr-item__decide">
          <AmountField label="سيُخصم من حسابه" value={amount} onChange={setAmount} currency={s.currency} />
          <input className="hr-item__note" aria-label="ملاحظة" placeholder="ملاحظة / سبب" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="hr-btn hr-btn--small hr-btn--ok" disabled={busy} onClick={() => decide('approve')}>اعتماد</button>
          <button type="button" className="hr-btn hr-btn--small hr-btn--danger" disabled={busy} onClick={() => decide('cancel')}>إلغاء</button>
          {error && <p className="hr-error" role="alert">{error}</p>}
        </div>
      ) : <span className="hr-chip hr-chip--red"><Num>{money(s.amount, s.currency)}</Num></span>}
    </li>
  );
};

const Review = ({ canManage }: { canManage: boolean }) => {
  const { data, error, load } = useLoad<{ requests: HrRequest[], suggestions: Suggestion[] }>('hr/review');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');

  const act = (id: string, url: string) => async (body: any) => {
    setBusy(id);
    setActionError('');
    try { await api.post(url, body); await load(); hrReviewChanged(); } catch (e) { setActionError(requestError(e, 'تعذّر الحفظ')); } finally { setBusy(''); }
  };

  const requests = data?.requests || [];
  const suggestions = data?.suggestions || [];
  if (!data && !error) return <section className="hr-box"><Skeleton rows={5} /></section>;
  return (
    <>
      {error && <p className="hr-error">{error}</p>}
      {actionError && <p className="hr-error" role="alert">{actionError}</p>}
      <section className="hr-box" aria-label="الطلبات">
        <h2>الطلبات ({requests.length})</h2>
        {!requests.length && <p className="hr-muted">لا توجد طلبات تنتظر.</p>}
        <ul className="hr-list">
          {requests.map((r) => (r.kind === 'overtime'
            ? <OvertimeItem key={r._id} r={r} canManage={canManage} busy={busy === r._id} act={act(r._id, `hr/requests/${r._id}/decide`)} />
            : <RequestItem key={r._id} r={r} canManage={canManage} busy={busy === r._id} act={act(r._id, `hr/requests/${r._id}/decide`)} />))}
        </ul>
      </section>

      <section className="hr-box" aria-label="الخصومات المقترحة">
        <h2>الخصومات المقترحة ({suggestions.length})</h2>
        <p className="hr-muted">يحسبها النظام كل ليلة لليوم الذي انتهى. لا يُكتب شيء في المحاسبة إلا بعد الاعتماد. المبلغ في الخانة هو ما سيُخصم، وتقدر تزيده أو تنقصه (رقم صحيح).</p>
        {!suggestions.length && <p className="hr-muted">لا توجد خصومات تنتظر.</p>}
        <ul className="hr-list">
          {suggestions.map((s) => <SuggestionItem key={s._id} s={s} canManage={canManage} busy={busy === s._id} act={act(s._id, `hr/suggestions/${s._id}/decide`)} />)}
        </ul>
      </section>
    </>
  );
};

// A permission or leave: no money, accept or refuse
const RequestItem = ({ r, canManage, busy, act }: { r: HrRequest, canManage: boolean, busy: boolean, act: (body: any) => void }) => {
  const [note, setNote] = useState('');
  return (
    <li className="hr-item">
      <div className="hr-item__main">
        <span className="hr-item__title">{r.name} · {REQUEST_TEXT[r.kind]} · <Num>{r.day}{r.to && r.to !== r.day ? ` → ${r.to}` : ''}</Num>{r.from && <> · <Num>{r.from} – {r.until}</Num> ({minutesText(r.minutes)})</>}</span>
        <span className="hr-item__sub">{r.reason}{r.attachment && <> · <a href={r.attachment} target="_blank" rel="noreferrer">التقرير</a></>}</span>
        {r.kind === 'permission' && <span className="hr-item__sub">لا مال فيه: إذا قبلته لا يُحسب هذا الوقت تأخيراً ولا خروجاً مبكراً.</span>}
      </div>
      {canManage && (
        <div className="hr-item__decide">
          <input className="hr-item__note" aria-label="ملاحظة" placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="hr-btn hr-btn--small hr-btn--ok" disabled={busy} onClick={() => act({ approve: true, note })}>قبول</button>
          <button type="button" className="hr-btn hr-btn--small hr-btn--danger" disabled={busy} onClick={() => act({ approve: false, note })}>رفض</button>
        </div>
      )}
    </li>
  );
};

const HrAdmin = () => {
  const access = useStaffAccess();
  const canManage = access.full || access.can('hr_manage');
  // The settings are the owner's and the admin's only (owner 2026-12-19); the API refuses the rest too
  const canSettings = access.full;
  const [tab, setTab] = useState<Tab>('today');
  const pending = useHrReviewCount();
  const attendanceOn = useAttendanceOn();
  const tabs: [Tab, string][] = [['today', 'اليوم الآن'], ['review', 'للمراجعة'], ['people', 'الموظفون'], ['logs', 'السجلات'], ...(canSettings ? [['settings', 'الإعدادات']] as [Tab, string][] : [])];
  return (
    <div className="hr-page">
      <div className="hr-head"><h1>الموارد البشرية</h1>{!canManage && <span className="hr-chip">عرض فقط</span>}</div>
      {attendanceOn === false && (
        <div className="hr-off-note" role="status">
          نظام الحضور مطفأ: الموظفون لا يسجّلون حضورهم ولا تُقترح خصومات. سجل الدخول والنشاط يعملان.
          {canSettings && <button type="button" className="hr-link" onClick={() => setTab('settings')}>شغّله من الإعدادات</button>}
        </div>
      )}
      <div className="hr-tabs hr-noprint" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}{key === 'review' && pending ? <span className="hr-count">{pending}</span> : null}
          </button>
        ))}
      </div>
      {tab === 'today' && <Today />}
      {tab === 'review' && <Review canManage={canManage} />}
      {tab === 'people' && <HrPeople canManage={canManage} />}
      {tab === 'logs' && <HrLogs canManage={canManage} />}
      {tab === 'settings' && canSettings && <HrSettings canManage={canSettings} />}
    </div>
  );
};

export default HrAdmin;
