# 시그널 노트(Signal Notes) 작성 및 운영 매뉴얼

새 세션의 AI 에이전트와 운영자가 별도 기억에 의존하지 않고, **할인 프로모션·월간 게임·화제작 분석 노트를 일관된 품질로 생성·검증·발행**하기 위한 표준 가이드입니다.

---

## 1. 프로젝트 주체 분리 (중요)

| 프로젝트 | 경로 | 역할 및 산출물 |
|---|---|---|
| **shorts-automation** | `msa/apps/shorts-automation/` | 유튜브 쇼츠·롱폼 후보 선별(`campaigns/{마감일}/candidates.md`), 대본, 영상 렌더링 |
| **frontend (시그널 노트)** | `msa/apps/frontend/src/content/notes/*.md` | 웹 정적 에디토리얼 글(`/notes`, `/notes/:slug`), 실시간 게임 카드 연동, `public/sitemap-pages.xml` |

* 할인 프로모션이 새로 올라오면 `shorts-automation/campaigns/{마감일}/candidates.md`가 이미 존재하는지 먼저 확인하고, 편성된 핵심 타이틀을 `frontend`의 시그널 노트로 자연스럽게 연동합니다.
* **주의**: 영상 산출물은 `shorts-automation`에, 웹 노트 `.md`와 `sitemap-pages.xml`은 반드시 `frontend`에 생성합니다.

---

## 2. 표준 작업 흐름 (프로모션 신규 노트 발행 5단계)

사용자가 *"새 할인 프로모션 올라왔어, 신규 노트 만들자"*라고 요청하면 아래 순서대로 진행합니다.

### 1단계: 실시간 API 실측 데이터 수집 (추측 금지)
`apps/frontend` 디렉터리에서 내장 수집 스크립트를 실행합니다.

```bash
# 특정 마감일 프로모션 전체 요약 (BUY_NOW 상위, WAIT 함정 할인, PS Plus, 월간 게임)
npm run notes:data -- --deadline 2026-12-21

# 특정 게임 ID들의 전체 가격 이력·방어력·에디션 역전·평점 괴리·시간당 비용·포스터 URL 조회
npm run notes:data -- --ids 844,271,266,630
```

* `shorts-automation/campaigns/{마감일}/candidates.md`에 사용자가 편성해 둔 게임 ID가 있다면 그 ID 목록을 `--ids`로 넘겨 실측 데이터를 우선 확보합니다.
* **모든 숫자(정가, 할인가, 할인율, 마감일, 과거 세일 날짜·가격, 방어 등급, 평균 주기, 메타/유저 점수, HLTB 시간, 포스터 URL)는 반드시 위 출력에서 확인된 값만 사용합니다.**

### 2단계: 카테고리·편성 수량·글 앵글 결정 (템플릿 복붙 금지)
구글 검색·애드센스의 대량 템플릿 생성(Scaled Content) 판정을 피하기 위해, **공통 디자인은 유지하되 글마다 목차와 서사 앵글을 다르게 구성**합니다.

#### 카테고리 역할 구분 (현재 3개 유지)
| `category` 값 | 화면 라벨 | 역할 및 권장 앵글 |
|---|---|---|
| `SALE_BRIEFING` | 세일 브리핑 | **정기 주력.** 프로모션 오픈 직후 전체 흐름 요약(에디션 역전, 1만 원 이하 가성비, 함정 할인 `WAIT` 주의보, 마감일별 체크리스트) |
| `BUY_OR_WAIT` | 살까 말까 | **정기 주력.** 해당 프로모션의 화제작·고민작 1편을 집중 분석(계단식 하락, 방어력 고정 패턴, 평점 괴리, 시간당 비용, 카탈로그 중복 여부) |
| `PS_GUIDE` | PS 가이드 | **비정기 에버그린.** 기존 `/guide`(서비스 공식·신호등 사용 설명서)와 별개로, 비수기에도 구글 검색으로 연중 유입되는 상시 구매 지식(PS Plus 요금제, 에디션 역전 원리, 연간 세일 캘린더, 평점·카탈로그 체크법) |

