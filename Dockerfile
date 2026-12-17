# Build stage
FROM node:24-bookworm-slim AS builder

# Install build dependencies
RUN apt-get update && \
    apt-get install -y --no-install-recommends git python3 make g++ && \
    rm -rf /var/lib/apt/lists/* && \
    npm install -g pnpm@11.28.10

WORKDIR /app

# Copy package files for dependency installation
COPY pnpm-lock.yaml package.json pnpm-workspace.yaml .pnpmfile.cjs ./
# Copy packages directory structure for package.json files
COPY packages/ ./packages/
COPY packs/ ./packs/

# The server image does not need the Electron desktop binary.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

# Install all dependencies (including dev dependencies for building)
# Use local store to avoid cache conflicts in parallel builds
RUN pnpm config set store-dir /tmp/pnpm-store && \
    pnpm install --frozen-lockfile --prefer-offline

# Copy source code
COPY . .

ARG GITHUB_SHA=""
ARG COMMIT_HASH=""
ARG VITE_DESKTOP_R2_BASE_URL=""
ENV GITHUB_SHA=$GITHUB_SHA
ENV COMMIT_HASH=$COMMIT_HASH
ENV VITE_DESKTOP_R2_BASE_URL=$VITE_DESKTOP_R2_BASE_URL

# Build the application
RUN pnpm run build:prod

# Dependencies stage - install production dependencies
FROM node:24-bookworm-slim AS deps

RUN apt-get update && \
    apt-get install -y --no-install-recommends git python3 make g++ && \
    rm -rf /var/lib/apt/lists/* && \
    npm install -g pnpm@11.28.10

WORKDIR /app

# Copy package files for production dependencies
COPY pnpm-lock.yaml package.json pnpm-workspace.yaml .pnpmfile.cjs ./
COPY packages/ ./packages/
COPY packs/ ./packs/

# Install only production dependencies
# Use local store to avoid cache conflicts in parallel builds
RUN pnpm config set store-dir /tmp/pnpm-store && \
    pnpm install --frozen-lockfile --prod --prefer-offline --ignore-scripts && \
    pnpm --filter @arcadia-eternity/database rebuild better-sqlite3 && \
    pnpm store prune

# Production stage
FROM node:24-bookworm-slim AS production

# Create non-root user
RUN groupadd --gid 1001 nodejs && \
    useradd --uid 1001 --gid nodejs --create-home --shell /usr/sbin/nologin joseph

# Git-backed registered content sources are acquired by the server at runtime.
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl git && \
    rm -rf /var/lib/apt/lists/*

RUN install -d -o joseph -g nodejs /app /app/scripts /app/state
WORKDIR /app

# Copy production dependencies from deps stage
COPY --from=deps --chown=joseph:nodejs /app/node_modules ./node_modules

# Copy built packages from builder stage
COPY --from=builder --chown=joseph:nodejs /app/packages ./packages
COPY --from=builder --chown=joseph:nodejs /app/packs ./packs

# Copy built application and necessary files
COPY --from=builder --chown=joseph:nodejs /app/dist ./dist

# Copy package.json for runtime
COPY --chown=joseph:nodejs package.json ./

# Switch to non-root user
USER joseph

# Set environment variables
ENV NODE_ENV=production
ENV PATH=/app/node_modules/.bin:$PATH
ENV NODE_PATH=/app/node_modules:/app/packages

# Server configuration environment variables
ENV PORT=8102
ENV ARCADIA_DATA_DIR=/app/state
ENV CORS_ORIGIN=

# Keep this stable across deployments; bootId changes for each process.
ENV SERVER_ID=arcadia

# Health check using curl instead of wget
HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD curl -f http://localhost:8102/health || exit 1

EXPOSE 8102

# Node receives SIGTERM directly; the server discards all rooms on shutdown.
CMD ["node", "dist/cli.js", "server"]
