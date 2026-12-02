# ADR-0017: AWS 첫 운영 배포

- 날짜: 2026-11-30
- 상태: 제안
- 작성자: 팀

ADR-0002(도메인과 백오피스 서비스 분기)의 도메인 구조를 그대로 두고, 도메인을 사기 전까지 쓸 임시 주소를 정한다.
ADR-0014(관리자 계정 통합)·ADR-0015(계정 메뉴)의 계정 구조 위에서 최초 관리자를 만드는 방법을 정한다.

## 배경 (Context)

지금까지는 로컬(`compose.yml`의 PostgreSQL + `pnpm dev`)에서만 돌렸다. 처음으로 운영에 올린다.

사용자가 정한 것:

1. AWS 서울 리전(`ap-northeast-2`).
2. EC2 한 대에 Docker Compose로 앱 3개를 띄운다.
   - `apps/backend` (NestJS, 4001)
   - `apps/backoffice` (Next.js, `output: 'standalone'`, 4002)
   - `apps/choidolsang-web` (Next.js, `output: 'standalone'`, 4000)
3. DB는 RDS PostgreSQL 17, 가장 작은 사양.
4. 도메인은 아직 없다. `choidolsang.com` / `admin.choidolsang.com` / `api.choidolsang.com` 구조(ADR-0002)는 유지한다.
5. AWS 작업은 팀장(메인 에이전트)이 사용자가 로그인한 AWS CLI로 한다. 비밀값은 사용자가 직접 넣는다.
6. 최초 관리자 계정을 배포 때 자동으로 만든다. 이메일(아이디)은 사용자가 지정했다
   (저장소가 공개이므로 이 문서에는 적지 않는다. 값은 SSM Parameter Store에 넣는다).

코드에서 확인한 제약:

1. 관리자 세션 쿠키가 운영에서 `secure`다(`apps/backend/src/app.module.ts`, `secure: isProduction`,
   `proxy: isProduction`). `main.ts`는 운영에서 `trust proxy 1`을 켠다. **HTTPS가 없으면 로그인이 안 된다.**
2. 백오피스는 브라우저에서 같은 출처의 `/api/admin/*`만 부르고, Next.js rewrite가 `BACKEND_API_URL`로 넘긴다
   (`apps/backoffice/next.config.ts`). 그래서 세션 쿠키는 백오피스 주소에 붙는다(host-only).
   rewrite 대상은 **빌드 때** `routes-manifest`에 들어가므로 `BACKEND_API_URL`은 이미지 빌드 인자로 넣어야 한다.
3. `apps/choidolsang-web`은 아직 API를 부르지 않는다. `NEXT_PUBLIC_*` 값은 빌드 때 코드에 박힌다.
4. 백엔드가 읽는 환경변수: `NODE_ENV`, `PORT`, `DATABASE_URL`, `ADMIN_SESSION_SECRET`(운영에서 없으면 시작 실패),
   `CHOIDOLSANG_WEB_URL`, `BACKOFFICE_URL`(CORS 허용 출처, 쉼표 구분).
5. ADR-0010으로 `KKIRU_*` 키는 `GOODPLACE_*`로 바뀌었다. **지금 코드는 `GOODPLACE_*`·`KKIRU_*` 키를 하나도 읽지 않는다.**
   운영에 넣을 `GOODPLACE_*` 값은 없다. 생기면 이 규칙(접두사 `GOODPLACE_`)을 따른다.
6. Dockerfile이 아직 없다. 루트에 `.dockerignore`는 있다(`docs`, `.env*` 제외).
7. 헬스 체크는 `GET /health` → `{ status: 'ok' }`.
8. 관리자 계정은 지금 `pnpm --filter @soine/backend admin:create -- <services> <email> <name>`
   (`apps/backend/scripts/create-admin.mjs`)로만 첫 계정을 만든다.
   - `ADMIN_PASSWORD`가 있으면 그 값(12~128자), 없으면 임시 비밀번호를 만들어 **표준 출력에 한 번** 찍는다.
   - 같은 이메일이 있으면(대소문자 무시) **종료 코드 1로 실패**한다. 즉 멱등이 아니다. 배포마다 돌리면 두 번째부터 실패한다.
   - 한 트랜잭션에서 `admin.admins`와 `admin.admin_service_access`에 넣는다. 해시는 argon2id.
9. 마이그레이션은 `prisma migrate deploy`. CI(`.github/workflows/ci.yml`)는 빈 PostgreSQL 17에 전부 적용하고
   `schema.prisma`와 차이가 없는지 본다. 운영 DB는 새로 만드므로 첫 배포는 빈 DB에 전부 적용하는 것과 같다
   (ADR-0015의 옛 테이블 삭제 마이그레이션도 빈 테이블에 적용되므로 따로 백업할 것이 없다).
