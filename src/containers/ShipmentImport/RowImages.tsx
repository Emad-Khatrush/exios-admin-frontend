import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { convertGoogleStorageUrl } from '../../utils/methods';
import { ImportImage } from './types';

type Props = {
  images: ImportImage[]
  disabled?: boolean
  onUpload: (files: File[]) => Promise<void>
  onDelete: (path: string) => Promise<void>
  // Opens the photo in the viewer beside its details
  onOpen: (path: string) => void
  label: string
  emptyText?: string
};

const isImage = (file: File) => /^image\//.test(file.type) || /\.pdf$/i.test(file.name);

// The photos of one package: drop them on the row or click to choose. Uploaded at once and kept
// with the draft; after creation they are the package's photos (and show in Admin images).
const RowImages = ({ images, disabled, onUpload, onDelete, onOpen, label, emptyText = 'اسحب الصور هنا' }: Props) => {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async (list: FileList | null) => {
    const files = Array.from(list || []).filter(isImage);
    if (!files.length || disabled) return;
    setBusy(true);
    try { await onUpload(files); } finally { setBusy(false); }
  };
  return (
    <div
      className={`si-photos${over ? ' is-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); send(e.dataTransfer.files); }}
    >
      {images.map((image) => (
        <span key={image.path} className="si-thumb">
          <button type="button" className="si-thumb__open" aria-label={`عرض الصورة مع تفاصيل ${label}`} onClick={() => onOpen(image.path)}>
            {/pdf/i.test(image.fileType || image.path) ? <span className="si-thumb__pdf">PDF</span> : <img src={convertGoogleStorageUrl(image.thumb || image.path)} alt="" loading="lazy" />}
          </button>
          {!disabled && <button type="button" className="si-thumb__delete" aria-label="حذف الصورة" onClick={() => onDelete(image.path)}><X size={12} /></button>}
        </span>
      ))}
      {!disabled && (
        <label className="si-photos__add" aria-label={`إضافة صور ${label}`}>
          <ImagePlus size={15} aria-hidden />
          <span>{busy ? 'رفع…' : images.length ? '' : emptyText}</span>
          <input type="file" accept="image/*,.pdf" multiple hidden onChange={(e) => { send(e.target.files); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );
};

export default RowImages;
