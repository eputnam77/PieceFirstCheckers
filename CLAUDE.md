# CLAUDE.md

PieceFirst Checkers is a browser game for learning American checkers: an AI at eight levels and a coach, both running Marcher Engine (WebAssembly) client-side. Plain ES modules and hand-written CSS. No framework, bundler or npm dependencies. It is a sibling of StoneFirst Go and PieceFirst Chess; keep the coaching rules the same.

## Commands

```
npm test                          # node --test
node --test test/trainer.test.js  # one file
npm run build                     # dist/
npm run test:page                 # build, then play it in headless Chrome or Edge
node tools/serve.js [folder]      # play from source, or from dist
node tools/levels.js 50 0-1 1-2   # level against level, after changing LEVELS
```

`window.checkers` in the console has the game, the trainer, the settings, the problem log and helpers (`checkers.load(pdn)`, `checkers.newGame({ human, level })`).

`main` is protected: changes go through a pull request whose `build` check passes. Merging tests, builds, plays the page and publishes to https://eputnam77.github.io/PieceFirstCheckers/ while the repository variable `PUBLISH_PAGES` is `true`.

## Coaching rules

- Call an answer or a move wrong only when the rules or a full read prove it. Otherwise give advice.
- Nothing said before the move may name the best move, except Best moves. A test plays through a game checking this.
- The player can always skip a question or play a move anyway.
- Hints and grades come from the same read, in which every legal move is searched to the same depth, so a shown hint is never graded a mistake.
- Claim a gain only if it still stands at the end of the engine's line.
- What the coach says is short, plain American English, the same in all four trainers: a grade (Best, Good, Not the best, Mistake, Big mistake), bullets that start with a verb ("Takes a center square."), then "Better: ...".

## Reliability rules

- `npm test` never runs `app.js` or `view.js`. After changing them, run `npm run test:page`.
- Never judge a move from a read that isn't `complete`. A position that can't be read is marked `unread`, and the coach says so.
- A failure is retried a fixed number of times, noted in the log, and shown to the player. Nothing is ever sent from the page.
- Saved data is checked as it's read (`saved.js`). When its shape changes, keep reading the old one.
- `docs/ai-notes.md` has the reliability plan, its status and the release checklist.

## Layout

`src/app.js` is the controller: state, DOM and engine scheduling. Everything else is DOM-free except `view.js`, `graph.js`, `announce.js`, `theme.js` and `sound.js`, and is tested in node.

- Rules: `board.js`, `game.js`.
- Engine: `engine-core.js` (memory layout), `engine-worker.js`, `engine-client.js` (pool), `analysis.js` (full reads), `reader.js` (what to read next, the AI's turn, failures).
- Coach, what it knows: `coach.js` (levels, grades, hints), `explain.js` (facts), `training.js` (memory).
- Coach, what it says: `wording.js`, `questions.js`, `challenge.js` (challenges, clue, what's next), `panel.js` (HTML), `gallery.js` (the picture guide in Learn).
- Coach, the turn: `turn.js` (state machine), `trainer.js`.
- Saving: `storage.js`, `saved.js` (settings and game), `ladder.js` (level after a game). Problems: `log.js`. Third-party: `zzfx.js`.

Squares are 1 to 32 with 1 at the top left; Black starts on 1 to 12 and moves first. Marcher's player 1 is White.

`vendor/` is built by `tools/build-engine.sh`. Don't edit it by hand.

## Working here

- `.claude/settings.json` blocks edits to `vendor/` and `dist/`. A Stop hook runs the tests when code they cover has changes that aren't pushed.
- Unfinished work is noted in `local/working-notes.md` (not committed; may not exist). Read it when resuming a task, and update it when leaving one unfinished.