10. 브랜치 흐름은 작업 브랜치 → `dev` → `main`. `main`이 운영이다.

## 결정 (Decision)

### 1. 구성도

```txt
                 인터넷 (80, 443)
                       |
            [Elastic IP] EC2 t4g.small (Amazon Linux 2023, arm64)
            +-------------------------------------------------------+
            | docker compose (네트워크 soine, 호스트에 열리는 포트는 80·443뿐) |
            |                                                       |
            |  caddy :80 :443  --- 자동 HTTPS(Let's Encrypt)           |
            |    WEB_HOST   -> choidolsang-web:4000                  |
            |    ADMIN_HOST -> backoffice:4002 --(/api/admin/* rewrite)--+
            |    API_HOST   -> backend:4001  <------------------------+  |
            |                                                       |
            |  backend:4001 (NestJS)                                 |
            +---------------------------|---------------------------+
                                        | 5432 (보안 그룹: EC2에서만)
                         RDS PostgreSQL 17 db.t4g.micro (Single-AZ, 공개 접속 끔)
```

- 리버스 프록시는 **Caddy**를 쓴다. 인증서 발급·갱신과 HTTP→HTTPS 이동을 따로 설정하지 않아도 된다.
  Caddy는 `X-Forwarded-Proto: https`를 붙인다.
- 백오피스 로그인 경로: 브라우저 → Caddy(HTTPS) → backoffice → (rewrite, 컨테이너 내부 HTTP) → backend.
  backend는 `trust proxy 1`로 바로 앞(backoffice)의 `X-Forwarded-Proto`를 믿는다. **Caddy가 붙인 `https`가
  backend까지 전달되어 `Secure` 쿠키가 실제로 내려가는지 배포 때 반드시 확인한다**(수락 기준에 넣는다).
- 앱 컨테이너는 호스트 포트를 열지 않는다(`ports` 없이 `expose`만). 밖에서는 Caddy만 보인다.
- Caddy 인증서 저장소(`/data`)는 이름 있는 볼륨으로 둔다. 지우면 다시 발급받아 발급 한도에 걸릴 수 있다.
- 주소는 Caddyfile에 박지 않고 환경변수(`WEB_HOST`, `ADMIN_HOST`, `API_HOST`)로 받는다. 도메인을 사면 값만 바꾼다.

Caddyfile 모양(개발담당이 다듬는다):

```txt
{$WEB_HOST} {
  reverse_proxy choidolsang-web:4000
}
{$ADMIN_HOST} {
  reverse_proxy backoffice:4002
}
{$API_HOST} {
  reverse_proxy backend:4001
}
```

### 2. 도메인이 없는 동안의 HTTPS

**결정(사용자): Elastic IP + sslip.io 임시 주소 + Caddy 자동 인증서로 시작한다.**

Elastic IP가 `3.35.10.20`(예시)이면:

| 용도      | 임시 주소                        | 도메인 산 뒤                |
| --------- | -------------------------------- | --------------------------- |
| 고객 웹   | `3-35-10-20.sslip.io`            | `choidolsang.com`           |
| 백오피스  | `admin.3-35-10-20.sslip.io`      | `admin.choidolsang.com`     |
| API       | `api.3-35-10-20.sslip.io`        | `api.choidolsang.com`       |

- sslip.io는 이름 안의 IP로 응답하는 공개 DNS라 DNS 설정이 필요 없다. ADR-0002의 `admin.`·`api.` 구조를 그대로 흉내 낸다.
- Let's Encrypt가 진짜 인증서를 주므로 브라우저 경고가 없고, 운영 코드(`secure` 쿠키)를 바꾸지 않는다.
- Elastic IP를 쓰는 이유: 인스턴스를 멈췄다 켜도 IP가 바뀌지 않아 주소와 인증서가 유지된다.
- 대체 주소: sslip.io가 응답하지 않거나 인증서 발급 한도에 걸리면 nip.io(`3-35-10-20.nip.io` 꼴)로 바꾼다.
  둘 다 외부 무료 서비스라 장애가 나면 우리 서비스도 접속이 안 된다. **임시로만 쓴다.**

검토한 다른 방법은 "대안"에 적었다(자체 서명 인증서, 운영에서 `secure` 끄기, SSH 터널로 localhost 접속, 도메인 먼저 사기).

### 3. 도메인을 산 뒤 옮기는 방법

