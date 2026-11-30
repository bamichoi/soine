# [Issue 초안] 단델리온 연동 API (1차: 초이돌상 쓰기 + 두 서비스 공통 구조)

> 초안이다. 사용자 승인 뒤 GitHub Issue로 만든다.
> 근거: `docs/adr/ADR-0020-단델리온-연동-API.md` (상태: 제안)
> **사람이 확정해야 함**: 인증(HMAC·키·SSM), 멱등 저장, 데이터를 바꾸는 엔드포인트 목록. 구현 코드도 사람이 직접 검토한다.
> 사용자 결정(2026-11-30, ADR "사용자 결정 목록" D-1~D-18)을 반영했다.

## 목표

- 단델리온이 soine 초이돌상 데이터를 바꿀 때 쓰는 전용 API `/integrations/dandelion/v1`를 연다.
- 모든 변경은 기존 서비스 계층을 거치고, 한 요청은 한 트랜잭션에서 끝난다(실패하면 아무것도 바뀌지 않는다).
- HMAC 서명으로 키를 확인하고, 키 하나는 서비스 하나만 쓴다. 서명·멱등·키별 서비스 구분은 초이돌상·굿플레이스 공통 구조로 만든다.
- 같은 `Idempotency-Key`로 다시 보내도 두 번 바뀌지 않는다.
- 누가(키 id) 무엇을 언제 바꿨는지 감사 로그로 남긴다.

## 범위

### 포함

1. **엔드포인트** (접두사 `/integrations/dandelion/v1` 생략, ID는 내부 UUID). 모두 1차에 연다.

   | # | 메서드·경로 | 동작 | 잠금 | 되돌림 | 기존 서비스 메서드 |
   | --- | --- | --- | --- | --- | --- |
   | P1 | `POST /ping` | 서명 확인만, 아무것도 안 바꿈(두 서비스 키 모두) | - | - | - |
   | C1 | `POST /inquiries` | 문의 추가(대기) | - | 거절로 정리 | `ChoidolsangInquiriesService.create` |
   | C2 | `PUT /inquiries/{inquiryId}` | 문의 선택 항목 전체 교체 | `expectedUpdatedAt` | 가능 | `update` |
   | C3 | `POST /inquiries/{inquiryId}/status` | 거절(`rejected`, 사유 필수)·재개(`pending`) | `expectedStatus` | 서로 되돌림 | `reject`, `reopen` |
   | C4 | `POST /inquiries/{inquiryId}/records` | 문의 기록 추가 | - | 수정만 | `addRecord` |
   | C5 | `PUT /inquiries/{inquiryId}/records/{recordId}` | 문의 기록 수정 | - | 가능 | `updateRecord` |
   | C6 | `POST /reservations` | 문의에서 예약 만들기 → 문의 `confirmed` | `expectedInquiryStatus` | **반쯤 안 됨** | `ChoidolsangReservationsService.create` |
   | C7 | `PUT /reservations/{reservationId}` | 예약중 예약 수정 | `expectedUpdatedAt` | 가능 | `update` |
   | C8 | `POST /reservations/{reservationId}/status` (`completed`) | 업무 완료(매출 반영) | `expectedStatus` | **안 됨** | `complete` |
   | C9 | `POST /reservations/{reservationId}/status` (`cancelled`) | 취소환불, **`refundAmount` 필수**(0~예약금) | `expectedStatus` | **안 됨** | `cancel` |
   | C10 | `POST /concepts` | 돌상 컨셉 추가 | - | 숨김 삭제 | `ChoidolsangConceptsService.create` |
   | C11 | `PUT /concepts/{conceptId}` | 돌상 컨셉 전체 교체 | `expectedUpdatedAt` | 가능 | `update` |
   | C12 | `DELETE /concepts/{conceptId}` | 돌상 컨셉 숨김 삭제(본문 `expectedUpdatedAt`) | `expectedUpdatedAt` | **안 됨** | `remove` |

   요청 본문·응답 `data`·오류 코드는 ADR-0020 결정 1·2를 따른다.
