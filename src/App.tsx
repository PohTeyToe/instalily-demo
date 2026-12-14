import { useMemo, useState } from 'react'
import { Board, tileOf } from './Board.tsx'
import { Checks } from './Checks.tsx'
import { BOOK, HEADLINE, IDX, KEY, PLANTED, RECORDS, REQUESTS } from './data.ts'
import { decideReading, decideRecord, replay, type ExtractionRecord } from './engine/pipeline.ts'
import { readRequest } from './engine/reader.ts'
import { whyWrongUntouched } from './engine/score.ts'
import { SHIPPED_RULES, type Rules } from './engine/types.ts'
import { Limits } from './Limits.tsx'
import { Models } from './Models.tsx'
import { Paste, SAMPLES, nowToronto, requestOf, type Draft } from './Paste.tsx'
import { Queue } from './Queue.tsx'
import { RulesPanel } from './RulesPanel.tsx'
import { fmtMoney } from './ui.tsx'

const realT = RECORDS.get(PLANTED.requestId)!
// The planted misread replaces the reading code uses; the record says so.
const PLANTED_RECORD: ExtractionRecord = {
  ...realT,
  final: 'small',
  escalation: null,
  small: { ...realT.small, model: 'planted misread (not model output)', raw: JSON.stringify(PLANTED.extraction, null, 2), extraction: PLANTED.extraction },
}

const PLATFORM = 'https://www.instalily.ai/how-it-works/platform'
const POLICY = 'https://www.instalily.ai/blog/how-to-protect-data-and-ip-when-an-ai-agent-gets-crm-and-erp-access'
const same = (a: Rules, b: Rules) => JSON.stringify(a) === JSON.stringify(b)