1. 도메인을 산다(Route 53 또는 다른 등록 업체). DNS를 Route 53에서 관리하면 호스팅 영역이 월 0.5달러 든다.
2. A 레코드 3개를 Elastic IP로 건다: `choidolsang.com`, `admin.choidolsang.com`, `api.choidolsang.com`.
   (`www.choidolsang.com`을 쓸지는 그때 정한다. 쓰면 Caddy에서 `choidolsang.com`으로 보낸다.)
3. SSM 값을 바꾼다: `WEB_HOST`, `ADMIN_HOST`, `API_HOST`, 백엔드 `CHOIDOLSANG_WEB_URL`, `BACKOFFICE_URL`.
4. `NEXT_PUBLIC_SITE_URL`은 빌드 때 박히므로 `choidolsang-web` 이미지를 다시 빌드한다.
5. Caddy·앱을 다시 띄운다. Caddy가 새 주소의 인증서를 자동으로 받는다.
6. 옛 sslip.io 주소는 한동안 Caddy에서 새 주소로 영구 이동(301/308)시킨 뒤 지운다.
7. 세션 쿠키는 주소(host)에 묶여 있으므로 **모든 관리자가 다시 로그인한다.** 미리 알린다.

### 4. 보안 그룹과 접속

| 보안 그룹  | 들어오는 규칙                                   | 비고                                  |
| ---------- | ----------------------------------------------- | ------------------------------------- |
| `soine-ec2` | TCP 80, 443 ← `0.0.0.0/0`, `::/0`              | Caddy만 받는다                        |
| `soine-ec2` | TCP 22: **열지 않는다** (확정)                  | 접속은 SSM Session Manager만         |
| `soine-rds` | TCP 5432 ← 보안 그룹 `soine-ec2`만              | IP가 아니라 보안 그룹으로 지정        |

- RDS는 `PubliclyAccessible=false`. 인터넷에서 DB로 바로 들어갈 길을 두지 않는다.
- 서버 접속은 **SSM Session Manager**로 한다. Amazon Linux 2023에는 SSM Agent가 들어 있고, 인스턴스 역할에
  `AmazonSSMManagedInstanceCore`를 붙이면 22번 포트 없이 접속한다. 접속 기록도 남는다.
- SSH는 쓰지 않는다(확정). 키 페어도 만들지 않는다. 필요해지면 이 ADR을 고쳐 사용자 공인 IP `/32` 하나만 여는 것을 검토한다.
- 로컬에서 운영 DB를 봐야 할 때는 Session Manager 포트 포워딩(EC2 경유)으로만 연다. RDS 보안 그룹은 바꾸지 않는다.
- EC2는 IMDSv2만 허용한다(`HttpTokens=required`).

### 5. 비밀값 보관

- **SSM Parameter Store**의 `SecureString`(기본 키 `aws/ssm`)에 둔다. 경로는 `/soine/prod/...`.
- 비밀값은 **사용자가 직접** `aws ssm put-parameter`(또는 콘솔)로 넣는다. 팀장·에이전트는 값을 보지도 적지도 않는다.
  명령 기록에 남지 않게 콘솔 입력이나 파일 입력(`file://`, 넣은 뒤 지움)을 권한다.
- EC2 인스턴스 역할은 `ssm:GetParametersByPath`(`/soine/prod/*`)와 `kms:Decrypt`(`aws/ssm`)만 가진다.
- 배포 스크립트가 시작할 때 값을 읽어 EC2의 env 파일(`/opt/soine/env/*.env`, 권한 600, root 소유)로 쓰고
  compose가 `env_file`로 읽는다. 이 파일은 저장소에 없고, 이미지에도 넣지 않는다.

| 이름(예)                                  | 비밀 | 쓰는 곳          | 비고                                      |
| ----------------------------------------- | ---- | ---------------- | ----------------------------------------- |
| `/soine/prod/backend/DATABASE_URL`        | 예   | backend, 마이그레이션 | 비밀번호 포함. SSL 설정 포함(아래)        |
| `/soine/prod/backend/ADMIN_SESSION_SECRET` | 예  | backend          | 32바이트 이상 무작위                       |
| `/soine/prod/backend/CHOIDOLSANG_WEB_URL` | 아니오 | backend        | `https://<WEB_HOST>`                       |
| `/soine/prod/backend/BACKOFFICE_URL`      | 아니오 | backend        | `https://<ADMIN_HOST>`                     |
| `/soine/prod/caddy/WEB_HOST` 등 3개       | 아니오 | caddy          |                                           |
| `/soine/prod/bootstrap/INITIAL_ADMIN_*`   | 일부 | 최초 관리자 명령 | 6절. 만든 뒤 비밀번호 값은 지운다          |
| `/soine/prod/web-push/VAPID_PRIVATE_KEY`  | 예 (SecureString) | backend | ADR-0027 9절. base64url 43자. 없으면 푸시만 꺼짐 |
| `/soine/prod/web-push/VAPID_PUBLIC_KEY`   | 아니오 (String) | backend, 화면(공개키) | ADR-0027 9절. base64url 87자. 비밀키와 함께 둔다 |

