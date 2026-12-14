// Tokens retain their source ranges. Only a named production consumes
// punctuation, including the period between a description and "Qty".
import type { Indexed } from './decide.ts'
import type { CatalogItem, TypedLine } from './types.ts'
import { PACKS, unitWord } from './units.ts'

export interface Token {
  start: number
  end: number
  word: string
  part?: { sku?: string; issue?: string }
}

// The final alternative keeps every other non-space character, including
// fractions, signs and punctuation the grammar doesn't understand.
function lex(text: string, csv = false): Token[] {
  const words: Token[] = []
  const tokens = /-\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?!\d)|\d*\.\d+|[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*|\n|\S/gu
  for (const m of text.matchAll(tokens)) {
    const word = m[0].toLowerCase()
    const start = m.index
    const end = start + m[0].length
    const joined = /^(\d+(?:,\d{3})*)(ft|feet|foot|m|metres?|meters?|ea|pcs?|x)$/.exec(word)
    if (csv && word.length > 1 && word.includes(',')) {
      // In CSV even a thousands separator introduces a separate cell.
      for (const m of word.matchAll(/\d+|,/g)) {
        const at = start + m.index
        words.push({ word: m[0], start: at, end: at + m[0].length })
      }
    } else if (joined) {
      const edge = start + joined[1].length
      words.push({ word: joined[1], start, end: edge }, { word: joined[2], start: edge, end })
    } else words.push({ word, start, end })
  }
  return words
}

// Exact descriptions, plus short names derived from the same catalog specs.
// Collisions are retained, so a duplicate name never selects a part by order.
function names(item: CatalogItem) {
  const [kind, size, spec, shield] = item.match
  const aliases = [item.description]
  if (kind === 'cable') aliases.push(`${parseInt(size)} conductor ${parseInt(spec)} AWG ${shield} cable`)
  if (kind === 'gland') for (const noun of ['gland', 'glands']) aliases.push(`${size} ${spec} cable ${noun}`)
  if (kind === 'bearing') for (const noun of ['bearing', 'bearings']) {
    aliases.push(`${size} ${noun}, sealed`, `${size} ${noun}`, `${noun} ${size}`)
  }
  if (kind === 'vbelt') aliases.push(`V-belt ${size}`, `V-belts ${size}`)
  if (kind === 'fitting') aliases.push(`Grease fitting ${spec.replace('npt', ' NPT')} straight`)
  return aliases
}

interface Name { words: string[]; skus: Set<string> }
const dictionaries = new WeakMap<Indexed, Map<string, Name[]>>()
function dictionary(idx: Indexed) {
  const cache = dictionaries.get(idx)
  if (cache) return cache
  const entries = new Map<string, Name[]>()
  for (const item of idx.bySku.values()) {
    for (const name of names(item)) {
      const words = lex(name).map((t) => t.word)
      const list = entries.get(words[0]) ?? []
      const match = list.find((entry) => entry.words.join(' ') === words.join(' '))
      if (match) match.skus.add(item.sku)
      else list.push({ words, skus: new Set([item.sku]) })
      entries.set(words[0], list)
    }
  }
  for (const list of entries.values()) list.sort((a, b) => b.words.length - a.words.length)
  dictionaries.set(idx, entries)
  return entries
}

function tokenize(text: string, idx: Indexed, fields: Map<number, Token>, csv: boolean) {
  const raw = lex(text, csv)
  const names = dictionary(idx)
  const out: Token[] = []
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i]
    const field = fields.get(t.start)
    if (field) {
      // A field can consume only complete tokens. Never drop a suffix
      // attached to a date (e.g. 2027-01-01-cancel).
      let last = i
      while (raw[last + 1]?.start < field.end) last++
      if (raw[last].end === field.end) {
        if (field.word === 'D') out.push(field)
        i = last
        continue
      }
    }
    const name = names.get(t.word)?.find(({ words }) => words.every((w, j) => w === raw[i + j]?.word))
    if (name) {
      i += name.words.length - 1
      const part = name.skus.size === 1 ? { sku: [...name.skus][0] } : { issue: 'Several catalog items have this name. Give a part number.' }
      out.push({ ...t, end: raw[i].end, part })
    } else if (/^v-belts?$/.test(t.word) && /^[a-z]\d+$/.test(raw[i + 1]?.word)) {
      const size = raw[++i]
      out.push({ ...t, end: size.end, part: { issue: `No ${size.word.toUpperCase()} V-belt in the mock catalog.` } })
    } else if (/^\d{3,}-[a-z][a-z0-9-]*$/.test(t.word)) {
      const end = /^bearings?$/.test(raw[i + 1]?.word) ? raw[++i].end : t.end
      out.push({ ...t, end, part: { issue: `No ${t.word.toUpperCase()} in the mock catalog.` } })
    } else if (/^[a-z][a-z0-9]*-[a-z0-9-]*\d[a-z0-9-]*$/.test(t.word) || idx.bySku.has(t.word.toUpperCase())) {
      const pn = t.word.toUpperCase()
      const known = idx.bySku.has(pn) || idx.xrefByPn.has(pn)
      out.push({ ...t, part: known ? {} : { issue: `No ${pn} in the mock catalog or cross-references.` } })
    } else out.push(t)
  }
  return out
}

