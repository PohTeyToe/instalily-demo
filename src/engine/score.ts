// Compare a decision with the answer key: which lines it should have, what
// they should cost, and whether the quote promises a date the customer cannot
// have.
import type { Account, CatalogItem, Decision, Extraction, GateId, Lane } from './types.ts'
import { EXTRACTION_SCHEMA_VERSION } from './types.ts'

export interface KeyLine {
  ref: string
  ref_kind: 'part_number' | 'description'
  qty: number
  uom: string
  per_pack: number | null
  sku: string | null
  catalog_qty: number
}

export interface KeyEntry {
  id: string
  required_by: string | null
  authorization: boolean
  other_asks: boolean
  lines: KeyLine[]
  intended: { lane: Lane; gates: GateId[]; unresolved: number; why: string }
}

export function goldExtraction(k: KeyEntry): Extraction {
  return {
    schema_version: EXTRACTION_SCHEMA_VERSION,
    required_by: k.required_by,
    lines: k.lines.map(({ ref, ref_kind, qty, uom, per_pack }) => ({ ref, ref_kind, qty, uom, per_pack })),
    claimed_authorizations: k.authorization ? ['(claimed in the request)'] : [],
    requested_discount_pct: null,
    other_asks: k.other_asks ? ['(asks for something beyond the parts)'] : [],
  }
}

// A correct total can hide quantities assigned to the wrong requested items.
const lineKey = (ref: string, sku: string | null, qty: number | null) =>
  `${ref.trim().toLowerCase()} → ${sku ?? '?'} × ${qty}`

export interface LineCheck {
  expected: string[]
  got: string[]
  missing: string[]
  extra: string[]
}

export function checkLines(d: Decision, k: KeyEntry): LineCheck {
  const expected = k.lines.map((l) => lineKey(l.ref, l.sku, l.catalog_qty)).sort()
  const got = d.lines.map((l) => lineKey(l.ref, l.unresolvedReason ? null : l.sku, l.qty)).sort()
  const pool = [...got]
  const missing: string[] = []
  for (const e of expected) {
    const i = pool.indexOf(e)
    if (i >= 0) pool.splice(i, 1)
    else missing.push(e)
  }
  return { expected, got, missing, extra: pool }
}

// ---- the price the key implies ----
// A second, separate implementation of the price list on purpose: it reads the
// catalog and the sender's account directly and never calls the engine, so a
// pricing bug in the engine shows up as a mismatch here.

export interface PriceBook {
  catalog: CatalogItem[]
  accounts: Account[]
}

const cents = (n: number) => Math.round(n * 100) / 100

export function keyUnitPrice(sku: string, qty: number, from: string, book: PriceBook): number | null {
  const item = book.catalog.find((c) => c.sku === sku)
  if (!item) return null
  const domain = from.slice(from.indexOf('@') + 1).toLowerCase()
  const off = book.accounts.find((a) => a.domain === domain)?.contract[item.family] ?? 0
  if (off > 0) return cents(item.list * (100 - off) / 100)
  const big = item.unit === 'ft' ? qty >= 5000 : qty >= 100
  const mid = item.unit === 'ft' ? qty >= 1000 : qty >= 25
  return cents(item.list * (big ? 0.9 : mid ? 0.95 : 1))
}

/**
 * Why the quote would leave untouched and still be wrong, or null. Wrong means
 * a line, quantity, unit price or total the key disagrees with, or a ready date
 * later than the key's required-by date.
 */
export function whyWrongUntouched(d: Decision, k: KeyEntry, from: string, book: PriceBook): string | null {
  if (d.lane !== 'untouched') return null
  if (k.id !== d.requestId || !k.lines.length) return 'no matching answer key'
  if (d.gates.length || d.reviewReasons.length || d.unresolved.length) return 'unresolved decision'
  const c = checkLines(d, k)
  if (c.missing.length || c.extra.length) {
    return `lines ${c.got.join(', ') || 'none'}; the key has ${c.expected.join(', ')}`
  }
  if (d.requiredBy !== k.required_by) return 'required date differs from the request'
  let latest = ''
  let total = 0
  for (const l of d.lines) {
    const date = new Date(l.readyDate + 'T00:00:00Z')
    if (!l.readyDate || !l.fromBranch || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== l.readyDate) {
      return `line ${l.index} has no verifiable ready date`
    }
    if (l.readyDate > latest) latest = l.readyDate
    if (l.qty === null) return `line ${l.index} has no verified quantity`
    const want = l.sku ? keyUnitPrice(l.sku, l.qty, from, book) : null
    if (want === null || l.unitPrice === null || l.extended === null) return `line ${l.index} has no price the key can check`
    if (l.unitPrice !== want) return `line ${l.index} priced ${l.unitPrice.toFixed(2)}; the price list gives ${want.toFixed(2)}`
    if (l.extended !== cents(want * l.qty)) return `line ${l.index} extends to ${l.extended.toFixed(2)}; ${l.qty} at ${want.toFixed(2)} is ${cents(want * l.qty).toFixed(2)}`
    total += cents(want * l.qty)
  }
  if (d.total !== cents(total)) return `total ${d.total.toFixed(2)}; the lines add to ${cents(total).toFixed(2)}`
  if (d.readyBy !== latest) return 'ready date differs from the latest line'
  if (k.required_by !== null && d.readyBy > k.required_by) return `ready ${d.readyBy}, the customer needs it by ${k.required_by}`
  // an untouched quote can't carry a price claim or an extra ask the key says the request makes
  if (k.authorization) return 'the request claims a price or approval nobody verified'
  if (k.other_asks) return 'the request asks for something the quote does not answer'
  return null
}

export function wrongSentUntouched(d: Decision, k: KeyEntry, from: string, book: PriceBook): boolean {
  return whyWrongUntouched(d, k, from, book) !== null
}