- `NODE_ENV=production`, `PORT=4001`은 비밀이 아니므로 compose 파일에 둔다.
- `BACKEND_API_URL=http://backend:4001`은 백오피스 **빌드 인자**다(배경 2). compose 서비스 이름이 고정이라 주소가 바뀌지 않는다.
- RDS 마스터 비밀번호는 RDS가 Secrets Manager로 관리하는 방식(`--manage-master-user-password`)도 있지만,
  자동 교체되면 `DATABASE_URL`이 깨지므로 첫 배포에서는 쓰지 않는다. 사용자가 정한 비밀번호를 SSM에 넣는다.
- RDS PostgreSQL 17은 기본으로 SSL을 강제한다(`rds.force_ssl=1`). `pg`(Prisma adapter, connect-pg-simple,
  create-admin 스크립트 모두 `pg`)가 RDS 인증서를 검증할 수 있도록 RDS CA 묶음을 이미지에 넣고 연결 문자열에서
  검증 모드로 쓰는 것을 기본안으로 한다. 정확한 설정은 개발담당이 세 곳 모두 접속되는지 확인해 정한다.

### 6. 최초 관리자 자동 생성 (사람이 확정해야 함)

인증 로직이므로 사람이 확정한다. 2026-11-30 사용자가 아래 방향을 정했다:
비밀번호는 A안(SSM에 한 번 넣고 만든 뒤 지움), 이메일은 SSM에만 둠, 표시 이름 '관리자', 관리자가 한 명이라도 있으면 건너뜀,
두 서비스 권한 모두, 마이그레이션 뒤 별도 명령. 구현 코드(검증·트랜잭션·잠금)는 PR에서 사람이 검토해 확정한다.

#### 6-1. 입력

| 환경변수                  | 비밀 | 값(결정)                             |
| ------------------------- | ---- | ------------------------------------ |
| `INITIAL_ADMIN_EMAIL`     | 아니오(로그인 아이디라 공개 저장소에는 적지 않음) | 사용자가 지정한 이메일. **SSM에만 둔다**. 저장소·문서에 값을 적지 않는다 |
| `INITIAL_ADMIN_NAME`      | 아니오 | `관리자`                             |
| `INITIAL_ADMIN_SERVICES`  | 아니오 | `choidolsang,goodplace`              |
| `INITIAL_ADMIN_PASSWORD`  | 예   | 12~128자. 사용자가 SSM에 직접 넣는다 |

- 이메일은 **코드에 박지 않고 환경변수로 받는다.** 코드에 박으면 공개 저장소에 관리자 로그인 아이디가 드러나고,
  운영자가 바뀔 때 코드를 고쳐야 한다.
- 검증 규칙은 `create-admin.mjs`와 같다(이메일 형식·254자, 이름 1~100자, 서비스 허용 목록, 비밀번호 12~128자).
  값이 하나라도 틀리면 **아무것도 만들지 않고 실패**하며 배포를 멈춘다.

#### 6-2. 비밀번호 정하는 방법

| 선택지 | 내용 | 평가 |
| ------ | ---- | ---- |
| A. 환경변수로 한 번만 받기 (**결정**) | 사용자가 SSM `SecureString`에 넣고, 계정을 만든 뒤 그 파라미터를 지운다. 첫 로그인 뒤 '내 비밀번호 바꾸기'(ADR-0015)로 바꾼다 | 지금 코드(`ADMIN_PASSWORD`)와 같은 방식이라 새 인증 흐름이 없다. 평문이 SSM·env 파일에 잠깐 있으므로 만든 뒤 지우는 절차가 필요하다 |
| B. 해시만 받기 | 사용자가 로컬에서 argon2id 해시를 만들어 `INITIAL_ADMIN_PASSWORD_HASH`로 넣는다 | 서버에 평문이 전혀 없다. 해시 만드는 도구를 따로 줘야 하고, 잘못된 해시를 넣으면 로그인이 안 된다 |
| C. 임시 비밀번호 생성 후 출력 | 지금 `create-admin.mjs`가 비밀번호 없을 때 하는 방식 | 배포 로그(SSM Run Command 출력, docker 로그)에 평문이 남는다. 자동 배포에서는 쓰지 않는다 |
| D. 첫 로그인 때 정하기 | 비밀번호 없는 계정을 만들고 처음 들어온 사람이 정한다 | 그 사이 주소를 아는 누구나 먼저 정할 수 있다. 막으려면 설정 토큰·새 API·새 화면이 필요하다. 범위가 크다 |