2. **인증** (`src/integrations/dandelion/`)
   - 헤더 `X-Dandelion-Key-Id`, `X-Dandelion-Timestamp`, `X-Dandelion-Signature: v1=<hex>`, `Idempotency-Key`.
   - 서명 문자열 `v1\n<Timestamp>\n<메서드>\n<경로+쿼리>\n<Idempotency-Key>\n<본문 SHA-256 hex>`, HMAC-SHA256.
   - HMAC 키는 hex 64자 비밀 **문자열 그대로(UTF-8 바이트)**. hex로 풀지 않는다(D-9).
   - 원본 본문(`rawBody: true`)으로 해시, 경로는 `req.originalUrl` 그대로, 쿼리가 있으면 400.
   - ±300초, `timingSafeEqual`, 키 id마다 비밀 1~2개(현재 = 슬롯 0, 이전 = 슬롯 1).
   - 401(누구인지 확인 못 함) / 403(키 꺼짐, 다른 서비스) 구분.
   - 가드 `DandelionSignatureGuard` + `@DandelionService('choidolsang' | 'goodplace' | 'any')`. 세션 가드와 섞지 않는다.
3. **키 설정 (D-10)**
   - 비밀 원본: SSM SecureString `/soine/prod/dandelion/webhook-hmac/dnd-choidolsang-01`, `.../dnd-goodplace-01`
     (soine이 만들어 두었다). 교체 중에만 `.../<키 id>-previous`를 둔다.
   - `deploy/deploy.sh`에 단계를 하나 더한다. 이 경로를 읽어 `backend.env`에 넣는다.
     - 변수 이름: `DANDELION_HMAC_DND_CHOIDOLSANG_01`, `..._PREVIOUS`
     - 이름·값 형식이 틀리면 배포를 멈추고, 값은 출력하지 않는다.
     - 파라미터가 없으면 배포는 계속하고 연동만 꺼진다.
   - 키 id → 서비스는 코드 상수의 접두사 규칙으로 정한다(`dnd-choidolsang-*` → choidolsang, `dnd-goodplace-*` → goodplace).
   - 키 끄기: 선택 설정 `/soine/prod/backend/DANDELION_DISABLED_KEY_IDS`(쉼표 구분).
   - 백엔드 시작 검증
     - 연동 변수가 하나도 없으면 연동만 503을 돌려준다.
     - 다음 경우는 시작에 실패한다: 형식이 틀린 이름·모르는 접두사, 값이 hex 64자가 아님, `_PREVIOUS`만 있음, 현재 값과 이전 값이 같음.
   - `apps/backend/.env.example`, `deploy/.env.example`에 변수 이름과 설명(값 없음).
4. **한도**: 메모리 토큰 버킷. 키별 60건/분(버스트 20), IP별 인증 실패 20건/분. 429 + `Retry-After`.
5. **멱등·감사 저장** (Prisma 스키마 + 마이그레이션)
   - 새 스키마 `integration`, 표 `dandelion_idempotency_records`, `dandelion_audit_logs`. 다른 스키마와 외래키 없음.
   - 처리 순서
     1. `pg_try_advisory_xact_lock`
     2. 저장 결과 확인(재전송·422)
     3. 대상 행 `FOR UPDATE` + 기대값 비교
     4. 서비스 호출(같은 `tx`)
     5. 응답 생성
     6. 멱등 행·감사 로그 저장
     7. 커밋
   - 업무 규칙 실패(404·409·422)는 롤백한 뒤 따로 저장한다(D-13 A).
   - 멱등 행은 7일 보관한다. 요청을 처리할 때 하루 한 번 이하로 만료 행을 정리한다(최대 500건). 감사 로그는 1년.
