# 🛡️ ExamGuard (`exam-guard`) — 지필평가 출제 원안지 사전 검토관 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **멀티모달 PDF/이미지 이해, `Code Execution`(수학·과학 실제 연산 검산), `thinking_level: "high"` 정밀 추론**을 결합하여, 지필평가·모의평가·형성평가 출제 원안지(PDF/이미지)와 정답표·이원목적분류표를 교차 검토하고 **복수정답 의심, 계산·도표 오류, 발문 모호성, 오탈자, 성취기준 누락**을 사전 진단하는 **Vite + React + TypeScript 기반 출제 검토 웹앱**입니다.
>
> * **영어 프로젝트명**: `ExamGuard`
> * **권장 프로젝트 폴더명**: `exam-guard`

> [!CAUTION]
> **학교 정기고사 출제 보안(대외비) 준수 필수 안내**
> * 학교 정기고사(중간·기말고사) 출제 원안지는 엄격한 보안 관리 문서이며, **무료 티어 Gemini API는 입력 데이터가 서비스 개선에 활용될 수 있습니다.**
> * 따라서 본 앱은 첫 실행 및 파일 업로드 전 **보안 경고 모달**을 필수 표시하여, ① **무료 API 키 환경에서는 형성평가·모의평가·기출 변형·수행평가 문항 검토 용도**로 사용할 것을 명확히 안내하고, ② 실제 정기고사 검토 시 **데이터 미학습이 보장되는 유료 Tier(Paid Tier) 또는 기관 승인 환경**을 사용하도록 유도합니다.
> * 또한 업로드 전 브라우저 로컬 Canvas에서 **학교명·학년·출제교사명이 적힌 상단 시험지 헤더를 자동 마스킹**할 수 있는 옵션을 기본 제공합니다.

---

## 1. 기획 목표 및 현장 업무 해결 가치

* **대상 사용자**: 중·고등학교 교과 출제교사, 교차 검토 교사, 학업성적관리 업무 담당자
* **해결하는 현장 Pain Point**:
  1. **재시험·복수정답 대참사 예방**: 출제자가 자기 문항을 다시 읽을 때 생기는 인지 편향으로 인해 "선지 계산 실수", "정답 2개(복수정답)", "그림·도표 수치와 보기 불일치"를 놓치는 위험을 AI 독립 풀이 + 코드 검산으로 이중 차단.
  2. **수치·수식 검산 자동화**: LLM의 어림짐작 산수 실수를 막기 위해 수학·물리·화학·통계 문항을 내장 **Python `code_execution`**으로 실제 계산·방정식 풀이·단위 환산 검산.
  3. **이원목적분류표·성취기준 정합성 확인**: 배점 합계(100점 여부), 문항 번호 누락·중복, 단원별 성취기준 및 난이도 편중을 한 번에 점검하고 **출제 검토 의견서(`.hwpx`)**로 즉시 출력.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ exam-guard (Vite + React + TypeScript BYOK SPA)"]
        Sec["🔒 출제 보안 경고 & 티어 확인 모달<br/>무료 티어 보안 고지 · 학교/출제자 헤더 로컬 마스킹"]
        Input["📄 원안지·정답표·이원목적분류표 업로드<br/>PDF(문항지) · 정답 CSV/입력 · 성취기준 텍스트"]
        ScoreChk["🧮 결정론적 배점·문항번호 검산기<br/>총점 100점 여부 · 문항 번호 누락/중복 · 정답표 매칭"]
        Dash["🔎 3-Tab 출제 검토 대시보드<br/>심각도별 이슈 목록 · KaTeX 풀이 검산 · 이원목적분류표 대조"]
        Export["📦 검토 의견서 내보내기 엔진<br/>출제 검토 의견서 .hwpx · 이슈 목록 CSV · A4 인쇄"]
    end

    subgraph Gemini["⚡ Gemini 3.5 Flash-Lite 3단계 정밀 출제 검토 파이프라인"]
        S1["Stage 1: 문항·선지·도표 구조화 파싱<br/>PDF/이미지 입력 · thinking_level: minimal<br/>response_format: JSON Schema"]
        S2["Stage 2: 독립 풀이 & 코드 검산 (핵심)<br/>tools: code_execution · thinking_level: high<br/>복수정답 · 계산 오류 · 도표 불일치 · 발문 모호성 검증"]
        S3["Stage 3: 이원목적분류표·성취기준 정합성 검토<br/>response_format: JSON Schema · thinking_level: medium<br/>교육과정 이탈 · 난이도/배점 균형 분석"]
    end

    Sec --> Input --> S1
    Input --> ScoreChk
    S1 -->|"문항별 구조화 JSON (4~6문항 배치)"| S2
    S2 -->|"문항별 검산·이슈 JSON"| S3
    S3 --> Dash
    ScoreChk --> Dash
    Dash --> Export
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 타입 안전한 문항·검토 스키마 관리 및 GitHub Pages 정적 배포 |
| **스타일링** | **Tailwind CSS v4** + `lucide-react` | 심각도 배지(치명/주의/참고), 좌우 PDF 원문 ↔ 검토 카드 분할 UI |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `document`(PDF) 입력, `code_execution` 실제 검산, `thinking_level: "high"`, `response_format` JSON |
| **PDF / 수식 렌더링** | **`pdfjs-dist`** + **`katex`** | 좌측 원안지 PDF 페이지 미리보기·헤더 로컬 마스킹 + 우측 수식·풀이 검산 렌더링 |
| **검토 의견서 출력** | **`jszip`** + OWPML `.hwpx` 빌더 + **Zod** | 교차 검토 결재용 **출제 원안지 검토 의견서(`.hwpx`)** 생성 및 응답 런타임 검증 |
| **테스트** | **Vitest** + **Playwright** | 배점 100점 검산기·문항번호 중복 검사·HWPX 빌더 단위 테스트 및 E2E 점검 |

