// The visitor's own request: the local grammar and saved readings
// share pricing, inventory and gate rules.
import { ACCOUNTS, CATALOG, PLANTED, REQUESTS } from './data.ts'
import type { Span, SpanKind } from './engine/reader.ts'
import { GATES, GATE_LABEL } from './engine/types.ts'
import { Breakdown, Reasons, quoteValue } from './Detail.tsx'
import { LaneChip, WIN } from './ui.tsx'

import samples from '../data/samples.json'
import { winEmail, type Batch, type Input, type quoteInput } from './desk.ts'
import type { Browse } from './Queue.tsx'

const cable = samples.find((s) => s.name === 'Cable')!

const KIND_LABEL: Record<SpanKind, string> = {
  courtesy: 'greeting or sign-off',
  part: 'part number',
  desc: 'description',
  qty: 'quantity',
  date: 'date',
  auth: 'price or approval claim',
  ask: 'other ask',
  declined: 'declined part',
  unplaced: 'not placed, so a person checks',
}

const examples = [
  ['6203-2RS bearings', '12 6203-2RS bearings'],
  ['A48 belts', '3 A48 belts'],
  ['Shielded cable', '500 ft of 4 conductor 18 gauge shielded cable'],
  ['M20 glands', '20 M20 nylon cable glands'],
]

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
  function addItem(line: string) {
    const preset = samples.some((s) => s.text === text)
    const body = preset || !text.trim() ? line : text.trimEnd() + '\n' + line
    setDraft({ account, text: body })
  }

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
                {d.lines.length && text.trim() ? quoteValue(d) + (d.marginPct == null ? '' : ' · Mock price') : 'Updates as you type · Browser only'}
              </small>
              <button className="text" disabled={!text} onClick={() => setDraft({ ...draft, text: '' })}>
                Clear
              </button>
            </div>
            <small>Sign-offs use a short list of names. Other words hold the quote.</small>
            <small>Mock distributor · {CATALOG.length} parts · Add a line</small>
            <div className="examples" role="group" aria-label="Add a catalog item">
              {examples.map(([name, line]) => (
                <button key={name} title={line} onClick={() => addItem(line)}>{name}</button>
              ))}
            </div>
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
                      <p>{d.unresolved[0] ?? 'I couldn’t match an item and quantity.'}</p>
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
                {d.lines.length > 0 && <Breakdown d={d} editor />}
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
                  <small>Local parser. Review required. No answer key.</small>
                  <pre>{JSON.stringify(reading.extraction, null, 2)}</pre>
                </details>
              </>
            ) : (
              <p>Waiting for a request.</p>
            )}
          </div>
        </div>
        <details className="gate-browser" id="gates">
          <summary>Explore {REQUESTS.length} requests by gate {batch.planted && `· Planted misread in ${PLANTED.requestId}`}</summary>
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
          <small>Gates can overlap.</small>
        </details>
      </div>
    </section>
  )
}
