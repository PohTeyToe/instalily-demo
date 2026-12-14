import type { Channel, GateId, Lane } from './engine/types.ts'

export const LANE_LABEL: Record<Lane, string> = {
  untouched: 'Sent untouched',
  review: 'Sent after review',
  held: 'Held',
}

export const GATE_SHORT: Record<GateId, string> = {
  margin: 'Margin',
  new_customer: 'New customer',
  non_stock: 'Non-stock',
  order_cap: 'Over cap',
  authorization: 'Unverified authorization',
  date: 'Date',
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  email: 'Email',
  bid_list: 'Bid list',
  spreadsheet: 'Spreadsheet',
  web_form: 'Web form',
}

export function LaneChip({ lane, wrong = false }: { lane: Lane; wrong?: boolean }) {
  return (
    <span className={`chip chip-${wrong ? 'wrong' : lane}`}>
      <span className="chip-dot" aria-hidden="true" />
      {wrong ? 'Would send wrong' : LANE_LABEL[lane]}
    </span>
  )
}

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2 })
export const fmtMoney = (n: number) => money.format(n)
export const fmtInt = (n: number) => n.toLocaleString('en-CA')
export const fmtDate = (iso: string | null) => {
  if (!iso) return 'not stated'
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z')
  return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
export const fmtSecs = (ms: number) => `${(ms / 1000).toFixed(1)} s`
export const dollars = (n: number) => fmtMoney(n).replace(/\.00$/, '')
export const WIN = 'https://www.instalily.ai/lily-for-sales/win'
export const CONTROL = 'https://www.instalily.ai/how-it-works/control'
export const REPO = 'https://github.com/PohTeyToe/instalily-demo'
export const SETS = ['held_out','tuning','traps'] as const
export const LANES = ['untouched','review','held'] as const

export function motionIcon(paused: boolean) {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d={paused ? 'M3 1L15 8 3 15Z' : 'M3 2h4v12H3zM9 2h4v12H9z'} />
  </svg>
}

export function Limit({ value, change, name }: { value: number; change: (v: number) => void; name: string }) {
  return <label className="range">
    <span>Quote limit <output>{dollars(value)}</output></span>
    <input type="range" min={1000} max={40000} step={500} value={value} aria-label={name}
      aria-valuetext={dollars(value)} onChange={e=>change(Number(e.target.value))}/>
  </label>
}
