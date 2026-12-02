# Smart Shipment Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the China warehouse Excel into reviewed shipment orders (with package photos), then a tracking update and one WhatsApp message per customer, all saved as a resumable daily batch.

**Architecture:** The browser parses the workbook (`xlsx`) and posts rows; the API (`Exios-Api`) stores a `ShipmentImport` batch, resolves customers / tracking numbers / groups, keeps every review edit, and on «create» runs a resumable background job that creates each order through the same core as `createOrder` (so waiting packages link via `linkWaitingPackages`). A second background runner sends WhatsApp messages through a gateway registered by `app.js`.

**Tech Stack:** Node 22 / Express / Mongoose 8 / Jest + mongodb-memory-server (API, tests under `accounting/tests`); React 18 CRA + TypeScript + MUI + `xlsx` (admin), tests via `react-scripts test`.

**Spec:** `docs/superpowers/specs/2026-12-01-smart-shipment-import-design.md`

Paths: `API/` = `c:\Users\qweem\Desktop\Exios\Exios System\Exios-Api`, `ADMIN/` = `c:\Users\qweem\Desktop\Exios\Exios System\exios-admin`.

## Global Constraints

- Every user-facing text is Arabic; RTL layout.
- Never touch production: tests use mongodb-memory-server; manual trial on a local/test DB only.
- No git commits — the owner commits (project habit). "Checkpoint" steps = run the suite and stop if red.
- File uploads from the admin go through `api.fetchFormData`, never `api.post`.
- Never rewrite files with PowerShell `Get-Content/Set-Content` (garbles Arabic).
- Unknown customer = `customerId: 'A000'`. N999 partner prefixes start as `WLZ-`, `WLT-`.
- Generated tracking number: `YYYY-MM-DD.<BASECODE>.<N>` using the **entry day** (Africa/Tripoli), e.g. `2026-12-01.R199.1`.
- Partner tracking number: `<tracking>-<partner code>`, e.g. `KY4001185744389-WLZ-1954`.
- Group key = (final customer, row date `YYYY-MM-DD`, method); air / sea / unknown never mix.
- Created order: `isShipment: true`, `isPayment: false`, `productName: '-'`, `orderStatus: 2` («شحنت الى ليبيا»), packages `status.arrived: true`, `settings.visableForClient: true`, no `locationPlace`, weight+`KG` for air, CBM+`CBM` for sea, `arrivedAt` = row date.
- Block reason default: `بضاعة ممنوعة من الشحن (من المخزن)` + ` — ` + original remark.
- Activity default text: `وصلت البضائع إلى مخزننا في [بلد الشحن]، وتم شحنها وهي في طريقها إلى ليبيا.`
- New staff permission key: `shipment_import` (label «إدخال الشحنات من المخزن»), in no staff type by default.
- **Spec amendment (price):** per order the staff picks a price *category*: the customer's enabled special-price categories (`Normal`, `Copy + Cosmetic`, `Medical`, …) for the method, else the general `shipmentPrices.sellingPrice` for method+country. Default = first available. Changing it offers «apply to all this customer's orders in the batch».

## Review Focus

1. Same tracking number in two open batches, or typed on an order after upload → re-checked at create time; the group returns to review, nothing duplicated.
2. «Create» pressed twice / network drop mid-run → groups with `orderId` are skipped; no double orders.
3. WhatsApp unlinked mid-queue → runner pauses with `paused: 'whatsapp'`, resumes from the next pending message.
4. Excel with shifted/extra columns or Chinese-only headers → columns found by header keywords; missing required column = clear Arabic error before upload.
5. Editing a group after «reviewed» → `reviewed` resets to false (server side, not only UI).

Each has a test in the owning task (marked **[RF n]**).

---

## Backend (`API/`)

### Task 1: Pure import rules

**Files:**
- Create: `API/utils/shipmentImport/rules.js`
- Test: `API/accounting/tests/shipmentImportRules.test.js`

