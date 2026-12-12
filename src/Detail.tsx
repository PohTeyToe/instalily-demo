import { useState, type ReactNode } from 'react'
import { BOOK, KEY, PLANTED, SET_LABEL, SKU } from './data.ts'
import type { ExtractionRecord } from './engine/pipeline.ts'
import { whyWrongUntouched } from './engine/score.ts'
import { GATE_LABEL, type Decision, type LineDecision, type QuoteRequest } from './engine/types.ts'
import { CHANNEL_LABEL, ChannelIcon, LaneChip, fmtDate, fmtMoney, fmtSecs } from './ui.tsx'

const MATCH_LABEL: Record<LineDecision['match'], string> = {
  exact: 'Exact part number',
  xref: 'Competitor cross-reference',
  description: 'Description',
  substitute: 'Substitute',
  none: 'Not resolved',
}

/** Split the request body into text and highlighted spans, one per line ref. */
function highlight(body: string, lines: LineDecision[], active: number | null, setActive: (n: number | null) => void): ReactNode[] {
  const lower = body.toLowerCase()
  const spans: { start: number; end: number; line: number; bad: boolean }[] = []
  for (const l of lines) {
    let from = 0
    let at = -1
    while ((at = lower.indexOf(l.ref.toLowerCase(), from)) >= 0) {
      const end = at + l.ref.length
      if (!spans.some((s) => at < s.end && end > s.start)) break
      from = at + 1
    }
    if (at >= 0) spans.push({ start: at, end: at + l.ref.length, line: l.index, bad: !!l.unresolvedReason })
  }
  spans.sort((a, b) => a.start - b.start)
  const out: ReactNode[] = []
  let pos = 0
  for (const s of spans) {
    if (s.start > pos) out.push(body.slice(pos, s.start))
    out.push(
      <mark
        key={s.start}
        className={`src${s.bad ? ' src-bad' : ''}${active === s.line ? ' is-active' : ''}`}
        onMouseEnter={() => setActive(s.line)}
        onMouseLeave={() => setActive(null)}
      >
        <sup>{s.line}</sup>
        {body.slice(s.start, s.end)}
      </mark>,
    )
    pos = s.end
  }
  out.push(body.slice(pos))
  return out
}

