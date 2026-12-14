// The editor's grammar is closed. First reduce each exact catalog name to one
// token, then match the entire item against a production. No search for a
// "best" quantity, implied pack size or remaining text to ignore.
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
function lex(text: string): Token[] {
  const words: Token[] = []
  const tokens = /-\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?!\d)|\d*\.\d+|[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*|\n|\S/gu
  for (const m of text.matchAll(tokens)) {
    const word = m[0].toLowerCase()
    const start = m.index
    const end = start + m[0].length
    const joined = /^(\d+(?:,\d{3})*)(ft|feet|foot|m|metres?|meters?|ea|pcs?|x)$/.exec(word)
    if (joined) {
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

function tokenize(text: string, idx: Indexed) {
  const raw = lex(text)
  const names = dictionary(idx)
  const out: Token[] = []
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i]
    const name = names.get(t.word)?.find(({ words }) => words.every((w, j) => w === raw[i + j]?.word))
    if (name) {
      i += name.words.length - 1
      const part = name.skus.size === 1 ? { sku: [...name.skus][0] } : { issue: 'Several catalog items have this name. Give a part number.' }
      out.push({ ...t, end: raw[i].end, part })
    } else if (/^v-belts?$/.test(t.word) && /^[a-z]\d+$/.test(raw[i + 1]?.word)) {
      const size = raw[++i]
      out.push({ ...t, end: size.end, part: { issue: `No ${size.word.toUpperCase()} V-belt in the mock catalog.` } })
    } else if (/^[a-z][a-z0-9]*-[a-z0-9-]*\d[a-z0-9-]*$/.test(t.word) || idx.bySku.has(t.word.toUpperCase())) {
      const pn = t.word.toUpperCase()
      const known = idx.bySku.has(pn) || idx.xrefByPn.has(pn)
      out.push({ ...t, part: known ? {} : { issue: `No ${pn} in the mock catalog or cross-references.` } })
    } else out.push(t)
  }
  return out
}

// Only split where another item begins. "..., unit: cm", a stray measure
// after "+" and a continuation on the next row all stay with their item.
export function clauses(text: string, idx: Indexed) {
  const items: Token[][] = []
  let item: Token[] = []
  let boundary = -1
  let named = false
  for (const t of tokenize(text, idx)) {
    if (t.part) {
      if (named && boundary >= 0) {
        items.push(item.slice(0, boundary))
        item = item.slice(boundary + 1)
      }
      named = true
      boundary = -1
    } else if (named && /^(?:[.,;+!?\n]|and|plus|also)$/.test(t.word)) boundary = item.length
    item.push(t)
  }
  if (item.length) items.push(item)
  return items
}

const integer = /^(?:[1-9]\d{0,5}|[1-9]\d{0,2},\d{3})$/
const unit = /^(?:ft|m|each)$/
const front = /^(?:(?:hi|hello|morning|please|pls|can you|could you|we need|need|quote|price out|pricing on|job [a-z]|comments) )+/
const punctuation = /^[.,:;!?()|\n]$/

function symbol(t: Token) {
  if (t.part) return 'P'
  if (integer.test(t.word)) return 'N'
  if (t.word === 'qty' || t.word === 'quantity') return 'qty'
  if (t.word === '×') return 'x'
  const word = unitWord(t.word)
  if (unit.test(word)) return 'U'
  if (PACKS.has(word)) return 'B'
  return t.word
}

// N = positive integer, P = a single product, U = unit, B = container.
// These forms deliberately exclude bare multipliers and reversed pack notes.
const countFirst = /^N(?: x)?(?: U)?(?: of)? P$/
const partFirst = /^P (?:x |qty )?N(?: U)?$/
const unitLast = /^N(?: x)? P U$/
const box = /^(?:N B of N(?: U)?(?: of)? P|P (?:qty )?N B of N(?: U)?|N x N U B P)$/
const note = /^(?:N B P N U (?:\/|per) B|P (?:qty )?N B(?: please)? N U (?:per )?B|N B P N U each)$/

export function parseItem(body: string, tokens: Token[]): TypedLine | null {
  const words = tokens.filter((t) => t.part || !punctuation.test(t.word))
  if (!words.length) return null
  const parts = words.filter((t) => t.part)
  const source = (t: Token) => body.slice(t.start, t.end)
  const raw = body.slice(words[0].start, words.at(-1)!.end)
  const ref = parts.length === 1 ? source(parts[0]) : raw
  const reject = (issue: string): TypedLine => ({ ref, issue, qty: null })

  if (!parts.length) {
    if (!/\d/.test(raw)) return null
    return reject(`No part number was given. I couldn’t match “${raw}” in the mock catalog. A reviewer needs a supplier part number.`)
  }
  if (parts.length > 1) return reject(`Separate the items in “${raw}” and give a count for each.`)
  const part = parts[0]
  if (part.part!.issue) return reject(part.part!.issue)
  const sku = part.part!.sku
  const symbols = words.map(symbol)
  const ofKind = (kind: string) => words.filter((_, i) => symbols[i] === kind)
  const numbers = ofKind('N').map((t) => Number(t.word.replace(',', '')))
  const units = ofKind('U')
  const packs = ofKind('B')
  const count = numbers[0]
  const measure = units[0]?.word
  const kind = packs.length ? unitWord(packs[0].word) : undefined
  let form = symbols.join(' ').replace(front, '').replace(/ please$/, '').replace(/^qty /, '')
  form = form.replace(/^P comments /, 'P ')
  if (words.at(-1)!.word === 'each') form = form.replace(/^N B P N U U$/, 'N B P N U each')
  if (/^ks-cs-/.test(part.word)) form = form.replace(/ cordsets?$/, '')
  if (/^ks-din-/.test(part.word)) form = form.replace(/ rails?$/, '')
  const fields = { ref, ref_kind: sku ? 'description' as const : 'part_number' as const, qty: count }
  if (countFirst.test(form) || partFirst.test(form) || unitLast.test(form)) {
    return { ...fields, uom: measure ?? 'each', per_pack: null, parsed: { descriptionSku: sku } }
  }
  if (kind && (box.test(form) || note.test(form)) && packs.every((p) => unitWord(p.word) === kind)) {
    const length = ['reel', 'roll', 'spool'].includes(kind)
    if (length && !['ft', 'm'].includes(unitWord(measure))) {
      return reject(`Give the length in feet or metres for “${raw}”.`)
    }
    if (!length && measure && unitWord(measure) !== 'each') {
      return reject(`Give the number of pieces per ${kind}. I couldn’t place “${source(units[0])}”.`)
    }
    return { ...fields, uom: kind, per_pack: numbers[1], parsed: { descriptionSku: sku, contentsUnit: measure && unitWord(measure) } }
  }

  if (form === 'P') return reject('The request gives no quantity. Give one whole number.')
  const rest = words.filter((t, i) => !t.part && !['qty', 'x', 'of', 'please', 'N', 'U', 'B'].includes(symbols[i]))
  const leftover = rest.map(source).join(' ')
  if (units.length > 1 || (units.length && (form.includes('/') || numbers.length > 1))) {
    return reject(`Give one size and unit. I couldn’t place “${raw}”.`)
  }
  if (numbers.length > 1 || form.includes('/') || form.includes(' per ')) {
    return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
  }
  if (leftover) return reject(`I couldn’t place “${leftover}”.`)
  if (!count) return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
  if (kind && numbers.length === 1) return reject(`I couldn’t place “${source(packs[0])}”. Give the size of each ${kind}.`)
  return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
}
