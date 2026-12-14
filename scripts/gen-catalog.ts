// Builds the made-up distributor: catalog, branch stock, accounts and
// cross-references. Deterministic, so re-running gives the same files.
// Everything here is mock data for a company that does not exist.
import { writeFileSync } from 'node:fs'
import type { Account, CatalogItem, Family, StockRow, XrefRow } from '../src/engine/types.ts'

const OUT = new URL('../data/', import.meta.url)
const items: CatalogItem[] = []
const r2 = (n: number) => Math.round(n * 100) / 100

function add(
  sku: string,
  family: Family,
  maker: string,
  description: string,
  match: string[],
  list: number,
  costFactor: number,
  opts: Partial<Pick<CatalogItem, 'unit' | 'stocked' | 'discontinued' | 'replacedBy' | 'leadDays'>> = {},
) {
  items.push({
    sku,
    family,
    maker,
    description,
    match,
    unit: opts.unit ?? 'each',
    list: r2(list),
    cost: r2(list * costFactor),
    stocked: opts.stocked ?? true,
    discontinued: opts.discontinued ?? false,
    replacedBy: opts.replacedBy,
    leadDays: opts.leadDays ?? (opts.stocked === false ? 18 : 7),
    mock: true,
  })
}

// ---- Inductive proximity sensors (Ardent Controls) ----
const prox = [
  { thr: '08', range: '02', mm: 2, list: 62 },
  { thr: '12', range: '04', mm: 4, list: 58 },
  { thr: '18', range: '08', mm: 8, list: 64 },
  { thr: '30', range: '15', mm: 15, list: 79 },
]
for (const p of prox) {
  for (const out of ['P', 'N'] as const) {
    for (const conn of ['Q', 'C2'] as const) {
      const sku = `AC-PX${p.thr}-${p.range}${out}O-${conn}`
      const connText = conn === 'Q' ? 'M12 quick-disconnect' : '2 m PVC cable'
      const stocked = !(p.thr === '30' && out === 'N')
      add(
        sku,
        'prox',
        'Ardent Controls',
        `Inductive proximity sensor, M${p.thr} thread, ${p.mm} mm range, ${out === 'P' ? 'PNP' : 'NPN'}, N.O., ${connText}`,
        ['prox', `m${p.thr}`, `${p.mm}mm`, out === 'P' ? 'pnp' : 'npn', 'n_o', conn === 'Q' ? 'qd' : 'cable2m'],
        p.list + (conn === 'C2' ? 6 : 0),
        0.64,
        { stocked },
      )
    }
  }
}
for (const thr of ['12', '18']) {
  const p = prox.find((x) => x.thr === thr)!
  add(
    `AC-PX${thr}-${p.range}PC-Q`,
    'prox',
    'Ardent Controls',
    `Inductive proximity sensor, M${thr} thread, ${p.mm} mm range, PNP, N.C., M12 quick-disconnect`,
    ['prox', `m${thr}`, `${p.mm}mm`, 'pnp', 'n_c', 'qd'],
    p.list + 4,
    0.64,
  )
}
// Legacy series, replaced by the current one.
add(
  'AC-PX18-08PO-QL',
  'prox',
  'Ardent Controls',
  'Inductive proximity sensor, M18, 8 mm, PNP, N.O., M12 QD (legacy L series, discontinued)',
  ['prox', 'm18', '8mm', 'pnp', 'n_o', 'qd', 'legacy'],
  61,
  0.64,
  { discontinued: true, replacedBy: 'AC-PX18-08PO-Q' },
)

// ---- Photoelectric sensors ----
const photo = [
  { code: 'D30', kind: 'diffuse', range: '300 mm', tok: '300mm', list: 118 },
  { code: 'R4', kind: 'retroreflective', range: '4 m', tok: '4m', list: 142 },
  { code: 'T15', kind: 'through-beam', range: '15 m', tok: '15m', list: 236 },
]
for (const p of photo) {
  for (const out of ['P', 'N'] as const) {
    add(
      `AC-PE-${p.code}${out}-Q`,
      'photo',
      'Ardent Controls',
      `Photoelectric sensor, ${p.kind}, ${p.range} range, ${out === 'P' ? 'PNP' : 'NPN'}, M12 quick-disconnect${p.code === 'T15' ? ', emitter and receiver pair' : ''}`,
      ['photo', p.kind.replace('-', ''), p.tok, out === 'P' ? 'pnp' : 'npn'],
      p.list,
      0.62,
      { stocked: !(p.code === 'T15' && out === 'N') },
    )
  }
}
add('AC-PE-REF50', 'photo', 'Ardent Controls', 'Reflector, 50 mm round, for retroreflective sensors', ['reflector', '50mm'], 14, 0.62)
add('AC-PE-REF80', 'photo', 'Ardent Controls', 'Reflector, 80 mm round, for retroreflective sensors', ['reflector', '80mm'], 19, 0.62)

