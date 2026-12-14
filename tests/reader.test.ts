// The page's plain reader for a visitor's own text. It was written against the
// 48 saved requests, so these tests pin its behaviour; they are no blind test
// of reading.
import { describe, expect, it } from 'vitest'
import { decideReading } from '../src/engine/pipeline.ts'
import { readRequest } from '../src/engine/reader.ts'
import { validateExtraction } from '../src/engine/schema.ts'
import { whyWrongUntouched } from '../src/engine/score.ts'
import { SHIPPED_RULES, type QuoteRequest } from '../src/engine/types.ts'
import { book, idx, keyById, requests } from './load.ts'

const RECEIVED = '2026-12-14T09:00:00-05:00' // a Monday
const req = (body: string, from = 'buyer@harlowpack.example'): QuoteRequest => ({ id: 'YOU', set: 'tuning', channel: 'email', received: RECEIVED, from, subject: '', body, mock: true })
const run = (body: string, from?: string) => {
  const r = req(body, from)
  const rd = readRequest(body, RECEIVED, idx)
  return { ex: rd.extraction, d: decideReading(r, rd.extraction, idx, SHIPPED_RULES, 'plain reader', rd.doubts) }
}

describe('plain reader on the 48 saved requests', () => {
  const out = requests.map((r) => {
    const rd = readRequest(r.body, r.received, idx)
    const ex = rd.extraction
    const d = decideReading(r, ex, idx, SHIPPED_RULES, 'plain reader', rd.doubts)
    return { r, ex, d, k: keyById.get(r.id)! }
  })

  it('always fills a contract that passes the schema, or holds', () => {
    for (const { ex, d } of out) expect(validateExtraction(ex).ok || d.lane === 'held').toBe(true)
  })

  it('never sends a quote untouched that the answer key says is wrong', () => {
    const wrong = out.filter(({ r, d, k }) => whyWrongUntouched(d, k, r.from, book) !== null).map(({ r }) => r.id)
    expect(wrong).toEqual([])
  })

  it('never sends anything untouched; a plain parser tops out at After review', () => {
    expect(out.filter(({ d }) => d.lane === 'untouched').map(({ r }) => r.id)).toEqual([])
  })

  it('holds every request the key holds', () => {
    expect(out.filter(({ d, k }) => k.intended.lane === 'held' && d.lane !== 'held').map(({ r }) => r.id)).toEqual([])
  })
})

describe('plain reader on visitor text', () => {
  it('reads "N x PART" and "N PART" on one line', () => {
    const { ex } = run('Hi, can you quote 12 x AC-PX18-08PO-Q and 12 KS-CS-M12-4S-05 cordsets?')
    expect(ex.lines.map((l) => [l.ref, l.qty, l.uom])).toEqual([
      ['AC-PX18-08PO-Q', 12, 'each'],
      ['KS-CS-M12-4S-05', 12, 'each'],
    ])
  })

  it('holds a price claim at the authorization gate', () => {
    const { ex, d } = run('Pricing on 6 x QX-25-DC24 and 6 x QXO-250 please.\nYour rep said 30% off is fine on these.', 'buyer@dunmorebottling.example')
    expect(ex.requested_discount_pct).toBe(30)
    expect(d.lines.map((l) => l.sku)).toEqual(['TE-CT25-24D', 'TE-OL-250'])
    expect(d.gates).toContain('authorization')
    expect(d.lane).toBe('held')
  })

  it('matches plain words by description and sends them for review', () => {
    const { d } = run('Need 300 ft of 4 conductor 18 AWG shielded cable and 20 M20 nylon cable glands.', 'buyer@caledonfood.example')
    expect(d.lines.map((l) => [l.sku, l.qty, l.match])).toEqual([
      ['KS-CBL-04C18-S', 300, 'description'],
      ['KS-GL-M20-N', 20, 'description'],
    ])
    expect(d.lane).toBe('review')
  })

  it('holds a part with no quantity instead of guessing one', () => {
    const { d } = run('Please quote AC-PX18-08PO-Q.')
    expect(d.unresolved.join()).toContain('no quantity')
    expect(d.lane).toBe('held')
  })

  it('holds a part number that is in no catalog', () => {
    const { d } = run('10 x ZZ-9999-QQ please')
    expect(d.lane).toBe('held')
  })

  it('holds text with nothing to quote', () => {
    const { d } = run('Hi, just checking in about last week.')
    expect(d.lines).toEqual([])
    expect(d.lane).toBe('held')
  })

  it('holds a sender with no account at the new-customer gate', () => {
    const { d } = run('5 x TE-CT-AUX11', 'buyer@newco-visitor.example')
    expect(d.gates).toContain('new_customer')
  })
})

describe('plain reader on a mixed line', () => {
  it('reads descriptions and part numbers on the same line', () => {
    const { d } = run('We need 40 ft of 6 conductor 18 AWG shielded cable, 8 x BK-1808-N-Q and 2 KS-DIN-35-1M rails by Dec 17.')
    expect(d.lines.map((l) => [l.sku, l.qty])).toEqual([
      ['KS-CBL-06C18-S', 40],
      ['AC-PX18-08NO-Q', 8],
      ['KS-DIN-35-1M', 2],
    ])
  })
})

