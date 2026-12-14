import { describe, expect, it } from 'vitest'
import samples from '../data/samples.json' with { type: 'json' }
import { HEADLINE, KEY, PLANTED, RECORDS, REQUESTS } from '../src/data.ts'
import { canApply, original, preview, quoteInput, requestFilter, returningBuyer, savedBatch, winEmail, trialRules } from '../src/desk.ts'
import { decide } from '../src/engine/decide.ts'
import { decideReading, scoreRequest } from '../src/engine/pipeline.ts'
import { validateExtraction } from '../src/engine/schema.ts'
import { goldExtraction, whyWrongUntouched } from '../src/engine/score.ts'
import { SHIPPED_RULES, type Decision } from '../src/engine/types.ts'
import { book, idx } from './load.ts'

describe('the printed quote and the rule preview', () => {
  it('prioritizes an exact request ID over part number fragments and searches mapped parts too', () => {
    const search = (term: string) => REQUESTS.filter(requestFilter(term, original)).map((r) => r.id)
    expect(search(' t12 ')).toEqual(['T12'])
    expect(search('TE-CT25-24D')).toContain('T02')
    expect(search('Lakeshore Water')).toContain('T12')
  })

  it('prints the two pump station lines and keeps the project reference for review', () => {
    const pump = 'T12'
    const quote = savedBatch.decisions.get(pump)!
    expect(quote.gates).toEqual(['order_cap'])
    expect(quote.total).toBe(29304)
    expect(quote.total - SHIPPED_RULES.orderCap).toBe(4304)
    expect(quote.lines.map((l) => l.qty)).toEqual([60, 10])
    const raised = preview({ ...SHIPPED_RULES, orderCap: 30000 }, false, original)
    expect(raised.decisions.size).toBe(REQUESTS.length)
    expect(raised.changes).toEqual([{ id: pump, from: 'held', to: 'review', gates: [], wrong: false }])
    expect(raised.decisions.get(pump)!.reviewReasons.join()).toContain('PS3-2026')
    expect(canApply(raised, SHIPPED_RULES)).toBe(true)
    expect(original.get(pump)!.lane).toBe('held')
    expect(canApply(raised, raised.rules)).toBe(false)
  })

  it('keeps a planted error out of the saved readings and blocks the wrong automatic quote', () => {
    const rules = trialRules({ ...SHIPPED_RULES, orderCap: 30000, substitutePolicy: 'hold' })
    expect(rules).toMatchObject({ orderCap: 30000, substitutePolicy: 'hold', marginFloorPct: 15 })
    const simulated = preview(rules, true, original)
    const clean = preview(rules, false, original)
    const id = PLANTED.requestId
    expect(simulated.changes.filter((c) => c.wrong).map((c) => c.id)).toEqual([id])
    expect(canApply(simulated, SHIPPED_RULES)).toBe(false)
    expect(canApply(clean, SHIPPED_RULES)).toBe(true)
    expect(clean.decisions.get(id)!.total - simulated.decisions.get(id)!.total).toBeCloseTo(252.72)
    expect(clean.records.get(id)).toBe(RECORDS.get(id))
    expect(original.get(id)!.lines[2].qty).toBe(20)
    expect(preview(SHIPPED_RULES, true, original).decisions.get(id)!.lane).toBe('held')
  })

  it('keeps all the recorded decisions and original counts', () => {
    expect(savedBatch.decisions).toEqual(original)
    expect(savedBatch.changes).toEqual([])
    expect(HEADLINE.all).toMatchObject(savedBatch.lanes)
    expect(HEADLINE.held_out).toMatchObject({ requests: 12, linesRight: 30, linesTotal: 33 })
    expect(original.get('H05')!.lines.map((l) => l.qty)).toEqual([2000, 500])
  })
})

