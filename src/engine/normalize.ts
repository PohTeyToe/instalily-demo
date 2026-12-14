// Turns a customer's free-text description into canonical tokens that the
// catalog's `match` lists use. Order matters: phrases before single words.

const PHRASES: [RegExp, string][] = [
  // connections first, so "M12 connector" is not read as an M12 thread
  [/\bm12\s*(quick[\s-]*disconnect|qd|connector|plug|conn)\b/g, ' qd '],
  [/\bquick[\s-]*disconnect\b|\bqd\b/g, ' qd '],
  [/\b2\s*m(?:etre|eter)?\s*(pvc\s*)?(cable|lead|pigtail)\b|\bcable\s*2\s*m\b|\b2m\s*cable\b|\bpigtail\b/g, ' cable2m '],
  [/\bm12\s*(female\s*)?4[\s-]*pin\b/g, ' m12fem '],
  [/\bnormally[\s-]*open\b|\bn\.\s?o\.?(?=\s|,|$)/g, ' n_o '],
  [/\bnormally[\s-]*closed\b|\bn\.\s?c\.?(?=\s|,|$)/g, ' n_c '],
  [/\b1\s*no\s*\+?\s*1\s*nc\b|\b1no\s*1nc\b/g, ' 1no1nc '],
  [/\b2\s*n\.?o\.?\s*(aux|auxiliary)?\b(?=.*\baux)/g, ' 2no '],
  [/\bproximity\b|\bprox\b|\binductive\b/g, ' prox '],
  [/\bphoto[\s-]*electric\b|\bphoto[\s-]*eye\b|\bphotoeye\b|\bphoto\s*sensor\b/g, ' photo '],
  [/\bretro[\s-]*reflective\b|\bretro\b/g, ' retroreflective '],
  [/\bthrough[\s-]*beam\b|\bthru[\s-]*beam\b/g, ' throughbeam '],
  [/\bright[\s-]*angle(d)?\b|\b90\s*(deg|°)\b/g, ' rightangle '],
  [/\bcord[\s-]*set\b|\bcordset\b|\bpatch\s*cord\b/g, ' cordset '],
  [/\baux(iliary)?\s*(contact)?\s*block\b|\baux\s*contact\b/g, ' aux '],
  [/\boverload(s)?(\s*relay)?\b|\bo\/l\b/g, ' overload '],
  [/\bcontactor(s)?\b/g, ' contactor '],
  [/\b24\s*v?\s*dc\b|\b24vdc\b|\bdc\s*24\s*v?\b/g, ' 24vdc '],
  [/\b120\s*v?\s*ac\b|\b120vac\b|\bac\s*120\s*v?\b/g, ' 120vac '],
  [/(?<![\d.])(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:a|amp|amps)\b/g, ' $1-$2a '],
  [/(?<![\d.-])(\d+)\s*(?:a|amp|amps)\b(?!\w)/g, ' $1a '],
  // PLC I/O
  [/\b(16|32)[\s-]*(pt|point|ch|channel)s?\s*(digital\s*)?(input|in|di)\b|\b(16|32)\s*di\b|\bdi\s*(16|32)\b/g, ' io di$1$5$6 '],
  [/\b16[\s-]*(pt|point|ch|channel)s?\s*(digital\s*)?(output|out|do)\b|\b16\s*do\b|\bdo\s*16\b/g, ' io do16 '],
  [/\b8[\s-]*(ch|channel|pt|point)s?\s*analog(ue)?\s*(input|in)\b|\bai\s*8\b|\b8\s*ai\b/g, ' io ai8 '],
  [/\b4[\s-]*(ch|channel|pt|point)s?\s*analog(ue)?\s*(output|out)\b|\bao\s*4\b|\b4\s*ao\b/g, ' io ao4 '],
  [/\b4[\s-]*(ch|channel)s?\s*rtd\b|\brtd\s*4\b/g, ' io rtd4 '],
  [/\b4[\s-]*(ch|channel)s?\s*(thermocouple|tc)\b|\btc\s*4\b/g, ' io tc4 '],
  [/\bhigh[\s-]*speed\s*counter\b|\bhsc\b/g, ' io hsc2 '],
  [/\bbus\s*coupler\b|\bcoupler\b/g, ' io coupler '],
  [/\bend\s*cap\b/g, ' endcap '],
  [/\bend\s*cover(s)?\b/g, ' endcover '],
  [/\bdin\s*rail\b/g, ' dinrail '],
  [/\bterminal\s*block(s)?\b|\bterminals\b/g, ' terminal '],
  // Bearings, belts and motor hardware
  [/\bbearings\b/g, ' bearing '],
  [/\bv[\s-]?belts?\b/g, ' vbelt '],
  [/\bfittings\b/g, ' fitting '],
  [/\b1\/8\s*npt\b/g, ' 1/8npt '],
  [/\bbrackets\b/g, ' bracket '],
  // cable
  [/\b(\d+)\s*(?:c|cond|conductor|conductors|\/c)\b/g, ' $1c '],
  [/\b(\d+)\s*(?:awg|ga|gauge)\b/g, ' $1awg '],
  [/\bunshielded\b|\bun-shielded\b|\bno\s*shield\b/g, ' unshielded '],
  [/\bshielded\b|\bfoil\s*shield(ed)?\b|\bscreened\b/g, ' shielded '],
  // glands
  [/\bcable\s*gland(s)?\b|\bgland(s)?\b|\bcord\s*grip(s)?\b/g, ' gland '],
  [/\block\s*nut(s)?\b|\blocknut(s)?\b/g, ' locknut '],
  [/\b1\/2\s*(in|inch|")?\s*npt\b|\bhalf\s*inch\s*npt\b/g, ' 1/2npt '],
  [/\b3\/4\s*(in|inch|")?\s*npt\b/g, ' 3/4npt '],
  [/\bnickel[\s-]*plated\s*brass\b|\bbrass\b/g, ' brass '],
  [/\bpolyamide\b|\bplastic\b|\bnylon\b/g, ' nylon '],
  [/\bgr[ae]y\b/g, ' grey '],
  // sizes
  [/\b(\d+(?:\.\d+)?)\s*mm(?:2|²|\s*sq)\b/g, ' $1mm2 '],
  [/\b(\d+(?:\.\d+)?)\s*mm\b/g, ' $1mm '],
  [/\b(\d+)\s*(?:m|metre|meter|metres|meters)\b(?!\w)/g, ' $1m '],
]

export function canonicalTokens(text: string): Set<string> {
  let t = ' ' + text.toLowerCase().replace(/[,;()]/g, ' ') + ' '
  for (const [re, rep] of PHRASES) t = t.replace(re, rep)
  // M-thread sizes left after connector phrases were removed
  t = t.replace(/\bm\s?(08|8|12|16|18|20|25|30|32)\b/g, (_m, d: string) => ` m${d === '8' ? '08' : d} `)
  t = t.replace(/\bpnp\b/g, ' pnp ').replace(/\bnpn\b/g, ' npn ')
  const tokens = new Set(t.split(/\s+/).filter(Boolean))
  return tokens
}

/** Uppercase, collapse whitespace, unify dashes. Used for part number lookups. */
export function normalizePn(s: string): string {
  return s
    .toUpperCase()
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, '')
}
