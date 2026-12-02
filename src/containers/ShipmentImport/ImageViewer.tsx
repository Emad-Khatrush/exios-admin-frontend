import { useEffect, useState } from 'react';
import { Dialog, IconButton, useMediaQuery } from '@mui/material';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { convertGoogleStorageUrl } from '../../utils/methods';
import { activeRows } from './reviewRules';
import { ImportBatch, ImportGroup, ImportRow } from './types';
import { ViewerItem } from './viewer';

const METHOD = { air: 'جوي', sea: 'بحري', unknown: 'غير معروف' } as const;
const isPdf = (path: string, type?: string) => /pdf/i.test(type || '') || /\.pdf(?:[?#]|$)/i.test(path);

type Props = { items: ViewerItem[], start: number, batch: ImportBatch, group: ImportGroup, onClose: () => void };

// A line of the details: what the system took, and the file's own value when it differs
const Line = ({ label, value, raw }: { label: string, value: React.ReactNode, raw?: string }) => (
  <div className="si-viewer__line">
    <dt>{label}</dt>
    <dd>{value}{raw !== undefined && raw !== '' && String(raw) !== String(value) && <span className="si-viewer__raw">في الملف: <bdi>{raw}</bdi></span>}</dd>
  </div>
);

const PackageDetails = ({ row, batch }: { row: ImportRow, batch: ImportBatch }) => {
  const customer = row.customer ? batch.customers[row.customer] : undefined;
  return (
    <dl>
      <Line label="رقم التتبع" value={<bdi dir="ltr">{row.tracking}</bdi>} raw={row.rawTracking} />
      <Line label="العميل" value={<><bdi dir="ltr">{customer?.customerId || '-'}</bdi> {customer?.name}</>} raw={row.rawCode} />
      <Line label="وصل المخزن" value={row.date} />
      <Line label="الطريقة" value={METHOD[row.method]} raw={row.rawMethod} />
      <Line label="الصناديق" value={row.boxes} />
      {row.method === 'air' ? <Line label="الوزن" value={`${row.weight} كجم`} /> : <Line label="الحجم" value={`${row.cbm} CBM`} />}
      {row.method !== 'air' && row.weight > 0 && <Line label="الوزن" value={`${row.weight} كجم`} />}
      {row.blocked && <Line label="ممنوع من الشحن" value={row.blockReason || 'نعم'} />}
      <Line label="السطر في الملف" value={row.line} />
    </dl>
  );
};

const OrderDetails = ({ group, batch }: { group: ImportGroup, batch: ImportBatch }) => {
  const customer = group.customer ? batch.customers[group.customer] : undefined;
  const rows = activeRows(group, batch.rows);
  return (
    <>
      <dl>
        <Line label="العميل" value={<><bdi dir="ltr">{group.customerId}</bdi> {customer?.name}</>} />
        <Line label="وصل المخزن" value={group.date} />
        <Line label="الطريقة" value={METHOD[group.method]} />
        <Line label="المدينة" value={group.city} />
      </dl>
      <table className="si-viewer__packages">
        <thead><tr><th>رقم التتبع</th><th>صناديق</th><th>{group.method === 'air' ? 'كجم' : 'CBM'}</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r._id}><td dir="ltr">{r.tracking}</td><td>{r.boxes}</td><td>{group.method === 'air' ? r.weight : r.cbm}</td></tr>)}
        </tbody>
      </table>
    </>
  );
};

// A photo large, with what the system read for its shipment beside it, for a quick comparison.
// ← → move between the order's photos.
const ImageViewer = ({ items, start, batch, group, onClose }: Props) => {
  const [index, setIndex] = useState(start);
  // A phone: the whole screen, the photo first and its details under it
  const phone = useMediaQuery('(max-width: 700px)');
  useEffect(() => { setIndex(start); }, [start]);
  const count = items.length;
  const item = items[Math.min(index, count - 1)];
  // Right to left: the right arrow goes back, the left arrow forward
  const move = (step: number) => setIndex((i) => (i + step + count) % count);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') move(1);
      if (event.key === 'ArrowRight') move(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!item) return null;
  const url = convertGoogleStorageUrl(item.image.path);
  return (
    <Dialog open onClose={onClose} fullWidth fullScreen={phone} maxWidth="md" PaperProps={{ className: 'si-viewer' }}>
      <div className="si-viewer__body" dir="rtl">
        <aside className="si-viewer__side">
          <header>
            <span className={`si-chip ${item.kind === 'admin' ? 'is-warn' : 'is-ok'}`}>{item.kind === 'admin' ? 'صورة أدمن، لا يراها العميل' : 'صورة شحنة، يراها العميل'}</span>
            <IconButton aria-label="إغلاق" onClick={onClose}><X size={20} /></IconButton>
          </header>
          {item.kind === 'package' && item.row ? <PackageDetails row={item.row} batch={batch} /> : <OrderDetails group={group} batch={batch} />}
          <footer>
            <span className="si-muted" dir="ltr">{index + 1} / {count}</span>
            <a href={url} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden /> فتح الأصل</a>
          </footer>
        </aside>
        <div className="si-viewer__stage">
          {isPdf(item.image.path, item.image.fileType)
            ? <iframe title="ملف PDF" src={url} />
            : <img src={url} alt={item.kind === 'package' ? `صورة الطرد ${item.row?.tracking}` : 'صورة أدمن'} />}
          {count > 1 && <>
            <IconButton className="si-viewer__nav is-prev" aria-label="الصورة السابقة" onClick={() => move(-1)}><ChevronRight size={28} /></IconButton>
            <IconButton className="si-viewer__nav is-next" aria-label="الصورة التالية" onClick={() => move(1)}><ChevronLeft size={28} /></IconButton>
          </>}
        </div>
      </div>
    </Dialog>
  );
};

export default ImageViewer;
