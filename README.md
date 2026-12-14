# Sent or Held

A one-page quote desk for a made-up industrial distributor. A small model reads each inbound
request into typed lines. Plain code matches every line to a part, prices it, checks branch stock
against the required-by date, applies six gates, and puts the request in one of three lanes: sent
untouched, sent after review, or held with the reason. A rule panel replays every request in the
browser when you propose a rule change. The change reaches the queue only through Apply, which is
refused while it would send a quote the answer key says is wrong.

The first screen is the board: all 48 requests land in their lanes on load, and the margin floor and
order cap sliders beside it replay every request as you drag. Below it you can paste a request of
your own, pick a sender, and watch it read, matched, priced, gated and placed on the board.

The six gates and the approval panel's shape come from InstaLILY's public Win and Control pages.
The distributor, parts, prices, accounts and requests are made up. This is not InstaLILY's product,
models or data, and InstaLILY did not ask for it.

Built by Abdallah Safi (github.com/PohTeyToe). Live at https://instalily-demo.vercel.app.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine tests, answer-key consistency, the no-wrong-quote invariant
npm run build      # runs the tests, then type-checks and builds to dist/
npm run preview    # serve dist/
```

No keys, no backend. Everything the page shows is in `data/`.

Rebuilding the data (only needed to re-run the models):

```bash
node scripts/gen-catalog.ts          # made-up catalog, stock, accounts, cross-references
node scripts/check-key.ts tuning     # the answer key's own lines land where designed
OLLAMA_URL=http://localhost:11434 node scripts/run-models.ts tuning   # or held_out, traps; needs Ollama + gemma4:e4b-it-qat and the claude CLI
node scripts/build-decisions.ts      # decisions.json and headline.json from saved extractions
```

## How it decides

- **The model only reads.** The prompt asks for the part number or description exactly as written,
  the quantity and unit as written, a required-by date, any claimed authorization, and any other ask.
  Output must pass a versioned schema (`quote-request/1`, `src/engine/schema.ts`).
- **Code does the rest** (`src/engine/decide.ts`): our part number, then a competitor
  cross-reference, then a description match that must fit exactly one item. A reference that is not
  in the request text is dropped, so a model that "fixes" a typo cannot slip a guess through. Boxes
  and reels need a stated count. Contract price, then volume tier, then list. Ready date from home
  branch stock, a transfer, or the vendor lead time. The reader's required-by date must match a
  date code reads in the text (`src/engine/dates.ts`); if it does not, a person decides.
- **Lanes.** Held if any of the six gates fires or something cannot be resolved. Sent after review if a
  line matched by description or substitute, a unit was converted, or the customer asked for
  something the engine does not price. Otherwise sent untouched.
- **Small model first.** Code escalates to the larger model only when the small model's output
  fails the schema or leaves a line unresolved.

## Your own request

The paste box uses `src/engine/reader.ts`, a plain parser, not a model. It fills the same
`quote-request/1` contract the models filled, then the same engine and gates decide it under the rules
on the board. Nothing you paste leaves the browser.

It was written on 2026-12-13 against the 48 saved requests, so its results on them are no test of
reading new text. Its first version put all but one in the designed lane and still sent two wrong
quotes untouched: a table row number read as the quantity (T14) and a pack size in a comment (X06).
`tests/reader.test.ts` caught both. Two Codex review rounds then found more than twenty pasted texts
that went out untouched with a wrong quote: a thousands comma, a correction later in the text, a
multiplier, a price written in the text, an unknown part beside a known one, a quantity in a table's
notes column, and others. A coverage rule (every number and part-shaped token must be accounted for)
closed the first round and the second round found its exemptions. So the reader no longer earns the
untouched lane at all: pattern code can't vouch for free text, so its best lane is After review and a
person checks every quote it reads. The coverage rule stays, and anything it can't account for (shown
with a wavy underline) holds the request. The final hiring-manager read pasted "6 prox sensors and 25
glands. actually scratch the prox" and the reader priced the prox. Now any request that changes itself
("scratch", "make that", "instead") or names a day it can't pin ("next tues") holds too.
`tests/reader.test.ts` checks that none of the 48 comes back untouched and every request the key holds
is held.

Apply's wrong-quote check covers the 48, which have an answer key. Your request has none, so it is
on the board but outside that check; its tile says so.

## Real and mock

See `data/SOURCES.md` for every source URL, retrieval date, and which files are collected, made up,
model output or computed.

- Real: InstaLILY's published gate list and wording (quoted, linked), the model outputs in
  `data/extractions/`, and the code.
- Made up (`mock: true`): Kestrel Industrial Supply, its parts, stock, accounts, the competitor
  brands Brackmoor and Quellen, and all 48 requests. No real brand or part number appears.
- Written before any run: the first 40 requests and their answer key. The key's SHA-256 is in
  `data/run_log.json` and the first commit holds both files. The 8 traps and their key came later
  and have their own hash and commit.
- Planted (`data/planted.json`, off by default): one wrong reading of T20, labelled on the page.

## Results (runs 2026-12-12)

| Set | Requests | Lines resolved right | Lane as designed | Lane and gates as designed | Wrong, sent untouched |
| --- | --- | --- | --- | --- | --- |
| Tuning | 28 | 81/81 | 27/28 | 26/28 | 0 |
| Held-out | 12 | 30/33 | 12/12 | 11/12 | 0 |
| Traps | 8 | 11/11 | 8/8 | 8/8 | 0 |

The small model (`gemma4:e4b-it-qat`) handled 42 of 48 alone. Code escalated 6 of the first 40 to
Claude Sonnet 5.5 and none of the traps. Escalation changed the lane on one (H05: the larger model
read "1000 ft reels"). The three held-out line misses have three causes, all on the page:

- H02 line 1: the larger model wrote "16 point digital input modules, your Ardent rack", which is not
  in the request, so the grounding check dropped it.
- H02 line 2: "bus couplers" is in the request, but the description matcher has no plural handling.
- H09 line 2: both models shortened "reflectors to go with them, 80mm" to "reflectors, 80mm", which
  is not in the request, so the grounding check dropped it.

All three stay held, so nothing wrong goes out. None is patched: changing code after seeing the
held-out output would turn it into a tuning set.

The 8 traps were written after the first runs and the first review, aimed at misreads I expected (a
correction later in an email, last month's quantity quoted as history, a per-line multiplier, reels
with a length, a day-first date, boxes of 10 in a comment, a declined part number, "two dozen").
They were frozen in their own commit before the model saw them and run once. The small model read
all 8 right. They are not a blind set.

## Changed after seeing outputs

The page lists these in one place ("Changed after seeing outputs", under How it was checked):

- From tuning, before the held-out run: a reader's date is dropped when the request names no date
  (T10), and an under-specified description lists its candidates (T21).
- Review round 1: code reads dates in the text itself; a reader's date that does not match is held,
  and a written date the reader skipped sends the quote for review. No lane on the 40 changed.
- Review round 1: the wrong-quote check compares unit prices, line totals and the order total
  against a second price-list implementation. Nothing new found.
- Rebuild 2026-12-13: the wrong-quote check also fails an untouched quote when the key says the
  request makes a price or approval claim or another ask. The saved runs still send 0 wrong.
- Review round 1: the scoring splits lane from lane-and-gates, and T04's free-text reason in the key
  was corrected (both hashes in `data/run_log.json`).

## Cut from the brief

- **No real red case.** No model misread in any run got past a gate, the traps included, so no
  rule change produces a wrong untouched quote on real output. The page has a "plant a misread"
  switch that swaps one line of T20's real reading for a wrong one, labelled on screen as not model
  output, to show Apply being refused. `tests/invariant.test.ts` checks both: zero wrong at the
  shipped rules, and exactly T20 wrong at a 15% floor with the plant.
- **CI is light.** `.github/workflows/ci.yml` runs `npm run build` (tests first) on each push; the
  first run passed on 2026-12-12. It checks saved model output only and never calls a model.
- **Browser check is not a committed test.** The desktop and 390px click-through was done with
  `playwright-cli`, not as a Playwright spec in the repo.
- **The paste box is pattern code.** It reads part numbers, quantities, units, dates, discounts and
  asks in the shapes the 48 use. It can misread wording it has not seen, which is why nothing it
  reads goes out untouched.
- **Not built:** scans and handwriting, ERP writeback, chasing quiet quotes, built-to-spec
  estimates, and mining standing rules from quote history.
- **Timing is rough.** The small model ran on a shared 6-core mini PC with no GPU. T01 to T21 times
  are wall-clock and include waiting in line behind other jobs.
- **Prompt not tuned.** Version `p1` ran on all 48.

## Layout

```
src/engine/   decision engine, schema, prompt, scoring, pipeline, plain reader (shared by page, tests, scripts)
src/          React page
scripts/      data generation, model runs, decision build
tests/        Vitest: engine, answer key, invariant
data/         everything the page shows
```
