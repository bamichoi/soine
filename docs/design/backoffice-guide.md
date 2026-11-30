# 백오피스 사용 설명서 화면 명세 (화면 도움말 + 전체 설명서)

범위: `/choidolsang/*`, `/goodplace/*` 두 서비스 모두 같은 방식. 예시 화면은 굿플레이스 '계약'.
시안: `backoffice-guide.html` (주소 끝 `#dark`로 다크, `#desktop`·`#mobile`로 나눠 보기).
캡처: `preview/설명서-데스크톱-라이트.png`, `preview/설명서-데스크톱-다크.png`, `preview/설명서-모바일.png`, `preview/설명서-모바일-다크.png`.
따르는 규칙: `goodplace-style-guide.md`(카드·버튼·셸), `backoffice-theme.md`(다크). 색·그림자는 `globals.css` 토큰과 그 투명도만 쓴다.
설명 문구는 자리 표시용이다. 목차·내용 원칙은 기획팀이 정한다.

## 0. 이 화면이 답하는 질문

- 화면 도움말: "지금 이 화면에서 뭘 어떻게 하지?" → 화면을 보면서 그 자리에서 따라 한다.
- 전체 설명서: "이 서비스 전체를 어떻게 쓰지?" → 처음부터 차례대로 읽거나 원하는 메뉴를 찾아 읽는다.

## 1. 패널과 모달 비교 → 패널(데스크톱), 시트(모바일)

| | 오른쪽 패널(고른 안) | 모달 |
| --- | --- | --- |
| 보면서 따라 하기 | 화면을 가리지 않는다. 읽고 → 누르고 → 다시 읽기가 된다 | 화면을 덮는다. 한 단계마다 열고 닫아야 한다 |
| 여러 화면을 거치는 일 (미팅 → 계약 진행 → 저장) | 열어 둔 채 이동하고 내용이 따라온다 | 이동하면 닫힌다 |
| 긴 글 | 세로로 길게 스크롤 | 높이 제한, 모달 안 스크롤이 답답함 |
| 기존 모달과 구분 | 확인·입력 모달(작업)과 역할이 섞이지 않는다 | 도움말과 '취소할까요?'가 같은 모양이 된다 |
| 단점 | 본문 폭이 380px 줄어든다(표는 카드 안에서 가로 스크롤) | — |

- 데스크톱은 **비모달 패널**. 본문은 계속 누를 수 있고, 포커스를 가두지 않는다.
- 모바일(768 미만)은 옆에 붙일 자리가 없으므로 **아래에서 올라오는 시트(모달)**. 오른쪽 서랍은 메뉴 자리라 방향을 다르게 해서 헷갈리지 않게 한다.

## 2. 화면 도움말 버튼 (제목 옆)

- 위치: `PageHead`의 h2 바로 오른쪽(건수 뒤). `flex items-center gap-1`로 h2와 같은 줄, 세로 가운데.
- 모양(회색 바탕 위 아이콘 버튼): `grid size-8 place-items-center rounded-[10px] text-[var(--muted)]/70 transition hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70 cursor-pointer` + FOCUS. 모바일은 `size-9`(36px).
- 열림(`aria-expanded="true"`): `bg-[var(--surface)] text-[var(--brand)] shadow-(--shadow-xs)`. 바탕·색 두 가지로 알린다.
- 아이콘: 새 `help-circle` `size-5`.
- 속성: `type="button"`, `aria-label="계약 화면 도움말"`(메뉴 이름 + ' 화면 도움말'), `aria-expanded`, `aria-controls={패널 id}`. 누르면 토글.
- 어느 화면에 다나: 메뉴에 딸린 모든 화면(목록·상세·등록·수정)에서 그 메뉴의 설명을 연다. 설명 파일이 없는 메뉴는 버튼을 숨긴다. (팀장 확인 2번)
- 제목 옆 건수·상세 제목 위 한 줄(`HeadMeta`)과 겹치지 않는다. 제목이 길어 줄바꿈되면 버튼은 마지막 줄 끝에 붙는다(`h2`를 감싸는 `div`에 `min-w-0`, 버튼 `shrink-0`).

## 3. 도움말 패널

### 3-1. 폭별 놓는 법