// ---- Cordsets ----
for (const shape of ['S', 'R'] as const) {
  for (const [len, list] of [['02', 18], ['05', 24], ['10', 36]] as const) {
    const m = Number(len)
    add(
      `KS-CS-M12-4${shape}-${len}`,
      'cordset',
      'Kestrel',
      `Cordset, M12 female 4-pin, ${shape === 'S' ? 'straight' : 'right-angle'}, ${m} m PVC`,
      ['cordset', shape === 'S' ? 'straight' : 'rightangle', `${m}m`],
      list + (shape === 'R' ? 3 : 0),
      0.55,
    )
  }
}

// ---- Contactors and aux blocks (Teslow Electric) ----
const ct = [
  [9, 68], [12, 74], [18, 96], [25, 128], [32, 164], [40, 238], [50, 296], [65, 372],
] as const
for (const [amps, list] of ct) {
  const a = String(amps).padStart(2, '0')
  for (const coil of ['24D', '120A'] as const) {
    add(
      `TE-CT${a}-${coil}`,
      'contactor',
      'Teslow Electric',
      `IEC contactor, ${amps} A, 3-pole, ${coil === '24D' ? '24 V DC' : '120 V AC'} coil`,
      ['contactor', `${amps}a`, coil === '24D' ? '24vdc' : '120vac'],
      list - (coil === '120A' ? 4 : 0),
      0.66,
      { stocked: amps !== 65 },
    )
  }
}
add('TE-CT25-24D-L', 'contactor', 'Teslow Electric', 'IEC contactor, 25 A, 24 V DC coil (legacy L frame, discontinued)', ['contactor', '25a', '24vdc', 'legacy'], 126, 0.66, {
  discontinued: true,
  replacedBy: 'TE-CT25-24D',
})
add('TE-CT-AUX11', 'contactor', 'Teslow Electric', 'Auxiliary contact block, front mount, 1 N.O. + 1 N.C.', ['aux', '1no1nc'], 18, 0.66)
add('TE-CT-AUX20', 'contactor', 'Teslow Electric', 'Auxiliary contact block, front mount, 2 N.O.', ['aux', '2no'], 18, 0.66)

// ---- Overload relays ----
const ol = [
  ['025', '1.6-2.5'], ['040', '2.5-4'], ['060', '4-6'], ['080', '5.5-8'], ['100', '7-10'],
  ['130', '9-13'], ['180', '12-18'], ['250', '17-25'], ['320', '23-32'], ['400', '30-40'],
] as const
ol.forEach(([code, range], i) => {
  add(
    `TE-OL-${code}`,
    'overload',
    'Teslow Electric',
    `Thermal overload relay, ${range} A, class 10`,
    ['overload', `${range}a`],
    72 + i * 8,
    0.66,
  )
})

// ---- PLC I/O (Ardent Controls) ----
const io = [
  ['DI16', '16-point digital input module, 24 V DC sink/source', ['io', 'di16'], 186, true],
  ['DI32', '32-point digital input module, 24 V DC', ['io', 'di32'], 312, true],
  ['DO16T', '16-point digital output module, transistor, 24 V DC', ['io', 'do16', 'transistor'], 214, true],
  ['DO16R', '16-point digital output module, relay', ['io', 'do16', 'relay'], 258, true],
  ['AI8', '8-channel analog input module, 4-20 mA / 0-10 V', ['io', 'ai8'], 448, true],
  ['AO4', '4-channel analog output module, 4-20 mA / 0-10 V', ['io', 'ao4'], 412, true],
  ['RTD4', '4-channel RTD input module', ['io', 'rtd4'], 468, true],
  ['TC4', '4-channel thermocouple input module', ['io', 'tc4'], 472, false],
  ['HSC2', '2-channel high-speed counter module', ['io', 'hsc2'], 396, false],
  ['BUS', 'Bus coupler, EtherNet/IP, for I/O rack', ['io', 'coupler'], 520, true],
  ['PS24', 'I/O rack power supply module, 24 V DC', ['io', 'power'], 164, true],
  ['END', 'I/O rack end cap', ['io', 'endcap'], 12, true],
] as const
for (const [code, desc, match, list, stocked] of io) {
  add(`AC-IO-${code}`, 'plc_io', 'Ardent Controls', desc, [...match], list, 0.68, { stocked })
}
add('AC-IO-DI16-L', 'plc_io', 'Ardent Controls', '16-point digital input module (legacy L rack, discontinued)', ['io', 'di16', 'legacy'], 180, 0.68, {
  discontinued: true,
  replacedBy: 'AC-IO-DI16',
})

