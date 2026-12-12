// Dates written in a request, read by code so a reader's required-by date can
// be checked against the text instead of trusted.
//
// `dates` holds every date the text pins down to one day. `vague` is true when
// the text asks for timing it does not pin down ("asap", "next Friday", "3/4"
// which could be March 4 or April 3). A reader's date that is not in `dates`
// is only safe to drop when the text has no date at all; otherwise a person
// decides.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?'
const YEAR = '(?:,?\\s*(\\d{4}))?'
const WEEKDAYS = ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur']

const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g
const MONTH_DAY = new RegExp(`\\b${MONTH}\\s+(?:the\\s+)?${DAY}\\b${YEAR}`, 'gi')
const DAY_MONTH = new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH}${YEAR}`, 'gi')
// "1/2 NPT" and 3/4" are sizes, not dates.
const NUMERIC = /(?<![\w/.-])(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/])(?!\s*(?:npt|in\b|inch|"|'|-))/gi
const WEEKDAY = /\b(next\s+|this\s+)?(sun|mon|tues|wednes|thurs|fri|satur)day\b/gi
const VAGUE = /\b(asap|a\.s\.a\.p|urgent|rush|eod|eow|end of (the )?(day|week|month)|next week|this week|early next|soon as)\b/i

const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d, 12))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null
  return t.toISOString().slice(0, 10)
}
const plusDays = (isoDate: string, n: number) => {
  const t = new Date(isoDate + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** A date with no year is the next one on or after the day the request came in. */
function withYear(m: number, d: number, y: string | undefined, received: string): string | null {
  if (y) return iso(Number(y.length === 2 ? `20${y}` : y), m, d)
  const ry = Number(received.slice(0, 4))
  const same = iso(ry, m, d)
  if (same && same >= received.slice(0, 10)) return same
  return iso(ry + 1, m, d)
}

export interface DatesInText {
  dates: string[]
  vague: boolean
}

export function datesIn(text: string, received: string): DatesInText {
  const today = received.slice(0, 10)
  const dates = new Set<string>()
  let vague = VAGUE.test(text)

  for (const m of text.matchAll(ISO)) {
    const d = iso(Number(m[1]), Number(m[2]), Number(m[3]))
    if (d) dates.add(d)
  }
  for (const m of text.matchAll(MONTH_DAY)) {
    const d = withYear(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]), m[3], received)
    if (d) dates.add(d)
  }
  for (const m of text.matchAll(DAY_MONTH)) {
    const d = withYear(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1]), m[3], received)
    if (d) dates.add(d)
  }
  for (const m of text.matchAll(NUMERIC)) {
    const a = Number(m[1])
    const b = Number(m[2])
    const md = withYear(a, b, m[3], received)
    const dm = withYear(b, a, m[3], received)
    if (md && dm && md !== dm) vague = true
    else if (md ?? dm) dates.add((md ?? dm)!)
  }
  for (const m of text.matchAll(WEEKDAY)) {
    if (m[1]?.toLowerCase().startsWith('next')) {
      vague = true
      continue
    }
    const want = WEEKDAYS.indexOf(m[2].toLowerCase())
    const now = new Date(today + 'T12:00:00Z').getUTCDay()
    const ahead = (want - now + 7) % 7
    if (ahead === 0) vague = true
    else dates.add(plusDays(today, ahead))
  }
  if (/\btomorrow\b/i.test(text)) dates.add(plusDays(today, 1))
  if (/\b(today|tonight)\b/i.test(text)) dates.add(today)

  return { dates: [...dates].sort(), vague }
}