**Interfaces — Produces:**
- `parseCode(raw: string, partnerPrefixes: {prefix, customerId}[]) → { raw, base, suffix: 'TP'|'BZ'|null, city: 'طرابلس'|'بنغازي'|null, partner: {customerId, code}|null, unknown: boolean }`
- `methodOf(raw: string) → 'air'|'sea'|'unknown'`
- `blockOf(row: {method raw, remark2}) → { blocked: boolean, reason: string }`
- `isUsableTracking(raw: string) → boolean` (false if empty, contains `[\u4e00-\u9fff]`, or < 6 chars after removing spaces)
- `generatedTracking(day: 'YYYY-MM-DD', base: string, n: number) → string`
- `normalizeTracking(raw) → string` (re-export of trackingLinks `normalize`)
- `groupKey({ customerKey, date, method }) → string`
- `editDistance(a, b) → number`

- [ ] **Step 1: Write failing tests**

```js
const r = require('../../utils/shipmentImport/rules');
const partners = [{ prefix: 'WLZ-', customerId: 'N999' }, { prefix: 'WLT-', customerId: 'N999' }];
test('codes', () => {
  expect(r.parseCode('(D158-TP)', partners)).toMatchObject({ base: 'D158', suffix: 'TP', city: 'طرابلس', unknown: false });
  expect(r.parseCode('G655-BZ', partners)).toMatchObject({ base: 'G655', city: 'بنغازي' });
  expect(r.parseCode('C244', partners)).toMatchObject({ base: 'C244', suffix: null, city: null });
  expect(r.parseCode('？', partners).unknown).toBe(true);
  expect(r.parseCode('', partners).unknown).toBe(true);
  expect(r.parseCode('WLZ-1954', partners)).toMatchObject({ base: 'N999', partner: { customerId: 'N999', code: 'WLZ-1954' } });
});
test('methods', () => {
  expect(['SEA', 'sea', '海运'].map(r.methodOf)).toEqual(['sea', 'sea', 'sea']);
  expect(['AIR', '空运'].map(r.methodOf)).toEqual(['air', 'air']);
  expect(['-', '？', '——', '', 'unable to export'].map(r.methodOf)).toEqual(Array(5).fill('unknown'));
});
test('blocked rows', () => {
  expect(r.blockOf({ method: 'unable to export', remark2: '违禁品无法发货/Contraband cannot be shipped' }))
    .toEqual({ blocked: true, reason: 'بضاعة ممنوعة من الشحن (من المخزن) — 违禁品无法发货/Contraband cannot be shipped' });
  expect(r.blockOf({ method: '-', remark2: '无法发货/could not be shipped' }).blocked).toBe(true);
  expect(r.blockOf({ method: 'SEA', remark2: '' }).blocked).toBe(false);
});
test('tracking', () => {
  expect(['厂家', '河北厂家', '', '12345'].map(r.isUsableTracking)).toEqual([false, false, false, false]);
  expect(r.isUsableTracking('YT7658739062484')).toBe(true);
  expect(r.generatedTracking('2026-12-01', 'R199', 1)).toBe('2026-12-01.R199.1');
});
test('distance', () => { expect(r.editDistance('H565', 'H556')).toBe(2); expect(r.editDistance('G655', 'G655')).toBe(0); });
```

- [ ] **Step 2:** `cd API && npx jest accounting/tests/shipmentImportRules.test.js` → FAIL (module not found).
- [ ] **Step 3:** Implement `rules.js`. `parseCode`: strip `()（）` and spaces, upper-case; unknown if empty or only `?`/`？`; partner prefix check before suffix; suffix regex `-(TP|BZ)$`.
- [ ] **Step 4:** Re-run → PASS.

### Task 2: Models

**Files:**
- Create: `API/models/shipmentImport.js`, `API/models/importMapping.js`
- Test: covered in Task 3.

