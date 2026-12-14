// A plain reader for text a visitor pastes into the page. It fills the same
// quote-request/1 contract the models filled for the 48 saved requests, so the
// engine and its checks run unchanged on it. It is pattern code, not a model:
// it reads part numbers, quantities, units, dates, discounts, authorizations
// and other asks, and marks where in the text each one came from.
import { DATE_PATTERNS, datesIn } from './dates.ts'
import { MEASURE, PACKS, packSize, unitWord } from './units.ts'
import type { Indexed } from './decide.ts'
import { canonicalTokens, normalizePn } from './normalize.ts'
import { EXTRACTION_SCHEMA_VERSION, type ExtractedLine, type Extraction } from './types.ts'

export type SpanKind = 'part' | 'desc' | 'qty' | 'date' | 'auth' | 'ask' | 'declined' | 'unplaced'

export interface Span {
  start: number
  end: number
  kind: SpanKind
}

export interface Reading {
  extraction: Extraction
  spans: Span[]
  /** Text the reader could not account for. Any doubt holds the request for a person. */
  doubts: string[]
}

/** Item words a description line must contain, the first token of a catalog `match` list. */
const HEADS = new Set(['prox', 'photo', 'reflector', 'cordset', 'contactor', 'aux', 'overload', 'io', 'cable', 'gland', 'locknut', 'terminal', 'endcover', 'dinrail', 'thhn', 'bearing', 'vbelt', 'fitting', 'bracket'])

const PN = /\b[A-Z][A-Z0-9]{0,5}(?:-[A-Z0-9]{1,12}){1,5}(?![\w-])/gi
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, dozen: 12 }
const UNIT = String.raw`((?:ea|each|pcs?|pieces?|units?|box(?:es)?|packs?|reels?|spools?|rolls?|bags?|cases?)\b|${MEASURE})`
const BEFORE_PART = /^\s*([a-z]+)\s+(?:of\s+)?(?=[a-z][a-z0-9]*-[a-z0-9-]*\d)/i
const LEAD_QTY = new RegExp(String.raw`(?<![\w.\-/,$])(\d{1,3}(?:,\d{3})+|\d{1,6}|two dozen|a dozen|${Object.keys(WORD_NUM).join('|')})\s*(?:x|×|\*)?\s*(?:${UNIT})?`, 'gi')
const QTY_LABEL = new RegExp(String.raw`\b(?:qty|quantity)(?:\s*\d(?=\s*:))?\s*[:=]?\s*(\d{1,6})\b(?:\s*${UNIT})?`, 'i')
const UNIT_AFTER = new RegExp(String.raw`^\s*\(\s*(${MEASURE})\s*\)`, 'i')
const TRAIL_QTY = /(?:\bx|×|\bqty\s*:?)\s*(\d{1,6})\b/i
const DISCOUNT = /(\d{1,2}(?:\.\d)?)\s*%\s*(?:off|discount)|discount\s+of\s+(\d{1,2}(?:\.\d)?)\s*%/i
// a dollar figure written by the customer is a price claim
const AUTH = /\$\s?\d|\b(approved|confirmed|quoted (?:us|me)|authori[sz]ed|agreed|okayed|ok'd|signed off|promised|said (?:we|i) (?:could|can) (?:get|have)|price match|match (?:the|their|this) price|per (?:our|the) (?:agreement|contract|deal|call|conversation)|(?:price|pricing|rate|discount|deal|terms|quote)\b[^.!?]{0,30}\b(?:is|was|are) (?:fine|ok|okay|good|approved))\b/i
// a request that changes itself ("scratch the prox", "make that 30"): a person reads which version stands
const CHANGE = /\b(?:scratch|scrap|cancel(?:led|ed)?|never\s?mind|nvm|disregard|ignore (?:the|my|that)|forget (?:the|about|that)|make (?:it|that)|change (?:it|that|to)|actually|instead|correction|i meant|typo)\b/gi
// a weekday the date reader does not take ("wed", "next tues")
const SHORT_DAY = /\b(?:next\s+|this\s+)?(?:mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)\b\.?/gi
const ASK = /\b(deliver(?:y|ed)?|liftgate|tail\s*gate|drop[\s-]*ship|ship (?:to|it)|net\s*\d{2}|payment terms|certs?|certificates?|datasheets?|spec sheets?|samples?|install(?:ation)?|call me|on[\s-]*site)\b/i

const toQty = (s: string) => (/^[\d,]+$/.test(s) ? Number(s.replace(/,/g, '')) : s.toLowerCase().includes('dozen') ? (s.toLowerCase().startsWith('two') ? 24 : 12) : (WORD_NUM[s.toLowerCase()] ?? NaN))

interface Found {
  qty: number
  uom: string
  start: number
  end: number
  /** Another number on the line could be the quantity just as well. */
  unclear?: boolean
}

const SEPS: [string, RegExp][] = [
  ['|', /\|/g],
  ['\t', /\t/g],
  [',', /,/g],
  ['  ', /\s{2,}/g],
]

/** A row split into cells, each with its offset in the row. */
function cellsOf(row: string, re: RegExp): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = []
  let at = 0
  for (const m of row.matchAll(re)) {
    out.push({ text: row.slice(at, m.index), start: at })
    at = m.index! + m[0].length
  }
  out.push({ text: row.slice(at), start: at })
  return out
}

