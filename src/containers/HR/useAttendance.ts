import { useCallback, useEffect, useState } from 'react';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';
import { locateHere, PUNCH_PLACE_ERRORS } from './shared';
import { Me } from './types';

// HR (owner 2026-12-19): the signed-in person's attendance, shared by the side widget and the
// «حضوري» page so a check in on one shows on the other at once. Reloaded every 2 minutes.
let state: Me | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(me: Me | null) => void>();
const publish = (me: Me | null) => { state = me; listeners.forEach((l) => l(me)); };

export const reloadAttendance = (month?: string) => {
  if (loading && !month) return loading;
  const p = api.get(`hr/me${month ? `?month=${month}` : ''}`)
    .then((res: any) => publish(res.data))
    .catch(() => { /* no HR yet, or not staff: the widget stays hidden */ })
    .finally(() => { if (loading === p) loading = null; });
  if (!month) loading = p;
  return p;
};

// The attendance switch as the signed-in person sees it: null until known (the menu waits, hides nothing)
export const useAttendanceOn = (): boolean | null => {
  const [me, setMe] = useState<Me | null>(state);
  useEffect(() => {
    listeners.add(setMe);
    if (!state) reloadAttendance();
    return () => { listeners.delete(setMe); };
  }, []);
  return me ? me.enabled !== false : null;
};

export const useAttendance = () => {
  const [me, setMe] = useState<Me | null>(state);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // After a check in / out without a place: why, for the employee (it is saved anyway)
  const [placeNote, setPlaceNote] = useState('');
  useEffect(() => {
    listeners.add(setMe);
    if (!state) reloadAttendance();
    const timer = setInterval(() => reloadAttendance(), 2 * 60 * 1000);
    return () => { listeners.delete(setMe); clearInterval(timer); };
  }, []);

  const punch = useCallback(async (action: 'in' | 'out') => {
    setBusy(true);
    setError('');
    setPlaceNote('');
    try {
      const found = await locateHere({ quick: true });
      const place = 'place' in found ? found.place : { error: found.error };
      const res: any = await api.post('hr/me/punch', { action, place });
      const office = (state?.office?.hasLocation && state?.plan?.checkLocation !== false);
      if ('error' in found && office) setPlaceNote(`سُجّل ${action === 'in' ? 'وصولك' : 'خروجك'} بدون موقع: ${PUNCH_PLACE_ERRORS[found.error] || 'لم يُعرف السبب.'}`);
      await reloadAttendance();
      return res.data;
    } catch (e) {
      setError(requestError(e, 'تعذّر التسجيل، أعد المحاولة.'));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { me, busy, error, punch, placeNote, clearPlaceNote: () => setPlaceNote(''), reload: reloadAttendance };
};

// Tests start each case without the previous one's state
export const resetAttendance = () => { state = null; loading = null; };
