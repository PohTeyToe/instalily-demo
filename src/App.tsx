import { useEffect, useMemo, useRef, useState } from 'react'
import type { Decision, Rules } from './engine/types.ts'
import { ACCOUNTS, HEADLINE, PLANTED, REQUESTS } from './data.ts'
import { canApply, nowToronto, original, preview, quoteInput, returningBuyer, savedBatch, sameRules, trialRules, winEmail, type Batch, type Input } from './desk.ts'
import { Press } from './Press.tsx'
import { RulesPanel } from './RulesPanel.tsx'
import { Queue, type Browse } from './Queue.tsx'
import { Paste } from './Paste.tsx'
import { Checks } from './Checks.tsx'
import { CONTROL, dollars, Margin, REPO, WIN } from './ui.tsx'

const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const stages = {
  held: { duration: 1450, next: 'cleared' },
  cleared: { duration: 1200, next: 'refused' },
  refused: { duration: 850, next: 'done' },
} as const
type Stage = keyof typeof stages | 'done' | 'manual'

function finding(d: Decision, batch: Batch, current: Rules, refused: boolean) {
  const { rules, planted } = batch
  if (planted) {
    const loss = <em>{dollars(original.get(PLANTED.requestId)!.total - d.total)}</em>
    if (d.lane === 'held') return {
      title: <>The margin gate caught a planted {loss} underquote.</>,
      hint: `The quote’s ${d.marginPct}% margin falls below the ${rules.marginFloorPct}% minimum.`,
    }
    const oneChange = current.marginFloorPct > d.marginPct! && sameRules({ ...current, marginFloorPct: rules.marginFloorPct }, rules)
    return {
      title: <>A planted {loss} underquote passed all six gates{oneChange && ' after one rule change'}.</>,
      hint: refused
        ? 'The quote would go out without human review. Replay blocked the change.'
        : 'The quote would go out without human review. Checking the answer key…',
    }
  }
  if (d.gates.includes('order_cap')) return {
    title: <>The <em>{dollars(d.total)}</em> quote exceeds the demo limit.</>,
    hint: `The limit in rule replay is ${dollars(rules.orderCap)}.`,
  }
  if (d.gates.length === 1 && d.gates[0] === 'new_customer' && !d.unresolved.length) return {
    title: <>Only this demo’s new customer gate holds the quote.</>,
    hint: 'Win’s sample buyer has an account. This mock buyer doesn’t.',
  }
  if (d.lane === 'held') return {
    title: <>Win’s sample needs a decision.</>,
    hint: 'Open the email to see what stopped it.',
  }
  return {
    title: <>Same mock price. All six gates clear.</>,
    hint: rules.newCustomerGate
      ? 'A person still checks the parts matched by description.'
      : 'The new customer rule is off. A person still checks the matches.',
  }
}

