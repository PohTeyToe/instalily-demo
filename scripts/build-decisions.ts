// Turns saved model extractions into decisions under the shipped rules, scores
// them against the answer key and writes data/decisions.json and
// data/headline.json. No model calls here.
import { existsSync, writeFileSync } from 'node:fs'
import { buildAll } from '../src/engine/pipeline.ts'
import type { ExtractionRecord } from '../src/engine/pipeline.ts'
import { DATA, loadAll, readJson } from './lib.ts'

const { idx, requests, key } = loadAll()
const records: ExtractionRecord[] = []
for (const r of requests) {
  const f = `extractions/${r.id}.json`
  if (!existsSync(new URL(f, DATA))) {
    console.error(`missing ${f}`)
    process.exit(1)
  }
  records.push(readJson<ExtractionRecord>(f))
}

const { rows, headline } = buildAll(requests, records, key, idx)
writeFileSync(new URL('decisions.json', DATA), JSON.stringify(rows, null, 2) + '\n')
writeFileSync(new URL('headline.json', DATA), JSON.stringify(headline, null, 2) + '\n')
for (const s of ['tuning', 'held_out', 'traps'] as const) {
  const h = headline[s]
  console.log(`${s}: ${h.requests} requests, untouched ${h.untouched}, review ${h.review}, held ${h.held}, wrong untouched ${h.wrongUntouched}, lane as designed ${h.laneAsDesigned}, lane+gates ${h.laneAndGatesAsDesigned}, lines right ${h.linesRight}/${h.linesTotal}`)
}
for (const row of rows.filter((x) => x.score.misses.length)) console.log(`${row.id}: ${row.score.misses.join(' | ')}`)
