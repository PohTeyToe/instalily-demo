// The editor may price only a complete request. Field tokens keep their
// ranges in the original text, and a rejected field blocks every item.
import { DATE_PATTERNS, datesIn } from './dates.ts'
import { MEASURE, PACKS, unitWord } from './units.ts'
import type { Indexed } from './decide.ts'
import { isQuestion, items, namesProduct, parseItem, type Token } from './grammar.ts'
import type { TypedExtraction, TypedLine } from './types.ts'

export type SpanKind = 'part' | 'desc' | 'qty' | 'date' | 'auth' | 'ask' | 'declined' | 'unplaced' | 'courtesy'
export interface Span { start: number; end: number; kind: SpanKind }
export interface Reading { extraction: TypedExtraction; spans: Span[] }

const DISCOUNT = /\b(\d{1,2}(?:\.\d)?)\s*%\s*(?:off|discount)\b/i
const AUTH = /\$\s?\d|\b(?:approved|confirmed|authorized|authorised|agreed|promised|price match|(?:price|pricing|rate|discount|deal|terms|quote) (?:is|was|are) (?:fine|ok|okay|good|approved))\b/i
const header = /^ *(?:part|sku|part no), *(?:qty|quantity)(?:, *(?:unit|uom))?(?:, *comment)? *(?=\r?\n)/i
const declined = /(?:^|(?<=;)) *do not quote \d+ [a-z][a-z0-9]*-[a-z0-9-]+ *(?:;|$)/gim
const priceClaim = /(?:, *)?\b(?:vp approved|at) +\$\d+(?:\.\d\d)?(?: each)?(?=\s*(?:[.,!?]|$))|^your rep said \d{1,2}% off is fine on these\.? *$/gim
// Only an email ending can sign off. The comma introduces a single
// capitalized given name, not another arbitrary line of text.
const signoff = /(?:, *)?\b(?:thanks|thank you|many thanks|regards|kind regards|best regards|cheers)(?:,\s*([\p{L}]+))?[.,!]?\s*$/iu
const reservedName = /^(?:cancel|cancelled|scratch|remove|drop|not|no|without|except|instead|actually|only|just|maybe|about|around|or|either|hold|stop|ignore|change|correction|revise|omit|return|urgent|later|tomorrow|today|double|dozen|pair|half|couple|crates?|cartons?|pallets?|skids?|bundles?|belts?|bearings?)$/i
const measure = new RegExp(`^${MEASURE}$`, 'i')
function closing(body: string) {
  const match = signoff.exec(body)
  if (!match) return
  const name = match[1]
  if (name && (!/^\p{Lu}\p{Ll}{1,30}$/u.test(name) || reservedName.test(name) ||
    measure.test(name) || PACKS.has(unitWord(name)) || unitWord(name) === 'each')) return
  return match
}

const deadlines = DATE_PATTERNS.map((pattern) => new RegExp(
  String.raw`\b(?:need(?:ed)?(?: (?:them|everything|it))? |deliver )?by:? +(?:${pattern.source})(?=$|[\s.!?,;])`, 'gi',
))

export function readRequest(body: string, received: string, idx: Indexed): Reading {
  const spans: Span[] = []
  const fields = new Map<number, Token>()
  const issues: string[] = []
  const lines: TypedLine[] = []
  const asks: string[] = []
  const claims = body.split('\n').filter((row) => AUTH.test(row)).map((row) => row.trim())
  const discount = DISCOUNT.exec(body)
  const dates: string[] = []
  function field(m: RegExpMatchArray, kind: SpanKind) {
    const start = m.index! + m[0].search(/\S/)
    const end = m.index! + m[0].trimEnd().length
    if (spans.some((s) => start < s.end && end > s.start)) return
    fields.set(start, { start, end, word: kind === 'date' ? 'D' : kind })
    spans.push({ start, end, kind })
    if (kind === 'date') {
      const written = datesIn(m[0], received)
      if (!written.dates.length && !written.vague) issues.push(`Invalid deadline “${m[0]}”. Give a real calendar date.`)
      dates.push(m[0])
    } else if (kind === 'declined' || kind === 'auth') issues.push(`I couldn’t place “${m[0].trim()}”.`)
  }
  const end = closing(body)
  if (end) field(end, 'courtesy')
  const table = header.exec(body)
  if (table) field(table, 'ask')
  for (const m of body.matchAll(declined)) field(m, 'declined')
  for (const m of body.matchAll(priceClaim)) field(m, 'auth')
  // Numeric fractions are dates only after a deadline label or weekday.
  for (const pattern of [...deadlines, /\b(?:for delivery|deliver|by) next week\b/gi, /\b\d{4}-\d{2}-\d{2}\b/g, /(?<=\b(?:mon|tues?|wed|thu|fri|sat|sun) )\d{1,2}\/\d{1,2}\b/gi]) {
    for (const m of body.matchAll(pattern)) field(m, 'date')
  }
  const deadlineText = dates.join('\n')
  const written = datesIn(deadlineText, received)
  const required = written.dates.length === 1 ? written.dates[0] : null
  if (dates.length > 1) issues.push(`Give one deadline. I found “${dates.join('” and “')}”.`)
  if (written.vague) asks.push(/next week/i.test(deadlineText)
    ? 'Which day next week should it arrive?'
    : `Please give an exact date for “${deadlineText}”.`)

  const groups = items(body, idx, fields, !!table)
  const asking = groups.some(isQuestion)
  for (const tokens of groups) {
    const line = parseItem(body, tokens, asking && tokens === groups.at(-1), !!table, idx)
    if (groups.length === 1 && !namesProduct(tokens) && !/\d/.test(body)) {
      issues.push(`I couldn’t place “${body.trim()}”.`)
    } else lines.push(line)
    for (const t of tokens) {
      if (fields.has(t.start)) continue
      const kind = 'issue' in line ? 'unplaced' : !t.part ? 'qty' : t.part.sku ? 'desc' : 'part'
      spans.push({ start: t.start, end: t.end, kind })
    }
  }
  return {
    extraction: {
      source: 'typed',
      issues,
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
