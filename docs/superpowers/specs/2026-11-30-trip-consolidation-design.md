# Trip consolidation (بوليصة مجمّعة) — design

Owner request 2026-11-30. Approved in chat (Arabic). Two trips opened in different weeks
(e.g. air 31-2026 and 32-2026) are shipped by the carrier under ONE bill of lading and arrive in
Libya together. The carrier sends ONE invoice for the bill of lading.

## Decisions (owner)
- Trips are never merged or deleted. Each keeps its number, packages and history. They are LINKED
  by a consolidation record.
- The single carrier invoice is split across the linked trips by chargeable weight (the same
  basis the system already uses to share a trip's cost among its packages:
  `paymentList[].deliveredPackages.weight.total` of the non-cancelled packages whose
  `paymentList.tripId` is the trip). The accountant can edit the split before posting.
- Costs that belong to one trip only (e.g. workers 50$ on trip 31, 20$ on trip 32) are ordinary
  trip lines picked for that trip; they are not split.
- Optional fields on every trip: bill of lading number (`billOfLading`); for sea trips only, the
  container number (`containerNumber`). Both optional.
- Adding/removing packages inside a trip already re-shares the trip's cost among its packages
  (claims/sync.js tripAllocation + COST_RECOGNITION deltas). Unchanged.
- If packages move so the trips' weights change AFTER the split bill was posted, the split between
  the trips is NOT changed automatically: an exceptions check warns, and a "redistribute" action
  posts a small correction entry moving the difference between the trips (no bill cancel, the
  carrier's payable untouched).
- A consolidation can be unlinked/edited only while no posted bill split it ("locked").

## Data
### Inventory (Exios-Api/models/inventory.js) — new optional fields
- `billOfLading: String` (trimmed)
- `containerNumber: String` (trimmed; kept only when shippingType === 'sea', cleared otherwise)
- `consolidationId: ObjectId ref 'TripConsolidation'` (null/absent when not linked)
Both text fields are saved through the existing `PUT /api/inventory?id=` and `POST /api/inventory`,
and searchable in `GET /api/inventory` search (same place voyage is searched).

### TripConsolidation (new model, Exios-Api/models/tripConsolidation.js)
`{ billOfLading?: String, containerNumber?: String, shippingType: 'air'|'sea', tripIds: [ObjectId] (>=2),
   arrivalDate?: Date, note?: String, createdBy, timestamps }`
Locked = a posted (not cancelled) SupplierBill has `consolidation.consolidationId` = this id.

### SupplierBill (Exios-Api/accounting/models/documents.js)
- bill line: new optional `consolidationId: ObjectId` (only on `target: 'trip'` lines produced by a split)
- bill: new optional `consolidation: { consolidationId: ObjectId, weights: [{ tripId: ObjectId, weight: Number }], at: Date }`
  The server (re)computes `weights` itself when the bill is posted (never trusts the client) and
  after every redistribute.
- On post: every line carrying `consolidationId` must have a `tripId` that belongs to that
  consolidation; otherwise 400 with an Arabic message.

## API contract (all JSON; responses `{ ... }`)
### Operations (Exios-Api/routes, mounted under /api; same permission as updating a trip:
`protect, allow(['inventory'], allowAdminsAndEmployee)`)
- `GET  /api/trip-consolidations?tripId=<id>` → `{ results: [Consolidation] }` (the one holding the trip, or [])
- `GET  /api/trip-consolidations/suggest?tripId=<id>` → `{ results: [TripSummary] }` other unlinked trips of
  the same shippingType with the same non-empty billOfLading
- `GET  /api/trip-consolidations/:id` → `Consolidation`
- `POST /api/trip-consolidations` body `{ tripIds: [id,id,...], billOfLading?, containerNumber? }` → `Consolidation`
  Rules: >=2 distinct trips, all `inventoryType: 'inventoryGoods'`, same shippingType, not 'domestic',
  none already linked. billOfLading/containerNumber given here are also written on each trip.
