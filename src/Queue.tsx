import { useEffect, useRef, useState } from 'react'
import { PLANTED, REQUESTS } from './data.ts'
import { requestFilter, type Batch } from './desk.ts'
import { GATE_LABEL, type GateId, type Lane } from './engine/types.ts'
import { Detail, quoteValue } from './Detail.tsx'
import { LANES, LANE_LABEL, LaneChip } from './ui.tsx'

export interface Browse {
  name: 'Rule preview' | 'Original run' | 'Applied queue'
  batch: Batch
  id?: string
  lane?: Lane
  gate?: GateId
  changed?: boolean
}

export function Queue({ batch, name, gate, lane, id, changed, close }: Browse & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState(id)
  const [filter, setFilter] = useState<string>(lane ?? 'all')
  const [query, setQuery] = useState('')
  const changedIds = batch.changes.filter((c) => c.from !== c.to).map((c) => c.id)
  const search = requestFilter(query, batch.decisions)
  const matches = REQUESTS.filter((r) => {
    const d = batch.decisions.get(r.id)!
    return (
      (!gate || d.gates.includes(gate)) &&
      (!changed || changedIds.includes(r.id)) &&
      (filter === 'all' || d.lane === filter) &&
      search(r)
    )
  })
  const req = REQUESTS.find((r) => r.id === selected)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current!.scrollTop = 0
    ref.current!.querySelector<HTMLButtonElement>('button')?.focus()
  }, [selected])

  return (
    <dialog
      aria-label={name}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <header>
          {req && !id && (
            <button className="text" onClick={() => select(undefined)}>
              ← Back
            </button>
          )}
          <div className="kicker">
            {name} · mock {batch.planted && (!req || req.id === PLANTED.requestId) ? 'misread' : 'orders'}
          </div>
          <button className="close" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        {req ? (
          <Detail req={req} rec={batch.records.get(req.id)!} d={batch.decisions.get(req.id)!} />
        ) : (
          <div className="shelf">
            <h2>
              {gate ? GATE_LABEL[gate] : changed ? 'Changed quotes' : 'Requests'} ({matches.length})
            </h2>
            <div className="tools">
              <input
                type="search"
                placeholder="Search buyer, part or request"
                aria-label="Search requests"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {!gate && (
                <select aria-label="Filter by decision" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="all">All decisions</option>
                  {LANES.map((l) => (
                    <option key={l} value={l}>
                      {LANE_LABEL[l]}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {matches.length === 0 && <p>Nothing matches. Try another search or decision.</p>}
            {matches.map((r) => {
              const d = batch.decisions.get(r.id)!
              const c = name === 'Rule preview' ? batch.changes.find((c) => c.id === r.id) : undefined
              return (
                <button key={r.id} className="entry" onClick={() => select(r.id)}>
                  <span>
                    <strong>
                      {r.id} · {d.accountName}
                    </strong>
                    <small>{r.subject}</small>
                  </span>
                  <span>{quoteValue(d)}</span>
                  <span>
                    {c && c.from !== c.to && <small>Was {LANE_LABEL[c.from].toLowerCase()}</small>}
                    <LaneChip lane={d.lane} wrong={c?.wrong} />
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </dialog>
  )
}
