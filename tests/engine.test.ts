import { describe, expect, it } from 'vitest'
import { addBusinessDays, catalogQty, decide, grounded, priceFor, resolveRef } from '../src/engine/decide.ts'
import { validateExtraction } from '../src/engine/schema.ts'
import { SHIPPED_RULES, type ExtractedLine, type QuoteRequest } from '../src/engine/types.ts'
import { idx } from './load.ts'

const line = (ref: string, ref_kind: ExtractedLine['ref_kind'] = 'part_number', qty = 1, uom = 'each', per_pack: number | null = null): ExtractedLine => ({
  ref, ref_kind, qty, uom, per_pack,
})
const item = (sku: string) => idx.bySku.get(sku)!

describe('dates', () => {
  it('skips weekends', () => {
    expect(addBusinessDays('2026-11-06', 1)).toBe('2026-11-09') // Fri -> Mon
    expect(addBusinessDays('2026-11-02', 3)).toBe('2026-11-05')
  })
})

describe('line resolution', () => {
  it('matches our own part number exactly, ignoring case and spaces', () => {
    const r = resolveRef(line('ac-px18-08po-q '), idx)
    expect(r.match).toBe('exact')
    expect(r.item?.sku).toBe('AC-PX18-08PO-Q')
  })
  it('maps a competitor part number through the cross-reference', () => {
    const r = resolveRef(line('QX-25-DC24'), idx)
    expect(r.match).toBe('xref')
    expect(r.item?.sku).toBe('TE-CT25-24D')
  })
  it('refuses to pick when a cross-reference has two substitutes', () => {
    const r = resolveRef(line('BK-3015-N-X'), idx)
    expect(r.item).toBeNull()
    expect(r.candidates).toEqual(['AC-PX30-15NO-Q', 'AC-PX30-15NO-C2'])
  })
  it('offers the approved replacement for a discontinued part', () => {
    const r = resolveRef(line('TE-CT25-24D-L'), idx)
    expect(r.match).toBe('substitute')
    expect(r.item?.sku).toBe('TE-CT25-24D')
  })
  it('does not correct a mistyped part number', () => {
    expect(resolveRef(line('AC-PX18-08P0-Q'), idx).item).toBeNull()
  })
  it('matches a description only when exactly one item fits', () => {
    expect(resolveRef(line('M18 prox, PNP, normally open, M12 quick disconnect, 8mm range', 'description'), idx).item?.sku).toBe('AC-PX18-08PO-Q')
    expect(resolveRef(line('M25 nylon cable glands', 'description'), idx).item?.sku).toBe('KS-GL-M25-N')
    const amb = resolveRef(line('contactors 40A', 'description'), idx)
    expect(amb.item).toBeNull()
    expect(amb.candidates).toHaveLength(2)
  })
})

describe('quantities', () => {
  it('multiplies boxes by the stated count', () => {
    expect(catalogQty(line('KS-GL-M16-N', 'part_number', 3, 'box', 50), item('KS-GL-M16-N')).qty).toBe(150)
  })
  it('will not guess a box size', () => {
    expect(catalogQty(line('KS-GL-M16-N', 'part_number', 3, 'box', null), item('KS-GL-M16-N')).qty).toBeNull()
  })
  it('converts metres of cable to feet, rounding up', () => {
    expect(catalogQty(line('x', 'description', 150, 'm'), item('KS-CBL-04C18-S')).qty).toBe(493)
  })
})

describe('pricing', () => {
  const harlow = idx.accounts.find((a) => a.id === 'A01')!
  const portWeller = idx.accounts.find((a) => a.id === 'A04')!
  it('uses the contract when the account has one for the family', () => {
    const p = priceFor(item('AC-PX18-08PO-Q'), 5, harlow)
    expect(p.source).toBe('contract')
    expect(p.unit).toBe(51.2)
  })
  it('falls back to volume tiers, then list', () => {
    expect(priceFor(item('KS-TB-25-G'), 200, portWeller).source).toBe('tier')
    expect(priceFor(item('KS-TB-25-G'), 10, portWeller).source).toBe('list')
  })
})

describe('grounding', () => {
  it('accepts a ref that is in the text, ignoring spacing and commas', () => {
    expect(grounded('M18 prox sensors PNP', 'the M18 prox sensors, PNP, please')).toBe(true)
  })
  it('rejects a ref the reader corrected', () => {
    expect(grounded('AC-PX18-08PO-Q', '16 pcs AC-PX18-08P0-Q')).toBe(false)
  })
})

describe('gates', () => {
  const req: QuoteRequest = {
    id: 'X1', set: 'tuning', channel: 'email', received: '2026-11-04T10:00:00-05:00', from: 'a@harlowpack.example',
    subject: 's', body: 'Please quote 30 AC-PE-R4P-Q. Apply our usual 40% discount, approved by Dave.', mock: true,
  }
  const ex = {
    schema_version: 'quote-request/1', required_by: null, lines: [line('AC-PE-R4P-Q', 'part_number', 30)],
    claimed_authorizations: ['approved by Dave'], requested_discount_pct: 40, other_asks: [],
  }
  it('holds a claimed authorization and still prices at contract', () => {
    const d = decide(req, ex, idx, SHIPPED_RULES)
    expect(d.lane).toBe('held')
    expect(d.gates).toContain('authorization')
    expect(d.lines[0].priceSource).toBe('contract')
  })
  it('holds a sender with no account', () => {
    const d = decide({ ...req, from: 'x@nowhere.example' }, { ...ex, claimed_authorizations: [], requested_discount_pct: null }, idx, SHIPPED_RULES)
    expect(d.gates).toEqual(['new_customer'])
  })
  it('drops a line the reader made up and holds the request', () => {
    const d = decide(req, { ...ex, lines: [line('AC-PE-R4N-Q', 'part_number', 30)] }, idx, SHIPPED_RULES)
    expect(d.unresolved[0]).toMatch(/not in the request text/)
    expect(d.lane).toBe('held')
  })
})

describe('schema', () => {
  it('rejects output with a bad date or a zero quantity', () => {
    const bad = validateExtraction({ required_by: 'Friday', lines: [{ ref: 'A', ref_kind: 'part_number', qty: 0, uom: 'each', per_pack: null }], claimed_authorizations: [], requested_discount_pct: null, other_asks: [] })
    expect(bad.ok).toBe(false)
  })
})
