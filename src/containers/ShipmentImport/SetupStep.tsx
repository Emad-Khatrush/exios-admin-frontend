import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, MenuItem, TextField } from '@mui/material';
import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import moment from 'moment';
import { ORIGIN_COUNTRIES } from '../../components/InvoiceForm/constants';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import { activityMessageTemplates } from '../EditInvoice/orderConstants';
import { readWorkbook, rowsWithoutDate } from './readWorkbook';
import { createImport, deleteImport, listImports } from './api';
import { ImportSummary } from './types';

const DEFAULT_ACTIVITY = activityMessageTemplates.find((t) => t.text.includes('وتم شحنها'))?.text
  || 'وصلت البضائع إلى مخزننا في [بلد الشحن]، وتم شحنها وهي في طريقها إلى ليبيا.';
const SHIPPING_TEMPLATES = activityMessageTemplates.filter((t) => t.group === 'الشحن').map((t) => t.text);

// Step 1: the batch's settings, chosen once for every order, then the warehouse Excel
const SetupStep = () => {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [country, setCountry] = useState('الصين');
  const [activityText, setActivityText] = useState(DEFAULT_ACTIVITY);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<ImportSummary[] | null>(null);

  useEffect(() => {
    listImports(14).then((list) => setDrafts(list.filter((b) => b.status !== 'done'))).catch(() => setDrafts([]));
  }, []);

  const upload = async (file?: File) => {
    if (!file) return;
    setError('');
    if (!/\.(xlsx|xls)$/i.test(file.name)) return setError('اختر ملف إكسل (xlsx)');
    setBusy(true);
    try {
      const { rows, error: readError, warnings: found, hiddenSkipped } = readWorkbook(await file.arrayBuffer());
      // Rows hidden by an Excel filter are left out; said so, with what will be entered
      const warnings = hiddenSkipped ? [...found, `سيُدخل ${rows.length} سطر، وتُجوهل ${hiddenSkipped} سطر مخفي بفلتر الإكسل`] : found;
      if (readError) throw new Error(readError);
      if (warnings.length && !window.confirm(`${warnings.join('\n')}\n\nالمتابعة رغم ذلك؟`)) { setBusy(false); return; }
      if (!rows.length) throw new Error('لا توجد شحنات في الملف');
      const undated = rowsWithoutDate(rows);
      if (undated.length) throw new Error(`أسطر بدون تاريخ في الملف: ${undated.map((r) => r.line).join('، ')}`);
      const batch = await createImport({ fileName: file.name, settings: { country, activityText }, rows });
      navigate(`/shipment-import/${batch._id}`);
    } catch (e) {
      setError(apiErrorMessage(e, 'تعذر رفع الملف'));
      setBusy(false);
    }
  };

  return (
    <div className="si-setup">
      <header className="si-head">
        <div>
          <h1>إدخال الشحنات</h1>
          <p className="si-muted">ارفع ملف المخزن، راجع كل طلبية وصورها، ثم أنشئها وأرسل الرسائل. تاريخ كل طلبية هو تاريخها في الملف.</p>
        </div>
        <Button variant="outlined" onClick={() => navigate('/shipment-import/log')}>سجل الإدخال</Button>
      </header>

      {!!drafts?.length && (
        <section className="si-panel">
          <h2>دفعات لم تكتمل</h2>
          <ul className="si-drafts">
            {drafts.map((d) => (
              <li key={d._id}>
                <span><FileSpreadsheet size={16} aria-hidden /> {d.fileName || 'ملف'} <span className="si-muted">{moment(d.createdAt).format('DD-MM-YYYY HH:mm')} · {d.createdBy}</span></span>
                <span className="si-muted">{d.counts.groups} طلبية، {d.counts.packages} طرد</span>
                <span className="si-row-actions">
                  <Button size="small" onClick={() => navigate(`/shipment-import/${d._id}`)}>تابع</Button>
                  {!d.counts.created && !d.job?.running && (
                    <Button size="small" color="error" onClick={async () => {
                      if (!window.confirm(`حذف دفعة «${d.fileName || 'ملف'}» وكل صورها؟ لا يمكن التراجع.`)) return;
                      try { await deleteImport(d._id); setDrafts((list) => (list || []).filter((x) => x._id !== d._id)); } catch (e) { setError(apiErrorMessage(e)); }
                    }}>حذف</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="si-panel">
        <h2>إعداد الدفعة</h2>
        <div className="si-grid2">
          <TextField select label="الشحن من" value={country} onChange={(e) => setCountry(e.target.value)}>
            {ORIGIN_COUNTRIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
          </TextField>
          <TextField select label="نص تحديث التتبع" value={SHIPPING_TEMPLATES.includes(activityText) ? activityText : ''} onChange={(e) => setActivityText(e.target.value)}>
            {SHIPPING_TEMPLATES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
          </TextField>
        </div>
        <TextField label="النص الذي سيُضاف لكل طلبية" value={activityText} onChange={(e) => setActivityText(e.target.value)} multiline minRows={2} helperText="[بلد الشحن] يُستبدل ببلد الدفعة" />
      </section>

      <label
        className={`si-drop${dragging ? ' is-over' : ''}${busy ? ' is-busy' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files?.[0]); }}
      >
        <UploadCloud size={28} aria-hidden />
        <strong>{busy ? 'جارٍ قراءة الملف ومطابقة الشحنات…' : 'اسحب ملف المخزن هنا أو اضغط للاختيار'}</strong>
        <span className="si-muted">exios inventory.xlsx</span>
        <input ref={input} type="file" accept=".xlsx,.xls" hidden disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {error && <Alert severity="error">{error}</Alert>}
    </div>
  );
};

export default SetupStep;
