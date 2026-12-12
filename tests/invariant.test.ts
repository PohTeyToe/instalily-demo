// The check that blocks a release: under the shipped rules, decided from the
// saved model output, no request goes out untouched with a wrong line,
// quantity or date. Also: the page and data/decisions.json agree.
import { describe, expect, it } from 'vitest'
import { buildAll, decideRecord } from '../src/engine/pipeline.ts'
import { goldExtraction, wrongSentUntouched } from '../src/engine/score.ts'
import { decide } from '../src/engine/decide.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { idx, key, keyById, readDecisions, readRecords, recMap, requests } from './load.ts'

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
      expect(wrongSentUntouched(d, keyById.get(req.id)!)).toBe(false)
    })
  }
})

describe('data/decisions.json is current', () => {
  it('matches a fresh build from the saved extractions', () => {
    const { rows } = buildAll(requests, records, key, idx)
    expect(JSON.parse(JSON.stringify(rows))).toEqual(decisions)
  })
})

describe('the answer key is consistent with the engine', () => {
  for (const req of requests) {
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
