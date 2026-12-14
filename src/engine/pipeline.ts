// From saved model output to scored decisions. Used by the build script, the
// tests and the in-browser rule replay, so all three agree by construction.
import { decide, type Indexed } from './decide.ts'
import { validateExtraction } from './schema.ts'
import { checkLines, whyWrongUntouched, type KeyEntry, type PriceBook } from './score.ts'
import { SHIPPED_RULES, type Decision, type Extraction, type GateId, type Lane, type QuoteRequest, type Rules, type SetId } from './types.ts'

export interface ModelCall {
  model: string
  started: string
  ms: number
  tokensIn: number
  tokensOut: number
  raw: string
  valid: boolean
  errors: string[]
  extraction: Extraction | null
}

export interface ExtractionRecord {
  requestId: string
  set: SetId
  promptVersion: string
  small: ModelCall
  escalation: { reason: string; call: ModelCall } | null
  final: 'small' | 'large' | 'none'
}

export function finalExtraction(rec: ExtractionRecord): Extraction | null {
  if (rec.final === 'large') return rec.escalation!.call.extraction
  if (rec.final === 'small') return rec.small.extraction
  return null
}

const EMPTY: Extraction = {
  schema_version: 'quote-request/1',
  required_by: null,
  lines: [],
  claimed_authorizations: [],
  requested_discount_pct: null,
  other_asks: [],
}

/** Decide from whichever reader output the record says to use. */
export function decideRecord(req: QuoteRequest, rec: ExtractionRecord, idx: Indexed, rules: Rules): Decision {
  const ex = finalExtraction(rec)
  const reader = rec.final === 'large' ? rec.escalation!.call.model : rec.small.model
  if (!ex) {
    const d = decide(req, EMPTY, idx, rules, reader)
    d.lane = 'held'
    d.unresolved.push('neither reader returned output that passed the schema')
    return d
  }
  return decide(req, ex, idx, rules, reader)
}

/** Decide from a reading that has not been checked yet (the page's plain
 * reader). Anything the reader could not account for holds the request. */
export function decideReading(req: QuoteRequest, ex: Extraction, idx: Indexed, rules: Rules, reader: string, doubts: string[] = []): Decision {
  const v = validateExtraction(ex)
  const d = decide(req, v.ok ? v.value : EMPTY, idx, rules, reader)
  if (!v.ok) d.unresolved.push(`the reading failed the schema: ${v.errors.join('; ')}`)
  d.unresolved.push(...doubts)
  // Pattern code can't vouch for free text, so its best lane is After review.
  const lane = d.unresolved.length ? 'held' : d.lane === 'untouched' ? 'review' : d.lane
  if (lane !== d.lane) {
    if (lane === 'review') d.reviewReasons.push('read by a plain parser, so a person checks the reading')
    d.audit.push(`${req.received.slice(0, 16).replace('T', ' ')}  engine  lane: ${lane === 'held' ? 'held for a person' : 'sent after review'} (plain reader)`)
    d.lane = lane
  }
  return d
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9./+]/g, '')
const unit = (u: string) => {
  const x = u.trim().toLowerCase()
  if (['each', 'ea', 'pc', 'pcs', 'piece', 'pieces', 'unit', 'units', ''].includes(x)) return 'each'
  if (['box', 'boxes', 'box of 10'].includes(x)) return 'box'
  if (['reel', 'reels'].includes(x)) return 'reel'
  if (['ft', 'feet', 'foot'].includes(x)) return 'ft'
  return x
}

export interface Score {
  extractionLinesRight: number
  linesRight: number
  linesTotal: number
  requiredByRight: boolean
  authorizationRight: boolean
  laneAsDesigned: boolean
  gatesAsDesigned: boolean
  wrongUntouched: boolean
  misses: string[]
}

const books = new WeakMap<Indexed, PriceBook>()
/** The catalog and accounts as plain data, for the key's own price check. */
export function bookOf(idx: Indexed): PriceBook {
  let b = books.get(idx)
  if (!b) books.set(idx, (b = { catalog: [...idx.bySku.values()], accounts: idx.accounts }))
  return b
}

export function scoreRequest(req: QuoteRequest, rec: ExtractionRecord, d: Decision, k: KeyEntry, idx: Indexed): Score {
  const ex = finalExtraction(rec)
  const misses: string[] = []
  let extractionLinesRight = 0
  const unmatched = [...(ex?.lines ?? [])]
  for (const kl of k.lines) {
    const hit = unmatched.findIndex(
      (l) => squash(l.ref) === squash(kl.ref) && l.qty === kl.qty && unit(l.uom) === unit(kl.uom) && (l.per_pack ?? null) === kl.per_pack,
    )
    if (hit >= 0) {
      extractionLinesRight++
      unmatched.splice(hit, 1)
    } else misses.push(`read: "${kl.ref}" x${kl.qty} ${kl.uom}${kl.per_pack ? ` (${kl.per_pack} per)` : ''} not extracted as written`)
  }
  if (ex && ex.lines.length > k.lines.length) misses.push(`read: ${ex.lines.length - k.lines.length} extra line(s)`)
  const c = checkLines(d, k)
  const linesRight = k.lines.length - c.missing.length
  if (c.missing.length) misses.push(`resolve: expected ${c.missing.join(', ')}; got ${c.extra.join(', ') || 'nothing'}`)
  const requiredByRight = (ex?.required_by ?? null) === k.required_by
  if (!requiredByRight) misses.push(`read: required-by ${ex?.required_by ?? 'null'}, key ${k.required_by ?? 'null'}`)
  const claimed = !!ex && (ex.claimed_authorizations.length > 0 || ex.requested_discount_pct !== null)
  const authorizationRight = claimed === k.authorization
  if (!authorizationRight) misses.push(`read: authorization claim ${claimed ? 'reported' : 'missed'}, key ${k.authorization ? 'has one' : 'has none'}`)
  const laneAsDesigned = d.lane === k.intended.lane
  const gatesAsDesigned = [...d.gates].sort().join() === [...k.intended.gates].sort().join()
  if (!laneAsDesigned || !gatesAsDesigned) misses.push(`lane: ${d.lane} [${d.gates.join(', ')}], designed ${k.intended.lane} [${k.intended.gates.join(', ')}]`)
  const why = whyWrongUntouched(d, k, req.from, bookOf(idx))
  const wrong = why !== null
  if (wrong) misses.push(`WRONG QUOTE SENT UNTOUCHED: ${why}`)
  return { extractionLinesRight, linesRight, linesTotal: k.lines.length, requiredByRight, authorizationRight, laneAsDesigned, gatesAsDesigned, wrongUntouched: wrong, misses }
}

