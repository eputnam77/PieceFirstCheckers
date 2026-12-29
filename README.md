# PieceFirst Checkers

Learn checkers by playing. Full games of American checkers (English draughts)
against an AI at your level, with a coach that asks before you move, stops
serious mistakes, and explains every move in plain language.

## ▶ [Play in your browser](https://eputnam77.github.io/PieceFirstCheckers/)

Free, with no account and nothing to install. A companion to
[PieceFirst Chess](https://eputnam77.github.io/PieceFirstChess/) and
[StoneFirst Go](https://eputnam77.github.io/StoneFirstGo/).

![A game in progress, with a clue marking three pieces to consider](social.png)

## What you get

- **An opponent at your level.** Eight levels from Tin to Crown. Win and the next game is a level up; lose and it's a level down.
- **A coach that thinks with you.** Before many moves it asks a short question: which of your pieces could be jumped, which can jump, is there a shot? You can always skip. If you choose a serious mistake it asks you to look again without giving the answer, and you can always play it anyway.
- **Give me a clue** marks three pieces, one of which has the best move.
- **What's next?** shows what they threaten and what to aim for, without naming your best move.
- **Best moves** gives the answer, and why. A move shown here is never then graded a mistake.
- **A grade and a reason for every move**, a win bar, and a game graph with your mistakes marked.
- **Memory.** The coach remembers what you tend to miss, asks about it more, and ends each game with one thing to work on.
- **Take back and try again.** Every line you try is kept, so you can compare.
- **A picture guide** to the pieces, the coach's words, and its marks on the board.
- **Keyboard and voice.** Play with the arrow keys, and have the coach read its comments aloud.
- **Save and load** games as PDN.

Games and the coach's memory are kept in your browser only. Nothing is sent anywhere.
If something goes wrong, **Copy problem report** in the settings copies what the page noticed, for you to send if you want to.

## The engine

The AI and the coach both use [Marcher Engine](https://github.com/Stermere/Checkers-Engine)
by Collin Kees (MIT), a neural-network checkers engine, compiled to WebAssembly.

The coach only calls something wrong when the rules or the engine's reading prove it.
Its explanations come from the moves the engine expects, so they are as good as that reading: strong, not perfect.

## Run it yourself

You need [Node.js](https://nodejs.org) 22 or later. There are no packages to install.

```
node tools/serve.js          # play from source at http://localhost:8080
npm test                     # run the tests
npm run build                # make dist/, the published site
npm run test:page            # build it, then play it in Chrome or Edge
node tools/levels.js         # play the AI levels against each other
```

## License and credits

[GPL-3.0](LICENSE). The coach and the page are adapted from [GoYomi](https://github.com/KilledByAPixel/GoYomi)
by Frank Force. See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
