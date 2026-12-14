// The visitor's own request: a plain reader in the browser fills the same
// quote-request/1 contract the models filled, and the same engine decides it
// under the current preview rules.
import { useMemo, useState } from 'react'
import { ACCOUNTS, IDX, REQUESTS } from './data.ts'
import { decideReading } from './engine/pipeline.ts'
import { readRequest, type Span, type SpanKind } from './engine/reader.ts'
import { GATE_LABEL, EXTRACTION_SCHEMA_VERSION, type GateId, type QuoteRequest } from './engine/types.ts'
import { Breakdown, Reasons, quoteValue } from './Detail.tsx'
import { LaneChip, WIN } from './ui.tsx'

import samples from '../data/samples.json'
import type { Batch } from './desk.ts'
import type { Browse } from './Queue.tsx'

const cable = samples.find((s) => s.name === 'Cable')!

const KIND_LABEL: Record<SpanKind, string> = {
  part: 'part number',
  desc: 'description',
  qty: 'quantity',
  date: 'date',
  auth: 'price or approval claim',
  ask: 'other ask',
  declined: 'declined part',
  unplaced: 'not placed, so a person checks',
}

const GATES: GateId[] = ['margin', 'new_customer', 'non_stock', 'order_cap', 'authorization', 'date']

/** Toronto wall-clock time now, as the engine's ISO `received`. */
function nowToronto(): string {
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

function Marked({ text, spans }: { text: string; spans: Span[] }) {
  const out: React.ReactNode[] = []
  let at = 0
  spans.forEach((s, i) => {
    if (s.start > at) out.push(text.slice(at, s.start))
    out.push(
      <mark key={i} className={`mk mk-${s.kind}`} title={KIND_LABEL[s.kind]}>
        {text.slice(s.start, s.end)}
      </mark>,
    )
    at = s.end
  })
  out.push(text.slice(at))
  return <pre className="marked">{out}</pre>
}

export function Paste({ batch, browse }: { batch: Batch; browse: (options: Browse) => void }) {
  const [draft, setDraft] = useState({ text: samples[0].text, account: samples[0].account })
  const { text, account } = draft
  const [received] = useState(nowToronto)
  const example = text === samples[0].text
  const reading = useMemo(() => readRequest(text, received, IDX), [text, received])
  const d = decideReading(
    requestOf(text, account, received),
    reading.extraction,
    IDX,
    batch.rules,
    'plain reader',
    reading.doubts,
  )
  const kinds = [...new Set(reading.spans.map((s) => s.kind))]

  return (
    <section id="paste" className="band">
      <div className="wrap">
        <div className="kicker">
          <a href={WIN} target="_blank" rel="noreferrer">
            InstaLILY Win ↗
          </a>{' '}
          <i /> {GATES.length} gates
        </div>
        <h2>Paste your own request</h2>
        <p>Edit Win’s sample email or ask the mock desk for a different part.</p>
        <div className="samples" role="group" aria-label="Sample requests">
          {samples.map((s) => (
            <button key={s.name} aria-pressed={text === s.text && account === s.account} onClick={() => setDraft(s)}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="compose">
          <div className="controls">
            <div className="label-row">
              <b>Incoming request</b>
              {example && (
                <a className="text" href={samples[0].source} target="_blank" rel="noreferrer">
                  Win’s mock email ↗
                </a>
              )}
            </div>
            <label>
              Buyer
              <select value={account} onChange={(e) => setDraft({ ...draft, account: e.target.value })}>
                {ACCOUNTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.isNew ? ' (new)' : ''}
                  </option>
                ))}
                <option value="NEW">No account yet</option>
              </select>
            </label>
            <label>
              Request
              <textarea
                rows={5}
                value={text}
                placeholder="Ask for a part and quantity"
                spellCheck={false}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              />
            </label>
            <div className="label-row">
              <small aria-live="polite">
                {d.lines.length && text.trim() ? quoteValue(d) + ' · Preview' : 'Updates as you type · Browser only'}
              </small>
              <button className="text" disabled={!text} onClick={() => setDraft({ ...draft, text: '' })}>
                Clear
              </button>
            </div>
            <small>A local parser reads your text. It always needs human review and has no answer key.</small>
          </div>
          <div className="outcomes">
            <div className="label-row" aria-live="polite">
              <b>Quote preview</b>
              {text.trim() && <LaneChip key={d.lane} lane={d.lane} />}
            </div>
            {text.trim() ? (
              <>
                {d.lines.length === 0 ? (
                  <>
                    <div className="unknown">
                      <b>No price available</b>
                      <p>
                        {example
                          ? 'Win prices these parts in its example. The mock electrical catalog has none of them.'
                          : 'I couldn’t match an item and quantity. Try the cable example.'}
                      </p>
                      <button className="text" onClick={() => setDraft(cable)}>
                        Try a cable order →
                      </button>
                    </div>
                    {d.gates.map((g) => (
                      <small key={g}>Also held · {GATE_LABEL[g]}</small>
                    ))}
                  </>
                ) : (
                  <Reasons d={d} />
                )}
                {d.lines.length > 0 && <Breakdown d={d} />}
                <details>
                  <summary>What the parser found</summary>
                  {d.lines.length === 0 && <Reasons d={d} />}
                  <Marked text={text} spans={reading.spans} />
                  <div className="legend">
                    {kinds.map((k) => (
                      <mark key={k} className={'mk-' + k}>
                        {KIND_LABEL[k]}
                      </mark>
                    ))}
                  </div>
                  <small>{EXTRACTION_SCHEMA_VERSION}</small>
                  <pre>{JSON.stringify(reading.extraction, null, 2)}</pre>
                </details>
              </>
            ) : (
              <p>Waiting for a request.</p>
            )}
          </div>
        </div>
        <div className="gate-key">
          <a href={WIN} target="_blank" rel="noreferrer">
            Win’s gates ↗
          </a>{' '}
          · Explore holds across the {REQUESTS.length} saved requests
        </div>
        <div className="gates">
          {GATES.map((gate) => {
            const count = [...batch.decisions.values()].filter((d) => d.gates.includes(gate)).length
            return (
              <button key={gate} disabled={!count} onClick={() => browse({ batch, gate, name: 'Rule preview' })}>
                <span>{GATE_LABEL[gate]}</span>
                <b>
                  {count}
                  {count > 0 && ' ↗'}
                </b>
              </button>
            )
          })}
        </div>
        <small>A quote can hit several gates. Counts follow the preview{batch.planted ? ' with the mock misread' : ''}.</small>
      </div>
    </section>
  )
}
