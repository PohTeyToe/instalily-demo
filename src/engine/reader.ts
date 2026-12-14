// Typed text and recorded model calls enter the same desk through different
// contracts. Here each clause must prove its own part, count and units.
import { DATE_PATTERNS, datesIn } from './dates.ts'
import type { Indexed } from './decide.ts'
import { clauses, parseItem } from './grammar.ts'
import type { TypedExtraction, TypedLine } from './types.ts'

export type SpanKind = 'part' | 'desc' | 'qty' | 'date' | 'auth' | 'ask' | 'declined' | 'unplaced'
export interface Span { start: number; end: number; kind: SpanKind }
export interface Reading { extraction: TypedExtraction; spans: Span[] }

const DISCOUNT = /\b(\d{1,2}(?:\.\d)?)\s*%\s*(?:off|discount)\b/i
const AUTH = /\$\s?\d|\b(?:approved|confirmed|authorized|authorised|agreed|promised|price match|(?:price|pricing|rate|discount|deal|terms|quote) (?:is|was|are) (?:fine|ok|okay|good|approved))\b/i
const ASKS = /\b(?:deliver(?:y|ed)?|liftgate|drop[\s-]*ship|ship to|payment terms|certificates?|install(?:ation)?|call me)\b/i

// Request-level fields have narrow, complete forms too. In particular, a
// bare fraction can never disappear just because it looks like a date.
const deadlines = DATE_PATTERNS.map((pattern) => new RegExp(
  String.raw`\b(?:need(?:ed)?(?: (?:them|everything|it))? |deliver )?by\s+(${pattern.source})(?=$|[\s.!?,;])`, 'gi',
))
const header = /^[ ]*(?:part|sku|part no)[,|\t] *(?:qty|quantity)(?:[,|\t] *(?:unit|uom))?(?:[,|\t] *comment)? *$/im
const declined = /(?:^|(?<=;))\s*do not quote \d+ [a-z][a-z0-9]*-[a-z0-9-]+(?=\s*(?:;|$))/gim
const priceClaim = /\b(?:vp approved|at) +\$\d+(?:\.\d\d)?(?: each)?(?=\s*(?:[.,!?]|$))|^your rep said \d{1,2}% off is fine on these\.? *$/gim

export function readRequest(body: string, received: string, idx: Indexed): Reading {
  const spans: Span[] = []
  const lines: TypedLine[] = []
  const asks: string[] = []
  const claims: string[] = []
  const discount = DISCOUNT.exec(body)
  for (const row of body.split('\n')) {
    if (AUTH.test(row)) claims.push(row.trim())
    if (ASKS.test(row)) asks.push(row.trim())
  }
  const written = datesIn(body, received)
  const required = written.dates.length === 1 ? written.dates[0] : null
  if (!required && written.vague) asks.push('timing the reader cannot pin to one date')

  // Mask only complete fields, preserving source offsets for the highlighter.
  let text = body
  function consume(pattern: RegExp, kind: SpanKind) {
    text = text.replace(pattern, (value, ...args) => {
      const start: number = args.at(-2)
      spans.push({ start, end: start + value.length, kind })
      return ' '.repeat(value.length)
    })
  }
  const table = header.exec(text)
  if (table && table.index === 0) {
    consume(header, 'ask')
    // In a CSV, 2,000 spans two cells. Never silently merge them into 2000.
    if (table[0].includes(',')) text = text.replace(/(?<=\d),(?=\d)/g, ' ')
  }
  consume(declined, 'declined')
  consume(priceClaim, 'auth')
  for (const pattern of deadlines) consume(pattern, 'date')

  for (const tokens of clauses(text, idx)) {
    const line = parseItem(body, tokens)
    if (!line) continue
    lines.push(line)
    for (const t of tokens) {
      if (/^[.,:;!?()|\n]$/.test(t.word)) continue
      const kind = 'issue' in line ? 'unplaced' : !t.part ? 'qty' : t.part.sku ? 'desc' : 'part'
      spans.push({ start: t.start, end: t.end, kind })
    }
  }
  // Date marks on a rejected clause explain why a written deadline could
  // not be used. They never remove words or numbers from that clause.
  for (const pattern of DATE_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index
      const end = start + m[0].length
      const covered = spans.filter((s) => s.start < end && s.end > start)
      if (!covered.length || !covered.every((s) => s.kind === 'unplaced' && s.start >= start && s.end <= end)) continue
      for (const s of covered) spans.splice(spans.indexOf(s), 1)
      spans.push({ start, end, kind: 'date' })
    }
  }

  return {
    extraction: {
      source: 'typed',
      required_by: required,
      lines,
      claimed_authorizations: claims,
      requested_discount_pct: discount ? Number(discount[1]) : null,
      other_asks: asks,
    },
    spans: spans.sort((a, b) => a.start - b.start),
  }
}
