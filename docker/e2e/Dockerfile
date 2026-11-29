# INT-01 — image commune du harnais E2E (API, travailleur, web, simulateur M6). CI seulement.
FROM node:22.11.0-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends libreoffice-writer-nogui openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm turbo run build
ENV NODE_ENV=test
