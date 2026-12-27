# Algfolded

A trainer for blindfolded (BLD) speedcubing algorithms: Vue 3 + Pinia, Vite,
Bootstrap 5, vue-i18n (en/de/fr/it), vitest. `npm run dev`, `npm test`,
`npm run typecheck`, `npm run build`.

## What makes it different

Most trainers time you. Algfolded **watches the cube**: with a Bluetooth smart
cube connected it tracks a virtual cube move by move, so it knows what you
actually did — not just how long you took. That is where the interesting
features live, and where new ones should come from:

- the case is armed by putting the *virtual* cube into the case's scrambled
  state, so success is "your moves brought it back to solved". Detection is
  relative, so the physical cube can be in any state and nothing has to be
  re-scrambled between cases;
- the executed move sequence is matched against the case's algorithm
  collection, so the app records *which* alg you used and learns your
  preferred one — an unlisted solution is saved as your own alg;
- gestures that are net-identity and therefore can never appear inside a real
  algorithm double as controls: D4/U4 re-arms the current case, L4 reveals its
  algorithm;
- a wrong execution is detectable (the cube standing still in a state the case
  cannot reach), so a mistake can be surfaced without asking the user.

Prefer features that are only possible because the cube is connected.

## Architecture map

### Algsets: the data

`src/algsets/` — one module per set (`commutators.ts`, `ltct.ts`, `parities.ts`,
…), all listed in `registry.ts` (`ALGSETS`). Adding a set is a data file plus a
descriptor; the `Algset` interface lives in `types.ts`.

A set's `load()` returns raw JSON (`src/assets/*.json`); `derive(raw, deps)`
turns it into `AlgCase[]` (`{id, path, algs, scrambles}`). Derivation depends on
settings — notably the buffer order — so cases are a **computed**, not a
one-time transform. `caseLabel()` / `caseSecondary()` render a case through the
user's letter scheme.

`AlgsetStore` (`src/stores/AlgsetStore.ts`) owns the active set, its loaded
cases, `byId`, the hierarchy `tree`, and case labels. It is the only place the
rest of the app reads case data from.

### Static algorithm pages

`src/seo/` builds one HTML page per algset and language at build time (via
`scripts/vite-plugin-seo-pages.mjs`), because the app is one address on hash
routes and search engines have nothing else to index. A new algset also needs a
slug in `paths.ts` and texts in `content.ts` (not in the i18n files, which ship
with the app); published slugs do not change. `/?algset=<id>` opens a set.

### Stores: who owns what

| Store | Owns |
| --- | --- |
| `AlgsetStore` | the active set, its cases, the hierarchy, case labels |
| `SelectedStore` | which cases the user selected |
| `SessionStore` | the run: case picking, the timer state machine, stats, SRS |
| `FlowStore` | a flow run: a queue of cases with the next four in view, its own timing, the history of finished runs, and the bucket of cases that keep going wrong |
| `BluetoothCubeStore` | **the** smart cube connection, the virtual cube, gestures |
| `SolveSyncStore` | the cloud queue for solves |
| `MistakeStore` | naming a wrong execution for the case on screen (`helpers/mistake_diagnosis.ts`) and the per-algset tally of confusions under `algfolded_confusions` |
| `SettingsStore` | all user settings, one flat persisted object |
| `LetterSchemeStore`, `PresetStore`, `NotesStore`, `CustomAlgsStore`, `PreferredAlgStore`, `AuthStore`, `ThemeStore`, `DisplayStore` | as named |

Everything persisted goes through `src/helpers/namespaced_storage.ts`, which
never throws: a corrupt or blocked `localStorage` must not stop the app from
booting. Most run data is namespaced per algset (`<key>:<algsetId>`), so sets
keep separate sessions and histories. `storage_resilience.test.ts` pins this
down — extend it whenever a persisted shape changes.

Flow keeps two things of its own, both per algset and both belonging to the
store that produces them: the run history under `algfolded_flow_runs` (capped,
oldest first) so runs can be compared with each other, and the trouble tally
under `algfolded_flow_trouble`, which is the bucket of cases that keep going
wrong. The run history is also mirrored to the account (`api/flow-runs.ts`,
push on finish and merge on login) — an Ao5 and a personal best describe the
user, not the browser. localStorage stays the first write: a run must survive
being logged out and being offline. A run is identified by when it finished, so
every upload is idempotent. Neither is a second statistics store — one holds whole runs and the
other holds "wrong execution", concepts the solve-level stores do not have.
Per-solve history still goes through `recordSolve` and nowhere else.

### Picking the next case

