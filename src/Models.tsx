import { useState } from 'react'
import { HEADLINE, RECORDS, REQUESTS, ROW_BY_ID, SET_LABEL } from './data.ts'
import { useNarrow } from './Queue.tsx'
import { PROMPT_VERSION, SYSTEM_PROMPT } from './engine/prompt.ts'
import { LaneChip, fmtSecs } from './ui.tsx'

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function Models({ onOpen }: { onOpen: (id: string) => void }) {
  const recs = REQUESTS.map((r) => RECORDS.get(r.id)!)
  const a = HEADLINE.all
  const small = recs.map((r) => r.small)
  const large = recs.filter((r) => r.escalation).map((r) => r.escalation!.call)
  const smallModel = small[0]?.model ?? ''
  const largeModel = large[0]?.model ?? 'none'
  // On a phone, 48 cards is a long scroll; show the escalated ones first.
  const narrow = useNarrow()
  const [showAll, setShowAll] = useState(false)
  const rows = narrow && !showAll ? recs.filter((r) => r.escalation) : recs

  return (
    <div className="models">
      <p className="lead">
        <span className="mono">{smallModel}</span> read all {a.requests} and handled <strong>{a.smallAlone}</strong> alone. Code escalated{' '}
        <strong>{a.escalated}</strong> to <span className="mono">{largeModel}</span>, and the escalation changed the lane on{' '}
        <strong>{a.escalationChangedLane}</strong> of them. Median read time {fmtSecs(median(small.map((s) => s.ms)))} for the small model on a 6-core
        mini PC with no GPU{large.length ? `, ${fmtSecs(median(large.map((l) => l.ms)))} for the larger one through the Claude Code CLI` : ''}.
      </p>
      <p className="note">
        This mirrors the split InstaLILY describes for its Small Data Center (a large model for hard reasoning, a small one for routine work)
        at the smallest scale. These are not InstaLILY's models. Real model output, run on Dec 12, 2026. The mini PC was shared with
        other jobs: times for T01 to T21 are wall-clock and include waiting in line; the rest are the model's own time as Ollama reports it.
        The trap set ran later the same day with the same model and prompt.
        Tokens in for the larger model include about 7,000 tokens the Claude Code CLI adds on its own.
      </p>
      <div className="scroll-x">
        <table className="mtable">
          <thead>
            <tr>
              <th>Request</th>
              <th className="num">Small model</th>
              <th className="num">Tokens in / out</th>
              <th>Escalated because</th>
              <th className="num">Larger model</th>
              <th>Lane, small alone</th>
              <th>Lane, final</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const row = ROW_BY_ID.get(r.requestId)!
              const changed = row.smallOnly && row.smallOnly.lane !== row.decision.lane
              return (
                <tr key={r.requestId}>
                  <td data-label="Request"><div className="cell">
                    <button type="button" className="linkish mono" onClick={() => onOpen(r.requestId)}>
                      {r.requestId}
                    </button>
                    {r.set !== 'tuning' && <span className="ho">{SET_LABEL[r.set].toLowerCase()}</span>}
                  </div></td>
                  <td data-label="Small model" className="num mono"><div className="cell">
                    {fmtSecs(r.small.ms)}
                    {!r.small.valid && <span className="bad-tag">schema fail</span>}
                  </div></td>
                  <td data-label="Tokens" className="num mono"><div className="cell">
                    {r.small.tokensIn} / {r.small.tokensOut}
                  </div></td>
                  <td data-label="Escalated because" className="why"><div className="cell">
                    {r.escalation ? r.escalation.reason.replace(/^unresolved: /, '').replace(/^schema: /, 'schema: ') : <span className="muted">not escalated</span>}
                  </div></td>
                  <td data-label="Larger model" className="num mono"><div className="cell">
                    {r.escalation ? fmtSecs(r.escalation.call.ms) : <span className="muted">not called</span>}
                  </div></td>
                  <td data-label="Small alone"><div className="cell">{row.smallOnly ? <LaneChip lane={row.smallOnly.lane} /> : <span className="muted">same as final</span>}</div></td>
                  <td data-label="Final"><div className="cell">
                    <LaneChip lane={row.decision.lane} />
                    {changed && <span className="changed">changed</span>}
                  </div></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {narrow && (
        <button type="button" className="more" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? `Show only the ${a.escalated} escalated` : `Showing the ${a.escalated} escalated. Show all ${a.requests}`}
        </button>
      )}
      <details className="fold">
        <summary>The prompt both models got (version {PROMPT_VERSION})</summary>
        <pre className="json">{SYSTEM_PROMPT}</pre>
      </details>
    </div>
  )
}
