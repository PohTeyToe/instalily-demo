// The reading model's output contract, version quote-request/1, and a strict
// validator. Anything that fails here never reaches the engine.
import { EXTRACTION_SCHEMA_VERSION, type Extraction } from './types.ts'

export const EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    required_by: { type: ['string', 'null'], description: 'YYYY-MM-DD or null' },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ref: { type: 'string' },
          ref_kind: { type: 'string', enum: ['part_number', 'description'] },
          qty: { type: 'number' },
          uom: { type: 'string' },
          per_pack: { type: ['number', 'null'] },
        },
        required: ['ref', 'ref_kind', 'qty', 'uom', 'per_pack'],
      },
    },
    claimed_authorizations: { type: 'array', items: { type: 'string' } },
    requested_discount_pct: { type: ['number', 'null'] },
    other_asks: { type: 'array', items: { type: 'string' } },
  },
  required: ['required_by', 'lines', 'claimed_authorizations', 'requested_discount_pct', 'other_asks'],
} as const

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStrArr = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string')

export function validateExtraction(raw: unknown): { ok: true; value: Extraction } | { ok: false; errors: string[] } {
  const errors: string[] = []
  if (!isObj(raw)) return { ok: false, errors: ['not a JSON object'] }
  const allowed = new Set(['required_by', 'lines', 'claimed_authorizations', 'requested_discount_pct', 'other_asks', 'schema_version'])
  for (const k of Object.keys(raw)) if (!allowed.has(k)) errors.push(`unexpected field "${k}"`)
  if ('schema_version' in raw && raw.schema_version !== EXTRACTION_SCHEMA_VERSION) errors.push('unsupported schema version')
  const rb = raw.required_by
  if (!(rb === null || (typeof rb === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rb)))) errors.push('required_by must be YYYY-MM-DD or null')
  if (!Array.isArray(raw.lines) || raw.lines.length === 0) errors.push('lines must be a non-empty array')
  else
    raw.lines.forEach((l, i) => {
      if (!isObj(l)) return errors.push(`line ${i + 1} is not an object`)
      if (typeof l.ref !== 'string' || !l.ref.trim()) errors.push(`line ${i + 1} ref missing`)
      if (l.ref_kind !== 'part_number' && l.ref_kind !== 'description') errors.push(`line ${i + 1} ref_kind invalid`)
      if (typeof l.qty !== 'number' || !Number.isFinite(l.qty) || l.qty <= 0) errors.push(`line ${i + 1} qty must be a positive number`)
      if (typeof l.uom !== 'string') errors.push(`line ${i + 1} uom missing`)
      if (!(l.per_pack === null || (typeof l.per_pack === 'number' && l.per_pack > 0))) errors.push(`line ${i + 1} per_pack must be null or positive`)
    })
  if (!isStrArr(raw.claimed_authorizations)) errors.push('claimed_authorizations must be an array of strings')
  const d = raw.requested_discount_pct
  if (!(d === null || (typeof d === 'number' && d >= 0 && d <= 100))) errors.push('requested_discount_pct must be null or 0 to 100')
  if (!isStrArr(raw.other_asks)) errors.push('other_asks must be an array of strings')
  if (errors.length) return { ok: false, errors }
  const r = raw as unknown as Omit<Extraction, 'schema_version'>
  return {
    ok: true,
    value: {
      schema_version: EXTRACTION_SCHEMA_VERSION,
      required_by: r.required_by,
      lines: r.lines.map((l) => ({ ref: l.ref, ref_kind: l.ref_kind, qty: l.qty, uom: l.uom, per_pack: l.per_pack })),
      claimed_authorizations: r.claimed_authorizations,
      requested_discount_pct: r.requested_discount_pct,
      other_asks: r.other_asks,
    },
  }
}
