import { KEY, PLANTED, REQUESTS } from './data.ts'
import { canApply, original, sameRules, savedBatch, trialRules, type Batch } from './desk.ts'
import type { Rules } from './engine/types.ts'
import { dollars, LANES, LANE_LABEL, Limit } from './ui.tsx'
import type { Browse } from './Queue.tsx'

const { requestId } = PLANTED
const box = KEY.get(requestId)!.lines.find((l) => l.per_pack)!
const singles = PLANTED.extraction.lines.find((l) => l.ref === box.ref)!.qty

function PackingSlip({ batch, inspect }: { batch: Batch; inspect: () => void }) {
  const mistake = batch.decisions.get(requestId)!
  return (
    <div className="packing">
      <div className="boxes" aria-hidden="true">
        {Array.from({ length: box.qty }, (_, i) => (
          <span key={i}>
            {Array.from({ length: box.per_pack! }, (_, j) => (
              <i key={j} className={j < singles / box.qty ? 'solid' : ''} />
            ))}
          </span>
        ))}
      </div>
      <p>
        Reading {box.qty} boxes of {box.per_pack} as {singles} parts cuts{' '}
        <b>{dollars(original.get(requestId)!.total - mistake.total)}</b> off the quote.
      </p>
      <button className="text" onClick={inspect}>
        Inspect {requestId} ↗
      </button>
    </div>
  )
}

export function RulesPanel({
  batch,
  applied,
  change,
  browse,
  reset,
  plant,
  apply,
}: {
  batch: Batch
  applied: Batch
  change: (rules: Rules) => void
  browse: (options: Browse) => void
  reset: () => void
  plant: () => void
  apply: () => void
}) {
  const { rules, changes, planted } = batch
  const refusal = changes.find((c) => c.wrong)
  const moved = changes.filter((c) => c.from !== c.to)
  const current = sameRules(applied.rules, rules)
  const showReset = planted || !current || !sameRules(rules, savedBatch.rules)
  const query: Browse = { batch, name: current && !planted ? 'Applied queue' : 'Rule preview' }
  return (
    <section id="rules" className="band">
      <div className="wrap">
        <div className="kicker">Rule replay · Mock orders</div>
        <h2>Which quotes go out?</h2>
        <p>Change a rule. Your browser replays all {REQUESTS.length} requests before you apply it.</p>
        <div className="spread">
          <div className="controls">
            <Limit name="Demo quote limit for replay" value={rules.orderCap} change={(orderCap) => change({ ...rules, orderCap })} />
            <label className="range">
              <span>
                Minimum margin <output>{rules.marginFloorPct}%</output>
              </span>
              <input
                aria-label="Minimum margin"
                type="range"
                min={10}
                max={25}
                step={0.5}
                value={rules.marginFloorPct}
                onChange={(e) => change({ ...rules, marginFloorPct: Number(e.target.value) })}
              />
            </label>
            <label className="switch">
              Hold new customers
              <input
                type="checkbox"
                checked={rules.newCustomerGate}
                onChange={(e) => change({ ...rules, newCustomerGate: e.target.checked })}
              />
            </label>
            <div className="seg" role="group" aria-label="Substitutes">
              <span>Substitutes</span>
              {(['review', 'hold', 'send'] as const).map((p) => (
                <button
                  key={p}
                  aria-pressed={rules.substitutePolicy === p}
                  onClick={() => change({ ...rules, substitutePolicy: p })}
                >
                  {p[0].toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
            <button className="plant" aria-pressed={planted} onClick={plant}>
              <b>{planted ? 'Remove misread' : 'Plant a misread'}</b>
              <small>
                {planted ? 'Restore applied rules' : `Mock error at ${trialRules(rules).marginFloorPct}% margin floor`}
              </small>
            </button>
          </div>
          <div className={planted ? 'outcomes experiment' : 'outcomes'}>
            <div className="label-row">
              <b>{planted ? 'Preview with mock error' : current ? 'Applied queue' : 'Rule preview'}</b>
              <button className="text" onClick={() => browse(query)}>
                Open all ↗
              </button>
            </div>
            {LANES.map((lane) => {
              const count = batch.lanes[lane]
              return (
                <button key={lane} className={'lane ' + lane} disabled={!count} onClick={() => browse({ ...query, lane })}>
                  <span>
                    {LANE_LABEL[lane]}{' '}
                    <b>
                      {count}
                      {count > 0 && ' ↗'}
                    </b>
                  </span>
                  <span className="slips" aria-hidden="true">
                    {REQUESTS.map((r, i) => (
                      <i key={r.id} className={i < count ? 'filled' : ''} />
                    ))}
                  </span>
                </button>
              )
            })}
            {planted && <PackingSlip batch={batch} inspect={() => browse({ ...query, id: requestId })} />}
            <div className="actions">
              <div className="feedback" aria-live="polite">
                {refusal ? (
                  <b className="bad">{refusal.id} would go out wrong.</b>
                ) : planted ? (
                  'The mock error stays held.'
                ) : current ? (
                  'The queue uses these rules.'
                ) : moved.length ? (
                  <button className="text" onClick={() => browse({ ...query, changed: true })}>
                    See what moved ({moved.length}) ↗
                  </button>
                ) : (
                  'No quotes moved.'
                )}
              </div>
              {showReset && (
                <button className="text" onClick={reset}>
                  Reset
                </button>
              )}
              <button
                className={refusal ? 'primary refused' : 'primary'}
                onClick={apply}
                disabled={!canApply(batch, applied.rules)}
              >
                {refusal ? 'Apply refused' : 'Apply'}
              </button>
            </div>
            <small>Apply blocks a rule if an automatic quote disagrees with the answer key. Changes last until you reload.</small>
          </div>
        </div>
      </div>
    </section>
  )
}
