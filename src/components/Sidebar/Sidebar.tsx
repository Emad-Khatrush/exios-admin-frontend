import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { FiChevronDown, FiSearch, FiX, FiChevronsLeft, FiChevronsRight } from 'react-icons/fi';
import { CLOSE_SIDEBAR } from '../../constants/actions';
import { useStaffAccess } from '../../utils/useStaffAccess';
import AccountingGate from '../../containers/Accounting/AccountingGate';
import ReviewsBadge from './ReviewsBadge';
import HrReviewBadge from '../../containers/HR/HrReviewBadge';
import { useAttendanceOn } from '../../containers/HR/useAttendance';

import getRoutes from './routes';
import { filterGroups, groupRoutes, isExact, NavGroup, NavRoute } from './navModel';
import { readPref, useCompact, writePref } from './useCompact';
import './Sidebar.scss';

// A menu without one link, and without a heading left with nothing under it
export const withoutPath = (routes: NavRoute[] | undefined, path: string) => {
  if (!routes) return routes;
  const kept = routes.filter((r) => r.path !== path);
  return kept.filter((r, i) => !r.mainTitle || (kept[i + 1] && !kept[i + 1].mainTitle));
};

export const LOGO_URL = 'https://storage.googleapis.com/exios-bucket/8424e4c2a34ab9e29b3b.png';
const CLOSED_KEY = 'exios.nav.closedGroups';
const RAIL_KEY = 'exios.nav.collapsed';

type ViewProps = {
  routes?: NavRoute[] | null,
  // Phone/tablet width: the menu is a drawer over the page
  compact: boolean,
  // The drawer is open (phone only)
  open: boolean,
  onClose: () => void,
};

const Group = ({ group, routes, folded, onFold, searching, rail, onPick }: {
  group: NavGroup, routes?: NavRoute[] | null, folded: boolean, onFold: () => void,
  searching: boolean, rail: boolean, onPick: () => void,
}) => {
  const { pathname } = useLocation();
  const id = `sb-group-${group.title || 'main'}`.replace(/\s+/g, '-').toLowerCase();
  // A folded group still opens when the page you are on is in it, so you always see where you are
  const here = group.items.some((item) => pathname === item.path || (item.path !== '/' && pathname.startsWith(`${item.path}/`)));
  const shown = searching || rail || !folded || here;
  return (
    <div className="sb-group" role="group" aria-label={group.title || 'Main'}>
      {group.title && !rail && (
        <button type="button" className="sb-group-head" aria-expanded={shown} aria-controls={id} onClick={onFold} disabled={searching}>
          <span>{group.title}</span>
          <FiChevronDown className="sb-chevron" aria-hidden />
        </button>
      )}
      {shown && (
        <ul className="sb-list" id={id}>
          {group.items.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={isExact(routes, item.path)}
                className="sb-link"
                title={rail ? item.title : undefined}
                onClick={onPick}
              >
                <span className="sb-icon" aria-hidden>{item.icon}</span>
                <span className="sb-label">{item.title}</span>
                {item.path === '/ratings' && <ReviewsBadge />}
                {item.path === '/hr' && <HrReviewBadge />}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const SidebarView = ({ routes, compact, open, onClose }: ViewProps) => {
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<string[]>(() => readPref(CLOSED_KEY, []));
  const [railPref, setRailPref] = useState<boolean>(() => readPref(RAIL_KEY, false));
  const rail = railPref && !compact;

  const groups = useMemo(() => groupRoutes(routes), [routes]);
  const shown = useMemo(() => filterGroups(groups, rail ? '' : query), [groups, query, rail]);
  const searching = !!query.trim() && !rail;

  // The drawer closes with Esc, and the page under it does not scroll while it is open
  useEffect(() => {
    if (!compact || !open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [compact, open, onClose]);

  const fold = (title: string) => {
    const next = closed.includes(title) ? closed.filter((t) => t !== title) : [...closed, title];
    setClosed(next);
    writePref(CLOSED_KEY, next);
  };
  const toggleRail = () => {
    setRailPref(!railPref);
    writePref(RAIL_KEY, !railPref);
  };
  const pick = () => { if (compact) onClose(); };

  const classes = ['sb sidebar', compact ? 'sb--drawer' : 'sb--fixed', compact && open ? 'is-open' : '', rail ? 'sb--rail' : ''].filter(Boolean).join(' ');

  return (
    <>
      {compact && <div data-testid="sb-scrim" className={`sb-scrim${open ? ' is-open' : ''}`} onClick={onClose} aria-hidden />}
      <aside className={classes} aria-hidden={compact && !open ? true : undefined}>
        <div className="sb-head">
          <NavLink to="/" className="sb-brand" onClick={pick} aria-label="Exios home">
            <img src={LOGO_URL} alt="" />
          </NavLink>
          {compact && (
            <button type="button" className="sb-icon-btn" aria-label="Close menu" onClick={onClose}><FiX /></button>
          )}
        </div>

        {!rail && (
          <label className="sb-search">
            <FiSearch aria-hidden />
            <input
              type="search"
              aria-label="Find a page"
              placeholder="Find a page"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}

        <nav className="sb-scroll" aria-label="Main menu">
          {shown.map((group) => {
            const node = (
              <Group
                key={group.title || 'main'}
                group={group}
                routes={routes}
                folded={closed.includes(group.title)}
                onFold={() => fold(group.title)}
                searching={searching}
                rail={rail}
                onPick={pick}
              />
            );
            // Accounting shows only for whoever the owner gave access to
            return group.gate ? <AccountingGate key={`gate-${group.title}`}>{node}</AccountingGate> : node;
          })}
          {!shown.length && <p className="sb-empty">No page matches “{query.trim()}”</p>}
        </nav>

        {!compact && (
          <button type="button" className="sb-collapse" onClick={toggleRail} aria-label={rail ? 'Expand menu' : 'Collapse menu'} title={rail ? 'Expand menu' : 'Collapse menu'}>
            {rail ? <FiChevronsRight aria-hidden /> : <><FiChevronsLeft aria-hidden /><span>Collapse</span></>}
          </button>
        )}
      </aside>
    </>
  );
};

// The links the signed-in staff member may open (shared by the menu, the top bar and the bottom bar)
export const useMenuRoutes = (): NavRoute[] | undefined => {
  const account = useSelector((state: any) => state.session.account);
  const { configured, full, permissions } = useStaffAccess();
  // «حضوري» only once the owner turned attendance on (owner 2026-12-19)
  const attendanceOn = useAttendanceOn();
  return useMemo(
    () => {
      const all = getRoutes(account?.roles, { configured, full, permissions });
      return attendanceOn === false ? withoutPath(all, '/attendance') : all;
    },
    [account?.roles, configured, full, permissions, attendanceOn],
  );
};

// The menu for the signed-in staff member: their links, a fixed column on a computer, a drawer on a phone
const Sidebar = () => {
  const open = useSelector((state: any) => state.nav.isSidebarOpen);
  const dispatch = useDispatch();
  const compact = useCompact();
  const location = useLocation();
  const routes = useMenuRoutes();
  const close = useMemo(() => () => dispatch({ type: CLOSE_SIDEBAR }), [dispatch]);

  // Moving to another page (a link, the back button) closes the drawer
  useEffect(() => { if (compact) close(); }, [location.pathname, compact, close]);

  return <SidebarView routes={routes} compact={compact} open={open} onClose={close} />;
};

export default Sidebar;
