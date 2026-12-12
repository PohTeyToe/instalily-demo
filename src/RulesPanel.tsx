import { PLANTED, ROW_BY_ID } from './data.ts'
import type { ReplayChange } from './engine/pipeline.ts'
import { SHIPPED_RULES, type Rules, type SubstitutePolicy } from './engine/types.ts'
import { GATE_SHORT, LaneChip, fmtMoney } from './ui.tsx'

export function RulesPanel({
  rules,
  setRules,
  planted,
  setPlanted,
  result,
  onOpen,
}: {
  rules: Rules
  setRules: (r: Rules) => void
  planted: boolean
  setPlanted: (p: boolean) => void
  result: { changes: ReplayChange[]; lanes: Record<'untouched' | 'review' | 'held', number>; wrongUntouched: number }
  onOpen: (id: string) => void
}) {
  const rulesEdited = JSON.stringify(rules) !== JSON.stringify(SHIPPED_RULES)
  const edited = rulesEdited || planted
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules({ ...rules, [k]: v })

  return (
    <div className="rules">
      <form className="controls" onSubmit={(e) => e.preventDefault()} aria-label="Rules">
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
          <input aria-label="Auto-send order cap, dollars" type="range" min={5000} max={50000} step={1000} value={rules.orderCap} onChange={(e) => set('orderCap', Number(e.target.value))} />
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
        <button type="button" className="reset" disabled={!rulesEdited} onClick={() => setRules(SHIPPED_RULES)}>
          Reset to shipped rules
        </button>
        <label className="ctl ctl-check plant">
          <input type="checkbox" checked={planted} onChange={(e) => setPlanted(e.target.checked)} />
          <span>
            Plant a misread to test the check
            <span className="ctl-note">{PLANTED.what}</span>
          </span>
        </label>
      </form>

      <div className="replay" aria-live="polite">
        <p className="replay-sum">
          <strong>{result.lanes.untouched}</strong> sent untouched, <strong>{result.lanes.review}</strong> after review, <strong>{result.lanes.held}</strong> held.{' '}
          Wrong quotes sent untouched: <strong className={result.wrongUntouched ? 'bad' : ''}>{result.wrongUntouched}</strong>.
        </p>
        {result.wrongUntouched > 0 ? (
          <p className="blocked" role="alert">
            This rule change would be blocked. It sends {result.wrongUntouched} quote{result.wrongUntouched === 1 ? '' : 's'} out untouched that the answer key says {result.wrongUntouched === 1 ? 'is' : 'are'} wrong.
          </p>
        ) : edited ? (
          <p className="safe">No request would go out untouched with a wrong line, price or date{planted ? ' under these rules, even with the planted misread' : ' under these rules'}.</p>
        ) : null}

        {!edited ? (
          <p className="replay-empty">These are the shipped rules. Move one and all 40 requests replay here from their saved extractions, with no model call.</p>
        ) : result.changes.length === 0 ? (
          <p className="replay-empty">No request changes lane under these rules.</p>
        ) : (
          <table className="changes">
            <thead>
              <tr>
                <th>Request</th>
                <th>Before</th>
                <th>Now</th>
                <th>Gates now</th>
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
                  <td data-label="Before"><div className="cell"><LaneChip lane={c.from} /></div></td>
                  <td data-label="Now"><div className="cell"><LaneChip lane={c.to} wrong={c.wrong} /></div></td>
                  <td data-label="Gates now"><div className="cell">{c.gates.map((g) => GATE_SHORT[g]).join(', ') || 'none'}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
