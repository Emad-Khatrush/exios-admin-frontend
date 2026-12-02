import { ImportBatch, ImportGroup, ImportRow } from './types';

// What review still needs, shared by the list, the order panel and the create button
// (the API checks the same before creating: Exios-Api/utils/shipmentImport/createJob.js)

export type GroupState = 'ignored' | 'created' | 'needs-decision' | 'reviewed' | 'ready';

export const UNKNOWN_CUSTOMER_ID = 'A000';

export const rowsOf = (group: ImportGroup, rows: ImportRow[]) => group.rowIds
  .map((id) => rows.find((row) => row._id === id))
  .filter((row): row is ImportRow => !!row);

export const activeRows = (group: ImportGroup, rows: ImportRow[]) => rowsOf(group, rows).filter((row) => !row.ignored);

export const missingPhotos = (row: ImportRow) => !row.ignored && !(row.images || []).length && !row.noImagesOk;

const REASONS = {
  unreviewed: 'طلبية لم تُراجع بعد',
  photos: 'طرد بدون صور لم يُؤكَّد',
  customer: 'عميل مقترح لم يُحسم',
  price: 'طلبية بدون سعر',
};

// The open decisions of one order, in the order they are shown. An error from a failed creation is
// shown on the order, not a decision: reviewing the order again clears it and it can be created again.
export const decisionsOf = (group: ImportGroup, rows: ImportRow[]): string[] => {
  const active = activeRows(group, rows);
  const reasons: string[] = [];
  if (active.some(missingPhotos)) reasons.push(REASONS.photos);
  if (active.some((row) => row.customerDecision === 'suggested')) reasons.push(REASONS.customer);
  if (group.method !== 'unknown' && !(group.price > 0)) reasons.push(REASONS.price);
  return reasons;
};

export const groupState = (group: ImportGroup, rows: ImportRow[]): GroupState => {
  if (!activeRows(group, rows).length) return 'ignored';
  if (group.orderObjectId) return 'created';
  if (decisionsOf(group, rows).length) return 'needs-decision';
  return group.reviewed ? 'reviewed' : 'ready';
};

const open = (batch: ImportBatch) => batch.groups.filter((group) => !['ignored', 'created'].includes(groupState(group, batch.rows)));

export const canCreate = (batch: ImportBatch): { ok: boolean, reasons: string[] } => {
  const groups = open(batch);
  if (!groups.length) return { ok: false, reasons: ['لا توجد طلبيات للإنشاء'] };
  const reasons = new Set<string>();
  groups.forEach((group) => {
    decisionsOf(group, batch.rows).forEach((reason) => reasons.add(reason));
    if (!group.reviewed) reasons.add(REASONS.unreviewed);
  });
  return { ok: !reasons.size, reasons: Array.from(reasons) };
};

export const counters = (batch: ImportBatch) => {
  const groups = open(batch);
  const active = batch.rows.filter((row) => !row.ignored);
  return {
    total: groups.length,
    reviewed: groups.filter((group) => groupState(group, batch.rows) === 'reviewed').length,
    needsDecision: groups.filter((group) => groupState(group, batch.rows) === 'needs-decision').length,
    noImages: active.filter(missingPhotos).length,
    duplicates: batch.rows.filter((row) => row.match === 'duplicate' || row.match === 'in-file-duplicate').length,
    waiting: active.filter((row) => row.match === 'waiting-same' || row.match === 'waiting-other').length,
    blocked: active.filter((row) => row.blocked).length,
    unknown: groups.filter((group) => group.customerId === UNKNOWN_CUSTOMER_ID).length,
  };
};

// The next order that still needs the reviewer, after the given one (wrapping round)
export const nextToReview = (batch: ImportBatch, afterKey: string): string | null => {
  const groups = open(batch);
  const start = groups.findIndex((group) => group.key === afterKey);
  const ordered = [...groups.slice(start + 1), ...groups.slice(0, Math.max(start, 0))];
  return ordered.find((group) => groupState(group, batch.rows) !== 'reviewed')?.key || null;
};

// The office that serves a city (as the API: utils/shipmentImport/rules.js): the east is Benghazi's
const BENGHAZI_CITIES = ['بنغازي', 'البيضاء', 'طبرق', 'اجدابيا', 'درنة', 'الكفرة', 'المرج'];
export const officeOfCity = (city: string) => (BENGHAZI_CITIES.includes(city) ? 'benghazi' : 'tripoli');

// One order per package (owner 2026-12-02: some customers want their packages apart even when they
// arrive the same day): an order of a known customer with several packages can be split, and its
// parts put back together while none of them was created
export const splitState = (group: ImportGroup, batch: ImportBatch) => {
  const parts = batch.groups.filter((g) => (g.baseKey || g.key) === (group.baseKey || group.key));
  const known = group.customerId !== UNKNOWN_CUSTOMER_ID;
  return {
    canSplit: known && !group.separated && !group.orderObjectId && activeRows(group, batch.rows).length > 1,
    canMerge: known && !!group.separated && parts.every((g) => !g.orderObjectId),
    parts: parts.length,
  };
};
