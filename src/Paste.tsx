// The visitor's own request: a plain reader in the browser fills the same
// quote-request/1 contract the models filled, and the same engine decides it
// under the current preview rules.
import { ACCOUNTS, REQUESTS } from './data.ts'
import type { Span, SpanKind } from './engine/reader.ts'
import { GATE_LABEL, EXTRACTION_SCHEMA_VERSION, type GateId } from './engine/types.ts'
import { Breakdown, Reasons, quoteValue } from './Detail.tsx'
import { LaneChip, WIN } from './ui.tsx'

import samples from '../data/samples.json'
import { winEmail, type Batch, type Input, type quoteInput } from './desk.ts'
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

export function Paste({ batch, browse, draft, setDraft, quote }: {
  batch: Batch
  browse: (options: Browse) => void
  draft: Input
  setDraft: (input: Input) => void
  quote: ReturnType<typeof quoteInput>
}) {
  const { text, account } = draft
  const example = text === winEmail.text
  const { reading, d } = quote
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
        <div className="samples" role="group" aria-label="Sample requests">
          {samples.map((s) => (
            <button key={s.name} aria-pressed={text === s.text} onClick={() => setDraft(s)}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="compose">
          <div className="controls">
            <div className="label-row">
              <b>Incoming request</b>
              {example && (
                <a className="text" href={winEmail.source} target="_blank" rel="noreferrer">
                  Win’s sample ↗
                </a>
              )}
            </div>
            <label>
              Mock buyer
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
            <small>Local parser. Mock prices. Human review required. No answer key.</small>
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
                      <p>I couldn’t match an item and quantity. Try the cable example.</p>
                      <button className="text" onClick={() => setDraft(cable)}>
                        Try a cable order →
                      </button>
                    </div>
                    {d.gates.map((g) => (
                      <small key={g}>Also held · {GATE_LABEL[g]}</small>
                    ))}
                  </>
                ) : (
                  <Reasons d={d} editor />
                )}
                {d.lines.length > 0 && <Breakdown d={d} />}
                <details>
                  <summary>What the parser found</summary>
                  {d.lines.length === 0 && <Reasons d={d} editor />}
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
          · {REQUESTS.length} saved requests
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
        <small>One quote can hit several gates{batch.planted ? ' with the mock misread' : ''}.</small>
      </div>
    </section>
  )
}
