import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, LogIn, LogOut, MapPinOff } from 'lucide-react';
import { useAttendance } from './useAttendance';
import './hr.scss';

// HR (owner 2026-12-19): the attendance panel on the right of every page. Until the person checks in
// it stays open with «وصلت». Once they check in it goes away (owner: no badge while working) and comes
// back only 5 minutes before the end of the day, if they have not checked out. Hidden on days off and
// for people without hours; checking in again after leaving is on the «حضوري» page.
const nowMinutes = () => {
  const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tripoli' });
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const toMinutes = (hm?: string) => {
  const [h, m] = String(hm || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

// One browser notification a day per reason, only while the admin is open
const notifyOnce = (key: string, body: string) => {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const id = `hr-notified-${key}-${new Date().toDateString()}`;
    if (localStorage.getItem(id)) return;
    localStorage.setItem(id, '1');
    // eslint-disable-next-line no-new
    new Notification('إكسيوس: الحضور', { body });
  } catch { /* not supported */ }
};

const AttendanceWidget = () => {
  const { me, busy, error, punch, placeNote, clearPlaceNote } = useAttendance();
  const [minute, setMinute] = useState(nowMinutes());
  const [later, setLater] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setMinute(nowMinutes()), 30 * 1000);
    return () => clearInterval(t);
  }, []);

  const end = toMinutes(me?.rule?.end);
  const start = toMinutes(me?.rule?.start);
  const nearEnd = me?.status === 'in' && end != null && minute >= end - 5;
  const late = me?.status === 'out' && start != null && minute - start >= (me?.remind?.afterMinutes ?? 10);
  useEffect(() => {
    if (!me?.widget || !me.remind?.enabled) return;
    if (late) notifyOnce('in', 'لم تسجّل وصولك اليوم بعد.');
    if (nearEnd) notifyOnce('out', 'قارب دوامك على الانتهاء، لا تنسَ تسجيل خروجك.');
  }, [late, nearEnd, me]);

  if (!me?.widget) return null;

  const doPunch = async (action: 'in' | 'out') => {
    try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ }
    await punch(action);
  };

  // Before check in: always. While working: only from 5 minutes before the end, until «ليس الآن».
  if (placeNote) {
    return (
      <aside className="hr-widget hr-widget--open hr-widget--note" role="region" aria-label="الحضور">
        <div className="hr-widget__head"><MapPinOff size={18} /><strong>بدون موقع</strong></div>
        <p className="hr-widget__hours">{placeNote}</p>
        <button type="button" className="hr-widget__big" onClick={clearPlaceNote}>حسناً</button>
      </aside>
    );
  }
  if (!(me.status === 'out' || (nearEnd && !later))) return null;
  return (
    <aside className={`hr-widget hr-widget--open${late ? ' hr-widget--late' : ''}`} role="region" aria-label="الحضور">
      <div className="hr-widget__head">
        <Clock size={18} />
        <strong>{me.status === 'out' ? 'لم تسجّل وصولك اليوم' : 'قارب دوامك على الانتهاء'}</strong>
      </div>
      {me.rule?.start && <p className="hr-widget__hours">دوامك اليوم <bdi dir="ltr">{me.rule.start} – {me.rule.end}</bdi></p>}
      {me.status === 'out'
        ? <button type="button" className="hr-widget__big" disabled={busy} onClick={() => doPunch('in')}><LogIn size={18} /> {busy ? 'جاري التسجيل…' : 'وصلت'}</button>
        : <button type="button" className="hr-widget__big hr-widget__big--out" disabled={busy} onClick={() => doPunch('out')}><LogOut size={18} /> {busy ? 'جاري التسجيل…' : 'خرجت'}</button>}
      {me.status === 'in' && <button type="button" className="hr-widget__later" onClick={() => setLater(true)}>ليس الآن</button>}
      {error && <p className="hr-widget__error">{error}</p>}
      <Link className="hr-widget__link" to="/attendance">صفحة حضوري</Link>
    </aside>
  );
};

export default AttendanceWidget;
