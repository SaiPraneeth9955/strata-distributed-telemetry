FROM node:24-bookworm-slim AS deps
WORKDIR /repo
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @strata/api

FROM node:24-bookworm-slim
WORKDIR /srv
COPY --from=deps /repo/node_modules ./node_modules
COPY packages/contracts/topics.json ./dist/packages/contracts/topics.json
COPY packages/tracing.cjs ./dist/packages/tracing.cjs
COPY apps/projection-worker/worker.cjs ./
USER node
CMD ["node","worker.cjs"]