`SessionStore.chooseKey()` / `commitCase()` are the single case picker: SRS
weighting (`src/helpers/srs.js`: per-case EMA, `caseWeight`,
`weightedRandomPick`), a recency cooldown, the zero-count-first rule, and the
recap mode. Anything that needs a case asks them; do not write a second picker.
A case is weighted by its times only from `MIN_SOLVES_WEIGHTED` solves on;
before that it counts as unseen. `{uniform: true}` skips the weighting: flow is plain
random, and slow or wrong cases are drilled from its bucket instead. Flow passes the cases already in the run as `avoid`, so a run
brings every selected case once before any comes again (`FlowStore.fillQueue`).

### Recording a solve

`SessionStore.recordSolve()` is the single place a completed case is booked: the
local `store.stats` entry, the recap count, `SolveSyncStore.enqueue()`, clearing
the "didn't know" flag, and the EMA update. `stopTimer()` calls it and then
drives the timer state machine; flow calls it and does its own advancing.

`api/solves.ts` persists to the account database. It **normalises `source` to
exactly `"smartcube"` or `"timer"`** — anything else is silently coerced, so do
not invent new values. If a mode needs to be distinguishable, mark it in the
local `store.stats` entry instead.

## Conventions a change has to respect

- **New modes become visible through the mode selector**, not through a hidden
  settings toggle. The selector lives in `SelectSideCard.vue`; the chosen mode
  is `SessionStore.store.mode` (`'practice' | 'recap' | 'flow'`), persisted with
  the run.
- **A summary answers questions, it does not dump data.** Practice is
  repetition, so the flow summary leads with how fast and how clean this run
  was, then how it sits against the runs before it, and turns the per-case
  findings into one actionable thing — the bucket. Tables that have to be read
  row by row live behind `Details`.
- **Charts: one measure per plot, never two y-scales.** Line for a trend, bars
  from a baseline for magnitude, emphasis (one accent, the rest recessive)
  instead of a categorical palette when one point is the story. Colour that
  carries meaning is named in text too.
- **Do not render a control that has no effect** in the current mode or without
  a connected cube. The "timed" checkbox is hidden in flow because flow does not
  use the timer; the summary omits TPS and the per-case tables when there was no
  cube to measure them.
- **Diagnosing tracking problems:** `cubelog` anywhere in the URL switches on
  a cube log (`cube_log.ts`, fed by `BluetoothCubeStore`, a small bar to
  download or stop it). It records every turn the library handed over (live,
  recovered from history, or guessed), every state a btcube-web cube reported
  checked against the turns received, and every arm, re-arm and solve. Ask a
  user for that file before guessing at a cube-specific bug.
  One QiYi quirk is known from such a log: a packet names a turn while the
  state it carries says nothing moved, and btcube-web guesses the turn back.
  The store then also follows the case as if that face had turned
  (`taken_back_turn.ts`) and counts it solved when either cube is.
- **The smart cube connection has exactly one owner**, `BluetoothCubeStore`.
  Views subscribe to its `phase`, `resetSignal`, `hintSignal` and
  `tooFarFromSolved`; they never open a connection or restructure its lifecycle.
- **Keep detection and timing logic pure.** `src/helpers/` holds the modules
  with no store or DOM dependency (`srs.js`, `alg_match.js`, `scramble_utils.js`,
  `flow_timing.ts`, `spin_gesture.ts`, `cancellation.ts`, `cube_log.ts`,
  `taken_back_turn.ts`, `mistake_diagnosis.ts`, `cube_tracker.ts`), and
  they are tested directly.
- **Tracking lives in `helpers/cube_tracker.ts`**: phases, scramble matching,
  gestures, the far check (on an injected clock), cancellations and taken-back
  turns. `BluetoothCubeStore` is the adapter around it (connection, battery,
  liveness, mapping tracker events onto its refs). Cube logs in
  `src/test/fixtures/cubelogs/` are replayed through the tracker and compared
  with a snapshot (`src/test/cubelog_replay.test.ts`); a new log becomes a
  regression test by dropping it there and running
  `npx vitest run -u src/test/cubelog_replay.test.ts`.
- **Four languages.** Every user-visible string needs a key in
  `src/assets/i18n/{en,de,fr,it}.json`. There is no fallback worth shipping.
- **Existing users see no change until they ask for one.** New behaviour goes
  behind a mode or a setting with a conservative default, and persisted data
  from an older version has to keep loading (see the `recapMode` → `mode`
  migration in `SessionStore.loadStore`).
- Run `npm run typecheck` and `npm test` before calling a change done. CI
  (`.github/workflows/ci.yml`) runs typecheck, tests and build on every PR. JS files
  are not type-checked yet (`checkJs: false`); new files should be `.ts` or
  carry JSDoc types where other `.ts` code consumes them.