- `PUT  /api/trip-consolidations/:id` body `{ tripIds?, billOfLading?, containerNumber?, note? }` → `Consolidation`
  Removing a trip is refused when locked; fewer than 2 trips is refused (use DELETE).
- `DELETE /api/trip-consolidations/:id` → `{ success: true }` refused (400) when locked; clears consolidationId on trips.
- `POST /api/trip-consolidations/:id/arrival` body `{ arrivalDate: 'YYYY-MM-DD' }` → `Consolidation`
  sets arrivalDate on the consolidation and on every trip, the same way the trip update does
  (refreshTripPackages + emitAccountingEvent('trip', id)).

`Consolidation` = `{ _id, billOfLading, containerNumber, shippingType, arrivalDate, note, locked: boolean,
  trips: [TripSummary] }`
`TripSummary` = `{ _id, voyage, shippingType, status, arrivalDate, billOfLading, containerNumber,
  packageCount, weight }` (weight = sum of chargeable weight as defined above)

### Accounting (Exios-Api/accounting/routes.js, `P.purchases`)
- `GET /api/accounting/trip-consolidations/:id/split?amount=<number>` →
  `{ consolidationId, billOfLading, trips: [{ tripId, voyage, weight, ratio, amount }], missingWeight: [tripId] }`
  amount in the bill's currency, rounded to 2 decimals, rounding remainder on the last trip;
  if total weight is 0 → all amounts 0 and missingWeight lists every trip (client must ask for manual input).
- `POST /api/accounting/trip-consolidations/:id/redistribute` body `{ billId }` →
  `{ moved: [{ tripId, usd }], weights: [...] }` posts ONE journal entry moving trip cost WIP
  (role `trip_cost_wip`, lines with tripId) between the consolidation's trips so each trip holds
  (bill's split USD total) × (current weight ratio); then `syncTrip` each touched trip; updates the
  bill's `consolidation.weights`/`at`. Runs in a transaction, respects the period lock (dated today),
  audit-logged. Nothing to move → `{ moved: [] }`.
- Exceptions check `consolidationWeights` (severity 'warn', in services/reports/exceptions.js):
  one item per posted bill with `consolidation` whose stored weights' ratios differ from current
  ratios by more than 0.5 percentage point for any trip.
  Item: `{ label: 'بوليصة <bol or voyages> · فاتورة <bill number>', url: '/accounting/bills/<billId>',
  consolidationId, billId, note: 'الأوزان تغيّرت بعد التوزيع' }`. Title 'أوزان رحلات بوليصة تغيّرت بعد توزيع فاتورتها'.

## UI (exios-admin)
- Trip add/edit (WarehouseInventory/AddInventory.tsx, EditInventory.tsx): optional "رقم البوليصة";
  "رقم الحاوية" shown only for sea. Trips list search finds them.
- Trip edit page: panel "بوليصة مجمّعة": shows linked trips (voyage, packages, weight, arrival) with
  links; button "ربط ببوليصة مجمّعة" (dialog: pick other trips of same type — suggestions first —
  optional BOL/container); "تسجيل وصول البوليصة" (date → all trips); edit/unlink when not locked;
  a badge on the trip "مجمّعة مع 32-2026".
- Supplier bill form (Accounting/BillForm.tsx): on a trip line, action "وزّع على رحلات البوليصة":
  pick the consolidation (of the line's trip, or search), shows the split preview (editable amounts,
  sum must equal the line amount), then replaces that line with one trip line per trip carrying
  `consolidationId`, and sets bill `consolidation: { consolidationId }`. Trip-specific lines stay as
  ordinary trip lines.
- Exceptions page (Accounting/Exceptions.tsx): items of `consolidationWeights` get a button
  "أعد التوزيع" → POST redistribute → reload.

## Testing
- Backend jest (Exios-Api, `npx jest <file>`): model/route rules, split math (rounding, zero weight),
  post validation, redistribute moves WIP and is idempotent, exceptions check.
- Frontend: `npx tsc --noEmit` clean for touched files.
