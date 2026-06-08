# Bridge

Contract bridge table built with Next.js. In the end-to-end app, bidding is handled by BEN through the internal `/api/ben` proxy, and card play/opening leads are handled by the in-app DDS adapter.

## Run End to End Locally

Use Docker Compose when you want the same shape as production: one container running both BEN and the Next.js app.

Prerequisites:

- Docker Desktop or a compatible Docker engine
- Internet access for the first build, because the image fetches BEN at build time

Start the app:

```bash
docker compose up --build
```

Then open:

```text
http://localhost:3000
```

The browser should only call same-origin app routes such as `/api/ben/bid`. BEN listens inside the container on `127.0.0.1:8085`; that port is not published to your host.

To pin the BEN source revision used in the image:

```bash
BEN_REF=<commit-or-tag> docker compose up --build
```

To stop the app:

```bash
docker compose down
```

## Local Development

For UI and app development without the full BEN process:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. BEN bidding requests will fail over to the local heuristic if BEN is not running. DDS card play still runs through the in-app adapter.

If you want BEN available while using `npm run dev`, run BEN separately on port `8085`, then start Next with:

```bash
BEN_API_URL=http://127.0.0.1:8085 npm run dev
```

## Checks

```bash
npm run test
npm run lint
npm run build
docker compose config
```

See `docs/bridge-engines.md` for deployment and engine-routing details.
