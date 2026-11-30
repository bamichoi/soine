# [Issue 초안] AWS 첫 운영 배포 (EC2 + Docker Compose + RDS, 최초 관리자 자동 생성)

> 초안이다. 사용자 승인 뒤 GitHub Issue로 만든다. 근거: `docs/adr/ADR-0017-AWS-첫-운영-배포.md`

## 목표

- 초이돌상 고객 웹, 백오피스, 백엔드를 AWS 서울 리전에 처음으로 올려 HTTPS로 접속하고, 백오피스에 로그인할 수 있게 한다.
- 배포할 때 최초 관리자 계정이 없으면 자동으로 만든다(이미 있으면 건너뜀).

## 범위

### 포함 (코드, 개발담당)

1. Dockerfile 3개
   - `apps/backend/Dockerfile`: `pnpm deploy` 기반 운영 이미지. `prisma` CLI·`prisma/migrations`·RDS CA 묶음 포함. root 아닌 사용자.
   - `apps/backoffice/Dockerfile`: Next.js standalone. 빌드 인자 `BACKEND_API_URL`(기본 `http://backend:4001`).
   - `apps/choidolsang-web/Dockerfile`: Next.js standalone. 빌드 인자 `NEXT_PUBLIC_SITE_URL`.
2. 운영 compose와 Caddy (위치 예: `deploy/compose.prod.yml`, `deploy/Caddyfile`)
   - 서비스: `caddy`(80·443만 호스트에 연다), `backend`, `backoffice`, `choidolsang-web`.
   - 주소는 `WEB_HOST`·`ADMIN_HOST`·`API_HOST` 환경변수. Caddy 데이터 볼륨 유지.
   - `restart: unless-stopped`, 로그 크기 제한.
3. EC2 배포 스크립트 (예: `deploy/deploy.sh <이미지 태그>`)
   - SSM `/soine/prod/*` → env 파일(600) → ECR pull → `prisma migrate deploy` → `admin:bootstrap` → `compose up -d` → `/health` 확인.
   - 어느 단계든 실패하면 멈추고 앱을 바꾸지 않는다.
4. 최초 관리자 명령 `admin:bootstrap` (`apps/backend/scripts/bootstrap-admin.mjs`) — **인증 로직, 사람이 확정**
   (방향은 사용자가 정함. 구현은 PR에서 사람이 검토해 확정)
   - 입력(모두 SSM): `INITIAL_ADMIN_EMAIL`(값은 SSM에만, 저장소에 적지 않음), `INITIAL_ADMIN_NAME`=`관리자`,
     `INITIAL_ADMIN_SERVICES`=`choidolsang,goodplace`, `INITIAL_ADMIN_PASSWORD`(사용자가 한 번 넣고 생성 뒤 지움).
   - 마이그레이션 뒤 별도 일회성 명령으로 돌린다. 앱 시작 때 돌리지 않는다.
   - `admin.admins`에 행이 있으면 아무것도 하지 않고 종료 코드 0.
   - 없으면 advisory lock 안에서 계정 + 서비스 권한을 한 트랜잭션으로 만든다. 검증·해시 규칙은 `create-admin.mjs`와 같다.
   - 비밀번호·해시를 출력하지 않는다.
5. 문서: README에 운영 배포 절차, SSM 파라미터 목록(이름만), 도메인 이전 절차 링크.

### 포함 (AWS, 팀장이 사용자 AWS CLI로)

- ECR 저장소 3개(수명 주기: 최근 10개), EC2 `t4g.small`(AL2023 arm64, gp3 30GB, IMDSv2), Elastic IP,
  보안 그룹 `soine-ec2`(80·443) / `soine-rds`(5432 ← `soine-ec2`), 인스턴스 역할(SSM 접속, `/soine/prod/*` 읽기, ECR pull),
  RDS PostgreSQL 17 `db.t4g.micro`(공개 접속 끔, 자동 백업 7일·03~04시 KST, 삭제 방지), AWS Budgets 경보(월 60달러).
- SSH(22)는 열지 않고 키 페어도 만들지 않는다. 접속은 Session Manager만.
- 주소는 임시 sslip.io(`<ip>.sslip.io`, `admin.<ip>.sslip.io`, `api.<ip>.sslip.io`).
- 비밀값(SSM `SecureString`)은 **사용자가 직접** 넣는다. RDS 마스터 비밀번호도 사용자가 정한다.

### 제외