export function Detail({ req, rec, d, floor, onBack }: { req: QuoteRequest; rec: ExtractionRecord; d: Decision; floor: number; onBack?: () => void }) {
  const [active, setActive] = useState<number | null>(null)
  const key = KEY.get(req.id)!
  const wrongWhy = whyWrongUntouched(d, key, req.from, BOOK)
  const wrong = wrongWhy !== null
  const unitOf = (sku: string | null) => (sku ? SKU.get(sku)?.unit ?? 'each' : 'each')

  const erp = {
    note: 'Draft only. Not posted anywhere.',
    quote_for: d.accountName,
    account_id: d.accountId,
    request_id: req.id,
    status: d.lane === 'untouched' ? 'ready_to_send' : d.lane === 'review' ? 'awaiting_review' : 'held',
    required_by: d.requiredBy,
    ready_by: d.readyBy,
    lines: d.lines
      .filter((l) => l.extended !== null)
      .map((l) => ({ sku: l.sku, qty: l.qty, uom: unitOf(l.sku), unit_price: l.unitPrice, price_source: l.priceSource, ready: l.readyDate })),
    total: d.total,
  }

  return (
    <article className="detail" aria-label={`Request ${req.id}`}>
      {onBack && (
        <button type="button" className="back" onClick={onBack}>
          Back to the queue
        </button>
      )}
      <header className="detail-head">
        <div className="detail-title">
          <ChannelIcon channel={req.channel} />
          <h3>
            <span className="mono">{req.id}</span> {d.accountName}
          </h3>
          <LaneChip lane={d.lane} wrong={wrong} />
        </div>
        <p className="meta">
          {CHANNEL_LABEL[req.channel]} from <span className="mono">{req.from}</span>, {fmtDate(req.received)}{' '}
          {req.received.slice(11, 16)} · {SET_LABEL[req.set]} set · "{req.subject}"
        </p>
        {d.lane !== 'untouched' && (
          <p className="why-line">
            {d.lane === 'held' ? 'Held for ' : 'Goes to a person for '}
            {[...d.gates.map((g) => GATE_LABEL[g].toLowerCase()), ...(d.unresolved.length ? [`${d.unresolved.length} unresolved item${d.unresolved.length > 1 ? 's' : ''}`] : []), ...(d.gates.length || d.unresolved.length ? [] : d.reviewReasons)].join('; ')}.
          </p>
        )}
      </header>

      <div className="split">
        <section className="pane-source" aria-label="Request as received">
          <h4>As received</h4>
          <pre className="body">{highlight(req.body, d.lines, active, setActive)}</pre>
          <p className="hint">Each highlight is where the reader found a line. Its number matches the row in the table.</p>
        </section>

        <section className="pane-lines" aria-label="Lines">
          <h4>Lines</h4>
          <table className="lines">
            <thead>
              <tr>
                <th>#</th>
                <th>Asked for</th>
                <th>Resolved to</th>
                <th className="num">Qty</th>
                <th className="num">Unit price</th>
                <th className="num">Margin</th>
                <th>Ready</th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((l) => (
                <tr
                  key={l.index}
                  className={`${active === l.index ? 'is-active' : ''}${l.flags.length || l.unresolvedReason ? ' flagged' : ''}`}
                  onMouseEnter={() => setActive(l.index)}
                  onMouseLeave={() => setActive(null)}
                >
                  <td data-label="#" className="mono"><div className="cell">{l.index}</div></td>
                  <td data-label={`Line ${l.index}, asked for`} className={`asked${/\s/.test(l.ref) ? '' : ' pn'}`}><div className="cell">{l.ref}</div></td>
                  <td data-label="Resolved to"><div className="cell">
                    {l.unresolvedReason ? (
                      <span className="unres">
                        {l.unresolvedReason}
                        {l.candidates.length > 0 && (
                          <span className="cands">
                            {l.candidates.map((c) => (
                              <span key={c} className="mono">{c}</span>
                            ))}
                          </span>
                        )}
                      </span>
                    ) : (
                      <>
                        <span className="mono sku">{l.sku}</span>
                        <span className={`how how-${l.match}`}>{MATCH_LABEL[l.match]}</span>
                      </>
                    )}
                  </div></td>
                  <td data-label="Qty" className="num mono"><div className="cell">
                    {l.unresolvedReason ? '' : `${l.qty.toLocaleString('en-CA')}${unitOf(l.sku) === 'ft' ? ' ft' : ''}`}
                  </div></td>
                  <td data-label="Unit price" className="num"><div className="cell">
                    {l.unitPrice !== null && (
                      <>
                        <span className="mono">{l.unitPrice.toFixed(2)}</span>
                        <span className="src-tag">{l.priceSource}</span>
                      </>
                    )}
                  </div></td>
                  <td data-label="Margin" className={`num mono${l.marginPct !== null && l.marginPct < floor ? ' low' : ''}`}><div className="cell">
                    {l.marginPct !== null ? `${l.marginPct.toFixed(1)}%` : ''}
                  </div></td>
                  <td data-label="Ready" className={l.flags.includes('date') ? 'late' : ''}><div className="cell">
                    {l.readyDate ? (
                      <>
                        <span className="mono">{fmtDate(l.readyDate)}</span>
                        <span className="from">{l.fromBranch}</span>
                      </>
                    ) : l.flags.includes('non_stock') ? (
                      <span className="from">special order</span>
                    ) : null}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="panel" aria-label="Decision">
            <div className="panel-row">
              <span className="panel-k">Found</span>
              <span>
                {d.lines.filter((l) => l.extended !== null).length} of {d.lines.length} {d.lines.length === 1 ? 'line' : 'lines'} priced, {fmtMoney(d.total)}
                {d.marginPct !== null && <>, margin {d.marginPct.toFixed(1)}%</>}{d.readyBy && <>, ready {fmtDate(d.readyBy)}</>}.{' '}
                {d.requiredBy ? <>Customer needs it by {fmtDate(d.requiredBy)}.</> : <>No date asked for.</>}
              </span>
            </div>
            <div className="panel-row">
              <span className="panel-k">Could not resolve</span>
              <span>{d.unresolved.length ? d.unresolved.join('; ') : 'Nothing.'}</span>
            </div>
            <div className="panel-row">
              <span className="panel-k">Why</span>
              <span>
                {d.gates.length === 0 && d.unresolved.length === 0 && d.reviewReasons.length === 0 && 'No gate fired and nothing needs a person, so it goes out as drafted.'}
                {d.gates.length > 0 && (
                  <ul className="gates">
                    {d.gates.map((g) => (
                      <li key={g}>
                        <strong>{GATE_LABEL[g]}</strong>
                        {': '}
                        {d.audit.find((a) => a.includes(`gate "${GATE_LABEL[g]}"`))?.split('": ')[1]}
                      </li>
                    ))}
                  </ul>
                )}
                {d.gates.length === 0 && d.unresolved.length > 0 && 'Something could not be resolved. It escalates instead of guessing.'}
                {d.reviewReasons.length > 0 && (
                  <span className="review-why">
                    {d.lane === 'review' ? 'A person checks before it goes: ' : 'Also for the reviewer: '}
                    {d.reviewReasons.join('; ')}.
                  </span>
                )}
              </span>
            </div>
            {wrong && (
              <div className="panel-row wrong-row">
                <span className="panel-k">Would send wrong</span>
                <span>This quote would go out untouched and the answer key disagrees: {wrongWhy}.</span>
              </div>
            )}
          </div>

          <div className="reader">
            <h4>Who read it</h4>
            {rec.small.model.startsWith('planted') ? (
              <p className="planted-note">{PLANTED.what} {PLANTED.why}</p>
            ) : (
              <p>
                <span className="mono">{rec.small.model}</span> read it first: {fmtSecs(rec.small.ms)}, {rec.small.tokensIn} tokens in,{' '}
                {rec.small.tokensOut} out{rec.small.valid ? '.' : `, output failed the schema (${rec.small.errors.join('; ')}).`}
              </p>
            )}
            {rec.small.model.startsWith('planted') ? null : rec.escalation ? (
              <p>
                Code escalated to <span className="mono">{rec.escalation.call.model}</span> because{' '}
                {rec.escalation.reason.replace(/^unresolved: /, 'a line was unresolved: ').replace(/^schema: /, 'the output failed the schema: ')}.{' '}
                {fmtSecs(rec.escalation.call.ms)}, {rec.escalation.call.tokensOut} tokens out.{' '}
                {rec.final === 'large' ? 'Its output was used.' : 'Its output failed too.'}
              </p>
            ) : (
              <p>No escalation: the output passed the schema and every line resolved.</p>
            )}
          </div>

          <details className="fold">
            <summary>Audit lines ({d.audit.length})</summary>
            <pre className="audit">{d.audit.join('\n')}</pre>
          </details>
          <details className="fold">
            <summary>Quote JSON for the ERP (not posted anywhere)</summary>
            <pre className="json">{JSON.stringify(erp, null, 2)}</pre>
          </details>
          <details className="fold">
            <summary>Raw reader output</summary>
            <pre className="json">{rec.final === 'large' ? rec.escalation!.call.raw : rec.small.raw}</pre>
          </details>
        </section>
      </div>
    </article>
  )
}
