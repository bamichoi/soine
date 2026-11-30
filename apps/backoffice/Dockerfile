# syntax=docker/dockerfile:1.7
# 백오피스 운영 이미지 (ADR-0017 7-2). Next.js standalone 출력. 빌드 컨텍스트는 저장소 루트다.
#   docker build --platform linux/arm64 -f apps/backoffice/Dockerfile -t soine/backoffice:<tag> .
# /api/admin/* rewrite 대상(BACKEND_API_URL)은 빌드 때 routes-manifest에 들어가므로 빌드 인자로 받는다.
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json apps/backend/
COPY apps/backoffice/package.json apps/backoffice/
COPY apps/choidolsang-web/package.json apps/choidolsang-web/
COPY packages/api-contract/package.json packages/api-contract/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=soine-pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @soine/backoffice
COPY apps/backoffice apps/backoffice
# compose 서비스 이름이 고정이라 기본값으로 충분하다(ADR-0017 5절).
ARG BACKEND_API_URL=http://backend:4001
ENV BACKEND_API_URL=$BACKEND_API_URL
RUN pnpm --filter @soine/backoffice build \
  && mkdir -p apps/backoffice/public

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=4002 \
    HOSTNAME=0.0.0.0
WORKDIR /app
# outputFileTracingRoot가 저장소 루트라 standalone 안에 apps/backoffice/server.js가 생긴다.
COPY --from=build /repo/apps/backoffice/.next/standalone ./
COPY --from=build /repo/apps/backoffice/.next/static ./apps/backoffice/.next/static
COPY --from=build /repo/apps/backoffice/public ./apps/backoffice/public
# 코드는 root 소유로 두고, Next.js 캐시 폴더만 node 사용자가 쓴다.
RUN mkdir -p apps/backoffice/.next/cache && chown node:node apps/backoffice/.next/cache
USER node
EXPOSE 4002
CMD ["node", "apps/backoffice/server.js"]
