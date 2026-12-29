# AI Reliability Architecture Implementation Plan

Reviewed 2026-12-29 at commit `934f04c` (the app code).

## Status

Updated 2026-12-29. The findings below describe the code **before** these fixes.

| Task | Status |
|---|---|
| 1 Open the page in CI | Done: `test/browser/page.js`. Passes in Edge locally and in Chrome on GitHub |
| 2 Count each result once | Done: `src/ladder.js`. A game's first result counts |
| 3 Validate saved settings | Done: `src/saved.js` |
| 4 No endless retries | Done: `src/reader.js` |
| 5 Recover the AI's turn | Done: one silent retry, then **Try again** |
| 6 Engine time limit, pool tests | Done |
| 7 No grades from unfinished reads | Done: shallower reads are tried first, then the position is marked as unread |
| 8 Saved games: version, keep damaged | Done |
| 9 Error log | Done: `src/log.js`, **Copy problem report** |
| 10 Ambiguous PDN jumps | Done, with a 1 MB limit |
| 11 Say when a move wasn't checked | Done |
| 12 Require the check on `main` | Done: the "Protect main" ruleset. Changes need a pull request with a passing `build` check. No approval is needed |
| 13 Split `app.js` | Done as planned. Drawing and controls stay there |
| 14 Content Security Policy | Done. **To do by hand:** try it in Firefox and Safari |
| 15 Engine checksums | Done: `tools/engine.sha256`, outside `vendor/`. The build records the `emcc` version, but doesn't require one: the version used for the current files isn't known |
| 16 Two tabs | Done: both add to the coach's memory, and the player is warned about the game |
| 17 Old version gone | Done with a message to reload |
| 18 Small tooling fixes | Done |

**How sure each finding is**

- **[Reproduced]**: seen happening, in a throwaway copy of the repository or in headless Edge.
- **[Read]**: follows from the code, but not triggered.

**What the general checklist means here.** This is a static browser game in plain JavaScript. It has no server, accounts, Python, npm packages or AI provider. The "provider" is Marcher Engine, WebAssembly in web workers. So the goals carry over, but many of the usual tools don't:

| Usual advice | Here |
|---|---|
| Pydantic, JSON Schema | Small hand-written validators, as `training.js` already has |
| pytest | `node --test`, already in use |
| ruff, mypy, bandit, pip-audit | No Python, no packages to audit. `node --check` and a page test catch more |
| Provider retries, backoff, circuit breaker | Engine worker timeout, one retry, then a clear message. `EnginePool` has most of this |
| Request ids, metrics, tracing | A short error log kept in the page. The README promises nothing is sent anywhere |
| Prompt injection, secrets | Neither exists in the app |

## Reliability Findings

### 1. Architecture and module boundaries

Good overall. 20 modules, no circular imports, and the rules, engine access and coach have no DOM. Dependencies such as time, randomness and storage are passed in, which makes them testable.

- `app.js` (512 lines, about 30 KB) is the weak spot. It holds state, saving, engine scheduling, the AI's turn, level changes and drawing. The faults in tasks 2 to 5 are all there, and no test runs it.
- `board.js` and `turn.js` are strong: pure, and the reducer ignores events that don't fit the stage.

### 2. Contracts and validation

| Boundary | State |
|---|---|
| Coach's memory (`training.js`) | Validated row by row, and tested |
| Settings (`app.js` `restore`) | Checked by `typeof` only. `null` passes for `folds` and stops the page from starting [Reproduced] |
| Saved game (`Game.load`) | A bad game is replaced, and a bad move cuts it short, both silently [Reproduced] |
| Imported PDN (`Game.fromPdn`) | Illegal moves are refused with a clear message. An ambiguous jump is guessed (task 10) |
| Engine results (`engine-core.js`) | Not checked. An unfinished read is treated as a full one [Reproduced] |

### 3. Error handling

`EnginePool` restarts a failed worker, retries its search once, and reports when all workers are gone. Beyond that, errors are mostly swallowed: `schedule` and `aiTurn` use `.catch(() => null)`, so a bug, a cancelled read and a failed engine look the same. Nothing listens for uncaught errors.

