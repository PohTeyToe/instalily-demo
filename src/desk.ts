import samples from '../data/samples.json' with { type: 'json' }
import { ACCOUNTS, HEADLINE, IDX, KEY, PLANTED, RECORDS, REQUESTS, ROWS } from './data.ts'
import { decideReading, replay, type ExtractionRecord } from './engine/pipeline.ts'
import { readRequest } from './engine/reader.ts'
import type { Decision, QuoteRequest, Rules } from './engine/types.ts'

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

// The printer and editable examples use the same parser, catalog and gates.
// These are live previews, kept out of the scored set of recorded readings.
export type Input = { text: string; account: string }
export const winEmail = samples.find((s) => s.source)!
export const returningBuyer = ACCOUNTS.find((a) => !a.isNew)!.id

/** Toronto wall-clock time now, as the engine's ISO `received`. */
export function nowToronto(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).replace(' ', 'T')
}

function senderFor(accountId: string): string {
  const a = ACCOUNTS.find((x) => x.id === accountId)
  return a ? `buyer@${a.domain}` : 'buyer@newco-visitor.example'
}

function requestOf(text: string, accountId: string, received: string): QuoteRequest {
  return {
    id: 'YOU',
    set: 'tuning',
    channel: 'email',
    received,
    from: senderFor(accountId),
    subject: 'Your request',
    body: text,
    mock: true,
  }
}

export function quoteInput({ text, account }: Input, received: string, rules: Rules) {
  const reading = readRequest(text, received, IDX)
  const d = decideReading(requestOf(text, account, received), reading.extraction, IDX, rules, 'plain reader', reading.doubts)
  return { reading, d }
}
