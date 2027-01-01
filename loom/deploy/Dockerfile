# Build from the repository root: docker build -f loom/deploy/Dockerfile -t loom .
# To upgrade LiteLLM, change LITELLM_VERSION.
ARG LITELLM_VERSION=v1.116.0

FROM node:22-alpine AS web
WORKDIR /src/loom/web
COPY loom/web/package.json loom/web/package-lock.json ./
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --no-audit --no-fund
COPY loom/web/ ./
RUN npm run build

FROM ghcr.io/berriai/litellm:${LITELLM_VERSION}
COPY --chown=65532:0 loom/server/loom_server /app/loom_server
COPY --chown=65532:0 --from=web /src/loom/server/loom_server/static /app/loom_server/static
COPY --chown=65532:0 loom/deploy/proxy.yaml /app/proxy.yaml
ENV LITELLM_WORKER_STARTUP_HOOKS=loom_server.hook:install
CMD ["--config", "/app/proxy.yaml", "--port", "4000"]