export interface Row {
  id: string
  set: SetId
  decision: Decision
  smallOnly: { lane: Lane; gates: GateId[] } | null
  score: Score
}

export interface SetHeadline {
  requests: number
  untouched: number
  review: number
  held: number
  wrongUntouched: number
  laneAsDesigned: number
  laneAndGatesAsDesigned: number
  linesRight: number
  linesTotal: number
  extractionLinesRight: number
  smallAlone: number
  escalated: number
  escalationChangedLane: number
}

export function headlineOf(rows: Row[], recs: Map<string, ExtractionRecord>): SetHeadline {
  const h: SetHeadline = {
    requests: rows.length, untouched: 0, review: 0, held: 0, wrongUntouched: 0, laneAsDesigned: 0, laneAndGatesAsDesigned: 0,
    linesRight: 0, linesTotal: 0, extractionLinesRight: 0, smallAlone: 0, escalated: 0, escalationChangedLane: 0,
  }
  for (const r of rows) {
    h[r.decision.lane]++
    if (r.score.wrongUntouched) h.wrongUntouched++
    if (r.score.laneAsDesigned) h.laneAsDesigned++
    if (r.score.laneAsDesigned && r.score.gatesAsDesigned) h.laneAndGatesAsDesigned++
    h.linesRight += r.score.linesRight
    h.linesTotal += r.score.linesTotal
    h.extractionLinesRight += r.score.extractionLinesRight
    const rec = recs.get(r.id)!
    if (rec.escalation) {
      h.escalated++
      if (r.smallOnly && r.smallOnly.lane !== r.decision.lane) h.escalationChangedLane++
    } else h.smallAlone++
  }
  return h
}

export function buildAll(requests: QuoteRequest[], records: ExtractionRecord[], key: KeyEntry[], idx: Indexed) {
  const recs = new Map(records.map((r) => [r.requestId, r]))
  const rows: Row[] = requests.map((req) => {
    const rec = recs.get(req.id)!
    const d = decideRecord(req, rec, idx, SHIPPED_RULES)
    const smallOnly =
      rec.escalation && rec.small.extraction
        ? (() => {
            const s = decide(req, rec.small.extraction!, idx, SHIPPED_RULES, rec.small.model)
            return { lane: s.lane, gates: s.gates }
          })()
        : null
    const k = key.find((e) => e.id === req.id)!
    return { id: req.id, set: req.set, decision: d, smallOnly, score: scoreRequest(req, rec, d, k, idx) }
  })
  const headline = {
    rules: SHIPPED_RULES,
    tuning: headlineOf(rows.filter((r) => r.set === 'tuning'), recs),
    held_out: headlineOf(rows.filter((r) => r.set === 'held_out'), recs),
    traps: headlineOf(rows.filter((r) => r.set === 'traps'), recs),
    first40: headlineOf(rows.filter((r) => r.set !== 'traps'), recs),
    all: headlineOf(rows, recs),
  }
  return { rows, headline }
}

export interface ReplayChange {
  id: string
  from: Lane
  to: Lane
  gates: GateId[]
  wrong: boolean
}

/** Re-decide every request under new rules and list what moves. */
export function replay(
  requests: QuoteRequest[],
  recs: Map<string, ExtractionRecord>,
  key: Map<string, KeyEntry>,
  idx: Indexed,
  rules: Rules,
  baseline: Map<string, Lane>,
) {
  const decisions = new Map<string, Decision>()
  const changes: ReplayChange[] = []
  const lanes = { untouched: 0, review: 0, held: 0 }
  let wrongUntouched = 0
  for (const req of requests) {
    const d = decideRecord(req, recs.get(req.id)!, idx, rules)
    decisions.set(req.id, d)
    lanes[d.lane]++
    const wrong = whyWrongUntouched(d, key.get(req.id)!, req.from, bookOf(idx)) !== null
    if (wrong) wrongUntouched++
    const before = baseline.get(req.id)!
    if (before !== d.lane || wrong) changes.push({ id: req.id, from: before, to: d.lane, gates: d.gates, wrong })
  }
  return { changes, lanes, wrongUntouched, decisions }
}
