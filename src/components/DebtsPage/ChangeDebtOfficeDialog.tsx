import { Alert, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem, Select } from "@mui/material";
import { useState } from "react";
import api from "../../api";
import { Debt } from "../../models";
import { getErrorMessage } from "../../utils/errorHandler";
import { useOffices } from "../../utils/useOffices";
import { formatAmount } from "./wrapper-util";

type Props = {
  debt: Debt
  open: boolean
  onClose: () => void
  onChanged: () => void
}

// The offices the debts page lists (its tabs)
const DEBT_OFFICES = ['tripoli', 'benghazi'];

// Moves a debt to another office's follow-up (owner 2026-12-14): admin, accountant and cashier.
// The entries already in the books keep their office; only who follows the debt changes.
const ChangeDebtOfficeDialog = (props: Props) => {
  const { debt } = props;
  const offices = useOffices().filter((o) => DEBT_OFFICES.includes(o.code));
  const current = offices.find((o) => o.code === debt.createdOffice);
  const choices = offices.filter((o) => o.code !== debt.createdOffice);
  const [office, setOffice] = useState('');
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);

  const close = () => {
    if (isLoading) return;
    setOffice('');
    setError(undefined);
    props.onClose();
  }

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!office) return;

    try {
      setIsLoading(true);
      setError(undefined);
      await api.update(`balances/${debt._id}/office`, { office });
      setOffice('');
      props.onChanged();
    } catch (error: any) {
      const message = error?.response?.data?.message;
      const known = message ? getErrorMessage(message) : '';
      setError(known && !known.startsWith('unexpected error') ? known : message || 'تعذّر تغيير المكتب، حاول مرة أخرى');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={close}
      maxWidth="xs"
      fullWidth
      PaperProps={{ sx: { borderRadius: '12px' } }}
    >
      <form onSubmit={onSubmit}>
        <DialogTitle>
          <span className="debt-dialog-title">
            <strong>Change office</strong>
            <span>{debt.owner?.firstName} {debt.owner?.lastName} ({debt.owner?.customerId})</span>
          </span>
        </DialogTitle>

        <DialogContent>
          {error &&
            <Alert severity="error" className="mb-3">{error}</Alert>
          }

          <div className="debt-dialog-facts">
            <div>
              <span>Current office</span>
              <strong style={{ textTransform: 'capitalize' }}>{current?.name || debt.createdOffice}</strong>
            </div>
            <div>
              <span>Remaining</span>
              <strong className="is-owed">{formatAmount(Number(debt.amount) || 0)} {debt.currency}</strong>
            </div>
          </div>

          <p className="debt-dialog-copy" dir="rtl">
            ينتقل الدين إلى قائمة المكتب الجديد ليتابعه ويستلم دفعاته. لا تتغير القيود المحاسبية المسجلة سابقًا، ويُحفظ التغيير في سجل الدين.
          </p>

          <FormControl fullWidth required>
            <InputLabel id="change-debt-office">المكتب الجديد</InputLabel>
            <Select
              labelId="change-debt-office"
              label="المكتب الجديد"
              value={office}
              onChange={(event) => setOffice(String(event.target.value))}
            >
              {choices.map((o) => <MenuItem key={o.code} value={o.code}>{o.name}</MenuItem>)}
            </Select>
          </FormControl>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <button type="button" className="debts-btn is-ghost" onClick={close} disabled={isLoading}>Cancel</button>
          <button type="submit" className="debts-btn is-primary" disabled={isLoading || !office}>
            {isLoading ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : 'حفظ المكتب'}
          </button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

export default ChangeDebtOfficeDialog;
