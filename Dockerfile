# syntax=docker/dockerfile:1
ARG BASE_IMAGE=node:22-bookworm-slim

FROM ${BASE_IMAGE} AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --prefer-offline --no-audit
RUN ./node_modules/.bin/prisma generate

FROM ${BASE_IMAGE} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG GIT_SHA=local
ARG BUILD_NUMBER=""
ENV GIT_SHA=${GIT_SHA}
ENV BUILD_NUMBER=${BUILD_NUMBER}
ENV NEXT_PUBLIC_GIT_SHA=${GIT_SHA}
ENV NEXT_PUBLIC_BUILD_NUMBER=${BUILD_NUMBER}
ENV DATABASE_URL="file:./prisma/dev.db"
ENV NEXT_TELEMETRY_DISABLED=1

RUN mkdir -p /app/public && npx next typegen && npx tsc --noEmit && npm run build && rm -f /app/prisma/dev.db*

FROM ${BASE_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl sqlite3 gosu && rm -rf /var/lib/apt/lists/*
RUN npm install -g prisma@6.2.1 --prefer-offline --no-audit

RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid 1001 -m nextjs && \
    mkdir -p /app/data && chown -R nextjs:nodejs /app/data

LABEL net.unraid.docker.icon="https://dailytracker.domshomelab.com/api/icon" \
      org.opencontainers.image.icon="https://dailytracker.domshomelab.com/api/icon" \
      net.unraid.docker.webui="http://[IP]:[PORT:3000]/" \
      org.opencontainers.image.title="Daily Tracker"

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --chmod=755 docker-entrypoint.sh /app/docker-entrypoint.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "server.js"]
