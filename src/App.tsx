import { useEffect, useMemo, useState } from 'react'
import { HEADLINE, REQUESTS } from './data.ts'
import { canApply, capAbove, original, preview, pump, savedBatch, trialRules, type Batch } from './desk.ts'
import { Press } from './Press.tsx'
import { RulesPanel } from './RulesPanel.tsx'
import { Queue, type Browse } from './Queue.tsx'
import { Paste } from './Paste.tsx'
import { Checks } from './Checks.tsx'
import { CONTROL, dollars, Limit, REPO, WIN } from './ui.tsx'

const project = REQUESTS.find((r) => r.id === pump)!.body.match(/\bproject ([\w-]+)/i)?.[1] ?? 'the project reference'
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

export default function App() {
  const [paused, setPaused] = useState(motion.matches)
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
  const d = batch.decisions.get(pump)!
  const over = d.gates.includes('order_cap')
  const low = d.gates.includes('margin')
  const cap = over ? capAbove(d.total) : HEADLINE.rules.orderCap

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
              InstaLILY Win gates ↗
            </a>{' '}
            <i /> Mock quote
          </div>
          <h1 id="finding" aria-live="polite">
            A <em>{dollars(d.total)}</em> quote {over ? 'hits the limit.' : low ? 'misses the margin.' : 'still needs review.'}
          </h1>
          <p>
            {over
              ? 'Raise the limit to see what happens next.'
              : low
                ? 'Restore the original minimum to continue.'
                : `A reviewer still has to add ${project} and check the staggered delivery.`}
          </p>
          <Press d={d} rules={draft} open={() => open(batch, pump)} paused={paused} toggle={() => setPaused(!paused)} />
          <div className="lever">
            <Limit
              name="Demo quote limit for the pump station"
              value={draft.orderCap}
              change={(orderCap) => setDraft({ ...draft, orderCap })}
            />
            {!over && low ? (
              <button className="primary" onClick={() => setDraft({ ...draft, marginFloorPct: HEADLINE.rules.marginFloorPct })}>
                Restore margin
              </button>
            ) : (
              <button className="primary" onClick={() => setDraft({ ...draft, orderCap: cap })}>
                {over ? 'Raise' : 'Lower'} to {dollars(cap)} <span>{over ? '↑' : '↓'}</span>
              </button>
            )}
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
          plant={() => {
            setPlanted(!planted)
            setDraft(planted ? rules : trialRules(draft))
          }}
          apply={() => {
            if (canApply(batch, rules)) {
              setRules(draft)
              setPlanted(false)
            }
          }}
        />
        <Paste batch={batch} browse={setBrowse} />
        <Checks open={(id) => open(savedBatch, id)} />
      </main>
      <footer className="wrap">
        <div>
          <b>Sent or Held</b> by Abdallah Safi · React, TypeScript and Vitest
          <p>
            Independent demo. Kestrel Industrial Supply, its stock, prices and requests are mock. No quotes leave your browser.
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