const integer = /^(?:[1-9]\d{0,5}|[1-9]\d{0,2},\d{3})$/

function separator(tokens: Token[]) {
  const explicit = tokens.findIndex((t) => /^(?:;|\+|and|plus|also)$/.test(t.word))
  if (explicit >= 0) return explicit

  // Preserve “bearing. Qty 40” and possible numbered list markers.
  const qty = /^(qty|quantity)$/
  return tokens.findIndex(({ word }, i) => {
    if (qty.test(tokens[i + 1]?.word)) return false
    if (word === '.' && integer.test(tokens[i - 1]?.word)) return qty.test(tokens[i - 2]?.word)
    return word === ',' || word === '.'
  })
}

// A physical line naming an item takes precedence over punctuation inside
// that line. A note without an item stays in the grammar as a continuation.
export function items(text: string, idx: Indexed, fields: Map<number, Token>, csv: boolean) {
  const rows: Token[][] = [[]]
  for (const t of tokenize(text, idx, fields, csv)) {
    if (t.word === '\n') rows.push([])
    else rows.at(-1)!.push(t)
  }
  const groups: Token[][] = [[]]
  let named = false
  for (const row of rows) {
    const hasPart = row.some((t, i) => t.part || (t.word === 'qty' && row[i - 1]?.word === '.'))
    if (hasPart && named) groups.push([])
    if (hasPart) named = true
    groups.at(-1)!.push(...row)
  }

  const result: Token[][] = []
  for (const group of groups) {
    if (!group.length) continue
    let start = 0
    let previous = -1
    for (let i = 0; i < group.length; i++) {
      if (!group[i].part) continue
      if (previous >= 0) {
        const split = separator(group.slice(previous + 1, i))
        if (split >= 0) {
          const end = previous + 1 + split
          result.push(group.slice(start, end))
          start = end + 1
        }
      }
      previous = i
    }
    result.push(group.slice(start))
  }
  return result
}

