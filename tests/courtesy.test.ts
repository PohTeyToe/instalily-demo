import { describe, expect, it } from 'vitest'
import { decideReading } from '../src/engine/pipeline.ts'
import { SHIPPED_RULES } from '../src/engine/types.ts'
import { idx, requests } from './load.ts'

const req = { ...requests[0], from: 'buyer@harlowpack.example', subject: '', received: '2026-12-14T10:00:00-05:00' }
const read = (body: string) => decideReading({ ...req, body }, idx, SHIPPED_RULES).d
const order = '10 AC-PX18-08PO-Q'

// Independent examples, including mixed case and a second real name.
// Do not derive the expected answers from the reader's vocabulary.
const names = `
Aaron Adam Alex Alice Alina Ana Ann Ben Bob Brian Chris Dana Daniel David Eli Ella Emily Ethan Ida
Jake James Jo John Jordan Julia Kim Lee Maria Michael Morgan Nina Pat Priya Rina Sam Sara Sofia
Tessa Tim Yuki
`.trim().split(/\s+/)
const titles = ['team', 'all', 'there', 'folks', 'everyone', 'sir', 'madam']
const otherWords = [...`Cancel Canceled Cancelled Unsure Wait Hold Stop Void Not Instead Double Half Urgent Tentative Maybe
Pending Duplicate Ignore Wrong Abort Delete Withdraw Refund Fewer Less Zero Friday Monday Tomorrow
Today Yesterday Later Scratch Remove Drop Without Except Actually Only Just About Around Either Neither
Change Correction Revise Omit Return Dozen Pair Couple Crates Cartons Pallets Skids Bundles Feet
Kilograms Kilometers Boxes Kilometres Reels Packs Pounds Cases Pieces Units Inches Yards Spools
Postpone Delay Defer Pause Suspend Reject Rejected Replace Replaced Amend Reduce Increase Amendments
Adjust Recheck Confirm Unconfirmed Clarify Question Uncertain Doubt Disregard Discard Forget Undo
Reconsider Retract Restock Recall Canceling Revoke Unapproved Suspended Revoked Withdrawn Questionable
Halted Incomplete Invalid Broken Corrected Revised Denied Unavailable Postponed Unclear Mistake
Confused Provisional Conditional Alternative Optional Disputed Expired Missing Overdue Unresolved
Discontinued Exclude Cancelation Cancellation Awaiting Check Verify Never Avoid Removable Extra
OOS ASAP Minus Plus More Twice Triple None Nothing Single Partial Multiple Different Smaller Larger
Cheaper Substitute Original Newest Comparable Shorter Longer Earlier Quicker Estimate Approximately
Roughly Possibly Probably Perhaps Negative Backorder Defective Returned Exchange Replaceable Damaged
Declined Inactive Freeze Frozen Caution Beware Error Typo Problem Worry Skip Revert Changed Sales
Unknown Unlisted Zorblax`.split(/\s+/), 'Never mind']

const greetings = ['Hi', 'Hello', 'Hey', 'Dear', 'Good morning', 'Good afternoon']
const signoffs = ['Thanks', 'Thank you', 'Regards', 'Best', 'Best regards', 'Kind regards', 'Cheers', 'Sincerely']

function priced(body: string) {
  const d = read(body)
  expect(d, body).toMatchObject({ lane: 'review', total: 512, unresolved: [],
    lines: [{ sku: 'AC-PX18-08PO-Q', qty: 10, unitPrice: 51.2, extended: 512 }] })
}

function held(body: string, word: string) {
  const d = read(body)
  expect(d, body).toMatchObject({ lane: 'held', total: 0, readyBy: null, marginPct: null })
  expect(d.unresolved.join(' '), body).toContain(`“${word}”`)
  expect(d.lines.length, body).toBeGreaterThan(0)
  for (const line of d.lines) {
    expect(line, body).toMatchObject({ unitPrice: null, extended: null, readyDate: null, fromBranch: null })
  }
}

describe.each([...greetings, ...signoffs])('%s', (phrase) => {
  const opening = greetings.includes(phrase)
  const separate = (word: string) => opening ? `${phrase} ${word},\nPlease quote ${order}.` : `${order}\n${phrase}, ${word}`
  const inline = (word: string) => opening ? `${phrase} ${word}, can you please quote ${order}?` : `Please quote ${order}. ${phrase}, ${word}.`

  it.each([...names, ...titles])('recognizes %s', (name) => {
    priced(separate(name))
    priced(inline(name))
  })

  it.each(otherWords)('retains %s in the hold reason', (word) => {
    held(separate(word), word)
    held(inline(word.toLowerCase()), word.toLowerCase())
  })

  it.each(['Canceled', 'Unsure', 'Wait', 'Lee', 'Buyer', 'Extra', 'Sam', 'XX'])('keeps the second word %s', (extra) => {
    held(separate(`Dana ${extra}`), extra)
    held(inline(`Sam J. ${extra}`), extra)
  })

  it('accepts one initial and checks the original spelling', () => {
    priced(inline(opening ? 'DANA S.' : 'DANA S'))
    priced(separate('SaM J'))
    held(separate('sam'), 'sam')
    held(inline('dana'), 'dana')
    held(separate('Sam-Canceled'), 'Sam-Canceled')
  })
})

it.each(['Canceled', 'Unsure', 'Wait'])('explains the exact blocker %s', (word) => {
  const body = `${order}\nThanks, ${word}`
  expect(read(body).unresolved).toEqual([`line 1: I couldn’t place “${word}”.`])
  for (const text of [
    `Please quote ${word} ${order}`, `Can you please quote ${word} ${order}?`,
    `Hi ${word},\nCan you quote ${order} please?\nThanks, Sam`,
    `Hi Sam ${word} can you quote ${order}?`, `Hello ${word} please quote ${order}.`,
    `Hi, ${word}, please quote ${order}.`, `Hello Sam,\n${word}\nCan you quote ${order}?`,
    `Dear team, could you quote ${order} please? Thanks,\n${word}`,
    `3 A48 belts\n${order}\nRegards, Dana\n${word}`,
  ]) held(text, word)
})

it.each(['Feet', 'M', 'Each', 'Asap', 'Please', '10'])('does not reattach %s after a greeting or sign-off', (word) => {
  held(`500 KS-CBL-04C18-S\nThanks, ${word}`, word)
  held(`500 KS-CBL-04C18-S\nHello Sam, ${word}`, word)
})