6. **서비스 리팩터링** (선택 인자 `tx?: Prisma.TransactionClient`)
   - `inquiries.service.ts`: `create`, `update`, `addRecord`, `updateRecord`, `reject`, `reopen`, `findByCode`
   - `reservations.service.ts`: `create`, `update`, `cancel`, `complete`, `findByCode`
   - `concepts.service.ts`: `create`, `update`, `remove`, `findById`
   - `tx`가 있으면 새 트랜잭션을 열지 않고, 무작위 코드 충돌 재시도를 하지 않는다.
   - 화면용 컨트롤러 동작은 바뀌지 않는다.
7. **오류 형식**: 연동 접두사 아래 모든 응답을 `{ data }` / `{ error: { code, message, details } }`로.
   message는 한국어, 서비스 내부 메시지·스택 미포함. 기존 `/admin` 응답은 그대로.
8. **API 계약**: `packages/api-contract/dandelion.openapi.yaml`(서명 방법, 엔드포인트, 오류 코드, 서명 예시 값).
9. **문서**: README(연동 API 항목), 운영 절차(비밀 교체, 키 끄기)를 ADR-0020 3-3·3-4에 맞춰 적는다.

### 제외

- 굿플레이스 엔드포인트(G1~G16) 전부, 굿플레이스 publication. 다음 작업에서 한다(D-6 A).
  굿플레이스 키 `dnd-goodplace-01`은 이미 만들어져 있고, 1차에는 `ping`만 통과한다.
- 문의 삭제. 서비스에 없는 동작은 만들지 않는다(D-5).
- 읽기(GET) API, 대량 처리 API.
- 백오피스 화면(감사 로그 화면 포함), 고객 웹.
- Caddyfile, `compose.prod.yml` 변경. 고정 IP 허용.
- CDC publication 생성·변경(운영 RDS 작업, 사람이 함). `dandelion_choidolsang`은 이미 있다.
- 관리자 세션·`admin` 스키마 변경.
- SSM 비밀값 만들기·옮기기(사용자가 한다).

## 영향 파일 (후보)

- `apps/backend/src/main.ts` — `rawBody: true`
- `apps/backend/src/app.module.ts` — 연동 모듈 등록
- `apps/backend/src/integrations/dandelion/` (새로)
  - `dandelion.module.ts`
  - `dandelion-keys.ts` (환경변수 읽기·검증, 키 id 접두사 → 서비스 상수)
  - `dandelion-signature.ts` (서명 문자열·HMAC·비교)
  - `dandelion-signature.guard.ts`, `dandelion-service.decorator.ts`
  - `dandelion-rate-limiter.ts`
  - `dandelion-idempotency.service.ts` (트랜잭션 실행, 멱등 저장, 정리)
  - `dandelion-audit-log.service.ts`
  - `dandelion-errors.ts` (오류 코드·한국어 메시지·서비스 예외 대응표), `dandelion-exception.filter.ts`
  - `ping.controller.ts`, `choidolsang-inquiries.controller.ts`, `choidolsang-reservations.controller.ts`,
    `choidolsang-concepts.controller.ts`
  - `dto/*.ts` (`expectedStatus`·`expectedUpdatedAt` 포함 연동 전용 DTO, 기존 DTO 상속)
  - `*.spec.ts`, `dandelion-guards.spec.ts`(연동 컨트롤러 가드 검사)
- `apps/backend/src/choidolsang/inquiries/inquiries.service.ts`, `.spec.ts`
- `apps/backend/src/choidolsang/reservations/reservations.service.ts`, `.spec.ts`
- `apps/backend/src/choidolsang/concepts/concepts.service.ts`, `.spec.ts`
- `apps/backend/src/common/` — `runInTransaction` 도우미
- `apps/backend/prisma/schema.prisma`, `apps/backend/prisma/migrations/<새 마이그레이션>/`
- `deploy/deploy.sh` — `/soine/prod/dandelion/webhook-hmac/*` 읽기 단계
- `packages/api-contract/dandelion.openapi.yaml`
- `apps/backend/.env.example`, `deploy/.env.example`, `README.md`

## 수락 기준 (Acceptance Criteria)

### 인증·키

