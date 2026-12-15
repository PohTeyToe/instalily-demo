// Tokens retain their source ranges. Only a named production consumes
// punctuation, including the period between a description and "Qty".
import type { Indexed } from './decide.ts'
import type { CatalogItem, TypedLine } from './types.ts'
import { canonicalTokens } from './normalize.ts'
import { MEASURE, PACKS, unitWord } from './units.ts'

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

const bearingBrands = ['skf', 'nsk', 'timken']
const beltBrands = ['gates', 'optibelt', 'continental']

// Only complete aliases can resolve a line. Generic names and nearby
// sizes are for explaining a hold and never enter this dictionary.
function names(item: CatalogItem) {
  const [kind, size, spec, shield] = item.match
  const aliases = [item.description]
  const brands = [item.maker]
  if (kind === 'cable') {
    const count = parseInt(size)
    const gauge = parseInt(spec)
    for (const wires of [`${count} conductor`, `${count}-conductor`, size]) {
      for (const thickness of [`${gauge} AWG`, `${gauge} gauge`, `${gauge}-gauge`, `${gauge} ga`]) {
        aliases.push(`${wires} ${thickness} ${shield} cable`)
      }
    }
  }
  if (kind === 'gland') for (const noun of ['gland', 'glands']) aliases.push(`${size} ${spec} cable ${noun}`)
  if (kind === 'bearing') {
    brands.push(...bearingBrands)
    aliases.push(size)
    for (const noun of ['bearing', 'bearings']) {
      aliases.push(`${size} ${noun}, sealed`, `${size} ${noun}`, `${noun} ${size}`, `sealed ${noun} ${size}`, `${size} sealed ${noun}`)
    }
  }
  if (kind === 'vbelt') {
    brands.push(...beltBrands)
    aliases.push(size)
    for (const noun of ['V-belt', 'V-belts', 'belt', 'belts']) aliases.push(`${noun} ${size}`, `${size} ${noun}`)
  }
  if (kind === 'fitting') aliases.push(`Grease fitting ${spec.replace('npt', ' NPT')} straight`)
  return [...aliases, ...brands.flatMap((brand) => aliases.map((name) => `${brand} ${name}`))]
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

// Suggestions describe catalog stock, never a substitute or a brand offer.
function nearby(idx: Indexed, family: string) {
  const stock = idx.live.filter((item) => item.stocked && item.match[0] === family)
  return stock.length === 1 ? ` The only stocked size is ${stock[0].sku}.` : ''
}

function missing(text: string, idx: Indexed) {
  const words = canonicalTokens(text.replace(/[.?!]+$/, ''))
  const family = ['bearing', 'vbelt', 'gland', 'cable'].find((kind) => words.has(kind))
    ?? (/\bbelts?\b/i.test(text) ? 'vbelt' : undefined)
  if (family) {
    const items = idx.live.filter((item) => item.match[0] === family)
    const specs = new Set(items.flatMap((item) => item.match.slice(1)))
    const written = [...specs].filter((word) => words.has(word))
    const possible = items.filter((item) => written.every((word) => item.match.includes(word)))
    if (possible.length === 2) {
      const choices = possible.map((item, i) => {
        const spec = item.match.find((word) => !possible[1 - i].match.includes(word))
        return spec ? `${spec} (${item.sku})` : item.sku
      })
      return `For “${text}”, choose ${choices.join(' or ')}.`
    }
    const suggestion = nearby(idx, family)
    if (suggestion) return `Please confirm the size for “${text}”.${suggestion}`
  }
  return `I couldn’t match “${text}” in the mock catalog. No part number was given. Which part should I use?`
}

function unknownSize(raw: Token[], i: number, idx: Indexed) {
  const lead = raw[i].word
  const bearingBrand = bearingBrands.includes(lead)
  const beltBrand = beltBrands.includes(lead)
  if (bearingBrand || beltBrand) i++
  const first = raw[i]?.word
  if (!first) return
  const next = raw[i + 1]?.word
  const belt = /^(?:v-)?belts?$/
  if (!bearingBrand && (/^[a-e]\d{2,3}$/.test(first) || (belt.test(first) && /^[a-z]\d+$/.test(next)))) {
    const size = belt.test(first) ? next : first
    const last = belt.test(first) || belt.test(next) ? i + 1 : i
    return { last, issue: `No ${size.toUpperCase()} V-belt in the mock catalog.${nearby(idx, 'vbelt')}` }
  }
  if (beltBrand) return
  if (/^\d{4,5}-(?:2?r[sz]\w*|2?z+|c\d+)$/.test(first) || (/^\d{3,}-[a-z0-9-]+$/.test(first) && /^bearings?$/.test(next))) {
    const last = /^bearings?$/.test(next) ? i + 1 : i
    return { last, issue: `No ${first.toUpperCase()} in the mock catalog.${nearby(idx, 'bearing')}` }
  }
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
        if (field.word === 'D' || field.word === 'G' || field.word === 'C') out.push(field)
        i = last
        continue
      }
    }
    const name = names.get(t.word)?.find(({ words }) => words.every((w, j) => w === raw[i + j]?.word))
    if (name) {
      i += name.words.length - 1
      const part = name.skus.size === 1
        ? { sku: [...name.skus][0] }
        : { issue: `Several catalog items have this name. Please choose from ${[...name.skus].join(', ')}.` }
      out.push({ ...t, end: raw[i].end, part })
      continue
    }
    const missing = unknownSize(raw, i, idx)
    if (missing) {
      i = missing.last
      out.push({ ...t, end: raw[i].end, part: { issue: missing.issue } })
    } else if (/^[a-z][a-z0-9]*-[a-z0-9-]*\d[a-z0-9-]*$/.test(t.word) || idx.bySku.has(t.word.toUpperCase())) {
      const pn = t.word.toUpperCase()
      const known = idx.bySku.has(pn) || idx.xrefByPn.has(pn)
      out.push({ ...t, part: known ? {} : { issue: `No ${pn} in the mock catalog or cross-references.` } })
    } else out.push(t)
  }
  return out
}

