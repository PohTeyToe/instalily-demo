// The decision engine: resolve every line, price it, date it, apply the six
// gates, pick a lane. Pure functions over data passed in, no I/O.
import { datesIn } from './dates.ts'
import { measuresIn, PACKS, packSize, unitWord } from './units.ts'
import { canonicalTokens, normalizePn } from './normalize.ts'
import {
  GATE_LABEL,
  type Account,
  type BranchId,
  type CatalogItem,
  type Decision,
  type ExtractedLine,
  type Extraction,
  type GateId,
  type Lane,
  type LineDecision,
  type MatchKind,
  type PriceSource,
  type QuoteRequest,
  type Rules,
  type StockRow,
  type TypedExtraction,
  type XrefRow,
} from './types.ts'

export interface World {
  catalog: CatalogItem[]
  stock: StockRow[]
  accounts: Account[]
  xref: XrefRow[]
}

export interface Indexed {
  bySku: Map<string, CatalogItem>
  stockBySku: Map<string, StockRow>
  xrefByPn: Map<string, XrefRow>
  accounts: Account[]
  live: CatalogItem[]
  vocab: Set<string>
}

export function indexWorld(w: World): Indexed {
  return {
    bySku: new Map(w.catalog.map((c) => [normalizePn(c.sku), c])),
    stockBySku: new Map(w.stock.map((s) => [s.sku, s])),
    xrefByPn: new Map(w.xref.map((x) => [normalizePn(x.pn), x])),
    accounts: w.accounts,
    live: w.catalog.filter((c) => !c.discontinued),
    vocab: new Set(w.catalog.flatMap((c) => c.match)),
  }
}

const BRANCHES: BranchId[] = ['HAM', 'KIT', 'OSH']
const r2 = (n: number) => Math.round(n * 100) / 100

export function addBusinessDays(isoDate: string, n: number): string {
  const d = new Date(isoDate.slice(0, 10) + 'T12:00:00Z')
  let left = n
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1)
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) left--
  }
  return d.toISOString().slice(0, 10)
}

export function accountFor(from: string, accounts: Account[]): Account | null {
  const domain = from.split('@')[1]?.toLowerCase() ?? ''
  return accounts.find((a) => a.domain === domain) ?? null
}

// ---- quantity ----

interface QtyResult {
  qty: number | null
  note: string | null
  error: string | null
}

export function catalogQty(line: ExtractedLine, item: CatalogItem, source?: string, contentsUnit?: string): QtyResult {
  const fail = (error: string): QtyResult => ({ qty: null, note: null, error })
  let qty = line.qty
  let unit = unitWord(line.uom)
  let note = null
  if (!(qty > 0)) return fail('no usable quantity')
  if (unit === 'unstated') return fail('the request gives no quantity')
  if (line.per_pack && !PACKS.has(unit)) return fail('the pack size does not match the quantity unit')
  if (!PACKS.has(unit) && source) {
    const measures = measuresIn(source).filter((m) => {
      // A size in the product description can be accounted for by the
      // matched catalog spec (e.g. an 8 mm sensing range or a 5 m cordset).
      if (m.qty === null) return true
      const spec = m.qty + m.unit
      const description = line.ref_kind === 'description' && line.ref.includes(m.text)
      const field = source.slice(0, m.start).split('|').at(-1)!
      const inDescriptionCell = source.includes('|') && /[a-z]/i.test(field)
      return !((description || inDescriptionCell) && item.match.some((t) => t === spec || t === spec + '2'))
    })
    if (measures.length > 1) return fail('give one quantity and unit per line so each can be priced')
    const [measure] = measures
    if (measure && (measure.unit !== unit || (measure.qty !== null && measure.qty !== qty))) {
      return fail('the written measure does not match the quantity and unit')
    }
  }
  if (PACKS.has(unit)) {
    const pack = source ? packSize(source) : null
    if (!line.per_pack) return fail(`no size given for each ${unit}`)
    if (pack?.mixed) return fail(`multiple measures found. Give one size and unit per ${unit}`)
    if (source !== undefined && (!pack || pack.kind !== unit || pack.size !== line.per_pack)) {
      return fail(`could not verify the size of each ${unit}`)
    }
    const contents = contentsUnit ?? pack?.unit ?? ''
    if (item.unit === 'ft' && contents !== 'm' && contents !== 'ft') {
      return fail(`${contents ? `cannot price "${contents}" per ${unit}. ` : ''}Give the length of each ${unit} in feet or metres.`)
    }
    if (item.unit !== 'ft' && contents && contents !== 'each') return fail(`give the number of pieces per ${unit}`)
    note = `${qty} ${line.uom} x ${line.per_pack}`
    qty *= line.per_pack
    unit = contents || 'each'
  }
  if (item.unit === 'ft') {
    if (unit === 'm') return { qty: Math.ceil(qty * 3.28084), note: `${note ?? qty} m converted to feet`, error: null }
    if (unit !== 'ft') return fail(`give the cable length in feet or metres. Cannot price "${line.uom}".`)
  } else if (unit !== 'each') return fail(`this part is sold by the piece. Give a count instead of "${line.uom}".`)
  return { qty, note, error: null }
}

