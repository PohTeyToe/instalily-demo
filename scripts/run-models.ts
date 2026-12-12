// Reads each request with the small model first and escalates to the larger
// one only when code says so: the output fails the schema, or the engine
// cannot resolve a line from it. Saves everything to data/extractions/.
//
// Usage: node scripts/run-models.ts <tuning|held_out|ID,ID...>
// Needs Ollama on OLLAMA_URL (default http://localhost:11434; an ssh tunnel to
// the box running it) and the `claude` CLI signed in.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decide } from '../src/engine/decide.ts'
import type { ModelCall } from '../src/engine/pipeline.ts'
import { PROMPT_VERSION, SYSTEM_PROMPT, userPrompt } from '../src/engine/prompt.ts'
import { EXTRACTION_JSON_SCHEMA, validateExtraction } from '../src/engine/schema.ts'
import { SHIPPED_RULES, type QuoteRequest } from '../src/engine/types.ts'
import { DATA, loadAll } from './lib.ts'

const SMALL = 'gemma4:e4b-it-qat'
const LARGE = 'claude-sonnet-5-5'
const OLLAMA = process.env.OLLAMA_URL ?? 'http://localhost:11434'

async function callSmall(r: QuoteRequest): Promise<ModelCall> {
  const started = new Date().toISOString()
  const body = JSON.stringify({
    model: SMALL,
    stream: false,
    think: false,
    format: EXTRACTION_JSON_SCHEMA,
    options: { temperature: 0, num_ctx: 4096, num_predict: 1500 },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt(r) },
    ],
  })
  // node:http rather than fetch: a busy CPU box can take longer than fetch's
  // fixed five-minute header timeout.
  const text = await new Promise<string>((resolve, reject) => {
    const req = request(`${OLLAMA}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => {
      let s = ''
      res.setEncoding('utf8')
      res.on('data', (c: string) => (s += c))
      res.on('end', () => resolve(s))
    })
    req.on('error', reject)
    req.end(body)
  })
  const j = JSON.parse(text) as { message?: { content: string }; prompt_eval_count?: number; eval_count?: number; total_duration?: number; error?: string }
  // Model time as Ollama reports it, so time spent queued behind other jobs
  // on the shared box is not counted.
  const ms = j.total_duration ? Math.round(j.total_duration / 1e6) : 0
  const raw = j.message?.content ?? j.error ?? ''
  return finish(SMALL, started, ms, j.prompt_eval_count ?? 0, j.eval_count ?? 0, raw)
}

const claudeCwd = mkdtempSync(join(tmpdir(), 'sent-or-held-'))
function callLarge(r: QuoteRequest): ModelCall {
  const started = new Date().toISOString()
  const t0 = performance.now()
  const p = spawnSync(
    'claude',
    [
      '-p', '--model', LARGE, '--output-format', 'json',
      '--system-prompt', SYSTEM_PROMPT,
      '--json-schema', JSON.stringify(EXTRACTION_JSON_SCHEMA),
      '--tools', '', '--strict-mcp-config', '--no-session-persistence',
    ],
    { input: userPrompt(r), encoding: 'utf8', cwd: claudeCwd, timeout: 180_000 },
  )
  const ms = Math.round(performance.now() - t0)
  try {
    const out = JSON.parse(p.stdout) as {
      structured_output?: unknown
      result?: string
      usage?: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number }
    }
    const u = out.usage
    const tin = u ? u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) : 0
    const raw = out.structured_output !== undefined ? JSON.stringify(out.structured_output) : (out.result ?? '')
    return finish(LARGE, started, ms, tin, u?.output_tokens ?? 0, raw)
  } catch {
    return finish(LARGE, started, ms, 0, 0, (p.stdout || p.stderr || 'no output').slice(0, 2000))
  }
}

function finish(model: string, started: string, ms: number, tokensIn: number, tokensOut: number, raw: string): ModelCall {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { model, started, ms, tokensIn, tokensOut, raw, valid: false, errors: ['not valid JSON'], extraction: null }
  }
  const v = validateExtraction(parsed)
  return v.ok
    ? { model, started, ms, tokensIn, tokensOut, raw, valid: true, errors: [], extraction: v.value }
    : { model, started, ms, tokensIn, tokensOut, raw, valid: false, errors: v.errors, extraction: null }
}

const arg = process.argv[2] ?? 'tuning'
const { idx, requests } = loadAll()
const pick = arg === 'tuning' || arg === 'held_out' || arg === 'traps' ? requests.filter((r) => r.set === arg) : requests.filter((r) => arg.split(',').includes(r.id))
mkdirSync(new URL('extractions/', DATA), { recursive: true })

for (const r of pick) {
  const small = await callSmall(r)
  let escalation: { reason: string; call: ModelCall } | null = null
  let reason: string | null = null
  if (!small.valid) reason = `schema: ${small.errors.join('; ')}`
  else {
    const d = decide(r, small.extraction!, idx, SHIPPED_RULES)
    if (d.unresolved.length) reason = `unresolved: ${d.unresolved.join('; ')}`
  }
  if (reason) escalation = { reason, call: callLarge(r) }
  const final = escalation?.call.valid ? 'large' : small.valid ? 'small' : 'none'
  const rec = { requestId: r.id, set: r.set, promptVersion: PROMPT_VERSION, small, escalation, final }
  writeFileSync(new URL(`extractions/${r.id}.json`, DATA), JSON.stringify(rec, null, 2) + '\n')
  console.log(`${r.id} small ${small.valid ? 'ok' : 'INVALID'} ${small.ms}ms ${small.tokensOut}tok${escalation ? ` -> ${LARGE} (${escalation.reason.slice(0, 90)}) ${escalation.call.valid ? 'ok' : 'INVALID'} ${escalation.call.ms}ms` : ''}`)
}

// Append this run to the log.
const logUrl = new URL('run_log.json', DATA)
const log = JSON.parse(readFileSync(logUrl, 'utf8')) as { events: object[] }
log.events.push({
  at: new Date().toISOString(),
  what: `Model run on ${arg}, prompt ${PROMPT_VERSION}`,
  requests: pick.map((r) => r.id),
  small: SMALL,
  large: LARGE,
})
writeFileSync(logUrl, JSON.stringify(log, null, 2) + '\n')
