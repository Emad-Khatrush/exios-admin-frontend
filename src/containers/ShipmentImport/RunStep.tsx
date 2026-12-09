import { useEffect, useRef, useState } from 'react';
import { Alert, Button, TextField } from '@mui/material';
import { Check, ChevronDown, ChevronUp, RotateCcw, Send, X } from 'lucide-react';
import QRCode from 'qrcode.react';
import moment from 'moment';
import api from '../../api';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import { editMessage, startSend } from './api';
import { customerImportMessage } from './messages';
import { activeRows } from './reviewRules';
import { ImportBatch, ImportMessage } from './types';

type Props = { batch: ImportBatch, setBatch: (batch: ImportBatch) => void, toast: (type: 'success' | 'error', text: string) => void, refresh: () => void };

const STATUS: Record<ImportMessage['status'], string> = { pending: 'بانتظار الإرسال', sent: 'أُرسلت', failed: 'فشلت', skipped: 'تُخطّيت' };

// Step 3: what was done for each order, and the WhatsApp messages (one per customer)
const RunStep = ({ batch, setBatch, toast, refresh }: Props) => {
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [needsLink, setNeedsLink] = useState(false);
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const prepared = useRef(false);

  const groups = batch.groups.filter((g) => activeRows(g, batch.rows).length);
  const created = groups.filter((g) => g.orderObjectId);
  const photos = (g: typeof groups[number]) => activeRows(g, batch.rows).filter((r) => r.images.length).length;
  const messageOf = (customer: string | null) => batch.messages.find((m) => m.customer === customer);
  const sent = batch.messages.filter((m) => m.status === 'sent').length;
  const creating = batch.status === 'creating' || (batch.job.running && batch.job.kind === 'create');
  const running = batch.job.running && batch.job.kind === 'send';

  // The message texts are written here with the order page's own wording and the customer's prices
  useEffect(() => {
    if (prepared.current || creating) return;
    const empty = batch.messages.filter((m) => !m.text && m.status === 'pending');
    if (!empty.length) return;
    prepared.current = true;
    setPreparing(true);
    (async () => {
      try {
        const generalPrices = (await api.get('shipmentPrices'))?.data || [];
        let latest = batch;
        for (const message of empty) {
          const customer = (await api.get(`customer/${message.customer}`)).data;
          const methods = batch.groups.filter((g) => g.customer === message.customer && g.orderObjectId).map((g) => g.method);
          const text = customerImportMessage({ name: message.name, orderIds: message.orderIds, methods, country: batch.settings.country, generalPrices, specialPrices: customer?.specialPrices });
          latest = await editMessage(batch._id, message._id, { text });
        }
        setBatch(latest);
      } catch (e) {
        toast('error', apiErrorMessage(e, 'تعذر تجهيز الرسائل'));
      } finally {
        setPreparing(false);
      }
    })();
  }, [batch, creating, setBatch, toast]);

  const send = async () => {
    setSending(true);
    try {
      await startSend(batch._id);
      setNeedsLink(false);
      refresh();
    } catch (e: any) {
      const message = apiErrorMessage(e);
      if (message === 'whatsup-auth-not-found') {
        setNeedsLink(true);
        try { setQr((await api.get('get-qr-code')).data.qrCode || ''); } catch { setQr(''); }
      } else toast('error', message);
    } finally {
      setSending(false);
    }
  };

  const change = async (message: ImportMessage, body: { text?: string, status?: 'pending' | 'skipped' }) => {
    try { setBatch(await editMessage(batch._id, message._id, body)); } catch (e) { toast('error', apiErrorMessage(e)); }
  };

  // Owner 2026-12-09: every failed message skipped in one go; when nothing is left open the batch
  // closes as if all were sent
  const [skipping, setSkipping] = useState(false);
  const failedList = batch.messages.filter((m) => m.status === 'failed');
  const skipFailed = async () => {
    setSkipping(true);
    try {
      let latest = batch;
      for (const m of failedList) latest = await editMessage(batch._id, m._id, { status: 'skipped' });
      setBatch(latest);
    } catch (e) {
      toast('error', apiErrorMessage(e));
    } finally {
      setSkipping(false);
    }
  };
  // A message that went well can be sent again (owner 2026-12-09)
  const resend = (m: ImportMessage) => {
    if (window.confirm(`إعادة إرسال الرسالة إلى ${m.name || m.customerId}؟ تعود إلى قائمة الإرسال، ثم اضغط «إرسال».`)) change(m, { status: 'pending' });
  };

  const paused = batch.job.paused === 'whatsapp' && !running;
  const pending = batch.messages.filter((m) => m.status === 'pending').length;

  return (
    <div className="si-run">
      <header className="si-head">
        <div>
          <h1>تنفيذ الدفعة</h1>
          <p className="si-muted">{batch.fileName} · {moment(batch.createdAt).format('DD-MM-YYYY HH:mm')}</p>
        </div>
      </header>

      <div className="si-steps">
        <div className={`si-step ${created.length === groups.length ? 'is-done' : 'is-run'}`}>إنشاء الطلبيات<b>{created.length} / {groups.length}</b></div>
        <div className={`si-step ${created.every((g) => g.steps.imagesLinked) && created.length ? 'is-done' : ''}`}>ربط الصور<b>{created.filter((g) => g.steps.imagesLinked).length} / {groups.length}</b></div>
        <div className={`si-step ${created.every((g) => g.steps.activity) && created.length ? 'is-done' : ''}`}>تحديث التتبع<b>{created.filter((g) => g.steps.activity).length} / {groups.length}</b></div>
        <div className={`si-step ${batch.status === 'done' ? 'is-done' : paused ? 'is-stop' : running ? 'is-run' : ''}`}>رسائل واتساب<b>{sent} / {batch.messages.length}</b></div>
      </div>

      {creating && <Alert severity="info">جارٍ إنشاء الطلبيات، يمكنك ترك الصفحة والرجوع لاحقًا.</Alert>}
      {batch.status === 'done' && !running && <Alert severity="success">اكتملت الدفعة: كل الرسائل أُرسلت أو تُخطّيت.</Alert>}

      {(paused || needsLink) && (
        <div className="si-link">
          <div>
            <strong>توقف الإرسال: الواتساب غير مربوط.</strong>
            <p>امسح الرمز من هاتف الشركة، ثم اضغط «أكمل الإرسال». يكمل من الرسالة التي توقف عندها.</p>
            <Button variant="contained" startIcon={<RotateCcw size={16} />} onClick={send} disabled={sending}>أكمل الإرسال</Button>
          </div>
          {qr ? <QRCode value={qr} size={148} /> : <Button onClick={async () => { try { setQr((await api.get('get-qr-code')).data.qrCode || ''); } catch (e) { toast('error', 'الرمز غير جاهز، جرّب بعد دقيقة'); } }}>عرض رمز QR</Button>}
        </div>
      )}

      <section className="si-panel">
        <h2>الطلبيات</h2>
        <table className="si-table">
          <thead><tr><th>الطلبية</th><th>العميل</th><th>طرود</th><th>إنشاء</th><th>صور</th><th>تحديث</th><th>واتساب</th></tr></thead>
          <tbody>
            {groups.map((g) => {
              const message = messageOf(g.customer);
              return (
                <tr key={g.key}>
                  <td data-label="الطلبية">{g.orderObjectId ? <a href={`/invoice/${g.orderObjectId}/edit`} target="_blank" rel="noreferrer" dir="ltr">{g.orderId}</a> : <span className="si-muted">لم تُنشأ</span>}</td>
                  <td data-label="العميل"><span dir="ltr">{g.customerId}</span> <span className="si-muted">{g.date.slice(5)} · {g.method === 'air' ? 'جوي' : g.method === 'sea' ? 'بحري' : 'غير معروف'}</span></td>
                  <td data-label="طرود">{activeRows(g, batch.rows).length}</td>
                  <td data-label="إنشاء">{g.steps.created ? <Check size={16} className="is-ok" aria-label="تم" /> : g.error ? <span className="is-bad">{g.error}</span> : '…'}</td>
                  <td data-label="صور">{photos(g)} / {activeRows(g, batch.rows).length}</td>
                  <td data-label="تحديث">{g.steps.activity ? <Check size={16} className="is-ok" aria-label="تم" /> : '…'}</td>
                  <td data-label="واتساب">{message ? <span className={`si-chip is-${message.status === 'sent' ? 'ok' : message.status === 'failed' ? 'bad' : 'muted'}`}>{STATUS[message.status]}</span> : <span className="si-muted">بدون رسالة</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {!!batch.messages.length && (
        <section className="si-panel">
          <header className="si-panel__head">
            <h2>رسائل واتساب</h2>
            {!!failedList.length && (
              <Button color="inherit" startIcon={<X size={16} />} onClick={skipFailed} disabled={skipping}>
                تخطَّ الفاشلة ({failedList.length})
              </Button>
            )}
            <Button variant="contained" startIcon={<Send size={16} />} onClick={send} disabled={sending || running || preparing || creating || !pending}>
              {running ? 'جارٍ الإرسال…' : preparing ? 'تجهيز الرسائل…' : `إرسال ${pending} رسالة`}
            </Button>
          </header>
          <p className="si-muted">رسالة واحدة لكل عميل، تُرسل واحدة بعد الأخرى بفاصل قصير. يمكنك ترك الصفحة أثناء الإرسال.</p>
          <ul className="si-messages">
            {batch.messages.map((m) => (
              <li key={m._id} className={`is-${m.status}`}>
                <div className="si-messages__row">
                  <span><b dir="ltr">{m.customerId}</b> {m.name} <span className="si-muted" dir="ltr">{m.phone}</span></span>
                  <span className="si-muted">{m.orderIds.join('، ')}</span>
                  <span className={`si-chip is-${m.status === 'sent' ? 'ok' : m.status === 'failed' ? 'bad' : 'muted'}`}>{STATUS[m.status]}{m.sentAt ? ` ${moment(m.sentAt).format('HH:mm')}` : ''}</span>
                  <span className="si-messages__actions">
                    {m.status === 'failed' && <Button size="small" onClick={() => change(m, { status: 'pending' })}>إعادة</Button>}
                    {m.status === 'sent' && <Button size="small" startIcon={<RotateCcw size={14} />} onClick={() => resend(m)} disabled={running}>أعد الإرسال</Button>}
                    {(m.status === 'pending' || m.status === 'failed') && <Button size="small" color="inherit" startIcon={<X size={14} />} onClick={() => change(m, { status: 'skipped' })}>تخطَّ</Button>}
                    {m.status === 'skipped' && <Button size="small" onClick={() => change(m, { status: 'pending' })}>أرجعها</Button>}
                    <Button size="small" color="inherit" onClick={() => setOpen(open === m._id ? null : m._id)} aria-expanded={open === m._id}>
                      {open === m._id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}&nbsp;الرسالة
                    </Button>
                  </span>
                </div>
                {m.error && <p className="is-bad">{m.error}</p>}
                {open === m._id && <MessageText message={m} onSave={(text) => change(m, { text })} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

const MessageText = ({ message, onSave }: { message: ImportMessage, onSave: (text: string) => void }) => {
  const [text, setText] = useState(message.text);
  useEffect(() => { setText(message.text); }, [message.text]);
  return (
    <TextField multiline minRows={6} maxRows={16} fullWidth dir="rtl" value={text} disabled={message.status === 'sent'}
      onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== message.text) onSave(text); }} inputProps={{ 'aria-label': `رسالة ${message.customerId}` }} />
  );
};

export default RunStep;
