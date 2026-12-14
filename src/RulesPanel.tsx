import { PLANTED, ROW_BY_ID } from './data.ts'
import type { ReplayChange } from './engine/pipeline.ts'
import { SHIPPED_RULES, type Rules, type SubstitutePolicy } from './engine/types.ts'
import { GATE_SHORT, LaneChip, fmtMoney } from './ui.tsx'

const same = (a: Rules, b: Rules) => JSON.stringify(a) === JSON.stringify(b)

function describe(r: Rules) {
  const sub = r.substitutePolicy === 'review' ? 'substitutes reviewed' : r.substitutePolicy === 'hold' ? 'substitutes held' : 'substitutes sent'
  return `floor ${r.marginFloorPct}%, cap ${fmtMoney(r.orderCap).replace('.00', '')}, new customers ${r.newCustomerGate ? 'held' : 'not held'}, ${sub}`
}

export function RulesPanel({
  draft,
  setDraft,
  applied,
  onApply,
  onReset,
  planted,
  setPlanted,
  result,
  appliedWrong,
  total,
  onOpen,
}: {
  draft: Rules
  setDraft: (r: Rules) => void
  applied: Rules
  onApply: () => void
  onReset: () => void
  planted: boolean
  setPlanted: (p: boolean) => void
  result: { changes: ReplayChange[]; lanes: Record<'untouched' | 'review' | 'held', number>; wrongUntouched: number }
  appliedWrong: number
  total: number
  onOpen: (id: string) => void
}) {
  const rules = draft
  const proposing = !same(draft, applied)
  const refused = proposing && result.wrongUntouched > 0
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setDraft({ ...rules, [k]: v })

  return (
    <div className="rules">
      <form className="controls" onSubmit={(e) => e.preventDefault()} aria-label="Proposed rules">
        <label className="ctl">
          <span className="ctl-top">
            <span>Margin floor</span>
            <output className="mono">{rules.marginFloorPct.toFixed(1)}%</output>
          </span>
          <input aria-label="Margin floor, percent" type="range" min={10} max={25} step={0.5} value={rules.marginFloorPct} onChange={(e) => set('marginFloorPct', Number(e.target.value))} />
          <span className="ctl-note">Shipped at {SHIPPED_RULES.marginFloorPct}%. Below it, a quote is held.</span>
        </label>
        <label className="ctl">
          <span className="ctl-top">
            <span>Auto-send order cap</span>
            <output className="mono">{fmtMoney(rules.orderCap).replace('.00', '')}</output>
          </span>
          <input aria-label="Auto-send order cap, dollars" type="range" min={1000} max={40000} step={500} value={rules.orderCap} onChange={(e) => set('orderCap', Number(e.target.value))} />
          <span className="ctl-note">Shipped at {fmtMoney(SHIPPED_RULES.orderCap).replace('.00', '')}. Above it, a quote is held.</span>
        </label>
        <label className="ctl ctl-check">
          <input type="checkbox" checked={rules.newCustomerGate} onChange={(e) => set('newCustomerGate', e.target.checked)} />
          <span>
            Hold new customers
            <span className="ctl-note">Senders with no account, or an account opened this month.</span>
          </span>
        </label>
        <fieldset className="ctl">
          <legend>Substitutes</legend>
          <div className="seg" role="radiogroup" aria-label="Substitute policy">
            {(['review', 'hold', 'send'] as SubstitutePolicy[]).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={rules.substitutePolicy === p} className={rules.substitutePolicy === p ? 'on' : ''} onClick={() => set('substitutePolicy', p)}>
                {p === 'review' ? 'Review' : p === 'hold' ? 'Hold' : 'Send untouched'}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="rule-actions">
          <button type="button" className="apply" disabled={!proposing || refused} onClick={onApply}>
            {refused ? 'Refused' : 'Apply to the queue'}
          </button>
          <button type="button" className="reset" disabled={same(draft, SHIPPED_RULES) && same(applied, SHIPPED_RULES)} onClick={onReset}>
            Reset to shipped rules
          </button>
        </div>
        <label className="ctl ctl-check plant">
          <input type="checkbox" checked={planted} onChange={(e) => setPlanted(e.target.checked)} />
          <span>
            Plant a misread to test the check
            <span className="ctl-note">{PLANTED.what}</span>
          </span>
        </label>
      </form>

      <div className="replay" aria-live="polite">
        <p className="in-effect">
          In effect: {describe(applied)}{same(applied, SHIPPED_RULES) ? ' (as shipped)' : ''}.
        </p>
        {appliedWrong > 0 && (
          <p className="blocked" role="alert">
            With the planted misread, the rules in effect already send {appliedWrong} wrong quote{appliedWrong === 1 ? '' : 's'} untouched. A new misread can do this to a live rule.
          </p>
        )}
        <p className="replay-sum">
          Proposed: <strong>{result.lanes.untouched}</strong> sent untouched, <strong>{result.lanes.review}</strong> after review, <strong>{result.lanes.held}</strong> held.{' '}
          Wrong quotes sent untouched: <strong className={result.wrongUntouched ? 'bad' : ''}>{result.wrongUntouched}</strong>.
        </p>
        {refused ? (
          <p className="blocked" role="alert">
            Refused. This change would send {result.wrongUntouched} quote{result.wrongUntouched === 1 ? '' : 's'} out untouched that the answer key says {result.wrongUntouched === 1 ? 'is' : 'are'} wrong. The queue keeps the rules in effect.
          </p>
        ) : proposing ? (
          <p className="safe">Safe to apply: by the answer key, none of the {total} saved requests would go out untouched with a wrong line, quantity, price or date, or with a claim or ask left unanswered.</p>
        ) : null}

        {!proposing ? (
          <p className="replay-empty">Move a rule and all {total} requests replay here from their saved extractions, with no model call. Nothing reaches the queue until you apply it, and a change that sends a wrong quote cannot be applied.</p>
        ) : result.changes.length === 0 ? (
          <p className="replay-empty">No request changes lane under the proposed rules.</p>
        ) : (
          <table className="changes">
            <thead>
              <tr>
                <th>Request</th>
                <th>In effect</th>
                <th>Proposed</th>
                <th>Gates</th>
              </tr>
            </thead>
            <tbody>
              {result.changes.map((c) => (
                <tr key={c.id} className={c.wrong ? 'is-wrong' : ''}>
                  <td data-label="Request"><div className="cell">
                    <button type="button" className="linkish" onClick={() => onOpen(c.id)}>
                      <span className="mono">{c.id}</span> {ROW_BY_ID.get(c.id)?.decision.accountName}
                    </button>
                  </div></td>
                  <td data-label="In effect"><div className="cell"><LaneChip lane={c.from} /></div></td>
                  <td data-label="Proposed"><div className="cell"><LaneChip lane={c.to} wrong={c.wrong} /></div></td>
                  <td data-label="Gates"><div className="cell">{c.gates.map((g) => GATE_SHORT[g]).join(', ') || 'none'}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