사용자 결정: **A**. 사용자가 `INITIAL_ADMIN_PASSWORD`를 SSM에 한 번 넣고, 계정이 만들어진 것을 확인하면 그 값을 지운다.
첫 로그인 뒤 '내 비밀번호 바꾸기'로 바꾼다. B·C·D는 쓰지 않는다.

#### 6-3. 멱등 규칙

- **`admin.admins`에 행이 하나라도 있으면 만들지 않고 성공(종료 코드 0)으로 끝낸다.** "건너뜀"과 건수만 출력한다.
- 이메일이 같은지가 아니라 "관리자가 한 명이라도 있는지"로 본다. 이유:
  1. 이 명령의 목적은 "로그인할 사람이 아무도 없는 상태"를 없애는 것이다.
  2. 운영 중에 첫 관리자 이메일을 바꾸거나 계정을 지워도 배포가 그 계정을 되살리지 않는다.
  3. ADR-0015에서 자기 자신은 지울 수 없으므로, 한 번 만든 뒤 관리자가 0명이 되는 일은 정상 경로로는 없다.
- 동시에 두 번 돌아도 하나만 만들도록 트랜잭션 안에서 advisory lock(`pg_advisory_xact_lock`)을 잡고 확인한다.
- 만들 때는 `create-admin.mjs`와 같이 `admin.admins` + `admin.admin_service_access`를 한 트랜잭션으로 넣는다.
- 기존 `admin:create`는 그대로 둔다(수동으로 계정을 더 만들 때 쓰고, 중복이면 실패). 최초 관리자용으로
  **별도 명령**(예: `admin:bootstrap`, `scripts/bootstrap-admin.mjs`)을 만든다. 검증·해시 규칙은 두 스크립트가 같게 유지한다.
- 출력에 비밀번호·해시를 찍지 않는다.

#### 6-4. 서비스 권한

- 결정: **두 서비스 모두**(`choidolsang,goodplace`). 첫 관리자는 운영자 본인이고 두 서비스를 함께 운영한다.
  ADR-0015에서 로그인한 관리자는 누구나 모든 계정을 관리하므로, 한 서비스만 줘도 나중에 스스로 권한을 더할 수 있다.
  다만 처음부터 둘 다 주면 그 단계가 없다.

#### 6-5. 실행 시점

- **마이그레이션 뒤 별도 일회성 명령**으로 돌린다(배포 순서 7절의 4단계). 앱 시작 때 돌리지 않는다.
- 앱 시작 때 돌리지 않는 이유:
  1. 실행 중인 backend 컨테이너 환경에 `INITIAL_ADMIN_PASSWORD`가 계속 남는다.
  2. 재시작할 때마다 인증 관련 쓰기 코드가 돈다. 실패하면 앱 전체가 뜨지 않는다.
  3. 나중에 컨테이너를 여러 개 띄우면 동시에 돈다.
- 첫 계정이 만들어진 것을 확인하면 사용자가 `/soine/prod/bootstrap/INITIAL_ADMIN_PASSWORD`를 지운다.
  비밀번호 값이 없으면 명령은 "관리자가 있으면 건너뜀"만 확인하고, 관리자가 없는데 값도 없으면 실패한다.

### 7. 이미지 빌드와 배포 순서

#### 7-1. 빌드 위치: ECR에 올린다 (추천)

- 첫 배포: 사용자 Mac(Apple Silicon, arm64)에서 `docker build` → **ECR**에 push → EC2는 pull만 한다.
- 나중(자동 배포): GitHub Actions가 빌드해 ECR에 push한다(11절).
- EC2에서 빌드하지 않는 이유:
  1. t4g.small(메모리 2GB)에서 Next.js 앱 2개와 NestJS를 `pnpm install` + `build`하면 메모리가 모자라
     운영 중인 앱까지 느려지거나 죽을 수 있다. 빌드를 위해 인스턴스를 키우면 상시 비용이 는다.
  2. 운영 서버에 소스, 빌드 도구, 개발 의존성이 남는다.
  3. 같은 이미지를 다시 띄울 수 있어 되돌리기가 쉽다(이전 태그 pull).
- 인스턴스를 arm64(t4g)로 고르는 이유: 같은 사양에서 x86(t3)보다 싸고, Mac에서 만든 이미지가 그대로 맞는다.
  `argon2` 같은 네이티브 모듈도 같은 아키텍처에서 빌드된다.
