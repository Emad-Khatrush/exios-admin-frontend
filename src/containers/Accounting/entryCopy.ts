// Duplicating a manual entry (owner 2026-12-14): the entry becomes a filled manual-entry form to
// adjust and post as a new entry. The original is untouched. Not copied: the date (today), the rate
// (that of the new day unless typed), and a line's claim (chosen again: it is usually another one).
import { CURRENCY_DECIMALS, newKey } from './accountingApi';

export type DraftLine = {
  key: string; accountId: string; side: 'debit' | 'credit'; amount: string; rate: string;
  office: string; partner: any; label: string; arKey: string;
};
export type EntryDraft = { description: string, sourceNumber: string, lines: DraftLine[], skipped: string[] };

// Plain decimal text, without float noise or trailing zeros
const toText = (minor: number, decimals: number) => String(Number((Math.abs(minor) / 10 ** decimals).toFixed(decimals)));

export function entryToDraft(entry: any, accountsById: Map<string, any>): EntryDraft {
  const skipped: string[] = [];
  const lines = (entry?.lines || []).map((line: any): DraftLine => {
    const id = String(line.accountId?._id || line.accountId || '');
    const account = accountsById.get(id);
    const usable = !!account && account.isActive && !account.isGroup && account.allowManualEntry;
    if (!usable) skipped.push(account?.code || line.accountCode || id);
    const side = (line.debit || 0) > 0 ? 'debit' : 'credit';
    const foreign = line.currency && line.currency !== 'USD' && Number.isFinite(line.amountCurrency);
    const amount = foreign
      ? toText(line.amountCurrency, CURRENCY_DECIMALS[line.currency] ?? 2)
      : toText(side === 'debit' ? line.debit : line.credit, 2);
    return {
      key: newKey(), accountId: usable ? id : '', side, amount, rate: '',
      office: line.office || '', partner: line.partnerId && typeof line.partnerId === 'object' ? line.partnerId : null,
      label: line.label || '', arKey: '',
    };
  });
  return { description: entry?.description || '', sourceNumber: entry?.number || '', lines, skipped };
}
