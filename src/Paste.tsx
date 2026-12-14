// The visitor's own request: a plain reader in the browser fills the same
// quote-request/1 contract the models filled, and the same engine decides it
// under the rules on the board.
import { useMemo, useState } from 'react'
import { ACCOUNTS, IDX, REQUESTS } from './data.ts'
import { decideReading } from './engine/pipeline.ts'
import { readRequest, type Span, type SpanKind } from './engine/reader.ts'
import { GATE_LABEL, type Decision, type GateId, type QuoteRequest, type Rules } from './engine/types.ts'
import { LaneChip, fmtMoney } from './ui.tsx'

export const NEW_SENDER = 'buyer@newco-visitor.example'

export const SAMPLES = [
  {
    name: 'Part numbers, by Friday',
    from: 'A01',
    text: 'Hi, can you quote 12 x AC-PX18-08PO-Q and 12 KS-CS-M12-4S-05 cordsets?\nNeed them by Friday.\n\nThanks, Mei',
  },
  {
    name: 'Competitor parts, a price claim',
    from: 'A02',
    text: 'Morning,\nSwapping the Quellen starters on line 3. Pricing on 6 x QX-25-DC24 and 6 x QXO-250 please.\nYour rep said 30% off is fine on these.\n\nRaj',
  },
  {
    name: 'Plain words, no part numbers',
    from: 'A05',
    text: 'Need 300 ft of 4 conductor 18 AWG shielded cable and 20 M20 nylon cable glands for the washdown room.\nCan you deliver to the Caledon plant?',
  },
] as const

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
export function nowToronto(): string {
  const s = new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).replace(' ', 'T')
  return `${s}-05:00`
}

export function senderFor(accountId: string): string {
  const a = ACCOUNTS.find((x) => x.id === accountId)
  return a ? `buyer@${a.domain}` : NEW_SENDER
}

