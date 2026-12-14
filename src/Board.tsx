// The first screen: every request as a tile in its lane. On load the tiles
// arrive from the inbox one by one; when a rule moves, the ones that change
// lane fly to their new lane. Motion is FLIP on transform only, and none at
// all under reduced motion.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Decision, Lane } from './engine/types.ts'
import { GATE_SHORT, LANE_LABEL, firedLabel } from './ui.tsx'

export interface Tile {
  id: string
  label: string
  title: string
  lane: Lane
  /** Lane under the rules in effect, when the proposal moves it. */
  from: Lane | null
  wrong: boolean
  mine: boolean
  /** What put it in its lane, counted under the lane. */
  why: string[]
}

const LANES: Lane[] = ['untouched', 'review', 'held']
const STEP_MS = 95

export function useReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)'
  const [reduce, setReduce] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setReduce(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduce
}

export function tileOf(id: string, d: Decision, inEffect: Lane, wrong: boolean, mine = false): Tile {
  return {
    id,
    label: mine ? 'YOU' : id,
    title: `${mine ? 'Your request' : `${id} ${d.accountName}`}: ${LANE_LABEL[d.lane].toLowerCase()}${d.lane === 'untouched' ? '' : `, ${firedLabel(d).toLowerCase()}`}${mine ? ' (no answer key, so Apply does not check it)' : ''}`,
    lane: d.lane,
    from: inEffect !== d.lane ? inEffect : null,
    wrong,
    mine,
    why: d.lane === 'untouched' ? [] : d.lane === 'held' ? [...d.gates.map((g) => GATE_SHORT[g]), ...(d.unresolved.length ? ['Unresolved line'] : [])] : [firedLabel(d)],
  }
}

function tally(ts: Tile[]): [string, number][] {
  const n = new Map<string, number>()
  for (const t of ts) for (const w of t.why) n.set(w, (n.get(w) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])
}

export function Board({ tiles, onOpen }: { tiles: Tile[]; onOpen: (id: string) => void }) {
  const reduce = useReducedMotion()
  const total = tiles.filter((t) => !t.mine).length
  const [arrived, setArrived] = useState(() => (reduce ? total : 0))
  const [paused, setPaused] = useState(false)
  const nodes = useRef(new Map<string, HTMLElement>())

  // arrival: one tile every STEP_MS until all are sorted
  useEffect(() => {
    if (reduce) return setArrived(total)
    if (paused || arrived >= total) return
    const t = window.setTimeout(() => setArrived((n) => n + 1), arrived === 0 ? 500 : STEP_MS)
    return () => window.clearTimeout(t)
  }, [arrived, paused, reduce, total])

  // FLIP. Where every tile is drawn right now (mid-flight included) is read
  // during render, before React moves any node, because a tile that changes
  // lane is a new node and has no animation of its own to ask.
  const drawn = new Map<string, DOMRect>()
  for (const [id, el] of nodes.current) drawn.set(id, el.getBoundingClientRect())
  const drawnRef = useRef(drawn)
  drawnRef.current = drawn

  useLayoutEffect(() => {
    if (reduce) return
    for (const [id, el] of nodes.current) {
      el.getAnimations().forEach((a) => a.cancel())
      const from = drawnRef.current.get(id)
      if (!from) continue
      const to = el.getBoundingClientRect()
      const dx = from.left - to.left
      const dy = from.top - to.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
    }
  })

  const ref = (id: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(id, el)
    else nodes.current.delete(id)
  }

  const order = tiles.filter((t) => !t.mine)
  const waiting = order.slice(arrived)
  const placed = new Set(order.slice(0, arrived).map((t) => t.id))
  const mine = tiles.find((t) => t.mine)
  const inLane = (l: Lane) => tiles.filter((t) => t.lane === l && (placed.has(t.id) || (t.mine && arrived >= total)))
  const done = arrived >= total

  const tile = (t: Tile) => (
    <button
      key={t.id}
      ref={ref(t.id)}
      type="button"
      className={`tile t-${t.lane}${t.wrong ? ' t-wrong' : ''}${t.from ? ' t-moved' : ''}${t.mine ? ' t-mine' : ''}`}
      title={t.title}
      aria-label={t.title}
      onClick={() => onOpen(t.id)}
    >
      {t.label}
    </button>
  )

  return (
    <div className="board" aria-label="Every request in its lane">
      <div className="inbox" aria-hidden={done}>
        <span className="inbox-label">Inbox</span>
        <div className="inbox-tiles">
          {waiting.map((t) => (
            <span key={t.id} ref={ref(t.id)} className="tile t-inbox">
              {t.label}
            </span>
          ))}
          {done && <span className="inbox-empty">{total} sorted</span>}
        </div>
        {!reduce && (
          <button type="button" className="pause" onClick={() => (done ? (setArrived(0), setPaused(false)) : setPaused((p) => !p))}>
            {done ? 'Replay' : paused ? 'Play' : 'Pause'}
          </button>
        )}
      </div>
      <div className="lanes">
        {LANES.map((l) => {
          const ts = inLane(l)
          return (
            <section key={l} className={`lane lane-${l}`} aria-label={LANE_LABEL[l]}>
              <h3>
                <span>{LANE_LABEL[l]}</span>
                <span className="lane-n" aria-live="polite">{ts.length}</span>
              </h3>
              <div className="lane-tiles">{ts.map(tile)}</div>
              {l === 'held' && done && (
                <p className="lane-why">
                  {tally(ts).map(([w, n]) => (
                    <span key={w}>
                      {w} <b>{n}</b>
                    </span>
                  ))}
                </p>
              )}
            </section>
          )
        })}
      </div>
      {mine && !done && <span className="sr-only">Your request is waiting for the inbox to clear.</span>}
    </div>
  )
}
