# Bridge

Contract bridge table built with Next.js. You play South with three computer players, who bid SAYC or 2/1 and play by simulating the hands they can't see. Solo games run entirely in the browser.

**Play with friends** opens a shared table. Anyone with its link can take a seat, and computer players fill the empty ones. See `docs/shared-tables.md`.

**Play online** (`/play`) seats strangers together. It is off when deployed until `PUBLIC_TABLES` is set.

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
