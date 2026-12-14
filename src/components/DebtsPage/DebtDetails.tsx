import { Debt } from "../../models";

import BulkDebtPayDialog from "./BulkDebtPayDialog";
import DebtHistory from "./DebtHistory";
import DebtorInfo from "./DebtorInfo";
import { debtPaidAmount, formatAmount, toDebtList } from "./wrapper-util";

type Props = {
  debt: Debt | Debt[]
  setDialog: (state: any) => void
  fetchData: () => void
}

const DebtDetails = (props: Props) => {
  // A list entry is an array when a customer has more than one debt
  const debts = toDebtList(props.debt);
  const userOwnDebt: Debt = debts.find(d => d.status === 'open') || debts[0];
  const isOwed = userOwnDebt?.status === 'open' || userOwnDebt?.status === 'overdue';
  const isLost = userOwnDebt?.status === 'lost';

  // Open debts show what is still owed, everything else shows what was actually paid
  const totals = sumByCurrency(debts, isOwed || isLost ? 'amount' : 'paid');
  const openCount = debts.filter((d) => d.status === 'open' && Number(d.amount) > 0).length;

  return (
    <article className="debtor-card">
      <DebtorInfo
        firstName={userOwnDebt?.owner?.firstName}
        lastName={userOwnDebt?.owner?.lastName}
        phoneNumber={userOwnDebt?.owner?.phone}
        customerId={userOwnDebt?.owner?.customerId}
        userId={userOwnDebt?.owner?._id}
      />

      <div className="debtor-total">
        <span className="debtor-total-label">
          {isLost ? 'Written off — still uncollected' : isOwed ? 'Total owed' : 'Total paid'}
          {debts.length > 1 && ` across ${debts.length} debts`}
        </span>
        <span className={`debtor-total-value ${isOwed ? 'is-owed' : 'is-paid'}`}>
          {totals.LYD > 0 && <span>{formatAmount(totals.LYD)}<small>LYD</small></span>}
          {totals.USD > 0 && <span>{formatAmount(totals.USD)}<small>USD</small></span>}
          {totals.LYD <= 0 && totals.USD <= 0 && <span>0</span>}
        </span>
      </div>

      {openCount > 1 &&
        <div className="debt-actions" style={{ marginBottom: 8 }}>
          <button className="debts-btn is-primary is-small" onClick={() => props.setDialog({ customComponentTag: BulkDebtPayDialog, isOpen: true, item: debts, onSaved: props.fetchData })}>
            Pay several debts ({openCount})
          </button>
        </div>
      }

      <div className="debtor-debts">
        {debts.map((currentDebt: Debt) => (
          <DebtHistory
            key={currentDebt._id}
            debt={currentDebt}
            setDialog={props.setDialog}
            fetchData={props.fetchData}
          />
        ))}
      </div>
    </article>
  )
}

const sumByCurrency = (debts: Debt[], field: 'amount' | 'paid') => {
  const totals = { LYD: 0, USD: 0 };
  debts.forEach((debt) => {
    if (debt.currency === 'USD' || debt.currency === 'LYD') {
      // A manually closed debt was only paid up to what was written off to lost
      const value = field === 'amount'
        ? Number(debt.amount) || 0
        : debtPaidAmount(debt);
      totals[debt.currency] += value;
    }
  });
  return totals;
}

export default DebtDetails;
