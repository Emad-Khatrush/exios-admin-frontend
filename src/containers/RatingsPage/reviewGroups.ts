// One rating for many orders is one review (2026-12-09): the API marks each rating with its group
// (the orders a customer rated together), and the list shows one card per group with all its orders.
export type Question = { _id?: string; name?: string; label: string; type: string; value: unknown };
export type ReviewOrder = { _id: string; orderId?: string; customerInfo?: { fullName?: string } };
export type Rating = {
  _id: string; group?: string; createdAt?: string; questions?: Question[];
  order?: ReviewOrder | null;
  user?: { _id?: string; firstName?: string; lastName?: string; customerId?: string } | null;
};
export type Review = Omit<Rating, 'order' | 'group'> & { orders: ReviewOrder[] };

const time = (value?: string) => (value ? new Date(value).getTime() || 0 : 0);

export function groupReviews(ratings: Rating[]): Review[] {
  const byGroup = new Map<string, Review>();
  for (const { order, group, ...rest } of ratings) {
    const key = group || `R:${rest._id}`;
    const seen = byGroup.get(key);
    if (!seen) {
      byGroup.set(key, { ...rest, orders: order?._id ? [order] : [] });
      continue;
    }
    if (order?._id) seen.orders.push(order);
    if (time(rest.createdAt) > time(seen.createdAt)) seen.createdAt = rest.createdAt;
  }
  return Array.from(byGroup.values());
}