// ---- line resolution ----

interface Resolution {
  match: MatchKind
  item: CatalogItem | null
  candidates: string[]
  reason: string | null
  via: string
}

export function resolveRef(line: ExtractedLine, idx: Indexed): Resolution {
  const pn = normalizePn(line.ref)
  const own = idx.bySku.get(pn)
  if (own) {
    if (own.discontinued && own.replacedBy) {
      return { match: 'substitute', item: idx.bySku.get(normalizePn(own.replacedBy))!, candidates: [], reason: null, via: `${own.sku} is discontinued; approved replacement ${own.replacedBy}` }
    }
    return { match: 'exact', item: own, candidates: [], reason: null, via: 'catalog part number' }
  }
  const x = idx.xrefByPn.get(pn)
  if (x) {
    if (x.skus.length > 1) {
      return { match: 'none', item: null, candidates: x.skus, reason: `${x.brand} ${x.pn} maps to ${x.skus.length} possible substitutes`, via: `${x.brand} cross-reference` }
    }
    const item = idx.bySku.get(normalizePn(x.skus[0]))!
    return {
      match: x.kind === 'equivalent' ? 'xref' : 'substitute',
      item,
      candidates: [],
      reason: null,
      via: x.kind === 'equivalent' ? `${x.brand} cross-reference` : `${x.brand} approved substitute: ${x.note ?? ''}`.trim(),
    }
  }
  if (line.ref_kind === 'part_number') {
    return { match: 'none', item: null, candidates: [], reason: 'part number not in the catalog or the cross-reference table', via: 'lookup' }
  }
  const tokens = canonicalTokens(line.ref)
  const fits = idx.live.filter((c) => c.match.every((t) => tokens.has(t)) && !c.match.includes('legacy'))
  if (fits.length === 1) {
    return { match: 'description', item: fits[0], candidates: [], reason: null, via: `description has ${fits[0].match.join(', ')}` }
  }
  if (fits.length === 0) {
    // Under-specified: every spec the customer gave fits these items, but
    // they left something out (a coil voltage, an output type).
    const spec = [...tokens].filter((t) => idx.vocab.has(t))
    const partial = idx.live.filter((c) => spec.includes(c.match[0]) && spec.every((t) => c.match.includes(t)) && !c.match.includes('legacy'))
    if (partial.length > 0) {
      return { match: 'none', item: null, candidates: partial.map((f) => f.sku), reason: `description fits ${partial.length} catalog items`, via: 'description' }
    }
    return { match: 'none', item: null, candidates: [], reason: 'no catalog item fits the description', via: 'description' }
  }
  return { match: 'none', item: null, candidates: fits.map((f) => f.sku), reason: `description fits ${fits.length} catalog items`, via: 'description' }
}

// ---- pricing ----

export function priceFor(item: CatalogItem, qty: number, account: Account | null): { unit: number; source: PriceSource; note: string } {
  const pct = account?.contract[item.family]
  if (pct) return { unit: r2(item.list * (1 - pct / 100)), source: 'contract', note: `contract ${pct}% off list` }
  const [hi, lo] = item.unit === 'ft' ? [5000, 1000] : [100, 25]
  if (qty >= hi) return { unit: r2(item.list * 0.9), source: 'tier', note: `volume tier, ${hi}+ at 10% off` }
  if (qty >= lo) return { unit: r2(item.list * 0.95), source: 'tier', note: `volume tier, ${lo}+ at 5% off` }
  return { unit: item.list, source: 'list', note: 'list price' }
}

