FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
COPY packages/core/package.json packages/core/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY apps/api/package.json apps/api/package.json

RUN npm install --omit=dev --no-audit --no-fund --workspace=@kpsc/core --workspace=@kpsc/storage --workspace=@kpsc/api

COPY config ./config
COPY schemas ./schemas
COPY content/calendar ./content/calendar
COPY packages ./packages
COPY apps/api ./apps/api

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

CMD ["node", "--experimental-strip-types", "apps/api/src/server.ts"]
