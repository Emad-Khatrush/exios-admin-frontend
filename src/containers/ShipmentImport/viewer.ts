import { ImportGroup, ImportImage, ImportRow } from './types';

// One photo in the viewer and what it belongs to: a package (its shipment photos, seen by the
// customer) or the order (admin photos, never seen by the customer)
export type ViewerItem = { image: ImportImage, kind: 'package' | 'admin', row?: ImportRow };

export const viewerItems = (group: ImportGroup, rows: ImportRow[]): ViewerItem[] => {
  const packages = group.rowIds
    .map((id) => rows.find((row) => row._id === id))
    .filter((row): row is ImportRow => !!row && !row.ignored)
    .flatMap((row) => (row.images || []).map((image) => ({ image, kind: 'package' as const, row })));
  const admin = (group.adminImages || []).map((image) => ({ image, kind: 'admin' as const }));
  return [...packages, ...admin];
};