### 4. Testing

38 tests pass, using the real engine. Some are unusually good, such as playing through a game to check that nothing gives away the best move.

The coverage report says 92.7% of lines, but it leaves out files no test loads: `app.js`, `view.js`, `graph.js`, `announce.js`, `sound.js`, `engine-client.js`, `engine-worker.js` and `zzfx.js`. There is no end-to-end test. A comment in `app.js` mentions "the browser tests", but none are in the repository.

### 5. Resilience

| Failure | Today |
|---|---|
| Worker crashes | Restarted, search retried once |
| Worker never answers | Waits forever [Reproduced] |
| One AI search fails | "Tin is thinking…" stays, with no retry [Reproduced] |
| The analysis code throws | The page freezes [Reproduced] |
| Storage blocked or full | Handled well, and the player is told |
| Slow device | A move not checked within 15 seconds is played unchecked, without saying so [Read] |

### 6. CI and release gates

Every push and pull request is tested and built, deployment needs that job to pass, and actions are pinned to commits. Two gaps:

- A syntax error in `app.js`, or a missing export in `view.js`, passes both `npm test` and the build [Reproduced]. It would be published.
- `main` isn't protected, so a change can land without a pull request or a passing check. The deploy would still wait for the tests.

### 7. Observability

The player sees a message when the engine can't start. Nothing else is recorded, so a bug report can only say "it froze".

### 8. Security

Low exposure: static files, no accounts, nothing sent. In line with the spirit of OWASP ASVS:

- Imported text reaches the page through `textContent`, so an error message quoting a file can't inject HTML.
- The local server listens on 127.0.0.1 only and refuses paths outside its folder. A malformed address (`/%`) crashes it [Reproduced]. It is only a development tool.
- There is no Content Security Policy, and imported files have no size limit.
- The engine is built from a pinned commit, but nothing checks that the files in `vendor/` are the ones that were built.

## Stability Risks

Most serious first.

1. **Broken page code can ship.** The gate never loads the page. [Reproduced]
2. **Levels climb by themselves.** After a finished game, stepping back and forward counts the result again. One win went from level index 2 to 6 in four counts. Losses count down the same way. This affects ordinary use, because reviewing a game is encouraged. [Reproduced]
3. **One bad saved setting stops the game for good.** With `folds: null` saved, no pieces are drawn, and reloading doesn't help. It needs damaged storage, so it's rare, but the player can't get out of it. [Reproduced]
4. **A bug in the analysis freezes the tab.** `schedule` retries at once, forever, and the error is swallowed. [Reproduced]
5. **The AI can stop playing.** One failed search leaves it "thinking" until the player does something. [Reproduced]
6. **A stuck worker is never noticed.** Its search, and whatever waits for it, never ends. [Reproduced]
7. **The coach can be wrong on a slow device.** If the first round runs out of time, moves read to different depths are still graded. That breaks the rule "call a move wrong only when a full read proves it". [Reproduced with a fake engine; not seen on a real device]
8. **A damaged saved game disappears silently**, and is overwritten at once. [Reproduced]
9. **Two open tabs overwrite each other's** game and coach's memory. [Read]
10. **A tab left open across a release** may fail to restart a worker, because the old version's folder is gone. [Read]

## Missing Infrastructure

- **Testing:** a test that opens the page; tests for `EnginePool`, saving and restoring, and the level rules.
- **Validation:** settings, saved games and engine results.
- **Failure handling:** a worker timeout, a limit on retries, and a way to tell failures apart.
- **Logging:** a record of recent errors that a player can copy.
- **Release:** a required check on `main`, a written rollback, and engine file checksums.

## Implementation Roadmap

Do them in order. Task 1 makes the rest safe to change. Write a failing test before each fix.

### P0 – Critical Reliability Work

