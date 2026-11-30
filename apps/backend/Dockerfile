# syntax=docker/dockerfile:1.7
# 백엔드 운영 이미지 (ADR-0017 7-2). 빌드 컨텍스트는 저장소 루트다.
#   docker build --platform linux/arm64 -f apps/backend/Dockerfile -t soine/backend:<tag> .
# 같은 이미지로 앱, 마이그레이션(prisma migrate deploy), 최초 관리자(admin:bootstrap)를 돌린다.
# argon2·Prisma 엔진이 네이티브 바이너리라 glibc(Debian slim)를 쓴다.
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CHECKPOINT_DISABLE=1
ENV PATH=$PNPM_HOME:$PATH
# Prisma 엔진은 설치 때 OpenSSL 버전을 보고 맞는 바이너리를 받는다. 실행 이미지와 같게 둔다.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable

FROM base AS build
WORKDIR /repo
# 의존성 층을 소스와 나눠 캐시한다. lockfile 검사를 위해 워크스페이스 매니페스트를 모두 넣는다.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json apps/backend/
COPY apps/backoffice/package.json apps/backoffice/
COPY apps/choidolsang-web/package.json apps/choidolsang-web/
COPY packages/api-contract/package.json packages/api-contract/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=soine-pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @soine/backend
COPY apps/backend apps/backend
RUN pnpm --filter @soine/backend build
# 운영 의존성만 모은다(devDependencies 제외). prisma CLI는 dependencies라 함께 들어간다.
RUN --mount=type=cache,id=soine-pnpm-store,target=/pnpm/store \
  pnpm --filter @soine/backend deploy --prod --legacy /out

FROM ${NODE_IMAGE} AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=4001 \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1
WORKDIR /app
# 파일은 root 소유로 두고 node 사용자는 읽기만 한다.
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/backend/dist ./dist
COPY --from=build /repo/apps/backend/prisma ./prisma
COPY --from=build /repo/apps/backend/prisma.config.ts ./prisma.config.ts
COPY --from=build /repo/apps/backend/scripts ./scripts
# RDS CA 묶음. 운영 DATABASE_URL이 sslmode=verify-full&sslrootcert=/app/certs/rds-global-bundle.pem 으로 쓴다.
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/certs/rds-global-bundle.pem
# ADD가 만든 폴더는 root 전용 권한이라 node 사용자가 인증서를 못 읽는다. 폴더도 읽을 수 있게 연다.
RUN chmod 755 /app/certs
USER node
EXPOSE 4001
CMD ["node", "dist/main.js"]
