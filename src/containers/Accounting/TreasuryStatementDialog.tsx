import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material';
import { todayLibya } from './accountingApi';
import { accountLabel } from './useAccountingData';
import { periodPresets } from './ledgerExport';
import DayField from './DayField';

// «كشف حساب خزينة» (owner 2026-12-02): a box or bank and a period, then its statement opens, ready
// to print as PDF or save as Excel for the auditor
const TreasuryStatementDialog = ({ accounts, onClose }: { accounts: any[], onClose: () => void }) => {
  const navigate = useNavigate();
  const presets = periodPresets(todayLibya());
  const month = presets.find((p) => p.key === 'month')!;
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState(month.from);
  const [to, setTo] = useState(month.to);

  const open = () => navigate(`/accounting/accounts/${accountId}?from=${from}&to=${to}`);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" dir="rtl">
      <DialogTitle>كشف حساب خزينة</DialogTitle>
      <DialogContent>
        <TextField select fullWidth label="الخزينة أو البنك" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="mt-2">
          {accounts.map((a) => <MenuItem key={a._id} value={a._id}>{accountLabel(a)}</MenuItem>)}
        </TextField>
        <div className="acc-period-presets" role="group" aria-label="فترة سريعة">
          {presets.map((period) => (
            <Chip key={period.key} label={period.label} size="small" clickable color={from === period.from && to === period.to ? 'primary' : 'default'}
              onClick={() => { setFrom(period.from); setTo(period.to); }} />
          ))}
        </div>
        <div className="acc-form-grid mt-3">
          <DayField label="من" InputLabelProps={{ shrink: true }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <DayField label="إلى" InputLabelProps={{ shrink: true }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <p className="acc-muted mt-2 mb-0">يفتح الكشف بكل الحركات والرصيد الجاري، ومنه: Excel أو طباعة / PDF.</p>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>إلغاء</Button>
        <Button variant="contained" disabled={!accountId || !from || !to || from > to} onClick={open}>عرض الكشف</Button>
      </DialogActions>
    </Dialog>
  );
};

export default TreasuryStatementDialog;
