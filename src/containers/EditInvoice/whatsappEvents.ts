// What happened to WhatsApp lately (GET whatsapp/status → events, kept on the server across restarts),
// said in Arabic on the WhatsApp panel (owner 2026-12-11: the reason of a disconnect was never known)
export type WhatsappEvent = { at?: string; type: string; detail?: string };

const LABELS: Record<string, string> = {
  ready: 'متصل',
  qr: 'يحتاج مسح QR',
  disconnected: 'انقطع الاتصال',
  'session-deleted': 'حُذفت الجلسة المحفوظة',
  restart: 'إعادة تشغيل',
  'start-failed': 'فشل التشغيل',
  'stopped-memory': 'توقف بسبب الذاكرة',
  'owner-alert': 'أُرسل تنبيه للمالك',
};

export const whatsappEventText = ({ type, detail }: WhatsappEvent) =>
  [LABELS[type] || type, detail].filter(Boolean).join(' — ');
