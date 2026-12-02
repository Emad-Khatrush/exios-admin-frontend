// The smart shipment import batch as the API returns it (Exios-Api/models/shipmentImport.js)

export type Method = 'air' | 'sea' | 'unknown';

export type ImportImage = { path: string, filename?: string, fileType?: string, thumb?: string };

export type ImportRow = {
  _id: string
  line: number
  date: string
  rawCode: string
  rawTracking: string
  boxes: number
  weight: number
  cbm: number
  rawMethod: string
  remark2: string
  method: Method
  blocked: boolean
  blockReason: string
  code: { raw?: string, base?: string, city?: string | null, partner?: { customerId: string, code: string } | null, unknown?: boolean }
  customer: string | null
  customerDecision: 'auto' | 'suggested' | 'manual' | 'unknown'
  customerLocked: boolean
  suggestions: { customerId: string, name: string, city: string }[]
  tracking: string
  trackingEdited: boolean
  match: 'new' | 'duplicate' | 'waiting-same' | 'waiting-other' | 'in-file-duplicate'
  matchOrder: { orderObjectId: string, orderId: string, customerId: string } | null
  ignored: boolean
  manualIgnored: boolean
  forceDuplicate: boolean
  images: ImportImage[]
  noImagesOk: boolean
};

export type ImportGroup = {
  key: string
  // The customer, day and method it belongs to; separated: one of the orders it was split into,
  // one per package (owner 2026-12-02)
  baseKey: string
  separated: boolean
  customer: string | null
  customerId: string
  date: string
  method: Method
  city: string
  cityDefaulted: boolean
  office: string
  priceCategory: string
  price: number
  rowIds: string[]
  // The order's admin photos: its «Admin images» after creation, never shown to the customer
  adminImages: ImportImage[]
  reviewed: boolean
  // What «reviewed» covers as the server last built it; sent back when marking reviewed
  reviewedHash: string
  orderObjectId: string | null
  orderId: string
  steps: { created: boolean, imagesLinked: boolean, activity: boolean }
  error: string
};

export type ImportMessage = {
  _id: string
  customer: string
  customerId: string
  name: string
  phone: string
  orderIds: string[]
  text: string
  status: 'pending' | 'sent' | 'failed' | 'skipped'
  sentAt?: string
  error: string
};

export type ImportBatch = {
  _id: string
  createdAt: string
  fileName: string
  status: 'draft' | 'creating' | 'created' | 'sending' | 'done'
  settings: { country: string, activityText: string }
  rows: ImportRow[]
  groups: ImportGroup[]
  messages: ImportMessage[]
  job: { kind: string | null, running: boolean, paused: string | null }
  customers: Record<string, { customerId: string, name: string, city: string, phone: string }>
  priceOptions: Record<string, { category: string, price: number }[]>
  splitKeys?: string[]
};

export type ImportSummary = {
  _id: string
  createdAt: string
  createdBy: string
  fileName: string
  status: ImportBatch['status']
  settings: ImportBatch['settings']
  job: ImportBatch['job']
  counts: { groups: number, packages: number, created: number, errors: number, messages: number, sent: number, failed: number }
};
