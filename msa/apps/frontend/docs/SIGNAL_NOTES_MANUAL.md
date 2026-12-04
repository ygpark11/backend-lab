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

### 2단계: 카테고리·글 앵글 결정 (템플릿 복붙 금지)
구글 검색·애드센스의 대량 템플릿 생성(Scaled Content) 판정을 피하기 위해, **공통 디자인은 유지하되 글마다 목차와 서사 앵글을 다르게 구성**합니다.

| `category` 값 | 화면 라벨 | 권장 앵글 |
|---|---|---|
| `SALE_BRIEFING` | 세일 브리핑 | 이번 프로모션의 특징(예: 에디션 역전 집중, 1만 원 이하 가성비, 함정 할인 `WAIT` 주의보, 마감일별 체크리스트) |
| `BUY_OR_WAIT` | 살까 말까 | 화제작 1편의 핵심 논점(계단식 하락, B급 방어력 고정 패턴, 평점 괴리, 시간당 비용 등) 중심 분석 |
| `PS_GUIDE` | PS 가이드 | 프로모션과 무관하게 꾸준히 검색되는 상시 가이드(PS Plus, 월간 게임, 연간 세일 패턴, 구매 체크리스트) |

* 대표(Featured) 글 전환: 새 `SALE_BRIEFING`을 발행할 때 이전 브리핑의 `featured: true`를 `false`로 바꾸고, 최신 브리핑에만 `featured: true`를 둡니다.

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

#### 본문 내 모션 데이터 위젯 5종 (`NoteVisualWidget.jsx`)
본문 중간에 아래 형식의 JSON 블록을 넣으면 스크롤 진입 시 애니메이션으로 렌더링됩니다.

1. **`price-steps`** (계단식 가격 하락 타임라인)
   ```text
   :::widget price-steps
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       { "date": "2026.02", "label": "정가", "price": 83800, "discount": "정가" },
       { "date": "2026.12", "label": "연말 세일", "price": 12570, "discount": "-85%", "isLowest": true }
     ]
   }
   :::
   ```
2. **`edition-vs`** (일반판 vs 상위 에디션 가격 역전 비교)
   ```text
   :::widget edition-vs
   {
     "title": "제목",
     "subtitle": "부제",
     "items": [
       { "name": "게임명", "standard": 62800, "deluxe": 12570, "deluxeLabel": "디럭스 -85%" }
     ]
   }
   :::
   ```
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
