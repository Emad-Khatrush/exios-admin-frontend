// Splitting one cost over the trips of a bill of lading (بوليصة مجمّعة): by the chargeable weight
// of each trip's packages, over the trips chosen (owner 2026-12-02: all by default, sometimes only
// two of them). Same rule as the server: minor units, the rounding remainder on the last trip.

export type SplitRow = {
  tripId: string
  voyage: string
  weight: number
  ratio: number
  amount: string
  included: boolean
};

const milli = (weight: number) => Math.round(Number(weight || 0) * 1000);

export function resplit(amount: number, rows: SplitRow[], decimals = 2): SplitRow[] {
  const scale = 10 ** decimals;
  const minor = Math.round((Number(amount) || 0) * scale);
  const chosen = rows.filter((row) => row.included);
  const total = chosen.reduce((sum, row) => sum + milli(row.weight), 0);
  // No weight among the chosen: each chosen trip's amount is typed by hand
  if (!total) return rows.map((row) => ({ ...row, ratio: 0, amount: row.included ? '' : '0' }));
  const last = chosen[chosen.length - 1];
  let given = 0;
  return rows.map((row) => {
    if (!row.included) return { ...row, ratio: 0, amount: '0' };
    const share = row === last ? minor - given : Math.round((minor * milli(row.weight)) / total);
    given += share;
    return { ...row, ratio: milli(row.weight) / total, amount: String(share / scale) };
  });
}

export const splitTotalMinor = (rows: SplitRow[], decimals = 2) =>
  rows.filter((row) => row.included).reduce((sum, row) => sum + Math.round((Number(row.amount) || 0) * 10 ** decimals), 0);

// Ready to save: every chosen trip has a valid amount, some above 0, summing to the cost
export const splitBalanced = (amount: number, rows: SplitRow[], decimals = 2) => {
  const chosen = rows.filter((row) => row.included);
  return chosen.length > 0
    && chosen.every((row) => row.amount !== '' && Number(row.amount) >= 0)
    && chosen.some((row) => Number(row.amount) > 0)
    && splitTotalMinor(rows, decimals) === Math.round((Number(amount) || 0) * 10 ** decimals);
};
