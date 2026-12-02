import { useRef } from 'react';
import { Paperclip, X } from 'lucide-react';
import { uploadDocumentFiles } from './DocumentReceipts';
import { uploadErrorText } from '../../utils/shrinkImage';

// The receipt or transfer slip picked with a payment before it is posted, uploaded right after
// (owner 2026-11-28; also quick expenses and bills paid on the spot, 2026-12-02)
const ReceiptPicker = ({ files, onChange, disabled }: { files: File[], onChange: (files: File[]) => void, disabled?: boolean }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-3">
      <input ref={input} type="file" hidden multiple accept="image/*,application/pdf"
        onChange={(e) => { const picked = Array.from(e.target.files || []); onChange([...files, ...picked]); e.target.value = ''; }} />
      <button type="button" className="acc-receipts__add" disabled={disabled} onClick={() => input.current?.click()}>
        <Paperclip size={14} /> إرفاق صورة الإيصال أو الحوالة
      </button>
      {files.length > 0 && (
        <div className="acc-receipt-picks">
          {files.map((file, index) => (
            <span key={`${file.name}-${index}`}>{file.name}
              <button type="button" aria-label={`إزالة ${file.name}`} onClick={() => onChange(files.filter((_, i) => i !== index))}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// Uploads the picked receipts onto a posted payment. Returns '' when done (or nothing to do), else
// why it failed: the payment itself is posted, the receipt can still be attached from its list.
export const attachReceipts = async (paymentId: string | undefined, files: File[]): Promise<string> => {
  if (!files.length || !paymentId) return '';
  try {
    await uploadDocumentFiles('AccountingSupplierPayment', paymentId, files);
    return '';
  } catch (err) {
    return uploadErrorText(err);
  }
};

export default ReceiptPicker;