#### 프로모션당 권장 발행 편수 및 운영 리듬
* **대형·정기 프로모션**: **`세일 브리핑` 1편 + `살까 말까` 1~2편** (총 2~3편)을 기본 편성으로 잡습니다.
  * 마감일이 2개 이상 혼재된 기간에는 타이틀 구성이 더 풍부한 메인 마감일(또는 두 마감일을 묶되 체크리스트로 분리)을 기준으로 작성합니다.
  * `shorts-automation`에서 숏폼/롱폼으로 선정한 핵심 타이틀 데이터를 웹 노트로 확장하되, 영상 대본을 그대로 옮기지 않고 표·모션 위젯·가격 이력·대안 비교 중심으로 재구성합니다.
* **소규모·테마 프로모션** (인디, 1만 원 이하 등): **`세일 브리핑` 1편** 위주, 눈에 띄는 역대 최저가 화제작이 있을 때만 `살까 말까` 1편을 추가합니다.
* **에버그린 보강 (`PS_GUIDE`)**: PS Plus 가격/구성 개편, 대형 시즌 세일 변화, 검색 수요가 확인된 주제가 생길 때 비정기적으로 추가합니다.
* **대표(Featured) 글 전환**: 새 `SALE_BRIEFING`을 발행할 때 이전 브리핑의 `featured: true`를 `false`로 바꾸고, 최신 브리핑에만 `featured: true`를 둡니다.

#### 추가 카테고리 확장 기준
* **초기(~15편 누적 전)**: 탭당 글이 빈약해 보이지 않도록 현재 3개(`세일 브리핑`, `살까 말까`, `PS 가이드`)를 유지합니다.
* **확장 시점(15~20편 이상 누적 후)**: 4번째 카테고리 최우선 후보는 **`월간 PS Plus` (또는 `구독 결산`)**입니다. 매달 에센셜 월간 게임 + 스페셜 게임 카탈로그 신작·종료작의 정가 합산 가치와 플레이 추천 순서를 정리하는 코너로, 초기에는 `PS_GUIDE`나 `SALE_BRIEFING`에 축적하다가 월간 글이 쌓이면 분리합니다.

### 3단계: 마크다운 파일 작성
경로: `apps/frontend/src/content/notes/<영문-케밥-슬러그>.md`
*(Vite `import.meta.glob`이 폴더를 자동 스캔하므로 라우터·목록 컴포넌트 코드는 수정할 필요 없습니다.)*

#### Frontmatter 스키마
```yaml
---
slug: 2027-01-new-year-sale-briefing
title: 글 제목 (과장 표현 금지, 핵심 사실·수치 포함)
subtitle: 부제목 1줄
category: SALE_BRIEFING
publishedAt: 2027-01-05
updatedAt: 2027-01-05
readMinutes: 5
featured: true
highlightStat: 최대 -80% · 14,900원
coverImage: https://image.api.playstation.com/...
coverGallery: [https://image.api.playstation.com/..., https://..., https://...]
summary: 핵심 요약 2~3문장 (목록 카드·상세 요약 박스·SEO meta description에 공통 사용)
tags: [태그1, 태그2, 태그3, 태그4]
gameIds: [844, 271, 266]
---
```

* `coverGallery`: 다중 게임 글은 3장(중앙 강조 3장 콜라주), 단일 게임 글은 `coverImage` 1장만 넣으면 됩니다.
* `gameIds`: 글 하단 **실시간 가격 카드(`NoteGameCards`)**에 자동 연동됩니다.

#### 마크다운 표 작성 규칙 (`NoteMarkdown.jsx` 자동 반응형·컬러 매핑)
본문에 표준 마크다운 표를 넣으면 렌더러가 화면 크기와 컬럼 헤더에 맞춰 자동으로 표현합니다.
* **모바일(`< 640px`)**: 가로 스크롤 없이 각 행을 **세로 요약 카드**로 자동 전환합니다. (`정가` + `할인가` 열이 함께 있으면 상단 가격 비교 스트립으로 강조)
* **PC(`640px+`)**: 아래 헤더 키워드를 쓰면 PS Tracker 디자인 토큰이 자동 적용됩니다.
  * `정가` / `일반판 현재가`: 흐린 취소선 처리
  * `현재 할인가 (할인율)` / `상위 에디션 현재가`: 가격 강조 + `(-XX%)` PS 블루 배지 분리
  * `메타 / 유저`: `92 / 8.9` 형식 작성 시 `score-green`/`score-yellow` 평점 배지 자동 적용
  * `마감일`: `12/21` 등 날짜 칩 처리
  * `역전 차액 (상위판 절감액)`: 그린 절감 배지 처리
  * `등급` 또는 `핵심 포인트`/`비고` 내 `S급`~`D급`, `역대 최저가 갱신`: 등급·최저가 컬러 강조

