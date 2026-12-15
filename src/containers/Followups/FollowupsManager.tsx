import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, MenuItem, Skeleton, Switch, Tab, Tabs, TextField } from '@mui/material';
import { CITY_TEXT } from '../CustomerAnalytics/format';
import { Users } from 'lucide-react';
import moment from 'moment';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import SectionGuide from '../CustomerAnalytics/SectionGuide';
import '../CustomerAnalytics/customerAnalytics.scss';
import './followups.scss';
import { RESULTS_GUIDE, STAFF_GUIDE } from './guides';
import { Num, pct, REASON_TEXT, StatusBadge } from './shared';
import { Campaign, Overview, Settings, Task } from './types';

type TabKey = 'results' | 'staff' | 'tasks' | 'campaigns' | 'settings';
const time = (v?: string | null) => (v ? moment(v).format('DD/MM/YYYY HH:mm') : '—');
const day = (v?: string | null) => (v ? moment(v).format('DD/MM/YYYY') : '—');
const lift = (points: number | null) => (points == null ? '—' : `${points > 0 ? '+' : ''}${points} نقطة`);
const createdText = (created?: Record<string, number>) => {
  const parts = Object.entries(created || {}).map(([reason, n]) => `${REASON_TEXT[reason] || reason} ${n}`);
  return parts.length ? parts.join('، ') : 'لا مهام جديدة';
};

// ---- النتائج ------------------------------------------------------------------------------------

