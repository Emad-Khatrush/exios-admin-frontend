import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Skeleton, Snackbar } from '@mui/material';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import { getImport } from './api';
import SetupStep from './SetupStep';
import ReviewStep from './ReviewStep';
import RunStep from './RunStep';
import ImportLog from './ImportLog';
import { ImportBatch } from './types';
import './shipmentImport.scss';

// The order pages' look (the admin's green, 8px controls) in Readex Pro and larger text, for long
// review sessions (owner 2026-12-01). Readex Pro is already loaded in public/index.html.
const FONT = "'Readex Pro', 'IBM Plex Sans Arabic', 'Segoe UI', sans-serif";
const theme = createTheme({
  direction: 'rtl',
  typography: { htmlFontSize: 20, fontSize: 16, fontFamily: FONT, button: { textTransform: 'none', fontWeight: 600, fontSize: '0.95rem' } },
  palette: {
    primary: { main: '#007b3d', dark: '#00602f', light: '#4caf7d', contrastText: '#ffffff' },
    success: { main: '#007b3d', dark: '#00602f', contrastText: '#ffffff' },
    error: { main: '#c62828' },
    text: { primary: '#1c2530', secondary: '#5d6875' },
    divider: '#e4e8ee',
  },
  shape: { borderRadius: 8 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiFormControl: { defaultProps: { size: 'small' } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 12 } } },
    MuiTooltip: { styleOverrides: { tooltip: { fontSize: 14, fontFamily: FONT } } },
  },
});

type Toast = { type: 'success' | 'error', text: string } | null;

// Smart shipment import (إدخال الشحنات الذكي, owner 2026-12-01): /shipment-import (setup and
// upload), /shipment-import/:id (review while a draft, then creation and messages),
// /shipment-import/log (every batch by day).
const BatchPage = ({ id, toast }: { id: string, toast: (type: 'success' | 'error', text: string) => void }) => {
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<any>(null);

  const load = useCallback(async () => {
    try {
      setBatch(await getImport(id));
      setError('');
    } catch (e) {
      setError(apiErrorMessage(e, 'تعذر تحميل الدفعة'));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // While the server creates or sends, follow its progress
  useEffect(() => {
    clearTimeout(timer.current);
    if (batch?.job.running || batch?.status === 'creating') timer.current = setTimeout(load, 2000);
    return () => clearTimeout(timer.current);
  }, [batch, load]);

  if (error) return <Alert severity="error" action={<Button onClick={load}>إعادة</Button>}>{error}</Alert>;
  if (!batch) return <div className="si-loading"><Skeleton height={56} /><Skeleton height={40} width="60%" /><Skeleton variant="rectangular" height={420} /></div>;
  // A batch back in review after an error keeps showing review; created orders show as created
  if (batch.status === 'draft' && !batch.job.running) return <ReviewStep batch={batch} setBatch={setBatch} toast={toast} onCreated={load} />;
  return <RunStep batch={batch} setBatch={setBatch} toast={toast} refresh={load} />;
};

const ShipmentImport = ({ log = false }: { log?: boolean }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [toast, setToast] = useState<Toast>(null);
  const show = useCallback((type: 'success' | 'error', text: string) => setToast({ type, text }), []);
  return (
    <ThemeProvider theme={theme}>
      <div className="si-page" dir="rtl">
        {(id || log) && <nav className="si-crumbs"><button type="button" onClick={() => navigate('/shipment-import')}>إدخال الشحنات</button>{log && <span> / سجل الإدخال</span>}</nav>}
        {log ? <ImportLog /> : id ? <BatchPage key={id} id={id} toast={show} /> : <SetupStep />}
        <Snackbar open={!!toast} autoHideDuration={5000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
          {toast ? <Alert severity={toast.type} onClose={() => setToast(null)}>{toast.text}</Alert> : <span />}
        </Snackbar>
      </div>
    </ThemeProvider>
  );
};

export default ShipmentImport;
