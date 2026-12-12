# Review log

## Round 1 (2026-12-12)

Two reviewers: one read the code and data, one clicked the page at 1280 and 390 px. Every finding
below was fixed. None was dismissed.

### Code and data

- **C1, the date guard deleted real deadlines.** Repro: H05 plus "Need before 23 Nov 2026" gave no
  required date, ready Nov 24, sent untouched. Fixed: `src/engine/dates.ts` reads ISO, month-day,
  day-month, numeric, weekday, "tomorrow" and "today" dates from the text. A reader's date that
  matches is kept. One that does not match is held for a person. A date the text never mentions is
  still dropped (T10). A written date the reader skipped sends the quote for review. Sizes like
  "1/2 NPT" are not dates, and "3/4" or "next Friday" count as unclear. Tests:
  `tests/review1.test.ts` (C1 block). I ran the reviewer's repro against the old engine; it still
  sent the quote untouched. On the 40 saved outputs the new check changed no lane.
- **C2, the safety check never compared prices.** Repro: T06's first unit price set to $0.01 still
  counted as right. Fixed: `whyWrongUntouched` in `src/engine/score.ts` checks unit price, line
  total and order total against a second price-list implementation that reads the catalog and
  account directly and never calls the engine. The page shows the reason on a red row. Tests: the C2
  block (the reviewer's repro and a broken total). The old check returned false on the repro.
- **C3, the build skipped the tests.** `npm run build` is now `vitest run && tsc -b && vite build`,
  and CI runs that build. Test: the C3 block.
- **C4, "Lane as designed" also required matching gates.** The table now shows both columns. Lane
  alone: 27/28 tuning, 12/12 held-out. Lane and gates: 26/28, 11/12.
- **C5, H02 and H09 were blamed on the wrong cause.** Rewritten from the audit lines in
  `data/findings.json`, the README and the page. H02 line 1 and H09 line 2 were dropped by the
  grounding check because the model's words are not in the request. H02 line 2 is the plural gap.
  H02 is held for unresolved lines; it never had a margin to test.
- **C6, "refuses any change" overstated it.** Now true in code. The panel edits a proposal. The
  queue uses the rules in effect, which change only through Apply, and Apply is disabled ("Refused")
  while the proposal sends a wrong quote untouched. Checked by clicking: a 15% floor with the
  planted misread shows Refused and leaves the queue on the shipped rules.
- **C7, T04's key text said 12 lines resolve.** Corrected to 13 priced, one unresolved, one priced
  line late. Only that free-text field changed. Both hashes are logged in `data/run_log.json`, and the
  page still shows the hash from before the first run.

### Page

- **O1.** Same as C5.
- **O2, a dead blog link.** Fixed the URL (missing "ai-"). Every external link returns 200, and the
  quoted line is on the fixed page.
- **O3, CI described as running.** The page and README say it has not run because the repo has not
  been pushed. The sentence comes from one constant (`CI_NOTE` in `src/Checks.tsx`) for the deploy
  step to update.
- **O4, "the other 12 are priced".** Now: 13 lines priced, one old competitor part it will not
  guess between, and a gland line that cannot make the date.
- **O5, the red state only appears with the planted misread.** I wrote 8 traps (X01 to X08) aimed at
  misreads I expected, froze them and their key in their own commit, and ran them once through the
  real pipeline. The small model read all 8 right and none escalated, so there is still no real red
  case. The planted misread stays, labelled. The traps are on the page as their own set, and the page
  says they are not blind.
- **O6, two columns showed the same numbers.** Merged into "Lines resolved right", with a note on
  why a separate reading column would repeat it here.
- **O7, a 40-card table on phones.** On narrow screens the model table shows the 6 escalated
  requests, with a button for all 48.
- **O8, no section nav on phones.** The nav is now a scrollable row under the top bar.
- **O9.** Same as C6.
- **O10, a script pointing at a missing file.** Removed.

### Numbers that moved

- Lane as designed: 26/28 to 27/28 (tuning) and 11/12 to 12/12 (held-out). The old numbers now
  sit in the "Lane and gates" column.
- Requests on the page: 40 to 48, with a new Traps row: 3 untouched, 5 held, 0 wrong.
- Small model alone: 34 to 42 of 48. Escalations stay at 6.

### Checks

`npm run build` runs 117 tests, then the type-check and the bundle. I clicked the changed paths at
1366 px and 390 px: propose, apply, refused, X05, checks, model table, phone nav. There were no
console errors and no sideways scroll at 390 px.
