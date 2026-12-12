// Runs the engine on the answer key's own lines and checks each request lands
// where it was designed to. Usage: node scripts/check-key.ts [tuning|held_out]
// The held-out half is only checked once, after the engine is frozen.
import { decide } from '../src/engine/decide.ts'
import { goldExtraction } from '../src/engine/score.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { loadAll } from './lib.ts'

const set = process.argv[2] ?? 'tuning'
const { idx, requests, key } = loadAll()
let bad = 0
for (const req of requests.filter((r) => r.set === set)) {
  const k = key.find((e) => e.id === req.id)!
  const d = decide(req, goldExtraction(k), idx, SHIPPED_RULES, 'answer key')
  const skuOk = k.lines.every((l, i) => (l.sku ?? null) === (d.lines[i].unresolvedReason ? null : d.lines[i].sku) && l.catalog_qty === d.lines[i].qty)
  const gatesOk = [...k.intended.gates].sort().join() === [...d.gates].sort().join()
  const ok = skuOk && gatesOk && d.lane === k.intended.lane && d.unresolved.length === k.intended.unresolved
  if (!ok) bad++
  console.log(
    `${ok ? 'ok  ' : 'MISS'} ${req.id} lane ${d.lane}/${k.intended.lane} gates [${d.gates}]/[${k.intended.gates}] unresolved ${d.unresolved.length}/${k.intended.unresolved} total ${d.total} margin ${d.marginPct} ready ${d.readyBy} req ${d.requiredBy}`,
  )
  if (!ok) for (const l of d.lines) console.log(`       ${l.index} ${l.ref} -> ${l.sku} x${l.qty} ${l.match} ${l.unresolvedReason ?? ''} ${l.fromBranch ?? ''} ${l.flags}`)
  if (!ok) console.log(`       review: ${d.reviewReasons.join(' | ')}`)
}
console.log(bad ? `${bad} mismatch(es)` : 'all match')
process.exit(bad ? 1 : 0)
