FROM node:24-bookworm-slim AS build
WORKDIR /repo
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @strata/web --include-workspace-root
COPY apps/web apps/web
RUN npm run build -w @strata/web

FROM nginx:1.28-alpine
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
