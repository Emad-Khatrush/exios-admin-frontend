import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, TextField } from '@mui/material';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import { Outcome, Task } from './types';

// «سجّل الاتصال»: what happened on the call, and a note the next caller will read
const CallDialog = ({ task, outcomes, complaints, maxTries, onClose, onSaved }: {
  task: Task, outcomes: Outcome[], complaints: Record<string, string>, maxTries: number, onClose: () => void, onSaved: () => void
}) => {
  const [outcome, setOutcome] = useState('');
  const [complaint, setComplaint] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tries = (task.calls || []).filter((c) => c.outcome === 'noAnswer').length;
  const ready = !!outcome && (outcome !== 'complained' || !!complaint);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`followups/tasks/${task._id}/calls`, { outcome, ...(outcome === 'complained' ? { complaint } : {}), note: note.trim() });
      onSaved();
    } catch (e) {
      setError(requestError(e, 'تعذّر حفظ الاتصال. أعد المحاولة.'));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" dir="rtl">
      <DialogTitle>اتصال مع {task.customerName}</DialogTitle>
      <DialogContent className="fu-dialog">
        <RadioGroup value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="نتيجة الاتصال">
          {outcomes.map((o) => <FormControlLabel key={o.key} value={o.key} control={<Radio size="small" />} label={o.label} />)}
        </RadioGroup>
        {outcome === 'complained' && (
          <fieldset className="fu-dialog__sub">
            <legend>سبب الشكوى</legend>
            <RadioGroup row value={complaint} onChange={(e) => setComplaint(e.target.value)}>
              {Object.entries(complaints).map(([key, label]) => <FormControlLabel key={key} value={key} control={<Radio size="small" />} label={label} />)}
            </RadioGroup>
          </fieldset>
        )}
        {outcome === 'noAnswer' && <p className="fu-hint">تبقى المهمة عندك وتعود غداً. هذه المحاولة رقم <bdi>{tries + 1}</bdi> من <bdi>{maxTries}</bdi>؛ بعدها تُغلق المهمة.</p>}
        {outcome === 'doNotCall' && <p className="fu-hint">لن تُنشأ له مهام اتصال بعد اليوم.</p>}
        <TextField label="ملاحظة" multiline minRows={3} fullWidth value={note} onChange={(e) => setNote(e.target.value)} placeholder="ماذا قال العميل؟ يقرؤها من يتصل به بعدك." inputProps={{ maxLength: 1000 }} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button variant="contained" onClick={save} disabled={!ready || busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default CallDialog;
