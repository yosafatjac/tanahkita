# syntax=docker/dockerfile:1
# =============================================================================
# TanahKita — Multi-Stage Standalone Dockerfile (Modul 13)
# - Base image node:24-slim (sesuai acuan Modul 13)
# - Tahap deps memakai npm ci --ignore-scripts agar postinstall tidak jalan
#   sebelum folder prisma dan prisma.config.ts tersedia
# - Tahap builder memakai nilai tiruan non-rahasia khusus baris RUN build
# - Tahap runner hanya membawa hasil standalone, .next/static, dan public
#   serta berjalan sebagai pengguna non-root bawaan (`node`)
# =============================================================================

# Stage 1: Install dependencies sesuai lockfile
FROM node:24-slim AS deps
WORKDIR "/app/Pengembangan Aplikasi Web"
COPY ["Pengembangan Aplikasi Web/package.json", "Pengembangan Aplikasi Web/package-lock.json", "./"]
RUN npm ci --ignore-scripts

# Stage 2: Generate Prisma Client & build Next.js standalone bundle
FROM node:24-slim AS builder
WORKDIR "/app/Pengembangan Aplikasi Web"
COPY --from=deps ["/app/Pengembangan Aplikasi Web/node_modules", "./node_modules"]
COPY ["Pengembangan Aplikasi Web/", "./"]

ENV NEXT_TELEMETRY_DISABLED=1
# Nilai tiruan (bukan rahasia) hanya berlaku pada perintah RUN ini, tidak menjadi ENV image.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    BETTER_AUTH_SECRET="nilai-tiruan-khusus-build-0123456789abcdef" \
    BETTER_AUTH_URL="http://localhost:3000" \
    BUILD_STANDALONE=1 \
    sh -c "npx prisma generate && npm run build"

# Stage 3: Minimal production runner (non-root user `node`)
FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node ["/app/Pengembangan Aplikasi Web/public", "./public"]
COPY --from=builder --chown=node:node ["/app/Pengembangan Aplikasi Web/.next/standalone", "./"]
COPY --from=builder --chown=node:node ["/app/Pengembangan Aplikasi Web/.next/static", "./.next/static"]

USER node
EXPOSE 3000

CMD ["node", "server.js"]
