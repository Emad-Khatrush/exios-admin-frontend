import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../../api';

// HR (owner 2026-12-19): the number beside «HR» in the menu — requests and suggested deductions
// waiting for a decision. Read every minute, on every page change, and at once after a decision
// (the 'hr-review-changed' event). Every badge on screen shares one request.
export const HR_REVIEW_CHANGED = 'hr-review-changed';
export const hrReviewChanged = () => window.dispatchEvent(new Event(HR_REVIEW_CHANGED));

const FRESH_MS = 5000;
let last = { count: 0, at: 0 };
let pending: Promise<void> | null = null;
const listeners = new Set<(count: number) => void>();

const refresh = (force = false): Promise<void> => {
  if (pending) return pending;
  if (!force && Date.now() - last.at < FRESH_MS) return Promise.resolve();
  pending = api.get('hr/review/count')
    .then((res: any) => {
      last = { count: Number(res?.data?.total) || 0, at: Date.now() };
      listeners.forEach((listener) => listener(last.count));
    })
    .catch(() => undefined)
    .then(() => { pending = null; });
  return pending;
};

export const resetHrReviewCount = () => { last = { count: 0, at: 0 }; pending = null; listeners.clear(); };

export const useHrReviewCount = (): number => {
  const [count, setCount] = useState(last.count);
  const location = useLocation();
  useEffect(() => {
    listeners.add(setCount);
    const timer = window.setInterval(() => refresh(), 60000);
    const onChanged = () => refresh(true);
    window.addEventListener(HR_REVIEW_CHANGED, onChanged);
    return () => { listeners.delete(setCount); window.clearInterval(timer); window.removeEventListener(HR_REVIEW_CHANGED, onChanged); };
  }, []);
  useEffect(() => { refresh(); }, [location.pathname]);
  return count;
};

const HrReviewBadge = () => {
  const count = useHrReviewCount();
  if (!count) return null;
  return <span className="sidebar-badge" aria-label={`${count} للمراجعة`}>{count > 99 ? '99+' : count}</span>;
};

export default HrReviewBadge;
