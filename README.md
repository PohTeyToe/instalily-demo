# Sent or Held

An independent demo by Abdallah Safi. [Open the quote desk](https://instalily-demo.vercel.app) or read the [Win rules](https://www.instalily.ai/lily-for-sales/win) that inspired it.

## Try the desk

- **Watch Apply refuse a change.** In the opening replay, T20 misreads two boxes of ten blocks as two blocks. That drops the mock quote from $1,216.80 to $964.08. Lowering the margin floor from 18% to 15% turns all six gate lights green. The mock quote would go out without human review. The answer key catches the $252.72 shortfall and prevents Apply. The mistake is planted for this preview. The actual model reading and the applied queue stay intact.
- **Switch buyers.** The printer runs the four lines from [Win’s example](https://www.instalily.ai/lily-for-sales/win) through this demo’s catalog and six gates. Win shows its existing customer’s quote sent untouched. Here a new buyer triggers the new customer rule. A returning buyer gets the same $1,168 mock price, with a person checking description matches.
- **Replay the month.** Move the limit or minimum margin, change the new customer rule or choose how to handle substitutes. Open any lane or the changed quotes. Apply updates the queue for this page session. Reset returns to the original rules.
- **Type a request.** Choose Win’s email and click its receipt to edit the request, change a quantity or choose a new buyer. Expand “Explore 48 requests by gate” to inspect saved examples under the proposed rules.
- **Compare the readers.** Switch from Gemma alone to the saved Claude reading for H05. The reel size in the comment changes the decision. Inspect held-out misses H02 and H09 or explore any request in the original run.

## Run locally

Use Node 24 and npm, as in CI.

```sh
npm ci
npm test
npm run build
npm run preview
```

For development use `npm run dev`. The production build runs Vitest, checks TypeScript and bundles React with Vite into `dist/`. Vercel serves static assets. No service, account, API key or model download is needed.

## What is real

[Win](https://www.instalily.ai/lily-for-sales/win) lists the six quoting gates. [Control](https://www.instalily.ai/how-it-works/control) describes policy and routing. This project implements a small quoting workflow independently. It uses no private systems, employer models or customer data.

The recorded model calls in [data/extractions](data/extractions) are real. Gemma read every saved request. The offline runner calls Claude only for a schema failure or an unresolved line. Both use the same [prompt](src/engine/prompt.ts) and the versioned [reading contract](src/engine/schema.ts). The browser never calls either model.

[TypeScript](src/engine/decide.ts) verifies written references, matches catalog items, applies contracts or volume pricing, and checks branch stock and delivery dates. Quoting policy covers margin, new accounts, special orders, order value, authorization and timing. The engine also holds unresolved items. Each request has its source, priced lines, original key, recorded reading and decision log.

The [replay](src/engine/pipeline.ts) reuses these decisions' inputs. Its [automatic-send check](src/engine/score.ts) compares requested references, catalog parts and quantities to the key. A separate price calculation checks unit prices, extensions and totals. It also checks the required date, the latest line date, and whether the key records an approval claim or extra ask. A held or reviewed quote is outside this check.

## What is mock

Kestrel Industrial Supply, the accounts, products, prices, inventory, cross-references and 48 saved requests are fictional. “Sent” is a routing decision. Nothing is emailed or posted to an ERP. The four mechanical descriptions and quantities come from Win. Their catalog numbers, costs, prices and inventory are invented. The other editor samples are invented. [Data sources](data/SOURCES.md) describes each file.

Typed text stays in the browser. A [local reader](src/engine/reader.ts) uses a [closed grammar](src/engine/grammar.ts). Give one positive whole count and one part number or unique catalog description per item. Examples include `24 6203-2RS bearings`, `TE-CT-AUX11 qty 2 boxes of 10` and `2 reels of 1000 m KS-CBL-04C18-S`. The editor recognizes short greetings, polite questions, dates and sign-offs such as “Regards, Sam”. It accepts one capitalized name from a [short list](src/engine/courtesy.ts) with an optional initial, or a greeting such as “Hi team”. An unrecognized name holds the quote. A vague delivery window goes to a person for confirmation. The four part buttons replace a preset or append a line to your own text. Each line naming a product starts a new item, even when the count is missing. Any leftover word or punctuation, invalid date, unsupported unit or uncertain count holds the **whole request** before pricing or stock allocation. A list number is never a quantity. Free-form notes and signatures can require clarification.

A size such as `6203-2RS` or `A48` can identify a unique catalog entry, including in phrases such as `SKF 6203-2RS` and `Gates A48 V-belts`. These are examples of buyer wording. The displayed identifier and price refer only to the mock part. The desk makes no claim about brand availability or interchangeability. A nearby size is only a suggestion. An unknown item or a choice between parts keeps the entire request unpriced.

The same catalog and gates decide all quotes. The desk converts metres to feet after totaling reel lengths, rounding up to the next whole foot. Unverified quantities and incompatible measures stay unpriced. Even a clean reading needs a person. The editor has no answer key and never enters the scored batch.

## Reproduce the results

```sh
npm run decide
npm test
```

The first command rebuilds decisions and scores from saved reads without running models. The tests pin the complete recorded run and compare it with checked-in decisions. The [grammar property](tests/grammar.test.ts) exercises all 114 catalog items by number and description. It checks prices independently, inserts unknown words, units and containers, and changes counts and pack sizes. The original 178,850 cases and 2,394 mixed-measure cases run alongside whole-request checks. These insert cancellations, alternatives, list markers and uncertainty into valid orders, including later sentences. The [email cases](tests/emails.json) pin the expected mock parts and totals or hold reasons for greetings, signatures, brands and incomplete requests. The [80 buyer examples](tests/buyers.json) pair the original 60 requests and 20 more emails with expected item prices or a reason for holding the order.

The 28 tuning and 12 held-out requests and their key predate the first run. The 8 targeted traps came later and are scored separately. See the [run log](data/run_log.json) for hashes and timing and [findings](data/findings.json) for the original review notes. Early Gemma times include queueing on a shared CPU. The held-out misses remain visible. Changes to the replay checks did not change the recorded scores or lanes.

For a fresh offline experiment, [the model runner](scripts/run-models.ts) needs Ollama with the recorded Gemma model and the Claude CLI. Replaying or building the demo never requires that step.