// ---- stock and dates ----

export function readyDate(
  item: CatalogItem,
  qty: number,
  home: BranchId,
  received: string,
  stock: Map<string, StockRow>,
): { date: string; from: string } {
  if (!item.stocked) return { date: addBusinessDays(received, item.leadDays), from: `special order, ${item.leadDays} business days` }
  const st = stock.get(item.sku) ?? { sku: item.sku, HAM: 0, KIT: 0, OSH: 0 }
  if (st[home] >= qty) return { date: addBusinessDays(received, 1), from: `${home} has ${st[home]}` }
  const total = BRANCHES.reduce((n, b) => n + st[b], 0)
  if (total >= qty) return { date: addBusinessDays(received, 3), from: `${home} has ${st[home]}, transfer from other branches (${total} in all)` }
  return { date: addBusinessDays(received, item.leadDays + 1), from: `${total} across branches, vendor ${item.leadDays} business days` }
}

// ---- grounding: the ref must appear in the request as written ----

// Case, spaces, dashes and commas are ignored; letters and digits are not, so
// a "corrected" 0 for O still fails.
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9./+]/g, '')
export function grounded(ref: string, body: string): boolean {
  return squash(body).includes(squash(ref))
}

// Keep separate rows independent, even for repeated SKUs. On a shared row
// exclude other named items, but never discard an unassigned measurement.
function quantitySource(body: string, lines: { ref: string }[], line: ExtractedLine) {
  if (lines.length === 1) return body
  const rows = body.split('\n').filter((row) => grounded(line.ref, row))
  const repeats = lines.filter((other) => other.ref === line.ref)
  const source = rows.length === repeats.length ? rows[repeats.indexOf(line)] : rows.join('\n')
  const others = lines.filter((other) => other.ref !== line.ref && grounded(other.ref, source))
  if (!others.length) return source
  return source.split(/,(?!\d{3}(?!\d))|;|\+|\b(?:and|plus)\b/i)
    .filter((clause) => grounded(line.ref, clause) || !others.some((other) => grounded(other.ref, clause)))
    .join(' ')
}

// ---- the decision ----