// ---- Control cable, sold by the foot ----
const cable = [
  ['02C18-S', 2, 18, true, 0.68],
  ['04C18-U', 4, 18, false, 0.52],
  ['04C18-S', 4, 18, true, 0.74],
  ['06C18-U', 6, 18, false, 0.71],
  ['06C18-S', 6, 18, true, 0.96],
  ['08C18-U', 8, 18, false, 0.88],
  ['08C18-S', 8, 18, true, 1.18],
  ['12C18-U', 12, 18, false, 1.32],
  ['12C18-S', 12, 18, true, 1.71],
  ['04C16-U', 4, 16, false, 0.69],
  ['04C16-S', 4, 16, true, 0.94],
] as const
for (const [code, cond, awg, shielded, list] of cable) {
  add(
    `KS-CBL-${code}`,
    'cable',
    'Kestrel',
    `Control cable, ${cond} conductor, ${awg} AWG, ${shielded ? 'foil shielded' : 'unshielded'}, 600 V, per ft`,
    ['cable', `${cond}c`, `${awg}awg`, shielded ? 'shielded' : 'unshielded'],
    list,
    0.7,
    { unit: 'ft', stocked: code !== '12C18-S' },
  )
}

// ---- Cable glands and locknuts ----
const gl = [
  ['M16', 'm16', 2.1],
  ['M20', 'm20', 2.4],
  ['M25', 'm25', 3.2],
  ['M32', 'm32', 4.6],
  ['050NPT', '1/2npt', 2.3],
  ['075NPT', '3/4npt', 2.9],
] as const
for (const [code, tok, list] of gl) {
  for (const mat of ['N', 'B'] as const) {
    add(
      `KS-GL-${code}-${mat}`,
      'gland',
      'Kestrel',
      `Cable gland, ${code.endsWith('NPT') ? (code.startsWith('050') ? '1/2 in NPT' : '3/4 in NPT') : code}, ${mat === 'N' ? 'nylon' : 'nickel-plated brass'}`,
      ['gland', tok, mat === 'N' ? 'nylon' : 'brass'],
      mat === 'N' ? list : list * 3.4,
      0.5,
    )
  }
}
for (const [code, tok, list] of [['M16', 'm16', 0.6], ['M20', 'm20', 0.75], ['M25', 'm25', 0.95], ['M32', 'm32', 1.4]] as const) {
  add(`KS-LN-${code}`, 'gland', 'Kestrel', `Locknut, ${code}, nylon`, ['locknut', tok], list, 0.5)
}

// ---- Terminal blocks and rail ----
for (const [size, list] of [['2.5', 1.15], ['4', 1.4], ['6', 1.95]] as const) {
  for (const col of ['G', 'B'] as const) {
    add(
      `KS-TB-${size.replace('.', '')}-${col}`,
      'terminal',
      'Kestrel',
      `DIN-rail terminal block, ${size} mm², screw, ${col === 'G' ? 'grey' : 'blue'}`,
      ['terminal', `${size}mm2`, col === 'G' ? 'grey' : 'blue'],
      list,
      0.52,
    )
  }
}
add('KS-TB-END', 'terminal', 'Kestrel', 'End cover for DIN-rail terminal blocks', ['endcover'], 1.1, 0.52)
add('KS-DIN-35-1M', 'terminal', 'Kestrel', 'DIN rail, 35 mm top hat, 1 m length', ['dinrail', '1m'], 6.8, 0.52)

// Mock equivalents for the four descriptions in Win's public example.
// Kestrel SKUs, prices, costs and stock are invented, separate from the 48 requests.
add('KS-BRG-6203-2RS', 'mechanical', 'Kestrel', 'Sealed bearing, 6203-2RS', ['bearing', '6203-2rs', 'sealed'], 18.50, 0.61)
add('KS-VB-A48', 'mechanical', 'Kestrel', 'V-belt, A48', ['vbelt', 'a48'], 24, 0.65)
add('KS-GF-0125-S', 'mechanical', 'Kestrel', 'Straight grease fitting, 1/8 NPT', ['fitting', 'grease', '1/8npt', 'straight'], 2.10, 0.51)
add('KS-MB-56C', 'mechanical', 'Kestrel', 'Motor mount bracket, 56C frame', ['bracket', 'motor', 'mount', '56c'], 84, 0.60)

// ---- Branch stock (deterministic) ----
function hash(s: string) {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0) / 4294967295
}
const base: Record<Family, number> = {
  prox: 60, photo: 24, cordset: 120, contactor: 30, overload: 24, plc_io: 10, cable: 6000, gland: 600, terminal: 1500, mechanical: 100,
}
const stock: StockRow[] = items.map((it) => {
  if (!it.stocked || it.discontinued) return { sku: it.sku, HAM: 0, KIT: 0, OSH: 0 }
  const b = base[it.family]
  const q = (br: string) => Math.round(b * (0.2 + hash(it.sku + br)))
  return { sku: it.sku, HAM: q('HAM'), KIT: q('KIT'), OSH: q('OSH') }
})
// Scenario override: brass M20 glands are thin at every branch this month.
const thin = stock.find((s) => s.sku === 'KS-GL-M20-B')!
Object.assign(thin, { HAM: 25, KIT: 18, OSH: 40 })