| 화면 폭 | 놓는 법 | 크기 |
| --- | --- | --- |
| 1280 이상 (`xl`) | 본문 옆 **붙는 열**. `main` 폭이 줄고 아무것도 가리지 않는다 | 열 `w-[380px] shrink-0`, 안쪽 카드 |
| 768–1279 (`md`) | 본문 위에 **뜨는 패널**(비모달, 뒤 막 없음) | `fixed top-[72px] right-4 bottom-4 w-[min(380px,calc(100vw-2rem))]`, `shadow-(--shadow-pop)` |
| 768 미만 | **아래 시트**(모달) | `fixed inset-x-0 bottom-0 h-[88dvh]`, 위 모서리 20 |

붙는 열(1280 이상):
- `AdminShell`의 `md:flex` 줄에서 `main` 다음 형제로 둔다: `sticky top-16 h-[calc(100vh-4rem)] flex shrink-0 w-[380px] pt-2 pr-8 pb-6`.
- `main`의 오른쪽 여백 32px이 본문과 패널 사이 간격이 된다. 헤더 오른쪽 32px과 패널 오른쪽 끝이 맞는다.
- 표는 지금처럼 카드 안에서만 가로로 밀린다(페이지 가로 스크롤 없음).

### 3-2. 패널 안

시안 (a). 카드 `flex flex-col rounded-[20px] bg-[var(--surface)] overflow-hidden` (붙는 열은 그림자 없음, 뜨는 패널·시트는 `shadow-(--shadow-pop)`).

1. 머리 `flex h-[60px] items-center justify-between pl-[22px] pr-3` (시트 `h-14 pl-5 pr-2`). 선 없음.
   - 제목 `h2` `text-[17px] font-extrabold tracking-[-0.01em]`: "계약 도움말". `tabIndex={-1}`(열 때 포커스 받는 곳).
   - 닫기 `ICON_BUTTON`(`x`, 시트는 `size-10`), `aria-label="도움말 닫기"`.
2. 본문 `flex-1 min-h-0 overflow-y-auto px-[22px] pb-5` (시트 `px-5`). 마크다운, 작은 크기(4절).
3. 아래 줄 `border-t border-[var(--line)]/60 px-[22px] py-3.5` (시트 `pb-5`, 아이폰 아래 여백 `pb-[max(20px,env(safe-area-inset-bottom))]`).
   - '전체 설명서 보기' 링크: `inline-flex items-center gap-0.5 rounded-md text-sm font-bold text-[var(--brand)] underline-offset-4 hover:text-[var(--brand-hover)] hover:underline cursor-pointer` + FOCUS, 끝에 `chevron-right size-4`(호버 때 2px 오른쪽).
   - 가는 곳: 그 메뉴의 설명서 글(`/goodplace/guide/contracts`). 같은 탭에서 이동한다.

### 3-3. 열기·닫기·포커스·키보드

| | 데스크톱(패널, 비모달) | 모바일(시트, 모달) |
| --- | --- | --- |
| 여는 것 | 제목 옆 버튼 | 같음 |
| 열 때 포커스 | 패널 제목 `h2`(화면 읽기 프로그램이 "계약 도움말"을 읽는다) | 같음 |
| 포커스 가두기 | 안 한다. Tab으로 본문과 패널을 오간다 | 한다(네이티브 `dialog.showModal()`) |
| 닫는 것 | 닫기 X, 제목 옆 버튼 다시 누르기, Esc(포커스가 패널 안일 때) | 닫기 X, 뒤 막 누르기, Esc |
| 닫은 뒤 포커스 | 제목 옆 도움말 버튼 | 같음 |
| 본문 스크롤 | 그대로 | 잠금(지금 서랍과 같은 방법) |
| 속성 | `<aside aria-labelledby={제목 id}>` | `<dialog aria-labelledby>` + 뒤 막 `bg-[var(--backdrop)]` |

- Esc는 패널 밖에 포커스가 있을 때 패널을 닫지 않는다. 본문의 모달·펼침 메뉴·알림 창이 Esc를 먼저 쓰기 때문이다.
- 패널이 열린 채 본문 모달(확인 창 등)이 열리면 모달이 위에 뜬다. 패널은 그대로 둔다.
- 움직임: 붙는 열은 애니메이션 없이 바로 나타난다(본문 폭이 바뀌므로 길게 움직이면 어지럽다). 뜨는 패널은 오른쪽에서, 시트는 아래에서 `duration-200`, `motion-reduce:transition-none`.

