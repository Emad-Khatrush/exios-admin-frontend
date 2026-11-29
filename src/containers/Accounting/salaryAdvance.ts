// The loan taken back from a salary (owner 2026-11-29): by default the employee's whole loan in the
// salary's currency, never more than the salary; once the accountant types a figure, that figure.
export const salaryAdvance = ({ loan, currency, gross, decimals, typed }: {
  loan?: Record<string, number>;
  currency: string;
  gross: number;
  decimals: number;
  // What the accountant typed; undefined while untouched
  typed?: string;
}) => {
  if (typed !== undefined) return Number(typed) || 0;
  const held = Number(loan?.[currency] || 0);
  if (!(held > 0) || !(gross > 0)) return 0;
  return Number(Math.min(held, gross).toFixed(decimals));
};

// The same for the salary dialog's state: nothing on a commission payment or with no dialog open
export const salaryAdvanceOf = (salary: any, commissionPayment: boolean, currency: string, gross: number, decimals: number) => (
  commissionPayment || !salary ? 0
    : salaryAdvance({ loan: salary.employee?.loan, currency, gross, decimals, typed: salary.advanceDeduction })
);