**Interfaces — Produces:**
- `ShipmentImport` fields exactly as spec §8, plus: `rows[]: { _id, line, date: 'YYYY-MM-DD', rawCode, rawTracking, boxes: Number, weight: Number, cbm: Number, rawMethod, remark2, method, blocked, blockReason, code: <parseCode result>, customer: ObjectId|null, customerDecision: 'auto'|'suggested'|'manual'|'unknown', suggestions: [{customerId, name, city}], tracking: String, match: 'new'|'duplicate'|'waiting-same'|'waiting-other'|'in-file-duplicate', matchOrder: {orderObjectId, orderId, customerId}, ignored: Boolean, forceDuplicate: Boolean, images: [{path, filename, folder, bytes, fileType, thumb, preview}], noImagesOk: Boolean }`;
  `groups[]: { key, customer, customerId, date, method, city, office, priceCategory, price, rowIds:[ObjectId], reviewed: Boolean, orderObjectId, orderId, steps: {created, imagesLinked, activity}, error }`;
  `messages[]: { customer, phone, orderIds:[String], text, status: 'pending'|'sent'|'failed'|'skipped', sentAt, error }`;
  `job: { kind: 'create'|'send'|null, running: Boolean, paused: String|null, startedAt }`.
- `ImportMapping { kind: 'prefix'|'code', from: String (unique per kind, upper-case), customerId: String, createdBy }`. Seeded lazily: if no `prefix` docs, `WLZ-`/`WLT-` → `N999`.

- [ ] **Step 1:** Write both schemas; index `ShipmentImport { createdAt: -1 }`, `ImportMapping { kind: 1, from: 1 } unique`.

### Task 3: Resolve rows and build groups

**Files:**
- Create: `API/utils/shipmentImport/resolve.js`
- Test: `API/accounting/tests/shipmentImportResolve.test.js` (memory DB, pattern of `trackingLinks.test.js`)

**Interfaces:**
- Consumes: Task 1 rules, `utils/trackingLinks.findMatches`, models.
- Produces:
  - `resolveRows(rows, { today: 'YYYY-MM-DD', session }) → rows` (fills customer/decision/suggestions/tracking/match)
  - `buildGroups(rows, previousGroups = []) → groups` (keeps `reviewed`, `priceCategory`, `price`, `orderObjectId` of groups whose key and rowIds are unchanged; otherwise `reviewed: false`)
  - `priceOptions(customer, method, country) → [{ category, price }]`
  - `nextGeneratedNumber(day, base, taken: Set) → string` (checks DB packages with prefix `day.base.` and `taken`)

- [ ] **Step 1: Write failing tests** — seed users `R758` (city طرابلس), `H556` (city بنغازي), `N999`, `A000`, `D158`; a real order holding `SF1`; a waiting (unsure) order of `D158` holding `YT9`; a waiting order of `R758` holding `JT7`.
  - `(D158-TP)` → customer D158, decision `auto`, city طرابلس.
  - `H565` → decision `suggested`, `suggestions[0].customerId === 'H556'`.
  - `？` with tracking `JT7` → customer R758, decision `suggested` (waiting package owner).
  - `？` with tracking `ZZZ999999` → customer A000, decision `unknown`.
  - `WLT-2108` + `YT7659438461617` → customer N999, tracking `YT7659438461617-WLT-2108`.
  - `厂家` for R199 (seed R199) twice same day → `2026-12-01.R199.1`, `2026-12-01.R199.2`; with an existing DB package `2026-12-01.R199.1` → first becomes `.2`.
  - `SF1` → `duplicate`, `matchOrder.orderId` set, `ignored: true`. `YT9` for D158 → `waiting-same`. `YT9` for R758 → `waiting-other`.
  - Same tracking twice in file → second row `in-file-duplicate`, `ignored: true`.
  - `buildGroups`: R758 rows on 2026-11-25 sea, 2026-11-26 sea, 2026-11-26 air → 3 groups; blocked row stays in its customer group.
  - No suffix and customer city empty → group city `طرابلس` and a `cityDefaulted: true` flag.
  - **[RF 5]** `buildGroups` with a changed rowIds set for a previously reviewed key → `reviewed: false`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Customer lookup by `customerId` = `base`; code mappings (`ImportMapping kind 'code'`) checked before lookup; suggestions = all customerIds with `editDistance ≤ 2` to base, closest 3 (query users with `customerId` regex on first letter to keep it cheap). Office = `tripoli` for طرابلس, `benghazi` for بنغازي, else customer's nearest office (`tripoli` default).
