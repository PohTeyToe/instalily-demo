import { useState, type ReactNode } from 'react'
import { BOOK, KEY, PLANTED, SET_LABEL, SKU } from './data.ts'
import type { ExtractionRecord } from './engine/pipeline.ts'
import { whyWrongUntouched } from './engine/score.ts'
import { GATE_LABEL, type Decision, type LineDecision, type QuoteRequest } from './engine/types.ts'
import { CHANNEL_LABEL, dollars, LaneChip, fmtDate, fmtMoney, fmtSecs } from './ui.tsx'

const MATCH_LABEL: Record<LineDecision['match'], string> = {
  exact: 'Exact part number',
  xref: 'Mock competitor cross-reference',
  description: 'Description',
  substitute: 'Substitute',
  none: 'Not resolved',
}

/** Split the request body into text and highlighted spans, one per line ref. */
function highlight(
  body: string,
  lines: LineDecision[],
  active: number | null,
  setActive: (n: number | null) => void,
): ReactNode[] {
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
        title={`Line ${s.line}`}
        className={`src${s.bad ? ' src-bad' : ''}${active === s.line ? ' is-active' : ''}`}
        onMouseEnter={() => setActive(s.line)}
        onMouseLeave={() => setActive(null)}
      >
        {body.slice(s.start, s.end)}
      </mark>,
    )
    pos = s.end
  }
  out.push(body.slice(pos))
  return out
}

export function quoteValue(d: Decision) {
  if (!d.lines.some((l) => l.extended !== null)) return 'Unpriced'
  return (d.lines.some((l) => l.extended === null) ? 'Priced lines only · ' : '') + dollars(d.total)
}

export function Breakdown({ d, select, editor }: { d: Decision; editor?: boolean; select?: (n: number | null) => void }) {
  const showYear = d.requiredYearInferred || (!!d.requiredBy && d.readyBy?.slice(0, 4) !== d.requiredBy.slice(0, 4))
  return (
    <div className="breakdown">
      <div className="label-row">
        <b>{editor && d.marginPct != null && 'Mock price · '}{quoteValue(d)}</b>
        <small>{d.marginPct != null && `${d.marginPct}% margin`}</small>
      </div>
      {d.lines.map((l) => (
        <details
          key={l.index}
          onToggle={(e) => select?.(e.currentTarget.open ? l.index : null)}
          onMouseEnter={() => select?.(l.index)}
          onMouseLeave={() => select?.(null)}
        >
          <summary>
            <span>
              {l.index}. {l.ref}
              {editor && l.sku && l.ref !== l.sku && <small className="mapped">→ {l.sku}</small>}
            </span>{' '}
            <b>{l.extended !== null ? fmtMoney(l.extended) : editor && l.sku ? 'Unpriced' : 'Unresolved'}</b>
          </summary>
          {l.unresolvedReason ? (
            <p>
              {l.unresolvedReason} {!editor && l.candidates.join(', ')}
            </p>
          ) : (
            <>
              <p>
                {MATCH_LABEL[l.match]} · Mock catalog · {l.sku} · {SKU.get(l.sku!)?.description}
              </p>
              <p>
                {l.qty} {SKU.get(l.sku!)?.unit} × {fmtMoney(l.unitPrice!)} ({l.priceSource}) · {l.marginPct}% margin
              </p>
              <p>
                {l.fromBranch} · Ready {fmtDate(l.readyDate, showYear)}
              </p>
            </>
          )}
        </details>
      ))}
      {(d.readyBy || d.requiredBy) && (
        <p>
          {d.readyBy && `Priced items ready ${fmtDate(d.readyBy, showYear)}`}
          {d.readyBy && d.requiredBy && ' · '}
          {d.requiredBy && `Needed ${fmtDate(d.requiredBy, showYear)}`}
          {d.requiredYearInferred && ' (year inferred)'}
        </p>
      )}
    </div>
  )
}

export function Reasons({ d, editor = false }: { d: Decision; editor?: boolean }) {
  const matches = d.lines.filter((l) => l.flags.includes('description')).length
  const group = editor && matches > 1
  if (!d.gates.length && !d.unresolved.length && !d.reviewReasons.length) return null
  return (
    <ul className="reasons">
      {d.gates.map((g) => (
        <li key={g}>
          <b>{GATE_LABEL[g]}</b> · {d.audit.find((a) => a.includes(`gate "${GATE_LABEL[g]}"`))?.split('": ')[1]}
        </li>
      ))}
      {d.unresolved.map((u, i) => (
        <li key={i}>
          {u}
        </li>
      ))}
      {group && <li>A reviewer checks {matches} description matches.</li>}
      {d.reviewReasons.filter((r) => !group || !r.endsWith(': matched by description')).map((r, i) => (
        <li key={'r' + i}>
          {r.replace(/^asks for: /, 'Buyer note · ')}
          {r.endsWith('metres converted to feet') && ', rounded up to whole feet'}
        </li>
      ))}
    </ul>
  )
}

export function Detail({ req, rec, d }: { req: QuoteRequest; rec: ExtractionRecord; d: Decision }) {
  const [active, setActive] = useState<number | null>(null)
  const key = KEY.get(req.id)!
  const wrong = whyWrongUntouched(d, key, req.from, BOOK)
  const fake = rec.small.model === 'Mock misread'
  return (
    <article className="detail">
      <small>
        {req.id} · {SET_LABEL[req.set]} · {CHANNEL_LABEL[req.channel]} · {fmtDate(req.received)}
      </small>
      <h2>{d.accountName}</h2>
      <LaneChip lane={d.lane} wrong={!!wrong} />
      {wrong && <p className="bad">Apply refused. This quote would go out without human review.</p>}
      {fake && <p>{PLANTED.what}</p>}
      <Reasons d={d} />
      <div className="letter">
        <strong>{req.subject}</strong>
        <small>{req.from}</small>
        <pre>{highlight(req.body, d.lines, active, setActive)}</pre>
      </div>
      <Breakdown d={d} select={setActive} />
      <details>
        <summary>Answer key</summary>
        {wrong && <p className="bad">{wrong}</p>}
        <p>Original decision expected · {key.intended.why}</p>
        {key.lines.map((l, i) => (
          <p key={i}>
            {l.ref} → {l.sku ? `${l.catalog_qty} × ${l.sku}` : 'unresolved'}
          </p>
        ))}
        {key.required_by && <p>Needed by {key.required_by}</p>}
      </details>
      <details>
        <summary>{fake ? 'Planted reading' : 'Recorded model output'}</summary>
        {!fake && (
          <b>
            {rec.small.model} · {fmtSecs(rec.small.ms)}
          </b>
        )}
        <pre>{rec.small.raw}</pre>
        {rec.escalation && (
          <>
            <p>Escalated · {rec.escalation.reason}</p>
            <b>
              {rec.escalation.call.model} · {fmtSecs(rec.escalation.call.ms)}
            </b>
            <pre>{rec.escalation.call.raw}</pre>
          </>
        )}
      </details>
      <details>
        <summary>Decision log</summary>
        <pre>{d.audit.join('\n\n')}</pre>
      </details>
    </article>
  )
}
