import type { Channel, Decision, GateId, Lane } from './engine/types.ts'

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

/** What fired, in a few words, for the queue row. */
export function firedLabel(d: Decision): string {
  if (d.gates.length) return d.gates.map((g) => GATE_SHORT[g]).join(', ')
  if (d.unresolved.length) return 'Unresolved line'
  if (d.reviewReasons.length) {
    const r = d.reviewReasons[0]
    if (r.includes('description')) return 'Description match'
    if (r.includes('substitute')) return 'Substitute'
    if (r.includes('metres')) return 'Unit converted'
    if (r.startsWith('asks for')) return 'Other asks'
    return 'Review'
  }
  return 'None'
}

export function ChannelIcon({ channel }: { channel: Channel }) {
  const common = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true }
  return (
    <span className="channel" title={CHANNEL_LABEL[channel]}>
      {channel === 'email' && (
        <svg {...common}>
          <rect x="1.5" y="3.5" width="13" height="9" rx="1.2" />
          <path d="M2 4.5l6 4.5 6-4.5" />
        </svg>
      )}
      {channel === 'bid_list' && (
        <svg {...common}>
          <path d="M5.5 4h8M5.5 8h8M5.5 12h8" />
          <circle cx="2.6" cy="4" r=".7" fill="currentColor" />
          <circle cx="2.6" cy="8" r=".7" fill="currentColor" />
          <circle cx="2.6" cy="12" r=".7" fill="currentColor" />
        </svg>
      )}
      {channel === 'spreadsheet' && (
        <svg {...common}>
          <rect x="1.5" y="2.5" width="13" height="11" rx="1" />
          <path d="M1.5 6h13M1.5 9.5h13M6 2.5v11" />
        </svg>
      )}
      {channel === 'web_form' && (
        <svg {...common}>
          <rect x="1.5" y="2.5" width="13" height="11" rx="1.2" />
          <path d="M4 6h8M4 9h5" />
          <rect x="9.5" y="10.5" width="3" height="1.6" rx=".4" fill="currentColor" stroke="none" />
        </svg>
      )}
      <span className="sr-only">{CHANNEL_LABEL[channel]}</span>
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
