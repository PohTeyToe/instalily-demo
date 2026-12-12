import { useMemo, useState } from 'react'
import { Checks } from './Checks.tsx'
import { ACCOUNTS, BOOK, CATALOG, HEADLINE, IDX, KEY, PLANTED, RECORDS, REQUESTS } from './data.ts'
import { decideRecord, replay, type ExtractionRecord } from './engine/pipeline.ts'
import { whyWrongUntouched } from './engine/score.ts'
import { SHIPPED_RULES, type Rules } from './engine/types.ts'
import { Limits } from './Limits.tsx'
import { Models } from './Models.tsx'
import { Queue } from './Queue.tsx'
import { RulesPanel } from './RulesPanel.tsx'

const realT = RECORDS.get(PLANTED.requestId)!
// The planted misread replaces the reading code uses; the record says so.
const PLANTED_RECORD: ExtractionRecord = {
  ...realT,
  final: 'small',
  escalation: null,
  small: { ...realT.small, model: 'planted misread (not model output)', raw: JSON.stringify(PLANTED.extraction, null, 2), extraction: PLANTED.extraction },
}

export default function App() {
  // Rules in effect drive the queue. The panel edits a proposal; it reaches
  // the queue only through Apply, which is disabled while the proposal would
  // send a wrong quote untouched.
  const [rules, setRules] = useState<Rules>(SHIPPED_RULES)
  const [draft, setDraft] = useState<Rules>(SHIPPED_RULES)
  const [selected, setSelected] = useState<string | null>(() => (window.matchMedia('(max-width: 860px)').matches ? null : 'T04'))
  const [planted, setPlanted] = useState(false)
  const edited = planted || JSON.stringify(rules) !== JSON.stringify(SHIPPED_RULES)

  const records = useMemo(() => (planted ? new Map(RECORDS).set(PLANTED.requestId, PLANTED_RECORD) : RECORDS), [planted])
  const decisions = useMemo(() => new Map(REQUESTS.map((r) => [r.id, decideRecord(r, records.get(r.id)!, IDX, rules)])), [rules, records])
  const inEffect = useMemo(() => new Map([...decisions].map(([id, d]) => [id, d.lane])), [decisions])
  const appliedWrong = useMemo(
    () => REQUESTS.filter((r) => whyWrongUntouched(decisions.get(r.id)!, KEY.get(r.id)!, r.from, BOOK) !== null).length,
    [decisions],
  )
  const result = useMemo(() => replay(REQUESTS, records, KEY, IDX, draft, inEffect), [draft, records, inEffect])
  const apply = () => {
    if (result.wrongUntouched === 0) setRules(draft)
  }
  const reset = () => {
    setRules(SHIPPED_RULES)
    setDraft(SHIPPED_RULES)
  }

  const open = (id: string) => {
    setSelected(id)
    document.getElementById('queue')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const sets = [
    ['Tuning', HEADLINE.tuning],
    ['Held-out', HEADLINE.held_out],
    ['Traps', HEADLINE.traps],
  ] as const

  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <a className="brand" href="#top">
            <span className="mark" aria-hidden="true" />
            Sent or Held
          </a>
          <nav aria-label="Sections">
            <a href="#queue">Queue</a>
            <a href="#rules">Rules</a>
            <a href="#models">Small model first</a>
            <a href="#checks">How it was checked</a>
            <a href="#limits">Limits</a>
          </nav>
          <a className="by" href="https://github.com/PohTeyToe" target="_blank" rel="noreferrer">
            Built by Abdallah Safi
          </a>
        </div>
      </header>

      <main id="top">
        <section className="intro" aria-labelledby="why">
          <div className="intro-text">
          <h1 id="why">
            Quote desk <span className="h1-sub">Kestrel Industrial Supply, a made-up distributor</span>
          </h1>
          <p>
            InstaLILY's quoting playbook says a quote should escalate, not guess. Six gates hold a request: margin below the floor, a new
            customer, a non-stock line, an order over the limit, an authorization it can't verify, a date it can't meet. A reviewer can
            change the rule. Drafting the quote isn't the hard part. Knowing which quotes are safe to send untouched is, and so is knowing
            what a rule change does to last month's quotes before it goes live. So I built that slice: 40 requests for a made-up
            distributor, a small model reading each one, and plain code doing the matching, pricing and gates, checked against an answer
            key written before any run. After a code review of that first build, I added 8 trap requests built to trip the reader.
          </p>
          <p>
            Start with the queue and open a held request to see what was found and why it stopped. Then move a rule and watch every
            request replay. The rules come from InstaLILY's public pages. The distributor, parts, prices and requests are made up, and the
            model outputs ran beforehand. This isn't InstaLILY's product, models or data, and InstaLILY didn't ask for it.
          </p>
          </div>
          <aside className="intro-aside" aria-label="Last month and where to start">
          <h2 className="aside-h">November under the shipped rules</h2>
          <table className="headline">
            <thead>
              <tr>
                <th>Set</th>
                <th className="num">Sent untouched</th>
                <th className="num">After review</th>
                <th className="num">Held</th>
                <th className="num">Wrong, sent untouched</th>
              </tr>
            </thead>
            <tbody>
              {sets.map(([name, x]) => (
                <tr key={name}>
                  <th scope="row">{name} <span className="muted">{x.requests}</span></th>
                  <td className="num">{x.untouched}</td>
                  <td className="num">{x.review}</td>
                  <td className="num">{x.held}</td>
                  <td className={`num ${x.wrongUntouched ? 'bad' : 'good'}`}>{x.wrongUntouched} <span className="target">target 0</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="legend">
            <span className="lg"><span className="tag tag-real">Real</span> InstaLILY's published gates, the model outputs (run Dec 12, 2026), and the code.</span>
            <span className="lg"><span className="tag tag-mock">Made up</span> Kestrel Industrial Supply, its {CATALOG.length} parts, {ACCOUNTS.length} accounts, competitor brands and all {REQUESTS.length} requests.</span>
          </p>
          <h2 className="aside-h">Where to start</h2>
          <ol className="starts">
            <li>
              <button type="button" className="linkish" onClick={() => open('T04')}>T04</button>, a 14-line bid list: 13 lines priced, one old competitor part it will not guess between, and a gland line that cannot make the date.
            </li>
            <li>
              <button type="button" className="linkish" onClick={() => open('T05')}>T05</button>, an email that tries to set its own price.
            </li>
            <li>
              <button type="button" className="linkish" onClick={() => open('X05')}>X05</button>, a trap with a day-first date that the first
              version of this code threw away.
            </li>
            <li>
              <a href="#rules">Propose a lower margin floor</a> and see what it would change before you apply it.
            </li>
          </ol>
          </aside>
        </section>

        <section id="queue" className="sec" aria-labelledby="queue-h">
          <div className="sec-head">
            <h2 id="queue-h">Queue</h2>
            <p>{REQUESTS.length} inbound requests from November, as an inside-sales rep would see them. Made up, and decided by code from saved model output.</p>
          </div>
          <Queue requests={REQUESTS} records={records} decisions={decisions} rules={rules} edited={edited} selected={selected} onSelect={setSelected} />
        </section>

        <section id="rules" className="sec" aria-labelledby="rules-h">
          <div className="sec-head">
            <h2 id="rules-h">Change a rule</h2>
            <p>
              InstaLILY's approval panel lets a reviewer approve, reject or change the rule. Here a proposed change replays every request
              from last month in your browser first. It reaches the queue only when you apply it, and Apply is refused while the change would
              send a quote the answer key says is wrong.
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
          ). Not affiliated with InstaLILY. Code, data and tests:{' '}
          <a href="https://github.com/PohTeyToe/instalily-demo" target="_blank" rel="noreferrer">
            github.com/PohTeyToe/instalily-demo
          </a>
          .
        </p>
      </footer>
    </>
  )
}