describe('the request editor', () => {
  it('clears only the new customer gate for a returning buyer at the same price', () => {
    const received = REQUESTS[0].received
    const original = quoteInput(winEmail, received, SHIPPED_RULES).d
    const repeat = quoteInput({ ...winEmail, account: returningBuyer }, received, SHIPPED_RULES).d
    const relaxed = quoteInput(winEmail, received, { ...SHIPPED_RULES, newCustomerGate: false }).d
    expect(original.gates).toEqual(['new_customer'])
    for (const d of [repeat, relaxed]) {
      expect(d.gates).toEqual([])
      expect(d.lane).toBe('review')
      expect(d.lines).toEqual(original.lines)
      expect(d.total).toBe(original.total)
    }
  })

  it('actually re-prices an edited belt quantity, rejects a different size and respects a lower limit', () => {
    const quote = (text: string, orderCap = 25000) =>
      quoteInput({ ...winEmail, text, account: returningBuyer }, REQUESTS[0].received, { ...SHIPPED_RULES, orderCap }).d
    expect(quote(winEmail.text.replace('Qty 12', 'Qty 30')).lines[1]).toMatchObject({ qty: 30, extended: 684, priceSource: 'tier' })
    expect(quote(winEmail.text.replace('A48', 'A49')).lines[1].extended).toBeNull()
    expect(quote(winEmail.text, 1000).gates).toEqual(['order_cap'])
  })

  for (const sample of samples) {
    it(`reads ${sample.name} locally and never releases it automatically`, () => {
      const buyer = idx.accounts.find((a) => a.id === sample.account)
      const req = {
        ...REQUESTS[0],
        id: 'YOU',
        subject: '',
        body: sample.text,
        from: 'test@' + (buyer?.domain ?? 'unknown.example'),
      }
      const { d } = decideReading(req, idx, SHIPPED_RULES)
      expect(d.lane).not.toBe('untouched')
      if (sample.source) {
        expect(d.lane).toBe('held')
        expect(d.unresolved).toEqual([])
        expect(d.gates).toEqual(['new_customer'])
        expect(d.lines.map((l) => [l.sku, l.qty, l.unitPrice, l.extended])).toEqual([
          ['KS-BRG-6203-2RS', 24, 18.50, 444],
          ['KS-VB-A48', 12, 24, 288],
          ['KS-GF-0125-S', 50, 2, 100],
          ['KS-MB-56C', 4, 84, 336],
        ])
        expect(d.total).toBe(1168)
      } else {
        expect(d.lines).toHaveLength(2)
        if (sample.name === 'Discount') {
          expect(d.gates).toContain('authorization')
          expect(d.lines.every((line) => line.extended === null)).toBe(true)
        } else expect(d.total).toBeGreaterThan(0)
      }
    })
  }
})

describe('positive evidence for each line', () => {
  const req = REQUESTS.find((r) => r.id === 'T06')!
  const key = KEY.get(req.id)!
  const wrong = (d: Decision) => whyWrongUntouched(d, key, req.from, book)

  it('refuses swapped references even with the same prices, parts and totals', () => {
    const d = structuredClone(original.get(req.id)!)
    const [a, b] = d.lines
    const first = a.ref
    a.ref = b.ref
    b.ref = first
    expect(wrong(d)).toBeTruthy()
  })

  it('refuses missing dates and a total that cannot be checked', () => {
    const d = original.get(req.id)!
    expect(wrong({ ...d, readyBy: null })).toBeTruthy()
    expect(wrong({ ...d, total: NaN })).toBeTruthy()
    const copy = structuredClone(d)
    copy.lines[0].readyDate = null
    expect(wrong(copy)).toBeTruthy()
    copy.lines[0].readyDate = '2026-02-30'
    expect(wrong(copy)).toContain('verifiable ready date')
  })

  it('does not match a part inside a longer written identifier', () => {
    const ex = goldExtraction(key)
    const body = req.body.replace(ex.lines[0].ref, ex.lines[0].ref + '-X')
    for (const kind of ['part_number', 'description'] as const) {
      ex.lines[0].ref_kind = kind
      const result = decide({ ...req, body }, ex, idx, SHIPPED_RULES)
      expect(result.lane).toBe('held')
      expect(result.lines[0].sku).toBeNull()
    }
  })

  it('does not count the same read twice or silently accept a different schema', () => {
    const extra = { ...key, lines: [...key.lines, key.lines[0]] }
    const score = scoreRequest(req, RECORDS.get(req.id)!, original.get(req.id)!, extra, idx)
    expect(score.extractionLinesRight).toBe(extra.lines.length - 1)
    expect(validateExtraction({ ...goldExtraction(key), schema_version: 'unknown' }).ok).toBe(false)
  })
})

it('changing only the floor clears all six gates on T20 but cannot release the underquote', () => {
  const id = PLANTED.requestId
  const initial = preview(SHIPPED_RULES, true, original)
  expect(initial.rules.marginFloorPct).toBe(18)
  expect(initial.decisions.get(id)).toMatchObject({ gates: ['margin'], lane: 'held', total: 964.08 })
  const lowered = preview(trialRules(SHIPPED_RULES), true, original)
  expect(lowered.rules).toEqual({ ...SHIPPED_RULES, marginFloorPct: 15 })
  expect(lowered.decisions.get(id)).toMatchObject({ gates: [], lane: 'untouched', total: 964.08, reviewReasons: [], unresolved: [] })
  expect(lowered.changes.filter((c) => c.wrong).map((c) => c.id)).toEqual([id])
  expect(canApply(lowered, SHIPPED_RULES)).toBe(false)
  expect(original.get(id)!.total).toBe(1216.80)
})
