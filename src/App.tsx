import { useEffect, useMemo, useState } from 'react'
import type { Decision, Rules } from './engine/types.ts'
import { ACCOUNTS, HEADLINE, PLANTED, REQUESTS } from './data.ts'
import { canApply, nowToronto, original, preview, quoteInput, returningBuyer, savedBatch, trialRules, winEmail, type Batch, type Input } from './desk.ts'
import { Press } from './Press.tsx'
import { RulesPanel } from './RulesPanel.tsx'
import { Queue, type Browse } from './Queue.tsx'
import { Paste } from './Paste.tsx'
import { Checks } from './Checks.tsx'
import { CONTROL, dollars, Margin, REPO, WIN } from './ui.tsx'

const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

function finding(d: Decision, rules: Rules, planted: boolean, refused: boolean) {
  if (planted) {
    const loss = original.get(PLANTED.requestId)!.total - d.total
    return {
      title: <>{refused ? 'Replay blocks' : 'The margin rule catches'} a <em>{dollars(loss)}</em> error.</>,
      hint: refused
        ? `At a ${rules.marginFloorPct}% margin floor, the wrong quantity clears every gate.`
        : 'Lower the minimum margin to see what the replay catches.',
    }
  }
  if (d.gates.includes('order_cap')) return {
    title: <>The <em>{dollars(d.total)}</em> quote exceeds the demo limit.</>,
    hint: `The limit in rule replay is ${dollars(rules.orderCap)}.`,
  }
  if (d.gates.length === 1 && d.gates[0] === 'new_customer' && !d.unresolved.length) return {
    title: <>Only Win’s new customer rule holds this <em>{dollars(d.total)}</em> quote.</>,
    hint: 'Win’s buyer has an account. Ours is new.',
  }
  if (d.lane === 'held') return {
    title: <>Win’s sample needs a decision.</>,
    hint: 'Open the email to see what stopped it.',
  }
  return {
    title: <>Same <em>{dollars(d.total)}</em> quote. All six gates clear.</>,
    hint: rules.newCustomerGate
      ? 'A person still checks the parts matched by description.'
      : 'The new customer rule is off. A person still checks the matches.',
  }
}

export default function App() {
  const [paused, setPaused] = useState(motion.matches)
  const [received] = useState(nowToronto)
  const [custom, setCustom] = useState<Input | null>(null)
  const [buyer, setBuyer] = useState(winEmail.account)
  const [rules, setRules] = useState(HEADLINE.rules)
  const [draft, setDraft] = useState(rules)
  const [planted, setPlanted] = useState(false)
  const [browse, setBrowse] = useState<Browse | null>(null)
  const applied = useMemo(() => preview(rules, false, original), [rules])
  const batch = useMemo(() => preview(draft, planted, applied.decisions), [draft, planted, applied])
  const open = (source: Batch, id?: string) =>
    setBrowse({
      batch: source,
      name: source === applied ? 'Applied queue' : source === savedBatch ? 'Original run' : 'Rule preview',
      id,
    })
  const sample = useMemo(() => quoteInput({ ...winEmail, account: buyer }, received, draft), [buyer, received, draft])
  const quote = custom ? quoteInput(custom, received, draft) : sample
  const returning = ACCOUNTS.some((a) => a.id === buyer && !a.isNew)
  const d = planted ? batch.decisions.get(PLANTED.requestId)! : sample.d
  const refused = planted && batch.wrongUntouched > 0
  const { title, hint } = finding(d, draft, planted, refused)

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
    setDraft(planted ? rules : trialRules(draft))
  }

  useEffect(() => {
    const update = () => setPaused(motion.matches)
    motion.addEventListener('change', update)
    return () => motion.removeEventListener('change', update)
  }, [])

  function reset() {
    setPlanted(false)
    setRules(HEADLINE.rules)
    setDraft(HEADLINE.rules)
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
              InstaLILY Win ↗
            </a>{' '}
            <i /> {planted ? 'Planted misread' : 'Mock quote'}
          </div>
          <h1 id="finding" aria-live="polite">{title}</h1>
          <p>{hint}</p>
          <Press
            d={d}
            planted={planted}
            refused={refused}
            open={planted ? () => open(batch, d.requestId) : showEmail}
            paused={paused}
            toggle={() => setPaused(!paused)}
          />
          <div className="lever">
            {planted ? (
              <Margin name="Minimum margin for the misread" value={draft.marginFloorPct}
                change={(marginFloorPct) => setDraft({ ...draft, marginFloorPct })} />
            ) : (
              <div className="seg" role="group" aria-label="Mock buyer for Win’s email">
                <button aria-pressed={!returning} onClick={() => setBuyer(winEmail.account)}>New buyer</button>
                <button aria-pressed={returning} onClick={() => setBuyer(returningBuyer)}>Returning buyer</button>
              </div>
            )}
            <button className="primary" onClick={plant}>
              {planted ? 'Back to Win email' : 'Plant a misread'} <span>{planted ? '↶' : '→'}</span>
            </button>
          </div>
          <a className="under" href="#rules">
            Replay all {REQUESTS.length} mock requests ↓
          </a>
          <small className="wrap">
            Independent demo. InstaLILY didn’t request it. The distributor, accounts, parts and competitor names are fictional.
          </small>
        </section>
        <RulesPanel
          batch={batch}
          applied={applied}
          change={setDraft}
          browse={setBrowse}
          reset={reset}
          plant={plant}
          apply={() => {
            if (canApply(batch, rules)) {
              setRules(draft)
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
