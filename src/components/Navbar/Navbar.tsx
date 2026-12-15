import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Avatar, Divider, Menu, MenuItem } from '@mui/material';
import { FiBell, FiChevronDown, FiLogOut, FiMenu, FiSettings } from 'react-icons/fi';
import { MdHome } from 'react-icons/md';
import { TOGGLE_SIDEBAR } from '../../constants/actions';
import { Account, Session } from '../../models';
import ReviewsBadge from '../Sidebar/ReviewsBadge';
import { LOGO_URL, useMenuRoutes } from '../Sidebar/Sidebar';
import { NavRoute, pageTitle } from '../Sidebar/navModel';
import { useCompact } from '../Sidebar/useCompact';
import { logout } from './session';
import './Navbar.scss';

type ViewProps = {
  routes?: NavRoute[] | null,
  account?: Account | null,
  compact: boolean,
  onMenu: () => void,
  // Accounting hides the main menu, so the way back to the rest of the admin is here
  homeLink?: boolean,
};

export const NavbarView = ({ routes, account, compact, onMenu, homeLink }: ViewProps) => {
  const location = useLocation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const title = pageTitle(routes, location.pathname);
  const has = (path: string) => (routes || []).some((r) => r.path === path);
  const name = [account?.firstName, account?.lastName].filter(Boolean).join(' ');
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <header className="nb navbar">
      <div className="nb-start">
        {homeLink ? (
          <>
            {!compact && <img className="nb-logo" src={LOGO_URL} alt="Exios" />}
            <Link className="nb-home" to="/"><MdHome aria-hidden /> Back to home</Link>
          </>
        ) : (
          <>
            {compact && (
              <button type="button" className="nb-icon-btn" aria-label="Open menu" onClick={onMenu}><FiMenu /></button>
            )}
            {title && <h1 className="nb-title">{title}</h1>}
          </>
        )}
      </div>

      <div className="nb-end">
        {/* New complaints and ratings; only for whoever can open Reviews */}
        {has('/ratings') && (
          <Link to="/ratings" className="nb-icon-btn nb-bell" aria-label="New reviews and complaints">
            <FiBell aria-hidden />
            <ReviewsBadge />
          </Link>
        )}
        <button
          type="button"
          className="nb-user"
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <Avatar className="nb-avatar" src={account?.imgUrl || undefined} alt="">{initials}</Avatar>
          {!compact && <span className="nb-name">{name || 'Account'}</span>}
          {compact && <span className="sr-only">{name || 'Account'}</span>}
          <FiChevronDown className="nb-caret" aria-hidden />
        </button>
        <Menu
          anchorEl={anchor}
          open={!!anchor}
          onClose={() => setAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ className: 'nb-menu' }}
        >
          {name && <div className="nb-menu-head">{name}</div>}
          {name && <Divider />}
          {has('/settings') && (
            <MenuItem component={Link} to="/settings" onClick={() => setAnchor(null)}>
              <FiSettings aria-hidden /> Settings
            </MenuItem>
          )}
          <MenuItem onClick={() => { setAnchor(null); logout(); }}>
            <FiLogOut aria-hidden /> Log out
          </MenuItem>
        </Menu>
      </div>
    </header>
  );
};

type Props = { session: Session, homeLink?: boolean };

const Navbar = ({ session, homeLink }: Props) => {
  const stored = useSelector((state: any) => state.session.account);
  const account = session?.account || stored;
  const dispatch = useDispatch();
  const compact = useCompact();
  const routes = useMenuRoutes();
  return (
    <NavbarView
      routes={routes}
      account={account}
      compact={compact}
      homeLink={homeLink}
      onMenu={() => dispatch({ type: TOGGLE_SIDEBAR })}
    />
  );
};

export default Navbar;
