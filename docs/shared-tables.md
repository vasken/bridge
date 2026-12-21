# Shared tables

Friends play together at `/t/<id>`. Each table is one Cloudflare Durable Object,
which holds the deal and is the only judge of what is legal.

## Where things are

- `lib/table/room.ts`: the rules of a table, as pure functions.
- `lib/table/protocol.ts`: the messages, and the parser for what browsers send.
- `lib/table/view.ts`: turns the table so that your seat is at the bottom.
- `lib/table/use-table.ts`: the browser's connection.
- `worker/table-room.ts`: connections, storage and timers around `room.ts`.
- `worker/index.ts`: the deployed entry point. It answers `/api/tables` and leaves
  the rest to Next.js. `worker/dev.ts` is the same without Next.js.

## What each player is sent

After every change each player gets a full snapshot from `viewGame` in
`components/bridge-design/game-state.ts`: their own cards, dummy once the opening
lead is made, and all four hands only when the play is over. A test plays random
hands and checks every snapshot for cards that should not be there.

Declarer plays dummy's cards. If declarer is a bot and dummy is a person, that
person plays both hands.

A claim shows the claimer's cards (and declarer's, if dummy's player claims) to
everyone until it is answered. Both opponents must agree, and so must the partner
of a defender who claims. The bots judge it only if no person opposes the claimer.
After a refusal the claimer has to play a card before claiming again.

Every move names the `turn` it was made for. The server ignores any other, so
double taps and late answers are harmless.

## Scores

The table keeps its totals and a line for each of the latest 48 boards, by compass
direction. Players who change seats between hands leave their side's score behind, so
the score pad names declarers by direction.

## Bots

Both engines together need about 127 MB, and a Worker has 128 MB, so bots do not
run on the server. It sends a job to one connected player, whose browser runs the
engines in `components/bridge-design/engines.ts`. After 10 seconds without an
answer it asks the next player.

**This is a deliberate trade-off.** The job holds the bot's own hand, so someone
with developer tools open could read it. That includes the hand of a person a bot
is standing in for. It suits games among friends. Public games would need the bots
on a server.

## Players

There are no accounts. The server gives each browser a secret token, kept in
`localStorage`, which returns it to its seat. Tokens never appear in a link or in
anything sent to other players.

If a player disconnects, or holds up the table for 60 seconds, anyone seated can
let a bot play for them until they return. Seats change only between hands, so
nobody sees two hands of one deal.

A table is deleted after 30 days without use.

## Deploying

`npm run cf:deploy` creates the storage for `TableRoom` the first time, from
`exports` in `wrangler.jsonc`. Each deploy drops open connections; browsers
reconnect within a few seconds.
