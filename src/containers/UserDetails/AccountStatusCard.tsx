import { CircularProgress, TextField } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Ban, RotateCcw } from 'lucide-react';
import api from '../../api';

type HistoryEntry = { action: 'deactivate' | 'reactivate', reason?: string, at: string, byName?: string };
type Status = { isCanceled: boolean, statusHistory: HistoryEntry[] };
type Props = { userId: string, onChanged: (isCanceled: boolean) => void };

const MIN_REASON = 10;

const formatWhen = (at: string) => new Date(at).toLocaleString('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

// Customer > Settings: deactivate or reactivate the customer's account (owner, 2026-12-16).
// Admins only change it, with a detailed reason; staff see the status and every past change.
// While deactivated the customer cannot sign in or use the app; nothing else is touched.
export const AccountStatusCard = ({ userId, onChanged }: Props) => {
  const isAdmin = useSelector((state: any) => !!state.session?.account?.roles?.isAdmin);

  const [status, setStatus] = useState<Status>();
  const [loadError, setLoadError] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    setLoadError(false);
    api.get(`customer/${userId}/status`)
      .then((response: any) => { if (active) setStatus(response.data); })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [userId]);

  const deactivating = !status?.isCanceled;
  const reasonOk = !deactivating || reason.trim().length >= MIN_REASON;

  const close = () => { setIsOpen(false); setReason(''); setError(undefined); };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reasonOk) return;
    try {
      setIsSaving(true);
      setError(undefined);
      const response = await api.update(`customer/${userId}/status`, {
        action: deactivating ? 'deactivate' : 'reactivate',
        reason: reason.trim(),
      });
      setStatus(response.data);
      onChanged(!!response.data?.isCanceled);
      close();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not change the account status.');
    } finally {
      setIsSaving(false);
    }
  }

  const history = [...(status?.statusHistory || [])].reverse();

  return (
    <section className={`ci-card as-card${status?.isCanceled ? ' is-canceled' : ''}`} aria-labelledby="as-title">
      <div className="ci-card-head">
        <div>
          <h2 id="as-title">
            Account status
            {status && <span className={`as-pill ${status.isCanceled ? 'is-off' : 'is-on'}`}>{status.isCanceled ? 'Deactivated' : 'Active'}</span>}
          </h2>
          <p>
            {status?.isCanceled
              ? 'The customer cannot sign in or use the app. Orders, wallet and debts are kept.'
              : 'Deactivate the account to stop the customer from signing in. Nothing is deleted and it can be reactivated.'}
            {!isAdmin && ' Only admins can change it.'}
          </p>
        </div>
        {isAdmin && status && !isOpen && (
          <button type="button" className={`ci-btn ${deactivating ? 'is-danger' : 'is-primary'}`} onClick={() => setIsOpen(true)}>
            {deactivating ? <Ban size={15} strokeWidth={2} /> : <RotateCcw size={15} strokeWidth={2} />}
            {deactivating ? 'Deactivate account' : 'Reactivate account'}
          </button>
        )}
      </div>

      {!status && !loadError && <CircularProgress size={20} />}
      {loadError && <div className="ci-note is-error" role="alert">Could not load the account status.</div>}

      {isOpen && (
        <form className="as-form" onSubmit={onSubmit}>
          <div className="ci-field">
            <label className="ci-label" htmlFor="as-reason">
              {deactivating ? <>Reason for deactivation<em aria-hidden="true">*</em></> : <>Note<small>Optional</small></>}
            </label>
            <TextField
              id="as-reason"
              multiline
              minRows={3}
              fullWidth
              size="small"
              value={reason}
              onChange={(event) => { setReason(event.target.value); setError(undefined); }}
              inputProps={{ dir: 'auto', maxLength: 2000 }}
              autoFocus
            />
            {deactivating && (
              <span className="ci-hint">
                Write what happened in detail (at least {MIN_REASON} characters). Staff will see it on this page.
              </span>
            )}
          </div>

          {error && <div className="ci-note is-error" role="alert">{error}</div>}

          <div className="ci-actions">
            <button type="button" className="ci-btn is-ghost" onClick={close} disabled={isSaving}>Cancel</button>
            <button type="submit" className={`ci-btn ${deactivating ? 'is-danger' : 'is-primary'}`} disabled={isSaving || !reasonOk}>
              {isSaving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : deactivating ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="as-history" aria-label="Status history">
          {history.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className={entry.action === 'deactivate' ? 'is-off' : 'is-on'}>
              <div className="as-history-head">
                <strong>{entry.action === 'deactivate' ? 'Deactivated' : 'Reactivated'}</strong>
                <span>{formatWhen(entry.at)}{entry.byName ? ` · by ${entry.byName}` : ''}</span>
              </div>
              {entry.reason && <p dir="auto">{entry.reason}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
