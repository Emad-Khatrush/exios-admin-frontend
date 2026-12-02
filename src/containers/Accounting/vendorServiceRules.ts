// A transfer for a supplier as a service (owner 2026-12-02): the numbers the form fills in.

// What we hold for the supplier in dollars. The open-bills answer gives `advance` in cents, negative
// when the supplier's money is with us and positive when we paid him in advance.
export const heldOf = (advanceCents: number) => (advanceCents < 0 ? -advanceCents / 100 : 0);

// The commission is what stays of his balance after the transfer, for a transfer in dollars;
// '' when there is nothing sensible to suggest (the person types it)
export const suggestedCommission = (held: number, transfer: string, currency: string) => {
  const amount = Number(transfer);
  if (currency !== 'USD' || !(amount > 0) || amount > held) return '';
  return (Math.round((held - amount) * 100) / 100).toFixed(2);
};

// The revenue account the fee goes to, suggested from the service type (the person may pick another):
// a transfer earns remittance revenue, any other service Service sales revenue
export const suggestedRevenueCode = (serviceName: string) => (/حوال/.test(serviceName || '') ? '410700' : '411100');

// The supplier's balance with its sign, in dollars: + we hold his money, - he owes us (a service done
// before he paid, owner 2026-12-02; his later «استلام من مورد» settles it)
export const balanceOf = (advanceCents: number) => (advanceCents ? -advanceCents / 100 : 0);