#### Task 1: Open the page in CI
**Problem:** Syntax errors and missing exports in page code pass every check and would be published.
**Recommendation:** Check the syntax of every script, then play in a real browser before deploying.
**Suggested Implementation:**
- Add `node --check` for each file in `src/` and `tools/` to a test. It's instant, but catches syntax errors only.
- Add `test/browser/page.js`: serve `dist/` with `tools/serve.js`, start headless Chrome, and drive it over the DevTools protocol with Node's built-in `WebSocket`. No package is needed. This review used the same approach with Edge.
- Check that no error is thrown, the pieces are drawn, a move is played, the AI replies, a reload restores the game, and a PDN file exports and imports.
- Run it as `npm run test:page` and as a CI step after the build. Keep it out of `npm test`, so that stays fast and needs no browser. Confirm that the CI image has Chrome.

**Affected Files:** `test/browser/page.js` (new), `test/page.test.js`, `package.json`, `.github/workflows/pages.yml`
**Done when:** a syntax error in `app.js` and a renamed export in `view.js` each fail CI.

#### Task 2: Count each game's result once
**Problem:** `afterChange` clears `finished` when the player steps back, so stepping forward runs `finishGame` again and moves the level.
**Recommendation:** Tie the level change to the game, not to the position on screen.
**Suggested Implementation:** Remember that this game's result was counted, save it, and reset it only in `newGame`. Move the rule into a small pure module so it can be tested. Decide one thing first: if a player takes back a loss and then wins, does the first result stand? The simplest rule is that the first result counts.
**Affected Files:** `src/ladder.js` (new), `src/app.js`, `test/ladder.test.js` (new)
**Done when:** stepping back and forward any number of times, or reloading, leaves the level alone.

#### Task 3: Validate saved settings, and always start
**Problem:** `typeof null` is `'object'`, so `folds: null` is accepted and `wire()` throws on every load.
**Recommendation:** Give each setting its own check, and use the default for anything else.
**Suggested Implementation:** Move the settings and `restore`/`save` into `src/saved.js`, taking `storage` as an argument like `trainingStore`. Use one table of defaults and checks (allowed values, true/false, plain object). Return clean settings whatever the input.
**Affected Files:** `src/saved.js` (new), `src/app.js`, `test/saved.test.js` (new)
**Done when:** a test feeds every setting `null`, a wrong type, an array and an unknown value, and gets usable settings each time.

#### Task 4: Stop retrying a failing analysis forever
**Problem:** `schedule` turns any error into `null`, and `onRead` calls `schedule` again. If the analysis throws, this loops without letting the page respond.
**Recommendation:** Treat cancelled, failed and broken differently, and limit retries.
**Suggested Implementation:** Have `analyze` say why there's no result: `stopped`, `engine` or `bug`. Three plain names are enough here, not a class hierarchy. Retry an engine failure once for a position, never retry a bug, and mark the position as unread. The coach then says it couldn't read this one, and play goes on.
**Affected Files:** `src/analysis.js`, `src/app.js`, `src/panel.js`, `test/analysis.test.js`
**Done when:** with `analyze` made to throw, the page still responds and moves can be played.

#### Task 5: Recover the AI's turn
**Problem:** When its search fails, `aiTurn` returns and never tries again, while the page says it's thinking.
**Recommendation:** Retry once, then play a simple legal move or offer a button.
**Suggested Implementation:** After a second failure, show "The AI couldn't find its move" with **Try again**. Prefer this to playing a random move, which would silently change the level's strength.
**Affected Files:** `src/app.js`, `index.html`, `test/browser/page.js`
**Done when:** one failed search is invisible to the player, and repeated failures show the button.

### P1 – Stability Improvements

#### Task 6: Give engine workers a time limit, and test the pool
**Problem:** A worker that never answers blocks its search forever. `EnginePool` has no tests.
**Recommendation:** Treat silence as a failure, using the restart and retry that already exist.
**Suggested Implementation:** Start a timer when a search is sent: its own time limit plus a wide margin, and longer for a worker's first search, which includes loading the engine. When it runs out, call `fail`. Pass the timer in, as `createTrainer` does. Test with fake workers: crash, silence, retry, all workers lost, priority order and dropped searches.
**Affected Files:** `src/engine-client.js`, `test/engine-client.test.js` (new)

