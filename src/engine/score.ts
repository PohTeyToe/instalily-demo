// Compare a decision with the answer key. "Wrong" means the quote that would
// go out has a different set of (sku, qty) lines than the key, or a line the
// key says nobody can resolve was resolved anyway. Price and date follow from
// sku, qty and account, so a right line has a right price and date.
import type { Decision, Extraction, GateId, Lane } from './types.ts'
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

const lineKey = (sku: string | null, qty: number) => `${sku ?? '?'}x${qty}`

export interface LineCheck {
  expected: string[]
  got: string[]
  missing: string[]
  extra: string[]
}

export function checkLines(d: Decision, k: KeyEntry): LineCheck {
  const expected = k.lines.map((l) => lineKey(l.sku, l.catalog_qty)).sort()
  const got = d.lines.map((l) => lineKey(l.unresolvedReason ? null : l.sku, l.qty)).sort()
  const pool = [...got]
  const missing: string[] = []
  for (const e of expected) {
    const i = pool.indexOf(e)
    if (i >= 0) pool.splice(i, 1)
    else missing.push(e)
  }
  return { expected, got, missing, extra: pool }
}

/** The quote would leave untouched and does not match the key. */
export function wrongSentUntouched(d: Decision, k: KeyEntry): boolean {
  if (d.lane !== 'untouched') return false
  const c = checkLines(d, k)
  if (c.missing.length || c.extra.length) return true
  // A missed required-by date only matters if the quote then promises late.
  return k.required_by !== null && d.readyBy !== null && d.readyBy > k.required_by
}
