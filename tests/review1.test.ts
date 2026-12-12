// Regression tests for review round 1. Each one failed before its fix.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decide } from '../src/engine/decide.ts'
import { datesIn } from '../src/engine/dates.ts'
import { decideRecord } from '../src/engine/pipeline.ts'
import { goldExtraction, whyWrongUntouched } from '../src/engine/score.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { book, idx, keyById, recMap, requests } from './load.ts'

const req = (id: string) => requests.find((r) => r.id === id)!

describe('C1: a written deadline is not thrown away', () => {
  it('reads day-first and other date forms', () => {
    const at = '2026-11-19T09:00:00-05:00'
    expect(datesIn('Need before 23 Nov 2026', at).dates).toEqual(['2026-11-23'])
    expect(datesIn('on site by November 23rd', at).dates).toEqual(['2026-11-23'])
    expect(datesIn('by the 23rd of November, 2026', at).dates).toEqual(['2026-11-23'])
    expect(datesIn('Needed by: 2026-11-23', at).dates).toEqual(['2026-11-23'])
    expect(datesIn('need it Monday', at).dates).toEqual(['2026-11-23'])
    expect(datesIn('need it tomorrow', at).dates).toEqual(['2026-11-20'])
    expect(datesIn('by 11/23', at).dates).toEqual(['2026-11-23'])
  })
  it('does not read sizes as dates, and marks unclear timing as vague', () => {
    const at = '2026-11-19T09:00:00-05:00'
    expect(datesIn('10 x 1/2 NPT glands, 3/4" too', at)).toEqual({ dates: [], vague: false })
    expect(datesIn('by 3/4', at)).toEqual({ dates: [], vague: true })
    expect(datesIn('next Friday please', at)).toEqual({ dates: [], vague: true })
    expect(datesIn('asap', at)).toEqual({ dates: [], vague: true })
  })
  it("Codex's repro: H05 plus 'Need before 23 Nov 2026' is held for the date", () => {
    const r = { ...req('H05'), body: `${req('H05').body}\nNeed before 23 Nov 2026` }
    const d = decide(r, { ...goldExtraction(keyById.get('H05')!), required_by: '2026-11-23' }, idx, SHIPPED_RULES)
    expect(d.requiredBy).toBe('2026-11-23')
    expect(d.readyBy).toBe('2026-11-24')
    expect(d.gates).toContain('date')
    expect(d.lane).toBe('held')
  })
  it('holds a reader date that does not match the date written', () => {
    const r = { ...req('H05'), body: `${req('H05').body}\nNeed by 30 Nov 2026` }
    const d = decide(r, { ...goldExtraction(keyById.get('H05')!), required_by: '2026-11-23' }, idx, SHIPPED_RULES)
    expect(d.lane).toBe('held')
    expect(d.unresolved.join()).toMatch(/does not match a date in the request/)
  })
  it('holds a reader date when the text only says asap', () => {
    const r = { ...req('H05'), body: `${req('H05').body}\nasap please` }
    const d = decide(r, { ...goldExtraction(keyById.get('H05')!), required_by: '2026-11-24' }, idx, SHIPPED_RULES)
    expect(d.lane).toBe('held')
  })
  it('still drops a date the text never mentions (T10)', () => {
    const d = decideRecord(req('T10'), recMap().get('T10')!, idx, SHIPPED_RULES)
    expect(d.requiredBy).toBeNull()
    expect(d.lane).toBe('untouched')
  })
  it('sends a request for review when the reader skipped a written date', () => {
    const r = { ...req('H05'), body: `${req('H05').body}\nNeed by 30 Nov 2026` }
    const d = decide(r, goldExtraction(keyById.get('H05')!), idx, SHIPPED_RULES)
    expect(d.lane).toBe('review')
  })
})

describe('C2: the safety check compares prices and totals', () => {
  const t06 = () => decideRecord(req('T06'), recMap().get('T06')!, idx, SHIPPED_RULES)
  it('T06 as decided is right', () => {
    const d = t06()
    expect(d.lane).toBe('untouched')
    expect(whyWrongUntouched(d, keyById.get('T06')!, req('T06').from, book)).toBeNull()
  })
  it("Codex's repro: T06's first unit price at $0.01 is wrong", () => {
    const d = t06()
    d.lines[0] = { ...d.lines[0], unitPrice: 0.01 }
    expect(whyWrongUntouched(d, keyById.get('T06')!, req('T06').from, book)).toMatch(/line 1 priced 0.01/)
  })
  it('a total that does not add up is wrong', () => {
    const d = t06()
    d.total = d.total - 1
    expect(whyWrongUntouched(d, keyById.get('T06')!, req('T06').from, book)).toMatch(/^total/)
  })
})

describe('C3: the build runs the tests', () => {
  it('npm run build starts with the test run', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(pkg.scripts.build).toMatch(/^vitest run && /)
  })
})
