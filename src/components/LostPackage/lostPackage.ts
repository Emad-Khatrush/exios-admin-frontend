// Lost packages (owner 2026-12-14): who may report one lost or found, and its open report.

type Roles = { isAdmin?: boolean, isEmployee?: boolean, [role: string]: any } | undefined;
type Access = { full: boolean, configured: boolean, permissions: string[] };

// As the API allows: trips or invoice editing; a staff member not configured yet keeps the old
// guard (admins and employees)
export const canReportLost = (roles: Roles, access: Access) => {
  if (roles?.isAdmin || access.full) return true;
  if (access.configured) return ['inventory', 'invoices_edit'].some((key) => access.permissions.includes(key));
  return !!roles?.isEmployee;
};

export type LostReport = { details: string, reportedAt?: string, reportedByName?: string, source?: string };

// The report still open on a missing package (older ones were reported before history was kept)
export const openLostReport = (pkg: any): LostReport | undefined => {
  if (pkg?.mark !== 'missing') return undefined;
  const open = [...(pkg.lostHistory || [])].reverse().find((entry: any) => !entry.foundAt);
  return { details: open?.details || pkg.missingDescription || '', reportedAt: open?.reportedAt, reportedByName: open?.reportedByName, source: open?.source };
};
