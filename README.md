# soine

초이돌상(choidolsang) 서비스와 굿플레이스(goodplace) 운영 도구를 담은 모노레포입니다.

## 구조

```txt
apps/
  choidolsang-web/   # Next.js — choidolsang.com (고객용)
  backoffice/        # Next.js — admin.choidolsang.com (/choidolsang, /goodplace)
  backend/           # NestJS — api.choidolsang.com
packages/
  api-contract/      # OpenAPI 스펙/생성 타입
  shared/            # 공통 타입/유틸(비즈니스 로직 금지)
docs/
  adr/               # 의사결정 기록(ADR)
  templates/         # 문서 템플릿
.github/             # PR/Issue 템플릿
```

## 기술 스택

- pnpm 10 workspace, Node 22
- Next.js 16, React 19, Tailwind CSS 4
- NestJS 11, Prisma 7, PostgreSQL 17
- Biome 2 (lint/format)

## 로컬 실행

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
pnpm db:up            # PostgreSQL (127.0.0.1:5433)
pnpm db:migrate       # Prisma 마이그레이션
pnpm dev              # choidolsang-web(4000), backend(4001), backoffice(4002)
```

개별 실행:

```bash
pnpm dev:choidolsang-web
pnpm dev:backoffice
pnpm dev:backend
```

## 백오피스 관리자 계정

관리자 계정은 하나로 두고, 계정마다 쓸 수 있는 서비스(초이돌상·굿플레이스)가 있다
(`docs/adr/ADR-0014-관리자-계정-통합과-서비스별-권한.md`, `docs/adr/ADR-0015-관리자-계정-메뉴.md`).

첫 계정은 스크립트로 만들고, 그 뒤로는 백오피스 '계정' 메뉴(`/choidolsang/accounts`, `/goodplace/accounts`,
두 곳 모두 전체 계정)에서 계정 만들기·이름 수정·서비스 권한·비밀번호 재설정·잠금 풀기·삭제를 한다.
내 비밀번호는 헤더의 내 이름 메뉴에서 바꾼다.

```bash
# 계정을 만들고 서비스 권한을 준다. services: choidolsang, goodplace 또는 쉼표로 여러 개
pnpm --filter @soine/backend admin:create -- <services> <email> <name>
pnpm --filter @soine/backend admin:create -- choidolsang,goodplace <email> <name>

# 비밀번호를 정해 주려면(12-128자). 없으면 임시 비밀번호를 한 번만 출력한다.
ADMIN_PASSWORD='...' pnpm --filter @soine/backend admin:create -- <services> <email> <name>
```

- 이메일이 이미 있으면(대소문자 무시) 실패한다. 기존 계정의 권한은 '계정' 메뉴에서 바꾼다.
- 자기 자신 삭제, 자기 계정에서 지금 보고 있는 서비스 권한 빼기, 권한 0개는 막힌다.
- 로그인 화면에서 고른 서비스 권한이 없으면 로그인되지 않는다. 권한이 두 개 이상이면 헤더에서 서비스를 전환한다.

## 운영 배포

EC2 한 대에서 Docker Compose로 앱 3개와 Caddy(자동 HTTPS)를 띄우고, DB는 RDS를 쓴다
(`docs/adr/ADR-0017-AWS-첫-운영-배포.md`). 파일은 `apps/*/Dockerfile`, `deploy/`에 있다.

**자동 배포(CD)**: `main`에 머지되면 `.github/workflows/deploy.yml`이 이미지 3개를 arm64로 빌드해 ECR에 올리고
(태그: 커밋 해시), SSM으로 EC2에 배포 파일을 올린 뒤 `deploy.sh <태그>`를 돌린다. 실패하면 Actions가 실패로 남고
운영은 이전 컨테이너 그대로다. AWS는 OIDC 역할 `soine-github-deploy`(이 저장소 `main`에서만)로 인증하며,
저장소 시크릿 `AWS_DEPLOY_ROLE_ARN`과 변수 `SOINE_EC2_INSTANCE_ID`, `SOINE_WEB_HOST`를 쓴다. Actions 화면에서 수동 실행도 된다.
아래는 같은 일을 손으로 할 때의 순서다.

1. 이미지 빌드(저장소 루트에서, arm64)와 ECR push. 태그는 `main`의 커밋 해시를 쓴다.

   ```bash
   TAG=$(git rev-parse --short HEAD)
   REGISTRY=<계정>.dkr.ecr.ap-northeast-2.amazonaws.com
   docker build --platform linux/arm64 -f apps/backend/Dockerfile -t $REGISTRY/soine/backend:$TAG .
   docker build --platform linux/arm64 -f apps/backoffice/Dockerfile -t $REGISTRY/soine/backoffice:$TAG .
   docker build --platform linux/arm64 -f apps/choidolsang-web/Dockerfile \
     --build-arg NEXT_PUBLIC_SITE_URL=https://<WEB_HOST> -t $REGISTRY/soine/choidolsang-web:$TAG .
   # 세 이미지를 docker push 한다. Next.js 이미지 두 개를 동시에 빌드하면 메모리가 모자랄 수 있다.
   ```

2. 설정값은 SSM Parameter Store `/soine/prod/{backend,caddy,bootstrap}/<키>`에 둔다. 키 목록과 설명은
   `deploy/.env.example`. 비밀값은 사람이 직접 넣고 저장소·문서에 적지 않는다.
3. EC2의 `/opt/soine/`에 `deploy/deploy.sh`, `deploy/compose.prod.yml`, `deploy/Caddyfile`을 두고 실행한다.

   ```bash
   sudo /opt/soine/deploy.sh <TAG>
   ```

   SSM → env 파일(600) → 이미지 pull → `prisma migrate deploy` → 최초 관리자(`admin:bootstrap`) →
   `docker compose up -d` → `https://<API_HOST>/health` 순서로 돌고, 어느 단계든 실패하면 멈춘다.
   되돌릴 때는 이전 태그로 다시 실행한다(마지막 성공 태그: `/opt/soine/current-tag`).
4. 첫 배포 뒤 최초 관리자로 로그인되는지 확인하고, SSM의 `/soine/prod/bootstrap/INITIAL_ADMIN_PASSWORD`를
   지운 다음 '내 비밀번호 바꾸기'로 비밀번호를 바꾼다.

- 최초 관리자 명령(`pnpm --filter @soine/backend admin:bootstrap`)은 관리자가 한 명이라도 있으면 아무것도 하지 않는다.
- 시연용 임시 데이터(`pnpm --filter @soine/backend seed:demo`)는 배포 때 돌지 않는다. EC2에서 한 번만 돌리며,
  업무 데이터가 이미 있으면 아무것도 하지 않는다(관리자 계정은 건드리지 않음):
  `cd /opt/soine && sudo SOINE_IMAGE_REGISTRY=<ECR 주소> SOINE_IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yml run --rm --no-deps seed-demo`
- 도메인을 사면 SSM의 주소 값을 바꾸고 `choidolsang-web` 이미지를 다시 빌드한다(ADR-0017 3절).

## 검증

```bash
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build
```

## 브랜치 흐름

```txt
작업 브랜치 (feat/*, fix/*, chore/*, docs/*)
  → dev   (개발 통합, PR로 머지)
  → main  (운영, dev → main PR로만 반영)
```

## 문서

1. 팀 규칙: `AGENTS.md`
2. 의사결정: `docs/adr/`
3. PR 템플릿: `.github/pull_request_template.md`