const integer = /^(?:[1-9]\d{0,5}|[1-9]\d{0,2},\d{3})$/

// An unlisted product also needs its own row. Give a count followed by
// unfamiliar nouns a boundary, never a match. Pack contents, quantities
// on continuation lines and units alone are not additional products.
const measure = new RegExp(`^${MEASURE}$`, 'i')
const join = /^(?:;|\+|and|plus|also)$/
const productNoun = /^(?:bearing|(?:v-)?belt|gland|cable|fitting|washer|bracket|bushing|seal|locknut|spacer|gasket|sprocket|sleeve|shim|spring|bolt|screw|nut|o-ring)s?$/
export function namesProduct(row: Token[]) {
  return row.some((t) => t.part || productNoun.test(t.word)) || bareItem(row)
}

function itemStarts(row: Token[]) {
  const starts: Token[] = []
  let start = 0
  for (let i = 0; i <= row.length; i++) {
    if (i < row.length && !join.test(row[i].word) && !/^[.,]$/.test(row[i].word)) continue
    const clause = row.slice(start, i)
    start = i + 1
    const known = clause.filter((t) => t.part)
    if (known.length) {
      for (const t of known) starts.push(t)
      continue
    }
    const count = clause.findIndex((t) => integer.test(t.word))
    const noun = clause.find((t) => productNoun.test(t.word))
    // A later comment like “just the glands” belongs to the request.
    // A bare product name is its own line only in a simple item frame.
    if (noun && (count >= 0 || /^(?:sealed |nylon |brass )?\S+$/.test(itemForm(clause.map(symbol))))) {
      starts.push(noun)
      continue
    }
    // A quantity label or an explicit per-pack note can continue a prior row.
    if (clause.some((t) => /^(?:qty|quantity|comments|per|\/)$/.test(t.word))) continue
    if (count < 0) continue
    const rest = clause.slice(count + 1)
    if (rest.some((t, j) => j > 0 && t.word === 'each')) continue
    const unknown = rest.find((t) => /^[a-z]/.test(t.word) && !measure.test(t.word) &&
      !['U', 'B'].includes(symbol(t)) && !/^(?:of|the|x|please|dozen)$/.test(t.word))
    if (unknown) starts.push(unknown)
  }
  if (!starts.length && bareItem(row)) starts.push(row[0])
  return starts
}

