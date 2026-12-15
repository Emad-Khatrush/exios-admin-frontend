import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import { PhoneCall } from 'lucide-react';
import api from '../../api';
import { useStaffAccess } from '../../utils/useStaffAccess';
import { requestError } from '../Loyalty/PaymentPoints';
import { useFullList } from '../CustomerAnalytics/fullList';
import { Num } from './shared';

type Query = Record<string, string | number | null | undefined>

// «أنشئ مهام اتصال» beside a customer list of the analyses (owner 2026-12-15): the whole list becomes
// call tasks for the employees, with the goal and what to say written here. Managers only.
export const CallTasksButton = ({ section, query, pick, total, listName }: {
  section: string, query: Query, pick: (data: any) => { id: string }[] | undefined, total: number, listName: string
}) => {
  const staff = useStaffAccess();
  const fetchAll = useFullList();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [points, setPoints] = useState('');
  const [dueDays, setDueDays] = useState(3);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean, text: string } | null>(null);

  if (!staff.can('followups_manage')) return null;

  const close = () => {
    if (busy) return;
    if (result?.ok) { setTitle(''); setGoal(''); setPoints(''); }
    setOpen(false); setResult(null);
  };
  const create = async () => {
    setBusy(true); setResult(null);
    try {
      const rows = await fetchAll(section, query, pick);
      const ids = Array.from(new Set(rows.map((r) => r.id).filter(Boolean)));
      if (!ids.length) { setResult({ ok: false, text: 'القائمة فارغة الآن.' }); return; }
      const res = await api.post('followups/campaigns', {
        title: title.trim(), goal: goal.trim(), points: points.split('\n').map((p) => p.trim()).filter(Boolean), dueDays, source: listName, ids,
      });
      const d = res.data;
      const skipped = (d.skipped?.open || 0) + (d.skipped?.recent || 0) + (d.skipped?.blocked || 0) + (d.skipped?.handled || 0);
      setResult({
        ok: true,
        text: `أُنشئت ${d.created} مهمة (منها ${d.holdout} للمقارنة بلا اتصال).`
          + (skipped ? ` تُرك ${skipped}: لهم مهمة مفتوحة أو اتصلنا بهم مؤخراً أو طلبوا ألا نتصل.` : '')
          + (d.noPhone ? ` ${d.noPhone} بلا رقم هاتف.` : '')
          + ' تتابعها في «متابعة العملاء» ← الحملات.',
      });
    } catch (e) {
      setResult({ ok: false, text: requestError(e, 'تعذّر إنشاء المهام. أعد المحاولة.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outlined" size="small" startIcon={<PhoneCall size={16} />} onClick={() => setOpen(true)} disabled={!total}>أنشئ مهام اتصال</Button>
      <Dialog open={open} onClose={close} fullWidth maxWidth="sm" dir="rtl">
        <DialogTitle>مهام اتصال لـ «{listName}»</DialogTitle>
        <DialogContent className="ca-dialog fu-dialog">
          <p className="ca-dialog__lead">
            كل القائمة: <strong><Num>{total}</Num></strong> عميل. توزَّع على الموظفين كما في المهام اليومية،
            ويُترك جزء صغير بلا اتصال للمقارنة. ما تكتبه هنا يظهر للموظف في كل مهمة.
          </p>
          <TextField label="اسم الحملة" fullWidth size="small" value={title} onChange={(e) => setTitle(e.target.value)} inputProps={{ maxLength: 120 }} />
          <TextField label="هدف الاتصال" fullWidth size="small" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="مثلاً: نريد أن يجرب عرض الشحن المجاني على أول طلب بحري" />
          <TextField label="ماذا يقول الموظف (سطر لكل نقطة)" fullWidth multiline minRows={4} value={points} onChange={(e) => setPoints(e.target.value)} />
          <TextField label="مهلة المهمة (أيام)" type="number" size="small" value={dueDays} onChange={(e) => setDueDays(Number(e.target.value))} sx={{ width: 160 }} />
          {result && <Alert severity={result.ok ? 'success' : 'error'}>{result.text}</Alert>}
        </DialogContent>
        <DialogActions>
          {result?.ok ? <Button onClick={close}>إغلاق</Button> : (
            <>
              <Button onClick={close} disabled={busy}>إلغاء</Button>
              <Button variant="contained" onClick={create} disabled={busy || !title.trim() || !goal.trim()}>{busy ? 'جارٍ الإنشاء…' : 'أنشئ المهام'}</Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
};