- [ ] 올바르게 서명한 `POST /ping`이 200 `{ data: { keyId, service, serverTime, secretSlot } }`을 돌려준다.
- [ ] ADR-0020 3-1의 예시 값(비밀·Timestamp·경로·멱등 키·본문)으로 같은 서명 hex가 나온다(단위 테스트).
- [ ] HMAC 키는 비밀 문자열의 UTF-8 바이트다. hex로 푼 32바이트 키로 서명하면 401이다.
- [ ] `_PREVIOUS` 값으로 서명해도 통과하고 `secretSlot`이 1, 현재 값이면 0이다.
- [ ] 헤더 하나라도 없으면 401 `UNAUTHORIZED`(`missing_headers`).
- [ ] Timestamp가 서버 시각과 300초 차이면 통과, 301초면 401 `timestamp_out_of_range`(과거·미래 모두).
- [ ] 본문 1바이트, 경로, 메서드, `Idempotency-Key`, Timestamp 중 하나만 바꿔도 401 `invalid_signature`.
- [ ] 모르는 키 id와 틀린 서명은 같은 401 응답(`invalid_signature`)이다.
- [ ] 서명 비교는 `crypto.timingSafeEqual`을 쓰고, 길이가 다른 서명은 비교 전에 거절한다.
- [ ] `DANDELION_DISABLED_KEY_IDS`에 있는 키는 서명이 맞아도 403 `key_disabled`.
- [ ] `dnd-goodplace-01` 키로 `ping`은 200(`service: "goodplace"`), 초이돌상 엔드포인트는 403 `service_not_allowed`.
- [ ] 쿼리 문자열이 붙은 요청은 400.
- [ ] 연동 변수가 없으면 연동 엔드포인트가 503이고 `/health`와 `/admin`은 정상이다.
- [ ] 연동 변수 형식이 틀리면 백엔드가 시작하지 않는다.
  - 모르는 접두사, 키 id 형식 오류
  - hex 64자가 아닌 값
  - `_PREVIOUS`만 있음
  - 현재 값과 이전 값이 같음
- [ ] deploy.sh가 다음을 지킨다.
  - `/soine/prod/dandelion/webhook-hmac/` 파라미터를 `DANDELION_HMAC_*`로 `backend.env`(600, root)에 쓰고, 값은 로그에 나오지 않는다.
  - 이름·값 형식이 틀리면 멈춘다.
  - 파라미터가 없어도 배포는 끝까지 간다.
- [ ] 연동 컨트롤러가 모두 `DandelionSignatureGuard`와 `@DandelionService`를 단다(테스트로 확인).
- [ ] 연동 경로에는 세션 쿠키가 생기지 않는다.

### 한도

- [ ] 같은 키로 1분에 한도를 넘기면 429 `RATE_LIMITED`와 `Retry-After`(1 이상 정수).
- [ ] 같은 IP에서 1분에 인증 실패가 한도를 넘으면 그 뒤 요청이 429다.

### 멱등

- [ ] `Idempotency-Key`가 없거나 형식이 틀리면 400 `IDEMPOTENCY_KEY_REQUIRED`(서명이 맞아도).
- [ ] 같은 키·같은 본문으로 다시 보내면 업무 변경 없이 처음과 같은 상태 코드·본문 + `Idempotent-Replayed: true`.
- [ ] 같은 키·다른 본문(또는 다른 경로)이면 422 `IDEMPOTENCY_MISMATCH`.
- [ ] 같은 키로 동시에 두 요청을 보내면 하나만 처리되고 다른 하나는 409 `IDEMPOTENCY_IN_PROGRESS` + `Retry-After: 1`.
- [ ] 업무 변경이 실패하면 업무 행·성공 멱등 행·성공 감사 로그가 하나도 남지 않는다.
- [ ] 멱등 행은 업무 변경과 같은 트랜잭션에서 커밋된다(커밋 직전 강제 오류 시 둘 다 없음).
- [ ] 409 `STATE_CHANGED`를 받은 키로 다시 보내면 같은 409를 저장 결과로 받는다.
- [ ] 7일이 지난 멱등 행은 재전송에 쓰이지 않고, 정리 때 지워진다.