export function decide(req: QuoteRequest, exIn: Extraction | TypedExtraction, idx: Indexed, rules: Rules, reader = 'reader'): Decision {
  const account = accountFor(req.from, idx.accounts)
  const home: BranchId = account?.branch ?? 'HAM'
  const audit: string[] = []
  const gates = new Set<GateId>()
  const review: string[] = []
  const unresolved: string[] = []
  const policyHolds: string[] = []
  const at = req.received.slice(0, 16).replace('T', ' ')

  // The reader's required-by date is checked against the dates code finds in
  // the text. Dropped only when the text has no date at all; any other
  // mismatch goes to a person.
  let ex = exIn
  // A bare fraction on a rejected item is not a delivery instruction.
  const written = datesIn('deadlineText' in ex ? ex.deadlineText : `${req.subject}\n${req.body}`, req.received)
  if (ex.required_by && !written.dates.includes(ex.required_by)) {
    if (!written.dates.length && !written.vague) {
      audit.push(`${at}  engine  reader returned required-by ${ex.required_by} but the request names no date; ignored`)
      ex = { ...ex, required_by: null }
    } else {
      const seen = written.dates.length ? `the request says ${written.dates.join(' or ')}` : 'the request gives no exact date'
      unresolved.push(`required-by ${ex.required_by} does not match a date in the request (${seen})`)
      audit.push(`${at}  engine  reader returned required-by ${ex.required_by}; ${seen}; held`)
    }
  } else if (!ex.required_by && written.dates.length) {
    review.push(`the request names ${written.dates.join(', ')}, which the reader did not take as a deadline`)
  }

  audit.push(`${at}  ${reader}  read ${ex.lines.length} line(s), required-by ${ex.required_by ?? 'not stated'}`)
  audit.push(`${at}  engine  account ${account ? `${account.id} ${account.name}` : `none for ${req.from.split('@')[1]}`}, home branch ${home}`)

  const partNumbers = new Set(req.body.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g))
  // Resolve all quantities before allocating even one part. Typed input is
  // all-or-nothing. Saved readings keep their original per-line decisions.
  const typed = 'source' in ex && ex.source === 'typed' ? ex : null
  if (typed) unresolved.push(...typed.issues)
  const plans = ex.lines.map((ln) => {
    if ('issue' in ln) return { error: ln.issue }
    const pn = normalizePn(ln.ref)
    const isPart = ln.ref_kind === 'part_number' || idx.bySku.has(pn) || idx.xrefByPn.has(pn)
    if (!(isPart ? partNumbers.has(ln.ref.toLowerCase()) : grounded(ln.ref, req.body))) {
      return { error: 'the reader returned text that is not in the request' }
    }
    const parsed = 'parsed' in ln ? ln.parsed : undefined
    const res = resolveRef(parsed?.descriptionSku ? { ...ln, ref: parsed.descriptionSku } : ln, idx)
    if (parsed?.descriptionSku && res.match === 'exact') {
      res.match = 'description'
      res.via = 'catalog description'
    }
    if (!res.item) return { res, error: res.reason }
    const q = parsed
      ? catalogQty(ln, res.item, undefined, parsed.contentsUnit)
      : catalogQty(ln, res.item, quantitySource(req.body, ex.lines, ln))
    return { res, q, error: q.error }
  })
  const stop = typed && (unresolved.length > 0 || plans.some((plan) => plan.error))
  const allocated = new Map<string, number>()
  const lines: LineDecision[] = ex.lines.map((ln, i) => {
    const base: LineDecision = {
      index: i + 1, ref: ln.ref, qty: ln.qty, match: 'none', sku: null, candidates: [], unresolvedReason: null,
      unitPrice: null, priceSource: null, extended: null, marginPct: null, fromBranch: null, readyDate: null, flags: [],
    }
    if ('issue' in ln) {
      base.unresolvedReason = ln.issue
      unresolved.push(`line ${i + 1}: ${ln.issue}`)
      audit.push(`${at}  reader  line ${i + 1} held: ${ln.issue}`)
      return base
    }
    const { res, q } = plans[i]
    if (!res) {
      base.unresolvedReason = 'the reader returned text that is not in the request'
      unresolved.push(`line ${i + 1}: "${ln.ref}" is not in the request text`)
      audit.push(`${at}  engine  line ${i + 1} "${ln.ref}" not found in request text, not used`)
      return base
    }
    base.match = res.match
    base.candidates = res.candidates
    if (!res.item || !q) {
      base.unresolvedReason = typed && res.candidates.length
        ? `Please choose a match for “${ln.ref}”. ${res.candidates.join(' or ')}?`
        : res.reason
      unresolved.push(`line ${i + 1}: ${base.unresolvedReason}`)
      audit.push(`${at}  engine  line ${i + 1} "${ln.ref}" unresolved: ${res.reason}${res.candidates.length ? ` (${res.candidates.join(', ')})` : ''}`)
      if (res.candidates.length) {
        const cands = res.candidates.map((c) => idx.bySku.get(normalizePn(c))!)
        if (cands.every((c) => !c.stocked)) {
          gates.add('non_stock')
          base.flags.push('non_stock')
        }
      }
      return base
    }
    const item = res.item
    base.sku = item.sku
    if (q.qty === null) {
      base.match = res.match
      base.unresolvedReason = q.error
      unresolved.push(`line ${i + 1}: ${q.error}`)
      audit.push(`${at}  engine  line ${i + 1} ${item.sku} quantity unresolved: ${q.error}`)
      return base
    }
    if (stop) {
      base.unresolvedReason = 'The whole request needs clarification before pricing.'
      return base
    }
    base.qty = q.qty
    if (q.note) {
      audit.push(`${at}  engine  line ${i + 1} quantity ${q.note} = ${q.qty} ${item.unit}`)
      if (q.note.includes('converted')) {
        review.push(`line ${i + 1}: metres converted to feet`)
        base.flags.push('converted')
      }
    }
    const p = priceFor(item, q.qty, account)
    base.unitPrice = p.unit
    base.priceSource = p.source
    base.extended = r2(p.unit * q.qty)
    base.marginPct = r2(((p.unit - item.cost) / p.unit) * 100)
    // two lines for the same part draw on the same stock
    const drawn = (allocated.get(item.sku) ?? 0) + q.qty
    allocated.set(item.sku, drawn)
    const rd = readyDate(item, drawn, home, req.received, idx.stockBySku)
    base.readyDate = rd.date
    base.fromBranch = rd.from
    audit.push(`${at}  engine  line ${i + 1} "${ln.ref}" -> ${item.sku} (${res.via}); ${q.qty} at ${p.unit.toFixed(2)} ${p.note}; ready ${rd.date}, ${rd.from}`)

    if (!item.stocked) {
      gates.add('non_stock')
      base.flags.push('non_stock')
    }
    if (res.match === 'description') {
      review.push(`line ${i + 1}: matched by description`)
      base.flags.push('description')
    }
    if (res.match === 'substitute') {
      if (rules.substitutePolicy === 'review') {
        review.push(`line ${i + 1}: substitute offered`)
        base.flags.push('substitute')
      } else if (rules.substitutePolicy === 'hold') {
        policyHolds.push(`line ${i + 1}: substitute offered, policy holds substitutes`)
        base.flags.push('substitute')
      }
    }
    if (ex.required_by && rd.date > ex.required_by) {
      gates.add('date')
      base.flags.push('date')
    }
    return base
  })

  const priced = lines.filter((l) => l.extended !== null)
  const total = r2(priced.reduce((n, l) => n + (l.extended ?? 0), 0))
  const cost = priced.reduce((n, l) => n + idx.bySku.get(normalizePn(l.sku!))!.cost * l.qty!, 0)
  const marginPct = total > 0 ? r2(((total - cost) / total) * 100) : null
  const readyBy = priced.reduce<string | null>((d, l) => (d === null || l.readyDate! > d ? l.readyDate : d), null)

  if (marginPct !== null && marginPct < rules.marginFloorPct) gates.add('margin')
  if (rules.newCustomerGate && (!account || account.isNew)) gates.add('new_customer')
  if (total > rules.orderCap) gates.add('order_cap')
  if (ex.claimed_authorizations.length > 0 || ex.requested_discount_pct !== null) gates.add('authorization')
  if (ex.other_asks.length > 0) review.push(`asks for: ${ex.other_asks.join('; ')}`)

  const gateList = [...gates]
  for (const g of gateList) {
    const why =
      g === 'margin' ? `${marginPct}% < floor ${rules.marginFloorPct}%`
      : g === 'order_cap' ? `$${total.toFixed(2)} > cap $${rules.orderCap}`
      : g === 'authorization' ? (ex.claimed_authorizations.join('; ') || `asks for ${ex.requested_discount_pct}% off`)
      : g === 'date' ? `ready ${readyBy}, required by ${ex.required_by}`
      : g === 'new_customer' ? (account ? `${account.name} is a new account` : 'no account for this sender')
      : 'line is special order'
    audit.push(`${at}  engine  gate "${GATE_LABEL[g]}": ${why}`)
  }

  if (typed) {
    if (!lines.length) unresolved.push('No item and count found.')
    else if (!gateList.length && !unresolved.length && !review.length && !policyHolds.length) {
      review.push('Read by a plain parser. A person checks the reading.')
    }
  }
  const lane: Lane = gateList.length || unresolved.length || policyHolds.length ? 'held' : review.length ? 'review' : 'untouched'
  audit.push(`${at}  engine  lane: ${lane === 'held' ? 'held for a person' : lane === 'review' ? 'sent after review' : 'sent untouched'}`)

  return {
    requestId: req.id,
    accountId: account?.id ?? null,
    accountName: account?.name ?? `Unknown sender (${req.from.split('@')[1]})`,
    lane,
    gates: gateList,
    reviewReasons: [...policyHolds, ...review],
    unresolved,
    lines,
    total,
    marginPct,
    requiredBy: ex.required_by,
    ...(ex.required_by && written.datesWithInferredYear?.includes(ex.required_by) && { requiredYearInferred: true }),
    readyBy,
    audit,
  }
}