function quantity(m: RegExpMatchArray, text: string): Found {
  const start = m.index!
  const end = start + m[0].trimEnd().length
  const unknown = !m[2] && BEFORE_PART.exec(text.slice(end))
  if (unknown && !/^(of|the|for|more|new|additional|extra|x)$/i.test(unknown[1])) {
    return { start, end: end + unknown[0].trimEnd().length, qty: toQty(m[1]), uom: unitWord(unknown[1]) }
  }
  return { start, end, qty: toQty(m[1]), uom: unitWord(m[2]) }
}

/** A quantity in `text` outside the ranges in `skip`, preferring one next to an "x" or a unit. */
function findQty(text: string, skip: [number, number][]): Found | null {
  const label = QTY_LABEL.exec(text)
  if (label) return quantity(label, text)
  // The contents of a reel are not another candidate for the number of reels.
  const pack = packSize(text)
  if (pack) skip = [...skip, [pack.start, pack.end]]
  const out: (Found & { score: number })[] = []
  for (const m of text.matchAll(LEAD_QTY)) {
    const s = m.index!
    const e = s + m[0].trimEnd().length
    if (skip.some(([a, b]) => s < b && e > a)) continue
    const n = toQty(m[1])
    if (!(n > 0)) continue
    const after = text.slice(e, e + 6)
    // sizes and specs, not quantities: 18 AWG, 4 conductor, 2.5 mm2, M12, 24 VDC, 9 A, 80mm, 16 point
    if (/^\s*(?:awg|ga\b|gauge|c\b|\/c|cond|conductor|mm|a\b|amp|v\b|vdc|vac|pt\b|point|pin|ch\b|channel|%|:|\/)/i.test(after)) continue
    if (/[m/.]$/i.test(text.slice(Math.max(0, s - 1), s))) continue
    if (m[2] && /^(m|ft|feet|foot)$/i.test(m[2]) && /^\s*(range|reach|sensing|cable|lead|cord|pigtail|long)\b/i.test(after)) continue
    if (!pack && !m[2] && /^\s*\d/.test(after)) continue
    if (/^[.,]\d/.test(after)) continue
    // a day of the month ("Jan 30", "30th"), not a quantity
    if (/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*$/i.test(text.slice(Math.max(0, s - 10), s)) || /^(?:st|nd|rd|th)\b/i.test(after)) continue
    if (!m[2] && /^\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(after)) continue
    const unitScore = m[2] ? 2 : /\s*(?:x|×|\*)/i.test(m[0].slice(m[1].length)) ? 2 : 0
    out.push({ ...quantity(m, text), score: unitScore })
  }
  if (!out.length) {
    const t = TRAIL_QTY.exec(text)
    if (t && !skip.some(([a, b]) => t.index < b && t.index + t[0].length > a)) return { qty: Number(t[1]), uom: 'each', start: t.index, end: t.index + t[0].length }
    return null
  }
  out.sort((a, b) => b.score - a.score || a.start - b.start)
  const best = out[0]
  const unclear = out.some((o) => o !== best && o.score === best.score && o.qty !== best.qty)
  return { qty: best.qty, uom: pack && best.uom === 'each' ? pack.kind : best.uom, start: best.start, end: best.end, unclear }
}

