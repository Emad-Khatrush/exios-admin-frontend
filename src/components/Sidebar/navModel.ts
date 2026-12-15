import { ReactNode } from 'react';

// The menu's links as routes.tsx lists them: a heading ({ mainTitle }) followed by its links
export type NavRoute = {
  mainTitle?: string,
  title?: string,
  path?: string,
  icon?: ReactNode,
  accountingGate?: boolean,
};
export type NavItem = NavRoute & { title: string, path: string };
export type NavGroup = { title: string, gate: boolean, items: NavItem[] };

// Headings become groups; a group shown only to accounting users is gated as a whole
export const groupRoutes = (routes?: NavRoute[] | null): NavGroup[] => {
  const groups: NavGroup[] = [];
  (routes || []).forEach((route) => {
    if (route.mainTitle) {
      groups.push({ title: route.mainTitle, gate: false, items: [] });
      return;
    }
    if (!route.path || !route.title) return;
    if (!groups.length) groups.push({ title: '', gate: false, items: [] });
    groups[groups.length - 1].items.push(route as NavItem);
  });
  return groups
    .filter((group) => group.items.length)
    .map((group) => ({ ...group, gate: group.items.every((item) => !!item.accountingGate) }));
};

// «Find a page»: a link matches by its own name or its group's name
export const filterGroups = (groups: NavGroup[], query: string): NavGroup[] => {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((group) => (group.title.toLowerCase().includes(q)
      ? group
      : { ...group, items: group.items.filter((item) => item.title.toLowerCase().includes(q)) }))
    .filter((group) => group.items.length);
};

// The phone's bottom bar: these pages, in this order, when the person may open them
const SHORTCUTS = ['/', '/invoices', '/clients', '/xtracking'];
export const pickShortcuts = (routes?: NavRoute[] | null): NavItem[] => {
  const items = groupRoutes(routes).flatMap((group) => group.items).filter((item) => !item.accountingGate);
  return SHORTCUTS
    .map((path) => items.find((item) => item.path === path))
    .filter((item): item is NavItem => !!item);
};

const under = (pathname: string, path: string) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));

// The top bar's page name: the link for this page, or the closest one above it
export const pageTitle = (routes: NavRoute[] | null | undefined, pathname: string): string => {
  const items = groupRoutes(routes).flatMap((group) => group.items);
  const match = items
    .filter((item) => under(pathname, item.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return match?.title || '';
};

// A link lights up for its sub-pages too, unless another link lives under it (My Follow-ups vs Customer Follow-ups)
export const isExact = (routes: NavRoute[] | null | undefined, path: string): boolean =>
  path === '/' || (routes || []).some((route) => !!route.path && route.path !== path && route.path.startsWith(`${path}/`));
