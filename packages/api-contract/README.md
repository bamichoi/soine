# soine API Contract

프론트엔드·백오피스와 백엔드가 공유하는 OpenAPI 계약을 관리합니다.

- `openapi.yaml`: REST API 명세
- `dandelion.openapi.yaml`: 단델리온 연동 API 명세 (ADR-0020). 서명 방법·오류 코드·서명 예시 값 포함.
  백엔드가 `GET /integrations/dandelion/v1/<서비스>/openapi.json`으로 돌려주는 서비스별 JSON의 원본이다
  (`paths` 키는 `/integrations/dandelion/v1` 뒤 전체 경로, 서비스 작업은 `/<서비스>/...`, 공용은 `/ping`). 고치면 `pnpm --filter @soine/backend openapi:dandelion`
- `dandelion-agent.openapi.yaml`: 단델리온 외부 에이전트 API 명세 사본 (ADR-0021). soine 백엔드가 부르는 쪽, 원본을 고치지 않고 복사한다
- 생성 타입과 생성 스크립트는 프론트엔드 API 연동 단계에서 추가합니다.