/** A line that names an item with a quantity ("20 M20 nylon cable glands"). */
function describesItem(row: string): boolean {
  const q = findQty(row, [])
  return !!q && !!descRef(row, q)
}

/** The longest piece of a line, left or right of the quantity, that still names an item. */
function descRef(line: string, q: Found): { ref: string; offset: number } | null {
  const pieces = [
    { text: line.slice(0, q.start), offset: 0 },
    { text: line.slice(q.end), offset: q.end },
  ]
  let best: { ref: string; offset: number } | null = null
  for (const p of pieces) {
    const lead = p.text.match(/^[\s\-*•:|,]*(?:of\s+)?/i)![0].length
    const ref = p.text.slice(lead).replace(/[\s.,;:!?|]+$/, '')
    const tokens = canonicalTokens(ref)
    if (![...tokens].some((t) => HEADS.has(t))) continue
    if (!best || ref.length > best.ref.length) best = { ref, offset: p.offset + lead }
  }
  return best
}

export function readRequest(body: string, received: string, idx: Indexed): Reading {
  const spans: Span[] = []
  const lines: ExtractedLine[] = []
  // where each line starts in the text, so lines come out in the order written
  const pos: number[] = []
  const auths: string[] = []
  const asks: string[] = []
  const doubts: string[] = []
  let offset = 0
  const rows = body.split('\n')

  // a table header row ("Item | Qty | Part No", "SKU,Description,Qty") names the columns
  let table: { sep: RegExp; qty: number; unit: number } | null = null
  // pack notes on a line with no part ("3 boxes please, 10 per box")
  const notes: { row: string; at: number; count: number | null; per: number; kind: string }[] = []
  // a pack size the reader used ("boxes of 10", "1000 ft reels") is accounted for
  const packAt = (row: string, base: number): number | null => {
    const pack = packSize(row)
    if (!pack) return null
    spans.push({ start: base + pack.start, end: base + pack.end, kind: 'qty' })
    return pack.size || null
  }
  // rows that hold a part number, for the coverage check below
  const partRows: { start: number; end: number; table: boolean }[] = []

  rows.forEach((row, ri) => {
    const base = offset
    offset += row.length + 1
    for (const [, re] of SEPS) {
      const cells = cellsOf(row.trim(), re).map((c) => c.text.trim().toLowerCase())
      if (cells.length < 2) continue
      const qty = cells.findIndex((c) => /^(qty|quantity)$/.test(c))
      if (qty >= 0) {
        table = { sep: re, qty, unit: cells.findIndex((c) => /^(unit|uom|units)$/.test(c)) }
        return
      }
    }

    const pns = [...row.matchAll(PN)].filter((m) => m[0].length >= 5 && !/^\d/.test(m[0]))
    const known = pns.filter((m) => idx.bySku.has(normalizePn(m[0])) || idx.xrefByPn.has(normalizePn(m[0])))
    // every part-shaped token is a line: an unknown one is held, never silently dropped
    const parts = pns.filter((m) => known.includes(m) || (/\d/.test(m[0]) && /[A-Z]{2}/.test(m[0]) && m[0] === m[0].toUpperCase()))
    const skip: [number, number][] = parts.map((m) => [m.index!, m.index! + m[0].length])

    // descriptions: each clause ("6 x 16 point input modules and 2 bus couplers")
    // that names an item and holds no part number is a line
    const descs: { q: Found; d: { ref: string; offset: number }; from: number }[] = []
    let at = 0
    // A labelled quantity can follow a complete description, including
    // commas and a period ("Motor mount bracket, 56C frame. Qty 4").
    const labelled = !parts.length && QTY_LABEL.test(row) && !/[;+]|\b(?:and|plus|also)\b/i.test(row)
    const clauses = labelled ? [row] : row.split(/([.!?](?=\s)|,(?!\d{3}(?!\d))|;|\+|\band\b|\bplus\b|\balso\b)/i)
    for (const clause of clauses) {
      const from = at
      at += clause.length
      if (skip.some(([a, b]) => from < b && from + clause.length > a)) continue
      const q = findQty(clause, [])
      const d = q && descRef(clause, q)
      if (q && d) descs.push({ q, d, from })
    }
    const describe = () => {
      for (const { q, d, from } of descs) {
        spans.push({ start: base + from + q.start, end: base + from + q.end, kind: 'qty' })
        spans.push({ start: base + from + d.offset, end: base + from + d.offset + d.ref.length, kind: 'desc' })
        pos.push(base + from + d.offset)
        lines.push({ ref: d.ref, ref_kind: 'description', qty: q.qty, uom: q.uom, per_pack: PACKS.has(q.uom) ? packAt(row, base) : null })
      }
    }

    if (parts.length) {
      partRows.push({ start: base, end: base + row.length, table: !!table })
      parts.forEach((m, i) => {
        // "we do NOT need the AC-PE-REF80": a declined part is not a line. The
        // "not" must be in the same clause as the part.
        const before = row.slice(0, m.index!)
        const clauseStart = Math.max(0, ...[...before.matchAll(/[.!?;,]|\b(?:but|instead|and|then)\b/gi)].map((c) => c.index! + c[0].length))
        if (/\b(?:not|don'?t|no longer|without)\b/i.test(before.slice(clauseStart))) {
          spans.push({ start: base + m.index!, end: base + m.index! + m[0].length, kind: 'declined' })
          return
        }
        let q: Found | null = null
        const t = table as { sep: RegExp; qty: number; unit: number } | null
        const lead = row.length - row.trimStart().length
        const cells = t ? cellsOf(row.trim(), t.sep) : []
        if (t && parts.length === 1 && cells.length > t.qty) {
          // the quantity cell, read with its unit if it carries one ("2 reels, 500 ft each")
          const cell = cells[t.qty]
          const c = findQty(cell.text, [])
          if (c) {
            const unit = t.unit >= 0 ? cells[t.unit]?.text.trim() : ''
            // Don't overwrite "2 reels of 1000 m" with a conflicting unit cell.
            const uom = unit && !PACKS.has(c.uom) ? (packSize(unit)?.kind ?? unitWord(unit)) : c.uom
            q = { ...c, uom, start: lead + cell.start + c.start, end: lead + cell.start + c.end }
          }
        }
        // one part on the line: any quantity on it is the part's. Several: the
        // number written just before ("6 x PN") or just after ("PN x 6").
        if (!q && parts.length === 1 && !descs.length) q = findQty(row, skip)
        else if (!q) {
          const prevEnd = i > 0 ? parts[i - 1].index! + parts[i - 1][0].length : 0
          const nextStart = parts[i + 1]?.index ?? row.length
          const before = row.slice(prevEnd, m.index!).match(new RegExp(String.raw`(?<![\d,.])(\d{1,3}(?:,\d{3})+|\d{1,6}|two dozen|a dozen|${Object.keys(WORD_NUM).join('|')})\s*(?:x|×|\*|pcs?|ea|units?)?\s*$`, 'i'))
          const after = row.slice(m.index! + m[0].length, nextStart).match(/^\s*(?:x|×|\*|qty:?|-|:|,)?\s*(\d{1,3}(?:,\d{3})+|\d{1,6})\b/i)
          const leadIn = row.slice(prevEnd, m.index!).split(/,(?!\d{3}(?!\d))|;|\+|\b(?:and|plus)\b/i).pop()!
          const measured = findQty(leadIn, [])
          if (measured && measured.uom !== 'each') {
            const from = m.index! - leadIn.length
            q = { ...measured, start: from + measured.start, end: from + measured.end }
          } else if (before) q = { qty: toQty(before[1]), uom: 'each', start: m.index! - before[0].length, end: m.index! }
          else if (after) q = { qty: toQty(after[1]), uom: 'each', start: m.index! + m[0].length, end: m.index! + m[0].length + after[0].length }
        }
        // web forms put the quantity on the next line
        if (!q && rows[ri + 1] && QTY_LABEL.test(rows[ri + 1])) {
          const nx = QTY_LABEL.exec(rows[ri + 1])!
          const s = base + row.length + 1 + nx.index
          spans.push({ start: s, end: s + nx[0].length, kind: 'qty' })
          q = { qty: Number(nx[1]), uom: unitWord(nx[2]), start: -1, end: -1 }
        }
        // a unit written right after the part: "KS-CBL-02C18-S (ft)"
        const unitAfter = row.slice(m.index! + m[0].length).match(UNIT_AFTER)
        if (q?.uom === 'each' && unitAfter) q = { ...q, uom: unitWord(unitAfter[1]) }
        spans.push({ start: base + m.index!, end: base + m.index! + m[0].length, kind: 'part' })
        if (q && q.start >= 0) spans.push({ start: base + q.start, end: base + q.end, kind: 'qty' })
        // two numbers that could each be the quantity: a person picks
        if (q?.unclear) doubts.push(`two numbers could each be the quantity in "${row.trim()}"`)
        // no quantity written: the line goes through as "unstated" and the engine holds it
        pos.push(base + m.index!)
        lines.push({ ref: m[0], ref_kind: 'part_number', qty: q?.qty ?? 1, uom: q ? q.uom : 'unstated', per_pack: q && PACKS.has(q.uom) ? packAt(row, base) : null })
      })
      // a table row with a part number is one item; its description cell is not another
      if (!table) describe()
    } else {
      const pack = packSize(row)
      if (pack && !describesItem(row)) {
        const q = findQty(row, [])
        notes.push({ row, at: base, count: q?.uom === pack.kind ? q.qty : null, per: pack.size, kind: pack.kind })
      } else describe()
    }

    // sentences that claim a price or approval, or ask for something extra
    for (const sentence of row.split(/(?<=[.!?])\s+/)) {
      const at = base + row.indexOf(sentence)
      const s = sentence.trim()
      if (!s) continue
      if (AUTH.test(s) || DISCOUNT.test(s)) {
        auths.push(s)
        spans.push({ start: at, end: at + sentence.length, kind: 'auth' })
      } else if (ASK.test(s)) {
        asks.push(s)
        spans.push({ start: at, end: at + sentence.length, kind: 'ask' })
      }
    }
  })

  // a pack note applies to the only line; with several lines a person pairs it
  for (const n of notes) {
    const count = n.count ?? (lines[0]?.uom === n.kind ? lines[0].qty : null)
    if (lines.length === 1 && count && lines[0].ref_kind === 'part_number') {
      lines[0] = { ...lines[0], qty: count, uom: n.kind, per_pack: n.per || null }
      spans.push({ start: n.at, end: n.at + n.row.length + 1, kind: 'qty' })
    } else doubts.push(`a pack note it could not pair to a line: "${n.row}"`)
  }

  const disc = DISCOUNT.exec(body)
  const requested = disc ? Number(disc[1] ?? disc[2]) : null
  const claimed = auths.filter((a) => !(requested !== null && DISCOUNT.test(a) && !AUTH.test(a)))

  // A required-by date only when the text pins down exactly one; the engine
  // sends anything vaguer to a person.
  const written = datesIn(body, received)
  const required_by = written.dates.length === 1 ? written.dates[0] : null
  if (!required_by && written.vague) asks.push('timing the reader cannot pin to one date')
  for (const re of [...DATE_PATTERNS, /\b(?:tomorrow|today|tonight|asap|urgent|rush|eod|eow|end of (?:the )?(?:day|week|month)|next week|this week)\b/gi]) {
    for (const m of body.matchAll(re)) spans.push({ start: m.index!, end: m.index! + m[0].length, kind: 'date' })
  }

  const changes = [...body.matchAll(CHANGE)]
  for (const m of changes) spans.push({ start: m.index!, end: m.index! + m[0].length, kind: 'unplaced' })
  if (changes.length) doubts.push(`the request changes itself (${changes.map((m) => `"${m[0]}"`).join(', ')}), so a person reads which version stands`)
  for (const m of body.matchAll(SHORT_DAY)) {
    spans.push({ start: m.index!, end: m.index! + m[0].length, kind: 'unplaced' })
    doubts.push(`a day it cannot pin to a date: "${m[0].trim()}"`)
  }

  // Coverage: every number and part-shaped token must be accounted for by a
  // mark above, or be an identifier or a spec. Anything left over goes to a
  // person, so text this reader doesn't understand can't go out untouched.
  const covered = (a: number, b: number) => spans.some((sp) => sp.start <= a && sp.end >= b)
  for (const m of body.matchAll(/\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g)) spans.push({ start: m.index!, end: m.index! + m[0].length, kind: 'ask' })
  const lineAt = (i: number) => body.slice(body.lastIndexOf('\n', i - 1) + 1, i)
  for (const m of body.matchAll(/\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|dozen)\b|(?<![A-Za-z0-9.])\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\b[A-Z][A-Z0-9]{0,5}(?:-[A-Z0-9]{1,12}){1,5}(?![\w-])/gi)) {
    const a = m.index!
    const b = a + m[0].length
    if (covered(a, b)) continue
    if (/[A-Za-z]/.test(m[0]) && !/\d/.test(m[0]) && !/^(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|dozen)$/i.test(m[0])) continue
    const pre = lineAt(a)
    const after = body.slice(b, b + 12)
    // identifiers: job 4492, RFQ 2611-14, line 3, item 1, PO# 77
    if (/\b(?:job|rfq|po|p\.o\.|line|phase|item|station|order|ref|no\.?|number|bay|cell|plant|building|room|suite|ext|tel|phone|case packer|press|pump station|rev)\s*[:#.]?\s*$/i.test(pre) || /#\s*$/.test(pre)) continue
    // the first cell of a table row is its row number
    if (table && /^\s*$/.test(pre)) continue
    // in a table row with a part number, a number inside a text cell is a spec ("Terminal 2.5 grey")
    const tableRow = partRows.find((r) => r.table && a >= r.start && b <= r.end)
    if (tableRow && /[A-Za-z]/.test((pre.split(/[|,\t]|\s{2,}/).pop() ?? '') + (after.split(/[|,\t\n]|\s{2,}/)[0] ?? ''))) continue
    // specs and clock times: 300mm, 18 AWG, 24 VDC, 9 A, 1/2", 09:47, 8am
    if (/^\s*(?:mm2?|awg|ga\b|gauge|c\b|\/|cond|conductor|a\b|amps?|v\b|vdc|vac|pt\b|point|pin|ch\b|channel|%|"|in\b|inch|npt|hz|kw|hp|w\b|:\d|am\b|pm\b|series)/i.test(after)) continue
    if (/(?:\/|:)$/.test(pre)) continue
    spans.push({ start: a, end: b, kind: 'unplaced' })
    doubts.push(`the reader could not place "${m[0]}"`)
  }

  return {
    extraction: {
      schema_version: EXTRACTION_SCHEMA_VERSION,
      required_by,
      lines: lines.map((l, i) => ({ l, p: pos[i] })).sort((a, b) => a.p - b.p).map((x) => x.l),
      claimed_authorizations: claimed,
      requested_discount_pct: requested,
      other_asks: asks,
    },
    spans: dedupe(spans),
    doubts,
  }
}

/** Sort and drop spans that overlap one already kept (earlier, then longer, wins). */
function dedupe(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end)
  const kept: Span[] = []
  for (const s of sorted) {
    const prev = kept[kept.length - 1]
    if (prev && s.start < prev.end) {
      if (s.kind === 'auth' || s.kind === 'ask') continue
      if (prev.kind === 'auth' || prev.kind === 'ask' || s.kind === 'unplaced') {
        // keep the finer mark inside a sentence mark, and always show what holds the request
        kept.pop()
        if (s.start > prev.start) kept.push({ ...prev, end: s.start })
        kept.push(s)
        if (prev.end > s.end) kept.push({ ...prev, start: s.end })
        continue
      }
      continue
    }
    kept.push(s)
  }
  return kept
}