- 도메인 구매·이전(ADR-0017 3절, 별도 Issue).
- `main` 머지 시 자동 배포(GitHub Actions + OIDC, 별도 Issue).
- CloudWatch 경보·로그 수집, DB 사용자 분리, Multi-AZ, RDS 복구 연습(첫 배포 뒤 '나중에 할 일').
- 앱의 인증·세션 코드 변경(`secure` 쿠키, `trust proxy` 그대로).
- 로컬 `compose.yml`, CI(`ci.yml`) 변경.

## 영향 파일

- 새 파일: `apps/backend/Dockerfile`, `apps/backoffice/Dockerfile`, `apps/choidolsang-web/Dockerfile`,
  `deploy/compose.prod.yml`, `deploy/Caddyfile`, `deploy/deploy.sh`, `apps/backend/scripts/bootstrap-admin.mjs`
- 수정: `apps/backend/package.json`(스크립트 `admin:bootstrap` 추가), `README.md`, 필요하면 `.dockerignore`
- 참고(수정 안 함): `apps/backend/src/app.module.ts`, `apps/backend/src/main.ts`, `apps/backoffice/next.config.ts`

## 수락 기준 (Acceptance Criteria)

### 이미지와 로컬 확인

- [ ] 세 이미지가 arm64로 빌드되고, 이미지 안에 `.env` 파일이 없다.
- [ ] 로컬에서 운영 compose + 로컬 PostgreSQL로 띄우면 세 앱이 뜨고 `GET /health`가 `{"status":"ok"}`다.
- [ ] backend 이미지로 `prisma migrate deploy`를 일회성 컨테이너로 돌릴 수 있다.

### 최초 관리자 명령

- [ ] 빈 DB에서 실행하면 계정 1개와 지정한 서비스 권한 행이 생기고, 그 이메일·비밀번호로 백오피스에 로그인된다.
- [ ] 관리자가 이미 1명 이상 있으면 아무것도 바꾸지 않고 종료 코드 0이다(두 번 연속 실행해도 계정은 1개).
- [ ] 이메일 형식·이름 길이·서비스 값·비밀번호 길이(12~128)가 틀리면 아무것도 만들지 않고 0이 아닌 종료 코드.
- [ ] 관리자가 없는데 비밀번호 값이 없으면 실패한다.
- [ ] 출력과 로그에 비밀번호·해시가 없다.
- [ ] 테스트가 위 경우를 확인한다.

### 운영 배포

- [ ] `https://<WEB_HOST>`, `https://<ADMIN_HOST>`, `https://<API_HOST>/health`가 브라우저 경고 없이 열린다. `http://`는 `https://`로 이동한다.
- [ ] 백오피스 로그인 응답의 `soine.admin.sid` 쿠키에 `Secure`, `HttpOnly`가 있고, 새로고침해도 로그인이 유지된다.
- [ ] 최초 관리자로 초이돌상·굿플레이스(정한 권한대로) 백오피스에 들어가고, '내 비밀번호 바꾸기'가 된다.
- [ ] 인터넷에서 RDS 5432, EC2 22, 앱 포트(4000·4001·4002)에 접속되지 않는다.
- [ ] RDS: 공개 접속 꺼짐, 자동 백업 7일, 삭제 방지 켜짐.
- [ ] 비밀값이 저장소·이미지·문서·배포 로그에 없다.
- [ ] 배포 스크립트를 같은 태그로 다시 돌려도 문제없다(마이그레이션 없음, 관리자 건너뜀).
- [ ] 이전 태그로 되돌려 띄울 수 있다.
- [ ] 최초 관리자 생성 뒤 `INITIAL_ADMIN_PASSWORD` 파라미터를 지웠다.

## 테스트 계획

- `bootstrap-admin` 단위/통합 테스트(빈 DB, 이미 있음, 잘못된 입력, 비밀번호 없음).
- 로컬에서 운영 compose 기동 확인.
- 운영 배포 뒤 위 운영 수락 기준을 팀장이 직접 확인(브라우저 개발자 도구로 쿠키 확인, 외부에서 포트 확인).

## 완료 조건

- [ ] 수락 기준 전체 충족
- [ ] 로컬 검증 통과 (lint, format:check, typecheck, test, build)
- [ ] PR 리뷰 승인

## 사람이 확정해야 함

- 최초 관리자 생성(ADR-0017 6절): 방향은 사용자가 정했다(A안, 한 명이라도 있으면 건너뜀, 두 서비스 권한, 마이그레이션 뒤 별도 명령).
  구현 코드는 PR에서 사람이 검토해 확정한다.
- 운영 DB 접속 정보·세션 비밀값은 사용자가 직접 만든다.
