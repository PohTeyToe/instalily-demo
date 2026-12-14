// quote-request/1 stores a numeric per_pack but no unit for its contents.
// Read the measure from the request both for the editor and for saved readings.
const container = String.raw`(box(?:es)?|packs?|reels?|spools?|rolls?|bags?|cases?)\b`
const amount = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?!\d|\.\d)`
const measure = String.raw`([a-z]+\b(?!-)|')`
const packFirst = new RegExp(String.raw`\b${container}(?:\s+of\s+|\s*[,|\t]\s*|\s+)${amount}(?:\s*${measure})?`, 'i')
const sizeFirst = new RegExp(String.raw`(?<![\w.-])${amount}\s*${measure}?\s*(?:per|to|in|/)\s*(?:(?:a|each|the)\s+)?${container}`, 'i')
const measuredPack = new RegExp(String.raw`(?<![\w.-])${amount}\s*${measure}\s+${container}`, 'i')

export const PACKS = new Set(['box', 'pack', 'reel', 'spool', 'roll', 'bag', 'case'])

export function unitWord(unit = ''): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, '')
  if (['', 'ea', 'each', 'pc', 'pcs', 'piece', 'pieces', 'unit', 'units', 'qty'].includes(u)) return 'each'
  if (['ft', 'feet', 'foot', "'", 'lf'].includes(u)) return 'ft'
  if (['m', 'metre', 'metres', 'meter', 'meters'].includes(u)) return 'm'
  if (u === 'pkg') return 'pack'
  if (u === 'boxes') return 'box'
  return PACKS.has(u.slice(0, -1)) && u.endsWith('s') ? u.slice(0, -1) : u
}

export function packSize(text: string) {
  // "reels of 1000 m", "reel, 500 ft each", "50 to a box", "1000 ft reels".
  const first = packFirst.exec(text)
  const m = first ?? sizeFirst.exec(text) ?? measuredPack.exec(text)
  if (!m) return null
  const [kind, count, rawUnit] = first ? [m[1], m[2], m[3]] : [m[3], m[1], m[2]]
  const start = m.index + m[0].indexOf(count)
  const end = m.index + m[0].length
  const rest = text.slice(0, m.index) + ' ' + text.slice(end)
  // A second length or an alternate unit like "m/ft" leaves no single size to quote.
  const alternative = text.slice(end).match(/^\s*\/\s*([a-z]+)\b/i)
  const mixed = (!!alternative && unitWord(alternative[1]) !== unitWord(kind))
    || /(?:\b|(?<![\w-])\d+\s*)(?:m|metres?|meters?|ft|feet|foot|lf|yds?|yards?|km|cm|mm|inches)\b(?!-)/i.test(rest)
    || packFirst.test(rest) || sizeFirst.test(rest)
  return { kind: unitWord(kind), size: Number(count.replaceAll(',', '')), unit: rawUnit ? unitWord(rawUnit) : '', start, end, mixed }
}