const Results = ({ data }: { data: Overview }) => {
  const [dry, setDry] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tryRun = async () => {
    setBusy(true); setError('');
    try {
      setDry((await api.post('followups/run', { dryRun: true })).data);
    } catch (e) {
      setError(requestError(e, 'تعذّرت التجربة.'));
    } finally {
      setBusy(false);
    }
  };
  const rows = Object.entries(data.effects);
  return (
    <>
      <SectionGuide guide={RESULTS_GUIDE} />
      <div className="ca-tiles">
        <div className="ca-tile"><span className="ca-tile__label">مهام مفتوحة</span><strong className="ca-tile__value"><Num>{data.counts.open}</Num></strong></div>
        <div className={`ca-tile${data.counts.overdue ? ' fu-tile--bad' : ''}`}><span className="ca-tile__label">متأخرة</span><strong className="ca-tile__value"><Num>{data.counts.overdue}</Num></strong></div>
        <div className={`ca-tile${data.counts.unassigned ? ' fu-tile--bad' : ''}`}>
          <span className="ca-tile__label">بلا موظف</span><strong className="ca-tile__value"><Num>{data.counts.unassigned}</Num></strong>
          <small className="ca-tile__hint">لا أحد عنده صلاحية «متابعة العملاء». أعطها لموظف من الإعدادات.</small>
        </div>
        <div className="ca-tile">
          <span className="ca-tile__label">آخر تشغيل يومي</span>
          <strong className="fu-run">{data.lastRun ? <Num>{time(data.lastRun.startedAt)}</Num> : 'لم يعمل بعد'}</strong>
          <small className="ca-tile__hint">
            {data.lastRun?.status === 'failed' ? <span className="fu-bad">فشل: {data.lastRun.error}</span> : data.lastRun?.status === 'running' ? 'يعمل الآن…' : data.lastRun ? createdText(data.lastRun.created) : 'يعمل كل يوم في الساعة المحددة في الإعدادات (8 صباحاً افتراضياً).'}
          </small>
        </div>
      </div>

      <section className="ca-panel">
        <div className="ca-panel__head">
          <div>
            <h2>هل الاتصال يجلب العملاء؟</h2>
            <p className="ca-panel__sub">من طلب خلال <Num>{data.successDays}</Num> يوماً: من اتصلنا بهم مقابل <Num>{data.holdoutPct}%</Num> تركناهم بلا اتصال للمقارنة.</p>
          </div>
        </div>
        {rows.length ? (
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>السبب</th><th className="is-num">اتصلنا: عدد</th><th className="is-num">اتصلنا: رجعوا</th><th className="is-num">لم نتصل: عدد</th><th className="is-num">لم نتصل: رجعوا</th><th className="is-num">الفرق</th><th className="is-num">تنتظر <Num>{data.successDays}</Num> يوماً</th></tr></thead>
              <tbody>
                {rows.map(([reason, r]) => (
                  <tr key={reason}>
                    <td>{r.label}</td>
                    <td className="is-num">{r.called.tasks}</td>
                    <td className="is-num">{pct(r.called.rate)}</td>
                    <td className="is-num">{r.holdout.tasks}</td>
                    <td className="is-num">{pct(r.holdout.rate)}</td>
                    <td className={`is-num ${r.liftPoints != null && r.liftPoints >= 5 ? 'fu-good' : r.liftPoints != null && r.liftPoints < 0 ? 'fu-bad' : ''}`}>{lift(r.liftPoints)}</td>
                    <td className="is-num">{r.waiting}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="ca-empty">لا مهام بعد. أول تشغيل ينشئها، والنتائج تظهر بعد 30 يوماً من أول مهمة.</p>}
      </section>

      <section className="ca-panel">
        <div className="ca-panel__head">
          <div>
            <h2>جرّب تشغيل اليوم</h2>
            <p className="ca-panel__sub">يعرض كم مهمة كانت ستُنشأ الآن ولمن، دون أن ينشئ شيئاً.</p>
          </div>
          <Button variant="outlined" size="small" onClick={tryRun} disabled={busy}>{busy ? 'جارٍ الحساب…' : 'جرّب الآن'}</Button>
        </div>
        {error && <Alert severity="error">{error}</Alert>}
        {dry && (
          <div className="fu-dry">
            <p>كانت ستُنشأ: <strong>{createdText(dry.created)}</strong>. منها <Num>{dry.holdout}</Num> للمقارنة بلا اتصال{dry.unassigned ? <>، و<Num>{dry.unassigned}</Num> بلا موظف</> : null}.</p>
            <p className="ca-muted">تُركت: <Num>{dry.skipped?.open || 0}</Num> لهم مهمة مفتوحة، <Num>{dry.skipped?.recent || 0}</Num> اتصلنا بهم مؤخراً، <Num>{dry.skipped?.blocked || 0}</Num> طلبوا ألا نتصل، <Num>{dry.skipped?.handled || 0}</Num> اتصلنا بهم لنفس السبب من قبل.</p>
            {!!dry.byEmployee?.length && (
              <ul>{dry.byEmployee.map((e: any) => <li key={e.id}>{e.name}: <Num>{e.tasks}</Num></li>)}</ul>
            )}
          </div>
        )}
      </section>
    </>
  );
};

// ---- الموظفون -----------------------------------------------------------------------------------

const Staff = ({ data }: { data: Overview }) => (
  <>
    <SectionGuide guide={STAFF_GUIDE} />
    {data.employees.length ? (
      <div className="ca-table-wrap">
        <table className="ca-table">
          <thead><tr><th>الموظف</th><th>الحالة</th><th className="is-num">المهام</th><th className="is-num">أنجز</th><th className="is-num">متأخرة</th><th className="is-num">رجعوا</th><th className="is-num">متوسط الإنجاز</th><th>باختصار</th></tr></thead>
          <tbody>
            {data.employees.map((e) => (
              <tr key={e.id}>
                <td>{e.name}{!e.hasPermission && <small className="ca-muted"> (بلا صلاحية الآن)</small>}</td>
                <td><StatusBadge status={e.status} /></td>
                <td className="is-num">{e.tasks}</td>
                <td className="is-num">{e.done}</td>
                <td className={`is-num${e.overdue ? ' fu-bad' : ''}`}>{e.overdue}</td>
                <td className="is-num">{e.judged >= 30 ? pct(e.rate) : <span className="ca-muted" title="أقل من 30 اتصالاً">{pct(e.rate)}*</span>}</td>
                <td className="is-num">{e.avgHours == null ? '—' : `${e.avgHours} ساعة`}</td>
                <td className="fu-summary">{e.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ca-note">* أقل من 30 اتصالاً: لا تُحكم بعد.</p>
      </div>
    ) : <p className="ca-empty">لا أحد عنده صلاحية «متابعة العملاء» بعد. أعطها للموظفين من الإعدادات ← الصلاحيات.</p>}
  </>
);

// ---- كل المهام ----------------------------------------------------------------------------------

const AllTasks = () => {
  const [filters, setFilters] = useState({ status: 'open', reason: '', assignee: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number, limit: number, rows: Task[] } | null>(null);
  const [staff, setStaff] = useState<{ id: string, name: string }[]>([]);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const load = useCallback(() => setReload((n) => n + 1), []);
  useEffect(() => {
    // Only the answer to the latest filters is shown (a slow older one is dropped)
    let current = true;
    const params: Record<string, string | number> = { page };
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    setError('');
    api.get('followups/tasks', params)
      .then((res: any) => { if (current) setData(res.data); })
      .catch((e: any) => { if (current) setError(requestError(e, 'تعذّر التحميل.')); });
    return () => { current = false; };
  }, [filters, page, reload]);
  useEffect(() => { api.get('followups/staff').then((res: any) => setStaff(res.data || [])).catch(() => {}); }, []);
  const set = (k: string, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); };
  const reassign = async (id: string, assignee: string) => {
    setError('');
    try {
      await api.update(`followups/tasks/${id}/assignee`, { assignee });
      load();
    } catch (e) {
      setError(requestError(e, 'تعذّر نقل المهمة.'));
    }
  };
  return (
    <>
      <div className="ca-filters">
        <TextField select size="small" label="الحالة" value={filters.status} onChange={(e) => set('status', e.target.value)} sx={{ minWidth: 140 }}>
          <MenuItem value="open">مفتوحة</MenuItem><MenuItem value="overdue">متأخرة</MenuItem><MenuItem value="done">منجزة</MenuItem><MenuItem value="holdout">مقارنة (بلا اتصال)</MenuItem>
        </TextField>
        <TextField select size="small" label="السبب" value={filters.reason} onChange={(e) => set('reason', e.target.value)} sx={{ minWidth: 150 }}>
          <MenuItem value="">الكل</MenuItem>
          {Object.entries(REASON_TEXT).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="الموظف" value={filters.assignee} onChange={(e) => set('assignee', e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="">الكل</MenuItem><MenuItem value="none">بلا موظف</MenuItem>
          {staff.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
        </TextField>
      </div>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!data ? <Skeleton height={200} /> : data.rows.length ? (
        <div className="ca-table-wrap">
          <table className="ca-table">
            <thead><tr><th>العميل</th><th>السبب</th><th>لماذا</th><th>الموعد</th><th>آخر نتيجة</th><th>الموظف</th></tr></thead>
            <tbody>
              {data.rows.map((t) => (
                <tr key={t._id}>
                  <td><a className="ca-person" href={`/user/${t.customer}`}>{t.customerName}</a> <bdi dir="ltr" className="ca-muted">{t.customerCode}</bdi></td>
                  <td>{t.reasonLabel}</td>
                  <td className="fu-summary">{t.why}</td>
                  <td><Num>{day(t.status === 'done' ? t.doneAt : t.dueAt)}</Num></td>
                  <td>{t.lastOutcome || '—'}{t.calls?.length ? <div className="ca-muted">{t.calls[t.calls.length - 1].note}</div> : null}</td>
                  <td>
                    {t.status === 'open' ? (
                      <TextField select size="small" value={t.assignee || ''} onChange={(e) => reassign(t._id, e.target.value)} sx={{ minWidth: 150 }} inputProps={{ 'aria-label': 'انقل إلى' }}>
                        {!t.assignee && <MenuItem value="">بلا موظف</MenuItem>}
                        {t.assignee && !staff.some((s) => s.id === t.assignee) && <MenuItem value={t.assignee}>{t.assigneeName}</MenuItem>}
                        {staff.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
                      </TextField>
                    ) : (t.assigneeName || '—')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.total > data.limit && (
            <div className="fu-pager">
              <Button size="small" disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</Button>
              <span><Num>{page}</Num> من <Num>{Math.ceil(data.total / data.limit)}</Num></span>
              <Button size="small" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>التالي</Button>
            </div>
          )}
        </div>
      ) : <p className="ca-empty">لا مهام بهذه الشروط.</p>}
    </>
  );
};

// ---- الحملات ------------------------------------------------------------------------------------

const Campaigns = () => {
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('followups/campaigns').then((res: any) => setRows(res.data)).catch((e: any) => setError(requestError(e, 'تعذّر التحميل.'))); }, []);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!rows) return <Skeleton height={200} />;
  return (
    <>
      <p className="ca-muted fu-lead">تُنشأ الحملة من صفحة «تحليل العملاء»: زر «أنشئ مهام اتصال» بجانب قوائم العملاء (في خطر التوقف، سجّلوا ولم يطلبوا، التقييم المنخفض، الشرائح).</p>
      {rows.length ? (
        <div className="ca-table-wrap">
          <table className="ca-table">
            <thead><tr><th>الحملة</th><th>من قائمة</th><th>أُنشئت</th><th className="is-num">مهام</th><th className="is-num">أُنجز</th><th className="is-num">رجعوا (اتصلنا)</th><th className="is-num">رجعوا (لم نتصل)</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c._id}>
                  <td><strong>{c.title}</strong><div className="ca-muted">{c.goal}</div></td>
                  <td>{c.source || '—'}</td>
                  <td><Num>{day(c.createdAt)}</Num></td>
                  <td className="is-num">{c.tasks}</td>
                  <td className="is-num">{c.done}</td>
                  <td className="is-num">{pct(c.result?.called.rate)}</td>
                  <td className="is-num">{pct(c.result?.holdout.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="ca-empty">لا حملات بعد.</p>}
    </>
  );
};

// ---- الإعدادات ----------------------------------------------------------------------------------

const RULE_TEXT: Record<string, { title: string, after?: string }> = {
  newCustomer: { title: 'عميل جديد', after: 'بعد وصول أول شحنة بـ (أيام)' },
  atRisk: { title: 'في خطر التوقف' },
  lowRating: { title: 'تقييم منخفض' },
  noOrder: { title: 'سجّل ولم يطلب', after: 'بعد التسجيل بـ (أيام)' },
};

const SettingsTab = () => {
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean, text: string } | null>(null);
  useEffect(() => { api.get('followups/settings').then((res: any) => setS(res.data)).catch((e: any) => setMsg({ ok: false, text: requestError(e, 'تعذّر التحميل.') })); }, []);
  if (!s) return msg ? <Alert severity="error">{msg.text}</Alert> : <Skeleton height={300} />;
  const rule = (r: string, patch: object) => setS({ ...s, rules: { ...s.rules, [r]: { ...s.rules[r], ...patch } } });
  const script = (r: string, patch: object) => setS({ ...s, scripts: { ...s.scripts, [r]: { ...s.scripts[r], ...patch } } });
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      setS((await api.update('followups/settings', s)).data);
      setMsg({ ok: true, text: 'حُفظت الإعدادات. تُطبَّق من التشغيل القادم.' });
    } catch (e) {
      setMsg({ ok: false, text: requestError(e, 'تعذّر الحفظ.') });
    } finally {
      setBusy(false);
    }
  };
  const num = (label: string, value: number, onChange: (n: number) => void) => (
    <TextField type="number" size="small" label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} sx={{ width: 230 }} />
  );
  return (
    <div className="fu-settings">
      <section className="ca-panel">
        <h2>التشغيل وتوزيع المكاتب</h2>
        <p className="ca-panel__sub">تُنشأ مهام اليوم وحدها كل يوم في هذه الساعة. المهمة تذهب لمكتب آخر طلبية للعميل؛ ومن لم يطلب بعد يذهب حسب مدينته: المدن المعلَّمة هنا لبنغازي، وكل مدينة أخرى لطرابلس.</p>
        <div className="ca-filters">
          {num('ساعة التشغيل اليومي (بتوقيت ليبيا)', s.runHour, (n) => setS({ ...s, runHour: n }))}
        </div>
        <fieldset className="fu-cities">
          <legend>مدن تتبع مكتب بنغازي</legend>
          {[...Object.keys(CITY_TEXT).filter((k) => k !== 'other' && k !== 'tripoli'), ...(s.benghaziCities || []).filter((k) => !CITY_TEXT[k])].map((key) => (
            <FormControlLabel
              key={key}
              label={CITY_TEXT[key] || key}
              control={<Checkbox size="small" checked={(s.benghaziCities || []).includes(key)} onChange={(e) => setS({ ...s, benghaziCities: e.target.checked ? [...(s.benghaziCities || []), key] : (s.benghaziCities || []).filter((c) => c !== key) })} />}
            />
          ))}
        </fieldset>
      </section>
      <section className="ca-panel">
        <h2>عام</h2>
        <div className="ca-filters">
          {num('نسبة المقارنة بلا اتصال %', s.holdoutPct, (n) => setS({ ...s, holdoutPct: n }))}
          {num('لا نتصل بنفس العميل قبل (أيام)', s.quietDays, (n) => setS({ ...s, quietDays: n }))}
          {num('محاولات «لم يرد» قبل الإغلاق', s.maxTries, (n) => setS({ ...s, maxTries: n }))}
          {num('«رجع» إن طلب خلال (أيام)', s.successDays, (n) => setS({ ...s, successDays: n }))}
        </div>
      </section>
      {Object.entries(RULE_TEXT).map(([r, text]) => (
        <section key={r} className="ca-panel">
          <div className="ca-panel__head">
            <h2>{text.title}</h2>
            <label className="fu-switch"><Switch checked={!!s.rules[r]?.enabled} onChange={(e) => rule(r, { enabled: e.target.checked })} />{s.rules[r]?.enabled ? 'تعمل' : 'متوقفة'}</label>
          </div>
          <div className="ca-filters">
            {num('مهلة المهمة (أيام)', s.rules[r].dueDays, (n) => rule(r, { dueDays: n }))}
            {text.after && num(text.after, s.rules[r].afterDays || 0, (n) => rule(r, { afterDays: n }))}
            {r === 'lowRating' && num('تقييم يساوي أو أقل من', s.rules[r].maxRating || 3, (n) => rule(r, { maxRating: n }))}
          </div>
          <TextField label="هدف الاتصال" fullWidth size="small" value={s.scripts[r]?.goal || ''} onChange={(e) => script(r, { goal: e.target.value })} sx={{ mb: 1.5 }} />
          <TextField
            label="ماذا يقول الموظف (سطر لكل نقطة)" fullWidth multiline minRows={3}
            value={(s.scripts[r]?.points || []).join('\n')} onChange={(e) => script(r, { points: e.target.value.split('\n') })}
          />
        </section>
      ))}
      {msg && <Alert severity={msg.ok ? 'success' : 'error'} sx={{ mb: 1 }}>{msg.text}</Alert>}
      <Button variant="contained" onClick={save} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'احفظ الإعدادات'}</Button>
    </div>
  );
};

// ---- الصفحة -------------------------------------------------------------------------------------

// «متابعة العملاء» for the manager: whether calls work, each employee, every task, campaigns, settings
const FollowupsManager = () => {
  const [tab, setTab] = useState<TabKey>('results');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api.get('followups/overview').then((res: any) => setData(res.data)).catch((e: any) => setError(requestError(e, 'تعذّر التحميل. أعد المحاولة.')));
  }, []);
  useEffect(load, [load]);

  return (
    <div className="ca-page fu-page" dir="rtl">
      <header className="ca-head">
        <div className="ca-head__title">
          <span className="ca-head__icon"><Users size={20} /></span>
          <div>
            <h1>متابعة العملاء</h1>
            <p>مهام الاتصال بالعملاء، ومن ينجزها، وهل تجعل العملاء يرجعون.</p>
          </div>
        </div>
      </header>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} className="ca-tabs" variant="scrollable" allowScrollButtonsMobile>
        <Tab value="results" label="النتائج" />
        <Tab value="staff" label="الموظفون" />
        <Tab value="tasks" label="كل المهام" />
        <Tab value="campaigns" label="الحملات" />
        <Tab value="settings" label="الإعدادات" />
      </Tabs>
      <div className="ca-body">
        {error && <Alert severity="error" action={<Button onClick={load}>أعد المحاولة</Button>}>{error}</Alert>}
        {(tab === 'results' || tab === 'staff') && !data && !error && <Skeleton height={300} />}
        {tab === 'results' && data && <Results data={data} />}
        {tab === 'staff' && data && <Staff data={data} />}
        {tab === 'tasks' && <AllTasks />}
        {tab === 'campaigns' && <Campaigns />}
        {tab === 'settings' && <SettingsTab />}
      </div>
    </div>
  );
};

export default FollowupsManager;
