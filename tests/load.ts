import { readdirSync, readFileSync } from 'node:fs'
import { indexWorld } from '../src/engine/decide.ts'
import { bookOf } from '../src/engine/pipeline.ts'
import type { ExtractionRecord, Row } from '../src/engine/pipeline.ts'
import type { KeyEntry } from '../src/engine/score.ts'
import type { QuoteRequest } from '../src/engine/types.ts'

const dir = new URL('../data/', import.meta.url)
const read = <T,>(f: string): T => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as T

export const idx = indexWorld({ catalog: read('catalog.json'), stock: read('stock.json'), accounts: read('accounts.json'), xref: read('xref.json') })
export const requests = [...read<QuoteRequest[]>('requests.json'), ...read<QuoteRequest[]>('traps.json')]
export const key = [...read<{ entries: KeyEntry[] }>('answer_key.json').entries, ...read<{ entries: KeyEntry[] }>('traps_key.json').entries]
export const keyById = new Map(key.map((k) => [k.id, k]))
export const readRecords = () => readdirSync(new URL('extractions/', dir)).map((f) => read<ExtractionRecord>(`extractions/${f}`))
export const recMap = () => new Map(readRecords().map((r) => [r.requestId, r]))
export const readDecisions = () => read<Row[]>('decisions.json')
export const book = bookOf(idx)
