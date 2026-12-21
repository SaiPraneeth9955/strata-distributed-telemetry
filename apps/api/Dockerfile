FROM node:24-bookworm-slim AS dependencies
WORKDIR /repo
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @strata/api --include-workspace-root

FROM dependencies AS build
COPY apps/api apps/api
COPY packages packages
RUN npm run build -w @strata/api && npm prune --omit=dev --workspace @strata/api --include-workspace-root

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /srv
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
USER node
CMD ["node","dist/apps/api/src/main.js"]
