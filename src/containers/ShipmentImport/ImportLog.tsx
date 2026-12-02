import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, MenuItem, Skeleton, TextField } from '@mui/material';
import moment from 'moment';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import { deleteImport, listImports } from './api';
import { ImportSummary } from './types';

const STATE = (b: ImportSummary): { label: string, tone: string } => {
  if (b.status === 'draft') return b.counts.created ? { label: 'بعض الطلبيات لم تُنشأ', tone: 'bad' } : { label: 'قيد المراجعة', tone: 'info' };
  if (b.status === 'creating') return { label: 'جارٍ الإنشاء', tone: 'info' };
  if (b.status === 'done') return { label: 'مكتملة', tone: 'ok' };
  if (b.counts.failed) return { label: `واتساب ${b.counts.sent}/${b.counts.messages}، فشل ${b.counts.failed}`, tone: 'bad' };
  return { label: `واتساب ${b.counts.sent}/${b.counts.messages}`, tone: 'warn' };
};

// Every batch by day: who entered it, how many orders and packages, and what is still open
const ImportLog = () => {
  const navigate = useNavigate();
  const [days, setDays] = useState(30);
  const [list, setList] = useState<ImportSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setList(null);
    listImports(days).then(setList).catch((e) => setError(apiErrorMessage(e)));
  }, [days]);

  const byDay = (list || []).reduce<Record<string, ImportSummary[]>>((acc, b) => {
    const day = moment(b.createdAt).format('YYYY-MM-DD');
    (acc[day] = acc[day] || []).push(b);
    return acc;
  }, {});

  return (
    <div className="si-log">
      <header className="si-head">
        <h1>سجل الإدخال</h1>
        <TextField select size="small" label="المدة" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ width: 140 }}>
          {[7, 30, 90, 365].map((d) => <MenuItem key={d} value={d}>آخر {d} يوم</MenuItem>)}
        </TextField>
      </header>
      {error && <Alert severity="error">{error}</Alert>}
      {!list && !error && <Skeleton variant="rectangular" height={240} />}
      {list && !list.length && <p className="si-muted">لا توجد دفعات في هذه المدة. ارفع ملف المخزن من صفحة إدخال الشحنات.</p>}
      {Object.entries(byDay).map(([day, batches]) => (
        <section key={day} className="si-panel">
          <h2>{moment(day).format('dddd DD-MM-YYYY')}</h2>
          <ul className="si-drafts">
            {batches.map((b) => {
              const state = STATE(b);
              return (
                <li key={b._id}>
                  <span>{b.fileName || 'ملف'} <span className="si-muted">{moment(b.createdAt).format('HH:mm')} · {b.createdBy} · {b.settings?.country}</span></span>
                  <span className="si-muted">{b.counts.created}/{b.counts.groups} طلبية · {b.counts.packages} طرد</span>
                  <span className={`si-chip is-${state.tone}`}>{state.label}</span>
                  <span className="si-row-actions">
                    <Button size="small" onClick={() => navigate(`/shipment-import/${b._id}`)}>{b.status === 'done' ? 'عرض' : 'أكمل'}</Button>
                    {!b.counts.created && !b.job?.running && (
                      <Button size="small" color="error" onClick={async () => {
                        if (!window.confirm(`حذف دفعة «${b.fileName || 'ملف'}» وكل صورها؟ لا يمكن التراجع.`)) return;
                        try { await deleteImport(b._id); setList((all) => (all || []).filter((x) => x._id !== b._id)); } catch (e) { setError(apiErrorMessage(e)); }
                      }}>حذف</Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default ImportLog;
