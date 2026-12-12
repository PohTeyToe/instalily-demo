import { readFileSync } from 'node:fs'
import { indexWorld } from '../src/engine/decide.ts'
import type { KeyEntry } from '../src/engine/score.ts'
import type { QuoteRequest } from '../src/engine/types.ts'

export const DATA = new URL('../data/', import.meta.url)
export const readJson = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, DATA), 'utf8')) as T

export function loadAll() {
  const idx = indexWorld({
    catalog: readJson('catalog.json'),
    stock: readJson('stock.json'),
    accounts: readJson('accounts.json'),
    xref: readJson('xref.json'),
  })
  // The trap set was written after the first runs; it lives in its own files.
  const requests = [...readJson<QuoteRequest[]>('requests.json'), ...readJson<QuoteRequest[]>('traps.json')]
  const key = [...readJson<{ entries: KeyEntry[] }>('answer_key.json').entries, ...readJson<{ entries: KeyEntry[] }>('traps_key.json').entries]
  return { idx, requests, key }
}
