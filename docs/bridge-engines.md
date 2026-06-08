# Bridge Engines

The game uses fixed engine routing:

- Bidding uses BEN through the same-origin `/api/ben` proxy.
- Opening leads and card play use the in-app `@bridge-tools/dd` adapter.
- The UI does not expose engine selection.

If BEN is unavailable or returns an illegal bid, bidding falls back to the local heuristic. If DDS cannot solve a play, the existing safe card-play fallback behavior is preserved. BEN is not called for opening leads or card play after the auction.

## Production on AWS App Runner

Use the single Docker image as the production artifact. The image runs BEN and the Next.js standalone server in one container:

- Next.js listens on App Runner's `$PORT`.
- BEN listens only on `127.0.0.1:8085`.
- `/api/ben/...` proxies allowed routes to BEN internally.
- BEN's port is not exposed publicly.

Build and push the image to ECR, then create an App Runner service from that ECR image. Pin BEN at build time with `BEN_REF`:

```bash
docker build --build-arg BEN_REF=<pinned-ben-ref> -t bridge-app .
```

After deployment, check the App Runner logs for BEN readiness and verify:

```bash
curl "https://<service-domain>/api/ben/bids?ctx="
```

## Local Docker

Docker Compose runs the same combined container locally:

```bash
docker compose up --build
```

Open `http://localhost:3000`. Browser requests should go only to same-origin `/api/ben/...`; nothing should call `localhost:8085` directly from the browser.

## Local Development

`npm run dev` remains usable without BEN. The app will try same-origin `/api/ben` for bidding, and failed BEN requests fall back to the local bidding heuristic. To run BEN separately for development, start BEN on port 8085 and run Next with:

```bash
BEN_API_URL=http://127.0.0.1:8085 npm run dev
```

No BEN GPL-3.0 code is copied into this repository; the Docker image fetches BEN source at build time from the configured `BEN_REPO` and pinned `BEN_REF`.
