# Sent or Held

A one-page quote desk for a made-up industrial distributor. A small model reads each inbound
request into typed lines. Plain code matches every line to a part, prices it, checks branch stock
against the required-by date, applies six gates, and puts the request in one of three lanes: sent
untouched, sent after review, or held with the reason. A rule panel replays all 40 requests in the
browser when a rule moves, and refuses any change that would send a wrong quote untouched.

The six gates and the approval panel's shape come from InstaLILY's public Win and Control pages.
The distributor, parts, prices, accounts and requests are made up. This is not InstaLILY's product,
models or data, and InstaLILY did not ask for it.

Built by Abdallah Safi (github.com/PohTeyToe).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine tests, answer-key consistency, the no-wrong-quote invariant
npm run build      # type-check and build to dist/
npm run preview    # serve dist/
```

No keys, no backend. Everything the page shows is in `data/`.

Rebuilding the data (only needed to re-run the models):

```bash
node scripts/gen-catalog.ts          # made-up catalog, stock, accounts, cross-references
node scripts/check-key.ts tuning     # the answer key's own lines land where designed
OLLAMA_URL=http://localhost:11434 node scripts/run-models.ts tuning   # needs Ollama + gemma4:e4b-it-qat and the claude CLI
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
  branch stock, a transfer, or the vendor lead time.
- **Lanes.** Held if any of the six gates fires or a line cannot be resolved. Sent after review if a
  line matched by description or substitute, a unit was converted, or the customer asked for
  something the engine does not price. Otherwise sent untouched.
- **Small model first.** Code escalates to the larger model only when the small model's output
  fails the schema or leaves a line unresolved.

## Real and mock

See `data/SOURCES.md` for every source URL, retrieval date, and which files are collected, made up,
model output or computed.

- Real: InstaLILY's published gate list and wording (quoted, linked), the model outputs in
  `data/extractions/`, and the code.
- Made up (`mock: true`): Kestrel Industrial Supply, its parts, stock, accounts, the competitor
  brands Brackmoor and Quellen, and all 40 requests. No real brand or part number appears.
- Written before any run: the requests and the answer key. The key's SHA-256 is in
  `data/run_log.json` and the first commit holds both files.

## Results (run 2026-12-12)

| Set | Requests | Lines resolved right | Lane as designed | Wrong, sent untouched |
| --- | --- | --- | --- | --- |
| Tuning | 28 | 81/81 | 26/28 | 0 |
| Held-out | 12 | 30/33 | 11/12 | 0 |

The small model (`gemma4:e4b-it-qat`) handled 34 of 40 alone. Code escalated 6 to Claude Sonnet
5.5, and escalation changed the lane on one (H05: the larger model read "1000 ft reels"). Every miss
is listed on the page with what code did about it. The two held-out line misses (H02 "bus couplers",
H09 "reflectors") come from the description matcher having no plural handling. They are left as
measured, since fixing them after seeing the held-out set would make it a tuning set.

## Cut from the brief

- **No real red case.** No model misread in this run got past a gate, so no rule move produces a
  wrong untouched quote on its own. The page has a "plant a misread" switch that swaps one line of
  T20's real reading for a wrong one, labelled on screen as not model output, to show the check
  blocking. `tests/invariant.test.ts` checks both: zero wrong at the shipped rules, and exactly T20
  wrong at a 15% floor with the plant.
- **CI never ran.** `.github/workflows/ci.yml` is in the repo but this repo has no remote yet.
  `npm test` and `npm run build` pass locally.
- **Browser check is not a committed test.** The desktop and 390px click-through was done by hand
  with `playwright-cli`, not as a Playwright spec in the repo.
- **Not built:** scans and handwriting, ERP writeback, chasing quiet quotes, built-to-spec
  estimates, and mining standing rules from quote history.
- **Timing is rough.** The small model ran on a shared 6-core mini PC with no GPU. T01 to T21 times
  are wall-clock and include waiting in line behind other jobs.
- **Prompt not tuned.** Version `p1` ran on all 40. Two engine changes came out of tuning (the date
  guard and listing candidates for an under-specified description); both are in the run log.

## Layout

```
src/engine/   decision engine, schema, prompt, scoring, pipeline (shared by page, tests, scripts)
src/          React page
scripts/      data generation, model runs, decision build
tests/        Vitest: engine, answer key, invariant
data/         everything the page shows
```