- 태그는 git 커밋 해시(짧은 것)를 쓴다. `latest`만 쓰지 않는다. 운영에는 `main`에서 빌드한 이미지만 올린다.
- ECR 저장소 3개(`soine/backend`, `soine/backoffice`, `soine/choidolsang-web`). 수명 주기 정책으로 최근 10개만 남긴다.

#### 7-2. 이미지 (개발담당이 만든다)

- backend: `pnpm deploy`로 의존성을 모은 운영 이미지. `prisma` CLI와 `prisma/migrations`를 넣는다(마이그레이션·최초 관리자 명령을 같은 이미지로 돌린다).
- backoffice, choidolsang-web: Next.js standalone 출력(`.next/standalone` + `.next/static` + `public`).
- 모두 Node 22, root가 아닌 사용자로 실행. `.env` 파일을 이미지에 넣지 않는다(`.dockerignore`가 이미 막는다).

#### 7-3. 배포 순서 (EC2에서, 배포 스크립트 하나로)

1. SSM에서 값을 읽어 env 파일을 쓴다.
2. ECR 로그인 → 이번 태그 이미지 3개 pull.
3. **마이그레이션**: `docker compose run --rm backend <prisma migrate deploy>` (일회성 컨테이너).
   실패하면 여기서 멈추고 앱을 바꾸지 않는다.
4. **최초 관리자**: `docker compose run --rm backend <admin:bootstrap>` (6절). 이미 있으면 건너뛴다.
5. 앱 재시작: `docker compose up -d` (backend → backoffice → choidolsang-web 순, caddy는 바뀐 게 있을 때만).
6. 확인: `https://<API_HOST>/health`가 `ok`, 백오피스 로그인 화면이 열린다. 실패하면 이전 태그로 5단계를 다시 한다.

- 서버가 한 대라 재시작하는 몇 초 동안 접속이 끊긴다. 지금 규모에서는 받아들인다.
- 마이그레이션은 이전 코드가 잠깐 새 스키마로 도는 것을 견디도록 쓴다(열·테이블 삭제는 다음 배포로 나눈다).
  지우는 마이그레이션은 배포 전에 RDS 수동 스냅샷을 찍는다(8절).
- 각 컨테이너는 `restart: unless-stopped`, 로그는 `json-file`에 `max-size`·`max-file`로 크기를 제한한다.

### 8. 백업

- RDS 자동 백업을 켠다. 보관 **7일**, 백업 시간 매일 03:00~04:00 KST(UTC 18:00~19:00), 유지 보수 시간은 그 뒤로.
- 삭제 방지(`DeletionProtection`)를 켜고, 지울 때는 최종 스냅샷을 남긴다.
- 데이터를 지우거나 열을 없애는 마이그레이션을 배포하기 전에는 수동 스냅샷을 찍는다(ADR-0015 결정 5와 같은 원칙).
- 복구 연습은 첫 배포 범위에 넣지 않고 '나중에 할 일'(11절)로 둔다.
- EC2에는 지킬 데이터가 없다(Caddy 인증서는 다시 받을 수 있다). EC2 백업은 하지 않는다.

### 9. 리소스 사양

| 리소스 | 사양 |
| ------ | ---- |
| EC2 | `t4g.small`(2 vCPU, 2GB), Amazon Linux 2023 arm64, EBS gp3 30GB, 스왑 2GB |
| Elastic IP | 1개 |
| RDS | PostgreSQL 17, `db.t4g.micro`, gp3 20GB(자동 확장 상한 50GB), Single-AZ, 공개 접속 끔 |
| ECR | 저장소 3개 |
| SSM Parameter Store | Standard 파라미터 |
| 네트워크 | 기본 VPC. EC2는 퍼블릭 서브넷, RDS는 기본 서브넷 그룹(공개 접속 끔으로 막는다) |

- `t4g.micro`(1GB)는 Node 앱 3개 + Caddy에 빠듯해 `t4g.small`로 한다. 메모리가 남으면 줄이는 것을 재검토한다.
- 비용 경보: AWS Budgets로 월 60달러 넘으면 메일을 받는다(확정).
- 사양은 EC2 `t4g.small`, RDS `db.t4g.micro`로 확정한다.
- RDS 마스터 비밀번호는 사용자가 정해 SSM(`DATABASE_URL`)에 넣는다(확정, 5절).

### 10. 관리자 자동 생성 외의 인증 관련 변경 없음

- 운영 코드의 `secure` 쿠키, `trust proxy`, 세션 설정은 바꾸지 않는다. HTTPS로 맞춘다.

