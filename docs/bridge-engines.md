# Bridge Engines

The computer players run entirely in the browser, in web workers. There is no
engine server. At a shared table the server asks one player's browser to choose
each bot's move; see `shared-tables.md`.

## Bidding

`vendor/rbb-wasm` is a pinned WASM build of
[rusty-bidding-bot](https://github.com/bridge-craftwork/rusty-bidding-bot), a
rule-based bidder (MIT or Apache-2.0). The player picks SAYC or 2/1 in the
header; the choice applies to both partnerships from the next hand.

The engine also reports what each auction showed about every hand, which the
card play uses. Read `vendor/rbb-wasm/README.md` before changing its version.

## Card play

This is the method [NeuralPlay documents](https://www.neuralplay.com/bridge_help.html):

1. `player-view.ts` works out what the player may know: their own hand, dummy,
   the cards played, and suits others have shown out of. Nothing else reaches
   the simulation.
2. `sampler.ts` deals the unseen cards at random to fit that and the auction.
3. `dds-adapter.ts` solves each deal with every card visible (double dummy).
4. `monte-carlo.ts` plays the card with the best average score, and uses
   customary leads and cheapest cards to settle near-ties.

`engines.ts` spreads this over up to four workers (two on touch devices) for at
most 1.2 seconds a card.

With auto-bid on, the same engine makes South's calls too, seeing only South's
hand, so the player can go straight to the play.

## Review

After a hand, `play-review.ts` solves every position to find the cards that cost
a trick. The bidding engine supplies par and the table of makeable tricks.

The results page lists double dummy makes the way ACBL hand records do; a test
checks this against a real one.

## If an engine fails

The table shows a message with a retry. It never switches to a weaker player
without saying so.

## Measuring strength

Run these before and after changing an engine. Each takes about a minute.

```bash
npx tsx scripts/bidding-check.ts     # final contracts against par
npx tsx scripts/card-play-check.ts   # tricks given away against perfect play
```

Results in December 2026:

| Bidding, 500 deals | IMPs per deal from par | Misses of 10+ IMPs |
|---|---|---|
| SAYC | 4.66 | 22.4% |
| 2/1 | 4.49 | 19.8% |
| Previous fallback bidder | 6.85 | 33.4% |

| Card play, 27 deals, 40 samples | Tricks given away declaring | Defending |
|---|---|---|
| Simulated | 0.19 | 0.44 |
| Random legal cards | 2.70 | 1.89 |