---

## 3. `gemini-3.5-flash-lite` 3단계 정밀 출제 검토 파이프라인

> [!IMPORTANT]
> **API 설계 핵심 원칙**
> * **PDF 입력 규격**: 20 MB 이하 원안지 PDF는 인라인 `{ type: "document", data: base64Pdf, mime_type: "application/pdf" }`로 전달하고, 20 MB 초과 또는 다회 재참조 문서는 Files API(`ai.files.upload`)로 업로드해 `{ type: "document", uri, mime_type }`로 전달합니다(단, 시험 보안상 검토 종료 시 `ai.files.delete` 즉시 호출 버튼 제공!).
> * **블라인드 독립 풀이 전략**: Stage 2에서 출제자 정답표를 먼저 보여주지 않고 **모델이 먼저 문항을 독립 풀이·코드 검산한 뒤 정답표와 대조**하도록 프롬프트를 설계해 확증 편향(정답에 끼워 맞추는 현상)을 원천 차단합니다.
> * **구형 파라미터 제거**: `temperature`, `top_p`, `top_k`를 제거하고 `generation_config.thinking_level`만 단계별로 제어합니다.

### 3.1. 단계별 API 호출 흐름

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as 출제·검토 교사
    participant App as exam-guard 앱
    participant S1 as Stage 1: 원안지 파싱<br/>(minimal + JSON)
    participant S2 as Stage 2: 독립 풀이·코드 검산<br/>(code_execution + high)
    participant S3 as Stage 3: 분류표 정합성 검토<br/>(medium + JSON)

    Teacher->>App: 보안 고지 확인 + 원안지 PDF(헤더 마스킹) + 정답표 입력
    App->>App: 결정론적 배점 합계(100점) · 문항 번호 누락/중복 즉시 검사
    App->>S1: 원안지 PDF 전달 → 문항별 발문·보기·도표·배점 추출
    S1-->>App: 구조화 문항 JSON (예: 25문항)
    loop 5문항 단위 배치 (429 시 순차 폴백)
        App->>S2: 문항 5개 + 도표 이미지 (정답표 비공개) + code_execution(high)
        S2-->>App: 독립 풀이(Python 검산 포함) · 후보 정답 · 복수정답/오류 진단 JSON
        App->>App: AI 도출 정답 vs 출제자 정답표 자동 대조 (불일치 시 CRITICAL 승격)
    end
    App->>S3: 전체 문항 + 이원목적분류표/성취기준 대조 요청
    S3-->>App: 교육과정 이탈 · 난이도 편중 · 종합 검토 소견 JSON
    App-->>Teacher: 심각도별 검토 대시보드 표시 & 출제 검토 의견서(.hwpx) 활성화
```

### 3.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 1: 원안지 PDF 문항 구조화 파싱 (thinking_level: minimal)
const stage1Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: [
    {
      type: "text",
      text: `첨부된 시험 원안지 PDF에서 모든 문항을 번호순으로 추출해 JSON으로 반환해줘.
각 문항의 번호, 배점, 문항 유형(객관식/단답형/서술형), 발문, 보기(①~⑤), 수식(LaTeX), 그림·도표 설명, 조건(단, ~이다)을 누락 없이 정리해줘.`,
    },
    {
      type: "document",
      data: maskedPdfBase64,
      mime_type: "application/pdf",
    },
  ],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: parsedExamItemsJsonSchema,
  },
  generation_config: { thinking_level: "minimal" },
});
```

