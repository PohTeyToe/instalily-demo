// The check that blocks a release: under the shipped rules, decided from the
// saved model output, no request goes out untouched with a wrong line,
// quantity, price or date. Also: the page and data/decisions.json agree.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildAll, decideRecord } from '../src/engine/pipeline.ts'
import { goldExtraction, whyWrongUntouched } from '../src/engine/score.ts'
import { decide } from '../src/engine/decide.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { book, idx, key, keyById, readDecisions, readRecords, recMap, requests } from './load.ts'

const records = readRecords()
const recById = recMap()
const decisions = readDecisions()

describe('no wrong quote is sent untouched', () => {
  it('has a saved extraction for every request', () => {
    expect(records.length).toBe(requests.length)
    for (const r of records) expect(r.small.model).toBe('gemma4:e4b-it-qat')
  })
  for (const req of requests) {
    it(`${req.id}`, () => {
      const d = decideRecord(req, recById.get(req.id)!, idx, SHIPPED_RULES)
      expect(whyWrongUntouched(d, keyById.get(req.id)!, req.from, book)).toBeNull()
    })
  }
})

describe('data/decisions.json is current', () => {
  it('preserves every decision, line, score and headline from the 48-request run at 9dad8ba', () => {
    // Independent of the generated JSON so regenerating it cannot bless a changed result.
    const run = buildAll(requests, records, key, idx)
    expect(run.rows).toHaveLength(48)
    expect(createHash('sha256').update(JSON.stringify(run)).digest('hex')).toBe(
      'fd7218aec10ab355f87e131269272cbe52205474653941580250b00755b14594',
    )
  })

  it('matches a fresh build from the saved extractions', () => {
    const { rows } = buildAll(requests, records, key, idx)
    expect(JSON.parse(JSON.stringify(rows))).toEqual(decisions)
  })
})

// Tuning and trap requests. The held-out set is scored, never tuned against:
// on its own key lines the engine misses two plural descriptions ("bus
// couplers", "reflectors to go with them"), left as measured. They stay held,
// so no wrong quote can go out from them.
describe('the answer key is consistent with the engine (tuning and trap sets)', () => {
  for (const req of requests.filter((r) => r.set !== 'held_out')) {
    it(`${req.id} lands where it was designed to from the key's own lines`, () => {
      const k = keyById.get(req.id)!
      const d = decide(req, goldExtraction(k), idx, SHIPPED_RULES)
      expect({ lane: d.lane, gates: [...d.gates].sort(), unresolved: d.unresolved.length }).toEqual({
        lane: k.intended.lane,
        gates: [...k.intended.gates].sort(),
        unresolved: k.intended.unresolved,
      })
    })
  }
})

describe('the held-out misses are the known ones', () => {
  it('only H02 and H09 differ from the key, and both stay held', () => {
    const off = requests
      .filter((r) => r.set === 'held_out')
      .map((r) => ({ r, k: keyById.get(r.id)!, d: decide(r, goldExtraction(keyById.get(r.id)!), idx, SHIPPED_RULES) }))
      .filter(({ k, d }) => d.lane !== k.intended.lane || d.unresolved.length !== k.intended.unresolved || [...d.gates].sort().join() !== [...k.intended.gates].sort().join())
    expect(off.map((o) => o.r.id)).toEqual(['H02', 'H09'])
    for (const o of off) expect(o.d.lane).toBe('held')
  })
})

describe('the check catches a misread that passes every code guard', () => {
  it('blocks a 15% floor once T20 is read as 2 aux blocks instead of 2 boxes of 10', async () => {
    const { replay } = await import('../src/engine/pipeline.ts')
    const planted = JSON.parse(readFileSync(new URL('../data/planted.json', import.meta.url), 'utf8'))
    const base = recById.get('T20')!
    const recs = new Map(recById).set('T20', { ...base, final: 'small', escalation: null, small: { ...base.small, extraction: planted.extraction } })
    const baseline = new Map(decisions.map((r) => [r.id, r.decision.lane]))
    const keyMap = new Map(key.map((k) => [k.id, k]))
    expect(replay(requests, recs, keyMap, idx, SHIPPED_RULES, baseline).wrongUntouched).toBe(0)
    const at15 = replay(requests, recs, keyMap, idx, { ...SHIPPED_RULES, marginFloorPct: 15 }, baseline)
    expect(at15.changes.filter((c) => c.wrong).map((c) => c.id)).toEqual(['T20'])
  })
})
