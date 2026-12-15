import { describe, expect, it } from 'vitest'
import { decideReading } from '../src/engine/pipeline.ts'
import { SHIPPED_RULES, type CatalogItem } from '../src/engine/types.ts'
import { idx, requests } from './load.ts'
import buyers from './buyers.json' with { type: 'json' }
import samples from '../data/samples.json' with { type: 'json' }

const buyer = idx.accounts.find((a) => a.id === 'A01')!
const request = { ...requests[0], id: 'YOU', from: 'buyer@' + buyer.domain, subject: '' }
const quote = (body: string) => decideReading({ ...request, body }, idx, SHIPPED_RULES).d
const cents = (n: number) => Math.round(n * 100) / 100

// An independent calculation from the raw mock price list and contract.
// No calls to the parser's lexicon, catalogQty, priceFor or the scoring code.
function expected(item: CatalogItem, qty: number) {
  const sold = item.replacedBy ? idx.bySku.get(item.replacedBy)! : item
  const large = sold.unit === 'ft' ? 5000 : 100
  const small = sold.unit === 'ft' ? 1000 : 25
  const pct = buyer.contract[sold.family] ?? (qty >= large ? 10 : qty >= small ? 5 : 0)
  const unit = cents(sold.list * (100 - pct) / 100)
  return { sku: sold.sku, qty, unit, extended: cents(qty * unit) }
}

// Markers let the generator vary *both* the outer count and the contents
// without mistaking a dimension in a full product name for a quantity.
function forms(item: CatalogItem): [string, number][] {
  const cable = item.unit === 'ft'
  const unit = cable ? 'ft' : 'ea'
  const size = cable ? 'm' : 'pieces'
  const pack = cable ? 'reels' : 'boxes'
  const single = cable ? 'reel' : 'box'
  const total = cable ? Math.ceil(3 * 600 / 0.3048) : 3 * 600
  const simple: [string, number][] = cable ? [['# metre of @', 10]] : [['# @', 3], ['# x @', 3], ['@ qty #', 3]]
  return [
    ...simple,
    [`# ${unit} @`, 3],
    [`please quote # x ${unit} of @`, 3],
    [`qty # @ ${unit}`, 3],
    [`@ # ${unit}`, 3],
    [`@ x # ${unit} please`, 3],
    [`@ qty # ${unit}`, 3],
    [`@\nQuantity: # ${unit}`, 3],
    [`# ${pack} of % ${size} of @`, total],
    [`@, qty: # ${pack} of % ${size}`, total],
    [`# x % ${size} ${pack} @`, total],
    [`# ${pack} @\n% ${size}/${single}`, total],
    [`# ${pack} @, % ${size} each`, total],
    [`@\nComments: # ${pack} please, % ${size} per ${single}`, total],
    [`Part,Qty,Unit,Comment\n@,#,${single},% ${size} ${pack}`, total],
    ...(cable ? [] : [['# boxes of % @', 1800], ['@ qty # packs of %', 1800]] as [string, number][]),
  ]
}

const badCounts = ['3-5', '3 to 5', '1/2', '3.5', 'dozen', 'a couple', '3 5', '0', '-3']
const noise = ['mystery', 'cm', 'crates']

function* mutations(template: string) {
  const between = template.indexOf('#') < template.indexOf('@') ? template.indexOf('@') : template.indexOf('#')
  for (const word of noise) {
    // Include the spaces within a pack and every gap between grammar symbols.
    const positions = new Set([0, template.indexOf('#'), between, template.indexOf('@') + 1,
      ...Array.from(template.matchAll(/[\s,/:]+/g), (m) => m.index + m[0].length)])
    for (const pos of positions) yield [template.slice(0, pos) + ' ' + word + ' ' + template.slice(pos), word]
    yield [template + ', ' + word, word]
    yield [template + ' (' + word + ')', word]
    yield [template + '\n' + word, word]
  }
  for (const count of badCounts) {
    yield [template.replace('#', count), count]
    if (template.includes('%')) yield [template.replace('%', count), count]
  }
}

