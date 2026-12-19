import { useState } from 'react';
import { Button, TextField } from '@mui/material';
import { ClipboardCheck, Clock, MessageCircle, Phone } from 'lucide-react';
import moment from 'moment';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import { cityName } from '../CustomerAnalytics/format';
import { Num, REASON_TEXT, whatsappLink } from './shared';
import { Task } from './types';
import CustomerProfile from './CustomerProfile';

const date = (value?: string | null) => (value ? moment(value).format('DD/MM/YYYY') : '—');
const DUE_TEXT = { overdue: 'متأخرة', now: 'للقيام بها', later: 'مؤجلة' };

// One call to make: who, why, and the guide (goal, what to say, what to know) before the buttons
const TaskCard = ({ task, onLog, onChanged }: { task: Task, onLog: () => void, onChanged: () => void }) => {
  const [postponing, setPostponing] = useState(false);
  const [to, setTo] = useState(moment().add(1, 'day').format('YYYY-MM-DD'));
  const [error, setError] = useState('');
  const info = task.customerInfo;
  const tries = (task.calls || []).filter((c) => c.outcome === 'noAnswer').length;
  const wa = whatsappLink(task.phone);

  const postpone = async () => {
    setError('');
    try {
      await api.post(`followups/tasks/${task._id}/postpone`, { to });
      setPostponing(false);
      onChanged();
    } catch (e) {
      setError(requestError(e, 'تعذّر التأجيل.'));
    }
  };

  return (
    <article className={`fu-card fu-card--${task.bucket || 'now'}`} aria-label={`${task.customerName} ${task.customerCode || ''}`}>
      <header className="fu-card__head">
        <div>
          <h3>{task.customerName} {task.customerCode && <a className="fu-code" href={`/user/${task.customer}`}><bdi dir="ltr">{task.customerCode}</bdi></a>}</h3>
          <p className="fu-card__why">{task.why}</p>
        </div>
        <div className="fu-card__tags">
          <span className="fu-tag">{task.reasonLabel || REASON_TEXT[task.reason] || task.reason}</span>
          {task.bucket && <span className={`fu-due fu-due--${task.bucket}`}>{DUE_TEXT[task.bucket]}</span>}
          <span className="fu-card__date">{task.bucket === 'later' ? 'تبدأ' : 'قبل'} <Num>{date(task.bucket === 'later' ? task.startAt : task.dueAt)}</Num></span>
        </div>
      </header>

      {task.profile && <CustomerProfile profile={task.profile} city={info?.city} />}
      {task.profile && tries > 0 && <p className="fu-tries">محاولات بلا رد على هذه المهمة: <Num>{tries}</Num></p>}
      {!task.profile && info && (
        <dl className="fu-facts">
          <div><dt>طلباته</dt><dd><Num>{info.orders}</Num></dd></div>
          <div><dt>آخر طلب</dt><dd><Num>{date(info.lastOrderAt)}</Num></dd></div>
          <div><dt>المدينة</dt><dd>{cityName(info.city)}</dd></div>
          {tries > 0 && <div><dt>محاولات بلا رد</dt><dd><Num>{tries}</Num></dd></div>}
        </dl>
      )}

      <section className="fu-guide" aria-label="دليل الاتصال">
        <div className="fu-guide__goal">
          <h4>هدف الاتصال</h4>
          <p>{task.goal}</p>
        </div>
        {!!task.points?.length && (
          <div>
            <h4>ماذا تقول</h4>
            <ul>{task.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        {!!task.facts?.length && (
          <div className="fu-guide__know">
            <h4>اعرف قبل أن تتصل</h4>
            <ul>{task.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        )}
      </section>

      {!!task.history?.length && (
        <details className="fu-history">
          <summary>اتصالات سابقة معه (<Num>{task.history.length}</Num>)</summary>
          <ul>
            {task.history.map((h) => (
              <li key={`${h.at}${h.outcome}`}>
                <Num>{date(h.at)}</Num> <strong>{h.outcomeLabel}</strong>{h.by && <> ({h.by})</>}{h.note && <>: {h.note}</>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <footer className="fu-card__actions">
        {task.phone && (
          <Button component="a" href={`tel:${task.phone}`} variant="outlined" className="fu-act fu-act--call" startIcon={<Phone size={16} />}>
            اتصل <bdi dir="ltr" className="fu-act__phone">{task.phone}</bdi>
          </Button>
        )}
        {wa && <Button component="a" href={wa} target="_blank" rel="noreferrer" variant="outlined" className="fu-act fu-act--wa" startIcon={<MessageCircle size={16} />}>واتساب</Button>}
        <Button variant="contained" disableElevation className="fu-act fu-act--log" startIcon={<ClipboardCheck size={16} />} onClick={onLog}>سجّل الاتصال</Button>
        {postponing ? (
          <span className="fu-postpone">
            <TextField type="date" size="small" label="إلى يوم" value={to} onChange={(e) => setTo(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button variant="contained" disableElevation className="fu-act" onClick={postpone}>أجّل</Button>
            <Button className="fu-act fu-act--quiet" onClick={() => setPostponing(false)}>إلغاء</Button>
          </span>
        ) : <Button variant="outlined" className="fu-act fu-act--later" startIcon={<Clock size={16} />} onClick={() => setPostponing(true)}>أجّل</Button>}
      </footer>
      {error && <p className="fu-error">{error}</p>}
    </article>
  );
};

export default TaskCard;
