FROM node:22-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY web/package.json web/package-lock.json ./web/
RUN npm ci --prefix web --ignore-scripts
COPY . .
RUN npm run build:demo
FROM node:22-slim
WORKDIR /app
COPY hosting/server.mjs /app/server.mjs
COPY --from=build /src/web/dist /app/public
RUN chmod -R a+rX,go-w /app
ENV NODE_ENV=production PORT=8080 PUBLIC_DIR=/app/public
USER node
EXPOSE 8080
CMD ["node","/app/server.mjs"]
