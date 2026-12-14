import { KEY, PLANTED } from './data.ts'
import { original } from './desk.ts'
import { GATES, GATE_LABEL, type Decision } from './engine/types.ts'
import { dollars, motionIcon } from './ui.tsx'

// Workbench coordinates are shared by the machine, paper and paper feed.
function Workbench() {
  return (
    <svg
      className="workbench"
      viewBox="0 0 1440 460"
      fill="none"
      aria-hidden="true"
      stroke="#143d35"
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id="enamel" x2="0" y2="1">
          <stop stopColor="#378368" />
          <stop offset="1" stopColor="#17624d" />
        </linearGradient>
        <linearGradient id="steel" x2="0" y2="1">
          <stop stopColor="#fffce0" />
          <stop offset=".55" stopColor="#e7e3bb" />
          <stop offset="1" stopColor="#bfbd98" />
        </linearGradient>
        <linearGradient id="copper" x2="0" y2="1">
          <stop stopColor="#c55e25" />
          <stop offset=".3" stopColor="#ffc166" />
          <stop offset=".65" stopColor="#d66c2a" />
          <stop offset="1" stopColor="#933f22" />
        </linearGradient>
        <g id="bolt">
          <circle r="6" fill="#d1dfbe" strokeWidth="2" />
          <path d="m-2 2 4-4" strokeWidth="1.8" />
        </g>
        <g id="mail">
          <rect width="151" height="97" rx="4" fill="#fff9e6" />
          <path d="m1 95 68-50h13l68 50" stroke="#8f9680" strokeWidth="2" />
          <path d="m1 2 67 53q8 6 16 0l66-53" fill="#fffcef" />
          <circle cx="76" cy="54" r="10" strokeWidth="2" fill="#62a882" />
          <path d="m72 54 3 3 5-6" stroke="#fff" strokeWidth="2" />
        </g>
        <g id="box">
          <path d="M0 16 34 0h140l-28 16Z" fill="#f7d493" />
          <path d="M146 16 174 0v113l-28 17Z" fill="#bd7542" />
          <rect y="16" width="146" height="114" rx="2" fill="#e4a962" />
          <path d="M2 18h141" stroke="#ffda92" />
          <path d="M58 17 90 1h26L86 17v32l-5-4-4 3-4-3-6 4-5-3-4 3Z" stroke="none" fill="#fae3a8" />
          <path d="M58 17h28" strokeWidth="2" />
          <rect x="13" y="73" width="60" height="42" rx="3" fill="#fffbe6" strokeWidth="2" />
          <path
            d="M20 81h19m-19 6h31m-30 9v11m4-11v11m6-11v11m3-11v11m5-11v11m7-11v11m4-11v11m3-11v11m8-11v11m4-11v11"
            strokeWidth="2"
          />
          <path d="M107 110h24m-18-5V89l-5 5m5-5 5 5m8 11V89l-5 5m5-5 5 5" strokeWidth="2.5" />
        </g>
        <g id="spool">
          <ellipse cx="69" cy="0" rx="46" ry="94" fill="#a27444" />
          <ellipse cx="62" cy="0" rx="46" ry="94" fill="#ebbb76" />
          <path d="M-16-74H63C110-74 110 74 63 74H-16Z" fill="url(#copper)" />
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={i}
              d="M0-74C50-74 50 74 0 74"
              transform={`translate(${-20 + i * 8} 0)`}
              stroke="#873f26"
              strokeWidth="2.2"
            />
          ))}
          <path d="M88-44C99-27 102 3 95 32Q89 72 122 72H160" stroke="#8b472c" strokeWidth="8" />
          <path d="M89-44C100-27 103 3 96 32Q90 71 122 71H160" stroke="#ffaf47" strokeWidth="3" />
          <ellipse cx="-27" cy="0" rx="53" ry="98" fill="#b77c40" />
          <ellipse cx="-36" cy="0" rx="52" ry="98" fill="#f3cd88" />
          <ellipse cx="-36" cy="0" rx="45" ry="90" stroke="#c79451" strokeWidth="2" />
          <path d="M-69-46h62M-79-12h83M-76 32H0M-69 58h61" stroke="#c79451" strokeWidth="2" />
          <ellipse cx="-36" cy="0" rx="16" ry="29" fill="#9d6543" />
          <ellipse cx="-32" cy="0" rx="12" ry="26" fill="#423a2b" />
          <use href="#bolt" x="-36" y="-62" />
          <use href="#bolt" x="-36" y="62" />
          <use href="#bolt" x="-67" />
          <use href="#bolt" x="-5" />
        </g>
      </defs>

      <g fill="#98652e" stroke="none" opacity=".2">
        <ellipse cx="725" cy="378" rx="320" ry="29" />
        <ellipse cx="1198" cy="359" rx="205" ry="20" />
        <ellipse cx="286" cy="355" rx="185" ry="20" />
      </g>
      <g transform="translate(124 271) rotate(-5)">
        <use href="#spool" transform="scale(.78)" />
        <use href="#spool" x="146" y="-4" />
      </g>
      <path d="M360 314c-6 57-129 24-124 69s195 12 273-15" strokeWidth="11" />
      <path d="M360 314c-6 57-129 24-124 69s195 12 273-15" stroke="#e98737" strokeWidth="6" />
      <path d="M18 371h153l53 33H72Z" fill="#fffef2" />
      <path d="M19 372l104 20 46-20M73 404l34-15m30 0 85 14" strokeWidth="2" />
      <use href="#box" x="1192" y="216" />
      <use href="#box" transform="translate(1199 118) scale(.81)" />
      <use href="#box" transform="translate(1316 260) scale(.76)" />
      <g transform="translate(1011 232)">
        <path d="M-15 44 4 24h174l21 22v79H-15Z" fill="#336a5a" />
        <use href="#mail" transform="translate(4 -10) rotate(-10 80 40)" />
        <use href="#mail" transform="translate(29 -8) rotate(10 80 40)" />
        <use href="#mail" transform="translate(11 4) rotate(-3 80 40)" />
        <path d="M-20 51h66l12 21h57l14-21h59v88H-20Z" fill="#edaa37" />
        <path d="M188 51l11-5v82l-11 11Z" fill="#be7427" />
        <path d="M-17 55h60l12 21h63l14-21h52" stroke="#ffe19b" />
        <path d="M-17 132h200" stroke="#ce8428" strokeWidth="7" />
        <rect x="51" y="87" width="68" height="26" rx="5" fill="#fff5cd" />
        <path d="M64 100h39" strokeWidth="4" />
      </g>
      <g transform="translate(1242 399) rotate(-6)">
        <path d="M0 0h115l28 7-28 8H0Z" fill="#ffe1a0" />
        <path d="M0 0h115v15H0Z" fill="#f3a936" />
        <path d="M0 7h113" strokeWidth="2" />
        <path d="M136 6l7 1-7 3Z" fill="#143d35" />
        <rect x="-9" width="22" height="15" rx="3" fill="#c1d4c2" />
        <path d="M-9 2q-16-2-16 5t16 6Z" fill="#f09270" />
      </g>

      {/* Paper roll, feed housing and the signal on the far shoulder */}
      <rect x="493" y="355" width="82" height="35" rx="8" fill="#183e35" />
      <rect x="865" y="355" width="82" height="35" rx="8" fill="#183e35" />
      <path d="M520 98V66q0-12 13-12h375q12 0 12 12v32" fill="#1d5444" />
      <rect x="544" y="18" width="352" height="105" rx="21" fill="url(#steel)" />
      <path d="M555 45q0-18 15-18h300q17 0 17 18v51H555Z" stroke="none" fill="#fffdf0" />
      <path d="M572 36v53m296-53v53" stroke="#bbbcab" strokeDasharray="3 8" strokeWidth="6" />
      <path d="M582 32v52m276-52v52" stroke="#bbbcab" strokeWidth="1.5" strokeDasharray="2 4" />
      <path d="M520 98V61h22v37m354 0V61h24v37" fill="#41836c" />
      <g className="signal">
        <path d="M924 86V52q0-21 18-21t18 21v34" fill="currentColor" />
        <path d="M932 66V49q0-8 7-10" stroke="#fff9c3" strokeWidth="5" />
        <path className="beams" d="m939 18-2-14m32 24 9-14m-65 14-11-11m73 34 15-3" stroke="currentColor" strokeWidth="5" />
        <rect x="919" y="73" width="46" height="20" rx="4" fill="#184734" />
      </g>
      <rect x="438" y="170" width="564" height="69" rx="12" fill="url(#steel)" />
      <path d="M444 181v47m552 0v-47" strokeWidth="2" />
      <rect x="454" y="86" width="532" height="291" rx="31" fill="#14523f" strokeWidth="4" />
      <rect x="455" y="85" width="530" height="275" rx="30" fill="url(#enamel)" />
      <path d="M461 176V115q0-23 26-23h464q26 0 27 23" stroke="#75b395" strokeWidth="5" />
      <path d="M455 141h529v66H455Z" strokeWidth="2.5" fill="#287457" />
      <path d="M458 145h523m-522 66h522" stroke="#4b926e" strokeWidth="2" />
      <rect x="531" y="127" width="378" height="64" rx="11" fill="#133e33" />
      <rect x="541" y="139" width="358" height="42" rx="5" fill="#092e29" />
      <path d="M547 184h346" stroke="#599878" />
      <path d="M586 110h267" stroke="#134535" strokeWidth="6" />
      <path d="M587 113h265" stroke="#64a182" strokeWidth="2" />
      <use href="#bolt" x="487" y="114" />
      <use href="#bolt" x="953" y="114" />
      <use href="#bolt" x="481" y="335" />
      <use href="#bolt" x="959" y="335" />
      <g fill="#f9c150">
        <circle cx="492" cy="174" r="16" />
        <circle cx="949" cy="174" r="16" />
        <path d="M485 174h14m443 0h14" strokeWidth="5" />
      </g>
      <rect x="475" y="232" width="54" height="66" rx="8" fill="#164938" />
      {Array.from({ length: 5 }, (_, i) => (
        <path key={i} d={`M484 ${244 + i * 10}h35`} stroke="#5f9a77" strokeWidth="4" />
      ))}
      <rect x="913" y="229" width="53" height="80" rx="12" fill="#174f3f" />
      <circle cx="940" cy="251" r="13" fill="currentColor" />
      <path d="M926 281h27m-27 11h27" stroke="#9ebe9c" strokeWidth="4" />
      <path d="M533 221h374v140H533Z" strokeWidth="2" fill="#134636" />
      <path d="M545 231h350v129H545Z" fill="#183f30" />
      <path d="M495 338h21m408 0h20" stroke="#76a887" strokeWidth="4" />
    </svg>
  )
}

