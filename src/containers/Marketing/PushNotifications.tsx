import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Radio, RadioGroup, TextField } from '@mui/material';
import { Bell, Send } from 'lucide-react';
import api from '../../api';
import { LIBYAN_CITIES } from '../../components/InvoiceForm/constants';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import SentNotifications from './SentNotifications';
import { audienceOf, BODY_MAX, formProblem, OPEN_PAGES, parseCodes, PushForm, TITLE_MAX, urlOf } from './pushForm';

// Marketing's own notifications to customers' phones (owner 2026-12-02): an offer, an announcement...
// to every customer, a city's customers or chosen customers. Saved on their notifications page in
// the app too, so those without phone notifications still read it there.
const BLANK: PushForm = { title: '', body: '', open: '/home', customUrl: '', audience: 'all', city: '', codes: '' };

const PushNotifications = () => {
  const [form, setForm] = useState<PushForm>(BLANK);
  const [reach, setReach] = useState<{ customers: number, withPhones: number, unknownCodes?: string[] } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const problem = formProblem(form);
  const audience = audienceOf(form);

  // How many it would reach, as the audience is chosen
  const audienceKey = JSON.stringify(audience);
  useEffect(() => {
    setReach(null);
    if ((audience.type === 'city' && !form.city) || (audience.type === 'codes' && !parseCodes(form.codes).length)) return;
    const timer = setTimeout(() => {
      api.post('marketing/push/preview', { audience }).then((res: any) => setReach(res.data)).catch(() => setReach(null));
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey]);

  const send = async () => {
    setSending(true);
    try {
      const res: any = await api.post('marketing/push', { title: form.title.trim(), body: form.body.trim(), url: urlOf(form), audience });
      setMessage({ type: 'success', text: `Sent to ${res.data?.customers ?? ''} customers; it reached ${res.data?.sent ?? 0} phones.` });
      setForm({ ...BLANK, audience: form.audience, city: form.city });
      setRefreshKey((k) => k + 1);
    } catch (error) {
      setMessage({ type: 'error', text: apiErrorMessage(error) });
    } finally {
      setSending(false);
      setConfirming(false);
    }
  };

  const set = (patch: Partial<PushForm>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <div className="push-page">
      <div className="push-page__head">
        <h2>Push notifications</h2>
        <p>Reaches the phones of customers who turned on notifications in the app, and is saved on the in-app notifications page of every chosen customer.</p>
      </div>
      {message && <Alert severity={message.type} className="mb-3" onClose={() => setMessage(null)}>{message.text}</Alert>}

      <div className="push-page__grid">
        <div className="push-page__form">
          <TextField label="Title" value={form.title} onChange={(e) => set({ title: e.target.value })} fullWidth
            helperText={`${form.title.trim().length} / ${TITLE_MAX}`} error={form.title.trim().length > TITLE_MAX} />
          <TextField label="Message" value={form.body} onChange={(e) => set({ body: e.target.value })} fullWidth multiline minRows={3}
            helperText={`${form.body.trim().length} / ${BODY_MAX}`} error={form.body.trim().length > BODY_MAX} />
          <TextField select label="Opens on tap" value={form.open} onChange={(e) => set({ open: e.target.value })} fullWidth>
            {OPEN_PAGES.map((p) => <MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>)}
          </TextField>
          {form.open === 'custom' && (
            <TextField label="Link" value={form.customUrl} onChange={(e) => set({ customUrl: e.target.value })} fullWidth placeholder="https://… or /page" inputProps={{ dir: 'ltr' }} />
          )}

          <div className="push-page__audience">
            <strong>Send to</strong>
            <RadioGroup row value={form.audience} onChange={(e) => set({ audience: e.target.value })}>
              <FormControlLabel value="all" control={<Radio size="small" />} label="All customers" />
              <FormControlLabel value="city" control={<Radio size="small" />} label="Customers in a city" />
              <FormControlLabel value="codes" control={<Radio size="small" />} label="Chosen customers" />
            </RadioGroup>
            {form.audience === 'city' && (
              <TextField select label="City" value={form.city} onChange={(e) => set({ city: e.target.value })} sx={{ minWidth: 220 }}>
                {LIBYAN_CITIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </TextField>
            )}
            {form.audience === 'codes' && (
              <TextField label="Customer codes" value={form.codes} onChange={(e) => set({ codes: e.target.value })} fullWidth multiline minRows={2}
                placeholder="R758, P883, H556" helperText="Separate them with commas, spaces or new lines" inputProps={{ dir: 'ltr' }} />
            )}
            {reach && (
              <p className="push-page__reach">
                <Bell size={14} /> Will reach <b>{reach.customers}</b> customers; <b>{reach.withPhones}</b> of them have phone notifications on.
                {!!reach.unknownCodes?.length && <span className="is-error"> Unknown codes: <bdi>{reach.unknownCodes.join(', ')}</bdi></span>}
              </p>
            )}
          </div>

          <div className="push-page__actions">
            {problem && (form.title || form.body) && <span className="push-page__problem">{problem}</span>}
            <Button variant="contained" startIcon={<Send size={16} />} disabled={!!problem || sending || !reach?.customers} onClick={() => setConfirming(true)}>Send notification</Button>
          </div>
        </div>

        {/* How it looks on a phone, as it is typed */}
        <div className="push-preview" aria-label="Notification preview">
          <span className="push-preview__label">Phone preview</span>
          <div className="push-preview__phone">
            <div className="push-preview__card">
              <div className="push-preview__app"><span className="push-preview__icon">E</span> Exios · now</div>
              <strong>{form.title.trim() || 'Notification title'}</strong>
              <p>{form.body.trim() || 'The message shows here'}</p>
            </div>
          </div>
        </div>
      </div>

      <SentNotifications source="marketing" refreshKey={refreshKey} title="Notifications sent by hand" />

      <Dialog open={confirming} onClose={() => !sending && setConfirming(false)} fullWidth maxWidth="xs">
        <DialogTitle>Send this notification?</DialogTitle>
        <DialogContent>
          <p><b>{form.title.trim()}</b></p>
          {form.body.trim() && <p>{form.body.trim()}</p>}
          <p className="push-page__reach">To {reach?.customers} customers, {reach?.withPhones} of them with phone notifications on. It cannot be taken back once sent.</p>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={sending}>Cancel</Button>
          <Button variant="contained" onClick={send} disabled={sending}>{sending ? 'Sending…' : 'Send'}</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default PushNotifications;
