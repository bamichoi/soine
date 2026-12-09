# ADR-0020: 단델리온 연동 API

- 날짜: 2026-11-30
- 상태: 제안
- 작성자: soine 기획 (AI 초안, 사람이 확정)
- 변경 기록
  - 2026-12-01 경로를 서비스별로 나눔(Issue #57). 서비스 작업은 `/v1/<서비스>/...`, 명세는 `/v1/<서비스>/openapi.json`, `ping`만 공용. 옛 경로는 404(호환 경로 없음). 이유(사용자 결정): 경로만 보고 어느 서비스 데이터를 바꾸는지 알 수 있게 하고, 굿플레이스 작업이 생길 때 이름이 겹치지 않게 하려고. 단델리온이 액션 웹훅을 등록하기 전이라 지금 바꿨다. 서비스는 여전히 키로 정하고, 경로의 서비스가 키와 같아야 통과한다

> **사람이 확정해야 함**: 인증(결정 3), 멱등 저장(결정 4), 데이터를 바꾸는 엔드포인트 목록(결정 2)은
> 보안·돈·데이터 변경이 걸린 결정이다. AI 초안이며, 사용자가 확정한 뒤에만 구현한다.
> 끝의 "사용자 결정 목록"에 선택지와 사용자 결정(2026-11-30, 팀장 전달)을 적었다.
>
> **1차 범위(사용자 결정)**: 초이돌상만 연다(P1, C1~C12). 굿플레이스 엔드포인트(G1~G16)는 다음 작업에서 연다.
> 서명·멱등·키별 서비스 구분 구조는 처음부터 두 서비스 공통으로 만든다.

ADR-0003·ADR-0014(서비스 분리, 관리자 세션)와 ADR-0017(운영 배포, SSM, Caddy) 위에 얹는다.
관리자 세션 구조는 바꾸지 않는다.

> 2026-12-02 ADR-0028로 바뀜: C1 kakaoNickname·content 선택(recordId null 가능), C2 kakaoNickname null 허용, C3 reason 선택.

## 배경 (Context)

### 단델리온 쪽 요구 (사용자 확정, 그대로 지킨다)

1. 단델리온(온톨로지 기반 AI 에이전트 플랫폼)은 soine 운영 RDS의 초이돌상 표 변경을 CDC(논리 복제)로 읽는다.
   쓰기(라이트백)는 soine이 여는 전용 API로만 한다.
2. 흐름: 단델리온 액션이 API를 부른다 → soine이 기존 서비스 계층으로 데이터를 바꾼다 → 결과가 CDC로 단델리온에 돌아간다.
3. 원칙
   - 접두사 `/integrations/dandelion/v1`. 화면용 API(`/admin/...`)를 그대로 열지 않는다.
   - 엔드포인트마다 기존 서비스 계층을 거친다. DB를 직접 고치지 않는다.
   - 업무 동작 단위로 만든다. "아무 열이나 고치기"는 만들지 않는다.
   - 초이돌상과 굿플레이스는 요청 경로가 아니라 키 id로 구분한다. 키 하나는 서비스 하나만 쓴다.
   - 실패하면 아무것도 바꾸지 않는다(한 트랜잭션).
4. 인증은 HMAC 서명(헤더 3개, 정해진 서명 문자열, ±300초, 상수 시간 비교, 비밀 2개 동시 허용, 비밀은 SSM).
5. `Idempotency-Key` 필수. (키 id, Idempotency-Key)로 첫 결과를 업무 변경과 같은 트랜잭션에 저장, 7일 이상 보관.
   같은 키 재요청은 저장한 결과, 본문이 다르면 422 `IDEMPOTENCY_MISMATCH`, 처리 중이면 409 `IDEMPOTENCY_IN_PROGRESS`.
6. 응답: 성공 `{ "data": {…} }`, 실패 `{ "error": { "code", "message", "details" } }`. message는 사용자에게 보일 한국어,
   내부 정보 없음. 400·422 입력 거절, 401·403 인증, 404, 409, 429(Retry-After), 5xx. 리다이렉트 없음.
   응답 256KiB 이하, 10초 안(보통 1초).
7. 네트워크는 지금처럼 Caddy 뒤 HTTPS 공개. 고정 IP 허용은 쓰지 않는다.

### 코드에서 확인한 사실

1. **서비스는 트랜잭션을 밖에서 받지 않는다.** 서비스 메서드가 각자 `this.prisma.$transaction(...)`을 열거나
   트랜잭션 없이 한 줄씩 쓴다. 끝나면 트랜잭션 밖에서 `findByCode`로 다시 읽어 돌려준다.
   - 트랜잭션 없음: 문의 `create`·`update`·`reject`·`reopen`, 미팅 `update`·`addRecord`·`updateRecord`, 고객·매물 `create`·`update`
   - 자기 트랜잭션: 문의 `addRecord`·`updateRecord`(문의 행 `FOR UPDATE`), 예약 `create`·`update`·`cancel`·`complete`,
     계약 `create`·`update`·`complete`·`cancel`, 미팅 `stop`·`resume`·`addListing`·`removeListing`
   - 그래서 "멱등 기록을 업무 변경과 같은 트랜잭션에" 넣으려면 **서비스가 트랜잭션을 받게 고쳐야 한다**(결정 4-3).
2. **번호(code)로 찾는다.** 문의·예약·고객·매물·미팅 서비스는 8자리 `code`를 받는다. 예약 번호는 문의 번호와 같다.
   계약·돌상 컨셉·기록은 `code`가 없고 UUID만 있다.
3. **상태 전환은 이미 조건부다.** 문의 거절은 `pending`에서만, 재개는 `rejected`에서만(`updateMany where status`).
   예약 취소·완료는 `reserved`에서만. 계약 완료는 `contracting`에서만, 취소는 `contracting`·`completed`에서(ADR-0019).
   어긋나면 `ConflictException`(409).
4. **문의 `confirmed`는 직접 바꾸는 상태가 아니다.** 예약을 만들 때(`reservations.service.ts` `create`) 문의가
   `confirmed`가 되고, 예약을 취소하면 `cancelled`가 된다. 문의를 확정하려면 예약 항목(예약자, 연락처, 행사 일시,
   컨셉, 금액, 담당자 등)이 모두 있어야 한다.
5. **굿플레이스 미팅에 "결과"라는 동작은 없다.** 미팅 상태는 계약과 중단 여부에서 계산한다(`status-sync.ts`).
   사람이 바꿀 수 있는 것은 중단(`stop`)·재개(`resume`)뿐이다.
6. **물리 삭제가 거의 없다.**
   - 문의: `deletedAt` 열은 있지만 숨김 삭제 API·서비스 메서드가 없다("문의와 문의 로그 기록은 삭제하지 않는다").
   - 돌상 컨셉: 숨김 삭제(`deletedAt` 채우기)만 있다.
   - 굿플레이스: "데이터는 삭제하지 않는다". 미팅 매물 빼기(`meeting_listings` 행 DELETE)만 연결을 끊는다.
7. **수정 API는 전체 교체다.** 문의 수정은 선택 항목 3개를 모두 다시 보내고 빠진 항목은 `null`로 저장한다.
   예약·미팅·고객·매물·계약 수정도 모든 항목을 다시 보낸다.
8. **코드 충돌 재시도가 트랜잭션과 맞지 않는다.** 문의·고객·매물·미팅 `create`는 무작위 `code`가 겹치면(P2002)
   다시 시도한다. PostgreSQL은 트랜잭션 안에서 오류가 나면 그 트랜잭션을 더 쓸 수 없으므로, 바깥 트랜잭션 안에서는
   이 재시도가 동작하지 않는다.
9. **raw body가 없다.** `main.ts`가 `NestFactory.create(AppModule)`만 하고 `rawBody` 옵션이 없다.
   전역 `ValidationPipe`(`whitelist`, `forbidNonWhitelisted`, `transform`)가 있다. 세션 미들웨어는 `admin/*`에만 붙는다.
10. **배포 비밀값**: `deploy.sh`는 SSM `/soine/prod/backend/*`를 읽어 `backend.env`에 `KEY='값'`으로 쓴다.
    키 이름은 `^[A-Z][A-Z0-9_]*$`, 값에 작은따옴표(`'`)·줄바꿈을 쓸 수 없다. 꼭 있어야 하는 키는
    `DATABASE_URL ADMIN_SESSION_SECRET CHOIDOLSANG_WEB_URL BACKOFFICE_URL`이다.
11. **운영은 백엔드 컨테이너 하나**(EC2 한 대, compose `backend` 하나). `trust proxy 1`이라 `req.ip`는 Caddy가 넘긴 주소다.
    Caddy는 http를 https로 넘긴다(리다이렉트). 단델리온은 처음부터 `https://`로 불러야 한다.
12. **크론이 없다.** 오래된 알림은 목록을 부를 때 함께 지운다(`deleteOldResolved`). 같은 방식을 쓸 수 있다.
13. **CDC publication은 저장소에 없다.** 운영 RDS에서 직접 만들었다(팀장 확인).
    - `dandelion_choidolsang` = `FOR TABLE choidolsang.concepts, inquiries, inquiry_records, reservations`.
      `notifications`는 빠져 있다.
    - (2026-12-09 추가, ADR-0029 결정 7-1) 예약 지출 표 `choidolsang.reservation_expenses`를 1단계 배포 때 더한다(다섯 표).
      실행할 SQL은 ADR-0029 결정 7-1. 실행 전까지는 이 표가 넘어가지 않는다.
    - 굿플레이스 publication은 없다. 이번 작업에서도 만들지 않는다.
14. 테스트는 Prisma를 흉내 낸(mock) 단위 테스트뿐이다. 실제 DB로 도는 테스트는 없다(CI의 DB는 마이그레이션 확인용).

## 결정 (Decision)

### 1. 공통 계약

#### 1-1. 주소와 메서드

- `https://<API_HOST>/integrations/dandelion/v1/...` (지금 `api.<임시 주소>`, 도메인을 사면 `api.choidolsang.com`).
- 추가는 `POST /<자원>`, 상태·동작은 `POST /<자원>/{id}/<동작>`, 전체 교체 수정은 `PUT /<자원>/{id}`,
  연결 끊기는 `DELETE`. `PATCH`는 쓰지 않는다(사실 7: 부분 수정처럼 보이지만 빠진 항목이 지워지는 사고를 막는다).
- 쿼리 문자열은 쓰지 않는다. 모든 입력은 경로와 JSON 본문으로 받는다(서명 정규화 문제를 없앤다, 결정 3-6).
- 읽기(GET) API는 만들지 않는다. 단델리온은 CDC로 읽는다. 쓰기 결과는 응답 `data`로 돌려준다.

#### 1-2. ID는 내부 UUID

- 경로와 본문의 ID는 모두 **내부 UUID**(`id` 열)를 쓴다. 응답에는 화면 번호 `code`도 함께 넣는다.
- 이유
  1. CDC 행의 기본 키가 `id`다. DELETE·UPDATE 이벤트의 replica identity(기본 키)와 같은 값이라 단델리온 온톨로지가 그대로 쓴다.
  2. 계약·컨셉·기록은 `code`가 없다. 하나로 맞추려면 UUID뿐이다.
  3. 문의 번호와 예약 번호가 같은 값이라 `code`만으로는 자원 종류가 헷갈린다.
- 연동 계층이 UUID로 행을 찾아 `code`를 얻고 기존 서비스 메서드(code를 받는)를 부른다. 서비스 시그니처는 그대로 둔다.
- UUID 형식이 아니면 400 `INVALID_REQUEST`, 없거나 숨김 삭제된 행이면 404 `NOT_FOUND`.

#### 1-3. 서비스 구분

- 각 엔드포인트는 서비스 하나에 속한다(아래 표의 "서비스" 열). 자원 이름이 서비스끼리 겹치지 않게 정했다
  (초이돌상 `inquiries`·`reservations`·`concepts`, 굿플레이스 `customers`·`listings`·`meetings`·`contracts`).
- 서비스 엔드포인트는 경로에 서비스 이름을 넣는다: `/integrations/dandelion/v1/<서비스>/...`(Issue #57, 2026-12-01).
  예: `/v1/choidolsang/inquiries`, `/v1/choidolsang/openapi.json`, `/v1/goodplace/openapi.json`.
  서비스는 여전히 키 id로 정하며, 서명이 맞은 뒤 **키의 서비스와 경로(엔드포인트)의 서비스가 다르면 403** `FORBIDDEN`
  (`details.reason: "service_not_allowed"`). 컨트롤러 경로의 서비스와 `@DandelionService` 값이 같은지는 테스트가 확인한다.
- `ping`(`/v1/ping`)만 서비스 이름 없이 두 서비스 키 모두 쓸 수 있다.
- 이 구조(가드, 서비스 데코레이터, 키 설정의 `service` 필드)는 1차부터 `choidolsang`·`goodplace` 두 값을 모두 지원한다.
  굿플레이스 키는 `GET /v1/goodplace/openapi.json`으로, 다른 서비스 키의 403 `service_not_allowed`는 `/v1/choidolsang/...`로 확인한다.

#### 1-4. 낙관적 잠금

| 동작 종류 | 본문 필드 | 다르면 |
| --- | --- | --- |
| 상태 전환 | `expectedStatus` (필수) | 409 `STATE_CHANGED`, `details: { currentStatus }` |
| 전체 교체 수정 | `expectedUpdatedAt` (필수, ISO 8601, 밀리초까지) | 409 `STATE_CHANGED`, `details: { currentUpdatedAt }` |
| 추가, 기록 추가, 연결 추가·끊기 | 없음 | - |

- 검사 순서: 대상 행을 트랜잭션 안에서 `SELECT ... FOR UPDATE`로 잠그고 읽는다 → 기대값과 비교 → 기존 서비스 메서드 호출.
- `expectedStatus`가 지금 값과 같지만 그 상태에서 요청한 전환이 안 되면(예: `rejected`인데 `rejected`로) 422 `INVALID_TRANSITION`.
- 기존 서비스가 그 뒤에 던지는 `ConflictException`(그사이 바뀜)도 409 `STATE_CHANGED`로 바꾼다.
- `updatedAt`은 Prisma가 채우는 `timestamptz(3)`다. CDC로 받은 값(문자열)을 시각으로 바꿔 밀리초까지 같으면 통과한다.
- 문의 기록(`inquiry_records`)은 `updatedAt`이 없다. 기록 수정은 잠금 없이 전체 교체한다(결정 6, D-7).

#### 1-5. 응답

- 성공: `200`(동작·수정) 또는 `201`(추가). 본문 `{ "data": { … } }`.
  `data`에는 바꾼 레코드의 `id`, `code`(있으면), `status`(있으면), `updatedAt`과, 함께 바뀐 레코드의 ID·상태를 넣는다.
  전체 상세(기록 목록 등)는 넣지 않는다(256KiB 한도, 개인정보 최소화).
- 같은 멱등 키 재요청으로 저장한 결과를 돌려줄 때는 헤더 `Idempotent-Replayed: true`를 붙인다.
- 실패: `{ "error": { "code": "...", "message": "한국어 문장", "details": { … } } }`. `details`는 없으면 `{}`.
  스택, SQL, Prisma 오류 코드, 내부 열 이름, 비밀값은 넣지 않는다.
- 응답 헤더 `X-Request-Id`(서버가 만든 UUID)를 붙이고 감사 로그에 같은 값을 남긴다.

#### 1-6. 오류 코드

| HTTP | code | 언제 | message 예 |
| --- | --- | --- | --- |
| 400 | `INVALID_REQUEST` | JSON이 아님, 필드 형식·필수 누락, 모르는 필드, UUID 아님, 본문이 너무 큼. `details.fields: ["status", ...]`(필드 이름만) | 요청 형식이 올바르지 않습니다. |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | `Idempotency-Key` 없음·형식 틀림 | 멱등 키가 필요합니다. |
| 401 | `UNAUTHORIZED` | 헤더 누락, 모르는 키 id, 서명 불일치, 시각 범위 밖. `details.reason`: `missing_headers` · `timestamp_out_of_range` · `invalid_signature` | 인증에 실패했습니다. |
| 403 | `FORBIDDEN` | 서명은 맞지만 키가 꺼져 있음(`key_disabled`), 다른 서비스 엔드포인트(`service_not_allowed`) | 이 작업을 할 권한이 없습니다. |
| 404 | `NOT_FOUND` | 대상 없음. `details.resource: "inquiry"` 등. 접두사 아래 없는 경로는 `details.resource: "route"` | 대상을 찾을 수 없습니다. |
| 409 | `STATE_CHANGED` | 기대 상태·수정 시각이 지금과 다름, 처리 중 바뀜 | 그사이 상태가 바뀌었습니다. 최신 정보로 다시 시도해 주세요. |
| 409 | `ALREADY_EXISTS` | 문의에 이미 예약이 있음, 같은 연락처 고객이 있음, 미팅에 이미 진행 중·완료 계약이 있음 | 이미 등록되어 있습니다. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | 같은 키 요청이 처리 중 (`Retry-After: 1`) | 같은 요청을 처리하고 있습니다. 잠시 뒤 다시 시도해 주세요. |
| 422 | `IDEMPOTENCY_MISMATCH` | 같은 키인데 메서드·경로·본문이 다름 | 같은 멱등 키로 다른 요청을 보냈습니다. |
| 422 | `INVALID_TRANSITION` | 그 상태에서 할 수 없는 전환 | 지금 상태에서는 할 수 없는 작업입니다. |
| 422 | `BUSINESS_RULE_VIOLATION` | 형식은 맞지만 업무 규칙 위반(고를 수 없는 컨셉, 예약금 > 결제 금액, 환불액 범위 밖, 미팅 매물이 아님 등). `details.rule` | 입력값이 업무 규칙에 맞지 않습니다. |
| 429 | `RATE_LIMITED` | 한도 초과 (`Retry-After: <초>`) | 요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요. |
| 500 | `INTERNAL_ERROR` | 그 밖의 오류 | 일시적인 오류가 발생했습니다. |
| 503 | `SERVICE_UNAVAILABLE` | DB 연결 실패, 트랜잭션 시간 초과, 연동 키 설정이 없음 (`Retry-After`) | 지금은 요청을 처리할 수 없습니다. |

- 400과 422: 요청을 읽거나 DTO 검증에서 걸리면 400, 읽을 수는 있지만 업무 규칙·상태·멱등 규칙에 걸리면 422.
- 기존 서비스는 업무 규칙 위반을 `BadRequestException`으로 던진다. 연동 계층의 예외 필터가 서비스 예외를 아래처럼 바꾼다.
  `NotFoundException`→404, `ConflictException`→409(`ALREADY_EXISTS` 또는 `STATE_CHANGED`, 메시지 대응표로 구분),
  서비스의 `BadRequestException`→422 `BUSINESS_RULE_VIOLATION`, 그 밖→500. 서비스 메시지(영어)는 응답에 넣지 않는다.
- 예외 필터는 연동 접두사 아래 모든 요청(없는 경로, 본문 파싱 실패 포함)에 적용한다. 기존 `/admin` 응답 형식은 바꾸지 않는다.

### 2. 엔드포인트 목록

접두사 `/integrations/dandelion/v1`는 생략한다. "되돌림"은 기존 API로 되돌릴 수 있는지다.
2-1의 초이돌상 경로는 모두 `/choidolsang` 아래다(예: C1 = `POST /integrations/dandelion/v1/choidolsang/inquiries`, Issue #57).

#### 2-0. 공통

| # | 메서드·경로 | 서비스 | 하는 일 | 1차 |
| --- | --- | --- | --- | --- |
| P1 | `POST /ping` | 둘 다 | 아무것도 바꾸지 않는다. 서명·멱등 키 헤더를 검사하고 `{ data: { keyId, service, serverTime, secretSlot } }`를 돌려준다. 멱등 결과는 저장하지 않는다. | 연다 |
| - | `GET /choidolsang/openapi.json` | 초이돌상 | 초이돌상 연동 명세(OpenAPI 3.1 JSON)를 돌려준다. 아래 2-0-1. | 연다 (Issue #54·#57) |
| - | `GET /goodplace/openapi.json` | 굿플레이스 | 굿플레이스 연동 명세. 1차에는 P1만 든다. 아래 2-0-1. | 연다 (Issue #57) |

#### 2-0-1. 명세 문서 `GET /<서비스>/openapi.json` (Issue #54 추가, Issue #57에서 서비스별로 나눔)

단델리온이 웹훅(액션)을 자동 등록하려고 읽는 명세다. 저장소 `packages/api-contract/dandelion.openapi.yaml`을 그대로 JSON으로 바꾼
문서(OpenAPI 3.1)를 `application/json`, `Cache-Control: no-store`로 돌려준다(1MB 이하, 리다이렉트 없음).
JSON은 빌드 전에 `apps/backend/scripts/dandelion-openapi.mjs`가 만들어 `apps/backend/src/integrations/dandelion/openapi/dandelion-openapi.generated.json`에
두고 저장소에 함께 올린다. 백엔드가 이 파일을 import하므로 `nest build`가 `dist`에 넣고, Docker 이미지는 `dist`를 복사한다
(런타임에 YAML 파서를 쓰지 않는다). YAML과 JSON이 다르면 `pnpm test`(CI 포함)가 실패한다.
보호는 웹훅과 같은 HMAC 서명(3-1)이다. 단델리온은 GET을 본문·`Content-Type` 없이 보내므로 서명 문자열의 본문 해시는 빈 본문 해시이고,
요청마다 새 `Idempotency-Key`를 붙인다. 가드는 바꾸지 않았다(GET·빈 본문이 기존 검사 순서대로 통과한다). 읽기라 멱등 결과는 저장하지 않고,
감사 로그는 ping처럼 `openapi.get`으로 따로 남긴다(서비스는 감사 로그 `service` 열에 남는다). 문서는 서비스마다 따로다.
경로의 서비스와 서명 키의 서비스가 다르면 403 `service_not_allowed`다. 거르기는 경로 접두사로 한다: `/<그 서비스>/`로 시작하는 작업과
공용 경로(`/ping`)만 남기고, 다른 서비스 경로와 접두사도 공용도 아닌 경로는 뺀다(모르면 숨긴다). 그래서 초이돌상 문서는 P1·C1~C15(C13~C15는 ADR-0029),
굿플레이스 문서는 P1만 담는다. 명세 문서 자신(YAML의 `/{service}/openapi.json`)은 액션이 아니므로 목록에서 뺀다.
단델리온은 `servers`를 보지 않고 기본 URL(`https://<API_HOST>/integrations/dandelion/v1`) + `paths` 키로 요청을 만든다.
그래서 `paths` 키는 기본 URL 뒤 전체 경로다(`/choidolsang/inquiries`, 공용은 `/ping`). `servers.url`은 `.../integrations/dandelion/v1`로 둔다.
components는 거르지 않는다(남은 작업의 `$ref`가 깨지지 않게). `$ref`는 같은 문서 안(`#/components/...`)만 쓴다.
단델리온이 채우는 실행자·실행 정보는 공용 스키마 `Actor.id`·`Actor.name`·`RunContext.run_id`·`RunContext.action_request_id`에
`x-dandelion-context`(`actor.id`, `actor.name`, `run_id`, `action_request_id`)로 표시한다.

#### 2-1. 초이돌상

| # | 메서드·경로 | 요청 본문 (검증) | 응답 data | 잠금 | 기존 서비스 메서드 | 되돌림 | 1차 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | `POST /inquiries` | `CreateInquiryDto`와 같음: `inquiredOn`(YYYY-MM-DD), `content`(1~5000자), `desiredReservationAt?`(시간대 포함), `location?`(≤200), `desiredConceptId?`(UUID). `status`는 받지 않는다(항상 `pending`) | `inquiryId, code, status, recordId, updatedAt` | - | `ChoidolsangInquiriesService.create` | 삭제 없음(거절로 정리) | 연다 |
| C2 | `PUT /inquiries/{inquiryId}` | `desiredReservationAt`, `location`, `desiredConceptId` **세 키 모두 필수**(값은 `null` 가능), `rejectionReason?`(거절 상태일 때만), `expectedUpdatedAt` | `inquiryId, code, status, updatedAt` | `expectedUpdatedAt` | `ChoidolsangInquiriesService.update` | 다시 수정 | 연다 |
| C3 | `POST /inquiries/{inquiryId}/status` | `status`: `rejected` \| `pending`, `expectedStatus`, `reason`(`rejected`일 때 필수, 1~1000자). `confirmed`·`cancelled`는 받지 않는다(→ C6, C9) | `inquiryId, code, status, reservationId(없으면 null), updatedAt` | `expectedStatus` | `rejected`→`reject`, `pending`→`reopen` | 거절↔대기 서로 되돌림 | 연다 |
| C4 | `POST /inquiries/{inquiryId}/records` | `recordedOn`, `content` (`InquiryRecordDto`) | `inquiryId, recordId, inquiredOn, updatedAt` | - | `ChoidolsangInquiriesService.addRecord` | 기록은 지우지 않음(수정만) | 연다 |
| C5 | `PUT /inquiries/{inquiryId}/records/{recordId}` | `recordedOn`, `content` | `inquiryId, recordId, inquiredOn, updatedAt` | 없음(D-7) | `ChoidolsangInquiriesService.updateRecord` | 다시 수정 | 연다 |
| C6 | `POST /reservations` | `inquiryId`(UUID) + `ReservationFieldsDto` 전체(예약자, `010`으로 시작하는 연락처, 행사 일시·장소, 아기 이름·성별, `conceptId`, 인원, 스냅, 요청, 추가 구성품, `totalAmount`, `depositAmount?`, `confirmedOn`, `assignees` 1명 이상), `expectedInquiryStatus`(`pending` \| `rejected`) | `reservationId, code, status, inquiryId, inquiryStatus("confirmed"), updatedAt` | `expectedInquiryStatus` | `ChoidolsangReservationsService.create` | **반쯤 안 됨**: 문의가 `confirmed`가 되고 대기로 못 돌린다. 되돌리려면 예약 취소(C9)뿐이며 문의는 `cancelled`가 된다 | 연다 (D-2) |
| C7 | `PUT /reservations/{reservationId}` | `ReservationFieldsDto` 전체, `expectedUpdatedAt` | `reservationId, code, status, updatedAt` | `expectedUpdatedAt` (+ 기존 `reserved` 조건) | `ChoidolsangReservationsService.update` | 다시 수정 (`reserved`일 때만) | 연다 |
| C8 | `POST /reservations/{reservationId}/status` (`completed`) | `status: "completed"`, `expectedStatus: "reserved"` | `reservationId, code, status, completedAt, inquiryId, inquiryStatus` | `expectedStatus` | `ChoidolsangReservationsService.complete` | **안 됨**. 완료 시각이 매출(ADR-0007) 기준이 된다 | 연다 (D-3) |
| C9 | `POST /reservations/{reservationId}/status` (`cancelled`) | `status: "cancelled"`, `expectedStatus: "reserved"`, `refundAmount`(**필수**, 0~예약금), `reason`(D-8) | `reservationId, code, status, refundAmount, cancelRevenue, cancelledAt, inquiryId, inquiryStatus("cancelled")` | `expectedStatus` | `ChoidolsangReservationsService.cancel` | **안 됨**. 환불액·취소 수익이 매출에 들어간다 | 연다 (D-3) |
| C10 | `POST /concepts` | `ConceptDto`: `name`, `components?`, `price` | `conceptId, updatedAt` | - | `ChoidolsangConceptsService.create` | 숨김 삭제 | 연다 (D-4) |
| C11 | `PUT /concepts/{conceptId}` | `ConceptDto` 전체, `expectedUpdatedAt` | `conceptId, updatedAt` | `expectedUpdatedAt` | `ChoidolsangConceptsService.update` | 다시 수정 | 연다 (D-4) |
| C12 | `DELETE /concepts/{conceptId}` | `expectedUpdatedAt` | `conceptId, deletedAt` | `expectedUpdatedAt` | `ChoidolsangConceptsService.remove` (숨김 삭제) | **안 됨**(되살리기 API 없음) | 연다 (D-4) |
| C13 | `POST /reservations/{reservationId}/expenses` | `category`, `amount`, `expectedStatus` | `expenseId, reservationId, category, amount, expenseUpdatedAt, reservationStatus, totalAmount, expenseAmount, incomeAmount, reservationUpdatedAt` | `expectedStatus` | `ChoidolsangReservationsService.addExpense` | C15로 지움 | 2026-12-09 추가 (ADR-0029 결정 7-2·7-4) |
| C14 | `PUT /reservations/{reservationId}/expenses/{expenseId}` | `category`, `amount`, `expectedUpdatedAt`(그 지출 줄) | C13과 같음 | `expectedUpdatedAt`(지출 줄) | `ChoidolsangReservationsService.updateExpense` | 다시 수정 | 2026-12-09 추가 |
| C15 | `DELETE /reservations/{reservationId}/expenses/{expenseId}` | `expectedUpdatedAt`(그 지출 줄) | `expenseId, reservationId, deleted, reservationStatus, totalAmount, expenseAmount, incomeAmount, reservationUpdatedAt` | `expectedUpdatedAt`(지출 줄) | `ChoidolsangReservationsService.removeExpense` (**물리 삭제**) | **안 됨**(C13으로 새로 더하면 id가 새로 생김) | 2026-12-09 추가 |
| - | 문의 삭제 | - | - | - | **기존 서비스에 없음** | - | 만들지 않음 (D-5, 엔드포인트 아님) |

- C3의 `reason`은 사용자 예시의 `note` 자리다. 거절 사유(`rejectionReason`)로 저장한다. 재개(`pending`)는 지금 서비스가
  사유를 받지 않으므로 `reason`을 보내면 400으로 거절한다(D-8).
- C8·C9는 사용자 예시(`/reservations/{id}/status`)대로 한 경로에서 `status` 값으로 나눈다. `status`는 `completed` \| `cancelled`만 받는다.
- C8·C9·C12·C15는 되돌릴 수 없다(C15는 2026-12-09 추가, 지출 줄 물리 삭제). 단델리온 액션은 사람이 확인한 뒤에만 부르도록 설계할 것을 권한다(단델리온 쪽 책임).
- C12는 `DELETE`에 JSON 본문(`expectedUpdatedAt`)을 싣는다. 단델리온 HTTP 클라이언트가 DELETE 본문을 버리지 않는지 확인한다.
  본문이 없으면 400이다.
- 서비스에 없는 동작(문의 삭제 등)은 만들지 않는다(D-5).
- C9는 기존 화면과 달리 `refundAmount`를 생략할 수 없다. 서버가 "지금 시각" 규칙값으로 환불액을 정하면, 에이전트가 예상한
  금액과 달라질 수 있기 때문이다.

#### 2-2. 굿플레이스

**1차에는 굿플레이스 엔드포인트를 열지 않는다**(사용자 결정 D-6 A: "굿플레이스는 이따가 작업, 지금은 초이돌상만").
굿플레이스 publication도 이번에는 만들지 않는다. 지금은 단델리온이 굿플레이스 행의 ID·상태·`updatedAt`을 알 방법이 없다.
아래는 다음 작업의 출발점으로 남기는 후보 목록이며, 그때 다시 확정한다. 1차 코드에는 넣지 않는다.

| # | 메서드·경로 | 요청 본문 | 응답 data | 잠금 | 기존 서비스 메서드 | 되돌림 |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | `POST /customers` | `CustomerDto`: `name`, `phone`, `memo?` | `customerId, code, updatedAt` | - | `GoodplaceCustomersService.create` (연락처 중복 → 409 `ALREADY_EXISTS`) | 수정만 |
| G2 | `PUT /customers/{customerId}` | `CustomerDto` 전체, `expectedUpdatedAt` | `customerId, code, updatedAt` | `expectedUpdatedAt` | `update` | 다시 수정 |
| G3 | `POST /listings` | `ListingDto` 전체 | `listingId, code, status, updatedAt` | - | `GoodplaceListingsService.create` | 수정만 |
| G4 | `PUT /listings/{listingId}` | `ListingDto` 전체, `expectedUpdatedAt` | `listingId, code, status, updatedAt` | `expectedUpdatedAt` | `update` | 다시 수정 |
| G5 | `POST /meetings` | `customerId`(UUID) + `MeetingFieldsDto` + `content` | `meetingId, code, status, recordId, updatedAt` | - | `GoodplaceMeetingsService.create` | 중단으로 정리 |
| G6 | `PUT /meetings/{meetingId}` | `MeetingFieldsDto` 전체, `expectedUpdatedAt` | `meetingId, code, status, updatedAt` | `expectedUpdatedAt` | `update` | 다시 수정 |
| G7 | `POST /meetings/{meetingId}/records` | `recordedOn`, `content`, `listingId?` | `meetingId, recordId` | - | `addRecord` | 지우지 않음 |
| G8 | `PUT /meetings/{meetingId}/records/{recordId}` | `recordedOn`, `content`, `listingId?`, `expectedUpdatedAt` | `meetingId, recordId, updatedAt` | `expectedUpdatedAt` | `updateRecord` | 다시 수정 |
| G9 | `POST /meetings/{meetingId}/listings` | `listingId` | `meetingId, listingId, listingStatus` | - | `addListing` | G10 |
| G10 | `DELETE /meetings/{meetingId}/listings/{listingId}` | 없음(빈 본문) | `meetingId, listingId, listingStatus` | - | `removeListing` (계약 걸린 매물은 409) | G9 |
| G11 | `POST /meetings/{meetingId}/stop` | `expectedStatus`(`meeting` \| `contract_cancelled`), `reason` | `meetingId, status("stopped")` | `expectedStatus` | `stop` | G12 |
| G12 | `POST /meetings/{meetingId}/resume` | `expectedStatus: "stopped"`, `reason` | `meetingId, status`(계산값) | `expectedStatus` | `resume` | G11 |
| G13 | `POST /contracts` | `meetingId`, `listingId` + `ContractFieldsDto` 전체 | `contractId, status, meetingId, meetingStatus, listingId, listingStatus` | 미팅 상태는 서비스가 검사 | `GoodplaceContractsService.create` | 취소(G16)로 정리 |
| G14 | `PUT /contracts/{contractId}` | `ContractFieldsDto` 전체, `expectedUpdatedAt` | `contractId, status, updatedAt` | `expectedUpdatedAt` | `update` (`contracting`일 때만) | 다시 수정 |
| G15 | `POST /contracts/{contractId}/status` (`completed`) | `status`, `expectedStatus: "contracting"` | `contractId, status, completedAt, meetingStatus, listingStatus` | `expectedStatus` | `complete` | **안 됨**(완료 뒤 취소만, ADR-0019). 수입에 들어감 |
| G16 | `POST /contracts/{contractId}/status` (`cancelled`) | `status`, `expectedStatus`(`contracting` \| `completed`), `reason` | `contractId, status, cancelledAt, meetingStatus, listingStatus` | `expectedStatus` | `cancel` | **안 됨**. 수수료가 수입에서 빠짐 |

- 사용자 예시의 `POST /meetings/{meetingId}/result`는 기존 업무 동작에 대응하는 것이 없다. 미팅 결과는 계약(G13~G16)과
  중단·재개(G11·G12)로 나타난다. 다음 작업에서 무엇을 열지 다시 정한다.
- 굿플레이스에서 열 수 있는 "삭제"는 G10(미팅 매물 빼기, 연결 행 DELETE)뿐이다.

### 3. 인증 (사람이 확정해야 함)

#### 3-1. 헤더와 서명

- 헤더(모두 필수)
  - `X-Dandelion-Key-Id`: 키 id
  - `X-Dandelion-Timestamp`: 유닉스 초, 숫자만(`^[0-9]{1,12}$`)
  - `X-Dandelion-Signature`: `v1=<소문자 hex 64자>`
  - `Idempotency-Key`: 결정 4-1 형식
  - 본문이 있으면 `Content-Type: application/json`
- 서명 문자열(줄바꿈은 `\n` 하나, 끝에 줄바꿈 없음):

  ```text
  v1
  <X-Dandelion-Timestamp 값 그대로>
  <메서드 대문자>
  <경로+쿼리, 요청 그대로>
  <Idempotency-Key 값 그대로>
  <본문 원본 바이트의 SHA-256 소문자 hex>
  ```

- 서명 = `hex(HMAC-SHA256(key = 비밀 문자열의 UTF-8 바이트, message = 서명 문자열의 UTF-8 바이트))`.
- **HMAC 키 (사용자 결정 D-9)**: 운영 비밀은 hex 64자 문자열이다. 이 문자열을 **hex로 풀지 않고 문자열 그대로**
  (UTF-8 64바이트) HMAC 키로 쓴다. 단델리온도 같은 방식으로 서명한다.
  - **확인 항목**: 단델리온 구현이 hex 디코드(32바이트 키)를 하지 않는지, 아래 예시 값으로 같은 서명이 나오는지
    연동 시험 전에 확인한다. 두 쪽 방식이 다르면 모든 요청이 401 `invalid_signature`가 된다.
- 빈 본문의 해시는 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.
- 맞춰 보기용 예시(테스트 전용 값, 운영에 쓰지 않는다). 단위 테스트와 단델리온 구현이 같은 결과를 내야 한다.
  - 비밀: `test-secret-0123456789abcdef0123456789abcdef` (형식 검사를 받지 않는 서명 계산 예시. 운영 비밀은 hex 64자)
  - Timestamp `1796000000`, 메서드 `POST`,
    경로 `/integrations/dandelion/v1/choidolsang/inquiries/11111111-1111-4111-8111-111111111111/status`,
    Idempotency-Key `9f1c2d3e-4b5a-4c6d-8e7f-001122334455`
  - 본문(UTF-8, 공백 없음): `{"status":"rejected","expectedStatus":"pending","reason":"일정이 맞지 않습니다."}`
  - 본문 SHA-256: `6c4c35ffb523eba8c85189600e9511e11c316493c72c3f273953af1e72da218a`
  - 서명 헤더: `v1=b0d6fb64c88029f356ba9240196a93bca0ddfe8528cb973bcc111996b4aa8a19`
    (Issue #57에서 경로가 바뀌어 서명도 바뀌었다. 옛 경로의 예시 서명은 `v1=9698aa80…c1841a3`)

#### 3-2. 키 id와 서비스 매핑

- 키 id: 초이돌상 `dnd-choidolsang-01`, 굿플레이스 `dnd-goodplace-01`(사용자 결정). 형식 `^dnd-(choidolsang|goodplace)-[0-9]{2}$`.
- **서비스는 키 id 접두사로 정하고, 이 규칙은 코드 상수에 둔다**(사용자 결정).
  - `dnd-choidolsang-*` → `choidolsang`, `dnd-goodplace-*` → `goodplace`.
  - 이 형식에 맞지 않는 키 id가 설정에 있으면 백엔드가 시작하지 않는다.
- 키 하나 = 서비스 하나.
- 굿플레이스 키는 이미 만들어 두었다. 1차에는 굿플레이스 엔드포인트가 없으므로 이 키로는 `ping`과
  `GET /goodplace/openapi.json`만 통과한다. `/choidolsang/...` 경로는 403 `service_not_allowed`다.
- 키 id는 비밀 교체(3-4) 때 그대로 두고, 유출 같은 사고 때만 새 번호(`-02`)로 바꾼다.

#### 3-3. SSM과 설정 (사용자 결정 D-10)

- **비밀의 원본은 키마다 SSM SecureString 하나다.** soine이 32바이트 무작위 값을 hex 64자 문자열로 만들어 저장했다.
  - `/soine/prod/dandelion/webhook-hmac/dnd-choidolsang-01`
  - `/soine/prod/dandelion/webhook-hmac/dnd-goodplace-01`
  - 교체 중에만 이전 값을 따로 둔다: `/soine/prod/dandelion/webhook-hmac/<키 id>-previous` (3-4).
- `/soine/prod/backend/DANDELION_KEYS` 같은 JSON 묶음은 쓰지 않는다.
- 단델리온에는 사용자가 직접 옮긴다. 채팅·이메일·Git·로그에 남기지 않는다. AI 에이전트는 비밀값을 만들거나 읽거나 옮기지 않는다.

**deploy.sh가 읽어 `backend.env`에 넣는다(기본안).**

- 지금 `write_env_file`은 키 이름이 대문자(`^[A-Z][A-Z0-9_]*$`)여야 하고 `/soine/prod/<구역>/<키>` 경로만 받는다.
  그래서 dandelion 경로용 단계를 하나 더한다. 이 부분은 `deploy/deploy.sh` 변경이다.
  1. `aws ssm get-parameters-by-path --path /soine/prod/dandelion/webhook-hmac/ --with-decryption`
  2. 이름 마지막 부분이 `^dnd-(choidolsang|goodplace)-[0-9]{2}(-previous)?$`이 아니면 멈춘다(`die`).
  3. 값이 `^[0-9a-f]{64}$`가 아니면 멈춘다. 값은 출력하지 않는다.
  4. 환경변수 이름으로 바꾼다. 대문자로 바꾸고 `-`는 `_`로 바꾸며 앞에 `DANDELION_HMAC_`을 붙인다.
     - `dnd-choidolsang-01` → `DANDELION_HMAC_DND_CHOIDOLSANG_01`
     - `dnd-choidolsang-01-previous` → `DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS`
  5. backend 구역과 같은 임시 파일(600, root)에 이어 쓴 뒤 한 번에 `backend.env`로 옮긴다.
     파일이 반쯤 쓰인 채로 남지 않게 한다.
  6. 이 경로에 파라미터가 하나도 없어도 배포는 계속한다. 연동만 꺼진다.
- `-previous`만 있고 현재 값이 없으면 deploy.sh가 멈춘다.
- **팀장 확인**
  - EC2 인스턴스 역할에 `ssm:GetParametersByPath`(`/soine/prod/dandelion/*`) 권한이 있어야 한다.
  - SecureString 복호화(KMS) 권한도 있어야 한다.
  - 지금 권한이 `/soine/prod/backend/*` 등으로 좁혀져 있으면 넓혀야 한다.
- 참고: `migrate`·`admin-bootstrap`·`seed-demo` 일회성 컨테이너도 `backend.env`를 함께 쓰므로 이 값을 받는다.
  지금 `ADMIN_SESSION_SECRET`과 같은 상황이며, 이 ADR에서는 바꾸지 않는다.

**백엔드는 시작할 때 읽어 검증한다.**

- `DANDELION_HMAC_` 접두사 환경변수를 모두 읽는다.
- 이름을 키 id로 되돌린다(`DND_CHOIDOLSANG_01` → `dnd-choidolsang-01`).
- 키 id마다 비밀 슬롯을 둔다. 현재 값이 슬롯 0, `_PREVIOUS` 값이 슬롯 1이다.
- 하나도 없으면 연동을 끈다. 연동 엔드포인트는 모두 503 `SERVICE_UNAVAILABLE`이고, 나머지 앱은 정상 동작한다.
- 다음 경우에는 **시작에 실패**한다. 배포 6단계(헬스 체크)에서 멈추고 이전 태그로 되돌린다.
  - 형식이 틀린 이름, 모르는 서비스 접두사
  - 값이 hex 64자가 아님
  - `_PREVIOUS`만 있음
  - 현재 값과 이전 값이 같음
- 키 끄기: 선택 설정 `/soine/prod/backend/DANDELION_DISABLED_KEY_IDS`(쉼표로 구분한 키 id). 지금 deploy.sh로 그대로 들어간다.
  여기 적힌 키는 서명이 맞아도 403 `key_disabled`다.
- 로컬은 `apps/backend/.env`에 개발용 `DANDELION_HMAC_DND_CHOIDOLSANG_01`을 넣는다.
- `.env.example`과 `deploy/.env.example`에는 변수 이름과 설명만 적는다(값 없음).

#### 3-4. 비밀 교체 절차 (같은 키 id에 비밀 2개)

`secretSlot` 0은 현재 값, 1은 이전 값(`-previous`)이다. AWS 작업은 사용자가 한다(비밀값을 다루므로).

1. 현재 값을 `/soine/prod/dandelion/webhook-hmac/<키 id>-previous`(SecureString)에 복사한다.
2. 새 값(32바이트 무작위, hex 64자)으로 `/soine/prod/dandelion/webhook-hmac/<키 id>`를 덮어쓴다.
3. 지금 태그로 배포를 다시 돌린다(`deploy.sh $(cat /opt/soine/current-tag)` 또는 Deploy 워크플로 수동 실행).
   - `backend.env`가 바뀌면 compose가 백엔드 컨테이너를 다시 만든다(구현 때 확인할 것).
   - 이때부터 두 값을 모두 받는다.
   - 1~3 사이에는 돌고 있는 백엔드가 메모리에 든 예전 값을 쓰므로 끊기지 않는다.
4. 새 값으로 서명한 `POST /ping`이 `secretSlot: 0`, 이전 값으로 서명한 `ping`이 `secretSlot: 1`인지 확인한다.
5. 사용자가 단델리온의 비밀을 새 값으로 바꾼다.
6. 감사 로그에서 한동안(예: 하루) 그 키의 `secret_slot = 1` 요청이 없는지 본다.
7. `-previous` 파라미터를 지우고 3번처럼 다시 배포한다. 이제 새 값 하나만 받는다.

- 교체를 시작할 때 `-previous`가 이미 있으면 덮어쓰지 않는다. 이전 교체를 7번까지 끝낸 뒤 다시 시작한다.
- 유출이 의심될 때는 다음 순서로 한다.
  1. `DANDELION_DISABLED_KEY_IDS`에 키 id를 넣고 재배포한다. 그 키의 모든 요청이 403이 된다.
  2. 새 값으로 바꾸되 `-previous`는 두지 않는다. 유출된 값을 곧바로 끊기 위해서다.
  3. 필요하면 새 키 id(`-02`)를 만든다.

#### 3-5. 원본 본문으로 서명 검증

- `main.ts`: `NestFactory.create(AppModule, { rawBody: true })`. Nest가 JSON 본문을 파싱하면서 `req.rawBody`(Buffer)를 남긴다.
- 서명 해시는 `req.rawBody`(없으면 빈 Buffer)로 만든다. 파싱된 `req.body`를 다시 직렬화하지 않는다.
- 본문이 있는데 `Content-Type`이 JSON이 아니면 `rawBody`가 비어 서명이 안 맞을 수 있으므로, 연동 경로는 본문이 있으면
  `application/json`만 받는다(아니면 400). JSON 본문 한도는 기본 100KB를 그대로 쓴다(넘으면 400 `INVALID_REQUEST`).
- 본문 파서는 가드보다 먼저 돈다. 그래서 JSON이 깨진 요청은 인증 전에 400이 된다(정보는 드러나지 않는다).

#### 3-6. 경로+쿼리 정규화

- **정규화하지 않는다.** 서버는 `req.originalUrl`(요청 줄의 request-target 그대로: 경로 + `?쿼리`, 호스트 없음,
  퍼센트 인코딩 그대로)을 서명 문자열에 쓴다. 단델리온도 보내는 바이트 그대로 서명한다.
- 1차 API는 쿼리를 쓰지 않는다. 쿼리가 붙은 요청은 400으로 거절한다(서명 전 검사).
- 경로에 `//`, `/./`, `/../`, 끝 `/`가 있으면 404(라우팅 실패). Caddy `reverse_proxy`는 경로를 바꾸지 않고 넘긴다(구현 때 확인).

#### 3-7. 시각 검사

- `|서버 시각(초) − Timestamp| ≤ 300`이면 통과. 300초 초과 차이(과거·미래 모두)는 401 `timestamp_out_of_range`.
- 서버 시각은 EC2 시스템 시각(Amazon Time Sync)이다. 단델리온 쪽 시각도 NTP로 맞춰야 한다.
- 300초 안의 재전송은 멱등 키가 막는다. 멱등 키가 서명에 들어 있어서 남이 키를 바꿔 다시 보낼 수 없다.

#### 3-8. 검사 순서와 401·403 기준

1. 경로가 연동 접두사인지 → 아니면 기존 처리.
2. 한도: IP별 인증 실패 한도(3-9) 초과면 429.
3. 연동 설정 없음 → 503.
4. 헤더 4개 존재·형식 → 없거나 틀리면 401 `missing_headers`(멱등 키 형식만 틀리면 400 `IDEMPOTENCY_KEY_REQUIRED`).
5. 시각 범위 → 401 `timestamp_out_of_range`.
6. 키 id 찾기 + 서명 검증(비밀마다 HMAC 계산 → 길이 확인 → `crypto.timingSafeEqual`) →
   모르는 키 id와 서명 불일치는 **구분하지 않고** 401 `invalid_signature`(모르는 키 id에도 가짜 비밀로 같은 계산을 해 시간 차를 줄인다).
7. 키가 꺼져 있음 → 403 `key_disabled`.
8. 키의 서비스 ≠ 엔드포인트 서비스 → 403 `service_not_allowed`.
9. 키별 한도 → 429.
10. DTO 검증(전역 `ValidationPipe`) → 400.
11. 멱등 처리와 업무 동작(결정 4).

- 정리: **누구인지 확인 못 하면 401, 누구인지는 맞지만 허락되지 않으면 403.**
- 구현: 가드 `DandelionSignatureGuard` + 데코레이터 `@DandelionService('choidolsang' | 'goodplace' | 'any')`.
  `admin` 가드(`AdminSessionGuard`)와 섞지 않는다. 기존 `controller-guards.spec.ts`처럼 "연동 컨트롤러는 모두 이 가드와
  서비스 데코레이터를 단다"를 검사하는 테스트를 둔다.

#### 3-9. 한도(429)

- 저장 위치: **백엔드 프로세스 메모리**. 운영 백엔드가 컨테이너 하나라 충분하다. 재시작하면 초기화된다(받아들인다).
- 기준(D-11)
  - 키별: 1분에 60건(토큰 버킷, 한 번에 최대 20건). 재전송(저장 결과 반환)도 센다.
  - IP별 인증 실패(401): 1분에 20건. 넘으면 그 IP의 연동 요청을 1분 동안 429.
- `Retry-After`는 다음 토큰이 생길 때까지의 초(올림, 최소 1).
- 컨테이너를 둘 이상 띄우게 되면 DB 표(`integration` 스키마)로 옮긴다(재검토 조건).

#### 3-10. 감사 로그

- 표 `integration.dandelion_audit_logs`에 인증을 통과한 요청마다 한 줄을 남긴다(결정 4의 표 정의).
  - 누가: `key_id`, `service`, `secret_slot`, `client_ip`
  - 무엇을: `action`(예: `inquiry.reject`, `reservation.create`), `method`, `path`, `target_type`, `target_id`(UUID),
    `idempotency_key`, `request_hash`, `status_code`, `error_code`, `outcome`(`succeeded` · `rejected` · `replayed` · `failed`)
  - 언제: `created_at`, `duration_ms`, `request_id`
  - **요청 본문·응답 본문은 넣지 않는다**(예약자 연락처 같은 개인정보). 본문은 멱등 표에만 7일 남는다.
- 성공 때는 업무 트랜잭션 안에서 함께 쓴다(성공했는데 로그가 없는 일이 없게). 실패·재전송은 응답을 정한 뒤 따로 쓴다.
  따로 쓰기가 실패해도 응답은 그대로 보내고 표준 출력에 남긴다.
- 인증 실패(401)는 DB에 쓰지 않고 표준 출력(JSON 한 줄: 시각, IP, 받은 키 id 앞 64자, reason)에만 남긴다.
  표가 공격으로 불어나는 것을 막는다.
- 보관 기간: 1년(D-12). 정리는 결정 4-5와 같은 방식.
- 백오피스에서 감사 로그를 보는 화면은 1차에 만들지 않는다(DB에서 직접 조회).

### 4. 멱등 저장 (사람이 확정해야 함)

#### 4-1. 멱등 키

- 형식 `^[A-Za-z0-9_.:-]{8,200}$`. 단델리온은 액션 실행마다 UUID v4를 새로 만들고, 다시 시도할 때 같은 값을 쓴다.
- 요청 지문 `request_hash` = SHA-256(`<메서드>\n<경로>\n<본문 SHA-256 hex>`). 본문은 **원본 바이트** 기준이라
  공백·키 순서만 달라도 다른 요청이다(단델리온은 다시 보낼 때 같은 바이트를 보내야 한다).
- `ping`은 멱등 키 헤더를 받되(서명에 들어가므로) 저장하지 않는다.

#### 4-2. 표 (새 스키마 `integration`)

- `integration` 스키마를 새로 만든다. `admin`은 관리자 계정·세션 전용이라 섞지 않는다.
- `integration` 표는 `admin`·`choidolsang`·`goodplace` 표와 **외래키를 맺지 않는다**(`target_id`는 UUID 값만 둔다).
- Prisma `datasource.schemas`에 `"integration"`을 더한다.

```prisma
/// 단델리온 연동 요청의 첫 결과 (ADR-0020). (키 id, 멱등 키)마다 하나. 성공한 업무 변경과 같은 트랜잭션에 쓴다.
model DandelionIdempotencyRecord {
  keyId          String   @db.VarChar(64)
  idempotencyKey String   @db.VarChar(200)
  service        String   @db.VarChar(20)   // choidolsang | goodplace (enum은 admin 스키마 것을 쓰지 않는다)
  method         String   @db.VarChar(10)
  path           String   @db.VarChar(500)
  requestHash    String   @db.Char(64)
  statusCode     Int
  responseBody   Json     @db.JsonB
  targetType     String?  @db.VarChar(40)
  targetId       String?  @db.Uuid
  createdAt      DateTime @default(now()) @db.Timestamptz(3)
  expiresAt      DateTime @db.Timestamptz(3)  // createdAt + 7일

  @@id([keyId, idempotencyKey])
  @@index([expiresAt], map: "dandelion_idempotency_expires_at_idx")
  @@map("dandelion_idempotency_records")
  @@schema("integration")
}

/// 단델리온 연동 감사 로그 (ADR-0020). 인증을 통과한 요청마다 한 줄. 본문은 넣지 않는다.
model DandelionAuditLog {
  id             String   @id @default(uuid()) @db.Uuid
  requestId      String   @db.Uuid
  keyId          String   @db.VarChar(64)
  service        String   @db.VarChar(20)
  secretSlot     Int
  clientIp       String?  @db.VarChar(45)
  action         String   @db.VarChar(60)
  method         String   @db.VarChar(10)
  path           String   @db.VarChar(500)
  idempotencyKey String?  @db.VarChar(200)
  requestHash    String?  @db.Char(64)
  targetType     String?  @db.VarChar(40)
  targetId       String?  @db.Uuid
  statusCode     Int
  errorCode      String?  @db.VarChar(40)
  outcome        String   @db.VarChar(20)   // succeeded | rejected | replayed | failed
  durationMs     Int
  createdAt      DateTime @default(now()) @db.Timestamptz(3)

  @@index([createdAt], map: "dandelion_audit_logs_created_at_idx")
  @@index([keyId, createdAt(sort: Desc)], map: "dandelion_audit_logs_key_id_idx")
  @@index([targetId], map: "dandelion_audit_logs_target_id_idx")
  @@map("dandelion_audit_logs")
  @@schema("integration")
}
```

- 상태 열("처리 중")은 두지 않는다. 행은 성공(또는 저장하기로 한 실패)이 확정될 때만 생긴다(4-3).

#### 4-3. 처리 순서, '처리 중' 표시, 잠금

한 요청은 Prisma 대화형 트랜잭션 하나(`timeout` 8초, `maxWait` 2초)에서 처리한다.

1. `SELECT pg_try_advisory_xact_lock(hashtext(keyId), hashtext(idempotencyKey))`
   - `false`면 같은 키가 다른 트랜잭션에서 처리 중이다 → 409 `IDEMPOTENCY_IN_PROGRESS`, `Retry-After: 1`. 트랜잭션 종료.
   - 이 잠금이 곧 '처리 중' 표시다. 트랜잭션이 끝나면(커밋·롤백·연결 끊김) PostgreSQL이 스스로 푼다.
     프로세스가 죽어도 '처리 중'이 남지 않는다.
   - 해시가 우연히 겹치면 다른 키 요청이 잠깐 409를 받는다. 단델리온이 다시 시도하면 된다.
2. `dandelion_idempotency_records`에서 (keyId, idempotencyKey) 행을 읽는다(만료 전 행만).
   - 있고 `requestHash`가 같으면: 저장한 `statusCode`·`responseBody`를 `Idempotent-Replayed: true`와 함께 돌려준다.
     업무 동작은 하지 않는다.
   - 있고 `requestHash`가 다르면: 422 `IDEMPOTENCY_MISMATCH`.
3. 대상 행을 `FOR UPDATE`로 잠그고 `expectedStatus`·`expectedUpdatedAt`을 비교한다(결정 1-4).
4. 기존 서비스 메서드를 **같은 트랜잭션 클라이언트로** 부른다.
5. 응답 `data`를 같은 트랜잭션 안에서 만든다(커밋 전 상태를 읽는다).
6. 멱등 행과 감사 로그 행을 쓰고 커밋한다.
7. 4~6 중 하나라도 실패하면 전부 롤백한다. 멱등 행도 남지 않으므로, 같은 키로 다시 보내면 처음부터 다시 처리한다.

- 실패 결과 저장(D-13 A, 사용자 결정): 업무 규칙 실패(404, 409 `STATE_CHANGED`·`ALREADY_EXISTS`, 422 `INVALID_TRANSITION`·
  `BUSINESS_RULE_VIOLATION`)는 롤백한 뒤 **따로 짧은 트랜잭션**으로 멱등 행만 저장한다. 같은 키 재요청이 같은 답을 받는다.
  400·401·403·429·5xx와 `IDEMPOTENCY_*`는 저장하지 않는다(고쳐서 같은 키로 다시 보낼 수 있다).
  따로 저장하기 전에 다른 요청이 같은 키로 들어오면 그 요청이 업무를 다시 판단한다(같은 결과가 나오거나, 상태가 바뀌었으면 그 결과).

#### 4-4. 기존 서비스가 트랜잭션을 받게 하기

- 고를 방법: **트랜잭션 인자를 명시적으로 넘긴다**(대안 5의 AsyncLocalStorage 방식은 고르지 않음).
  - 1차에 쓰는 메서드에 마지막 선택 인자 `tx?: Prisma.TransactionClient`를 더한다.
    - `ChoidolsangInquiriesService`: `create`, `update`, `addRecord`, `updateRecord`, `reject`, `reopen`, `findByCode`
    - `ChoidolsangReservationsService`: `create`, `update`, `cancel`, `complete`, `findByCode`
    - `ChoidolsangConceptsService`: `create`, `update`, `remove`, `findById`
    - 굿플레이스 서비스는 1차에 고치지 않는다.
  - 메서드 안의 `this.prisma.$transaction(fn)`은 `runInTransaction(this.prisma, tx, fn)` 도우미로 바꾼다.
    `tx`가 있으면 그 안에서 `fn(tx)`를 바로 부르고, 없으면 지금처럼 새 트랜잭션을 연다.
  - 트랜잭션 없이 쓰던 메서드(문의 `create`·`update`·`reject`·`reopen`, 컨셉 `create`·`update`·`remove`)는 `tx ?? this.prisma`로 쓴다.
  - 끝에 다시 읽는 `findByCode`도 같은 `tx`로 읽는다.
  - 화면용 컨트롤러는 `tx`를 넘기지 않으므로 동작이 그대로다. 기존 테스트가 그대로 통과해야 한다.
- 무작위 코드 재시도(사실 8): `tx`가 있으면 재시도하지 않는다. 코드가 겹치면(32^8분의 1) 전체를 롤백하고
  503 `SERVICE_UNAVAILABLE`로 돌려준다. 단델리온이 같은 멱등 키로 다시 보내면 새 코드로 처리된다.
- 잠금 순서는 기존 규칙을 따른다. 초이돌상은 문의 → 예약 순서로 잠근다(예약 만들기가 문의 행을 먼저 잠근다).
  굿플레이스(다음 작업)는 기존 규칙(미팅 → 계약 → 매물)을 따른다.

#### 4-5. 보관과 정리 (크론 없음)

- `expiresAt = createdAt + 7일`. 읽을 때 `expiresAt > now()`인 행만 쓴다(정리 전이라도 7일이 지난 행은 없는 것으로 본다).
- 정리: 연동 요청을 처리한 뒤(응답과 별개로) 하루 한 번 이하로, 만료 후 1일 지난 행을 한 번에 최대 500건 지운다.
  마지막 정리 시각은 프로세스 메모리에 둔다. 알림의 `deleteOldResolved`와 같은 "부를 때 함께" 방식이다.
- 감사 로그도 같은 방식으로 1년 지난 행을 지운다.
- 7일이 지난 키를 다시 쓰면 새 요청으로 처리된다. 단델리온은 7일이 넘은 액션을 같은 키로 다시 보내지 않는다(연동 규칙).

### 5. CDC 영향

- API는 기존 서비스로 바꾸므로, 화면에서 같은 동작을 했을 때와 **똑같은 행 변경**이 생긴다. CDC 쪽에서 화면 변경과 API 변경을
  구분하는 열은 없다(누가 바꿨는지는 감사 로그로만 안다, D-14).
- 한 동작의 변경은 한 트랜잭션으로 커밋되므로 논리 복제에서도 한 묶음으로 같이 온다.
- API 응답이 CDC보다 먼저 온다. 단델리온은 응답 `data`를 바로 쓰고, CDC는 뒤따라 맞춰진다.
- 저장한 결과를 돌려주는 재요청과 `ping`은 행을 바꾸지 않으므로 CDC 이벤트가 없다.
- 운영 publication `dandelion_choidolsang`은 `FOR TABLE` 목록(`concepts`, `inquiries`, `inquiry_records`, `reservations`)이다(D-15, 팀장 확인).
  그래서 새 `integration` 스키마 표(멱등·감사)와 `choidolsang.notifications`는 publication에 들어가지 않는다.
  나중에 publication을 `FOR TABLES IN SCHEMA`·`FOR ALL TABLES`로 바꾸면 `integration` 표가 섞이지 않는지 다시 확인한다.

| 엔드포인트 | `inquiries` | `inquiry_records` | `reservations` | `concepts` |
| --- | --- | --- | --- | --- |
| C1 문의 추가 | INSERT (`pending`) | INSERT (첫 기록) | - | - |
| C2 문의 수정 | UPDATE (선택 항목, `updatedAt`) | - | - | - |
| C3 거절·재개 | UPDATE (`status`, `rejectionReason`) | - | - | - |
| C4 기록 추가 | UPDATE (`inquiredOn`, `updatedAt` — 날짜가 같아도 `updatedAt`은 바뀜) | INSERT | - | - |
| C5 기록 수정 | UPDATE (`inquiredOn`, `updatedAt`) | UPDATE | - | - |
| C6 예약 만들기 | UPDATE (`status=confirmed`, `rejectionReason=null`) | - | INSERT (`reserved`) | - |
| C7 예약 수정 | - | - | UPDATE | - |
| C8 업무 완료 | - | - | UPDATE (`completed`, `completedAt`) | - |
| C9 취소환불 | UPDATE (`status=cancelled`) | - | UPDATE (`cancelled`, `cancelledAt`, `refundAmount`, `cancelRevenue`) | - |
| C10 컨셉 추가 | - | - | - | INSERT |
| C11 컨셉 수정 | - | - | - | UPDATE |
| C12 컨셉 숨김 삭제 | - | - | - | UPDATE (`deletedAt`) — DELETE 이벤트가 아니다 |
| 백오피스 문의 숨김 삭제 (ADR-0030) | UPDATE (`deletedAt`, `updatedAt`) | - | - | - |

- (2026-12-09 추가, ADR-0029 결정 7-3) 예약 지출 `reservation_expenses`: 백오피스 예약 만들기(지출 포함)는 INSERT × 줄 수,
  백오피스 예약 수정은 바뀐 줄 UPDATE·새 줄 INSERT·뺀 줄 **DELETE**(물리 삭제, REPLICA IDENTITY 기본값이라 `id`만 온다), 예약 행은 UPDATE.
  C6·C7은 지출을 건드리지 않는다. 처음으로 초이돌상 CDC에 물리 DELETE가 흐른다.
  C13은 지출 INSERT, C14는 UPDATE, C15는 **DELETE**(`id`만)이고, 세 작업 모두 예약 행 UPDATE(예약중은 `totalAmount`·`updatedAt`, 업무 완료는 `updatedAt`)가 함께 온다.
- 1차 API에는 물리 DELETE가 없다(2026-12-09 C15가 처음 더해졌다, 위 줄). 숨김 삭제(C12)는 UPDATE(`deletedAt`)로 온다. 단델리온은 `deletedAt`이 채워진 컨셉을
  삭제된 것으로 다뤄야 한다. 숨김 삭제된 컨셉을 참조하던 문의·예약은 그대로 남는다.
- `notifications`(지난 예약 알림)는 API가 건드리지 않는다. 관리자가 알림 목록을 열 때 맞춰진다(ADR-0013).
  그래서 C8로 완료해도 알림의 `resolvedAt`은 다음 목록 조회 때 채워진다.
- 굿플레이스: 1차에는 엔드포인트도 publication도 없다. 다음 작업에서 publication 범위(개인정보: 고객 연락처,
  의뢰인·임대인 연락처 포함)와 엔드포인트를 함께 정한다. 참고로 G10(미팅 매물 빼기)은 `meeting_listings` 물리 DELETE이며,
  복합 기본 키(`meetingId`, `listingId`)가 replica identity가 된다.

### 6. 1차 범위

사용자 결정(2026-11-30):

- 연다: P1, C1~C12 (초이돌상 전부. 되돌릴 수 없는 C8 업무 완료, C9 취소환불, C12 컨셉 숨김 삭제 포함).
  C9는 `refundAmount` 필수.
- 공통으로 만든다: 서명 검증, 멱등 저장, 감사 로그, 한도, 키별 서비스 구분(`choidolsang`·`goodplace` 모두 지원).
- 만들지 않는다: 문의 삭제(서비스에 없는 동작은 만들지 않는다).
- 다음 작업: 굿플레이스 엔드포인트(G1~G16), 굿플레이스 publication. 굿플레이스 키 `dnd-goodplace-01`은 이미 만들어 두었다(1차에는 `ping`만 통과).

## 대안 (Alternatives)

1. 기존 `/admin/...` API에 API 키 인증을 더해 그대로 열기.
2. 범용 "레코드 고치기" 엔드포인트(표·열·값을 받는 PATCH).
3. SSM `/soine/prod/backend/DANDELION_KEYS` 하나에 모든 키·비밀을 JSON으로 두기(첫 초안의 안).
4. '처리 중' 행을 먼저 별도 트랜잭션으로 커밋하고(`status=processing`), 끝나면 결과로 고치기.
5. AsyncLocalStorage(예: `@nestjs-cls/transactional`)로 트랜잭션을 서비스에 몰래 넘기기.
6. 멱등·감사 표를 `admin` 스키마에 두기.
7. 한도를 DB 표나 Redis에 두기.
8. 경로에 서비스 이름 넣기(`/integrations/dandelion/v1/choidolsang/...`).
9. ID로 화면 번호(code) 쓰기.

## 대안 기각 이유

1. 사용자 요구(화면용 API를 열지 않는다)에 어긋난다. 화면 API는 세션·쿠키 전제이고 응답 형식도 다르다.
2. 서비스 계층(상태 계산, 매물·미팅 상태 동기화, 환불 계산)을 건너뛴다. 사용자 요구에 어긋난다.
3. 사용자 결정으로 비밀 원본을 키마다 `/soine/prod/dandelion/webhook-hmac/<키 id>`에 두었다.
   - 키 하나만 바꿀 때 다른 키 값을 건드리지 않는다.
   - SSM 권한도 키 경로 단위로 나눌 수 있다.
   - JSON을 손으로 고치다 형식이 깨져 시작에 실패할 위험이 없다.
   - 대신 deploy.sh에 dandelion 경로를 읽는 단계가 하나 더 생긴다.
4. 사용자 요구("업무 변경과 같은 트랜잭션에 저장")에 어긋나고, 프로세스가 죽으면 '처리 중' 행이 남아 시간 초과 규칙이 따로 필요하다.
5. 새 의존성이 생기고, 어떤 쿼리가 어느 트랜잭션에 들어가는지 코드에서 안 보인다. 1차에 바꿀 메서드가 서비스 3개에 15개 안팎이라 명시적 인자로 충분하다.
6. `admin`은 사람 관리자 계정·세션 경계다(ADR-0014). 기계 연동 기록을 섞으면 권한·정리 정책이 흐려진다.
7. 백엔드 컨테이너가 하나라 과하다. 컨테이너가 늘면 재검토한다.
8. 사용자 요구(키로 구분)에 어긋난다. 키와 경로가 어긋나는 경우를 따로 처리해야 한다.
   → 2026-12-01 채택으로 바꿨다(Issue #57). 서비스는 계속 키로 정하고, 경로의 서비스는 키 서비스와 같아야 한다(다르면 403).
9. 계약·컨셉·기록은 code가 없고, 문의·예약 번호가 같아 헷갈린다. CDC 기본 키와도 다르다.

## 영향 (Consequences)

### 장점

1. 단델리온이 기존 업무 규칙(상태 전환, 예약·문의 동기화)을 그대로 지키며 쓴다.
2. 재시도해도 두 번 바뀌지 않는다. 실패하면 아무것도 남지 않는다.
3. 누가(키) 무엇을 언제 바꿨는지 감사 로그로 남는다.
4. 화면용 API와 세션 경계는 바뀌지 않는다.

### 단점/리스크

1. 서비스 메서드에 `tx` 인자를 더하는 리팩터링이 기존 화면 동작을 깨뜨릴 수 있다(테스트로 막는다).
2. `expectedUpdatedAt` 시각 비교가 CDC 값 형식(마이크로초 표기, 시간대) 때문에 어긋날 수 있다.
3. 서비스 예외를 메시지 문자열로 오류 코드에 맞추는 부분은 서비스 메시지가 바뀌면 조용히 틀어진다.
4. 1차에 되돌릴 수 없는 동작을 연다. AI 에이전트가 잘못 부르면 사람이 화면에서도 되돌릴 수 없다.
   - C6 문의 확정: 문의를 대기로 못 돌린다. 예약 취소(문의 `cancelled`)로만 정리된다.
   - C8 업무 완료: 완료 시각 기준으로 매출에 들어간다.
   - C9 취소환불: 환불액·취소 수익이 매출에 들어간다.
   - C12 컨셉 숨김 삭제: 되살리기 API가 없다.
   - C15 예약 지출 지우기(2026-12-09 추가, ADR-0029): 지출 줄을 물리 삭제한다. 다시 더할 수만 있고 id는 새로 생긴다.
5. 한도·정리 시각을 메모리에 두므로 재시작하면 초기화된다.
6. 공개 HTTPS에 새 쓰기 경로가 열린다. 비밀 유출 시 예약 데이터를 바꿀 수 있다.
7. 동시성·트랜잭션 묶음은 mock 단위 테스트로는 확인되지 않는다.

## 비용 (Cost)

### 산정 기준

1. 기존 EC2·RDS를 그대로 쓴다. 새 AWS 리소스는 SSM SecureString 파라미터 키마다 1개(교체 중에는 2개)와 선택 설정 1개뿐이다(Standard, 기본 KMS 키).
2. 요청량 가정: 하루 수백 건 이하. 멱등 표는 7일치, 감사 로그는 1년치.

### 예상 비용

1. 월 고정비: 0원 (Standard 파라미터 무료, 기본 `aws/ssm` 키 무료)
2. 월 변동비: 거의 0원 (RDS 저장 공간 수 MB 안팎)
3. 월 합계(예상): 0원 수준

### 민감도/변동 조건

1. 요청이 하루 수만 건을 넘으면 감사 로그 저장량과 정리 비용을 다시 본다.
2. 컨테이너를 늘리면 한도 저장소(DB 또는 Redis) 비용이 생긴다.

## 완화 전략

1. 리팩터링은 화면용 경로 동작이 그대로인지 기존 서비스 테스트를 모두 통과시키고, `tx`를 넘긴 경우의 테스트를 더한다.
2. `expectedUpdatedAt`은 시각(Date)으로 바꿔 밀리초 단위로 비교하고, 단델리온과 형식 예시를 주고받아 맞춘다(D-16).
3. 서비스 예외 → 오류 코드 대응표에 테스트를 둔다. 나중에 서비스가 업무 오류를 종류별 예외로 던지게 바꾼다(재검토).
4. 되돌릴 수 없는 동작(C6·C8·C9·C12·C15)은 감사 로그의 `action`으로 따로 찾을 수 있게 한다(C15는 `reservation.expense.delete`). C9는 `refundAmount`를 필수로 받아
   서버가 환불액을 임의로 정하지 않는다. 사고가 나면 키를 끄고(5번) DB에서 사람이 바로잡는다.
   단델리온 쪽에서 이 동작들을 사람 확인 뒤에만 부르도록 권한다.
5. 키 끄기(`DANDELION_DISABLED_KEY_IDS`)와 재배포로 몇 분 안에 연동을 막을 수 있다. 절차를 운영 문서에 적는다.
6. 실제 PostgreSQL로 도는 연동 테스트(동시 요청, 롤백, 재전송)를 CI의 DB 작업에 더한다(D-17).

## 적용 범위 (Scope)

- `apps/backend`: 새 모듈 `src/integrations/dandelion/`, `main.ts`(rawBody), `app.module.ts`, 초이돌상 서비스
  3개(`inquiries.service.ts`, `reservations.service.ts`, `concepts.service.ts`)의 트랜잭션 인자,
  Prisma 스키마·마이그레이션(`integration` 스키마).
- `packages/api-contract`: 연동 API OpenAPI 명세.
- `deploy/deploy.sh`: `/soine/prod/dandelion/webhook-hmac/*`를 읽어 `backend.env`에 `DANDELION_HMAC_*`로 넣는 단계(3-3).
  EC2 인스턴스 역할의 SSM 읽기 권한은 팀장이 확인한다.
- `deploy/.env.example`, `apps/backend/.env.example`: `DANDELION_HMAC_*`, `DANDELION_DISABLED_KEY_IDS` 설명.
  Caddyfile·`compose.prod.yml`은 바꾸지 않는다.
- 백오피스, 고객 웹, 관리자 세션, `admin` 스키마는 바꾸지 않는다.
- 굿플레이스 서비스 코드와 굿플레이스 publication은 1차에 바꾸지 않는다. 연동 공통 구조(키 설정, 가드)만 굿플레이스 값을 받는다.

## 롤백/재검토 조건

- 롤백: `DANDELION_DISABLED_KEY_IDS`에 키 id를 넣거나 `/soine/prod/dandelion/webhook-hmac/*`를 지우고 재배포하면
  연동이 멈춘다(코드 되돌리기 불필요).
  `integration` 스키마는 남겨도 다른 기능에 영향이 없다.
- 재검토
  1. 굿플레이스를 열 때(G1~G16, publication). 이 ADR을 고치거나 새 ADR을 쓴다.
  2. 되돌릴 수 없는 동작(C6·C8·C9·C12·C15)에서 잘못된 호출이 생길 때(연동 범위 축소 검토).
  3. 백엔드 컨테이너를 둘 이상 띄울 때(한도·정리 시각 저장소).
  4. 단델리온이 읽기 API나 대량 처리를 요구할 때.
  5. 비밀 유출 등 보안 사고가 있을 때.

## 사용자 결정 목록

사용자가 2026-11-30에 정했다(팀장 전달). D-11 이후는 "추천안대로"로 정했다.

| # | 결정 | 선택지 | 결정 |
| --- | --- | --- | --- |
| D-1 | ID 형식 | A 내부 UUID / B 화면 번호(code) | **A** |
| D-2 | 문의 확정(예약 만들기, C6)을 1차에 열지 | A 연다 / B 2차 | **A** 연다 |
| D-3 | 업무 완료(C8)·취소환불(C9)을 1차에 열지 | A 1차에 둘 다 / B 2차에 둘 다 / C 업무 완료만 1차 | **A** 둘 다 연다. C9는 `refundAmount` 필수 |
| D-4 | 돌상 컨셉 추가·수정·숨김 삭제(C10~C12) | A 열지 않음 / B 연다 | **B** 연다(숨김 삭제 포함) |
| D-5 | 문의 삭제 | A 만들지 않음 / B 숨김 삭제 기능을 새로 만든다 | **A** 서비스에 없는 동작은 만들지 않는다. (2026-12-09 ADR-0030: 서비스에는 문의 숨김 삭제가 생겼으나 웹훅은 만들지 않음) |
| D-6 | 굿플레이스 | A 1차 제외 / B 1차에 같이 연다 | **A** 1차 제외(다음 작업). 공통 구조는 두 서비스용으로 만든다. 굿플레이스 publication도 이번에는 만들지 않는다 |
| D-7 | 문의 기록 수정(C5)의 잠금 | A 잠금 없음 / B C5 제외 / C `inquiry_records`에 `updatedAt` 추가 | **A** |
| D-8 | 상태 전환의 `note`/`reason` | A 거절 사유로만 쓴다 / B 모든 전환 메모를 문의 기록에 덧붙인다 | **A** |
| D-9 | HMAC 키 바이트 | A 비밀 문자열 그대로(UTF-8) / B hex 디코드한 32바이트 | **A** hex 64자 문자열을 그대로(UTF-8 64바이트) 키로 쓴다. 단델리온도 같은 방식(**확인 항목**, 3-1) |
| D-10 | 비밀 만들기·보관·전달 | - | soine이 만들었다(32바이트 무작위, hex 64자). SecureString `/soine/prod/dandelion/webhook-hmac/dnd-choidolsang-01`, `.../dnd-goodplace-01`이 원본. deploy.sh가 읽어 `backend.env`에 넣는다. 교체 때는 `<키 id>-previous`를 함께 둔다(3-4). 단델리온에는 사용자가 직접 옮긴다 |
| D-11 | 한도 | A 키별 60건/분(버스트 20), IP별 인증 실패 20건/분 / B 다른 값 | **A** |
| D-12 | 감사 로그 보관 | A 1년 / B 90일 / C 무기한 | **A** 1년 |
| D-13 | 실패 결과도 멱등 저장할지 | A 업무 규칙 실패(404·409·422)는 따로 저장 / B 2xx만 저장 | **A** |
| D-14 | 화면에서 API 변경을 구분할지 | A 감사 로그로만 / B 서비스 표에 "변경 주체" 열 추가 | **A** |
| D-15 | publication 범위 | - | 확인함: `dandelion_choidolsang` = `FOR TABLE choidolsang.concepts, inquiries, inquiry_records, reservations`. `notifications` 빠짐 |
| D-16 | `expectedUpdatedAt` 형식 | ISO 8601(`2026-11-30T01:02:03.123Z`)로 받고 시각으로 비교 | 추천안대로. 단델리온이 CDC 값을 이 형식으로 바꿔 보내는지는 연동 시험 때 확인 |
| D-17 | 실제 DB 테스트 | A CI DB 작업에 연동 통합 테스트 추가 / B mock 단위 테스트만 | **A** |
| D-18 | OpenAPI 위치 | A `packages/api-contract/dandelion.openapi.yaml` 별도 파일 / B 기존 `openapi.yaml`에 추가 | **A** |
| - | 키 id·서비스 매핑 | - | 초이돌상 `dnd-choidolsang-01`, 굿플레이스 `dnd-goodplace-01`(키는 만들었고 엔드포인트는 다음 작업). 접두사 `dnd-choidolsang-*`·`dnd-goodplace-*`로 서비스를 정하며, 이 규칙은 코드 상수에 둔다 |