#### 본문 인라인 신호등·등급 자동 배지 (`NoteMarkdown.jsx`)
* 본문이나 소제목(`##`)에 `` `BUY NOW` ``, `` `GOOD OFFER` ``, `` `WAIT` ``, `` `TRACKING` ``을 쓰면 회색 코드 대신 **PS Tracker 공식 가격 신호등 도형(`○ △ × □`) + 시그니처 컬러 배지**로 자동 렌더링됩니다.
* `` `S급 철벽` ``~`` `D급 낙하산` ``처럼 방어력 등급을 백틱으로 감싸면 등급별 컬러 배지로 자동 표시됩니다.

#### 본문 내 인터랙티브 데이터 위젯 8종 (`NoteVisualWidget.jsx`)
글의 서사와 목차는 매번 다르게 구성하되, 아래 8개 공용 레고 블록 중 해당 글에 어울리는 위젯을 골라 배치합니다. (경량 SVG·CSS GPU 가속만 사용해 모바일 발열과 CLS를 방지합니다.)

1. **`price-steps`** (인터랙티브 SVG 계단식 가격 하락 추이 차트 — 시점 클릭·호버로 변동폭 확인)
   ```text
   :::widget price-steps
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       { "date": "2026.02", "label": "인하 후 정가", "price": 83800, "discount": "정가" },
       { "date": "2026.11~12", "label": "현재 최저가", "price": 12570, "discount": "-85%", "isLowest": true }
     ]
   }
   :::
   ```
   *(주의: PS Store API는 공식 프로모션 명칭을 제공하지 않으므로, 임의의 시즌명 대신 `4월 세일`, `9월 세일` 같은 실측 시점 라벨을 사용합니다.)*
2. **`edition-vs`** (에디션 가격 역전 비교 — 다중 게임 막대 비교 또는 단일 게임 구성품 2열 카드 비교)
   * 다중 게임 비교: `items`에 `{ name, standard, deluxe, deluxeLabel }` 배열 전달
   * 단일 게임 `GameDetailPage` 스타일 구성품 비교: `items` 1건에 `standardId`, `deluxeId`, `deluxeOriginal`, `deluxeDiscount`, `contents: [...]` 전달
3. **`score-gap`** (메타크리틱 전문가 vs 유저 평점 괴리 게이지)
   ```text
   :::widget score-gap
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       { "name": "게임명", "critic": 93, "user": 5.9, "note": "짧은 해석" }
     ]
   }
   :::
   ```
4. **`defense-spectrum`** (할인 방어력 S~D급 5단계 스펙트럼)
   ```text
   :::widget defense-spectrum
   {
     "title": "제목",
     "subtitle": "부제",
     "highlight": "B",
     "examples": [
       { "tier": "B", "name": "게임명", "cycle": "약 3.7개월", "detail": "최대 -29%" }
     ]
   }
   :::
   ```
5. **`plus-monthly`** (PS Plus 1개월권 vs 12개월 월 환산 단가 비교)
   ```text
   :::widget plus-monthly
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       { "tier": "에센셜 (연 86,400원)", "oneMonth": 12000, "twelveMonthAvg": 7200 }
     ]
   }
   :::
   ```
6. **`trap-alert`** (함정 할인 `WAIT` 경고 비교 카드 — 정가·현재가·과거 역대 최저가 3단 비교 + 게임 상세 링크)
   ```text
   :::widget trap-alert
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       {
         "gameId": 630,
         "name": "철권 8 어드밴스드 에디션",
         "originalPrice": 59800,
         "currentPrice": 32890,
         "currentDiscount": "-45%",
         "lowestPrice": 23920,
         "lowestDiscount": "-60%",
         "lowestDate": "2026.06.10",
         "deadline": "12/21 마감",
         "tier": "D",
         "cycle": "평균 1.6개월",
         "note": "짧은 이력 요약"
       }
     ]
   }
   :::
   ```