export function requestOf(text: string, accountId: string, received: string): QuoteRequest {
  return { id: 'YOU', set: 'tuning', channel: 'email', received, from: senderFor(accountId), subject: 'Your request', body: text, mock: true }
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

function gateWhy(d: Decision, g: GateId): string | null {
  const line = d.audit.find((a) => a.includes(`gate "${GATE_LABEL[g]}"`))
  return line ? line.slice(line.indexOf('":') + 3) : null
}

export interface Draft {
  text: string
  account: string
  received: string
}

/** Once placed, the YOU tile on the board follows whatever is in the box. */
export function Paste({ rules, draft, setDraft, onPlace, placed }: { rules: Rules; draft: Draft; setDraft: (d: Draft) => void; onPlace: () => void; placed: boolean }) {
  const { text, account, received } = draft
  const setText = (t: string) => setDraft({ ...draft, text: t })
  const setAccount = (a: string) => setDraft({ ...draft, account: a })
  const [run, setRun] = useState(0)

  const reading = useMemo(() => readRequest(text, received, IDX), [text, received])
  const d = useMemo(() => decideReading(requestOf(text, account, received), reading.extraction, IDX, rules, 'plain reader', reading.doubts), [text, account, received, reading, rules])
  const kinds = [...new Set(reading.spans.map((s) => s.kind))]

  const go = () => {
    setRun((n) => n + 1)
    onPlace()
  }

  return (
    <div className="paste">
      <div className="paste-in">
        <div className="samples" role="group" aria-label="Sample requests">
          {SAMPLES.map((s) => (
            <button
              key={s.name}
              type="button"
              className={text === s.text ? 'on' : ''}
              onClick={() => {
                setDraft({ ...draft, text: s.text, account: s.from })
                setRun((n) => n + 1)
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
        <label className="field">
          <span>From</span>
          <select value={account} onChange={(e) => setAccount(e.target.value)}>
            {ACCOUNTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{a.isNew ? ' (account opened this month)' : ''}
              </option>
            ))}
            <option value="NEW">Someone with no account</option>
          </select>
        </label>
        <label className="field">
          <span>Request</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} spellCheck={false} />
        </label>
        <div className="paste-go">
          <button type="button" className="go" onClick={go} disabled={!text.trim()}>
            {placed ? 'Quote it again' : 'Quote it and put it on the board'}
          </button>
          {placed && (
            <a href="#top" className="small">
              On the board as YOU, following this box
            </a>
          )}
        </div>
        <p className="fine">
          Read in your browser by a plain parser, not a model; the board's {REQUESTS.length} were read by Gemma 4. Pattern code can't vouch for free text, so its best lane is After review, and anything it can't account for, or a request that changes itself ("scratch that"), holds it with a wavy underline. Apply's wrong-quote check covers the {REQUESTS.length}, which have an answer key; yours has none. Kestrel's catalog is made up: it knows
          part numbers like AC-PX18-08PO-Q, Quellen and Brackmoor numbers like QX-25-DC24, and plain words like "M20 nylon cable glands".
        </p>
      </div>

      <div className="paste-out" key={run} aria-live="polite">
        <div className="step" style={{ '--i': 0 } as React.CSSProperties}>
          <h3>
            <span className="step-n">1</span> Read
          </h3>
          <Marked text={text} spans={reading.spans} />
          {kinds.length > 0 && (
            <p className="legend-row">
              {kinds.map((k) => (
                <span key={k} className={`mk mk-${k}`}>{KIND_LABEL[k]}</span>
              ))}
            </p>
          )}
          <details className="contract">
            <summary>The contract it filled: quote-request/1</summary>
            <pre>{JSON.stringify(reading.extraction, null, 2)}</pre>
          </details>
        </div>

        <div className="step" style={{ '--i': 1 } as React.CSSProperties}>
          <h3>
            <span className="step-n">2</span> Match and price
          </h3>
          {reading.doubts.length > 0 && d.lines.length > 0 && <p className="fine">The reader is unsure of this reading, so these numbers wait for a person.</p>}
          {d.lines.length === 0 ? (
            <p className="muted">No line it could quote.</p>
          ) : (
            <table className="mini">
              <thead>
                <tr>
                  <th>Asked for</th>
                  <th>Kestrel part</th>
                  <th className="num">Qty</th>
                  <th className="num">Unit</th>
                  <th className="num">Margin</th>
                  <th>Ready</th>
                </tr>
              </thead>
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.index} className={l.sku && l.unitPrice !== null ? '' : 'unres'}>
                    <td data-label="Asked for">{l.ref}</td>
                    <td data-label="Kestrel part">
                      {l.sku && l.unitPrice !== null ? (
                        <>
                          <span className="mono">{l.sku}</span>
                          <span className="how">{l.match === 'exact' ? 'exact' : l.match === 'xref' ? 'cross-reference' : l.match === 'description' ? 'by description' : 'substitute'}</span>
                        </>
                      ) : (
                        <span className="how bad-soft">{l.unresolvedReason}</span>
                      )}
                    </td>
                    <td data-label="Qty" className="num mono">{l.unitPrice !== null ? l.qty : ''}</td>
                    <td data-label="Unit" className="num mono">{l.unitPrice !== null ? fmtMoney(l.unitPrice) : ''}</td>
                    <td data-label="Margin" className="num mono">{l.marginPct !== null ? `${l.marginPct.toFixed(1)}%` : ''}</td>
                    <td data-label="Ready" className="mono">{l.readyDate ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {d.total > 0 && (
            <p className="total">
              Total <span className="mono">{fmtMoney(d.total)}</span>, margin <span className="mono">{d.marginPct?.toFixed(1)}%</span>
              {d.requiredBy && <>, needed by <span className="mono">{d.requiredBy}</span></>}
            </p>
          )}
        </div>

        <div className="step" style={{ '--i': 2 } as React.CSSProperties}>
          <h3>
            <span className="step-n">3</span> The {GATES.length} gates
          </h3>
          <ul className="gate-grid">
            {GATES.map((g) => {
              const why = d.gates.includes(g) ? gateWhy(d, g) : null
              return (
                <li key={g} className={why !== null ? 'lit' : ''}>
                  <span className="gate-dot" aria-hidden="true" />
                  <span>{GATE_LABEL[g]}</span>
                  {why !== null && <span className="gate-why">{why}</span>}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="step verdict" style={{ '--i': 3 } as React.CSSProperties}>
          <h3>
            <span className="step-n">4</span> Lane
          </h3>
          <LaneChip lane={d.lane} />
          <ul className="reasons">
            {d.unresolved.map((r) => (
              <li key={r}>Can't resolve {r}</li>
            ))}
            {d.gates.length > 0 && <li>Gate{d.gates.length > 1 ? 's' : ''}: {d.gates.map((g) => GATE_LABEL[g].toLowerCase()).join('; ')}</li>}
            {d.lane !== 'held' && d.reviewReasons.map((r) => <li key={r}>Review: {r}</li>)}
            {d.lane === 'untouched' && <li>Every line resolved, priced and dated; no gate fired.</li>}
          </ul>
        </div>
      </div>
    </div>
  )
}
