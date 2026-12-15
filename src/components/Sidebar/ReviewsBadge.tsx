import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../../api';

// The count of new complaints/suggestions (unread by staff) and ratings not seen yet, beside
// «Reviews» in the menu and on the top bar's bell (owner 2026-11-27). Read every minute, on every
// page change, and at once when the Reviews page marks something read (the 'reviews-changed' event).
// Every badge on screen shares one request.
export const REVIEWS_CHANGED = 'reviews-changed';
export const reviewsChanged = () => window.dispatchEvent(new Event(REVIEWS_CHANGED));

const FRESH_MS = 5000;
let last = { count: 0, at: 0 };
let pending: Promise<void> | null = null;
const listeners = new Set<(count: number) => void>();

const refresh = (force = false): Promise<void> => {
  if (pending) return pending;
  if (!force && Date.now() - last.at < FRESH_MS) return Promise.resolve();
  pending = api.get('reviews/unread')
    .then((res: any) => {
      last = { count: Number(res?.data?.total) || 0, at: Date.now() };
      listeners.forEach((listener) => listener(last.count));
    })
    .catch(() => undefined)
    .then(() => { pending = null; });
  return pending;
};

// Tests start each case from nothing
export const resetReviewsCount = () => { last = { count: 0, at: 0 }; pending = null; listeners.clear(); };

export const useReviewsCount = (): number => {
  const [count, setCount] = useState(last.count);
  const location = useLocation();

  useEffect(() => {
    listeners.add(setCount);
    const timer = window.setInterval(() => refresh(), 60000);
    const onChanged = () => refresh(true);
    window.addEventListener(REVIEWS_CHANGED, onChanged);
    return () => { listeners.delete(setCount); window.clearInterval(timer); window.removeEventListener(REVIEWS_CHANGED, onChanged); };
  }, []);

  useEffect(() => { refresh(); }, [location.pathname]);

  return count;
};

const ReviewsBadge = () => {
  const count = useReviewsCount();
  if (!count) return null;
  return <span className="sidebar-badge" aria-label={`${count} new`}>{count > 99 ? '99+' : count}</span>;
};

export default ReviewsBadge;
