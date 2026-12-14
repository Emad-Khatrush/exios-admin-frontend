import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import { useState } from 'react';
import api from '../../api';

export type PackageRef = { orderId: string, packageId: string };

type Props = {
  mode: 'lost' | 'found'
  packages: PackageRef[]
  // What the packages are, e.g. a tracking number; otherwise their count
  label?: string
  source?: 'order' | 'trip'
  tripId?: string
  open: boolean
  onClose: () => void
  onDone: () => void
}

// Reports packages lost with their details, or marks them found with a statement (owner
// 2026-12-14). Staff only: the customer does not see either.
const LostPackageDialog = (props: Props) => {
  const { mode, packages } = props;
  const isLost = mode === 'lost';
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const what = props.label || (packages.length === 1 ? 'طرد واحد' : `${packages.length} طرود`);

  const close = () => {
    if (isLoading) return;
    setText('');
    setError(undefined);
    props.onClose();
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() || !packages.length) return;
    try {
      setIsLoading(true);
      setError(undefined);
      if (isLost) {
        await api.update('packages/lost', { packages, details: text.trim(), source: props.source || 'order', ...(props.tripId && { tripId: props.tripId }) });
      } else {
        await api.update('packages/found', { packages, note: text.trim() });
      }
      setText('');
      props.onDone();
    } catch (error: any) {
      setError(error?.response?.data?.message || 'تعذّر الحفظ، حاول مرة أخرى');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={props.open} onClose={close} maxWidth="xs" fullWidth dir="rtl" PaperProps={{ sx: { borderRadius: '12px' } }}>
      <form onSubmit={onSubmit}>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {isLost ? 'إبلاغ عن طرد مفقود' : 'تم العثور على الطرد'}
          <span style={{ display: 'block', fontSize: 13, fontWeight: 500, color: '#5d6875' }}><bdi>{what}</bdi></span>
        </DialogTitle>
        <DialogContent>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <p style={{ fontSize: 13, color: '#5d6875', margin: '0 0 14px', lineHeight: 1.7 }}>
            {isLost
              ? 'يُعلَّم الطرد مفقودًا ويظهر في X-Tracking تحت «طرود مفقودة» للمراجعة. لا يراه العميل، ولا يُسجَّل أي قيد محاسبي.'
              : 'يرجع الطرد لحالته العادية، ويُحفظ البيان مع بلاغ الفقدان في سجل الطرد.'}
          </p>
          <TextField
            fullWidth
            multiline
            minRows={3}
            required
            autoFocus
            label={isLost ? 'تفاصيل الفقدان' : 'بيان العثور'}
            placeholder={isLost ? 'متى وأين اكتُشف الفقد، وما الذي تم التحقق منه' : 'أين وُجد الطرد ومن وجده'}
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputProps={{ dir: 'auto', maxLength: 1000 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button type="button" onClick={close} disabled={isLoading}>إلغاء</Button>
          <Button type="submit" variant="contained" color={isLost ? 'error' : 'success'} disabled={isLoading || !text.trim() || !packages.length}>
            {isLoading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : isLost ? 'تسجيل كمفقود' : 'تأكيد أنه وُجد'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default LostPackageDialog;