- [ ] **Step 4:** Run → PASS.

### Task 4: Extract the order-creation core

**Files:**
- Create: `API/utils/createOrderRecord.js`
- Modify: `API/controllers/orders.js:657-833` (`createOrder` keeps validation + file upload, delegates the transaction body)
- Test: existing `accounting/tests/trackingLinks.test.js`, `orderUpdateGuard.madeBy.test.js`, `orderDebts.test.js` must stay green; new case in `shipmentImportCreate.test.js` (Task 6).

**Interfaces — Produces:** `createOrderRecord(body, actor, { session, images = [], createdAt = null, extra = {} }) → order` — exactly today's transaction body (packages mapping, `normalizePackages`, `Orders.create`, Activities, `emitAccountingEvent`, office increments, `linkWaitingPackages`); `extra` is spread onto the created document last (used for `orderStatus`, `shippingBlocked*`, `createdAt`).

- [ ] **Step 1:** Run `npx jest accounting/tests/trackingLinks.test.js accounting/tests/orderDebts.test.js` → record PASS baseline.
- [ ] **Step 2:** Move the body verbatim; `createOrder` calls it inside its existing `runInTransaction`.
- [ ] **Step 3:** Re-run the same tests → PASS.

### Task 5: Draft API (create, read, list, edit, files, mappings, permission)

**Files:**
- Create: `API/controllers/shipmentImports.js`, `API/routes/shipmentImports.js`
- Modify: `API/app.js:727` (add `app.use('/api', require('./routes/shipmentImports'))`), `API/constants/staffPermissions.js` (add `shipment_import` next to `invoices_create`, comment «owner 2026-12-01»)
- Test: `API/accounting/tests/shipmentImportApi.test.js` (use `call` from `e2eKit`)

**Interfaces — Produces (all under `protect, allow(['shipment_import'], allowAdminsAndEmployee)`):**
- `POST /shipment-imports` body `{ fileName, settings: { country, orderDate, activityText }, rows: RawRow[] }` → batch (resolved + grouped). `RawRow = { line, date, rawCode, rawTracking, boxes, weight, cbm, rawMethod, remark2 }`.
- `GET /shipment-imports?days=30` → `[{ _id, createdAt, createdBy, fileName, status, counts: { groups, packages, created, sent, failed } }]`
- `GET /shipment-imports/:id` → batch (populated customer names/phones)
- `PATCH /shipment-imports/:id` body `{ rows?: [{ _id, ...editable }], groups?: [{ key, reviewed?, priceCategory?, price?, city?, office? }], addRows?: RawRow[], settings? }` → batch. Server re-resolves changed rows, rebuilds groups, and **resets `reviewed` of any group whose rows/fields changed** in the same request unless the request itself sets `reviewed: true`. Rejected (409) once `status !== 'draft'`.
- `POST /shipment-imports/:id/files` (multer `files`, field `rowId`) → row images; upload with `uploadToGoogleCloud(file, 'exios-admin-invoices', { variants: true })`.
- `DELETE /shipment-imports/:id/files` body `{ rowId, path }` → deletes from storage (`deleteFromGoogleCloud`) and row.
- `GET /import-mappings`, `POST /import-mappings` `{ kind, from, customerId }`.
- When a row's customer is chosen manually from an unknown code, the controller saves a `code` mapping (`from` = cleaned raw code).

- [ ] **Step 1: Write failing tests:** create a batch from 6 raw rows → 200 with groups; PATCH a row's `customer` → its group key changes and the old group disappears; **[RF 5]** PATCH `reviewed: true` then PATCH a row's `boxes` → group `reviewed === false`; PATCH after `status: 'created'` → 409; staff without `shipment_import` → 403; manual customer on code `ASWAQ` creates mapping and a new batch with `ASWAQ` resolves `auto`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.

