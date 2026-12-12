FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
COPY packages/core/package.json packages/core/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm install --no-audit --no-fund

COPY config ./config
COPY schemas ./schemas
COPY content ./content
COPY packages ./packages
COPY pipelines/ts ./pipelines/ts
COPY apps ./apps

RUN npm run build:web

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

CMD ["node", "--experimental-strip-types", "apps/api/src/server.ts"]
