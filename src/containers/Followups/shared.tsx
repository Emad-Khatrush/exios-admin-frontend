import { ReactNode } from 'react';
import { Status } from './types';

export const REASON_TEXT: Record<string, string> = {
  lowRating: 'تقييم منخفض',
  atRisk: 'في خطر التوقف',
  newCustomer: 'عميل جديد',
  noOrder: 'سجّل ولم يطلب',
  campaign: 'حملة',
};

export const STATUS_TEXT: Record<Status, string> = { good: 'جيد', watch: 'انتبه', help: 'يحتاج مساعدة' };

export const Num = ({ children }: { children: ReactNode }) => <bdi dir="ltr" className="lp-num">{children}</bdi>;

export const pct = (rate?: number | null) => (rate == null ? '—' : `${Math.round(rate * 100)}%`);

// Libyan numbers in any shape (0912345678, 912345678, +218…) to a wa.me link
export const whatsappLink = (phone?: string | null) => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^(00)?218/, '').replace(/^0/, '');
  return digits ? `https://wa.me/218${digits}` : '';
};

export const StatusBadge = ({ status }: { status: Status | null }) => (status
  ? <span className={`fu-status fu-status--${status}`}>{STATUS_TEXT[status]}</span>
  : <span className="fu-status">—</span>);
