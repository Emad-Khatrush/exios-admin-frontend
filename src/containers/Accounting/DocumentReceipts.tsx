import { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { Paperclip, X } from 'lucide-react';
import FileViewer from '../../components/FileViewer/FileViewer';
import api from '../../api';
import { acc, errorText } from './accountingApi';
import { MAX_UPLOAD_BYTES, shrinkImage, uploadErrorText } from '../../utils/shrinkImage';

// The receipts of an accounting document (a supplier payment, owner 2026-11-28): small thumbnails
// that open the viewer, a button to add more, and an × to take a wrong one off (asked first).
// Stored by the generic document attachments route; a removed file stays in storage as an archive.
const isImage = (file: any) => /^image\//.test(file?.fileType || '') || /\.(jpe?g|png|gif|webp|bmp|heic|avif)$/i.test(file?.path || '');

// Photos are made light first; a file still over the API's limit is refused here with a clear reason
export const uploadDocumentFiles = async (model: string, id: string, files: File[]) => {
  const ready = await Promise.all(files.map((file) => shrinkImage(file)));
  const tooBig = ready.find((file) => file.size > MAX_UPLOAD_BYTES);
  // eslint-disable-next-line no-throw-literal
  if (tooBig) throw { response: { data: { message: `الملف ${tooBig.name} أكبر من 10 ميجابايت حتى بعد تصغيره.` } } };
  const body = new FormData();
  ready.forEach((file) => body.append('files', file));
  // Sent as a file upload, not through the JSON client: it labels the body as JSON, the server then
  // tries to read the photo as JSON and closes the connection ("Network Error", owner 2026-11-28).
  // fetchFormData never throws: a refusal comes back as the body, a cut connection as an Error.
  const result: any = await api.fetchFormData(`accounting/documents/${model}/${id}/attachments`, 'POST', body);
  if (result instanceof Error) throw result;
  // eslint-disable-next-line no-throw-literal
  if (!result || result.success === false || !Array.isArray(result.attachments)) throw { response: { data: { message: result?.message || 'تعذر حفظ الإيصال.' } } };
  return result.attachments as any[];
};

const SHOWN = 3;

const DocumentReceipts = ({ model, id, files, canAdd = true, onChange }: {
  // canAdd: the document can still be changed (not canceled): adding and removing receipts
  model: string, id: string, files?: any[], canAdd?: boolean, onChange?: (files: any[]) => void
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [list, setList] = useState<any[]>(files || []);
  const [viewing, setViewing] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [removing, setRemoving] = useState<{ file: any, index: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const changed = (next: any[]) => { setList(next); onChange?.(next); };

  const add = async (picked: FileList | null) => {
    if (!picked?.length) return;
    setBusy(true); setError('');
    try {
      changed(await uploadDocumentFiles(model, id, Array.from(picked)));
    } catch (err) {
      console.error('receipt upload failed', err);
      setError(uploadErrorText(err));
    }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };

  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true); setError('');
    try {
      const res = await acc.delete(`documents/${model}/${id}/attachments`, { filename: removing.file.filename, path: removing.file.path });
      changed(res.data.attachments || []);
      setRemoving(null);
    } catch (err) {
      setError(errorText(err));
      setRemoving(null);
    }
    finally { setBusy(false); }
  };

  const shown = expanded ? list : list.slice(0, SHOWN);

  return (
    <span className="acc-receipts" onClick={(event) => event.stopPropagation()}>
      {shown.map((file, index) => (
        <span key={file.filename || file.path || index} className="acc-receipts__item">
          <button type="button" className="acc-receipts__thumb" title="عرض الإيصال" onClick={() => setViewing(index)}>
            {isImage(file) ? <img src={file.path} alt="" loading="lazy" /> : <Paperclip size={14} />}
          </button>
          {canAdd && (
            <button type="button" className="acc-receipts__remove" aria-label="حذف الإيصال" title="حذف الإيصال" disabled={busy}
              onClick={() => setRemoving({ file, index })}><X size={10} strokeWidth={3} /></button>
          )}
        </span>
      ))}
      {!expanded && list.length > SHOWN && (
        <button type="button" className="acc-receipts__more" title="إظهار كل الإيصالات" onClick={() => setExpanded(true)}>+{list.length - SHOWN}</button>
      )}
      {canAdd && (
        <>
          <input ref={input} type="file" hidden multiple accept="image/*,application/pdf" onChange={(event) => add(event.target.files)} />
          <button type="button" className="acc-receipts__add" disabled={busy} onClick={() => input.current?.click()} title="إرفاق صورة الإيصال">
            <Paperclip size={14} /> {busy ? '…' : list.length ? 'إضافة' : 'إرفاق إيصال'}
          </button>
        </>
      )}
      {error && <span className="acc-receipts__error">{error}</span>}
      <FileViewer open={viewing !== null} files={list} startIndex={viewing || 0} onClose={() => setViewing(null)} />

      <Dialog open={!!removing} onClose={() => !busy && setRemoving(null)} maxWidth="xs" fullWidth dir="rtl">
        <DialogTitle>حذف الإيصال؟</DialogTitle>
        <DialogContent>
          {removing && isImage(removing.file) && <img src={removing.file.path} alt="" style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 8, marginBottom: 12 }} />}
          <DialogContentText>يُزال الإيصال من الدفعة. الدفعة نفسها ومبالغها لا تتغير، ويُسجَّل الحذف في سجل التدقيق.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)} disabled={busy}>رجوع</Button>
          <Button color="error" variant="contained" onClick={remove} disabled={busy}>{busy ? 'جارٍ الحذف…' : 'حذف الإيصال'}</Button>
        </DialogActions>
      </Dialog>
    </span>
  );
};

export default DocumentReceipts;
