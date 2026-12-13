# One Dockerfile for the server, with two targets:
#   api: the NestJS API. The same image runs the API (RUN_MODE=api), the worker and the
#        database migrations, so all three always run the same code.
#   web: the Next.js web app.
# Built by deploy/docker-compose.prod.yml; see docs/deploy.md.
FROM node:24-bookworm-slim AS base
# HUSKY=0: no git hooks inside the image (there is no .git folder here).
ENV HUSKY=0 PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN npm install --global pnpm@10.28.0
WORKDIR /app
# Only the package lists first: Docker keeps the slow install step cached until one changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.web.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/data/package.json packages/data/

# ---------- API, worker and migrations ----------
FROM base AS api
# `prisma generate` runs after install, so it needs the schema and its config.
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN pnpm install --frozen-lockfile --filter @jobsearch/api...
COPY apps/api apps/api
RUN pnpm --filter @jobsearch/api build \
  && chown -R node:node /app/apps/api
ENV NODE_ENV=production
WORKDIR /app/apps/api
# A normal user, not root. The API writes schema.gql next to itself, hence the chown above.
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

# ---------- Web app ----------
FROM base AS web
RUN pnpm install --frozen-lockfile --filter @jobsearch/web...
COPY packages/data packages/data
COPY apps/web apps/web
# NEXT_PUBLIC_ values are written into the web app when it is built, so they come in as build
# arguments (from deploy/.env), not at start.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_LEGAL_ADDRESS
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
  NEXT_PUBLIC_LEGAL_ADDRESS=$NEXT_PUBLIC_LEGAL_ADDRESS \
  NEXT_TELEMETRY_DISABLED=1 \
  NODE_ENV=production
RUN pnpm --filter @jobsearch/web build \
  && chown -R node:node /app/apps/web/.next
WORKDIR /app/apps/web
USER node
EXPOSE 3001
CMD ["node_modules/.bin/next", "start", "--port", "3001"]
