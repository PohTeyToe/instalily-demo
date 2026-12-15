import { expect, it } from 'vitest'
import emails from './emails.json' with { type: 'json' }
import { decideReading } from '../src/engine/pipeline.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { idx, requests } from './load.ts'

// Written before running the reader. An identified line in an unpriced
// email still shows its catalog number, but must have no allocation or price.
type Email = [string, (string | null)[], number | null, string[]?]
const req = { ...requests[0], from: 'buyer@harlowpack.example', subject: '', received: '2026-12-14T10:00:00-05:00' }
const read = (body: string) => decideReading({ ...req, body }, idx, SHIPPED_RULES).d

it.each(emails as Email[])('accounts for each item in %s', (body, skus, price, clues = []) => {
  const d = read(body)
  expect(d.lines.map((l) => l.sku)).toEqual(skus)
  for (const clue of clues) expect([...d.unresolved, ...d.reviewReasons].join(' ')).toContain(clue)
  if (price === null) {
    expect(d).toMatchObject({ lane: 'held', total: 0, marginPct: null, readyBy: null })
    for (const l of d.lines) {
      expect(l).toMatchObject({ unitPrice: null, extended: null, marginPct: null, readyDate: null, fromBranch: null })
    }
  } else {
    expect(d).toMatchObject({ lane: 'review', total: price, unresolved: [] })
    expect(d.lines.every((l) => l.extended !== null)).toBe(true)
  }
})

it('never consumes a correction, doubt or a unit as a signature', () => {
  for (const word of ['Cancel', 'Scratch', 'Ignore', 'Hold', 'Only', 'Without', 'Instead', 'About', 'Dozen',
    'Half', 'Pair', 'Reels', 'Crates', 'Feet', 'Kilograms', 'Kg', 'Cm', '1.', '1:', '1)', '10?', '?']) {
    for (const note of [`Thanks, ${word}`, `Regards, Sam\n${word}`, `${word}\nThanks, Dana`]) {
      const body = `Dear team, could you quote 3 SKF 6203-2RS and 4 Gates A48 please?\n${note}`
      const d = read(body)
      expect(d, body).toMatchObject({ lane: 'held', total: 0, marginPct: null, readyBy: null })
      expect(d.lines, body).toHaveLength(2)
      for (const l of d.lines) expect(l, body).toMatchObject({ extended: null, unitPrice: null, readyDate: null })
    }
  }
})

it('quotes the unrecognized product in each position, including multiple missing items', () => {
  for (const join of [' and ', ' + ', ', ', '; ', '\n']) {
    for (const parts of [
      ['6 wave washers', '2 A48', '3 6203-2RS'],
      ['2 A48', '6 wave washers', '3 6203-2RS'],
      ['2 A48', '6 wave washers', '3 oil seals'],
    ]) {
      const body = parts.join(join)
      const d = read(body)
      expect(d.lines, body).toHaveLength(3)
      expect(d.lines[parts.indexOf('6 wave washers')].ref, body).toContain('wave washers')
      expect(d.lines.every((l) => l.extended === null && l.readyDate === null), body).toBe(true)
    }
  }
})

it.each(['40 pcs of sealed bearings', '4 boxes of 10 sealed bearings', 'sealed bearings', '6 pcs of blue spacers', '2 boxes of 8 blue spacers'])(
  'preserves the incomplete item “%s” alongside a known belt', (item) => {
    const d = read(`Please quote ${item} and 3 A48 belts.`)
    expect(d).toMatchObject({ lane: 'held', total: 0 })
    expect(d.lines).toMatchObject([{ ref: item, sku: null, extended: null }, { sku: 'KS-VB-A48', extended: null }])
  },
)

it.each(['wave washers', 'blue spacers', 'stainless retaining rings', 'sprockets', 'rubber bushing', 'spacer', 'flat gasket', 'ceramic rollers'])(
  'keeps an uncounted line for “%s” in the written position', (item) => {
    for (const parts of [[item], [item, '3 A48 belts'], ['3 A48 belts', item], ['3 A48 belts', item, '2 6203-2RS']]) {
      const body = parts.join('\n')
      const d = read(body)
      expect(d, body).toMatchObject({ lane: 'held', total: 0, readyBy: null })
      expect(d.lines.map((l) => l.ref), body).toEqual(parts.map((p) => p.replace(/^\d+ /, '')))
      expect(d.lines[parts.indexOf(item)]).toMatchObject({
        sku: null, qty: null, unresolvedReason: expect.stringContaining(`“${item}”`),
      })
      for (const l of d.lines) expect(l).toMatchObject({ extended: null, unitPrice: null, fromBranch: null, readyDate: null })
    }
  },
)

it('keeps neighbouring missing descriptions separate through the whole email', () => {
  const d = read('Hello Priya,\n3 A48 belts\nwave washers\nblue spacers\nRegards, Sam')
  expect(d.lines).toMatchObject([
    { ref: 'A48 belts', sku: 'KS-VB-A48', extended: null },
    { ref: 'wave washers', sku: null, extended: null },
    { ref: 'blue spacers', sku: null, extended: null },
  ])
})
