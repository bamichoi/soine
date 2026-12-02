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

## 단델리온 연동 API

단델리온(외부 AI 에이전트 플랫폼)이 초이돌상·굿플레이스 데이터를 바꿀 때 쓰는 전용 API다
(`docs/adr/ADR-0020-단델리온-연동-API.md`, 굿플레이스는 `docs/adr/ADR-0022-단델리온-굿플레이스-연결.md`).
읽기는 단델리온이 운영 RDS의 CDC로 하고, 쓰기만 이 API로 한다.

- 주소: `https://<API_HOST>/integrations/dandelion/v1/<서비스>/...`(공용 `ping`만 `/v1/ping`). 계약은 `packages/api-contract/dandelion.openapi.yaml`.
  경로의 서비스와 서명 키의 서비스가 다르면 403 `service_not_allowed`다(Issue #57).
- 공용 `POST /ping`과 두 서비스 작업을 연다.
  - 초이돌상(C1~C12) `/choidolsang/`: 문의(추가·수정·거절/재개·기록 추가/수정), 예약(만들기·수정·업무 완료·취소환불),
    돌상 컨셉(추가·수정·숨김 삭제).
  - 굿플레이스(G1~G16) `/goodplace/`: 고객(추가·수정), 매물(추가·수정), 미팅(추가·수정·기록 추가/수정·미팅 매물 더하기/빼기·중단/재개),
    계약(진행·수정·계약완료·계약취소). 금액은 만원 단위다. 계약 진행·완료·취소는 수입 숫자를 바꾸고 되돌릴 수 없다.
- 단델리온은 서비스별 명세 `GET /choidolsang/openapi.json`·`GET /goodplace/openapi.json`(같은 HMAC 서명, 그 서비스 작업과 ping만 든
  OpenAPI 3.1 JSON)을 읽어 액션을 등록한다. 명세의 `paths` 키는 `/integrations/dandelion/v1` 뒤 전체 경로다. 이 JSON은
  YAML 계약에서 만든 `apps/backend/src/integrations/dandelion/openapi/dandelion-openapi.generated.json`이다.
  YAML을 고치면 `pnpm --filter @soine/backend openapi:dandelion`으로 다시 만든다(다르면 `pnpm test`가 실패한다).
- 인증은 HMAC 서명(헤더 `X-Dandelion-Key-Id`, `X-Dandelion-Timestamp`, `X-Dandelion-Signature`)이고,
  모든 요청에 `Idempotency-Key`가 필요하다. 키 id 접두사로 서비스가 정해진다(`dnd-choidolsang-*`, `dnd-goodplace-*`).
- 멱등 기록(7일)과 감사 로그(1년)는 `integration` 스키마에 남는다. 감사 로그 화면은 없고 DB에서 조회한다.
- 실제 DB 통합 시험(굿플레이스 정상·재전송·롤백)은 `DANDELION_INTEGRATION_DATABASE_URL`이 있을 때만 돈다
  (`pnpm --filter @soine/backend test:integration`, 마이그레이션을 적용한 버리는 DB). CI는 DB 마이그레이션 작업에서 돌린다.
- 데이터를 바꾸는 요청은 본문 맨 위 `actor: { id, name? }`(실행한 직원, soine 관리자 id)와 선택 `context: { run_id?, action_request_id? }`를
  받아 감사 로그 `actorId`·`actorName`(soine DB 이름)·`runId`·`actionRequestId`에 남긴다(ADR-0021 결정 7). 없는 직원·서비스 권한 없는 직원은 403.
  `actor`는 선택이다. 없으면 단델리온 화면·자동화 실행으로 받고 `actorId`는 비운다(설정 `DANDELION_ACTOR_REQUIRED`는 `false` 유지).

**로컬에서 시험하기**: `apps/backend/.env`에 개발용 비밀(`openssl rand -hex 32`)을 넣고 서명 스크립트로 curl 명령을 만든다.
비밀은 환경변수에서만 읽고 출력하지 않는다.

```bash
# apps/backend/.env: DANDELION_HMAC_DND_CHOIDOLSANG_01=<개발용 hex 64자>
cd apps/backend
set -a && . ./.env && set +a
eval "$(node scripts/dandelion-sign.mjs --method POST --path /integrations/dandelion/v1/ping --curl http://127.0.0.1:4001)"
eval "$(node scripts/dandelion-sign.mjs --method GET --path /integrations/dandelion/v1/choidolsang/openapi.json --curl http://127.0.0.1:4001)"
eval "$(node scripts/dandelion-sign.mjs --method POST --path /integrations/dandelion/v1/choidolsang/inquiries \
  --body '{"inquiredOn":"2026-11-30","content":"돌상 문의"}' --curl http://127.0.0.1:4001)"
```

**운영 비밀**: SSM SecureString `/soine/prod/dandelion/webhook-hmac/<키 id>`(hex 64자)에 두고, `deploy.sh`가 읽어
`backend.env`에 `DANDELION_HMAC_<키 id 대문자>`로 쓴다. 형식이 틀리면 배포가 멈추고, 파라미터가 없으면 연동만 꺼진다(503).
비밀값은 사람이 직접 다루고 채팅·문서·Git에 남기지 않는다.

- 비밀 교체(ADR-0020 3-4): 현재 값을 `<키 id>-previous`에 복사 → 새 값으로 덮어쓰기 → 같은 태그로 재배포
  (`sudo /opt/soine/deploy.sh $(cat /opt/soine/current-tag)`) → 두 값으로 `ping`해 `secretSlot` 0·1 확인 →
  단델리온 비밀 교체 → 감사 로그에 `secretSlot = 1` 요청이 한동안 없으면 `-previous`를 지우고 다시 배포한다.
- 키 끄기(유출 의심 등): `/soine/prod/backend/DANDELION_DISABLED_KEY_IDS`에 키 id를 쉼표로 넣고 재배포한다.
  그 키는 서명이 맞아도 403이다. 유출이면 `-previous` 없이 새 값으로 바꾸거나 새 키 id(`-02`)를 만든다.

## 백오피스 웹 푸시 (ADR-0027)

백오피스 알림(종 목록)을 표준 Web Push(VAPID)로도 보낸다. 백엔드 예약 작업이 10분마다(한국 시각) 알림을 맞추고
새 알림을 그 서비스 권한이 있고 푸시를 켠 관리자의 기기로 하나씩 보낸다. 22~08시에는 보내지 않고 08시에 보낸다.
기기 켜기·시험·끄기는 백오피스 `계정` 페이지 맨 위 카드에서, 관리자별 받을 서비스는 계정 상세에서 바꾼다.

| 환경변수 | 비밀 | 설명 |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | 아니오 | base64url 공개키. `GET /admin/push/config`로 화면에 나간다 |
| `VAPID_PRIVATE_KEY` | 예 | base64url 비밀키. 로그·응답에 쓰지 않는다 |
| `VAPID_SUBJECT` | 아니오 | 선택. 없으면 `BACKOFFICE_URL`의 https 주소(로컬은 운영 백오피스 주소)를 쓴다 |

- 둘 다 없으면 푸시만 꺼지고 앱은 그대로 돈다(`config` 503).
- 로컬: `npx web-push generate-vapid-keys`로 개발용 키를 만들어 `apps/backend/.env`에 넣는다(운영 키와 다른 값).
- 운영: SSM `/soine/prod/web-push/VAPID_PRIVATE_KEY`(SecureString), `/soine/prod/web-push/VAPID_PUBLIC_KEY`(String)를
  사람이 직접 넣고, `deploy.sh`가 `backend.env`에 이어 쓴다. 키를 바꾸면 모든 기기가 다시 켜야 하므로 한 번 만들고 고정한다.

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