export default function App() {
  const [stage, setStage] = useState<Stage>(motion.matches ? 'done' : 'held')
  const [paused, setPaused] = useState(false)
  const [received] = useState(nowToronto)
  const [custom, setCustom] = useState<Input | null>(null)
  const [buyer, setBuyer] = useState(winEmail.account)
  const [rules, setRules] = useState(HEADLINE.rules)
  const [draft, setDraft] = useState(() => trialRules(rules))
  const [planted, setPlanted] = useState(true)
  const [browse, setBrowse] = useState<Browse | null>(null)
  const applied = useMemo(() => preview(rules, false, original), [rules])
  const displayed = stage === 'held' ? rules : draft
  const batch = useMemo(() => preview(displayed, planted, applied.decisions), [displayed, planted, applied])
  const open = (source: Batch, id?: string) =>
    setBrowse({
      batch: source,
      name: source === applied ? 'Applied queue' : source === savedBatch ? 'Original run' : 'Rule preview',
      id,
    })
  const sample = useMemo(() => quoteInput({ ...winEmail, account: buyer }, received, displayed), [buyer, received, displayed])
  const quote = custom ? quoteInput(custom, received, displayed) : sample
  const returning = ACCOUNTS.some((a) => a.id === buyer && !a.isNew)
  const d = planted ? batch.decisions.get(PLANTED.requestId)! : sample.d
  const checking = stage === 'cleared'
  const refused = planted && batch.wrongUntouched > 0 && !checking
  const { title, hint } = finding(d, batch, rules, refused)

  // The opening replays two real previews. Neither changes the applied queue.
  // A manual edit takes over immediately and cancels the sequence.
  function change(next: Rules) {
    setStage('manual')
    setPaused(false)
    setDraft(next)
  }

  const elapsed = useRef(0)
  useEffect(() => { elapsed.current = 0 }, [stage])
  useEffect(() => {
    if (paused || stage === 'manual' || stage === 'done') return
    const step = stages[stage]
    const start = performance.now()
    const timer = window.setTimeout(() => setStage(step.next), step.duration - elapsed.current)
    return () => {
      window.clearTimeout(timer)
      elapsed.current += performance.now() - start
    }
  }, [stage, paused])

  function edit(next: Input) {
    if (next.text !== winEmail.text) return setCustom(next)
    setBuyer(next.account)
    setCustom(null)
  }

  function showEmail() {
    setCustom(null)
    document.getElementById('paste')?.scrollIntoView()
  }

  function plant() {
    setPlanted(!planted)
    change(planted ? rules : trialRules(draft))
  }

  useEffect(() => {
    const update = () => {
      if (motion.matches) {
        setStage((s) => s === 'manual' ? s : 'done')
        setPaused(false)
      }
    }
    motion.addEventListener('change', update)
    return () => motion.removeEventListener('change', update)
  }, [])

  function reset() {
    setPlanted(false)
    setRules(HEADLINE.rules)
    change(HEADLINE.rules)
  }

  return (
    <div className={paused ? 'paused' : ''} id="top">
      <header className="nav wrap">
        <a href="#top" className="wordmark">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          Sent or Held
        </a>
        <nav aria-label="Quote desk">
          <a href="#rules">Rule replay</a>
          <a href="#paste">Your request</a>
          <a href="#checks">Model results</a>
        </nav>
        <button className="primary" onClick={() => open(applied)}>
          Open queue <span>↗</span>
        </button>
      </header>
      <main>
        <section className="hero" aria-labelledby="finding">
          <div className="kicker">
            <a href={WIN} target="_blank" rel="noreferrer">
              Win’s six published gates ↗
            </a>{' '}
            <i /> Rebuilt here on mock orders {planted && <><i /> Planted misread</>}
          </div>
          <h1 id="finding" aria-live="polite">{title}</h1>
          <p>{hint}</p>
          <Press
            d={d}
            planted={planted}
            refused={refused}
            open={planted ? () => open(batch, d.requestId) : showEmail}
            paused={paused}
            replay={stage === 'done'}
            toggle={stage === 'manual' ? undefined : () => stage === 'done' ? setStage('held') : setPaused(!paused)}
          />
          <div className="lever">
            {planted ? (
              <Margin name="Minimum margin for the misread" from={rules.marginFloorPct} value={displayed.marginFloorPct}
                change={(marginFloorPct) => change({ ...displayed, marginFloorPct })} />
            ) : (
              <div className="seg" role="group" aria-label="Mock buyer for Win’s email">
                <button aria-pressed={!returning} onClick={() => setBuyer(winEmail.account)}>New buyer</button>
                <button aria-pressed={returning} onClick={() => setBuyer(returningBuyer)}>Returning buyer</button>
              </div>
            )}
            <button className="primary" onClick={plant}>
              {planted ? 'Try Win’s email' : 'Plant a misread'} <span>→</span>
            </button>
          </div>
          <a className="under" href="#rules">
            Replay {REQUESTS.length} requests ↓
          </a>
          <small className="wrap">
            Independent demo. InstaLILY didn’t request it. The distributor, accounts, parts and competitor names are fictional.
          </small>
        </section>
        <RulesPanel
          batch={batch}
          checking={checking}
          applied={applied}
          change={change}
          browse={setBrowse}
          reset={reset}
          plant={plant}
          apply={() => {
            if (canApply(batch, rules)) {
              setStage('manual')
              setRules(displayed)
              setPlanted(false)
            }
          }}
        />
        <Paste batch={batch} browse={setBrowse} draft={custom ?? { ...winEmail, account: buyer }} setDraft={edit} quote={quote} />
        <Checks open={(id) => open(savedBatch, id)} />
      </main>
      <footer className="wrap">
        <div>
          <b>Sent or Held</b> by Abdallah Safi · React, TypeScript and Vitest
          <p>
            Kestrel Industrial Supply, stock and prices are mock. Quotes stay in your browser.
          </p>
        </div>
        <nav aria-label="Sources">
          <a href={WIN} target="_blank" rel="noreferrer">
            Win ↗
          </a>
          <a href={CONTROL} target="_blank" rel="noreferrer">
            Control ↗
          </a>
          <a href="https://instalily-demo.vercel.app" target="_blank" rel="noreferrer">
            Live ↗
          </a>
          <a href={REPO} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
          <a href="#top">Top ↑</a>
        </nav>
      </footer>
      {browse && <Queue {...browse} close={() => setBrowse(null)} />}
    </div>
  )
}