// A standalone description can be the only evidence of a missing item.
// Keep free-form names on physical lines separate, without splitting off
// pack notes, count labels, units or the words inside a sentence.
function bareItem(row: Token[]) {
  const form = itemForm(row.map(symbol).concat('')).trimEnd()
  const words = form.replace(/ \.$/, '').split(' ')
  const noun = words.at(-1)!
  if (measure.test(noun) || /^(?:crates?|cartons?|pallets?|skids?|bundles?|pairs?)$/.test(noun)) return false
  if (!words.every((w) => /^[\p{Ll}][\p{Ll}\d-]*$/u.test(w) && !/^(?:qty|comments|per)$/.test(w))) return false
  return productNoun.test(noun) || /[a-z]{2}[^siu]s$/.test(noun) || (words.length > 1 && !form.endsWith('.'))
}

function separator(tokens: Token[]) {
  const explicit = tokens.findIndex((t) => join.test(t.word))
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
  const anchors = new Set<Token>()
  const groups: Token[][] = [[]]
  let named = false
  for (const row of rows) {
    // CSV commas separate cells. Keep any continuation on the same item.
    const starts = csv ? row.filter((t) => t.part || t.word === ',') : itemStarts(row)
    for (const t of starts) anchors.add(t)
    const hasPart = starts.length > 0 || row.some((t, i) => t.word === 'qty' && row[i - 1]?.word === '.')
    // A new greeting cannot introduce a continuation (e.g. “Hi Sam, M”
    // on the next line must not convert the previous cable order to metres).
    if (named && (hasPart || row[0]?.word === 'G')) {
      groups.push([])
      named = false
    }
    if (hasPart) named = true
    groups.at(-1)!.push(...row)
  }

  if (csv) return groups.filter((group) => group.length)
  const result: Token[][] = []
  for (const group of groups) {
    if (!group.length) continue
    let start = 0
    let previous = -1
    for (let i = 0; i < group.length; i++) {
      if (!anchors.has(group[i])) continue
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
// G = greeting. C = sign-off with trailing text, always rejected.
const question = /(?:(?:can|could|would) (?:you (?:please )?(?:quote|price out|price|send)|i (?:get|have))|do you have) /
const lead = /(?:job [a-z] : )?(?:(?:pls|please) )?(?:(?:quote|price out|price|pricing on|we need|need|send) )?(?:qty(?: :)? )?/
const request = `(?:${question.source})?${lead.source}`
const introduction = new RegExp(`^(?:G )?${request}`)
const asksQuestion = new RegExp(`^(?:G )?${question.source}`)
// For diagnostics only. Isolate words before a recognizable request even
// when there is no comma between the addressee and “can you quote …”.
const strayPrefix = new RegExp(String.raw`^([\p{Ll}UB-]+(?: [\p{Ll}UB-]+)*?) (?:[,!] )?${request}(?:N (?:U )?P|P (?:qty )?N)(?: |$)`, 'u')
const countFirst = /^N(?: x)?(?: U)?(?: of)?(?: the)? P$/
const partFirst = /^P (?:(?:[,.] )?qty(?: :)? |x )?N(?: U)?$/
const unitLast = /^N(?: x)? P (?:U|\( U \))$/
const box = /^(?:N B of N(?: U)?(?: of)? P|P (?:(?:[,.] )?qty(?: :)? )?N B of N(?: U)?|N x N U B P)$/
const note = /^(?:N B P N U (?:\/|per) B|P comments : N B(?: please)? , N U per B|N B P , N U each)$/
const tableRow = /^P , N , (?:U|B of N|B , N U B)$/

function itemForm(symbols: string[]) {
  return symbols.join(' ').replace(introduction, '')
}

export function parseItem(body: string, words: Token[], asking: boolean, csv: boolean, idx: Indexed): TypedLine {
  const symbols = words.map(symbol)
  let form = itemForm(symbols)
  const parts = words.filter((t) => t.part)
  const source = (t: Token) => body.slice(t.start, t.end)
  const raw = body.slice(words[0].start, words.at(-1)!.end)
  const first = words.length - form.split(' ').length
  const ref = parts.length === 1 ? source(parts[0])
    : body.slice(words[first].start, words.at(-1)!.end).replace(/(?<=[a-z])(?:,? please)?\.$/i, '')
  const reject = (issue: string): TypedLine => ({ ref, issue, qty: null })
  const closing = words.find((t) => t.word === 'C')
  if (closing) {
    const extra = body.slice(closing.end).trim().replace(/(?<=\p{L})[.!]$/u, '')
    return reject(`I couldn’t place “${extra}”.`)
  }
  if (!parts.length) return reject(missing(ref, idx))
  if (parts.length > 1) return reject(`Separate the items in “${raw}” and give a count for each.`)
  const part = parts[0]
  const sku = part.part!.sku
  const ofKind = (kind: string) => words.filter((_, i) => symbols[i] === kind)
  const numbers = ofKind('N').map((t) => Number(t.word.replace(',', '')))
  const units = ofKind('U')
  const packs = ofKind('B')
  const count = numbers[0]
  const measure = units[0]?.word
  const kind = packs.length ? unitWord(packs[0].word) : undefined

  const listMarker = words.some((t, i) => symbols[i] === 'N' && /^[.):]$/.test(symbols[i + 1]) &&
    (i === 0 || body.slice(words[i - 1].end, t.start).includes('\n')))
  if (listMarker || /^N [.):](?: |$)/.test(form)) {
    return reject(`“${raw}” contains a list number. Write the quantity with “qty”.`)
  }
  if (/N \?/.test(form)) return reject(`Please confirm the quantity in “${raw}”.`)
  form = form.replace(/ \.$/, '')
  if (asking) form = form.replace(/(?<=P|cordsets|rails|D|please) \?(?= D$|$)/, '')
  form = form.replace(/(?: [,.])? (?:D|asap)$/, '').replace(/(?: ,)? please$/, '')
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
  const stray = first > 0 && strayPrefix.exec(form)
  if (stray) {
    const last = first + stray[1].split(' ').length - 1
    return reject(`I couldn’t place “${body.slice(words[first].start, words[last].end)}”.`)
  }
  if (form.includes('?')) return reject(`I couldn’t place “?” in “${raw}”. Please confirm the request.`)
  if (form === 'P') return reject('The request gives no quantity. Give one whole number.')
  if (units.length > 1 || (units.length && (form.includes('/') || numbers.length > 1))) {
    return reject(`Give one size and unit. I couldn’t place “${raw}”.`)
  }
  if (numbers.length > 1 || form.includes('/') || form.includes(' per ')) {
    return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
  }
  const unknown = words.filter((_, i) => i >= first && /^[a-z]/.test(symbols[i]) && !['qty', 'x', 'of', 'please', 'the'].includes(symbols[i]))
  if (unknown.length && !symbols.some((s) => /\d/.test(s))) return reject(`I couldn’t place “${body.slice(unknown[0].start, unknown.at(-1)!.end)}”.`)
  if (kind && /^(?:N P B|N B P|P N B)$/.test(form)) return reject(`I couldn’t place “${source(packs[0])}”. Give the size of each ${kind}.`)
  return reject(`I couldn’t place “${raw}”. Give one whole count per item.`)
}

export function isQuestion(tokens: Token[]) {
  return asksQuestion.test(tokens.map(symbol).join(' '))
}
