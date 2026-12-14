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
  consume(/(?<=\b(?:mon|tues?|wed|thu|fri|sat|sun) )\d{1,2}\/\d{1,2}\b/gi, 'date')
  const deadlineText = spans.filter((s) => s.kind === 'date').map((s) => body.slice(s.start, s.end)).join('\n')
  const written = datesIn(deadlineText, received)
  const required = written.dates.length === 1 ? written.dates[0] : null
  if (!required && written.vague) asks.push('timing the reader cannot pin to one date')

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
  return {
    extraction: {
      source: 'typed',
      deadlineText,
      required_by: required,
      lines,
      claimed_authorizations: claims,
      requested_discount_pct: discount ? Number(discount[1]) : null,
      other_asks: asks,
    },
    spans: spans.sort((a, b) => a.start - b.start),
  }
}
