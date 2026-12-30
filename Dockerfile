FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN bash dataset.sh && npm run build && npm test && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build --chown=node:node /app/data/raw/twiggy_genie_v1 ./catalogue
COPY --from=build /app/guard.mjs /app/storage.mjs /app/commerce.mjs /app/mcp.mjs /app/agent.mjs /app/server.mjs ./
RUN mkdir -p /app/state && chown node:node /app/state
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/app/state/twiggy.sqlite DATA_DIR=/app/catalogue
EXPOSE 3000
VOLUME ["/app/state"]
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.mjs"]