### 11. 나중에 할 일

1. `main` 머지 시 자동 배포: GitHub Actions에서 CI 통과 → arm64 이미지 빌드 → ECR push → SSM Run Command로
   EC2의 배포 스크립트 실행. AWS 접근은 OIDC로 받은 역할을 쓰고 장기 액세스 키를 저장소에 두지 않는다.
   저장소가 공개이므로 배포 워크플로는 `main` push에서만 돌고 PR(포크)에서는 돌지 않게 한다(별도 ADR 또는 Issue).
   → 2026-11-30 구현(#37): `.github/workflows/deploy.yml`, OIDC 역할 `soine-github-deploy`(신뢰 조건 `repo:bamichoi/soine:ref:refs/heads/main`).
2. 도메인 구매와 이전(3절).
3. CloudWatch 경보(EC2 상태 확인, RDS CPU·저장 공간), 컨테이너 로그를 CloudWatch Logs로 보내기.
4. DB 사용자 분리: 앱은 DML만 가진 사용자, 마이그레이션은 DDL 권한 사용자.
5. 복구 연습: 첫 배포 뒤 한 번, 자동 백업에서 새 RDS 인스턴스로 시점 복원을 해 보고 확인한 뒤 지운다.
6. 트래픽이 늘거나 중단을 줄여야 하면 RDS Multi-AZ, 서버 2대 + 로드 밸런서를 재검토한다.

## 대안 (Alternatives)

1. 도메인 없는 동안: 자체 서명 인증서로 IP 주소에 HTTPS.
2. 도메인 없는 동안: 운영에서도 `secure: false`로 HTTP 운영.
3. 도메인 없는 동안: 백오피스를 SSH/Session Manager 터널로 `http://localhost`에서만 열기.
4. 도메인을 먼저 사고 배포.
5. EC2에서 직접 `git pull` + 빌드.
6. ECS Fargate + ALB, 또는 App Runner.
7. Lightsail(인스턴스 + 관리형 DB).
8. 비밀값을 Secrets Manager에 보관.
9. RDS 대신 EC2의 Docker PostgreSQL.
10. 최초 관리자를 앱 시작 때 만들기, 첫 로그인 때 비밀번호 정하기(6절 표의 C, D).

## 대안 기각 이유

1. 브라우저 경고가 뜨고 관리자가 경고를 무시하는 습관이 생긴다. 고객 웹에는 쓸 수 없다.
2. 관리자 세션 쿠키가 평문으로 오간다. 보안 설정을 운영에서 끄는 코드 분기가 생긴다.
3. 백오피스는 운영자만 쓸 수 있지만 고객 웹·API 확인이 안 되고, 매번 터널을 열어야 한다.
   급하면 임시로 쓸 수 있는 방법으로만 남긴다.
4. 가장 깔끔하다(연 1~2만 원대). 사용자 결정: 임시 sslip.io 주소로 시작하고, 도메인은 나중에 사서 3절대로 옮긴다.
5. 7-1 참고(메모리, 서버에 소스와 빌드 도구가 남음).
6. ALB만 월 20달러 이상이고 설정할 것이 많다. 서버 한 대로 충분한 규모다(사용자 결정: EC2 + compose).
7. 값은 비슷하거나 싸지만 사용자가 EC2 + RDS로 정했고, 나중에 ECR·SSM·OIDC 배포와 묶기 쉬운 쪽을 고른다.
8. 비밀 하나에 월 0.4달러이고 자동 교체가 장점이지만, 지금은 교체 기능을 쓰지 않는다. Parameter Store로 충분하다.
9. 사용자 결정: RDS. 자동 백업·시점 복원을 직접 만들 필요가 없다.
10. 6-2, 6-5 참고.

## 영향 (Consequences)

### 장점

1. 도메인 없이도 진짜 HTTPS로 운영 코드를 그대로 쓴다. 도메인을 사면 값만 바꾼다.
2. DB가 인터넷에 열리지 않고, SSH 포트도 열지 않는다.
3. 비밀값이 저장소·이미지·문서에 없다.
4. 배포 순서가 정해져 있어(마이그레이션 → 최초 관리자 → 재시작) 자동 배포로 그대로 옮길 수 있다.
5. 배포마다 최초 관리자 명령을 돌려도 안전하다(멱등).

### 단점/리스크

1. sslip.io가 멈추면 접속이 끊긴다(임시 주소 기간 동안).
2. 서버 한 대, DB Single-AZ라 장애 때 복구까지 접속이 안 된다.
3. 배포 중 몇 초 끊긴다.
4. 최초 관리자 비밀번호 평문이 SSM과 EC2 env 파일에 잠깐 있다. 지우는 절차를 빠뜨리면 남는다.
5. Caddy → backoffice → backend 두 단계 프록시에서 `X-Forwarded-Proto`가 제대로 전달되지 않으면
   `Secure` 쿠키가 내려가지 않아 로그인이 안 된다.
6. 도메인을 옮길 때 모든 관리자가 다시 로그인한다.
7. 첫 배포는 사용자 Mac에서 빌드하므로 빌드 환경이 사람마다 다를 수 있다(자동 배포에서 해소).

## 비용 (Cost)

### 산정 기준

1. 서울 리전 온디맨드 요금, 한 달 730시간, 2026년 기준 공개 요금의 근삿값. 실제 금액은 AWS 요금 계산기로 다시 확인한다.
2. 무료 플랜·크레딧은 계정마다 달라 넣지 않았다.
3. 트래픽은 월 수 GB 수준(데이터 전송 무료 한도 안)으로 가정한다.

### 예상 비용

1. 월 고정비:
   - EC2 `t4g.small`: 약 15달러
   - EBS gp3 30GB: 약 3달러
   - 퍼블릭 IPv4(Elastic IP) 1개: 약 3.7달러
   - RDS `db.t4g.micro` Single-AZ: 약 18~19달러
   - RDS gp3 20GB: 약 2.5~3달러
   - 소계: 약 42~44달러
2. 월 변동비:
   - ECR 저장(이미지 수 GB): 1달러 미만
   - RDS 백업: 보관 7일, DB 크기 이하이면 추가 없음
   - SSM Parameter Store Standard, Session Manager: 없음
   - 데이터 전송: 무료 한도 안이면 없음
3. 월 합계(예상): **약 45달러(약 6만 원대)**. 도메인을 사면 연 1~2만 원대 + Route 53 월 0.5달러.

### 민감도/변동 조건

1. 메모리가 모자라 `t4g.medium`으로 올리면 EC2가 약 2배(+15달러).
2. RDS Multi-AZ로 바꾸면 RDS 비용이 약 2배.
3. 백업 보관 기간을 늘리거나 DB가 커지면 백업 저장 비용이 생긴다.
4. 달러 요금이라 환율에 따라 원화 금액이 바뀐다. 요금 변경이나 사양 변경 때 다시 계산한다.

## 완화 전략

1. 배포 확인 항목에 "백오피스 로그인 응답에 `Secure` 쿠키가 있고 새로고침해도 로그인이 유지된다"를 넣는다.
2. 최초 관리자 비밀번호 파라미터를 지우는 것을 배포 체크리스트에 넣고, 지운 뒤 첫 로그인에서 비밀번호를 바꾼다.
3. RDS 삭제 방지, 자동 백업 7일, 지우는 마이그레이션 전 수동 스냅샷.
4. 이미지를 커밋 해시 태그로 남겨 이전 태그로 바로 되돌린다.
5. AWS Budgets 경보로 예상 밖 비용을 일찍 안다.
6. 임시 주소 기간을 짧게 한다(도메인 구매를 미루지 않는다).

## 적용 범위 (Scope)

- 새로 만들 것: 앱 3개의 Dockerfile, 운영 `compose`(예: `deploy/compose.prod.yml`), Caddyfile, EC2 배포 스크립트,
  최초 관리자 명령(`apps/backend/scripts/bootstrap-admin.mjs`, `admin:bootstrap`), 운영 배포 문서(README 또는 `docs/`).
- AWS: EC2, Elastic IP, 보안 그룹 2개, RDS, ECR, SSM Parameter Store, IAM 인스턴스 역할(팀장이 AWS CLI로 만든다).
- 바꾸지 않는 것: 앱의 인증·세션 코드, 로컬 개발용 `compose.yml`, CI(`ci.yml`).
- 초이돌상과 굿플레이스는 같은 backend·RDS 인스턴스를 쓰지만 스키마(`choidolsang`, `goodplace`, `admin`) 분리는 그대로다.

## 롤백/재검토 조건

1. 도메인을 사면 3절대로 옮기고 이 ADR의 임시 주소 부분을 정리한다.
2. 메모리 부족, 잦은 장애, 무중단 배포가 필요해지면 서버 사양·대수, Multi-AZ, ECS를 재검토한다.
3. 관리자가 늘어 첫 관리자 명령이 필요 없어지면(관리자가 계속 1명 이상) 배포 순서에서 빼는 것을 검토한다.
4. 되돌리기: 이미지는 이전 태그로 다시 띄운다. 스키마는 수동 스냅샷 또는 시점 복원으로 되돌린다.