#### Task 7: Never grade from an unfinished read
**Problem:** `analyze` drops an unfinished later round but accepts an unfinished first one, and reports the depth it asked for.
**Recommendation:** Keep the coaching rule true on slow devices.
**Suggested Implementation:** Add `complete` to the result. When it's false, give no "mistake" grade, challenge or best-move claim. If the first round doesn't finish, try a shallower one (depth 5, then 3). Check engine results at the boundary too: whole numbers, and a move that is legal or absent. The lowest AI levels search to depth 1 to 3 on purpose, so they mustn't be affected.
**Affected Files:** `src/analysis.js`, `src/engine-core.js`, `src/coach.js`, `src/challenge.js`, `test/analysis.test.js`

#### Task 8: Version saved games, and don't lose damaged ones
**Problem:** A saved game that can't be read is replaced silently. One with a bad move is cut short silently.
**Recommendation:** Say what happened, and keep the original.
**Suggested Implementation:** Add a version number to the saved data. Have `Game.load` report how many moves it restored. If some or all are lost, copy the original text to a `.damaged` key (one copy only) and tell the player. Keep reading today's format.
**Affected Files:** `src/game.js`, `src/saved.js`, `test/board.test.js`, `test/saved.test.js`

#### Task 9: Record errors in the page
**Problem:** Failures leave no trace.
**Recommendation:** Keep a short log on the device, and let the player copy it. Send nothing.
**Suggested Implementation:** `src/log.js` keeps the last 50 entries in memory: time, kind (`engine`, `storage`, `bug`), message, build version, position. Feed it from `window` `error` and `unhandledrejection`, `EnginePool` and the catches in tasks 3 to 5. Show a plain message for an uncaught error, and add **Copy problem report** near the file buttons. Add `checkers.log` for the console.
**Affected Files:** `src/log.js` (new), `src/app.js`, `src/engine-client.js`, `index.html`, `tools/build.js`

#### Task 10: Refuse ambiguous PDN jumps
**Problem:** When a short jump such as `6x15` could mean two different routes, `fromPdn` takes the first. The rest of the game may then be wrong, or fail at a later move. Such positions are uncommon: 13 came up in 4,000 random games. Games exported from this page always name the whole route.
**Recommendation:** Never guess silently.
**Suggested Implementation:** If several moves match, try each and keep the one that lets the remaining moves be played. If more than one works, tell the player. Refuse files over 1 MB before reading them.
**Affected Files:** `src/game.js`, `src/app.js`, `test/board.test.js`

#### Task 11: Say when a move wasn't checked
**Problem:** After 15 seconds (`CHECK_MS`) a move is played unchecked, and the player isn't told. They may take silence for approval.
**Recommendation:** Say so in the comment on that move.
**Suggested Implementation:** In `finish`, add a note when the check timed out, but not when the player chose **Play it now**. Test it with the existing fake timers.
**Affected Files:** `src/trainer.js`, `src/turn.js`, `test/trainer.test.js`

#### Task 12: Require the check on `main`
**Problem:** `main` accepts any push.
**Recommendation:** Add a GitHub ruleset that requires the `build` check.
**Suggested Implementation:** This is a repository setting, not code. It changes how you work: direct pushes to `main` stop, and each change goes through a pull request. Do it after task 1, or it will enforce a gate that misses broken pages.
**Affected Files:** none

### P2 – Long-term Hardening

#### Task 13: Split `app.js`
**Problem:** The code with the most faults is the hardest to test.
**Recommendation:** Move logic out in small steps, along with tasks 2 to 5. Don't rewrite it.
**Suggested Implementation:** After `ladder.js` and `saved.js`, move `wanted`, `schedule` and `aiTurn` into `src/reader.js`, with the pool, clock and callbacks passed in. Leave drawing and controls in `app.js`.
**Affected Files:** `src/app.js`, `src/reader.js` (new), `test/reader.test.js` (new)

