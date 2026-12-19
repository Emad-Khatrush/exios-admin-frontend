import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api';
import { requestError } from '../Loyalty/PaymentPoints';

// HR: load one API url, with reload. While a new url loads, the old data stays on screen (no flash);
// an answer for a url that is no longer the current one is dropped (quick day / month changes).
export const useLoad = <T>(url: string | null) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const current = useRef<string | null>(url);
  current.current = url;
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError('');
    try {
      const res: any = await api.get(url);
      if (current.current === url) setData(res.data);
    } catch (e) {
      if (current.current === url) setError(requestError(e, 'تعذّر التحميل'));
    } finally {
      if (current.current === url) setLoading(false);
    }
  }, [url]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, load, setData };
};