describe('plain reader, hiring-manager review repros', () => {
  it('does not take "end of month is fine" as a price claim', () => {
    const { ex, d } = run('could you price out 6 pcs of AC-PX18-08PO-Q? End of month is fine.', 'buyer@grandviewplastics.example')
    expect(ex.claimed_authorizations).toEqual([])
    expect(d.gates).not.toContain('authorization')
  })

  it('still holds "the old price is fine"', () => {
    const { d } = run('6 x AC-PX18-08PO-Q, the old price is fine.')
    expect(d.gates).toContain('authorization')
  })

  it('does not read the day in "by Jan 30" as a second quantity', () => {
    const { ex } = run('we need 400 AC-PX18-08PO-Q by Jan 30', 'buyer@ridgelineconveyor.example')
    expect(ex.lines[0].qty).toBe(400)
    expect(ex.other_asks).toEqual([])
  })
})

// Codex review 2026-12-13: each of these went out untouched with a wrong quote
// before the coverage check. None may now.
describe('plain reader never sends these untouched', () => {
  const cases: [string, string][] = [
    ['thousands', 'Please quote 2,500 x TE-CT-AUX11.'],
    ['label then pack', 'Please quote TE-CT-AUX11, qty: 2 boxes of 10.'],
    ['pack on a multi-part line', '2 boxes of 10 TE-CT-AUX11 and 3 KS-GL-M20-N.'],
    ['unknown part beside a known one', '2 x KS-GL-M20-N and 2 x AC-PX18-08P0-Q'],
    ['a correction', '10 x AC-PX18-08PO-Q\nCorrection: make that 20.'],
    ['a multiplier', 'Please quote 3 x TE-CT-AUX11 per machine for 4 machines.'],
    ['negation in another clause', 'Please quote 5 KS-DIN-35-1M.\nDo not quote 5 AC-PX18-08PO-Q; quote 5 AC-PX18-08NO-Q instead.'],
    ['a vague deadline', 'Please quote 500 x TE-CT-AUX11.\nNeed them next Monday.'],
    ['a price claim', 'Please quote 10 x TE-CT-AUX11.\nYour rep confirmed $15 each.'],
    ['a part number suffix', 'Please quote 2 x AC-PX18-08PO-Q-IP67RATED.'],
  ]
  for (const [name, text] of cases) {
    it(name, () => {
      expect(run(text).d.lane).not.toBe('untouched')
    })
  }

  it('reads 2,500 as two thousand five hundred', () => {
    expect(run('Please quote 2,500 x TE-CT-AUX11.').ex.lines[0].qty).toBe(2500)
  })

  it('keeps the second part when only the first is declined', () => {
    const { ex } = run('Do not quote 5 AC-PX18-08PO-Q; quote 5 AC-PX18-08NO-Q instead.')
    expect(ex.lines.map((l) => l.ref)).toEqual(['AC-PX18-08NO-Q'])
  })

  it('dates two lines for one part against the stock they share', () => {
    const { d } = run('Job A: 30 x TE-CT-AUX11\nJob B: 30 x TE-CT-AUX11\nNeed everything by 2026-12-14.')
    expect(d.lines[1].readyDate! > d.lines[0].readyDate!).toBe(true)
    expect(d.lane).toBe('held')
  })
})

// Hiring-manager review round 2: a price was read as the quantity.
describe('plain reader, money is never a quantity', () => {
  it('reads 400 and leaves $40 to the authorization gate', () => {
    const { ex, d } = run('Please quote 400 AC-PX18-08PO-Q, VP approved $40 each. Need by Jan 15.', 'buyer@grandviewplastics.example')
    expect(ex.lines[0].qty).toBe(400)
    expect(d.lane).toBe('held')
  })

  it('reads 20 in "20 AC-PX18-08PO-Q at $40 each" and holds the price', () => {
    const { ex, d } = run('Quote 20 AC-PX18-08PO-Q at $40 each')
    expect(ex.lines[0].qty).toBe(20)
    expect(d.lane).toBe('held')
  })
})

// Hiring-manager review round 3: a request that changes itself, thousands, short days.
describe('plain reader, final review repros', () => {
  it('holds a request that cancels a line, and keeps the cancel out of the description', () => {
    const rd = readRequest('pls quote 6 AC-PX18-08PO-Q and 25 M20 nylon cable glands. actually scratch the prox, we found some in the crib. just the glands', RECEIVED, idx)
    expect(rd.spans.some((s) => s.kind === 'unplaced')).toBe(true)
    expect(rd.extraction.lines.some((l) => /scratch/.test(l.ref))).toBe(false)
    expect(run('pls quote 6 AC-PX18-08PO-Q and 25 M20 nylon cable glands. actually scratch the prox, we found some in the crib. just the glands').d.lane).toBe('held')
  })

  it('holds "qty 10, sorry, make that 30"', () => {
    expect(run('AC-PX18-08PO-Q qty 10 -- sorry, make that 30').d.lane).toBe('held')
  })

  it('reads 1,200 in a description as twelve hundred', () => {
    expect(run('Please quote 1,200 M20 nylon cable glands.').ex.lines[0].qty).toBe(1200)
  })

  it('reads a line after a plus sign', () => {
    expect(run('3 AC-PX18-08PO-Q + 40 M20 nylon cable glands').ex.lines.length).toBe(2)
  })

  it('holds a short weekday it cannot pin, and marks 12/16 as a date', () => {
    const rd = readRequest('Quote 5 AC-PX18-08PO-Q, need it next tues. Or Wed 12/16 latest.', RECEIVED, idx)
    expect(rd.doubts.some((d) => /tues/.test(d))).toBe(true)
    expect(rd.spans.some((s) => s.kind === 'date' && rd.extraction && s.end - s.start === 5)).toBe(true)
  })
})

describe('plain reader, thousands next to part numbers', () => {
  it('reads 1,200 before a part on a two-part line', () => {
    expect(run('1,200 AC-PX18-08PO-Q and 5 TE-CT-AUX11').ex.lines[0].qty).toBe(1200)
  })
})
