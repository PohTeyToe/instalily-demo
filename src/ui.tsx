import type { Channel, Lane } from './engine/types.ts'

export const LANE_LABEL: Record<Lane, string> = {
  untouched: 'Sent untouched',
  review: 'Sent after review',
  held: 'Held',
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
export const fmtDate = (iso: string | null, showYear = false) => {
  if (!iso) return 'not stated'
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z')
  return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: showYear ? 'numeric' : undefined, timeZone: 'UTC' })
}
export const fmtSecs = (ms: number) => `${(ms / 1000).toFixed(1)} s`
export const dollars = (n: number) => fmtMoney(n).replace(/\.00$/, '')
export const WIN = 'https://www.instalily.ai/lily-for-sales/win'
export const CONTROL = 'https://www.instalily.ai/how-it-works/control'
export const REPO = 'https://github.com/PohTeyToe/instalily-demo'
export const SETS = ['held_out', 'tuning', 'traps'] as const
export const LANES = ['untouched', 'review', 'held'] as const

export function motionIcon(paused: boolean) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d={paused ? 'M3 1L15 8 3 15Z' : 'M3 2h4v12H3zM9 2h4v12H9z'} />
    </svg>
  )
}

export function Limit({ value, change, name }: { value: number; change: (v: number) => void; name: string }) {
  return (
    <label className="range">
      <span>
        Demo quote limit <output>{dollars(value)}</output>
      </span>
      <input
        type="range"
        min={1000}
        max={40000}
        step={500}
        value={value}
        aria-label={name}
        aria-valuetext={dollars(value)}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  )
}

export function Margin({ value, from, change, name }: { value: number; from?: number; change: (v: number) => void; name: string }) {
  return (
    <label className="range">
      <span>
        Minimum margin <output>{from != null && from !== value && <span>{from}% → </span>}{value}%</output>
      </span>
      <input
        aria-label={name}
        type="range"
        min={10}
        max={25}
        step={0.5}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  )
}