export default function App() {
  // Rules in effect drive the queue. The sliders edit a proposal that the
  // board shows at once; it reaches the queue only through Apply, which is
  // refused while the proposal would send a wrong quote untouched.
  const [rules, setRules] = useState<Rules>(SHIPPED_RULES)
  const [draft, setDraft] = useState<Rules>(SHIPPED_RULES)
  const [selected, setSelected] = useState<string | null>(() => (window.matchMedia('(max-width: 860px)').matches ? null : 'T04'))
  const [planted, setPlanted] = useState(false)
  const [paste, setPaste] = useState<Draft>(() => ({ text: SAMPLES[0].text, account: SAMPLES[0].from, received: nowToronto() }))
  const [placed, setPlaced] = useState(false)
  const mine = placed ? paste : null
  const edited = planted || !same(rules, SHIPPED_RULES)

  const records = useMemo(() => (planted ? new Map(RECORDS).set(PLANTED.requestId, PLANTED_RECORD) : RECORDS), [planted])
  const decisions = useMemo(() => new Map(REQUESTS.map((r) => [r.id, decideRecord(r, records.get(r.id)!, IDX, rules)])), [rules, records])
  const inEffect = useMemo(() => new Map([...decisions].map(([id, d]) => [id, d.lane])), [decisions])
  const appliedWrongIds = useMemo(
    () => REQUESTS.filter((r) => whyWrongUntouched(decisions.get(r.id)!, KEY.get(r.id)!, r.from, BOOK) !== null).map((r) => r.id),
    [decisions],
  )
  const appliedWrong = appliedWrongIds.length
  const result = useMemo(() => replay(REQUESTS, records, KEY, IDX, draft, inEffect), [draft, records, inEffect])
  const proposing = !same(draft, rules)
  const refused = proposing && result.wrongUntouched > 0

  const tiles = useMemo(() => {
    const wrong = new Set(result.changes.filter((c) => c.wrong).map((c) => c.id))
    const out = REQUESTS.map((r) => tileOf(r.id, decideRecord(r, records.get(r.id)!, IDX, draft), inEffect.get(r.id)!, wrong.has(r.id)))
    if (mine) {
      const req = requestOf(mine.text, mine.account, mine.received)
      const rd = readRequest(mine.text, mine.received, IDX)
      const now = decideReading(req, rd.extraction, IDX, draft, 'plain reader', rd.doubts)
      const was = decideReading(req, rd.extraction, IDX, rules, 'plain reader', rd.doubts)
      out.push(tileOf('YOU', now, was.lane, false, true))
    }
    return out
  }, [result, records, inEffect, mine, draft, rules])

  const apply = () => {
    if (result.wrongUntouched === 0) setRules(draft)
  }
  const reset = () => {
    setRules(SHIPPED_RULES)
    setDraft(SHIPPED_RULES)
  }
  const open = (id: string) => {
    if (id === 'YOU') return document.getElementById('paste')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setSelected(id)
    document.getElementById('queue')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const tryRefusal = () => {
    setPlanted(true)
    setDraft({ ...rules, marginFloorPct: 15 })
    document.getElementById('top')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const moved = result.changes.filter((c) => c.from !== c.to).length
  const A = HEADLINE.all

  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <a className="brand" href="#top">
            <span className="mark" aria-hidden="true" />
            Sent or Held
          </a>
          <nav aria-label="Sections">
            <a href="#paste">Your request</a>
            <a href="#calls">What I decided</a>
            <a href="#queue">Queue</a>
            <a href="#models">Small model first</a>
            <a href="#checks">How it was checked</a>
          </nav>
          <a className="by" href="https://github.com/PohTeyToe" target="_blank" rel="noreferrer">
            Abdallah Safi
          </a>
        </div>
      </header>

      <div className="stage" id="top">
        <div className="stage-in">
          <div className="pitch">
            <h1>A Win rule change isn't a release. Replay it first.</h1>
            <p className="h1-2">Code is verified before release; rules are configuration. So this desk replays every saved request before a rule goes live.</p>
            <p className="src">
              Sources: <a href={PLATFORM} target="_blank" rel="noreferrer">platform page</a> ("verified before release"),{' '}
              <a href={POLICY} target="_blank" rel="noreferrer">Dec 1 post</a> ("Policy is configuration, not a release")
            </p>
          </div>

          <div className="board-wrap">
            <Board tiles={tiles} onOpen={open} />
            <p className="fine">Kestrel Industrial Supply and its {REQUESTS.length} requests are made up.</p>
          </div>

          <form className="strip" onSubmit={(e) => e.preventDefault()} aria-label="Proposed rules">
              <p className="try">Drag a rule. Every request replays.</p>
              <label className="sl">
                <span className="sl-top">
                  <span>Margin floor</span>
                  <output>{draft.marginFloorPct.toFixed(1)}%</output>
                </span>
                <input aria-label="Margin floor, percent" type="range" min={10} max={25} step={0.5} value={draft.marginFloorPct} onChange={(e) => setDraft({ ...draft, marginFloorPct: Number(e.target.value) })} />
              </label>
              <label className="sl">
                <span className="sl-top">
                  <span>Auto-send cap</span>
                  <output>{fmtMoney(draft.orderCap).replace('.00', '')}</output>
                </span>
                <input aria-label="Auto-send order cap, dollars" type="range" min={1000} max={40000} step={500} value={draft.orderCap} onChange={(e) => setDraft({ ...draft, orderCap: Number(e.target.value) })} />
              </label>
              <div className="strip-go">
                <button type="button" className={`apply${refused ? ' is-refused' : ''}`} disabled={!proposing || refused} onClick={apply}>
                  {refused ? 'Apply refused' : 'Apply'}
                </button>
                <p className={`status${appliedWrong && !proposing ? ' is-bad' : ''}`} aria-live="polite">
                  {!proposing
                    ? appliedWrong
                      ? `${appliedWrongIds.join(', ')} goes out wrong under the rules in effect.`
                      : same(rules, SHIPPED_RULES)
                        ? 'Shipped rules.'
                        : 'Applied to the queue.'
                    : refused
                      ? `${result.changes.filter((c) => c.wrong).map((c) => c.id).join(', ')} would go out wrong.`
                      : moved
                        ? `${moved} move, none go out wrong. Apply sends it to the queue.`
                        : 'Nothing moves.'}
                  {(proposing || !same(rules, SHIPPED_RULES)) && (
                    <button type="button" className="linkish" onClick={reset}>
                      Reset
                    </button>
                  )}
                </p>
              </div>
              <label className="plant">
                <input
                  type="checkbox"
                  checked={planted}
                  onChange={(e) => {
                    setPlanted(e.target.checked)
                    // at the shipped floor the misread is held anyway; propose a lower one to show the refusal
                    if (e.target.checked && draft.marginFloorPct > 15) setDraft({ ...draft, marginFloorPct: 15 })
                  }}
                />
                Plant a misread <span>(not model output)</span>
              </label>
          </form>
        </div>
      </div>

      <main>
        <section id="paste" className="sec" aria-labelledby="paste-h">
          <div className="sec-head">
            <h2 id="paste-h">Paste your own request</h2>
            <p>The same engine matches, prices and dates it, and the six gates from InstaLILY's Win page decide its lane, under the rules on the board.</p>
          </div>
          <Paste rules={draft} draft={paste} setDraft={setPaste} placed={placed} onPlace={() => setPlaced(true)} />
        </section>

        <section id="calls" className="sec" aria-labelledby="calls-h">
          <div className="sec-head">
            <h2 id="calls-h">What I decided</h2>
          </div>
          <ol className="calls">
            <li>
              <div>
              <strong>The model only reads.</strong> Code matches, prices, dates and gates every line, so a model never sets a price.{' '}
              <button type="button" className="linkish" onClick={() => open('T05')}>T05 tries to set its own price</button>
              </div>
            </li>
            <li>
              <div>
              <strong>A part number the request never wrote is dropped.</strong> A model that "fixes" a typo can't slip a guess through.{' '}
              <button type="button" className="linkish" onClick={() => open('T24')}>T24 has an O typed as a zero</button>
              </div>
            </li>
            <li>
              <div>
              <strong>Apply is refused while any of the {REQUESTS.length} replayed quotes would go out wrong.</strong> Their reviewer can change a rule; this checks the
              change against last month first.{' '}
              <button type="button" className="linkish" onClick={tryRefusal}>Plant a misread and lower the floor</button>
              </div>
            </li>
            <li>
              <div>
              <strong>Pasted text never goes out untouched.</strong> Its reader is pattern code. Two review rounds kept finding wording it
              misread, so I stopped patching: its best lane is After review, and a person checks every quote it reads.{' '}
              <a href="#paste">Try it</a>
              </div>
            </li>
            <li>
              <div>
              <strong>Small model first.</strong> Gemma read all {A.requests}; code sent {A.escalated} to a larger model, only when the output failed
              the schema or left a line unresolved. <a href="#models">The {A.escalated}</a>
              </div>
            </li>
            <li>
              <div>
              <strong>{HEADLINE.held_out.requests} held-out requests, written before any run.</strong> Never used to tune a rule or prompt, scored on
              their own, because their Toronto hackathon scored "fixes that survive tests you have not seen". <a href="#checks">Scores</a>
              </div>
            </li>
          </ol>
        </section>

        <section id="queue" className="sec" aria-labelledby="queue-h">
          <div className="sec-head">
            <h2 id="queue-h">Queue</h2>
            <p>
              {REQUESTS.length} inbound requests from November under the rules in effect, as an inside-sales rep would see them, with what was found
              and why each one stopped.
            </p>
          </div>
          <Queue requests={REQUESTS} records={records} decisions={decisions} rules={rules} edited={edited} proposal={proposing} selected={selected} onSelect={setSelected} />
        </section>

        <section id="rules" className="sec" aria-labelledby="rules-h">
          <div className="sec-head">
            <h2 id="rules-h">Every rule</h2>
            <p>
              The board's two sliders plus the new-customer gate and the substitute policy. Each proposal replays every request from its saved
              reading; Apply is refused while it would send a quote the answer key says is wrong.
            </p>
          </div>
          <RulesPanel draft={draft} setDraft={setDraft} applied={rules} onApply={apply} onReset={reset} planted={planted} setPlanted={setPlanted} result={result} appliedWrong={appliedWrong} total={REQUESTS.length} onOpen={open} />
        </section>

        <section id="models" className="sec" aria-labelledby="models-h">
          <div className="sec-head">
            <h2 id="models-h">Small model first</h2>
            <p>A small local model reads every request. Code escalates to a larger one only when the output fails the schema or leaves a line unresolved.</p>
          </div>
          <Models onOpen={open} />
        </section>

        <section id="checks" className="sec" aria-labelledby="checks-h">
          <div className="sec-head">
            <h2 id="checks-h">How it was checked</h2>
            <p>An answer key written before any run, scored per line, with the held-out set scored on its own.</p>
          </div>
          <Checks onOpen={open} />
        </section>

        <section id="limits" className="sec" aria-labelledby="limits-h">
          <div className="sec-head">
            <h2 id="limits-h">Method and limits</h2>
          </div>
          <Limits />
        </section>
      </main>

      <footer className="foot">
        <p>
          Sent or Held, built by Abdallah Safi (
          <a href="https://github.com/PohTeyToe" target="_blank" rel="noreferrer">
            github.com/PohTeyToe
          </a>
          ). The six gates and the approval panel come from InstaLILY's public Win page; the distributor, parts, prices and requests are made
          up. Not InstaLILY's product, models or data, and not affiliated with InstaLILY. Code, data and tests:{' '}
          <a href="https://github.com/PohTeyToe/instalily-demo" target="_blank" rel="noreferrer">
            github.com/PohTeyToe/instalily-demo
          </a>
          .
        </p>
      </footer>
    </>
  )
}
