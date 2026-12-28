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
3. `dds-adapter.ts` solves each deal with every card visible (double dummy). Read
   `vendor/dds-wasm/README.md` before updating the solver.
4. `monte-carlo.ts` plays the card with the best average score, and uses
   customary leads and cheapest cards to settle near-ties.

`engines.ts` spreads this over up to four workers (two on touch devices) for at
most 1.2 seconds a card.

With auto-bid on, the same engine makes South's calls too, seeing only South's
hand, so the player can go straight to the play.

## Claims

On their turn, once dummy is down, a player can claim some of the tricks left, or
concede them all. The bots accept only if those tricks are certain however the
hidden cards lie. `claim-check.ts` works that out from the claimer's own view: the
other hands may play any card they could still hold. So a claim that needs a
finesse or a good break is refused, and neither answer says where the cards are.

It gives up after 60,000 positions, about a second, and then the answer is no.
That is rare after the eighth trick and usual in the first few. A test compares it
with trying every deal of three-card endings.

A bot on turn claims when the same check, on its own view, gives its side every
trick left. It looks at 2,000 positions at most, about 40 ms, as it does this before
each card. The claim is put to every person playing. If one of them would rather play
on, bots claim no more that hand.

Claiming shows the claimer's cards to the table. If the claim is refused they stay face
up until the hand ends (`faceUp`). Bots still choose from `PlayerView`, which leaves
those cards out, so a refused claim does not help them.

## Playing a session's board again

The pair analysis offers "Play it again" on boards from a session (`replay.ts`,
`ReplayGame.tsx`). The player picks any seat but dummy, and the table is turned so that
seat is South. The contract is the one from their table.

The scoring file has no bidding, so the auction is empty and the bots are told nothing about
the hidden hands beyond the contract and the cards played. Don't make up an auction to fill
the gap: they would read promises into it that nobody made.

A replay keeps no score and is not saved, so a solo hand in progress is left alone.

## Score pad

Every finished board adds a line to the score pad: `score-pad.ts` works it out and
`ScorePad.tsx` shows it. A solo pad is kept in the browser by `solo-session.ts`, so it
survives a reload, and starts afresh after 12 hours away. A board played again keeps
one line, with its latest result. A hand left unfinished scores nothing.

## Undo

In a solo game, undo returns to the player's last choice and takes back what the
bots did since; `undo.ts` keeps those positions. Cards that were the only legal
one are skipped. The bots choose again, so they may play differently.

## Learning mode

A switch in the solo game's options explains what each call and card showed.

- The bidding engine's `interpret` reads the calls alone. `rbb-core.ts` turns its
  answer into a meaning per call, and `call-words.ts` puts that in plain words. Use
  the engine's `announcement`, not its `explanation`: the latter can name one of
  several hand types, such as calling every 2/1 notrump opening "5-4-2-2".
- `hand-notes.ts` combines the bidding with the cards seen, 13 cards to a hand and
  a suit, and 40 points. It starts from the player's `GameView`, so concealed cards
  cannot leak into it, and it keeps no state, so undo needs nothing special.
- `certain` comes from the cards alone and is never wrong; a test plays hands out
  to check. `likely` adds what the bidding promised, which bots keep about 98% of
  the time. A promise the cards disprove is dropped and reported.

Bots do not signal with their discards, so learning mode does not read any meaning
into them.

Shared tables offer it only while both opponents are computers (`mayLearn` in
`lib/table/view.ts`), as it would be unfair on a person. It goes off when a person takes
an opponent's seat, and comes back when they leave. Each player turns it on for
themselves; nobody else at the table sees it.

## Review

After a hand, `play-review.ts` solves every position to find the cards that cost
a trick. The bidding engine supplies par and the table of makeable tricks.

In a solo game each of those cards leads back into the hand, just before it was
played. The player chooses again; a bot is given the better card. Undo returns to
the result.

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
