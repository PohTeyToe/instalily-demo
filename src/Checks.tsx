import { FINDINGS, HEADLINE, ROWS, RUN_LOG, SET_LABEL } from './data.ts'
import type { SetHeadline } from './engine/pipeline.ts'

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a')

function Row({ name, h }: { name: string; h: SetHeadline }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td className="num">{h.requests}</td>
      <td className="num mono">
        {h.linesRight}/{h.linesTotal} <span className="muted">{pct(h.linesRight, h.linesTotal)}</span>
      </td>
      <td className="num mono">
        {h.laneAsDesigned}/{h.requests}
      </td>
      <td className="num mono">
        {h.laneAndGatesAsDesigned}/{h.requests}
      </td>
      <td className={`num mono ${h.wrongUntouched ? 'bad' : 'good'}`}>{h.wrongUntouched}</td>
    </tr>
  )
}


export function Checks({ onOpen }: { onOpen: (id: string) => void }) {
  const frozen = RUN_LOG.events[0]
  const traps = RUN_LOG.events.find((e) => 'traps_key_sha256' in e)
  const missRows = ROWS.filter((r) => r.score.misses.length)
  return (
    <div className="checks">
      <p>
        The answer key lists, for every request, the lines a careful reader should pull out, the right part and quantity for each, and the
        lane I designed it to land in. It was written and committed before any model run. Its SHA-256 at that moment was{' '}
        <span className="mono hash">{String(frozen.answer_key_sha256)}</span> ({frozen.at.replace('T', ' ').replace('Z', ' UTC')}).
        {traps && (
          <>
            {' '}The {HEADLINE.traps.requests} trap requests and their key came later, after the first runs and the first review, and were frozen before the model saw
            them (SHA-256 <span className="mono hash">{String(traps.traps_key_sha256)}</span>, {traps.at.replace('T', ' ').replace('Z', ' UTC')}).
            They target misreads I expected, so they are not a blind set.
          </>
        )}
      </p>
      <div className="scroll-x">
        <table className="score">
          <thead>
            <tr>
              <th>Set</th>
              <th className="num">Requests</th>
              <th className="num">Lines resolved right</th>
              <th className="num">Lane as designed</th>
              <th className="num">Lane and gates as designed</th>
              <th className="num">Wrong, sent untouched</th>
            </tr>
          </thead>
          <tbody>
            <Row name="Tuning" h={HEADLINE.tuning} />
            <Row name="Held-out" h={HEADLINE.held_out} />
            <Row name="Traps" h={HEADLINE.traps} />
          </tbody>
        </table>
      </div>
      <p className="note">
        "Lines resolved right" checks the quote: the part and catalog quantity code ended up with, against the key. In this run every line
        resolved right was also read exactly as written, and every miss was a reading miss, so a separate reading column would repeat it.
        "Lane as designed" counts the lane alone; the next column also needs the same gates. The held-out requests were never used to tune
        the prompt.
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
                  {r.set !== 'tuning' && <span className="ho">{SET_LABEL[r.set].toLowerCase()}</span>}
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

      <h3 className="sub">Changed after seeing outputs</h3>
      <ul className="changed-after">
        {FINDINGS.changedAfter.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      <h3 className="sub">The check that fails the build</h3>
      <p>
        <span className="mono">tests/invariant.test.ts</span> decides every request from the saved model output under the shipped rules and fails
        if any one would go out untouched with a line, quantity, unit price, total or date the key disagrees with. Prices are checked against a
        second price-list implementation in <span className="mono">src/engine/score.ts</span> that never calls the engine. Other tests check that
        the page's in-browser decisions equal <span className="mono">data/decisions.json</span>, that the answer key's own lines land where they
        were designed to, and the engine's matching, pricing and date rules. <span className="mono">npm run build</span> runs the tests first,
        so a failing check stops the build. <span className="mono">.github/workflows/ci.yml</span> runs that build on every push to the{' '}
        <a href="https://github.com/PohTeyToe/instalily-demo/actions" target="_blank" rel="noreferrer">
          public repo
        </a>
        ; the first run passed on Dec 12, 2026. Vercel runs the same build, tests first, before each deploy.
      </p>
    </div>
  )
}
