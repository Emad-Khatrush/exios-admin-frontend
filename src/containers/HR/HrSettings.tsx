import { FormEvent, useEffect, useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import { useLoad } from './useLoad';
import { locateHere, Num, parsePlace, PLACE_ERRORS, WEEKDAYS } from './shared';
import { reloadAttendance } from './useAttendance';
import { Hours, Settings } from './types';

// HR (owner 2026-12-19): office hours and location, grace, overtime rate, reminder, the leave switch,
// official holidays
type Holiday = { _id: string, day: string, name?: string }

const HrSettings = ({ canManage }: { canManage: boolean }) => {
  const { data, error, load } = useLoad<{ settings: Settings, holidays: Holiday[] }>('hr/settings');
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean, text: string } | null>(null);
  const [hDay, setHDay] = useState('');
  const [hName, setHName] = useState('');
  // Per office: the status of locating / saving its place, and the pasted Google Maps link
  const [placeMsg, setPlaceMsg] = useState<Record<string, { ok: boolean, text: string } | undefined>>({});
  const [pasted, setPasted] = useState<Record<string, string>>({});
  const [locating, setLocating] = useState('');
  const [switching, setSwitching] = useState(false);
  useEffect(() => { if (data) setS(data.settings); }, [data]);
  if (!s) return <p className="hr-muted">{error || 'جاري التحميل…'}</p>;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try { await api.update('hr/settings', s); setMsg({ ok: true, text: 'حُفظت الإعدادات.' }); load(); } catch (err) { setMsg({ ok: false, text: requestError(err, 'تعذّر الحفظ') }); } finally { setBusy(false); }
  };
  const setOffice = (code: string, patch: any) => setS({ ...s, offices: { ...s.offices, [code]: { ...s.offices[code], ...patch } } });
  const setDay = (code: string, i: number, h: Hours | null) => {
    const days = { ...s.offices[code].days };
    if (h) days[String(i)] = h; else delete days[String(i)];
    setOffice(code, { days });
  };
  // The office's place is saved at once (no need to scroll to «حفظ الإعدادات»)
  const savePlace = async (code: string, point: { lat: number, lng: number }, note = '') => {
    const next = { ...s, offices: { ...s.offices, [code]: { ...s.offices[code], lat: point.lat, lng: point.lng } } };
    setS(next);
    try {
      await api.update('hr/settings', next);
      setPlaceMsg((m) => ({ ...m, [code]: { ok: true, text: `حُفظ موقع المكتب: ${point.lat}, ${point.lng}${note}` } }));
    } catch (err) {
      setPlaceMsg((m) => ({ ...m, [code]: { ok: false, text: requestError(err, 'تعذّر حفظ الموقع') } }));
    }
  };
  const here = async (code: string) => {
    setLocating(code);
    setPlaceMsg((m) => ({ ...m, [code]: undefined }));
    const res = await locateHere();
    setLocating('');
    if ('error' in res) { setPlaceMsg((m) => ({ ...m, [code]: { ok: false, text: PLACE_ERRORS[res.error] || PLACE_ERRORS.timeout } })); return; }
    const p = res.place;
    await savePlace(code, { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }, p.accuracy > 100 ? ` (الدقة تقريبية ± ${p.accuracy} م: تأكد أو الصق الموقع من خرائط Google)` : '');
  };
  const applyPasted = (code: string) => {
    const point = parsePlace(pasted[code] || '');
    if (!point) { setPlaceMsg((m) => ({ ...m, [code]: { ok: false, text: 'لم أفهم الموقع. الصق رابط المكان من خرائط Google، أو رقمين مثل: 32.8872, 13.1913' } })); return; }
    setPasted((x) => ({ ...x, [code]: '' }));
    savePlace(code, point);
  };
  const addHoliday = async () => {
    try { await api.post('hr/holidays', { day: hDay, name: hName }); setHDay(''); setHName(''); load(); } catch (err) { setMsg({ ok: false, text: requestError(err, 'تعذّر الحفظ') }); }
  };
  // The attendance switch is saved at once, alone (owner 2026-12-19: off until everything is set up)
  const setEnabled = async (enabled: boolean) => {
    setSwitching(true);
    setMsg(null);
    try {
      const res: any = await api.update('hr/settings', { enabled });
      setS({ ...s, enabled: res.data.enabled, enabledFrom: res.data.enabledFrom });
      reloadAttendance();
    } catch (err) { setMsg({ ok: false, text: requestError(err, 'تعذّر الحفظ') }); } finally { setSwitching(false); }
  };
  const removeHoliday = async (id: string) => { try { await api.delete(`hr/holidays/${id}`, {}); load(); } catch (err) { setMsg({ ok: false, text: requestError(err, 'تعذّر الحذف') }); } };

  return (
    <>
      <section className={`hr-box hr-switch${s.enabled ? ' is-on' : ''}`} aria-label="تشغيل نظام الحضور">
        <div>
          <h2>نظام الحضور والخصومات: {s.enabled ? 'يعمل' : 'مطفأ'}</h2>
          {s.enabled
            ? <p className="hr-muted">يعمل منذ <Num>{s.enabledFrom || ''}</Num>: الموظفون يرون «حضوري» ويسجّلون وصولهم وخروجهم ويرسلون الطلبات، والخصومات تُقترح كل ليلة.</p>
            : <p className="hr-muted">لا يرى الموظفون «حضوري» ولا شريط «وصلت»، ولا تُقترح خصومات. سجل الدخول للنظام والنشاط يُسجَّلان عادي. اضبط نظام الدوام لكل موظف وموقع المكتب ثم شغّله، ويبدأ الحساب من يوم التشغيل.</p>}
        </div>
        <button type="button" className={s.enabled ? 'hr-btn' : 'hr-btn hr-btn--main'} disabled={switching} onClick={() => setEnabled(!s.enabled)}>
          {switching ? 'جاري الحفظ…' : s.enabled ? 'إيقاف النظام' : 'تشغيل النظام'}
        </button>
      </section>
      <form className="hr-box hr-form" onSubmit={save} aria-label="إعدادات الموارد البشرية">
        <fieldset disabled={!canManage} style={{ display: 'contents' }}>
          <h2 className="hr-form__wide">القواعد</h2>
          <label>السماح في التأخير (دقيقة)<input type="number" min={0} max={120} value={s.graceMinutes} onChange={(e) => setS({ ...s, graceMinutes: Number(e.target.value) })} /></label>
          <label>سعر ساعة الإضافي ({s.overtimeCurrency || 'LYD'})<input type="number" min={0} step={1} value={s.overtimeHourly ?? ''} onChange={(e) => setS({ ...s, overtimeHourly: Number(e.target.value) })} /></label>
          <label>التذكير بعد بداية الدوام (دقيقة)<input type="number" min={0} max={120} value={s.reminderMinutes} onChange={(e) => setS({ ...s, reminderMinutes: Number(e.target.value) })} /></label>

          <h2 className="hr-form__wide" style={{ marginTop: 8 }}>الإجازات السنوية والمرضية</h2>
          <label className="hr-form__check"><input type="checkbox" checked={s.leave.enabled} onChange={(e) => setS({ ...s, leave: { ...s.leave, enabled: e.target.checked } })} /> مفعّلة (تظهر للموظفين)</label>
          <label>أيام الإجازة السنوية<input type="number" min={0} max={365} value={s.leave.annualDays} onChange={(e) => setS({ ...s, leave: { ...s.leave, annualDays: Number(e.target.value) } })} /></label>
          <label>أيام الإجازة المرضية<input type="number" min={0} max={365} value={s.leave.sickDays} onChange={(e) => setS({ ...s, leave: { ...s.leave, sickDays: Number(e.target.value) } })} /></label>

          {Object.entries(s.offices).map(([code, o]) => (
            <div key={code} className="hr-form__wide hr-form" style={{ borderTop: '1px solid #e4e7ec', paddingTop: 12 }}>
              <h2 className="hr-form__wide">مكتب {o.label}</h2>
              <label>خط العرض<input value={o.lat ?? ''} onChange={(e) => setOffice(code, { lat: e.target.value === '' ? null : e.target.value })} /></label>
              <label>خط الطول<input value={o.lng ?? ''} onChange={(e) => setOffice(code, { lng: e.target.value === '' ? null : e.target.value })} /></label>
              <label>المسافة المسموحة (متر)<input type="number" min={20} max={5000} value={o.radius} onChange={(e) => setOffice(code, { radius: Number(e.target.value) })} /></label>
              <div className="hr-form__wide hr-place">
                <button type="button" className="hr-btn" disabled={locating === code} onClick={() => here(code)}><MapPin size={15} /> {locating === code ? 'جاري تحديد الموقع…' : 'موقعي الآن هو المكتب'}</button>
                <span className="hr-muted">أو</span>
                <input aria-label={`موقع مكتب ${o.label} من خرائط Google`} placeholder="الصق رابط خرائط Google أو: 32.8872, 13.1913" value={pasted[code] || ''} onChange={(e) => { const v = e.target.value; setPasted((x) => ({ ...x, [code]: v })); }} />
                <button type="button" className="hr-btn" disabled={!(pasted[code] || '').trim()} onClick={() => applyPasted(code)}>استعمل هذا الموقع</button>
                {o.lat != null && o.lng != null && <a className="hr-muted" href={`https://www.google.com/maps?q=${o.lat},${o.lng}`} target="_blank" rel="noreferrer">افتح الموقع المحفوظ على الخريطة</a>}
              </div>
              {placeMsg[code] && <p className={`hr-form__wide ${placeMsg[code]!.ok ? 'hr-ok' : 'hr-error'}`} role="status">{placeMsg[code]!.text}</p>}
              {o.lat == null && !placeMsg[code] && <p className="hr-muted hr-form__wide">بدون موقع للمكتب لا يُتحقق من مكان التسجيل.</p>}
              <div className="hr-form__wide hr-days">
                {WEEKDAYS.map((name, i) => {
                  const h = o.days?.[String(i)];
                  return (
                    <div key={i} className="hr-day">
                      <label className="hr-form__check"><input type="checkbox" checked={!!h} onChange={(e) => setDay(code, i, e.target.checked ? { start: '09:00', end: '17:00' } : null)} /> {name}</label>
                      {h ? <>
                        <input type="time" aria-label={`${name} من`} value={h.start} onChange={(e) => setDay(code, i, { ...h, start: e.target.value })} />
                        <input type="time" aria-label={`${name} إلى`} value={h.end} onChange={(e) => setDay(code, i, { ...h, end: e.target.value })} />
                      </> : <span className="hr-muted">عطلة</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {canManage && (
            <div className="hr-form__wide" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <button type="submit" className="hr-btn hr-btn--main" disabled={busy}>حفظ الإعدادات</button>
              {msg && <p className={msg.ok ? 'hr-ok' : 'hr-error'} role="status">{msg.text}</p>}
            </div>
          )}
        </fieldset>
      </form>

      <section className="hr-box" aria-label="العطل الرسمية">
        <h2>العطل الرسمية</h2>
        <p className="hr-muted">لا يُحسب فيها تأخير ولا غياب على أحد.</p>
        {canManage && (
          <div className="hr-form" style={{ marginBottom: 12 }}>
            <label>اليوم<input type="date" value={hDay} onChange={(e) => setHDay(e.target.value)} /></label>
            <label>الاسم<input value={hName} onChange={(e) => setHName(e.target.value)} placeholder="مثلاً: عيد الأضحى" /></label>
            <button type="button" className="hr-btn hr-btn--main" disabled={!hDay} onClick={addHoliday}>إضافة</button>
          </div>
        )}
        <ul className="hr-list">
          {(data?.holidays || []).map((h) => (
            <li key={h._id} className="hr-item">
              <div className="hr-item__main"><span className="hr-item__title"><Num>{h.day}</Num> {h.name && `· ${h.name}`}</span></div>
              {canManage && <button type="button" className="hr-btn hr-btn--small hr-btn--danger" aria-label="حذف العطلة" onClick={() => removeHoliday(h._id)}><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
};

export default HrSettings;