### Task 6: Create job (orders, images, activity)

**Files:**
- Create: `API/utils/shipmentImport/createJob.js`
- Modify: `API/controllers/shipmentImports.js`, `API/routes/shipmentImports.js`
- Test: `API/accounting/tests/shipmentImportCreate.test.js`

**Interfaces:**
- Consumes: Task 3 `resolveRows`, Task 4 `createOrderRecord`.
- Produces: `POST /shipment-imports/:id/create` → `202 { status: 'creating' }` (409 if any group `reviewed !== true`, any non-ignored row of unknown decision without explicit choice, or any non-ignored row with no images and `noImagesOk !== true`). `runCreateJob(importId, actor) → Promise<void>` (exported for tests; the route calls it without awaiting).

Per group, in order, skipping groups with `orderObjectId`:
1. Re-run `findMatches` on the group's trackings; **[RF 1]** any new `duplicate` → group `error`, `reviewed: false`, batch back to `draft` at the end, skip.
2. `runInTransaction` → `createOrderRecord(body, actor, { session, createdAt: settings.orderDate, extra: { orderStatus: 2, productName: '-', madeBy: actor._id, shippingBlocked, shippingBlockReason, shippingBlockedAt, shippingBlockedBy } })` with packages per Global Constraints and each package's `images` = its row images; write `orderObjectId/orderId/steps.created/steps.imagesLinked` on the batch **inside the same transaction** (idempotency).
3. Push activity `{ country: <settings.country>, description: formatted activityText }` → `steps.activity`.
After all groups: `status = 'created'` (or `'draft'` if any group errored); build `messages[]`: one per customer (excluding A000), `orderIds` = that customer's orders, `text` from Task 7 `buildCustomerMessage`.

- [ ] **Step 1: Write failing tests:** 3 groups → 3 orders with `orderStatus 2`, `createdAt` = chosen date, package `status.arrived`, unit `CBM` for sea, `productName '-'`; waiting package `YT9` of D158 leaves its waiting order; blocked group → `shippingBlocked: true` with the reason; **[RF 2]** running `runCreateJob` twice → still 3 orders; **[RF 1]** a real order with a group's tracking inserted between draft and create → that group errors, others created, batch `draft`; R758 with two orders → one message with both `orderIds`; A000 → no message.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.

### Task 7: WhatsApp gateway, message builder, send runner

**Files:**
- Create: `API/utils/whatsappGateway.js`, `API/utils/shipmentImport/message.js`, `API/utils/shipmentImport/sendJob.js`
- Modify: `API/app.js` (after the WhatsApp client is defined: `require('./utils/whatsappGateway').register({ isReady: () => !!client && isWhatsAppReady, send: (phone, text) => sendMessage(client, validatePhoneNumber(`${phone}@s.whatsapp.net`), text), notReadyCode: () => <same logic as requireWhatsApp> })`), controller + routes
- Test: `API/accounting/tests/shipmentImportSend.test.js`

**Interfaces — Produces:**
- Gateway: `register(impl)`, `isReady() → boolean`, `send(phone, text) → Promise`, `notReadyReason() → string`.
- `buildCustomerMessage({ name, orderIds, specialPrices, method, country, generalPrices }) → string` — port of admin `customerMessages().arrivedWarehouse` (listing every order id, «طلبياتك رقم … و…» when more than one) + `-----------------------` + `specialPriceMessage` (prefixed `سعر حصري لك\n\n` when present) else `priceDescription` / `سعر الشحن: X دولار / كجم|متر مكعب`; when the customer has both air and sea orders, both price blocks.
- `runSendJob(importId, { delayMs = 4000 })` — sequential over `pending`; before each send, if `!isReady()` → `job.paused = 'whatsapp'`, stop. Failure → `failed` + `error`, continue. End → `status: 'done'` when none pending/failed.
- Routes: `POST /shipment-imports/:id/send` (202; starts/resumes), `PATCH /shipment-imports/:id/messages/:i` `{ text?, status?: 'skipped'|'pending' }`, `POST /shipment-imports/:id/messages/:i/retry`.

