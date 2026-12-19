import { Outlet, Navigate, useNavigate, useLocation } from 'react-router-dom';
import Navbar from '../components/Navbar/Navbar';
import Sidebar, { useMenuRoutes } from '../components/Sidebar/Sidebar';
import BottomBar from '../components/Sidebar/BottomBar';
import { useCompact } from '../components/Sidebar/useCompact';
import { CircularProgress } from '@mui/material';
import { useDispatch } from 'react-redux';
import { Session } from '../models';
import { Suspense, useEffect } from 'react';
import { OPEN_SIDEBAR } from '../constants/actions';
import AttendanceWidget from '../containers/HR/AttendanceWidget';

// SCSS is processed by the bundler at runtime.
// @ts-ignore
import '../App.scss';

type Props = {
  session: Session
}

const PrivateRoute = (props: Props) => {
  const dispatch = useDispatch();
  const history = useNavigate();
  const location = useLocation();
  const compact = useCompact();
  const routes = useMenuRoutes();

  const inAccounting = /^\/accounting(\/|$)/.test(location.pathname);

  const redirectPathFound = localStorage.getItem('rd_path');
  
  if (!props.session.isLoggedIn && !redirectPathFound) {
    const redirectPath = `${location.pathname}${location.search}`;
    // Redirect path after login
    localStorage.setItem('rd_path', redirectPath)
  }

  useEffect(() => {
    if (props.session.isLoggedIn && redirectPathFound) {
      history(redirectPathFound)
      localStorage.removeItem('rd_path');
    }
    // Only redirect once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  
  return props.session.isLoggedIn ?
  (
    <div className={`shell${inAccounting ? ' shell--full' : ''}${compact && !inAccounting ? ' shell--compact' : ''}`}>
      {/* Accounting has its own menu and takes the full width; the top bar leads back home */}
      {!inAccounting && <Sidebar />}
      <div className="shell-main">
        <Navbar session={props.session} homeLink={inAccounting} />
        <Suspense fallback={<div className="shell-loading"><CircularProgress /></div>}>
          <div className="otherpages">
            <Outlet />
          </div>
        </Suspense>
      </div>
      {/* HR (owner 2026-12-19): the attendance panel stays on the right of every page until they check in */}
      <AttendanceWidget />
      {!inAccounting && compact && <BottomBar routes={routes} onMenu={() => dispatch({ type: OPEN_SIDEBAR })} />}
    </div>
  ) 
  : 
  (<Navigate to="/login" />);
}

export default PrivateRoute;
