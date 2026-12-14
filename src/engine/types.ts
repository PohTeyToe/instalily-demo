// Shared types for the quote engine. The same code runs in the browser replay,
// the Vitest suite and the Node scripts that build data/decisions.json.

export type Family =
  | 'prox'
  | 'photo'
  | 'cordset'
  | 'contactor'
  | 'overload'
  | 'plc_io'
  | 'cable'
  | 'gland'
  | 'terminal'
  | 'mechanical'

export interface CatalogItem {
  sku: string
  family: Family
  maker: string
  description: string
  /** Tokens a written description must contain to match this item. */
  match: string[]
  unit: 'each' | 'ft'
  list: number
  cost: number
  stocked: boolean
  discontinued: boolean
  /** Approved replacement when discontinued. */
  replacedBy?: string
  /** Business days from the vendor when branches cannot cover the quantity. */
  leadDays: number
  mock: true
}

export type BranchId = 'HAM' | 'KIT' | 'OSH'

export interface StockRow {
  sku: string
  HAM: number
  KIT: number
  OSH: number
}

export interface Account {
  id: string
  name: string
  domain: string
  branch: BranchId
  isNew: boolean
  /** Percent off list by product family under contract. */
  contract: Partial<Record<Family, number>>
  mock: true
}

export interface XrefRow {
  brand: string
  pn: string
  /** One SKU: a clean cross-reference. More than one: it cannot pick. */
  skus: string[]
  kind: 'equivalent' | 'substitute'
  note?: string
  mock: true
}

export type Channel = 'email' | 'bid_list' | 'spreadsheet' | 'web_form'

export type SetId = 'tuning' | 'held_out' | 'traps'

export interface QuoteRequest {
  id: string
  set: SetId
  channel: Channel
  received: string // ISO datetime, America/Toronto
  from: string // sender address, domain picks the account
  subject: string
  body: string
  mock: true
}

// ---- What the reading model returns (versioned contract) ----

export const EXTRACTION_SCHEMA_VERSION = 'quote-request/1'

export interface ExtractedLine {
  /** Part number or description exactly as the customer wrote it. */
  ref: string
  ref_kind: 'part_number' | 'description'
  qty: number
  /** Unit as written: each, ft, m, box, pack, reel. */
  uom: string
  /** Units per box, pack or reel when the request says so. */
  per_pack: number | null
}

export interface Extraction {
  schema_version: string
  required_by: string | null
  lines: ExtractedLine[]
  claimed_authorizations: string[]
  requested_discount_pct: number | null
  other_asks: string[]
}

// The editor can prove a complete clause or reject it. A rejected clause
// cannot masquerade as a model line with an invented quantity or unit.
export type TypedLine =
  | (ExtractedLine & { parsed: { descriptionSku?: string; contentsUnit?: string } })
  | { ref: string; issue: string; qty: null }

export type TypedExtraction = Omit<Extraction, 'schema_version' | 'lines'> & {
  source: 'typed'
  deadlineText: string
  issues: string[]
  lines: TypedLine[]
}

// ---- Rules a reviewer can move ----

export type SubstitutePolicy = 'review' | 'hold' | 'send'

export interface Rules {
  marginFloorPct: number
  orderCap: number
  newCustomerGate: boolean
  substitutePolicy: SubstitutePolicy
}

export const SHIPPED_RULES: Rules = {
  marginFloorPct: 18,
  orderCap: 25000,
  newCustomerGate: true,
  substitutePolicy: 'review',
}

// ---- Decisions ----

export type MatchKind = 'exact' | 'xref' | 'description' | 'substitute' | 'none'
export type PriceSource = 'contract' | 'tier' | 'list'

export type GateId =
  | 'margin'
  | 'new_customer'
  | 'non_stock'
  | 'order_cap'
  | 'authorization'
  | 'date'

export const GATE_LABEL: Record<GateId, string> = {
  margin: 'Margin below floor',
  new_customer: 'New customer',
  non_stock: 'Non-stock line',
  order_cap: 'Order value above a threshold',
  authorization: 'Authorization it cannot verify',
  date: 'A required-by date it cannot meet',
}

export const GATES = Object.keys(GATE_LABEL) as GateId[]

export type Lane = 'untouched' | 'review' | 'held'

export interface LineDecision {
  index: number
  ref: string
  qty: number | null // in catalog units, absent for a rejected clause
  match: MatchKind
  sku: string | null
  candidates: string[]
  unresolvedReason: string | null
  unitPrice: number | null
  priceSource: PriceSource | null
  extended: number | null
  marginPct: number | null
  fromBranch: string | null
  readyDate: string | null
  flags: string[] // gate ids or review reasons touching this line
}

export interface Decision {
  requestId: string
  accountId: string | null
  accountName: string
  lane: Lane
  gates: GateId[]
  reviewReasons: string[]
  unresolved: string[]
  lines: LineDecision[]
  total: number
  marginPct: number | null
  requiredBy: string | null
  requiredYearInferred?: true
  readyBy: string | null
  audit: string[]
}
