import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircularProgress } from '@mui/material';
import { Bell, Hand, Zap } from 'lucide-react';
import api from '../../api';
import './SentNotifications.scss';

// The notifications sent to customers' phones (owner 2026-12-02): what they said, to whom, how many
// phones they reached. The analytics page shows all of them; marketing its own (kind="manual").

export type SentNotification = {
  _id: string
  title: string
  body: string
  url: string
  kind: 'auto' | 'manual'
  audience: { type: 'all' | 'users' | 'city' | 'codes', city?: string, codes?: string[] }
  customers: number
  devices: number
  sent: number
  removed: number
  pushOff: boolean
  error: string
  sentBy?: { firstName?: string, lastName?: string } | null
  // The customers it went to, the first 20 only (older notifications have none)
  users?: ({ _id: string, customerId?: string, firstName?: string, lastName?: string } | null)[]
  createdAt: string
};

// Customers shown on one notification; the rest are counted
const SHOWN = 3;

// Owner 2026-12-09: each notification's customers by code and name, each a link to the customer
const Recipients = ({ n }: { n: SentNotification }) => {
  const users = (n.users || []).filter((u): u is NonNullable<typeof u> => !!u?._id);
  if (!users.length || n.audience?.type === 'all') return null;
  const more = Math.max(n.customers, users.length) - Math.min(users.length, SHOWN);
  return (
    <span className="push-sent__to">
      {users.slice(0, SHOWN).map((u) => (
        <Link key={u._id} to={`/user/${u._id}`} className="push-sent__customer">
          <b dir="ltr">{u.customerId || '—'}</b> {[u.firstName, u.lastName].filter(Boolean).join(' ')}
        </Link>
      ))}
      {more > 0 && <span className="push-sent__more">+{more} more</span>}
    </span>
  );
};

export const audienceText = (n: SentNotification) => {
  if (n.audience?.type === 'all') return 'All customers';
  if (n.audience?.type === 'city') return `Customers in ${n.audience.city} (${n.customers})`;
  if (n.audience?.type === 'codes') return `${n.customers} customers by code`;
  return n.customers === 1 ? '1 customer' : `${n.customers} customers`;
};

const when = (date: string) => {
  const d = new Date(date);
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

const SentNotifications = ({ source, refreshKey = 0, title }: { source: 'analytics' | 'marketing', refreshKey?: number, title: string }) => {
  const [rows, setRows] = useState<SentNotification[] | null>(null);
  const [pushOn, setPushOn] = useState(true);

  useEffect(() => {
    const path = source === 'analytics' ? 'analytics/app/notifications' : 'marketing/push';
    api.get(path, source === 'marketing' ? { kind: 'manual', limit: 50 } : { limit: 50 })
      .then((res: any) => { setRows(res.data.results || []); setPushOn(res.data.pushOn !== false); })
      .catch(() => setRows([]));
  }, [source, refreshKey]);

  return (
    <section className="analytics-panel analytics-panel--wide push-sent">
      <div className="analytics-panel__head">
        <h2>{title}</h2>
        <p>Last 50</p>
      </div>
      {!pushOn && <p className="push-sent__note">Phone notifications are off on this server: notifications are only saved on the in-app notifications page.</p>}
      {rows === null ? <div className="analytics-loading"><CircularProgress size={22} /></div>
        : rows.length === 0 ? <div className="settings-empty"><strong>No notifications sent yet</strong></div>
          : (
            <ul className="push-sent__list">
              {rows.map((n) => (
                <li key={n._id} className="push-sent__item">
                  <span className={`push-sent__kind ${n.kind === 'manual' ? 'is-manual' : ''}`} title={n.kind === 'manual' ? 'Sent by hand' : 'Automatic'}>
                    {n.kind === 'manual' ? <Hand size={14} /> : <Zap size={14} />}
                  </span>
                  <div className="push-sent__text">
                    <strong>{n.title}</strong>
                    {n.body && <p>{n.body}</p>}
                    <Recipients n={n} />
                    <span className="push-sent__meta">
                      {when(n.createdAt)} · {audienceText(n)}
                      {n.kind === 'manual' && n.sentBy && <> · sent by {[n.sentBy.firstName, n.sentBy.lastName].filter(Boolean).join(' ')}</>}
                    </span>
                  </div>
                  <span className="push-sent__reach" title="Phones the notification reached">
                    <Bell size={13} /> {n.pushOff ? 'In the app only' : `${n.sent} ${n.sent === 1 ? 'phone' : 'phones'}`}
                    {n.removed > 0 && <small>{n.removed} no longer valid</small>}
                    {n.error && <small className="is-error">Could not send</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
};

export default SentNotifications;
