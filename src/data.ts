// Everything the page shows comes from data/. Nothing is fetched at runtime.
import accounts from '../data/accounts.json'
import answerKey from '../data/answer_key.json'
import catalog from '../data/catalog.json'
import decisions from '../data/decisions.json'
import findings from '../data/findings.json'
import headline from '../data/headline.json'
import planted from '../data/planted.json'
import requests from '../data/requests.json'
import runLog from '../data/run_log.json'
import stock from '../data/stock.json'
import xref from '../data/xref.json'
import { indexWorld } from './engine/decide.ts'
import type { ExtractionRecord, Row, SetHeadline } from './engine/pipeline.ts'
import type { KeyEntry } from './engine/score.ts'
import type { Account, CatalogItem, Extraction, QuoteRequest, Rules, StockRow, XrefRow } from './engine/types.ts'

const recFiles = import.meta.glob<ExtractionRecord>('../data/extractions/*.json', { eager: true, import: 'default' })

export const REQUESTS = requests as QuoteRequest[]
export const CATALOG = catalog as CatalogItem[]
export const ACCOUNTS = accounts as Account[]
export const IDX = indexWorld({ catalog: CATALOG, stock: stock as StockRow[], accounts: ACCOUNTS, xref: xref as XrefRow[] })
export const RECORDS = new Map(Object.values(recFiles).map((r) => [r.requestId, r]))
export const KEY = new Map((answerKey.entries as KeyEntry[]).map((e) => [e.id, e]))
export const ROWS = decisions as unknown as Row[]
export const ROW_BY_ID = new Map(ROWS.map((r) => [r.id, r]))
export const HEADLINE = headline as unknown as { rules: Rules; tuning: SetHeadline; held_out: SetHeadline; all: SetHeadline }
export const RUN_LOG = runLog as { events: { at: string; what: string; [k: string]: unknown }[] }
export const FINDINGS = findings as Findings
export const PLANTED = planted as { mock: true; requestId: string; what: string; why: string; extraction: Extraction }
export const SKU = new Map(CATALOG.map((c) => [c.sku, c]))
export const STOCK = new Map((stock as StockRow[]).map((s) => [s.sku, s]))

export interface Findings {
  written: string
  items: { id: string; set: 'tuning' | 'held_out'; what: string; codeDid: string }[]
  notes: string[]
}
