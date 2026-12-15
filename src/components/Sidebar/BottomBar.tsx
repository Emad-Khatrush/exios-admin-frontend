import { NavLink } from 'react-router-dom';
import { FiMenu } from 'react-icons/fi';
import { isExact, NavRoute, pickShortcuts } from './navModel';

// The phone's bottom bar: the main pages within thumb reach, and the full menu
const BottomBar = ({ routes, onMenu }: { routes?: NavRoute[] | null, onMenu: () => void }) => {
  const shortcuts = pickShortcuts(routes);
  return (
    <nav className="bb" aria-label="Shortcuts">
      {shortcuts.map((item) => (
        <NavLink key={item.path} to={item.path} end={isExact(routes, item.path) || item.path === '/'} className="bb-item">
          <span className="bb-icon" aria-hidden>{item.icon}</span>
          <span className="bb-label">{item.title}</span>
        </NavLink>
      ))}
      <button type="button" className="bb-item" onClick={onMenu} aria-label="Menu">
        <span className="bb-icon" aria-hidden><FiMenu /></span>
        <span className="bb-label" aria-hidden>Menu</span>
      </button>
    </nav>
  );
};

export default BottomBar;
