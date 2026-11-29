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