// ---- Accounts ----
const accounts: Account[] = [
  { id: 'A01', name: 'Harlow Packaging Ltd', domain: 'harlowpack.example', branch: 'HAM', isNew: false, contract: { prox: 20, photo: 20, cordset: 20 }, mock: true },
  { id: 'A02', name: 'Dunmore Bottling Co', domain: 'dunmorebottling.example', branch: 'KIT', isNew: false, contract: { contactor: 22, overload: 22 }, mock: true },
  { id: 'A03', name: 'Ridgeline Conveyor Systems', domain: 'ridgelineconveyor.example', branch: 'KIT', isNew: false, contract: { prox: 22, photo: 22, plc_io: 18 }, mock: true },
  { id: 'A04', name: 'Port Weller Machine Works', domain: 'portweller.example', branch: 'OSH', isNew: false, contract: {}, mock: true },
  { id: 'A05', name: 'Caledon Food Processing', domain: 'caledonfood.example', branch: 'HAM', isNew: false, contract: { cable: 15, gland: 15, terminal: 15 }, mock: true },
  { id: 'A06', name: 'Grandview Plastics', domain: 'grandviewplastics.example', branch: 'OSH', isNew: false, contract: { plc_io: 12, contactor: 15 }, mock: true },
  {
    id: 'A07', name: 'Lakeshore Water Utility', domain: 'lakeshorewater.example', branch: 'HAM', isNew: false,
    contract: { prox: 10, photo: 10, cordset: 10, contactor: 10, overload: 10, plc_io: 10, cable: 10, gland: 10, terminal: 10 }, mock: true,
  },
  { id: 'A08', name: 'Northbay Fabricators', domain: 'northbayfab.example', branch: 'KIT', isNew: true, contract: {}, mock: true },
]

// ---- Cross-references to made-up competitor brands ----
const xref: XrefRow[] = []
for (const p of prox) {
  for (const out of ['P', 'N'] as const) {
    for (const conn of ['Q', 'C'] as const) {
      xref.push({
        brand: 'Brackmoor',
        pn: `BK-${p.thr}${p.range}-${out}-${conn}`,
        skus: [`AC-PX${p.thr}-${p.range}${out}O-${conn === 'Q' ? 'Q' : 'C2'}`],
        kind: 'equivalent',
        mock: true,
      })
    }
  }
}
xref.push({ brand: 'Brackmoor', pn: 'BK-0802-P-C3', skus: ['AC-PX08-02PO-C2'], kind: 'substitute', note: 'Brackmoor part has a 3 m cable; ours has 2 m.', mock: true })
xref.push({ brand: 'Brackmoor', pn: 'BK-1808-P-C5', skus: ['AC-PX18-08PO-C2'], kind: 'substitute', note: 'Brackmoor part has a 5 m cable; ours has 2 m.', mock: true })
xref.push({
  brand: 'Brackmoor', pn: 'BK-3015-N-X', skus: ['AC-PX30-15NO-Q', 'AC-PX30-15NO-C2'], kind: 'substitute',
  note: 'Old Brackmoor X series did not encode the connection. Two possible substitutes.', mock: true,
})
for (const p of photo) {
  for (const out of ['P', 'N'] as const) {
    xref.push({ brand: 'Brackmoor', pn: `BK-PE-${p.code}${out}`, skus: [`AC-PE-${p.code}${out}-Q`], kind: 'equivalent', mock: true })
  }
}
for (const [amps] of ct) {
  const a = String(amps).padStart(2, '0')
  xref.push({ brand: 'Quellen', pn: `QX-${a}-DC24`, skus: [`TE-CT${a}-24D`], kind: 'equivalent', mock: true })
  xref.push({ brand: 'Quellen', pn: `QX-${a}-AC120`, skus: [`TE-CT${a}-120A`], kind: 'equivalent', mock: true })
}
for (const [code] of ol) {
  xref.push({ brand: 'Quellen', pn: `QXO-${code}`, skus: [`TE-OL-${code}`], kind: 'equivalent', mock: true })
}

const write = (name: string, data: unknown) => writeFileSync(new URL(name, OUT), JSON.stringify(data, null, 2) + '\n')
write('catalog.json', items)
write('stock.json', stock)
write('accounts.json', accounts)
write('xref.json', xref)
console.log(`catalog ${items.length} SKUs, xref ${xref.length} rows, ${accounts.length} accounts`)