#### Task 14: Add a Content Security Policy
**Problem:** Nothing limits what the page could load if an injection bug were added later.
**Recommendation:** Allow only the site's own files.
**Suggested Implementation:** A `<meta>` policy in `index.html`: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'`. Inline styles are used throughout. Let the page test prove that the engine still loads, and try Firefox and Safari by hand.
**Affected Files:** `index.html`, `test/browser/page.js`

#### Task 15: Check the engine files
**Problem:** A damaged or hand-edited file in `vendor/` might not be noticed.
**Recommendation:** Record checksums when the engine is built.
**Suggested Implementation:** Have `build-engine.sh` write `vendor/SHA256SUMS` and the `emcc` version, and require a fixed `emcc` version. Compare the checksums in a test. `.gitattributes` keeps text files on LF, so they match on Windows.
**Affected Files:** `tools/build-engine.sh`, `vendor/SHA256SUMS` (new), `test/page.test.js`

#### Task 16: Handle two tabs
**Problem:** The last tab to save wins, so a game or coaching history can be lost.
**Recommendation:** Notice it, and keep both histories.
**Suggested Implementation:** Merge rows by `id` before writing the coach's memory. Listen for the `storage` event, and tell the player when the game is also open elsewhere.
**Affected Files:** `src/training.js`, `src/saved.js`, `src/app.js`

#### Task 17: Keep the previous version online
**Problem:** A release removes the old version's folder, which open tabs and cached pages may still need.
**Recommendation:** First confirm it happens. If so, publish the last version alongside the new one, or offer a reload when a worker can't be loaded. The reload is simpler.
**Suggested Implementation:** Tell a failed engine download apart from a crash, and show "A new version is out. Reload to continue."
**Affected Files:** `src/engine-worker.js`, `src/app.js`

#### Task 18: Small tooling fixes
**Problem:** `tools/serve.js` crashes on a malformed address, coverage hides untested files, and pinned actions get old.
**Recommendation:** Fix each cheaply.
**Suggested Implementation:** Move the address parsing in `serve.js` inside its `try`. List files that no test loads. Add a Dependabot file for GitHub Actions only.
**Affected Files:** `tools/serve.js`, `test/page.test.js`, `.github/dependabot.yml` (new)

### Not recommended

- **A linter, type checker or test framework from npm.** The project has no dependencies by choice, and none of the reproduced faults needed one to be caught.
- **A service layer, schema library or error class hierarchy.** Too much machinery for about 2,500 lines.
- **Remote logging or analytics.** It would break the README's promise.
- **Exact repeatability for the AI's moves.** Variety is intended. The random source is already passed in, so tests can fix it.

## Simplicity Review

- **Two retry layers overlap.** `EnginePool` retries a search, and `schedule` retries the whole read without a limit. Keep the first and limit the second (task 4).
- **`null` and `undefined` carry meaning.** From a search, `undefined` means "gave up". From `analyze`, `null` means stopped, failed or broken. Name the reasons (task 4).
- **`finished` does two jobs:** "the game is over" and "the level was changed". That is the cause of the level fault (task 2).
- **`job`, `aiFor`, `engineDown` and `over` interact across several functions** in `app.js`. Task 13 puts the engine ones in one tested place.

## Production Readiness Checklist

Before each release to `main`:

- [ ] `npm test` passes
- [ ] `npm run build` succeeds, and the page test passes on `dist/`
- [ ] A game was played by hand at a low level: a challenge, a clue, a take back, and the end of the game
- [ ] A game saved by the previous version still loads
- [ ] If saved data changed: its version and validators were updated
- [ ] If `LEVELS` or the engine changed: `tools/levels.js` still shows each level beating the one below
- [ ] If the engine changed: both builds agree, and checksums were updated
- [ ] An engine failure still shows a clear message
- [ ] After publishing: the live page opens and the AI replies

**Rollback:** run `git revert <commit>` on a branch and merge it through a pull request, or use **Revert** on the merged pull request. The workflow then publishes the earlier code. Saved games live in players' browsers, so a release that changes their format must still be readable by the version before it, or a rollback could lose them.
