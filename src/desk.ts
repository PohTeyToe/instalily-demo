import { HEADLINE, IDX, KEY, PLANTED, RECORDS, REQUESTS, ROWS } from './data.ts'
import { replay, type ExtractionRecord } from './engine/pipeline.ts'
import type { Decision, Rules } from './engine/types.ts'

export const original = new Map(ROWS.map((r) => [r.id, r.decision]))
const readings = new Map(RECORDS)
const saved = RECORDS.get(PLANTED.requestId)!
const mistake: ExtractionRecord = {
  ...saved,
  final: 'small',
  escalation: null,
  small: {
    ...saved.small,
    model: 'Mock misread',
    raw: JSON.stringify(PLANTED.extraction, null, 2),
    extraction: PLANTED.extraction,
  },
}
readings.set(PLANTED.requestId, mistake)

// Only the rehearsal gets the invented reading. Apply commits rules alone.
export function preview(rules: Rules, planted: boolean, baseline: Map<string, Decision>) {
  const records = planted ? readings : RECORDS
  const lanes = new Map([...baseline].map(([id, d]) => [id, d.lane]))
  return { rules, records, planted, ...replay(REQUESTS, records, KEY, IDX, rules, lanes) }
}
export type Batch = ReturnType<typeof preview>
export const savedBatch = preview(HEADLINE.rules, false, original)
export const sameRules = (a: Rules, b: Rules) =>
  a.marginFloorPct === b.marginFloorPct &&
  a.orderCap === b.orderCap &&
  a.newCustomerGate === b.newCustomerGate &&
  a.substitutePolicy === b.substitutePolicy

export function canApply(batch: Batch, current: Rules) {
  return !sameRules(batch.rules, current) && batch.wrongUntouched === 0
}

// This request hits the cap alone. Even above it, the buyer's extra instructions need a person.
export const pump = ROWS.find((r) => r.decision.gates.includes('order_cap'))!.id
export const capAbove = (total: number) => Math.ceil(total / 1000) * 1000

export function trialRules(draft: Rules) {
  const example = original.get(PLANTED.requestId)!
  return { ...draft, marginFloorPct: Math.min(draft.marginFloorPct, Math.floor(example.marginPct!)) }
}

export function requestFilter(query: string, decisions: Map<string, Decision>) {
  const term = query.trim().toLowerCase()
  const id = term.toUpperCase()
  return (r: (typeof REQUESTS)[number]) => {
    if (decisions.has(id)) return r.id === id
    const d = decisions.get(r.id)!
    return [r.id, r.subject, r.body, d.accountName, ...d.lines.map((l) => l.sku)].join(' ').toLowerCase().includes(term)
  }
}