### 3-4. 열린 채 다른 화면으로 갈 때

| 이동 | 데스크톱 | 모바일 |
| --- | --- | --- |
| 같은 메뉴 안(목록 → 상세 → 수정) | 열린 채, 내용·스크롤 그대로 | 시트 안 링크를 누르면 닫고 이동 |
| 다른 메뉴로(사이드 메뉴, 본문 링크, 알림) | 열린 채 새 메뉴 설명으로 바뀌고 맨 위로 스크롤. 새 메뉴에 설명이 없으면 닫는다 | 메뉴 서랍을 쓰는 순간 시트는 이미 닫혀 있다 |
| 설명서 페이지로('전체 설명서 보기', 사이드 '사용 설명서') | 닫는다(같은 글이 본문에 크게 나온다) | 닫는다 |
| 서비스 전환(초이돌상 ↔ 굿플레이스) | 닫는다 | 닫는다 |
| 새로 고침 | 닫힌 채로 시작 | 같음 |

- 열림 상태는 `AdminShell`(서비스 레이아웃이라 이동해도 유지됨)의 상태로 둔다. **주소(쿼리)에 남기지 않는다.** 목록 화면이 쿼리(`?status=`, `?page=`)를 쓰고, 도움말은 공유할 상태가 아니기 때문.
- 내용이 바뀔 때 화면 읽기 프로그램에 알리기 위해 제목에 `aria-live` 대신, 제목 글자가 바뀌는 것으로 충분하다(포커스는 옮기지 않는다).

## 4. 마크다운 본문 모양

패널은 작은 크기(14px), 설명서 페이지는 큰 크기(15px). 같은 마크다운 파일을 쓰고 크기만 다르다.
감싸는 클래스 하나(`GUIDE_PROSE` 같은 상수)에 아래 규칙을 모은다. 외부 `prose` 플러그인은 쓰지 않는다(색 토큰을 못 따른다).

| 마크다운 | 모양 (패널 / 페이지) |
| --- | --- |
| 첫 문단(머리말) | `text-[var(--muted)]`. 화면이 하는 일을 한두 줄로 |
| 문단 | `text-sm leading-6` / `text-[15px] leading-7`, 블록 사이 `mt-3` |
| `##` 소제목 | `text-base` / `text-[19px]` `font-extrabold`, 위 `mt-7` / `mt-10`, 첫 번째는 0, 아래 `mt-2`. `scroll-mt-20`, `id` 자동(한글 그대로 슬러그) |
| `###` | `text-sm` / `text-[15px]` `font-bold`, 위 `mt-5` / `mt-6` |
| `**굵게**` | `font-bold` |
| `` `화면 글자` `` | 버튼·메뉴·상태 이름. 태그 모양 `inline-flex h-[22px] items-center rounded-md bg-[var(--background)] px-[5px] text-[13px] font-semibold`(상자 안에서는 `bg-[var(--surface)]`). 코드 글꼴 아님. 누를 수 없음 |
| `- 점 목록` | 왼쪽 16px, 점 `size-[5px] rounded-full bg-[var(--muted)]/70`, 항목 사이 `mt-1.5` |
| `1. 단계` | 왼쪽 34px / 36px, 번호 원 `size-6 rounded-full bg-[var(--brand-soft)] text-[var(--brand-strong)] text-xs font-extrabold tabular-nums`, 항목 사이 `mt-2.5`. 한 단계에 한 동작 |
| `> [!NOTE]` 참고 상자 | `rounded-[14px] bg-[var(--brand-soft)] px-4 py-3 text-sm leading-[22px]`, 첫 줄 라벨 "참고" `text-[13px] font-extrabold text-[var(--brand-strong)]` |
| `> [!WARNING]` 주의 상자 | 같은 틀 `bg-[var(--warning-soft)]`, 라벨 "주의" `text-[var(--warning)]`. 되돌리기 어려운 동작(취소·삭제)에만 |
| 표 | `rounded-[14px] bg-[var(--background)] px-3.5 py-1` 안. th `text-xs font-semibold text-[var(--muted)] border-b border-[var(--line)]`, 줄 `border-b border-[var(--line)]/60`, 첫 열 `font-semibold whitespace-nowrap`. 상태 뜻 같은 짧은 표만 |
| 링크 | `font-semibold text-[var(--brand)] underline-offset-4 hover:underline cursor-pointer` + FOCUS. 앱 안 주소는 `Link`, 밖 주소는 새 탭 + `rel="noreferrer"` |
| 그림 | `max-w-full rounded-[14px] shadow-(--shadow-xs)`, `alt` 필수. 넣을지는 팀장 확인 4번 |
| `---`, `#` 큰 제목, HTML | 쓰지 않는다(제목은 화면이 붙인다). 렌더러에서 HTML은 막는다 |

