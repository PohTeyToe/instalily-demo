import { expect, it } from 'vitest'
import buyers from './buyers.json' with { type: 'json' }
import { decideReading } from '../src/engine/pipeline.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { idx, requests } from './load.ts'

// First 60 are the original hand-written inputs and their independent key.
// The next 20 exercise email phrasing. Each expected result is a phrase
// explaining a hold or [SKU, catalog quantity, unit price, extension] per line.
type Case = [string, string | [string, number, number, number][]]
const cases = buyers as Case[]
const req = { ...requests[0], subject: '', from: 'buyer@harlowpack.example', received: '2026-12-14T10:00:00-05:00' }
const read = (body: string) => decideReading({ ...req, body }, idx, SHIPPED_RULES).d

it.each(cases)('reads the buyer email %s', (body, expected) => {
  const d = read(body)
  expect(d.lane).not.toBe('untouched')
  if (typeof expected === 'string') {
    expect(d.unresolved.join(' ').toLowerCase()).toContain(expected.toLowerCase())
    expect(d).toMatchObject({ lane: 'held', total: 0, marginPct: null, readyBy: null })
    expect(d.lines.length).toBeGreaterThan(0)
    for (const l of d.lines) expect(l).toMatchObject({ unitPrice: null, extended: null, marginPct: null, readyDate: null })
  } else {
    expect(d.lines.map((l) => [l.sku, l.qty, l.unitPrice, l.extended])).toEqual(expected)
    expect(d.total).toBe(Math.round(expected.reduce((sum, l) => sum + l[3], 0) * 100) / 100)
  }
})

it.each([
  ['10 AC-PX18-08PO-Q; cancel 10 AC-PX18-08PO-Q', 'cancel'],
  ['10 AC-PX18-08PO-Q and 5 KS-VB-A48; cancel all', 'cancel all'],
  ['10 AC-PX18-08PO-Q and 5 KS-VB-A48. Actually cancel the AC-PX18-08PO-Q.', 'cancel'],
  ['pls quote 6 AC-PX18-08PO-Q and 25 M20 nylon cable glands. actually scratch the prox, we found some in the crib. just the glands', 'scratch'],
  ['1. AC-PX18-08PO-Q', '1.'],
  ['1) AC-PX18-08PO-Q', '1)'],
  ['1: AC-PX18-08PO-Q', '1:'],
  ['1) AC-PX18-08PO-Q and 2) KS-VB-A48', '2)'],
  ['10? AC-PX18-08PO-Q', '10?'],
  ['5 KS-VB-A48\nAC-PX18-08PO-Q Qty 10?', '10?'],
  ['AC-PX18-08PO-Q\n1.', 'list number'],
  ['4 KS-VB-A48, 1. AC-PX18-08PO-Q', 'list number'],
  ['4 KS-VB-A48 2027-01-01-cancel', 'cancel'],
  ['Part,Qty,Unit\nKS-VB-A48,2,000,ea', '2,000'],
  ['3 KS-VB-A48 by 2026-02-30', '2026-02-30'],
  ['10 AC-PX18-08PO-Q and 5 KS-VB-A48\n2026-13-25', '2026-13-25'],
  ['3 KS-VB-A48 by Feb 30, 2027', 'Feb 30'],
  ['4 KS-VB-A48\n10 AC-PX18-08PO-Q feet', 'feet'],
  ['4 KS-VB-A48\n5 KS-BRG-6203-2RS\nCancel', 'Cancel'],
])('blocks the whole request for %s', (body, reason) => {
  const d = read(body)
  expect(d).toMatchObject({ lane: 'held', total: 0, marginPct: null, readyBy: null })
  expect(d.unresolved.join()).toContain(reason)
  expect(d.lines.length).toBeGreaterThan(0)
  for (const line of d.lines) {
    expect(line).toMatchObject({ unitPrice: null, extended: null, marginPct: null, readyDate: null, fromBranch: null })
  }
})

it('keeps the unknown first bearing separate from both other lines', () => {
  const d = read('6205-ZZ bearing. Qty 40\nV-belt A48. Qty 12\nGrease fitting 1/8 NPT straight. Qty 50')
  expect(d.lines.map((l) => l.ref)).toEqual(['6205-ZZ bearing', 'V-belt A48', 'Grease fitting 1/8 NPT straight'])
  expect(d.unresolved.join(' ')).toContain('6205-ZZ')
  expect(d.lines.every((l) => l.extended === null && l.readyDate === null)).toBe(true)
  expect(d.lane).toBe('held')
})

it.each([
  ['need 3 KS-VB-A48 asap thanks', 72],
  ['Hi, can I get 24 of the 6203-2RS bearings?', 444],
  ['Please quote 10 AC-PX18-08PO-Q.', 512],
  ['Good morning,\nPlease quote 10 AC-PX18-08PO-Q.\nThanks!', 512],
])('prices the whole polite request %s', (body, total) => {
  expect(read(body)).toMatchObject({ lane: 'review', total, unresolved: [] })
})
