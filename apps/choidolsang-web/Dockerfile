# syntax=docker/dockerfile:1.7
# 초이돌상 고객 웹 운영 이미지 (ADR-0017 7-2). Next.js standalone 출력. 빌드 컨텍스트는 저장소 루트다.
#   docker build --platform linux/arm64 -f apps/choidolsang-web/Dockerfile \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://<WEB_HOST> -t soine/choidolsang-web:<tag> .
# NEXT_PUBLIC_* 값은 빌드 때 코드에 박히므로 주소가 바뀌면 이미지를 다시 빌드한다.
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
  pnpm install --frozen-lockfile --filter @soine/choidolsang-web
COPY apps/choidolsang-web apps/choidolsang-web
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# public 폴더가 아직 없어도 아래 COPY가 실패하지 않게 만든다.
RUN pnpm --filter @soine/choidolsang-web build \
  && mkdir -p apps/choidolsang-web/public

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=4000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/choidolsang-web/.next/standalone ./
COPY --from=build /repo/apps/choidolsang-web/.next/static ./apps/choidolsang-web/.next/static
COPY --from=build /repo/apps/choidolsang-web/public ./apps/choidolsang-web/public
RUN mkdir -p apps/choidolsang-web/.next/cache && chown node:node apps/choidolsang-web/.next/cache
USER node
EXPOSE 4000
CMD ["node", "apps/choidolsang-web/server.js"]
