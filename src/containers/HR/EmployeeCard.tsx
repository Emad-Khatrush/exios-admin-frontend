import { Printer } from 'lucide-react';
import { Card } from './types';
import { kindText, minutesText, money, Num, PLAN_TEXT, REQUEST_TEXT, STATUS_TEXT, usePaged, WHY_OFF } from './shared';

// HR (owner 2026-12-19): one employee's month — salary, commissions, overtime, deductions, loan,
// expected net, attendance. Its pieces are shown as sections on the admin's employee page and together
// on «حضوري» and in the printed month report.

const loanText = (card: Card) => (card.loan && (card.loan.LYD || card.loan.USD)
  ? [card.loan.LYD ? `${money(card.loan.LYD)} LYD` : '', card.loan.USD ? `${money(card.loan.USD)} USD` : ''].filter(Boolean).join(' · ')
  : '0');

export const MoneyStats = ({ card }: { card: Card }) => {
  const c = card.currency;
  return (
    <>
      <dl className="hr-stats">
        <div><dt>الراتب الحالي</dt><dd><Num>{money(card.salary, c)}</Num></dd></div>
        <div><dt>العمولات هذا الشهر</dt><dd className="is-good"><Num>{money(card.commissions.total, c)}</Num></dd></div>
        <div><dt>الإضافي المعتمد</dt><dd className="is-good"><Num>{money(card.overtime.total, card.overtime.currency || c)}</Num></dd></div>
        <div><dt>الخصومات المعتمدة</dt><dd className={card.deductions.total ? 'is-bad' : ''}><Num>{money(card.deductions.total, c)}</Num></dd></div>
        <div><dt>السلفة المتبقية</dt><dd><Num>{loanText(card)}</Num></dd></div>
        <div className="hr-stats__main"><dt>صافي الراتب المتوقع</dt><dd className="is-main"><Num>{money(card.expectedNet, c)}</Num></dd></div>
      </dl>
      <p className="hr-muted">صافي الراتب = الراتب − الخصومات. العمولات والإضافي تُصرف بجانبه، وقسط السلفة يُخصم عند الصرف من المحاسبة.</p>
    </>
  );
};

export const AttendanceStats = ({ card }: { card: Card }) => {
  const s = card.attendance.stats;
  return (
    <dl className="hr-stats">
      <div><dt>أيام العمل</dt><dd><Num>{s.workDays}</Num></dd></div>
      <div><dt>حضر</dt><dd className="is-good"><Num>{s.present}</Num></dd></div>
      <div><dt>غياب</dt><dd className={s.absent ? 'is-bad' : ''}><Num>{s.absent}</Num></dd></div>
      <div><dt>التأخير</dt><dd className={s.lateMinutes ? 'is-bad' : ''}>{minutesText(s.lateMinutes)} <span className="hr-muted">({s.lateDays} يوم)</span></dd></div>
      <div><dt>الأذونات</dt><dd><Num>{s.permissions}</Num></dd></div>
      <div><dt>أيام الإجازة</dt><dd><Num>{s.leaveDays}</Num></dd></div>
      {s.open > 0 && <div><dt>أيام بلا خروج</dt><dd className="is-bad"><Num>{s.open}</Num></dd></div>}
    </dl>
  );
};

export const MovesTable = ({ card, all }: { card: Card, all?: boolean }) => {
  const rows = [...card.deductions.rows.map((r) => ({ ...r, t: 'خصم' })), ...card.overtime.rows.map((r) => ({ ...r, t: 'إضافي' })), ...card.commissions.rows.map((r) => ({ ...r, t: 'عمولة' }))]
    .sort((a, b) => b.day.localeCompare(a.day));
  const { visible, More } = usePaged(rows, all ? 100000 : 30);
  if (!rows.length) return <p className="hr-empty">لا توجد حركات هذا الشهر.</p>;
  return (
    <>
      <div className="hr-table-wrap">
        <table className="hr-table">
          <thead><tr><th>اليوم</th><th>النوع</th><th>المبلغ</th><th>السبب</th><th>الحالة</th></tr></thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r._id}>
                <td><Num>{r.day}</Num></td>
                <td><span className={`hr-chip ${r.t === 'خصم' ? 'hr-chip--red' : 'hr-chip--green'}`}>{r.t}</span></td>
                <td><Num>{money(r.amount, r.currency)}</Num></td>
                <td>{r.reason}</td>
                <td>{r.paid ? 'صُرف' : 'لم يُصرف بعد'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <More />
    </>
  );
};

