// The trip inventory list's filters: search, offices (shipment.toWhere), delivered or not, and
// arrived in Libya or not (2026-12-09: like the offices). Actions act only on what these show.
export type DeliveryFilter = 'all' | 'delivered' | 'notDelivered';
export type LibyaFilter = 'all' | 'arrived' | 'notArrived';
// Packages reported lost (owner 2026-12-14): offered only when the trip has some
export type LostFilter = 'all' | 'missing';
export type InventoryFilters = { search: string; offices: string[]; delivery: DeliveryFilter; libya: LibyaFilter; lost?: LostFilter };

export const isMissing = (order: any) => order?.paymentList?.mark === 'missing';
export const countMissing = (items: readonly any[]) => items.filter(isMissing).length;

// Customer name, customer code, China tracking number or the source receipt number
export const matchesCustomerSearch = (order: any, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = (order?.customerInfo?.fullName || '').toLowerCase();
  const customerId = String(order?.user?.customerId ?? '').toLowerCase();
  const trackingNumber = String(order?.paymentList?.deliveredPackages?.trackingNumber ?? '').toLowerCase();
  const receiptNo = String(order?.paymentList?.deliveredPackages?.receiptNo ?? '').toLowerCase();
  return name.includes(q) || customerId.includes(q) || trackingNumber.includes(q) || receiptNo.includes(q);
};

export function filterInventory<T>(items: readonly T[], f: InventoryFilters): T[] {
  return items.filter((order: any) => {
    const status = order?.paymentList?.status;
    if (!matchesCustomerSearch(order, f.search)) return false;
    if (f.offices.length && !f.offices.includes(order?.shipment?.toWhere)) return false;
    if (f.delivery !== 'all' && !!status?.received !== (f.delivery === 'delivered')) return false;
    if (f.libya !== 'all' && !!status?.arrivedLibya !== (f.libya === 'arrived')) return false;
    if (f.lost === 'missing' && !isMissing(order)) return false;
    return true;
  });
}

export const DELIVERY_LABELS: Record<DeliveryFilter, string> = { all: 'كل حالات التسليم', delivered: 'تم التسليم', notDelivered: 'لم يُسلَّم' };
export const LIBYA_LABELS: Record<LibyaFilter, string> = { all: 'ليبيا: الكل', arrived: 'وصلت ليبيا', notArrived: 'لم تصل ليبيا' };
