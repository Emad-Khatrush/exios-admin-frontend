// Customer follow-up calls (owner 2026-12-15): what the API sends (Exios-Api/accounting/services/followups)

export type Outcome = { key: string, label: string, closes: boolean }

export type Call = { at: string, outcome: string, outcomeLabel?: string, complaint?: string, note?: string }

// The customer's profile on a call card (owner 2026-12-19, API followups/profile.js)
export type ProfileOrder = {
  at: string, kind: 'purchase' | 'shipment', method: 'air' | 'sea' | null,
  packages: number, kg: number, cbm: number, handed: number, deliveredAt: string | null, valueCents: number,
}
export type Profile = {
  since: string | null,
  firstOrderAt: string | null,
  orders: number,
  visits: number,
  habitDays: number | null,
  daysSinceLast: number | null,
  main: 'air' | 'sea' | 'both' | null,
  air: { orders: number, kg: number, avgKg: number | null, lastAt: string | null },
  sea: { orders: number, cbm: number, lastAt: string | null },
  purchase: { orders: number, totalCents: number, lastAt: string | null },
  last: ProfileOrder | null,
  open: { packages: number, libya: number, abroad: number, waiting: number, since: string | null },
  spent: { totalCents: number, last12Cents: number },
  trend: { last90: number, prev90: number },
  points: number,
  rating: { count: number, avg: number | null } | null,
  recent: ProfileOrder[],
}

export type Task = {
  _id: string,
  customer: string,
  customerName: string,
  customerCode?: string | null,
  phone?: string | null,
  office?: string | null,
  reason: string,
  reasonLabel?: string,
  why?: string,
  facts?: string[],
  goal?: string,
  points?: string[],
  holdout?: boolean,
  assignee?: string | null,
  assigneeName?: string,
  status: 'open' | 'done' | 'holdout',
  dueAt?: string,
  startAt?: string,
  doneAt?: string,
  createdAt?: string,
  calls?: Call[],
  lastOutcome?: string | null,
  bucket?: 'overdue' | 'now' | 'later',
  returned?: boolean,
  customerInfo?: { orders: number, lastOrderAt: string | null, city: string | null } | null,
  profile?: Profile | null,
  history?: { at: string, outcome: string, outcomeLabel: string, note: string, by: string }[],
}

export type Stats = { tasks: number, done: number, overdue: number, judged: number, returned: number, rate: number | null, avgHours?: number | null }

export type Status = 'good' | 'watch' | 'help'

export type Mine = {
  tiles: { open: number, todo: number, overdue: number, doneWeek: number, returned30: number },
  stats: Stats,
  status: Status | null,
  summary: string,
  holdoutRate: number | null,
  tasks: Task[],
  history: Task[],
  outcomes: Outcome[],
  complaints: Record<string, string>,
  successDays: number,
  maxTries: number,
  metrics?: Metrics,
}

export type Rates = {
  tasks: number, done: number, onTimeRate: number | null, calls: number, answered: number, answerRate: number | null,
  promised: number, promiseRate: number | null, judged: number, returned: number, returnRate: number | null,
  orders: number, valueCents: number, shippingCents: number,
  byReason: Record<string, { tasks: number, done: number, judged: number, returned: number, rate: number | null }>,
}
export type Metrics = { me: Rates, team: Rates, holdoutRate: number | null, minSample: number }

export type Group = { tasks: number, returned: number, rate: number | null }
export type Effect = { label: string, called: Group, holdout: Group, liftPoints: number | null, waiting: number }

export type Employee = Stats & { id: string, name: string, hasPermission: boolean, status: Status | null, statusLabel: string | null, summary: string }

export type Run = { status: string, day?: string, startedAt: string, finishedAt?: string, created?: Record<string, number>, holdout?: number, error?: string }

export type Overview = {
  effects: Record<string, Effect>,
  holdoutRate: number | null,
  employees: Employee[],
  counts: { open: number, overdue: number, unassigned: number },
  lastRun: Run | null,
  lastSuccess: Run | null,
  successDays: number,
  holdoutPct: number,
}

export type Rule = { enabled: boolean, dueDays: number, afterDays?: number, maxRating?: number }
export type Script = { goal: string, points: string[] }
export type Settings = {
  rules: Record<string, Rule>,
  holdoutPct: number,
  quietDays: number,
  maxTries: number,
  successDays: number,
  runHour: number,
  benghaziCities: string[],
  scripts: Record<string, Script>,
}

export type Campaign = {
  _id: string, title: string, goal: string, points: string[], source?: string, dueDays: number, createdAt: string,
  tasks: number, done: number, holdout: number, result: Effect | null,
}
