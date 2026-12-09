FROM node:22-slim AS build
WORKDIR /src

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/package.json web/package-lock.json ./web/
RUN npm ci --prefix web --no-audit --no-fund

COPY src/ ./src/
COPY scripts/public-base-path.* ./scripts/
COPY web/ ./web/
COPY hosting/release.txt ./hosting/release.txt
# Pomelo app OAuth (TK-1225) and token CORS (TK-1529) are live since 2026-12-09; set 0 to close sign-in.
ARG ERP_POMELO_SIGNIN=1
ENV ERP_POMELO_SIGNIN=$ERP_POMELO_SIGNIN
RUN npm --prefix web run build:demo -- --base / --assetsDir assets/bundled \
    && cp hosting/release.txt web/dist/release.txt

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 PUBLIC_DIR=/app/public
COPY hosting/server.mjs ./hosting/server.mjs
COPY --from=build /src/web/dist/ ./public/
USER node
EXPOSE 8080
CMD ["node", "hosting/server.mjs"]