- 상자 라벨이 글자로 있으므로 색만으로 구분하지 않는다. 다크에서도 soft 토큰이라 그대로 맞는다.
- 상자는 `role="note"`, 단계 목록은 `ol` 그대로(번호를 화면 읽기 프로그램이 읽는다. 원은 `::before` 장식).

## 5. 사이드 메뉴 입구 '사용 설명서'

- 데스크톱: 메뉴 목록 아래, 사이드 메뉴 **맨 아래로 밀어 둔다**(`nav`를 `flex flex-col`, 입구 `ul`에 `mt-auto`, 사이드 아래 여백 `pb-4`). 선으로 나누지 않는다.
- 모양: 메뉴 줄과 똑같다(`menuLink`, 아이콘 새 `book-open`). 설명서 페이지에서는 흰 알약(`aria-current="page"`).
- 모바일 서랍: 메뉴 목록 바로 아래 `mt-3`, 높이 48px, 계정 카드 위. (서랍은 짧아 맨 아래로 밀면 계정 카드와 붙어 보인다.)
- `ADMIN_MENUS`에 넣지 않는다(메뉴 목록과 따로 렌더링). 계정 권한과 상관없이 보인다.

## 6. 전체 설명서 페이지

주소: `/{service}/guide` → 첫 글로 이동(`/goodplace/guide/start` 같은), 글마다 `/{service}/guide/{slug}`. 소제목은 `#소제목`.
(한 페이지에 다 넣고 해시로 옮기는 안과 비교: 팀장 확인 1번)

### 6-1. 데스크톱 (시안 (b))

셸(헤더·사이드 메뉴)은 그대로. 본문 `main` 안을 두 열로 나눈다: `flex items-start gap-10`.

1. **왼쪽 목차** `nav aria-label="설명서 목차"`, `w-[216px] shrink-0 sticky top-16 pt-4 max-h-[calc(100vh-4rem)] overflow-y-auto`.
   - 묶음 머리(예: 시작하기 / 메뉴별 사용법 / 도움): `h3 px-3 mt-5 mb-1.5 text-[13px] font-semibold text-[var(--muted)]`. 묶음 이름은 기획팀 목차대로.
   - 항목: `flex h-9 items-center rounded-[10px] px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--surface)]/60 hover:text-[var(--foreground)] cursor-pointer` + FOCUS.
   - 현재 글: `bg-[var(--surface)] font-bold text-[var(--foreground)] shadow-(--shadow-xs)` + `aria-current="page"`(사이드 메뉴와 같은 알약, 아이콘 없음).
   - 현재 글 아래에만 그 글의 `##` 소제목 목록: `ml-[18px] my-1.5 border-l border-[var(--line)]`, 항목 `block py-1 pl-3 text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)]`.
     지금 읽는 소제목은 `font-bold text-[var(--foreground)]` + 왼쪽 2px brand 막대 + `aria-current="location"`(스크롤 위치로 바뀜, `IntersectionObserver`).
2. **글** `article flex-1 min-w-0 max-w-[720px]`.
   - 제목 줄 `PageHead`: h2 = 글 제목(예: "계약"). 오른쪽 `SMALL_BUTTON` "계약 화면 열기" + `chevron-right size-3.5` (메뉴 글에만. 시작하기·자주 묻는 질문에는 없음). 도움말 버튼은 달지 않는다.
   - 본문 카드 `rounded-[20px] bg-[var(--surface)] px-8 pt-7 pb-8`, 마크다운 큰 크기.
   - 아래 '이전 / 다음' `nav aria-label="앞뒤 설명"`, `mt-3 grid grid-cols-2 gap-2`. 각 `ROW` 모양 카드 `px-5 py-3.5`: 위 `text-[13px] font-semibold text-[var(--muted)]` "이전"(앞 `chevron-left`) / "다음"(뒤 `chevron-right`, 오른쪽 정렬), 아래 글 제목 `text-[15px] font-bold`. 첫·마지막 글은 한쪽 빈칸.