### 업무 동작

- [ ] C1: 문의가 `pending`으로 만들어지고 첫 기록이 생긴다. 응답에 `inquiryId`, `code`, `status`, `recordId`.
- [ ] C2: 세 선택 항목 중 키가 빠지면 400. `expectedUpdatedAt`이 다르면 409 `STATE_CHANGED`(`currentUpdatedAt`).
- [ ] C3
  - `pending → rejected`(사유 필수)와 `rejected → pending`이 성공한다.
  - `expectedStatus`가 지금과 다르면 409 `STATE_CHANGED`(`currentStatus`).
  - 같지만 할 수 없는 전환이면 422 `INVALID_TRANSITION`.
  - `confirmed`·`cancelled`는 400. 재개에 `reason`을 보내면 400.
  - 응답 `{ inquiryId, code, status, reservationId, updatedAt }`.
- [ ] C4·C5: 기록 추가·수정 뒤 문의 날짜가 첫 기록 날짜로 맞춰진다. 다른 문의의 기록 id면 404.
- [ ] C6
  - 예약이 `reserved`로 만들어지고 문의가 `confirmed`가 된다.
  - 이미 예약이 있으면 409 `ALREADY_EXISTS`.
  - 숨김 삭제된 컨셉이거나 예약금 > 결제 금액이면 422 `BUSINESS_RULE_VIOLATION`.
- [ ] C7: 예약중이 아니면 422 `INVALID_TRANSITION`, `expectedUpdatedAt`이 다르면 409 `STATE_CHANGED`.
- [ ] C8: `reserved → completed`, `completedAt`이 채워진다. `expectedStatus`가 다르면 409.
- [ ] C9
  - `reserved → cancelled`가 되고 문의는 `cancelled`가 된다.
  - `refundAmount`가 없으면 400, 0~예약금 범위 밖이면 422.
  - `cancelRevenue = depositAmount - refundAmount`이고, 서버 규칙값으로 환불액을 바꾸지 않는다.
- [ ] C10·C11: 컨셉 추가·수정. 숨김 삭제된 컨셉 수정은 404.
- [ ] C12
  - `deletedAt`이 채워지고 행은 남는다(물리 삭제 아님).
  - 본문이 없거나 `expectedUpdatedAt`이 다르면 400 또는 409.
  - 이미 숨김 삭제된 컨셉은 404.
- [ ] `/status`의 `status`는 정해진 값만 받는다(문의 `rejected`·`pending`, 예약 `completed`·`cancelled`). 나머지는 400.
- [ ] 숨김 삭제된 문의·컨셉, 없는 UUID는 404 `NOT_FOUND`. UUID 형식이 아니면 400.
- [ ] 모든 성공 응답이 `{ data: {...} }`이고 바꾼 레코드의 ID와 상태를 담는다.
- [ ] 모든 실패 응답이 `{ error: { code, message, details } }`이고 message는 한국어, 서비스 영어 메시지·스택·SQL이 없다.
- [ ] 접두사 아래 없는 경로(굿플레이스 경로 포함)는 404 `NOT_FOUND`(`details.resource: "route"`), 리다이렉트(3xx)가 없다.
- [ ] 화면용 `/admin/choidolsang/inquiries`·`/reservations`·`/concepts` 동작과 기존 테스트가 그대로다.

### 감사·운영

- [ ] 인증을 통과한 요청마다 감사 로그 한 줄(키 id, 비밀 슬롯, 동작, 대상 UUID, 상태 코드, 결과, 요청 id). 요청·응답 본문은 없다.
- [ ] 되돌릴 수 없는 동작(C6·C8·C9·C12)을 감사 로그의 `action` 값으로 따로 찾을 수 있다.
- [ ] 인증 실패는 DB가 아니라 표준 출력에만 남는다.
- [ ] 로그·응답 어디에도 비밀값이 나오지 않는다.
- [ ] 마이그레이션이 빈 DB에 적용되고 CI 스키마 차이 확인을 통과한다. `integration` 표에 다른 스키마 외래키가 없다.
- [ ] 보통 요청이 로컬에서 1초 안에 끝난다. 트랜잭션 시간 초과는 8초이며 초과하면 503.

