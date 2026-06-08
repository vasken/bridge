FROM node:22-bookworm-slim AS next-builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN mkdir -p public
RUN npm run build

FROM node:22-bookworm-slim AS ben-builder

ARG BEN_REPO=https://github.com/lorserker/ben.git
ARG BEN_REF=main

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    git \
    python3 \
    python3-dev \
    python3-pip \
    python3-venv \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /opt
RUN git clone "$BEN_REPO" ben
WORKDIR /opt/ben
RUN git checkout "$BEN_REF"
RUN python3 -m venv /opt/ben-venv
RUN if [ -f requirements.txt ]; then /opt/ben-venv/bin/pip install --no-cache-dir -r requirements.txt; fi
COPY docker/patch-ben.py /tmp/patch-ben.py
RUN python3 /tmp/patch-ben.py

FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PATH="/opt/ben-venv/bin:$PATH"

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl libicu72 python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=next-builder /app/.next/standalone ./
COPY --from=next-builder /app/.next/static ./.next/static
COPY --from=next-builder /app/public ./public
COPY --from=ben-builder /opt/ben /opt/ben
COPY --from=ben-builder /opt/ben-venv /opt/ben-venv
COPY docker/entrypoint.sh /entrypoint.sh

RUN chmod +x /entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["/entrypoint.sh"]