export const DaysTable = ({ card, all }: { card: Card, all?: boolean }) => {
  const { visible, More } = usePaged(card.attendance.days, all ? 100000 : 31);
  return (
    <>
      <div className="hr-table-wrap">
        <table className="hr-table">
          <thead><tr><th>اليوم</th><th>الدوام</th><th>الدخول والخروج</th><th>تأخير</th><th>خروج مبكر</th><th>ملاحظة</th></tr></thead>
          <tbody>
            {visible.map((d) => {
              const off = d.rule.kind === 'off';
              return (
                <tr key={d.day} className={off ? 'is-off' : d.absent || d.late ? 'is-bad' : ''}>
                  <td><Num>{d.day}</Num></td>
                  <td>{off ? WHY_OFF[d.rule.why || ''] || 'عطلة' : d.rule.start ? <Num>{d.rule.start} – {d.rule.end}</Num> : 'مرن'}</td>
                  <td>{d.punches.length ? d.punches.map((p, i) => (
                    <span key={i} style={{ display: 'block' }}>
                      <Num>{p.in || '—'} → {p.out || '…'}</Num>
                      {p.outside && <span className="hr-chip hr-chip--red" style={{ marginInlineStart: 6 }}>خارج المكتب</span>}
                    </span>
                  )) : '—'}</td>
                  <td>{d.late ? minutesText(d.late) : ''}</td>
                  <td>{d.early ? minutesText(d.early) : ''}</td>
                  <td>{d.absent ? <span className="hr-chip hr-chip--red">غياب</span> : d.open ? <span className="hr-chip hr-chip--amber">لم يسجّل الخروج</span> : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <More />
    </>
  );
};

export const RequestsList = ({ card }: { card: Card }) => {
  if (!card.requests.length) return <p className="hr-empty">لا توجد طلبات هذا الشهر.</p>;
  return (
    <ul className="hr-list">
      {card.requests.map((r) => (
        <li key={r._id} className="hr-item"><div className="hr-item__main">
          <span className="hr-item__title">{REQUEST_TEXT[r.kind]} · <Num>{r.day}{r.to && r.to !== r.day ? ` → ${r.to}` : ''}</Num>{r.from && <> · <Num>{r.from} – {r.until}</Num></>}{r.amount ? <> · <Num>{money(r.amount)}</Num></> : null}</span>
          <span className="hr-item__sub">{r.reason}{r.note ? ` · رد المدير: ${r.note}` : ''}</span>
        </div><span className={`hr-chip ${r.status === 'approved' ? 'hr-chip--green' : r.status === 'pending' ? 'hr-chip--amber' : 'hr-chip--red'}`}>{STATUS_TEXT[r.status]}</span></li>
      ))}
    </ul>
  );
};

export const CanceledList = ({ card }: { card: Card }) => {
  const rows = card.suggestions.filter((x) => x.status === 'canceled');
  if (!rows.length) return null;
  return (
    <ul className="hr-list">
      {rows.map((x) => (
        <li key={x._id} className="hr-item"><div className="hr-item__main">
          <span className="hr-item__title">{kindText(x.kind)} · <Num>{x.day}</Num> · <Num>{money(x.amount, x.currency)}</Num></span>
          <span className="hr-item__sub">{x.history?.slice(-1)[0]?.note || ''}</span>
        </div><span className="hr-chip">أُلغي</span></li>
      ))}
    </ul>
  );
};

// The whole month on one page: «حضوري», and the printed report (all rows, no «show more»)
type Props = { card: Card, forAdmin?: boolean, onMonth?: (month: string) => void, print?: boolean }
const EmployeeCard = ({ card, forAdmin, onMonth, print }: Props) => (
  <section className="hr-box" aria-label="كرت الموظف">
    <div className="hr-head">
      <h2>{card.user.name} {card.user.customerId && <span className="hr-muted">· {card.user.customerId}</span>}</h2>
      <div className="hr-noprint" style={{ display: 'flex', gap: 8 }}>
        {onMonth && <input type="month" aria-label="الشهر" value={card.month} onChange={(e) => e.target.value && onMonth(e.target.value)} className="hr-btn" />}
        <button type="button" className="hr-btn" onClick={() => window.print()}><Printer size={15} /> تقرير الشهر PDF</button>
      </div>
    </div>
    <p className="hr-muted">
      الشهر <Num>{card.month}</Num>
      {card.plan ? ` · نظام الدوام: ${PLAN_TEXT[card.plan.type]}` : ' · لم يُحدَّد له نظام دوام'}
      {!card.accounting && ' · غير مسجّل في المحاسبة (لا راتب)'}
    </p>
    <MoneyStats card={card} />
    <h3 className="hr-section-title">الحضور هذا الشهر</h3>
    <AttendanceStats card={card} />
    {(card.deductions.rows.length > 0 || card.overtime.rows.length > 0 || card.commissions.rows.length > 0) && (
      <><h3 className="hr-section-title">سجل الحركات</h3><MovesTable card={card} all={print} /></>
    )}
    {forAdmin && card.suggestions.some((x) => x.status === 'canceled') && <><h3 className="hr-section-title">خصومات أُلغيت</h3><CanceledList card={card} /></>}
    <h3 className="hr-section-title">الأيام</h3>
    <DaysTable card={card} all={print} />
    {forAdmin && card.requests.length > 0 && <><h3 className="hr-section-title">الطلبات</h3><RequestsList card={card} /></>}
  </section>
);

export default EmployeeCard;
