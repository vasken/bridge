# Bridge

Contract bridge table built with Next.js. You play South with three computer players, who bid SAYC or 2/1 and play by simulating the hands they can't see. Everything runs in the browser, so there is no engine server to host.

## Run Locally

Use Node 22.19 or later (`.node-version` pins one for version managers).

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Checks

```bash
npm run test
npm run lint
npm run build
```

See `docs/bridge-engines.md` for how the computer players work.