```typescript
// Stage 2: 블라인드 독립 풀이 + Python Code Execution 검산 (thinking_level: high)
const stage2Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `교과: ${config.subject} (${config.grade})
아래 5개 문항을 출제자의 정답을 모르는 상태에서 독립적으로 풀이하고 검증해줘.
1. 수치 계산, 방정식, 확률, 물리/화학 단위 계산, 그래프 수치 확인이 필요한 문항은 반드시 Python code_execution으로 직접 계산 검증해줘.
2. 객관식 선지 ①~⑤를 각각 참/거짓 판별하여 '복수정답 가능성' 또는 '정답 없음' 여부를 진단해줘.
3. 발문의 중의적 표현, 조건 누락, 오탈자, 문법 오류를 찾아 심각도(CRITICAL/WARNING/INFO)로 분류해줘.

검토 대상 문항 JSON:
${JSON.stringify(itemBatch)}`,
  tools: [{ type: "code_execution" }],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: itemAuditResultJsonSchema,
  },
  generation_config: { thinking_level: "high" },
});
```

---

## 4. 핵심 데이터 모델 및 결정론적 1차 검산기

### 4.1. 문항 검토 결과 스키마 (`ExamItemAudit`)

| 필드명 | 타입 | 역할 |
| :--- | :--- | :--- |
| `itemNumber` | `string` | 문항 번호 (`1`, `2`, `서술형 1`) |
| `teacherAnswer` / `aiDerivedAnswers[]` | `string` / `string[]` | 출제자 정답 vs AI 독립 풀이 정답 후보 (불일치·복수 시 자동 `CRITICAL`) |
| `severity` | `"CRITICAL"` \| `"WARNING"` \| `"INFO"` \| `"PASS"` | 치명(복수정답·정답불일치·계산오류) / 주의(발문모호·도표불일치) / 참고(오탈자) / 이상없음 |
| `codeVerificationLog` | `string \| null` | `code_execution` 실행 Python 코드 및 계산 검증 결과 요약 |
| `issues[]` | `{ category, description, problematicSpan, suggestedFix }[]` | 오류 유형별 상세 지적 및 수정 제안 문구 |
| `curriculumAlignment` | `{ matchedStandard, outOfScopeRisk, estimatedDifficulty }` | 성취기준 매칭 및 교육과정 이탈(선행 개념 포함) 경고 |

### 4.2. 결정론적 구조 검산기 (`examMetaVerifier.ts`)
* AI 호출과 별개로 TypeScript 순수 함수가 ① **객관식·서술형 배점 총합 = 100.0점 일치 여부**(부동소수점 오차 방지용 정수 스케일 연산), ② **문항 번호 연속성 및 중복 여부**, ③ **정답표 누락·객관식 정답 번호(①~⑤) 편중 통계**를 0.01초 만에 100% 정확하게 검증합니다.

---

## 5. 클라이언트 사이드 출제 검토 의견서 `.hwpx` 빌더

학교 교차 검토 회의 및 학업성적관리 결재 첨부용으로 **`출제_원안지_검토의견서.hwpx`**를 `JSZip` + OWPML(KS X 6101)로 직접 생성합니다.

* **`mimetype` 무압축(`STORE`) 최우선 기록**, A4 공문 여백(`left/right=5669`, `top/bottom=4252` HWPUNIT), XML 엔티티 이스케이프 준수.
* **문서 구성**: ① 검토 총평 및 배점·문항 통계 표(`<hp:tbl>`), ② **치명·주의 이슈 우선 수정 권고 표(`문항번호 | 심각도 | 출제자 정답 vs 검산 결과 | 지적 사항 | 수정 제안`)**, ③ 이원목적분류표·성취기준 정합성 요약, ④ 검토 교사 서명란 표.

---

## 6. UI/UX 화면 구성 명세

* **상단 보안 & 상태 바**: 현재 API 티어 주의 배지, `[🔒 업로드 파일 즉시 삭제(Files API 정리)]` 버튼, `[📥 검토 의견서 .hwpx]` · `[📊 이슈 CSV]` 다운로드
* **좌측 패널 (42%) — 원안지 PDF 뷰어 & 배점 검산 요약**: `pdfjs-dist` 기반 원안지 렌더링, 상단 학교/출제자 헤더 마스킹 영역 설정, 배점 100점·정답 번호 분포 미니 차트
* **우측 패널 (58%) — 3-Tab 검토 워크스페이스**:
  * **탭 1 — 이슈 우선 검토(Audit Feed)**: `치명(CRITICAL)` → `주의(WARNING)` → `참고(INFO)` 필터 칩, 각 카드 클릭 시 좌측 원안지 해당 문항 페이지로 자동 이동, KaTeX 풀이 및 Python 검산 로그 펼치기, `[수정 완료 체크]` 토글
  * **탭 2 — 문항별 전체 대조표**: 1번~끝번까지 출제자 정답·AI 검산 정답·배점·검토 상태를 한눈에 비교
  * **탭 3 — 이원목적분류표 & 난이도 균형**: 단원/성취기준별 배점 비중, 교육과정 이탈 경고 문항 리스트