### 6-2. 모바일 (시안 c3, c4)

- 좌우 16px. 목차 열은 없애고 글 위에 **접히는 목차 칸**:
  `button` `flex h-12 w-full items-center justify-between rounded-[14px] bg-[var(--surface)] pl-4 pr-3 mb-3 cursor-pointer`, 안 "목차"(13px muted) + 현재 글 이름(15px bold) + `chevron-down`(펼치면 180도).
  `aria-expanded`, `aria-controls`. 펼치면 바로 아래 카드 `rounded-[18px] bg-[var(--surface)] p-2`에 같은 목차(현재 글 `bg-[var(--background)]` + 굵게). 덮지 않고 글을 아래로 민다. 항목을 누르면 접히고 그 글로 간다. 소제목 목록은 보이지 않는다.
- 제목 줄: h2 `text-2xl` + 오른쪽 "계약 화면 열기"(SMALL). 좁으면 버튼이 다음 줄.
- 본문 카드 `rounded-[20px] p-5`. 마크다운 큰 크기(15px) 그대로. 이전/다음은 같은 두 칸.

### 6-3. 상태

- 없는 글 주소: `Notice` "찾는 설명이 없습니다." + 목차는 그대로 보인다.
- 로딩·오류: 마크다운을 앱에 묶어 내보내면 없다(권장, 팀장 확인 3번).
- 다른 서비스 글: 서비스마다 자기 글만 보인다. `계정`·화면 모드처럼 두 서비스가 같은 글은 같은 파일을 두 목차에서 쓴다.

## 7. 반응형 요약

| | 1280 이상 | 768–1279 | 768 미만 |
| --- | --- | --- | --- |
| 도움말 | 붙는 열 380 | 뜨는 패널 380 (비모달) | 아래 시트 88dvh (모달) |
| 설명서 목차 | 왼쪽 216 | 왼쪽 216 (본문 폭이 줄면 글 `max-w` 그대로 줄어듦) | 위 접히는 칸 |
| 사용 설명서 입구 | 사이드 메뉴 맨 아래 | 같음 | 서랍 메뉴 목록 아래 |

가로 스크롤은 어느 폭에서도 없다. 표만 카드 안에서 가로로 밀린다.

## 8. 다크 모드

- 새 색 없음. 패널 카드 `--surface`, 상자 `--brand-soft`/`--warning-soft`, 번호 원 `--brand-soft`+`--brand-strong`, 태그 `--background`. 캡처 `preview/설명서-데스크톱-다크.png`로 확인.
- 뜨는 패널·시트의 `shadow-(--shadow-pop)`은 다크에서 1px 밝은 테두리 + 그림자가 되어 바탕과 갈린다. 붙는 열은 그림자 없이 바탕색 차이로 갈린다.
- 화면 코드에 `dark:` 클래스를 쓰지 않는다.

## 9. 새 아이콘 (`apps/backoffice/public/icons/`, `ICON_NAMES`에 등록)

24 viewBox, `fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"` (기존 파일과 같은 머리).

| 파일 | 모양 | 쓰는 곳 |
| --- | --- | --- |
| `help-circle.svg` | 원 안 물음표. `<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.85.85c0 1.65-2.45 2.2-2.45 3.6"/><path d="M12 17h.01"/>` | 제목 옆 도움말 버튼 |
| `book-open.svg` | 펼친 책. `<path d="M2 5h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 5h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/>` | 사이드 메뉴 '사용 설명서' |

화살표는 기존 `chevron-right`/`chevron-left`/`chevron-down`, 닫기는 `x`를 쓴다.

## 10. 쓸 기존 부품·새로 필요한 것

