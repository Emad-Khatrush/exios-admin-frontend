import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Skeleton, Tab, Tabs } from '@mui/material';
import { PhoneCall } from 'lucide-react';
import moment from 'moment';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import SectionGuide from '../CustomerAnalytics/SectionGuide';
import '../CustomerAnalytics/customerAnalytics.scss';
import './followups.scss';
import CallDialog from './CallDialog';
import MyRates from './MyRates';
import TaskCard from './TaskCard';
import { MINE_GUIDE } from './guides';
import { Num, REASON_TEXT, StatusBadge } from './shared';
import { Mine, Task } from './types';

const GROUPS: [Task['bucket'], string][] = [['overdue', 'متأخرة'], ['now', 'عليك الآن'], ['later', 'مؤجلة']];
// The filter above the tasks (owner 2026-12-19): the late ones, the rest, or all
type Show = 'all' | 'overdue' | 'rest';
const SHOWS: [Show, string][] = [['all', 'الكل'], ['overdue', 'المتأخرة'], ['rest', 'غير المتأخرة']];
const shown = (show: Show) => (t: Task) => show === 'all' || (show === 'overdue' ? t.bucket === 'overdue' : t.bucket !== 'overdue');

// «متابعة عملائي»: the employee's calls, what to say on each, and how their calls are doing
const MyFollowups = () => {
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'tasks' | 'history'>('tasks');
  const [logging, setLogging] = useState<Task | null>(null);
  const [show, setShow] = useState<Show>('all');

  const load = useCallback(() => {
    setError('');
    api.get('followups/mine')
      .then((res: any) => setData(res.data))
      .catch((e: any) => setError(requestError(e, 'تعذّر تحميل المهام. أعد المحاولة.')));
  }, []);
  useEffect(load, [load]);

  if (error && !data) return <div className="ca-page fu-page" dir="rtl"><Alert severity="error" action={<Button onClick={load}>أعد المحاولة</Button>}>{error}</Alert></div>;
  if (!data) return <div className="ca-page fu-page" dir="rtl"><Skeleton height={120} /><Skeleton height={280} /></div>;

  const { tiles } = data;
  return (
    <div className="ca-page fu-page" dir="rtl">
      <header className="ca-head">
        <div className="ca-head__title">
          <span className="ca-head__icon"><PhoneCall size={20} /></span>
          <div>
            <h1>متابعة عملائي</h1>
            <p>اتصالات بالعملاء تصلك كل صباح. في كل بطاقة ما نريده من الاتصال وماذا تقول.</p>
          </div>
        </div>
      </header>
      <SectionGuide guide={MINE_GUIDE} />

      <section className={`fu-band fu-band--${data.status || 'none'}`} aria-label="وضعك باختصار">
        <div className="fu-band__head"><h2>وضعك باختصار</h2><StatusBadge status={data.status} /></div>
        <p>{data.summary}</p>
      </section>

      <div className="ca-tiles fu-tiles">
        <div className="ca-tile"><span className="ca-tile__label">عليك الآن</span><strong className="ca-tile__value"><Num>{tiles.todo}</Num></strong></div>
        <div className={`ca-tile${tiles.overdue ? ' fu-tile--bad' : ''}`}><span className="ca-tile__label">متأخرة</span><strong className="ca-tile__value"><Num>{tiles.overdue}</Num></strong></div>
        <div className="ca-tile"><span className="ca-tile__label">أنجزت هذا الأسبوع</span><strong className="ca-tile__value"><Num>{tiles.doneWeek}</Num></strong></div>
        <div className="ca-tile">
          <span className="ca-tile__label">رجعوا بعد اتصالي</span>
          <strong className="ca-tile__value"><Num>{tiles.returned30}</Num></strong>
          <small className="ca-tile__hint">طلبوا بعد اتصالك، من اتصالات آخر 30 يوماً</small>
        </div>
      </div>

      {data.metrics && <MyRates metrics={data.metrics} successDays={data.successDays} />}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} className="ca-tabs">
        <Tab value="tasks" label={`مهامي (${tiles.open})`} />
        <Tab value="history" label="سجلي" />
      </Tabs>

      {error && <Alert severity="error" sx={{ my: 1 }}>{error}</Alert>}

      {tab === 'tasks' && !!data.tasks.length && (
        <div className="fu-filter" role="group" aria-label="عرض المهام">
          {SHOWS.map(([key, label]) => (
            <button
              key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)}
              className={`fu-filter__btn fu-filter__btn--${key}${show === key ? ' is-on' : ''}`}
            >
              {label} <span className="fu-filter__count"><Num>{data.tasks.filter(shown(key)).length}</Num></span>
            </button>
          ))}
        </div>
      )}

      {tab === 'tasks' && (
        data.tasks.length ? GROUPS.map(([bucket, title]) => {
          const rows = data.tasks.filter((t) => t.bucket === bucket && shown(show)(t));
          if (!rows.length) return null;
          return (
            <section key={bucket} className="fu-group">
              <h2 className={`fu-group__title fu-group__title--${bucket}`}>{title} <Num>{rows.length}</Num></h2>
              {rows.map((t) => <TaskCard key={t._id} task={t} onLog={() => setLogging(t)} onChanged={load} />)}
            </section>
          );
        }) : <p className="ca-empty">لا توجد مهام اتصال الآن. تصلك مهام جديدة كل صباح.</p>
      )}
      {tab === 'tasks' && !!data.tasks.length && !data.tasks.some(shown(show)) && (
        <p className="ca-empty">{show === 'overdue' ? 'لا توجد مهام متأخرة. أحسنت.' : 'كل مهامك الحالية متأخرة.'}</p>
      )}

      {tab === 'history' && (
        data.history.length ? (
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>اليوم</th><th>العميل</th><th>السبب</th><th>النتيجة</th><th>الملاحظة</th><th>رجع؟</th></tr></thead>
              <tbody>
                {data.history.map((t) => {
                  const last = t.calls?.[t.calls.length - 1];
                  return (
                    <tr key={t._id}>
                      <td><Num>{moment(t.doneAt).format('DD/MM/YYYY')}</Num></td>
                      <td>{t.customerName} <bdi dir="ltr" className="ca-muted">{t.customerCode}</bdi></td>
                      <td>{t.reasonLabel || REASON_TEXT[t.reason]}</td>
                      <td>{last?.outcomeLabel || '—'}</td>
                      <td>{last?.note || ''}</td>
                      <td>{t.returned ? <span className="fu-yes">طلب</span> : <span className="ca-muted">ليس بعد</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="ca-empty">لم تُنجز مهام في آخر 60 يوماً.</p>
      )}

      {logging && (
        <CallDialog
          task={logging} outcomes={data.outcomes} complaints={data.complaints} maxTries={data.maxTries || 3}
          onClose={() => setLogging(null)} onSaved={() => { setLogging(null); load(); }}
        />
      )}
    </div>
  );
};

export default MyFollowups;
