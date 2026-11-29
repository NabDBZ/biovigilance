# Simulateur M6 (lot M6-13a) — image de CI. Non construite dans l'environnement des agents.
FROM node:22.11.0-bookworm-slim
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm turbo run build --filter=@biovigil/m6-simulator...
CMD ["node", "tools/m6-simulator/dist/main.js"]
