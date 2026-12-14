import { useState } from 'react'
import { HEADLINE, KEY, RECORDS, ROWS, SET_LABEL, REQUESTS } from './data.ts'
import { EXTRACTION_SCHEMA_VERSION, type SetId } from './engine/types.ts'
import { dollars, fmtSecs, LaneChip, LANE_LABEL, SETS, WIN } from './ui.tsx'

const times = Array.from(RECORDS.values(), (r) => r.small.ms).sort((a, b) => a - b)
const median = (times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2
const reel = ROWS.find((r) => r.smallOnly && r.smallOnly.lane !== r.decision.lane)!
const cable = KEY.get(reel.id)!.lines.find((l) => l.uom === 'reel')!
const otherCable = KEY.get(reel.id)!.lines.find((l) => l.uom === 'ft')!
const note = REQUESTS.find((r) => r.id === reel.id)!
  .body.split('\n')
  .find((s) => s.includes(cable.ref))!
  .split(',')
  .at(-1)
const missed = ROWS.filter((r) => r.set === 'held_out' && r.score.linesRight < r.score.linesTotal)

function Cable({ second }: { second: boolean }) {
  return (
    <svg className="cable" viewBox="0 0 230 130" aria-hidden="true" stroke="#143d35" strokeWidth="2.6">
      {Array.from({ length: cable.qty }, (_, i) => (
        <g key={i} transform={`translate(${42 + i * 99} 65) rotate(-10)`}>
          <ellipse cx="35" cy="0" rx="22" ry="49" fill="#ffdf99" />
          <path fill={second ? '#f6a139' : '#a3bdb1'} d="M0-37h35c21 0 21 74 0 74H0Z" />
          {Array.from({ length: 6 }, (_, j) => (
            <path key={j} fill="none" strokeWidth="1.5" transform={`translate(${j * 6} 0)`} d="M0-37c21 0 21 74 0 74" />
          ))}
          <ellipse rx="24" ry="49" fill="#e2a05f" />
          <ellipse cx="-5" rx="23" ry="49" fill="#ffdf99" />
          <ellipse cx="-5" rx="8" ry="16" fill="#926541" />
        </g>
      ))}
    </svg>
  )
}

export function Checks({ open }: { open: (id: string) => void }) {
  const [second, setSecond] = useState(false)
  const [set, choose] = useState<SetId>('held_out')
  const h = HEADLINE[set]
  const all = HEADLINE.all
  return (
    <section id="checks" className="band">
      <div className="wrap">
        <div className="kicker">Recorded readings · mock requests</div>
        <h2>How much cable did they order?</h2>
        <p>Gemma missed a note on reel size. Compare the two recorded readings.</p>
        <div className="results">
          <div className="controls">
            <div className="label-row">
              <strong>{reel.decision.accountName}</strong>
              <button className="text" onClick={() => open(reel.id)}>
                Open {reel.id} ↗
              </button>
            </div>
            <div className="clue">
              <span>Buyer’s note</span> <mark className={second ? 'found' : ''}>{note}</mark>
            </div>
            <div className="spools">
              <Cable second={second} />
              <div key={String(second)}>
                <b>{second ? `${cable.qty} × ${cable.per_pack} ft` : `${cable.qty} reels`}</b>
                {second && (
                  <span>
                    + {otherCable.catalog_qty} ft of {otherCable.ref}
                  </span>
                )}
                <span>{second ? dollars(reel.decision.total) + ' quote' : 'Length unknown'}</span>
                <LaneChip lane={second ? reel.decision.lane : reel.smallOnly!.lane} />
              </div>
            </div>
            <div className="seg">
              <button aria-pressed={!second} onClick={() => setSecond(false)}>
                Gemma alone
              </button>
              <button aria-pressed={second} onClick={() => setSecond(true)}>
                With Claude
              </button>
            </div>
            <details>
              <summary>When does Gemma need help?</summary>
              <p>
                The small Gemma model read all {all.requests} mock requests into typed lines. Plain TypeScript matches and prices
                each part, checks branch stock against the required-by date and runs the six gates. A part number the request
                never wrote is dropped.
              </p>
              <p>
                Code called Claude only when Gemma failed the versioned schema ({EXTRACTION_SCHEMA_VERSION}) or left a line
                unresolved. Gemma handled {all.smallAlone} alone. Of {all.escalated} handoffs, {all.escalationChangedLane} changed
                the decision.
              </p>
              <p>Median Gemma read · {fmtSecs(median)} on a shared CPU, including queue time for early runs.</p>
              <div className="links">
                {ROWS.filter((r) => RECORDS.get(r.id)?.escalation).map((r) => (
                  <button key={r.id} className="text" onClick={() => open(r.id)}>
                    {r.id} ↗
                  </button>
                ))}
              </div>
            </details>
          </div>
          <div className="outcomes">
            <h3>Check the original run</h3>
            <div className="seg" role="group" aria-label="Scored requests">
              {SETS.map((s) => (
                <button key={s} aria-pressed={s === set} onClick={() => choose(s)}>
                  {SET_LABEL[s]}
                </button>
              ))}
            </div>
            <div key={set} className="scores">
              <p>
                <b>
                  {h.requests} {set === 'traps' ? 'trap' : SET_LABEL[set].toLowerCase()} requests
                </b>{' '}
                ·{' '}
                {set === 'held_out'
                  ? 'I wrote these and their answer key before any model ran. I scored them separately.'
                  : set === 'traps'
                    ? 'Added later to target likely mistakes. The models saw them after the key was frozen.'
                    : 'Used to refine the engine before the held-out run.'}
              </p>
              <span className="label-row">
                Line decisions matching the key{' '}
                <b>
                  {h.linesRight} / {h.linesTotal}
                </b>
              </span>
              <div className="bar">
                <i style={{ width: (h.linesRight / h.linesTotal) * 100 + '%' }} />
              </div>
              {set === 'held_out' &&
                missed.map((r) => (
                  <div className="miss" key={r.id}>
                    <button className="text" onClick={() => open(r.id)}>
                      {r.id} ↗
                    </button>
                    <span>
                      <b>{LANE_LABEL[r.decision.lane]}.</b>{' '}
                      {r.id === 'H02'
                        ? `Line ${r.decision.lines[0].index} joined words that were apart. Line ${r.decision.lines[1].index} used “couplers” and the matcher only knew “coupler”.`
                        : `Both readers shortened line ${r.decision.lines[1].index} to “${r.decision.lines[1].ref}”. The buyer wrote “${KEY.get(r.id)!.lines[1].ref}”.`}
                    </span>
                  </div>
                ))}
              <details>
                <summary>Original scores and decisions</summary>
                <p>
                  {h.untouched} sent untouched · {h.review} sent after review · {h.held} held. Wrong quotes sent untouched ·{' '}
                  {h.wrongUntouched}.
                </p>
                <p>
                  Expected decision · {h.laneAsDesigned}/{h.requests}. Both decision and gates · {h.laneAndGatesAsDesigned}/
                  {h.requests}.
                </p>
                <div className="links">
                  {ROWS.filter((r) => r.set === set).map((r) => (
                    <button className="text" key={r.id} onClick={() => open(r.id)}>
                      {r.id} ↗
                    </button>
                  ))}
                </div>
              </details>
            </div>
          </div>
        </div>
        <a className="source" href={WIN} target="_blank" rel="noreferrer">
          “It escalates. It doesn't guess.” · InstaLILY Win ↗
        </a>
      </div>
    </section>
  )
}