---

## 7. 프로젝트 디렉토리 및 모듈 구조 (`exam-guard/`)

```text
exam-guard/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, jszip, pdfjs-dist, katex, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx                         # 보안 동의 게이트 + 좌우 분할 검토 워크스페이스
    ├── types/
    │   └── examAudit.ts                # ParsedExamItem, ExamItemAudit, BlueprintReport 타입
    ├── schemas/
    │   └── examSchemas.ts              # Stage 1~3 JSON Schema & Zod 검증기
    ├── services/
    │   ├── pdf/
    │   │   ├── pdfHeaderMasker.ts      # 원안지 PDF 상단 학교/출제자 헤더 로컬 Canvas 마스킹 & PDF 재조립
    │   │   └── examMetaVerifier.ts     # 배점 100점 합계, 문항 번호 누락/중복, 정답 분포 결정론적 검산
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, 429 순차 폴백, Files API 즉시 삭제(cleanup)
    │   │   └── examAuditPipeline.ts    # Stage 1(파싱) → Stage 2(5문항 배치 독립풀이+code_execution) → Stage 3(분류표)
    │   └── hwpx/
    │       ├── auditHwpxBuilder.ts     # JSZip 기반 출제 검토 의견서 .hwpx 빌더 (mimetype STORE)
    │       ├── xmlEscape.ts
    │       └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, auditSectionXml.ts
    ├── hooks/
    │   └── useExamAudit.ts             # 배치 진행률, 이슈 해결 체크 상태, 좌우 페이지 동기화 훅
    ├── components/
    │   ├── SecurityNoticeModal.tsx     # 정기고사 보안 경고 및 무료/유료 티어 확인 게이트
    │   ├── UploadAndSetupPanel.tsx     # 원안지 PDF·정답표·성취기준 입력 및 헤더 마스킹
    │   ├── PdfPreviewPane.tsx          # 좌측 pdfjs-dist 원안지 뷰어
    │   └── tabs/
    │       ├── AuditFeedTab.tsx        # 심각도별 이슈 카드 + KaTeX 풀이 + Python 검산 로그
    │       ├── FullComparisonTab.tsx   # 전 문항 정답·배점 대조표
    │       └── BlueprintAnalysisTab.tsx # 성취기준·난이도 균형 리포트
    └── __tests__/
        ├── examMetaVerifier.test.ts    # 100점 부동소수점 검산·문항 중복 탐지 단위 테스트
        ├── answerMatcher.test.ts       # AI 독립 정답 vs 출제자 정답 불일치 CRITICAL 승격 테스트
        └── auditHwpxBuilder.test.ts    # .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 8. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>보안 게이트 · PDF 뷰어 &<br/>배점 결정론적 검산기"] --> P2["Phase 2<br/>Stage 1 원안지 파싱 &<br/>헤더 마스킹"]
    P2 --> P3["Phase 3<br/>Stage 2 블라인드 풀이<br/>(code_execution + high)"]
    P3 --> P4["Phase 4<br/>분류표 정합성 &<br/>검토 의견서 .hwpx"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `examMetaVerifier`: 소수점 배점(예: `3.4 + 3.6 + ... = 100.0`) 정확 합산, `99.8점` 오류 탐지, 정답 ①번 과다 편중 경고 검증.
  * `answerMatcher`: AI 풀이 결과 복수정답(`["2", "4"]`) 반환 시 자동 `CRITICAL` 등급 부여 검증.
  * `auditHwpxBuilder`: `mimetype` 무압축 최우선 기록 및 수식·특수문자 XML 이스케이프 검증.
  * Playwright E2E: 보안 동의 미체크 시 업로드 차단, Mock 이슈 클릭 시 좌측 PDF 페이지 이동 및 `.hwpx` 다운로드 확인.
* **수동 실사용 검증**: 공개된 전국연합학력평가/기출 PDF에 의도적으로 **계산 오류 1건 + 복수정답 1건 + 오탈자 1건 + 배점 합계 98점**을 심어 넣고, 모든 결함이 정확히 검출되고 한컴 한글에서 검토 의견서 `.hwpx`가 정상 열리는지 검증.
