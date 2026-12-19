// HR (owner 2026-12-19): what the API sends (Exios-Api/hr)

export type Hours = { start: string, end: string }
export type PlanType = 'office' | 'part_time' | 'flexible' | 'remote' | 'none'
export type Plan = {
  _id?: string, from: string, type: PlanType, office?: string, days?: Record<string, Hours>, dailyHours?: number,
  checkLocation?: boolean, suggestDeductions?: boolean, remind?: boolean, widget?: boolean, note?: string,
}
export type Rule = { kind: 'off' | 'work' | 'quota', why?: string, start?: string, end?: string, minutes?: number, suggest?: boolean, checkLocation?: boolean }
export type Place = { lat?: number, lng?: number, accuracy?: number, distance?: number | null, inside?: boolean | null, error?: string }
export type Punch = { in?: string, out?: string, inPlace?: Place, outPlace?: Place }

// How an amount is worked out (the API's hr explain)
export type Calc = { salary: number, currency: string, workDays: number, dayMinutes: number, day: number, hour: number, minute: number, overtimeHourly: number, overtimeCurrency: string }
export type HrRequest = {
  _id: string, user: string, name?: string, kind: 'permission' | 'overtime' | 'annual' | 'sick', day: string, to?: string,
  from?: string, until?: string, reason?: string, attachment?: string, status: 'pending' | 'approved' | 'rejected' | 'canceled',
  note?: string, minutes?: number, amount?: number | null, createdAt?: string, calc?: Calc | null,
}
export type Suggestion = {
  _id: string, user: string, name?: string, day: string, kind: string, minutes?: number, amount: number, currency?: string,
  status: 'suggested' | 'approved' | 'canceled', calc?: Calc | null, history?: { at: string, action: string, note?: string, before?: any, after?: any }[],
}
export type Money = { _id: string, day: string, amount: number, currency: string, reason: string, source?: string | null, paid: boolean }
export type DayRow = {
  day: string, rule: { kind: string, why?: string, start?: string, end?: string },
  punches: { in: string | null, out: string | null, inside: boolean | null, outside: boolean }[],
  late: number, early: number, absent: boolean, open: boolean, worked: number,
}
export type Card = {
  user: { _id: string, name: string, office: string | null, customerId: string | null },
  month: string, accounting: boolean, salary: number, currency: string,
  commissions: { total: number, rows: Money[] }, overtime: { total: number, currency?: string, rows: Money[] }, deductions: { total: number, rows: Money[] },
  loan: { USD: number, LYD: number } | null, expectedNet: number,
  attendance: { stats: { workDays: number, present: number, absent: number, lateMinutes: number, lateDays: number, permissions: number, leaveDays: number, open: number }, days: DayRow[] },
  suggestions: Suggestion[], requests: HrRequest[], plan: Plan | null, plans?: Plan[],
}
export type Me = {
  enabled?: boolean,
  day: string, serverTime: string, plan: Plan | null, rule: Rule, office: { label: string, hasLocation: boolean, radius: number } | null,
  status: 'out' | 'in' | 'done', punches: Punch[], lateNow: number, widget: boolean,
  remind: { enabled: boolean, afterMinutes: number },
  leave: { annual: { allowed: number, used: number, left: number }, sick: { allowed: number, used: number, left: number } } | null,
  requests: HrRequest[], card: Card,
}
export type TodayRow = {
  _id: string, name: string, office: string | null, plan: PlanType | null, rule: Rule, status: 'out' | 'in' | 'done',
  firstIn: string | null, lastOut: string | null, late: number, notYet: boolean, absent?: boolean, outside: boolean, noLocation: boolean, placeError?: string | null,
  activeNow: boolean, firstSeen: string | null, lastSeen: string | null, activeMinutes: number,
}
export type Office = { label: string, days: Record<string, Hours>, lat: number | null, lng: number | null, radius: number }
export type Settings = {
  enabled?: boolean, enabledFrom?: string | null,
  offices: Record<string, Office>, graceMinutes: number, overtimeHourly: number, overtimeCurrency?: string, reminderMinutes: number,
  leave: { enabled: boolean, annualDays: number, sickDays: number },
}
