// quote-request/1 stores a numeric per_pack but no unit for its contents.
// Read the measure from the request both for the editor and for saved readings.
// One vocabulary for quantity labels, loose lengths, pack contents and leftovers.
// Unsupported units must survive reading so they cannot fall back to "each".
export const MEASURE = String.raw`(?:(?:lf|ft|feet|foot|mi|miles?|furlongs?|m|metres?|meters?|in(?:ch(?:es)?)?|yds?|yards?|[cdkmμ]m|kg|mg|g|grams?|kilograms?|lbs?|pounds?|oz|gallons?|gal|lit(?:re|er)s?|ml|(?:centi|milli|kilo)met(?:re|er)s?)\b(?!-)|['"′″])`
const container = String.raw`(box(?:es)?|packs?|reels?|spools?|rolls?|bags?|cases?)\b`
const amount = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?!\d|\.\d)`
const measure = String.raw`(${MEASURE}|[a-z]+\b(?!-))`
const writtenMeasure = new RegExp(String.raw`(?<![\w./-])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(${MEASURE})`, 'gi')
const unitLabel = new RegExp(String.raw`(?:\(|[,|\t/+])\s*(${MEASURE})(?=[\s),|\t]|$)`, 'gi')

export function measuresIn(text: string) {
  const measures = [...text.matchAll(writtenMeasure)].map((m) => ({
    qty: Number(m[1].replaceAll(',', '')), unit: unitWord(m[2]), text: m[0], start: m.index,
  }))
  const labels = [...text.matchAll(unitLabel)].map((m) => ({
    qty: null, unit: unitWord(m[1]), text: m[0], start: m.index,
  }))
  return [...measures, ...labels]
}

const contentsEach = new RegExp(String.raw`\b${container}[^,;\n]*,\s*${amount}\s*${measure}\s+each\b`, 'i')
const packFirst = new RegExp(String.raw`\b${container}(?:\s+of\s+|\s*[,|\t]\s*|\s+)${amount}(?:\s*${measure})?`, 'i')
const sizeFirst = new RegExp(String.raw`(?<![\w.-])${amount}\s*${measure}?\s*(?:per|to|in|/)\s*(?:(?:a|each|the)\s+)?${container}`, 'i')
const measuredPack = new RegExp(String.raw`(?<![\w.-])${amount}\s*${measure}\s+${container}`, 'i')

export const PACKS = new Set(['box', 'pack', 'reel', 'spool', 'roll', 'bag', 'case'])

export function unitWord(unit = ''): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, '')
  if (['', 'ea', 'each', 'pc', 'pcs', 'piece', 'pieces', 'unit', 'units', 'qty'].includes(u)) return 'each'
  if (['ft', 'feet', 'foot', "'", '′', 'lf'].includes(u)) return 'ft'
  if (['m', 'metre', 'metres', 'meter', 'meters'].includes(u)) return 'm'
  if (['in', 'inch', 'inches', '"', '″'].includes(u)) return 'in'
  if (u === 'pkg') return 'pack'
  if (u === 'boxes') return 'box'
  return PACKS.has(u.slice(0, -1)) && u.endsWith('s') ? u.slice(0, -1) : u
}

export function packSize(text: string) {
  // "reels of 1000 m", "reel, 500 ft each", "50 to a box", "1000 ft reels".
  const leading = packFirst.exec(text)
  const first = leading?.[3]?.toLowerCase() === 'awg' || !leading ? contentsEach.exec(text) : leading
  const m = first ?? sizeFirst.exec(text) ?? measuredPack.exec(text)
  if (!m) return null
  const [kind, count, rawUnit] = first ? [m[1], m[2], m[3]] : [m[3], m[1], m[2]]
  const start = m.index + m[0].lastIndexOf(count)
  const end = m.index + m[0].length
  const rest = text.slice(0, start) + ' ' + text.slice(end)
  // A second length or an alternate unit like "m/ft" leaves no single size to quote.
  const alternative = text.slice(end).match(/^\s*\/\s*([a-z]+)\b/i)
  const mixed = (!!alternative && unitWord(alternative[1]) !== unitWord(kind))
    || measuresIn(rest).length > 0
    || packFirst.test(rest) || sizeFirst.test(rest)
  return { kind: unitWord(kind), size: Number(count.replaceAll(',', '')), unit: rawUnit ? unitWord(rawUnit) : '', start, end, mixed }
}
