# Sent or Held

An independent demo by Abdallah Safi. [Open the quote desk](https://instalily-demo.vercel.app) or read the [Win rules](https://www.instalily.ai/lily-for-sales/win) that inspired it.

## Try the desk

- **Raise the limit.** The printer starts with a $29,304 pump station quote against a $25,000 cap. Raising the cap to $30,000 clears the price gate. A reviewer still has to handle the buyer's project reference and delivery instructions. Open the paper to inspect the email and the calculation.
- **Replay the month.** Move the limit or minimum margin, change the new customer rule or choose how to handle substitutes. Open any lane or the changed quotes. Apply updates the queue for this page session. Reset returns to the original rules.
- **Plant a misread.** The preview counts two boxes of ten auxiliary blocks as two individual parts and lowers the margin floor if necessary. The resulting quote is $252.72 short. The key blocks Apply while it would leave automatically. This is a deliberate test, never an observed model error. Only rules can be applied.
- **Type a request.** The four lines from Win's public email illustrate the limits of this catalog. Try the cable tab, change a quantity or choose a new buyer. The six gate buttons open saved examples under the proposed rules.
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

Kestrel Industrial Supply, the accounts, products, prices, inventory, cross-references and 48 saved requests are fictional. “Sent” is a routing decision. Nothing is emailed or posted to an ERP. Win's public example uses mechanical parts outside the mock electrical catalog. The other editor samples are invented. [Data sources](data/SOURCES.md) describes each file.

Typed text stays in the browser. A [pattern reader](src/engine/reader.ts) passes it to the same pricing and gate logic under the preview rules. It can miss free-form wording. Even a clean reading needs a person. The editor has no answer key and never enters the scored batch.

## Reproduce the results

```sh
npm run decide
npm test
```

The first command rebuilds decisions and scores from saved reads without running models. The tests compare that output with the checked-in decisions, exercise the quote desk, and cover the reader, rules and refusal behavior.

The 28 tuning and 12 held-out requests and their key predate the first run. The 8 targeted traps came later and are scored separately. See the [run log](data/run_log.json) for hashes and timing and [findings](data/findings.json) for the original review notes. Early Gemma times include queueing on a shared CPU. The held-out misses remain visible. Changes to the replay checks did not change the recorded scores or lanes.

For a fresh offline experiment, [the model runner](scripts/run-models.ts) needs Ollama with the recorded Gemma model and the Claude CLI. Replaying or building the demo never requires that step.