describe('complete item grammar across the catalog', () => {
  it('prices only a complete parse, including every exact description and replacement', { timeout: 120000 }, () => {
    let valid = 0
    let invalid = 0
    for (const item of idx.bySku.values()) {
      for (const ref of [item.sku, item.description]) {
        const render = (template: string) => template.replace('@', ref).replace('#', '3').replace('%', '600')
        for (const [template, qty] of forms(item)) {
          const body = render(template)
          const wanted = expected(item, qty)
          const result = quote(body)
          const [line] = result.lines
          if (result.lane === 'untouched' || result.lines.length !== 1 || line.sku !== wanted.sku ||
              line.qty !== qty || line.unitPrice !== wanted.unit || line.extended !== wanted.extended ||
              result.total !== wanted.extended || !line.readyDate || line.marginPct == null || line.unresolvedReason) {
            throw Error(JSON.stringify({ body, wanted, line, lane: result.lane }))
          }
          valid++
          for (const [changed, word] of mutations(template)) {
            const text = render(changed)
            const d = quote(text)
            const [l] = d.lines
            if (d.lane !== 'held' || d.lines.length !== 1 || d.total !== 0 || d.readyBy !== null || d.marginPct !== null ||
                l.unitPrice !== null || l.extended !== null || l.marginPct !== null || l.readyDate !== null ||
                l.fromBranch !== null || !l.unresolvedReason?.includes(word) || !d.unresolved.some((s) => s.includes(word))) {
              throw Error(JSON.stringify({ text, word, l, lane: d.lane }))
            }
            invalid++
          }
        }
      }
    }
    expect({ valid, invalid }).toEqual({ valid: 4244, invalid: 174606 })
  })

  it('blocks the entire quote for an unsupported unit on the second item', () => {
    const d = quote('10 ft KS-CBL-04C18-S + 5 AC-PX18-08PO-Q cm')
    expect(d).toMatchObject({ total: 0, lane: 'held' })
    expect(d.lines[0]).toMatchObject({ qty: 10, extended: null })
    expect(d.lines[1]).toMatchObject({ extended: null, unitPrice: null, marginPct: null, readyDate: null })
    expect(d.unresolved.join()).toContain('cm')
  })

  it('preserves a missing belt in a sentence and accepts an unambiguous bearing rewording', () => {
    const d = quote('Please quote 24 6203-2RS bearings, 2 V-belt B52 and 4 motor mount bracket, 56C frame.')
    expect(d.lines.map((l) => l.extended)).toEqual([null, null, null])
    expect(d.unresolved.join()).toContain('No B52 V-belt')
    expect(quote('6203-2RS bearing qty 100')).toMatchObject({ total: 1665, lane: 'review' })
  })
})

it('rejects a description shared by two catalog items', () => {
  const duplicate = structuredClone(idx)
  const item = duplicate.bySku.get('KS-BRG-6203-2RS')!
  duplicate.bySku.set('OTHER', { ...item, sku: 'OTHER' })
  const { d } = decideReading({ ...request, body: '10 6203-2RS bearings' }, duplicate, SHIPPED_RULES)
  expect(d.lane).toBe('held')
  expect(d.lines[0]).toMatchObject({ extended: null, unresolvedReason: expect.stringContaining('Several') })
})

it.each([
  '10 AC-PX18-08PO-Q per box', '10 AC-PX18-08PO-Q unit cm', '10 AC-PX18-08PO-Q, unit: cm',
  'AC-PX18-08PO-Q qty 10, unit: cm', '10 KS-BRG-6203-2RS boxes', '10 KS-VB-A48 feet',
  '2 boxes of 10 KS-BRG-6203-2RS, contents in kg', '1000 foot reels, 2 KS-CBL-04C18-S',
  '1000 ft KS-CBL-04C18-S, 2 reels', '10 AC-PX18-08PO-Q plus 1/2 dozen',
  '2 x 500 ft KS-CBL-04C18-S', '2 × 500 ft KS-CBL-04C18-S', '2 x 10 AC-PX18-08PO-Q', '2 × 10 AC-PX18-08PO-Q',
  'Part,Qty,Unit\nAC-PX18-08PO-Q,2,000', '2 boxes of 500 ft KS-CBL-04C18-S', '2 reels of 10 AC-PX18-08PO-Q',
  ...['inch', 'kilograms', 'kg', 'pair', 'reels', 'dozen'].map((word) => '10 AC-PX18-08PO-Q ' + word),
])('holds without a price or date for %s', (body) => {
  const d = quote(body)
  expect(d).toMatchObject({ lane: 'held', total: 0, marginPct: null, readyBy: null })
  expect(d.lines).toMatchObject([{ unitPrice: null, extended: null, marginPct: null, readyDate: null, unresolvedReason: expect.any(String) }])
})

