import { useEffect, useMemo, useRef, useState } from 'react'
import { Detail } from './Detail.tsx'
import { BOOK, KEY, SET_LABEL } from './data.ts'
import { wrongSentUntouched } from './engine/score.ts'
import type { ExtractionRecord } from './engine/pipeline.ts'
import type { Decision, Lane, QuoteRequest, Rules, SetId } from './engine/types.ts'
import { ChannelIcon, LaneChip, firedLabel } from './ui.tsx'

const SHORT: Record<Lane, string> = { untouched: 'Untouched', review: 'After review', held: 'Held' }

type LaneFilter = 'all' | Lane
type SetFilter = 'all' | SetId

export function useNarrow() {
  const q = '(max-width: 860px)'
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

export function Queue({
  requests,
  records,
  decisions,
  rules,
  edited,
  proposal,
  selected,
  onSelect,
}: {
  requests: QuoteRequest[]
  records: Map<string, ExtractionRecord>
  decisions: Map<string, Decision>
  rules: Rules
  edited: boolean
  /** The board is showing a proposal that has not been applied. */
  proposal: boolean
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const [lane, setLane] = useState<LaneFilter>('all')
  const [set, setSet] = useState<SetFilter>('all')
  const narrow = useNarrow()
  const topRef = useRef<HTMLDivElement>(null)

  const visible = useMemo(
    () => requests.filter((r) => (lane === 'all' || decisions.get(r.id)!.lane === lane) && (set === 'all' || r.set === set)),
    [requests, decisions, lane, set],
  )
  const count = (l: LaneFilter) => requests.filter((r) => (l === 'all' || decisions.get(r.id)!.lane === l) && (set === 'all' || r.set === set)).length

  const current = selected ? requests.find((r) => r.id === selected) ?? null : null
  const showList = !narrow || !current
  const showDetail = !narrow || !!current

  useEffect(() => {
    if (narrow && current) topRef.current?.scrollIntoView({ block: 'start' })
  }, [narrow, current])

  return (
    <div className="queue" ref={topRef}>
      {(edited || proposal) && (
        <p className="edited-note" role="status">
          {proposal
            ? 'The board shows your proposed rules. This queue keeps the rules in effect until you apply them.'
            : 'The queue is showing the rules you applied.'}
        </p>
      )}
      {showList && (
        <div className="filters" role="group" aria-label="Filter the queue">
          <div className="seg" role="radiogroup" aria-label="Lane">
            {(['all', 'untouched', 'review', 'held'] as LaneFilter[]).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={lane === l} className={lane === l ? 'on' : ''} onClick={() => setLane(l)}>
                {l === 'all' ? 'All' : SHORT[l]} <span className="n">{count(l)}</span>
              </button>
            ))}
          </div>
          <div className="seg" role="radiogroup" aria-label="Set">
            {(['all', 'tuning', 'held_out', 'traps'] as SetFilter[]).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={set === s} className={set === s ? 'on' : ''} onClick={() => setSet(s)}>
                {s === 'all' ? 'All sets' : SET_LABEL[s]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={`workspace${narrow ? ' narrow' : ''}`}>
        {showList && (
          <ul className="qlist" aria-label="Requests">
            {visible.map((r) => {
              const d = decisions.get(r.id)!
              const wrong = wrongSentUntouched(d, KEY.get(r.id)!, r.from, BOOK)
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`qrow${selected === r.id ? ' is-sel' : ''}${wrong ? ' is-wrong' : ''}`}
                    aria-current={selected === r.id}
                    onClick={() => onSelect(r.id)}
                  >
                    <ChannelIcon channel={r.channel} />
                    <span className="qmain">
                      <span className="qtop">
                        <span className="mono qid">{r.id}</span>
                        <span className="qacct">{d.accountName}</span>
                      </span>
                      <span className="qsub">{r.subject}</span>
                    </span>
                    <span className="qside">
                      <LaneChip lane={d.lane} wrong={wrong} />
                      <span className="qfired">
                        {d.lines.length} line{d.lines.length === 1 ? '' : 's'} · {firedLabel(d)}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
            {visible.length === 0 && <li className="empty">No request is in this lane under the current rules.</li>}
          </ul>
        )}
        {showDetail &&
          (current ? (
            <Detail req={current} rec={records.get(current.id)!} d={decisions.get(current.id)!} floor={rules.marginFloorPct} onBack={narrow ? () => onSelect(null) : undefined} />
          ) : (
            <div className="detail detail-empty">
              <p>Pick a request on the left. T04 is the bid list held for two lines; T05 tries to set its own price.</p>
            </div>
          ))}
      </div>
    </div>
  )
}