- [ ] **Step 1: Write failing tests** with a fake gateway: 3 pending → 3 sent with `sentAt`; **[RF 3]** gateway not ready after the first → 1 sent, `paused: 'whatsapp'`, then ready + resume → all sent, nothing sent twice; send throws for one → `failed` with message, others sent; skipped one is not sent; message text for a customer with special sea prices contains `سعر حصري لك` and both order ids.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (`delayMs: 0` in tests). **Step 4:** PASS.
- [ ] **Step 5: Checkpoint:** `cd API && npx jest accounting/tests/shipmentImport accounting/tests/trackingLinks.test.js` → all PASS.

---

## Admin (`ADMIN/`)

Load `taste-skill:design-taste-frontend` before Task 10 and follow its pre-flight check; keep the existing MUI + scss conventions of the project (`op-panel`, `xt-*` look), RTL.

### Task 8: Workbook reader

**Files:**
- Create: `ADMIN/src/containers/ShipmentImport/readWorkbook.ts`
- Test: `ADMIN/src/containers/ShipmentImport/readWorkbook.test.ts`

**Interfaces — Produces:** `readWorkbook(data: ArrayBuffer) → { rows: RawRow[], error?: string }` (`RawRow` as Task 5). Header keywords: date `日期|date`, code `客户代码|client code`, tracking `订单号|order number`, boxes `包裹件数|boxes`, weight `g.w`, cbm `cbm`, method `air/sea|空运/海运`, remark2 = the **second** column whose header contains `remark|备注`. Excel serial → `YYYY-MM-DD` (`XLSX.SSF.parse_date_code`). Skips empty rows; reads sheet «مجهولات» rows `[n, tracking]` as `rawCode: '？'`.

- [ ] **Step 1: Failing tests** (build workbooks in-test with `XLSX.utils.aoa_to_sheet`): header row copied from the real file + rows `[46353,'R758','YT7658739062484','汽车档把','',1,'',0.0583,'SEA','','','']` → `{ date: '2026-11-25', rawCode: 'R758', boxes: 1, cbm: 0.0583, rawMethod: 'SEA' }`; empty rows skipped; **[RF 4]** columns shuffled → same result; missing `client code` column → `error: 'لم أجد عمود كود العميل في الملف'`; «مجهولات» sheet adds `？` rows.
- [ ] **Step 2:** `npx react-scripts test --watchAll=false src/containers/ShipmentImport` → FAIL. **Step 3:** Implement. **Step 4:** PASS.

### Task 9: Page shell, routing, permission, setup + upload

**Files:**
- Create: `ADMIN/src/containers/ShipmentImport/ShipmentImport.tsx` (router of the three views), `ShipmentImport/SetupStep.tsx`, `ShipmentImport/api.ts`, `ShipmentImport/shipmentImport.scss`
- Modify: `ADMIN/src/App.tsx` (lazy import + routes `/shipment-import`, `/shipment-import/:id`, `/shipment-import/log` in both route lists like `/customer-analytics`), `ADMIN/src/components/Sidebar/routes.tsx` (entry «إدخال الشحنات», permission `shipment_import`), `ADMIN/src/utils/useStaffAccess.ts` if it lists keys.

**Interfaces — Produces (`api.ts`):** `createImport`, `getImport`, `listImports`, `patchImport`, `uploadRowImages(id, rowId, files)` (fetchFormData), `deleteRowImage`, `startCreate`, `startSend`, `patchMessage`, `retryMessage` — thin wrappers over Task 5–7 routes.

SetupStep: country (`ORIGIN_COUNTRIES`, default الصين), order date (default today), activity text (default from Global Constraints), drop zone / file picker → `readWorkbook` → `createImport` → navigate `/shipment-import/:id`. Shows open drafts («تابع») at the top.