- 기존: `PageHead`(도움말 버튼 자리 추가), `AdminShell`(패널 열·입구·열림 상태), `ICON_BUTTON`, `SMALL_BUTTON`, `ROW`, `CARD`, `Notice`, `FOCUS`, 서랍의 Esc·스크롤 잠금·포커스 되돌리기 방식, `Modal`의 네이티브 `dialog` 방식(시트).
- 새: `GuidePanel`(폭에 따라 붙는 열/뜨는 패널/시트), `GuideProse`(마크다운 → 위 모양), `GuideToc`(데스크톱 목록 + 모바일 접힘), 설명서 페이지 라우트, 아이콘 2개.

## 11. 개발 작업 목록과 수락 기준

1. 아이콘 `help-circle`, `book-open` 추가·등록.
   - 수락: 기존 아이콘과 같은 선 굵기, 글자색을 따라감.
2. `PageHead`에 도움말 버튼(설명이 있는 메뉴만).
   - 수락: 메뉴 화면마다 제목 옆에 보이고 `aria-label`·`aria-expanded`·`aria-controls`, 호버·열림·포커스 모양이 2절과 같음. 설명 없는 메뉴는 버튼 없음.
3. `AdminShell`에 도움말 패널과 열림 상태.
   - 수락: 1280 이상은 본문을 가리지 않고 옆에 붙음, 768–1279는 뜨는 패널, 768 미만은 아래 시트. 3-3 표의 포커스·Esc·닫기 동작. 3-4 표의 이동 동작. 주소가 바뀌지 않음.
4. 마크다운 렌더러와 본문 모양.
   - 수락: 4절 표의 요소가 패널(14px)·페이지(15px) 두 크기로 시안과 같게 보임. 참고·주의 상자에 글자 라벨. HTML 막음. 다크에서 색이 토큰을 따름.
5. 사이드 메뉴·서랍의 '사용 설명서' 입구.
   - 수락: 데스크톱은 맨 아래, 서랍은 메뉴 아래. 설명서 페이지에서 흰 알약.
6. 설명서 페이지 `/{service}/guide/[slug]`.
   - 수락: 왼쪽 목차(현재 글 알약 + 소제목 목록, 스크롤에 따라 현재 소제목), 글 카드, 이전/다음, '○○ 화면 열기'. 모바일은 접히는 목차. 없는 글은 안내. 두 서비스 모두.
7. 확인: 1440·1280·1024·375 폭과 라이트·다크에서 시안과 비교(팀장이 화면 확인). 가로 스크롤 없음, Tab만으로 열고 읽고 닫기.

## 12. 팀장에게 확인할 것

1. 설명서 주소: 글마다 페이지(`/goodplace/guide/contracts`)인가, 한 페이지 + 해시(`/goodplace/guide#contracts`)인가. **추천: 글마다 페이지.** 뒤로 가기·링크 공유가 깔끔하고, 패널의 '전체 설명서 보기'가 그 글로 바로 간다. 대신 설명서 전체에서 브라우저 찾기(Ctrl+F)는 안 된다.
2. 도움말 버튼을 상세·등록·수정 화면에도 다나. **추천: 단다(같은 메뉴 설명을 연다).** 질문은 입력할 때 가장 많다. 화면별로 다른 설명을 쓰려면 기획팀 목차가 화면 단위여야 한다.
3. 설명 본문을 어디에 두나. **추천: 앱 안 마크다운 파일(`apps/backoffice/src/guide/{service}/{slug}.md`)을 빌드 때 묶는다.** 로딩·오류 상태가 없고 PR로 검토된다. 운영 중 고치려면 배포가 필요하다(DB·관리 화면은 범위 밖).
4. 설명에 화면 캡처 그림을 넣나. **추천: 처음에는 넣지 않는다.** 글자·단계·화면 글자 태그로 충분하고, 그림은 화면이 바뀔 때마다 낡고 라이트/다크가 맞지 않는다.
5. 패널 열림을 새로 고침 뒤에도 유지하나. **추천: 유지하지 않는다.** 필요하면 `sessionStorage` 한 줄로 바꿀 수 있다.
6. 1280 이상에서 패널 폭 380px로 본문이 좁아지는 것(1280에서 본문 약 600px). **추천: 그대로.** 대안은 1440 이상만 붙는 열, 그 아래는 뜨는 패널.
7. 설명서에 검색 칸을 두나. **추천: 지금은 두지 않는다.** 글이 20개를 넘으면 다시 본다.
