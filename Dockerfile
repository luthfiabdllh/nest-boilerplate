# syntax=docker/dockerfile:1
#
# Targets:
#   runtime  the API (default)            docker build -t api .
#   migrate  one-off database migrations  docker build --target migrate -t api-migrate .
#
# The runtime image has production dependencies only, runs as the non-root
# `node` user and starts with tracing/Sentry preloaded (src/instrumentation.ts).

ARG NODE_VERSION=24

# ─── Dependencies (dev included) ────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
ENV HUSKY=0
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# Install scripts run only for packages approved in package.json `allowScripts`
# (Prisma engines); `postinstall` generates the Prisma client.
RUN npm ci

# ─── Build ──────────────────────────────────────────────────────────────────
FROM deps AS build
COPY . .
RUN npm run build

# ─── Production dependencies ────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
# No install scripts needed at runtime: the Prisma client is compiled into
# dist/, argon2 ships prebuilt binaries (glibc and musl).
# npm installs the Prisma CLI (a peer of @nestjs-cls/transactional-adapter-prisma)
# and TypeScript (a peer of @nestjs/swagger) as production packages; they are
# only needed to build and migrate (the `migrate` target), so drop them here.
RUN npm ci --omit=dev --ignore-scripts \
  && rm -rf node_modules/prisma node_modules/typescript node_modules/effect \
     node_modules/@electric-sql node_modules/@prisma/studio-core node_modules/@prisma/dev \
     node_modules/@prisma/fetch-engine node_modules/@prisma/engines node_modules/@prisma/get-platform \
     node_modules/@prisma/streams-local \
  && npm cache clean --force

# ─── Migrations: Prisma schema + outbox schema ──────────────────────────────
FROM build AS migrate
ENV NODE_ENV=production
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && npx nest-outbox migrate"]

# ─── Runtime ────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS runtime
# Set by the release workflow; reported to Sentry and traces.
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
# API, and Prometheus metrics (keep 9464 on the internal network).
EXPOSE 4000 9464
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/health/live" >/dev/null || exit 1
CMD ["node", "--import", "./dist/instrumentation.js", "dist/main.js"]
