# KAFE 101 Authoritative Multiplayer Sunucusu (Fly.io / Docker)
# Kök dizinden derlenir: docker build -f apps/server/Dockerfile -t kafe101-server .

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/okey-engine/package.json packages/okey-engine/tsconfig.json packages/okey-engine/tsconfig.build.json ./packages/okey-engine/
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/server/package.json apps/server/tsconfig.json apps/server/tsconfig.build.json ./apps/server/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=@kafe101/okey-engine --workspace=@kafe101/shared --workspace=@kafe101/server

COPY packages/okey-engine/src ./packages/okey-engine/src
COPY packages/shared/src ./packages/shared/src
COPY apps/server/src ./apps/server/src

RUN npm --workspace=@kafe101/okey-engine run build \
 && npm --workspace=@kafe101/shared run build \
 && npm --workspace=@kafe101/server run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/okey-engine/package.json ./packages/okey-engine/
COPY --from=builder /app/packages/okey-engine/dist ./packages/okey-engine/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/server/package.json ./apps/server/
COPY --from=builder /app/apps/server/dist ./apps/server/dist

EXPOSE 3001
CMD ["node", "apps/server/dist/index.js"]