it('keeps fractions out of delivery instructions and reads a separate deadline', () => {
  for (const fraction of ['1/2', '1/16']) {
    const body = '10 AC-PX18-08PO-Q plus ' + fraction + ' dozen'
    const held = quote(body)
    expect(held.requiredBy).toBeNull()
    expect(held.reviewReasons).toEqual([])
    expect(held.unresolved.join()).toContain(fraction)
    expect(quote(body + '\nNeed by 2027-01-28').requiredBy).toBe('2027-01-28')
  }
})

// Independent templates, including the actual accepted email fixtures. The
// insertion points split punctuation and even the components of a SKU.
// Test each form alone and after a valid item to detect any partial pricing.
it('blocks every item for a stray token anywhere in the request', { timeout: 120000 }, () => {
  const vocabulary = [
    'cancel', 'scratch', 'remove', 'drop', 'not', 'no', 'without', 'except', 'instead',
    'actually', 'only', 'just', 'maybe', 'about', 'around', 'or', 'either', '1.', '1)', '1:', '?',
  ]
  const examples = new Set([
    'Hey,\nWe need 3 KS-VB-A48 asap.\nThank you.', 'Hello team,\nPlease send 1000 ft KS-CBL-04C18-S.\nBest regards!',
    'need 3 KS-VB-A48 asap thanks', 'Hi, can I get 24 of the 6203-2RS bearings?', 'Please quote 10 AC-PX18-08PO-Q.',
    '3 KS-VB-A48; 10 AC-PX18-08PO-Q', 'TE-CT-AUX11, qty: 2 boxes of 10', '3 x 1000 ft reels KS-CBL-04C18-S',
    'Job A: 30 x TE-CT-AUX11', 'Part,Qty,Unit\nTE-CT-AUX11,2,box of 10',
    ...samples.filter((s) => s.name !== 'Discount').map((s) => s.text),
    ...buyers.filter(([, result]) => Array.isArray(result)).map(([body]) => String(body)),
  ])
  for (const sku of ['KS-BRG-6203-2RS', 'KS-CBL-04C18-S']) {
    const item = idx.bySku.get(sku)!
    for (const [pattern] of forms(item)) {
      for (const name of [sku, item.description]) {
        examples.add(pattern.replace('@', name).replace('#', '3').replace('%', '600'))
      }
    }
  }
  let checked = 0
  function blocked(body: string, word: string) {
    const d = quote(body)
    if (d.lane !== 'held' || d.total !== 0 || d.readyBy !== null || d.marginPct !== null || !d.unresolved.join().includes(word) ||
        d.lines.some((l) => l.unitPrice !== null || l.extended !== null || l.marginPct !== null ||
          l.readyDate !== null || l.fromBranch !== null)) {
      throw Error(JSON.stringify({ body, word, problems: d.unresolved, total: d.total }))
    }
    checked++
  }
  for (const body of examples) {
    const csv = body.startsWith('Part,')
    const greeting = /^(?:Hi(?: team| there)?|Hey|Hello team|Good morning|Good afternoon)[,!]\n/
    const later = (s: string) => {
      if (csv) return s.replace('\n', '\nKS-VB-A48,4,ea\n')
      const at = s.match(greeting)?.[0].length ?? 0
      return s.slice(0, at) + '4 KS-VB-A48.\n' + s.slice(at)
    }
    for (const clean of [body, later(body)]) {
      const d = quote(clean)
      if (d.lane === 'untouched' || !d.total || d.lines.some((l) => l.extended === null)) {
        throw Error(JSON.stringify({ clean, issues: d.unresolved }))
      }
    }
    const gaps = [0, ...Array.from(body.matchAll(/[\p{L}\p{N}_]+|[^\s]/gu), (m) => m.index + m[0].length)]
    for (const word of vocabulary) {
      for (const pos of gaps) {
        const changed = body.slice(0, pos) + ' ' + word + ' ' + body.slice(pos)
        blocked(changed, word)
        blocked(later(changed), word)
      }
      blocked(body + '\n' + word + '.', word)
    }
  }
  expect({ forms: examples.size, checked }).toEqual({ forms: 125, checked: 82845 })
})
