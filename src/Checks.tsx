import { FINDINGS, HEADLINE, ROWS, RUN_LOG } from './data.ts'
import type { SetHeadline } from './engine/pipeline.ts'

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a')

function Row({ name, h }: { name: string; h: SetHeadline }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td className="num">{h.requests}</td>
      <td className="num mono">
        {h.extractionLinesRight}/{h.linesTotal} <span className="muted">{pct(h.extractionLinesRight, h.linesTotal)}</span>
      </td>
      <td className="num mono">
        {h.linesRight}/{h.linesTotal} <span className="muted">{pct(h.linesRight, h.linesTotal)}</span>
      </td>
      <td className="num mono">
        {h.laneAsDesigned}/{h.requests}
      </td>
      <td className={`num mono ${h.wrongUntouched ? 'bad' : 'good'}`}>{h.wrongUntouched}</td>
    </tr>
  )
}

export function Checks({ onOpen }: { onOpen: (id: string) => void }) {
  const frozen = RUN_LOG.events[0]
  const missRows = ROWS.filter((r) => r.score.misses.length)
  return (
    <div className="checks">
      <p>
        The answer key lists, for every request, the lines a careful reader should pull out, the right part and quantity for each, and the
        lane I designed it to land in. It was written and committed before any model run. Its SHA-256 at that moment was{' '}
        <span className="mono hash">{String(frozen.answer_key_sha256)}</span> ({frozen.at.replace('T', ' ').replace('Z', ' UTC')}).
      </p>
      <div className="scroll-x">
        <table className="score">
          <thead>
            <tr>
              <th>Set</th>
              <th className="num">Requests</th>
              <th className="num">Lines read as written</th>
              <th className="num">Lines resolved right</th>
              <th className="num">Lane as designed</th>
              <th className="num">Wrong, sent untouched</th>
            </tr>
          </thead>
          <tbody>
            <Row name="Tuning" h={HEADLINE.tuning} />
            <Row name="Held-out" h={HEADLINE.held_out} />
          </tbody>
        </table>
      </div>
      <p className="note">
        "Lines resolved right" counts a line the key says nobody can resolve as right only when code also left it unresolved. The 12
        held-out requests were never used to tune the prompt or the code.
      </p>

      <h3 className="sub">Every miss, and what code did about it</h3>
      {missRows.length === 0 ? (
        <p>No misses against the key.</p>
      ) : (
        <ul className="misses">
          {missRows.map((r) => {
            const f = FINDINGS.items.find((x) => x.id === r.id)
            return (
              <li key={r.id}>
                <div className="miss-id">
                  <button type="button" className="linkish mono" onClick={() => onOpen(r.id)}>
                    {r.id}
                  </button>
                  {r.set === 'held_out' && <span className="ho">held-out</span>}
                </div>
                <div>
                  {f ? <p>{f.what}</p> : null}
                  <ul className="miss-raw">
                    {r.score.misses.map((m) => (
                      <li key={m} className={m.startsWith('WRONG') ? 'bad' : ''}>
                        {m.replaceAll('[]', '[no gates]')}
                      </li>
                    ))}
                  </ul>
                  {f ? <p className="did">{f.codeDid}</p> : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {FINDINGS.notes.map((n) => (
        <p key={n}>{n}</p>
      ))}

      <h3 className="sub">The check that fails the build</h3>
      <p>
        <span className="mono">tests/invariant.test.ts</span> decides all 40 requests from the saved model output under the shipped rules and fails
        if any one would go out untouched with a line, quantity or date the key disagrees with. Other tests check that the page's in-browser
        decisions equal <span className="mono">data/decisions.json</span>, that the answer key's own lines land where they were designed to, and
        the engine's matching, pricing and date rules. <span className="mono">.github/workflows/ci.yml</span> runs them and the build on every push.
      </p>
    </div>
  )
}
