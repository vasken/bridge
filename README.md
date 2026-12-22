# BridgeSeat

Contract bridge table built with Next.js. You play South with three computer players, who bid SAYC or 2/1 and play by simulating the hands they can't see. Solo games run entirely in the browser.

**Tables** (`/play`) shows who is playing and which chairs are free. You can also start a table there, open to anyone or just for friends with the link; computer players fill the empty seats. Tables for strangers are off when deployed until `PUBLIC_TABLES` is set. See `docs/shared-tables.md`.

**Analysis** (`/analysis`) reviews a duplicate session from its hand record and scoring file.

**The iPhone and Android apps** are the same code. See `docs/mobile-app.md`.

## Run Locally

Use Node 22.19 or later (`.node-version` pins one for version managers).

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Shared tables need their own local server, in a second terminal:

```bash
npm run dev:tables
```

To be two players on one computer, use a private window for the second: windows that share storage share a seat.

## Checks

```bash
npm run test
npm run lint
npm run build
npm run check:worker    # types of the shared-table server
npm run check:load      # sends many players to "Play now" at once
npm run check:tables    # plays whole hands through `npm run dev:tables`
```

See `docs/bridge-engines.md` for how the computer players work.