7. **`deadline-board`** (마감일별 클릭형 체크리스트 보드 — `urgency: "soon" | "later"`, 각 타이틀 `/games/:id` 연동)
   ```text
   :::widget deadline-board
   {
     "title": "제목",
     "subtitle": "부제",
     "groups": [
       {
         "deadline": "12월 14일 마감",
         "urgency": "soon",
         "caption": "서드파티 번들 중심",
         "items": [
           { "gameId": 11, "name": "게임명", "price": 23760, "discount": "-80%", "meta": 97 }
         ]
       }
     ]
   }
   :::
   ```
8. **`value-meter`** (인터랙티브 플레이 스타일별 시간당 비용 + 평점 일치도 위젯 — 메인/서브/올클리어 탭 전환)
   ```text
   :::widget value-meter
   {
     "title": "제목",
     "subtitle": "부제",
     "price": 12570,
     "critic": 92,
     "user": 8.9,
     "modes": [
       { "key": "main", "label": "메인 스토리", "hours": 48.5, "note": "엔딩 위주 기준" },
       { "key": "extra", "label": "메인 + 서브", "hours": 91.5, "note": "서브 퀘스트 포함 기준" },
       { "key": "complete", "label": "올클리어", "hours": 165, "note": "모든 콘텐츠 기준" }
     ]
   }
   :::
   ```

### 4단계: 품질 검증 + `sitemap-pages.xml` 자동 동기화
```bash
npm run notes:sync
```
이 스크립트가 아래 4가지를 한 번에 검사하고 반영합니다.
1. Frontmatter 필수 필드 및 중복 `slug` 검사
2. `:::widget ... :::` JSON 문법 검사
3. **이모지 사용(0건 강제) 및 과장·단정 표현 자동 탐지**
4. `public/sitemap-pages.xml`에 모든 `/notes/<slug>` URL 자동 반영

### 5단계: 빌드 확인 및 커밋·푸시
```bash
npm run build
```
* 변경 파일(`src/content/notes/*.md`, `public/sitemap-pages.xml`)만 스테이징해 커밋·푸시합니다.
* 배포 완료 후 Google Search Console URL 검사에서 신규 노트 URL 색인 생성을 요청합니다.

---

## 3. 절대 준수 품질·SEO 가드레일

1. **담백한 실측 어조**: `무려`, `100%`, `확실`, `압도적`, `최정상`, `극단적`, `단 1원`, `교과서적`, `손에 꼽`, `무조건`, `금물`, `완벽`, `대박`, `충격`, `역대급` 같은 과장·단정 표현을 쓰지 않습니다.
2. **이모지 전면 금지**: 제목, 본문, 표, 위젯 어디에도 이모지를 넣지 않습니다 (`NO_EMOJI_RULE`).
3. **내부 링크 연결**: 본문에서 자연스럽게 `[게임 목록](/games)`, `[PS Plus 요금제 비교](/ps-plus)`, `[가격 판단 기준](/guide)`, 다른 시그널 노트(`/notes/...`)로 내부 링크를 연결합니다.
4. **대량 게임 사이트맵 금지**: `/sitemap-games.xml`은 3,724개 중 95.5% 미색인 및 Soft 404 유발로 의도적으로 제거한 구조이므로 다시 부활시키지 않습니다.
5. **Tailwind v3 CSS 변수 투명도 수식어 금지**: `tailwind.config.js`의 `divider`, `primary`, `secondary`, `muted`, `base`, `surface` 등은 `var(--color-*)` 원시 토큰이므로 `border-divider/60`, `divide-divider/60`, `text-primary/85` 같은 `/투명도` 수식어를 쓰면 클래스가 생성되지 않아 기본 흰 테두리(`#e5e7eb`)나 스타일 누락이 발생합니다. 노트 컴포넌트 수정 시 반드시 `border-divider`, `border-divider-strong`, `divide-divider`, `bg-surface`, `bg-base` 원형 토큰을 사용합니다.
