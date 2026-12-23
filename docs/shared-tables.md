# Shared tables

Friends play together at `/t/<id>`, and strangers find each other at `/play`. Each table is one Cloudflare Durable Object,
which holds the deal and is the only judge of what is legal.

## Where things are

- `lib/table/room.ts`: the rules of a table, as pure functions.
- `lib/table/protocol.ts`: the messages, and the parser for what browsers send.
- `lib/table/view.ts`: turns the table so that your seat is at the bottom.
- `lib/table/use-table.ts`: the browser's connection.
- `worker/table-room.ts`: connections, storage and timers around `room.ts`.
- `lib/table/lobby.ts` and `worker/lobby.ts`: the index of public tables.
- `lib/table/table-list.ts`: the order of the list on `/play`, and how it stays still while
  it refreshes.
- `worker/guests.ts`: who a visitor to a public table is.
- `lib/table/moderation.ts` and `worker/moderation.ts`: reports, blocks and suspensions.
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

A bot that is sure of every trick left claims them (`botClaimRest`), and every person
at the table is asked, dummy included. Refusing stops bots claiming for the
rest of the hand. A bot defender does not claim while its partner is winning the
trick on the table; a bot declarer may claim on dummy's turn.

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
is standing in for. During the play the server prefers to ask dummy, who has nothing
to decide. Public tables accept the same risk for now, and `/play` says so. Before
adding ratings or prizes, move the bots to a server: `nextBotJob` already describes a
job completely, so only `update` in `worker/table-room.ts` has to send it elsewhere.

## Public tables

`access` is fixed when a table is created: `open` (anyone sits down), `ask` (anyone
seated lets people in) or `private` (link only, not listed). Tables stored without it
are private. All of these rules apply only to public tables:

- A newcomer may take a bot's seat in mid-hand. `dealtTo` remembers who had which seat
  in this deal, so that nobody sees two of its hands.
- `tick` lets a bot play for someone away for 20 seconds or idle for 60, and frees
  their seat after 5 minutes. People may also leave at any time.
- Removing someone takes two votes and most of the other players.
- A guest is a random id in a signed cookie, given after a Turnstile check. It is the
  `playerId`. The Worker passes it to the table in a header that it strips from
  whatever browsers send.

The lobby is an index and may be out of date; the table decides. **Play now** asks the
lobby for a table, then asks that table to hold a seat for 20 seconds, trying three
before opening a new one. Tables report when their listing changes and every 5 minutes.

A listing says who has each seat, the board number and whether a hand is under way. It
never has cards, scores or player ids. Full tables are counted but not sent to browsers.
A chair pressed on `/play` travels as `/t/<id>?seat=E`, and is asked for on arrival.

There is one lobby, so that people find each other. If it nears 200 reports a second,
add others through `lobbyFor`; each table remembers which one it reports to.

## Reports and blocks

Under Players at a public table, someone can report or block anyone seated with them. A
report has a fixed reason and no free text. One `Moderation` object keeps reports, blocks
and decisions by guest id for 180 days.

- **Reports** by three different people within a week put someone out of public tables until
  the owner decides. They lose their seat at that table at once, and at any other with the
  next deal. To make faking harder, a report counts only from someone who bid or played
  in a hand with them, everyone on one network counts as one, and reporters whose reports the owner
  set aside don't count again. The rest are still emailed.
- **Blocks** work both ways on future public-table joins while the saved player IDs and block
  record remain valid. They expire after 180 days and do not remove players from an existing
  table or affect private tables. A blocked request is declined without saying why.
- Clearing cookies or using a different device may create a new player ID. Reinstalling the
  iPhone app may keep its ID in Keychain, so reinstalling is not a reliable reset. There are
  no accounts to link the same person across devices.
- Each report is emailed to the owner, at most 50 a day, with a signed link to `/review`
  that works for 30 days. The page has two buttons: let them play, or suspend them.

Email needs a domain on Cloudflare. Without these settings reports are stored, not sent:

1. `npx wrangler email sending enable <domain>`
2. In `wrangler.jsonc` add `"send_email": [{ "name": "EMAIL" }]`, and to `vars`:
   `REPORTS_TO` (your address), `REPORTS_FROM` (such as `reports@<domain>`) and
   `SITE_ORIGIN` (`https://<domain>`).

Do this before turning public tables on: nobody else reads the reports.

## Players

There are no accounts. At a private table the server gives each browser a secret token,
kept in `localStorage`, which returns it to its seat. Tokens never appear in a link or in
anything sent to other players.

If a player disconnects, or holds up the table for 60 seconds, anyone seated can
let a bot play for them until they return. At a private table seats change only
between hands, so nobody sees two hands of one deal.

A private table is deleted after about 30 days without use, a public one after an hour.

## Deploying

`npm run cf:deploy` creates the storage for new Durable Objects, from
`exports` in `wrangler.jsonc`. Each deploy drops open connections; browsers
reconnect within a few seconds.

Public tables are off until these are done:

1. Create a Turnstile widget for the domain, and put its site key in `vars` in
   `wrangler.jsonc` as `TURNSTILE_SITE_KEY`.
2. `npx wrangler secret put TURNSTILE_SECRET --env=""`, with the widget's secret.
3. `npx wrangler secret put GUEST_SECRET --env=""`, with a long random value
   (`openssl rand -hex 32`). Changing it later makes everyone a new guest.
4. If the site moves to another address, change `NEXT_PUBLIC_SITE_URL` in the `cf:deploy`
   script in `package.json`. Shared links need it for their picture.
5. Set `PUBLIC_TABLES` to `"on"` and deploy. `"off"` closes `/play` again; tables that
   exist go on.

Staging is a separate Worker with its own data: `npm run cf:deploy:staging`. It uses
Turnstile's test key, so set the same two secrets with `--env staging`, using the test
secret named in `wrangler.jsonc`. Then `npm run check:load -- https://<staging> 2000`
sends 2,000 players to it.

Storage writes are most of the cost, so `worker/table-room.ts` avoids them: one for
each move, and an alarm only if none is due sooner.
