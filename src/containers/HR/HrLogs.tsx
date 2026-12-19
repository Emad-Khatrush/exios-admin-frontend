import { useState } from 'react';
import { useLoad } from './useLoad';
import { distanceText, minutesText, Num, PLACE_ERROR_SHORT, Skeleton, usePaged } from './shared';

// HR (owner 2026-12-19): attendance log, login log and daily activity, for a date range
type AttRow = { _id: string, name: string, day: string, punches: { in: string | null, out: string | null, inPlace: any, outPlace: any, byAdmin: boolean }[], history: { at: string, note?: string }[] }
type LoginRow = { _id: string, name: string, username?: string, at: string, event: string, ok: boolean, reason?: string, ip?: string, userAgent?: string }
type ActRow = { user: string, name: string, day: string, first: string | null, last: string | null, minutes: number, checkIn: string | null, gap: number | null }
type View = 'attendance' | 'logins' | 'activity';

const dayOffset = (n: number) => {
  const d = new Date(Date.now() - n * 86400000);
  return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
};
const REASON: Record<string, string> = { password: 'كلمة مرور خطأ', unknown: 'اسم غير موجود', locked: 'الحساب مقفول', canceled: 'الحساب موقوف' };
const device = (ua?: string) => {
  if (!ua) return '';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '';
  return [os, br].filter(Boolean).join(' · ');
};
const timeTripoli = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Tripoli', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const HrLogs = (_: { canManage: boolean }) => {
  const [view, setView] = useState<View>('attendance');
  // Today only to start with; choose another range if needed (owner 2026-12-19)
  const [from, setFrom] = useState(dayOffset(0));
  const [to, setTo] = useState(dayOffset(0));
  const [failed, setFailed] = useState(false);
  const qs = `from=${from}&to=${to}`;
  const att = useLoad<{ rows: AttRow[] }>(view === 'attendance' ? `hr/attendance?${qs}` : null);
  const logins = useLoad<{ rows: LoginRow[] }>(view === 'logins' ? `hr/logins?${qs}${failed ? '&failedOnly=true' : ''}` : null);
  const act = useLoad<{ rows: ActRow[] }>(view === 'activity' ? `hr/activity?${qs}` : null);
  const error = att.error || logins.error || act.error;
  const current = view === 'attendance' ? att : view === 'logins' ? logins : act;
  const attRows = usePaged(att.data?.rows || [], 50);
  const loginRows = usePaged(logins.data?.rows || [], 50);
  const actRows = usePaged(act.data?.rows || [], 50);
  const empty = current.data && !(current.data as any).rows?.length;

  return (
    <section className="hr-box" aria-label="السجلات">
      <div className="hr-head" style={{ marginBottom: 12 }}>
        <div className="hr-tabs" role="tablist" style={{ borderBottom: 0 }}>
          {([['attendance', 'سجل الحضور'], ['logins', 'سجل الدخول'], ['activity', 'النشاط']] as [View, string][]).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}>{label}</button>
          ))}
        </div>
        <div className="hr-form" style={{ gridTemplateColumns: 'repeat(3, auto)' }}>
          <label>من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {view === 'logins' && <label className="hr-form__check"><input type="checkbox" checked={failed} onChange={(e) => setFailed(e.target.checked)} /> الفاشلة فقط</label>}
        </div>
      </div>
      {error && <p className="hr-error">{error}</p>}
      {!current.data && !error && <Skeleton rows={6} />}
      {empty && <p className="hr-empty">لا يوجد شيء في هذه الفترة.</p>}

      {view === 'attendance' && !empty && (
        <div className={`hr-table-wrap${current.loading ? ' hr-reloading' : ''}`}><table className="hr-table">
          <thead><tr><th>اليوم</th><th>الموظف</th><th>الدخول والخروج</th><th>ملاحظات</th></tr></thead>
          <tbody>
            {attRows.visible.map((r) => (
              <tr key={r._id}>
                <td><Num>{r.day}</Num></td>
                <td>{r.name}</td>
                <td>{r.punches.map((p, i) => (
                  <span key={i} style={{ display: 'block' }}>
                    <Num>{p.in || '—'} → {p.out || '…'}</Num>
                    {(p.inPlace?.inside === false || p.outPlace?.inside === false) && <span className="hr-chip hr-chip--red" style={{ marginInlineStart: 4 }}>خارج المكتب{(p.inPlace?.distance ?? p.outPlace?.distance) ? <> (<Num>{distanceText(p.inPlace?.distance ?? p.outPlace?.distance)}</Num>)</> : ''}</span>}
                    {p.inPlace && p.inPlace.inside == null && !p.byAdmin && <span className="hr-chip hr-chip--amber" style={{ marginInlineStart: 4 }}>بدون موقع{p.inPlace.error ? `: ${PLACE_ERROR_SHORT[p.inPlace.error] || p.inPlace.error}` : ''}</span>}
                    {p.byAdmin && <span className="hr-chip" style={{ marginInlineStart: 4 }}>بيد المدير</span>}
                  </span>
                ))}</td>
                <td>{r.history.map((h) => h.note).filter(Boolean).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {view === 'attendance' && <attRows.More />}

      {view === 'logins' && !empty && (
        <div className={`hr-table-wrap${current.loading ? ' hr-reloading' : ''}`}><table className="hr-table">
          <thead><tr><th>الوقت</th><th>الموظف</th><th>الحدث</th><th>النتيجة</th><th>الجهاز</th><th>عنوان الإنترنت</th></tr></thead>
          <tbody>
            {loginRows.visible.map((r) => (
              <tr key={r._id} className={r.ok === false ? 'is-bad' : ''}>
                <td><Num>{timeTripoli(r.at)}</Num></td>
                <td>{r.name || r.username || '—'}</td>
                <td>{r.event === 'logout' ? 'خروج' : 'دخول'}</td>
                <td>{r.ok === false ? <span className="hr-chip hr-chip--red">فشل{r.reason ? `: ${REASON[r.reason] || r.reason}` : ''}</span> : <span className="hr-chip hr-chip--green">نجح</span>}</td>
                <td>{device(r.userAgent)}</td>
                <td><Num>{r.ip || ''}</Num></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {view === 'logins' && <loginRows.More />}

      {view === 'activity' && !empty && (
        <>
          <p className="hr-muted">النشاط = استعمال النظام فقط. «الفرق» هو الوقت بين تسجيل الوصول وأول نشاط على النظام.</p>
          <div className="hr-table-wrap"><table className="hr-table">
            <thead><tr><th>اليوم</th><th>الموظف</th><th>سجّل الوصول</th><th>أول نشاط</th><th>آخر نشاط</th><th>وقت العمل على النظام</th><th>الفرق</th></tr></thead>
            <tbody>
              {actRows.visible.map((r) => (
                <tr key={`${r.user}:${r.day}`}>
                  <td><Num>{r.day}</Num></td>
                  <td>{r.name}</td>
                  <td><Num>{r.checkIn || '—'}</Num></td>
                  <td><Num>{r.first || '—'}</Num></td>
                  <td><Num>{r.last || '—'}</Num></td>
                  <td>{minutesText(r.minutes)}</td>
                  <td>{r.gap != null && r.gap >= 30 ? <span className="hr-chip hr-chip--amber">{minutesText(r.gap)}</span> : r.gap != null ? minutesText(Math.max(0, r.gap)) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <actRows.More />
        </>
      )}
    </section>
  );
};

export default HrLogs;