- [ ] **Step 1:** Implement; **Step 2:** `npx tsc --noEmit -p .` → no new errors; open `/shipment-import` locally and upload the real file → lands on review with groups.

### Task 10: Review screen (layout B)

**Files:**
- Create: `ShipmentImport/ReviewStep.tsx` (counters bar + list + detail), `ShipmentImport/GroupDetail.tsx`, `ShipmentImport/useAutosave.ts`, `ShipmentImport/reviewRules.ts`
- Test: `ShipmentImport/reviewRules.test.ts`

**Interfaces — Produces:** `reviewRules.ts`: `groupState(group, rows) → 'needs-decision'|'reviewed'|'ready'|'ignored'`, `canCreate(batch) → { ok: boolean, reasons: string[] }`, `counters(batch) → { reviewed, total, needsDecision, noImages, duplicates, waiting, blocked }`. `useAutosave(id, patch) → { queue(change), state: 'saved'|'saving'|'error' }` (1 s debounce, merges pending changes).

Detail actions: edit boxes/weight/cbm/tracking/method, ignore/restore, move row to another group of the same customer, add row, change customer (search by code/name via existing customer search API), accept suggestion / «اتركها مجهولة», price category select (+ «apply to all of this customer»), city/office, block reason, `noImagesOk`, reviewed. Keyboard: ↑/↓ move selection, Enter = reviewed + next needing review (ignored when focus is in an input).

- [ ] **Step 1: Failing tests:** `canCreate` false with one unreviewed group (reason «طلبية لم تُراجع»), false with a row without images not confirmed, true when all reviewed and confirmed; `counters` on a fixture batch.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** manual: real file, arrow/Enter flow, reload page keeps edits.

### Task 11: Photo drop zones in review

**Files:**
- Create: `ShipmentImport/RowImages.tsx` (per-row drop/click, thumbnails, delete), `ShipmentImport/GroupDropZone.tsx` (drop many → tray → drag each thumbnail onto a row or «assign all to row»)
- Reuse: `ADMIN/src/utils/shrinkImage.ts` before upload if it is used by the existing order uploader.

- [ ] **Step 1:** Implement; manual: drop 3 images on a row → thumbnails after reload; delete one → gone after reload.

### Task 12: Execution screen and log

**Files:**
- Create: `ShipmentImport/RunStep.tsx` (4 step tiles, per-order table, message preview/edit/skip/retry, «اربط ثم أكمل» with QR from existing `whatsapp` endpoints as in `OrderSidebar`), `ShipmentImport/ImportLog.tsx`
- Polling: `getImport` every 2 s while `job.running`.

- [ ] **Step 1:** Implement; manual on local DB: create → orders appear; stop local WhatsApp → paused banner; resume.

### Task 13: Package photos inside «Admin images»

**Files:**
- Modify: `ADMIN/src/containers/EditInvoice/OrderSidebar.tsx:38-55` (`Images`)
- Test: `ADMIN/src/containers/EditInvoice/adminImages.test.ts` for a new helper `adminImagesOf(order) → { own: Image[], fromPackages: (Image & { packageTracking: string })[] }` in `orderConstants.ts`.

Admin panel renders `own` with delete, then `fromPackages` with badge «من الطرد <tracking>» and no delete button (deleted from the package dialog). Client images panel unchanged.

- [ ] **Step 1:** Failing test (order with 1 admin image + 2 package images → own 1, fromPackages 2 with trackings; same path in both → shown once in `own`). **Step 2:** implement → PASS.
- [ ] **Step 3: Checkpoint:** `npx react-scripts test --watchAll=false src/containers/ShipmentImport src/containers/EditInvoice` and `npx tsc --noEmit -p .` → PASS; API checkpoint from Task 7 → PASS.

### Task 14: End-to-end trial on a local DB

- [ ] Run API locally against a local copy (never prod), upload `exios inventory.xlsx`, review all, add photos, create, check 3 created orders in the invoice page (packages, Admin images, timeline), send with WhatsApp unlinked → paused. Report results to the owner in Arabic.