function symbol(t: Token) {
  if (t.part) return 'P'
  if (integer.test(t.word)) return 'N'
  if (t.word === 'quantity') return 'qty'
  if (t.word === '×') return 'x'
  if (/^(?:[a-z]+|['′])$/.test(t.word) && t.word !== 'qty') {
    const word = unitWord(t.word)
    if (['ft', 'm', 'each'].includes(word)) return 'U'
    if (PACKS.has(word)) return 'B'
  }
  return t.word
}

// N = positive integer, P = one product, U = unit, B = container, D = deadline.
// All matchers are anchored. Commas, periods and colons are only legal in
// specific positions. A question may end a polite request, never a count.
const greeting = /^(?:(?:hi|hello|hey|morning|good morning|good afternoon)(?: team| there)?(?: ,| !)? )?/
const question = /^(?:can|could|would) (?:you (?:please )?(?:quote|price out|price|send)|i (?:get|have)) /
const lead = /^(?:job [a-z] : )?(?:(?:pls|please) )?(?:(?:quote|price out|price|pricing on|we need|need|send) )?(?:qty(?: :)? )?/
const closing = /(?: ,| \.)? (?:thanks|thank you|many thanks|regards|kind regards|best regards|cheers)(?: [.,!])?$/
const countFirst = /^N(?: x)?(?: U)?(?: of)?(?: the)? P$/
const partFirst = /^P (?:(?:[,.] )?qty(?: :)? |x )?N(?: U)?$/
const unitLast = /^N(?: x)? P (?:U|\( U \))$/
const box = /^(?:N B of N(?: U)?(?: of)? P|P (?:(?:[,.] )?qty(?: :)? )?N B of N(?: U)?|N x N U B P)$/
const note = /^(?:N B P N U (?:\/|per) B|P comments : N B(?: please)? , N U per B|N B P , N U each)$/
const tableRow = /^P , N , (?:U|B of N|B , N U B)$/

export function parseItem(body: string, words: Token[], asking: boolean, csv: boolean): TypedLine {
  const parts = words.filter((t) => t.part)
  const source = (t: Token) => body.slice(t.start, t.end)
  const raw = body.slice(words[0].start, words.at(-1)!.end)
  const ref = parts.length === 1 ? source(parts[0]) : raw
  const reject = (issue: string): TypedLine => ({ ref, issue, qty: null })
  if (!parts.length) {
    return reject(`No part number was given. I couldn’t match “${raw}” in the mock catalog. A reviewer needs a supplier part number.`)
  }
  if (parts.length > 1) return reject(`Separate the items in “${raw}” and give a count for each.`)
  const part = parts[0]
  const sku = part.part!.sku
  const symbols = words.map(symbol)
  const ofKind = (kind: string) => words.filter((_, i) => symbols[i] === kind)
  const numbers = ofKind('N').map((t) => Number(t.word.replace(',', '')))
  const units = ofKind('U')
  const packs = ofKind('B')
  const count = numbers[0]
  const measure = units[0]?.word
  const kind = packs.length ? unitWord(packs[0].word) : undefined

  let form = symbols.join(' ').replace(greeting, '').replace(question, '').replace(lead, '').replace(closing, '')
  const listMarker = words.some((t, i) => symbols[i] === 'N' && /^[.):]$/.test(symbols[i + 1]) &&
    (i === 0 || body.slice(words[i - 1].end, t.start).includes('\n')))
  if (listMarker || /^N [.):](?: |$)/.test(form)) {
    return reject(`“${raw}” contains a list number. Write the quantity with “qty”.`)
  }
  if (/N \?/.test(form)) return reject(`Please confirm the quantity in “${raw}”.`)
  form = form.replace(/ \.$/, '')
  if (asking) form = form.replace(/(?<=P|cordsets|rails|D) \?(?= D$|$)/, '')
  form = form.replace(/(?: [,.])? (?:D|asap)$/, '').replace(/ please$/, '')
  if (words.at(-1)!.word === 'each') form = form.replace(/^N B P , N U U$/, 'N B P , N U each')
  if (/^ks-cs-/.test(part.word)) form = form.replace(/ cordsets?$/, '')
  if (/^ks-din-/.test(part.word)) form = form.replace(/ rails?$/, '')
  if (part.part!.issue) {
    const simple = countFirst.test(form) || partFirst.test(form) || form === 'P'
    return reject(simple ? part.part!.issue : `${part.part!.issue} I couldn’t place “${raw}”.`)
  }
  const fields = { ref, ref_kind: sku ? 'description' as const : 'part_number' as const, qty: count }
  const table = csv && tableRow.test(form)
  if (countFirst.test(form) || partFirst.test(form) || unitLast.test(form) || (table && !kind)) {
    return { ...fields, uom: measure ?? 'each', per_pack: null, parsed: { descriptionSku: sku } }
  }
  if (kind && (box.test(form) || note.test(form) || table) && packs.every((p) => unitWord(p.word) === kind)) {
    const length = ['reel', 'roll', 'spool'].includes(kind)
    if (length && !['ft', 'm'].includes(unitWord(measure))) return reject(`Give the length in feet or metres for “${raw}”.`)
    if (!length && measure && unitWord(measure) !== 'each') {
      return reject(`Give the number of pieces per ${kind}. I couldn’t place “${source(units[0])}”.`)
    }
    return { ...fields, uom: kind, per_pack: numbers[1], parsed: { descriptionSku: sku, contentsUnit: measure && unitWord(measure) } }
  }
  if (form.includes('?')) return reject(`I couldn’t place “?” in “${raw}”. Please confirm the request.`)
  if (form === 'P') return reject('The request gives no quantity. Give one whole number.')
  if (units.length > 1 || (units.length && (form.includes('/') || numbers.length > 1))) {
    return reject(`Give one size and unit. I couldn’t place “${raw}”.`)
  }
  if (numbers.length > 1 || form.includes('/') || form.includes(' per ')) {
    return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
  }
  const unknown = words.filter((_, i) => /^[a-z]/.test(symbols[i]) && !['qty', 'x', 'of', 'please', 'the'].includes(symbols[i]))
  if (unknown.length && !symbols.some((s) => /\d/.test(s))) return reject(`I couldn’t place “${body.slice(unknown[0].start, unknown.at(-1)!.end)}”.`)
  if (kind && /^(?:N P B|N B P|P N B)$/.test(form)) return reject(`I couldn’t place “${source(packs[0])}”. Give the size of each ${kind}.`)
  return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
}

export function isQuestion(tokens: Token[]) {
  return question.test(tokens.map(symbol).join(' ').replace(greeting, ''))
}
