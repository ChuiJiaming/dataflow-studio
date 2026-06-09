ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional

FROM base AS builder

ARG BUILD_DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ARG BUILD_BETTER_AUTH_SECRET=build-only-secret-change-me-0123456789abcdef
ARG BUILD_BETTER_AUTH_URL=http://127.0.0.1:3000
ENV DATABASE_URL=${BUILD_DATABASE_URL}

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN BETTER_AUTH_SECRET="$BUILD_BETTER_AUTH_SECRET" \
  BETTER_AUTH_URL="$BUILD_BETTER_AUTH_URL" \
  BETTER_AUTH_TRUSTED_ORIGINS="$BUILD_BETTER_AUTH_URL" \
  npm run prisma:generate && npm run build

FROM base AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY --from=builder /app/prisma.config.mjs ./prisma.config.mjs

EXPOSE 3000
CMD ["npm", "run", "start"]
