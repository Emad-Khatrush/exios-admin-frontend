import { useState } from 'react';
import { useSelector } from 'react-redux';
import { ClipboardCheck, ListOrdered, ReceiptText } from 'lucide-react';
import XTrackingPage from './XTrackingDashboard';
import OrdersControl from './OrdersControl/OrdersControl';
import PackageFeesBoard from './PackageFees/PackageFeesBoard';
import { useStaffAccess } from '../../utils/useStaffAccess';

import './OrdersControl/OrdersControl.scss';

type HubTab = 'tracking' | 'control' | 'fees';

const STORAGE_KEY = 'xtracking.activeTab';

const readTab = (): HubTab | null => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'control' || saved === 'fees' || saved === 'tracking' ? saved : null;
  } catch (error) {
    return null;
  }
};

// The tabs of X-Tracking, each for whoever may see it: the tracking dashboard for staff who follow
// orders (and staff nobody configured yet, as before), order control for admins, and the package
// fees for admins and the staff the owner gives «متابعة رسوم الطرود» (package_fees, 2026-11-28).
const XTrackingHub = () => {
  const isAdmin = useSelector((state: any) => !!state.session?.account?.roles?.isAdmin);
  const staff = useStaffAccess();
  const tabs: HubTab[] = [
    ...(isAdmin || !staff.configured || staff.can('tracking') ? ['tracking' as HubTab] : []),
    ...(isAdmin ? ['control' as HubTab] : []),
    ...(staff.can('package_fees') ? ['fees' as HubTab] : []),
  ];
  const [chosen, setChosen] = useState<HubTab | null>(readTab);
  const tab: HubTab = chosen && tabs.includes(chosen) ? chosen : tabs[0] || 'tracking';

  const select = (value: HubTab) => {
    setChosen(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch (error) {
      // Not important: the tab just won't be remembered
    }
  };

  const page = tab === 'control' ? <OrdersControl /> : tab === 'fees' ? <PackageFeesBoard /> : <XTrackingPage />;
  if (tabs.length <= 1) return page;

  return (
    <div>
      <div className="xt-hub-tabs" role="tablist" aria-label="X-Tracking">
        {tabs.includes('tracking') && (
          <button type="button" role="tab" aria-selected={tab === 'tracking'} onClick={() => select('tracking')}>
            <ListOrdered size={16} strokeWidth={2} />
            X-Tracking
          </button>
        )}
        {tabs.includes('control') && (
          <button type="button" role="tab" aria-selected={tab === 'control'} onClick={() => select('control')}>
            <ClipboardCheck size={16} strokeWidth={2} />
            مراقبة الطلبيات
          </button>
        )}
        {tabs.includes('fees') && (
          <button type="button" role="tab" aria-selected={tab === 'fees'} onClick={() => select('fees')}>
            <ReceiptText size={16} strokeWidth={2} />
            رسوم الطرود
          </button>
        )}
      </div>

      {page}
    </div>
  );
};

export default XTrackingHub;
