# Data sources

Everything in this folder is either collected from a public page (listed with the date it was read),
made up for the demo (flagged `mock: true` in the records and labelled "mock" on the page), real
model output, or computed by code from the files above it.

## Collected: InstaLILY's public pages (read 2026-12-12)

The demo uses public rules, wording and a sample email. It uses no InstaLILY code, private data or models.

| Source | What was used |
|-|-|
| https://www.instalily.ai/lily-for-sales/win | The six gates that hold a quote (margin below floor, new customer, non-stock line, order value above a threshold, an authorization it cannot verify, a required-by date it cannot meet); "It escalates. It doesn't guess."; the approval panel (gate crossed, what it found, what it could not resolve and why; approve, reject or change the rule); rollout order; first-month measures (quotes created, sent untouched, sent after review, converted) |
| https://www.instalily.ai/how-it-works/control | Policy outcomes Allow, Redact, Block, Route; "Fails closed." |
| https://www.instalily.ai/blog/how-to-protect-data-and-ip-when-an-ai-agent-gets-crm-and-erp-access | "Policy is configuration, not a release." (Dec 1 2026) |
| https://www.instalily.ai/blog/how-distributors-fix-slow-quotes-and-dropped-follow-ups | Rollout order and the illustrative channel mix (email most, then bid lists, spreadsheets, portals), which the 40 requests loosely follow (Dec 10 2026) |
| https://www.instalily.ai/blog/instalily-launches-the-small-data-center-extending-autonomous-ai-to-the-physical-economy | Large model for hard reasoning, small model for routine work (May 28 2026) |
| https://toronto26.instalily.ai | "fixes that survive tests you have not seen", the reason for a held-out set |

## Made up (mock)

| File | What | How |
|-|-|-|
| `catalog.json` | Kestrel Industrial Supply's 114 parts: list price, cost, stocked or special order, lead time, discontinued parts and their replacements. Makers "Ardent Controls", "Teslow Electric", "Kestrel" | `scripts/gen-catalog.ts`, deterministic |
| `stock.json` | On-hand stock at three branches (HAM, KIT, OSH) | Same script, seeded; brass M20 glands set thin on purpose |
| `accounts.json` | 8 customer accounts with contract discounts by product family; one opened this month. Domains use the reserved `.example` suffix | Same script |
| `xref.json` | Cross-references from two made-up competitor brands, "Brackmoor" and "Quellen", including approved substitutes and one part that maps to two substitutes | Same script |
| `requests.json` | 40 inbound requests from November 2026 (28 tuning, 12 held-out) across email, bid lists, spreadsheets and web forms | Written by hand before any model run |
| `answer_key.json` | For each request: the lines a careful reader should extract, the right part and quantity, and the lane it was designed to land in | Written by hand before any model run; SHA-256 logged in `run_log.json` and committed before the first run. One later edit, logged with both hashes: T04's free-text reason |
| `traps.json`, `traps_key.json` | 8 trap requests (X01 to X08) and their key: a correction later in an email, last month's quantity quoted as history, a per-line multiplier, reels with a length, a day-first date, boxes of 10 in a comment, a declined part number, "two dozen" | Written by hand on 2026-12-12 after the first runs and review round 1, then frozen (SHA-256 in `run_log.json`, own commit) before any model saw them. Not a blind set: they target misreads I expected |
| `planted.json` | One planted misread: T20's real small-model reading with line 3 changed from 2 boxes of 10 to 2 single aux blocks. The opening preview starts with this mock error. The saved reading and applied queue stay intact | Written by hand after the runs, because no real misread got past a gate |

## Real model output

| File | What |
|-|-|
| `extractions/*.json` | One file per request: the small model's raw output, time and token counts, schema check, and, when code escalated, the larger model's output with the reason. Small model: `gemma4:e4b-it-qat` (Gemma 4 E4B, QAT 4-bit) through Ollama 0.40 on a 6-core Intel mini PC, CPU only, temperature 0, JSON schema enforced. Larger model: `claude-sonnet-5-5` through the Claude Code CLI 2.1.346, no tools, same prompt and schema. Run 2026-12-12. |
| `run_log.json` | When the key was frozen (with hashes), each model run, and the prompt version it used |

## Computed by code

| File | What |
|-|-|
| `decisions.json` | Every request decided under the shipped rules from its saved extraction, with line resolution, prices, dates, gates, lane, audit lines and its score against the key (`scripts/build-decisions.ts`) |
| `headline.json` | Counts per set and lane, wrong quotes sent untouched, escalation counts (same script) |
| `findings.json` | Written after the runs: what each miss was and what code did about it. Every number in it comes from the files above |

The printer opens with the planted T20 misread. Lowering this demo’s margin floor from 18% to 15% clears the last of the six gates. The mock quote would go out without human review. Replay compares $964.08 against the original $1,216.80, finds the $252.72 shortfall and refuses Apply.

The rule replay on the page recomputes decisions in the browser from `extractions/*.json` with the same engine code. No model is called from the page.

## Request editor

`samples.json` contains the four line items in the illustrative inbound email on
[InstaLILY Win](https://www.instalily.ai/lily-for-sales/win) under “The awkward twenty percent”
(read 2026-12-14), plus three mock prompts for this catalog. Win shows its buyer with an account and its quote sent untouched. Choose “Try Win’s email” to run those four lines through the same six gate lights. The mock buyer initially has no account. Switching to a returning buyer keeps the $1,168 mock price and clears the new customer gate. A person still checks the description matches. All four new mechanical SKUs, inventory and prices are illustrative. The Win email is outside the scored requests. This demo never sends it to Win.