## 테스트 계획

- **단위 테스트(jest, mock)**
  - 서명 문자열과 HMAC: ADR 예시 값과 같은 hex가 나오는지, 빈 본문 해시, hex 디코드 키와 결과가 다른지.
  - 서명 검증
    - 정상, 이전 값(슬롯 1)
    - 필드 하나씩 변조
    - 길이가 다른 서명, 대문자 hex, `v1=` 없음
  - 시각: 경계값 ±300·±301, 숫자가 아닌 값.
  - 키 설정 파싱: 환경변수 이름 → 키 id·서비스, 각 오류 사례.
  - 401/403 순서: 꺼진 키 + 틀린 서명이면 401(서명 먼저).
  - 한도: 가짜 시계로 토큰 버킷 채움·비움, `Retry-After` 계산.
  - 오류 필터
    - 서비스 예외 → 오류 코드 대응표
    - ValidationPipe 오류 → 400 `fields`
  - 서비스 리팩터링: `tx`를 넘기면 `$transaction`을 부르지 않고 `tx`로 쓰는지, 안 넘기면 지금과 같은지(서비스 3개).
  - 연동 컨트롤러 가드 검사(`dandelion-guards.spec.ts`).
- **deploy.sh**
  - 가짜 `aws` 명령으로 SSM 응답을 흉내 내 확인한다.
    - 이름 변환, 형식 오류 시 멈춤
    - 파라미터가 없을 때 계속 진행
    - 값이 출력되지 않음
  - 기존 `scripts/*.test.mjs`처럼 둘지는 개발담당이 정한다.
- **실제 DB 통합 테스트(D-17 A, CI의 PostgreSQL 작업에서)**
  - 같은 멱등 키 동시 2건 → 1건 처리 + 1건 409.
  - 업무 실패 시 롤백(멱등 행 없음), 재시도 성공.
  - 재전송 시 업무 행 `updatedAt`이 바뀌지 않음.
  - C6·C9 성공 시 `inquiries`·`reservations`가 한 트랜잭션에 커밋됨.
- **수동 확인(팀장·사용자)**
  - 로컬에서 개발용 서명 스크립트로 `ping`·C3를 호출한다. 스크립트를 저장소에 둘지는 팀장이 정한다.
  - 운영 배포 뒤 `https://<API_HOST>/integrations/dandelion/v1/ping`을 확인한다.
    - 사용자: 두 키로 확인
    - 단델리온: 같은 서명이 나오는지(D-9) 확인
  - 비밀 교체 절차(ADR-0020 3-4)를 한 번 연습한다(`-previous` 두기 → 재배포 → 지우기).
  - 단델리온에서 C3 호출 → `dandelion_choidolsang` CDC로 `inquiries` UPDATE가 오는지 확인한다.
- **검증**: `pnpm lint → pnpm format:check → pnpm typecheck → pnpm test → pnpm build`

## 완료 조건

- [ ] 수락 기준 전체 충족
- [ ] 로컬 검증 통과 (lint, format, typecheck, test, build)
- [ ] EC2 인스턴스 역할의 `/soine/prod/dandelion/*` 읽기 권한 확인(팀장)
- [ ] ADR-0020 상태를 사용자 확정 뒤 '승인'으로 바꿈
- [ ] PR 리뷰 승인 (인증·멱등·데이터 변경·deploy.sh 코드는 사람이 직접 검토)

## 검증 실패 시

- 로컬 검증 실패 → 같은 PR에서 수정 후 재커밋
- 리뷰 피드백 → 수정 후 re-request review
- 수락 기준 미충족 → Issue 갱신 후 추가 구현