function GateLights({ d }: { d: Decision }) {
  return (
    <div className="gate-banks" role="group" aria-label="Win’s six gates on this quote">
      {[GATES.slice(0, 3), GATES.slice(3)].map((bank) => (
        <ul className="bank" key={bank[0]}>
          {bank.map((gate) => {
            const held = d.gates.includes(gate)
            return (
              <li key={gate} className={held ? 'lit-hold' : 'lit-pass'}>
                <span className="bulb" role="img" aria-label={held ? 'Held' : 'Passed'} />
                {GATE_LABEL[gate]}
              </li>
            )
          })}
        </ul>
      ))}
    </div>
  )
}

export function Press({
  d,
  planted,
  refused,
  paused,
  replay,
  toggle,
  open,
}: {
  d: Decision
  planted: boolean
  refused: boolean
  paused: boolean
  replay: boolean
  toggle?: () => void
  open: () => void
}) {
  const priced = d.lines.filter((l) => l.extended !== null).length
  const box = KEY.get(PLANTED.requestId)!.lines.find((l) => l.per_pack)!
  const quoted = d.lines.find((l) => l.ref === box.ref)?.qty
  const hold = d.lane === 'held'
  const stamp = refused ? 'Apply refused' : hold ? 'Held' : planted ? 'Would send' : 'Review'
  const reason = d.gates.includes('order_cap') ? 'Over quote limit'
    : d.gates.includes('new_customer') ? 'New customer'
    : d.gates.includes('margin') ? 'Margin too low'
    : refused ? dollars(original.get(d.requestId)!.total - d.total) + ' under' : planted ? 'All gates clear' : 'Check descriptions'
  return (
    <div className={`scene ${refused ? 'deny' : hold ? 'stop' : 'check'}`}>
      <div className="machine">
        <Workbench />
        <GateLights d={d} />
        <div className="slot">
          <button className="paper" key={String(planted)} onClick={open} aria-label={planted ? 'Inspect the planted misread' : 'Edit Win’s sample email'}>
            <span className="ticket-title">{planted ? `${quoted} blocks instead of ${box.catalog_qty}` : 'Win’s sample email'}</span>
            <span className="ticket-line">
              {planted ? <><s>{dollars(original.get(d.requestId)!.total)}</s> →</> : <span>{priced} lines · Mock price</span>}
              <b>{dollars(d.total)}</b>
            </span>
            <span key={stamp} className={planted ? 'ink wide' : 'ink'}>{stamp}</span>
            <span className="reason">{reason}</span>
            <span className="inspect">{planted ? 'Inspect quote ↗' : 'Edit email ↓'}</span>
          </button>
        </div>
      </div>
      {toggle && (
        <button className="motion" aria-label={replay ? 'Replay printer' : paused ? 'Play printer' : 'Pause printer'} onClick={toggle}>
          {replay ? '↻' : motionIcon(paused)}
        </button>
      )}
    </div>
  )
}
