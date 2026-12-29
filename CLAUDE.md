# CLAUDE.md

PieceFirst Checkers is a browser game for learning American checkers: an AI at eight levels and a coach, both running Marcher Engine (WebAssembly) client-side. Plain ES modules and hand-written CSS. No framework, bundler or npm dependencies. It is a sibling of GoYomi and PieceFirst Chess; keep the coaching rules the same.

## Commands

```
npm test                          # node --test
node --test test/trainer.test.js  # one file
npm run build                     # dist/
node tools/serve.js [folder]      # play from source, or from dist
node tools/levels.js 50 0-1 1-2   # level against level, after changing LEVELS
```

`window.checkers` in the console has the game, the trainer, the settings and helpers (`checkers.load(pdn)`, `checkers.newGame({ human, level })`).

A push to `main` tests, builds and publishes to https://eputnam77.github.io/PieceFirstCheckers/ while the repository variable `PUBLISH_PAGES` is `true`.

## Coaching rules

- Call an answer or a move wrong only when the rules or a full read prove it. Otherwise give advice.
- Nothing said before the move may name the best move, except Best moves. A test plays through a game checking this.
- The player can always skip a question or play a move anyway.
- Hints and grades come from the same read, in which every legal move is searched to the same depth, so a shown hint is never graded a mistake.
- Claim a gain only if it still stands at the end of the engine's line.

## Layout

`src/app.js` is the controller: state, DOM and engine scheduling. Everything else is DOM-free except `view.js`, `graph.js`, `announce.js` and `sound.js`, and is tested in node. Rules: `board.js`, `game.js`. Engine: `engine-core.js` (memory layout), `engine-worker.js`, `engine-client.js` (pool), `analysis.js` (full reads). Coach: `coach.js` (levels, grades, hints), `explain.js` (facts), `wording.js`, `questions.js`, `challenge.js` (challenges, clue, what's next), `turn.js` (state machine), `trainer.js`, `training.js` (memory), `panel.js` (HTML).

Squares are 1 to 32 with 1 at the top left; Black starts on 1 to 12 and moves first. Marcher's player 1 is White.

`vendor/` is built by `tools/build-engine.sh`. Don't edit it by hand.
