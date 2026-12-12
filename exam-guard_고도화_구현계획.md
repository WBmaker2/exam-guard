# 🛡️ ExamGuard 2차 고도화 구현 계획서 (현장 평가·보안·신뢰도·성능 전면 확장)

> [!NOTE]
> 본 문서는 ExamGuard(`exam-guard`)의 1차 구현 및 추천 1~4 고도화 이후, **기관용 Vertex AI / 오프라인 로컬 모델 모드를 제외한 모든 발전·개선 과제**를 실제 코드로 구현하기 위한 기술 명세서입니다.

---

## 1. 구현 범위 요약 (4개 축 · 12개 세부 과제)

### A. 현장 평가 업무 확장
1. **서술형·논술형 채점기준표(루브릭) 정밀 감사 + 가상 학생 답안 3종 모의 채점**
   - 원안지의 서답형·서술형 문항과 채점기준표(부분점수 기준, 감점 요인)를 교차 검토해 채점자 간 편차 위험(모호한 표현), 배점 합계 불일치, 경계 답안 시뮬레이션(모범/경계/오답)을 진단하는 `RubricAuditTab` 신설.
2. **교과별 특화 검토 프로필 분리 (`subjectProfiles.ts`)**
   - `수리·과학(STEM)` · `국어` · `영어` · `사회·역사` · `정보·일반` 5개 프로필 자동 추천 및 수동 선택.
   - 각 교과에 특화된 Stage 2 블라인드 검증 규칙(부정 발문 강조 누락, 지문-선지 근거 대조, 영어 어휘·의미 중복, 역사 연대 사실성, 수리 Python 검산)을 동적 주입.
3. **시험지 내 문항 간 '단서 누설(Clueing)' 교차 탐지**
   - Stage 3 전체 문항 교차 분석 스키마에 `clueingAlerts[]` 추가: 앞 문항 지문·보기가 뒷 문항의 정답 실마리를 노출하는 오류를 자동 탐지하고 양쪽 페이지 바로가기 제공.
4. **원안지 `.hwpx` 직접 입력 파싱 (`hwpxExamParser.ts`)**
   - PDF 변환 없이 한글 원안지 `.hwpx`를 직접 업로드하면 `JSZip` + `DOMParser`로 본문 문단(`<hp:t>`), 표(`<hp:tbl>`), 한글 수식(`<hp:equation>` → `<hp:script>`)을 OCR 오차 없이 클라이언트에서 원문 그대로 추출하고, 좌측 미리보기 패널에서 원안지 문항 뷰로 표시.

### B. 학교 보안 고도화 (클라이언트 중심)
5. **PDF 텍스트 레이어 기반 기관정보(PII) 키워드 자동 탐지 마스킹 (`pdfPiiDetector.ts`)**
   - `pdfjs-dist` `getTextContent()` 좌표를 로컬 스캔해 `고등학교`, `중학교`, `출제`, `교사`, `학년도`, `중간고사`, `기말고사`, `대외비`, `성명` 등 기관·개인정보 위치에 자동으로 `CustomMaskRect`를 생성하는 원클릭 `[기관정보 자동 탐지 마스킹]` 버튼 제공.
6. **검토 세션 암호화 공유 (`.examguard.enc`, Web Crypto AES-256-GCM)**
   - PBKDF2-SHA256(100,000회 반복) + 16바이트 랜덤 Salt + 12바이트 랜덤 IV + AES-256-GCM으로 검토 세션을 비밀번호 암호화해 `.examguard.enc`로 내보내고, 불러오기 시 비밀번호 복호화 후 Zod 스키마 검증.

### C. AI 검산 신뢰도 및 UX 개선
7. **`CRITICAL` 이슈 2차 상위 모델 더블체크 (`doubleCheckCriticalItem`)**
   - `gemini-3.5-flash-lite`가 `CRITICAL`로 판정한 문항에 대해 상위 추론 모델(`gemini-4-hydrogen`, `thinking_level: "high"` + `code_execution`)로 2차 교차 검증해 `확정(CONFIRMED)` vs `오탐 가능(POSSIBLE_FALSE_POSITIVE)` 소견을 제공(수동 버튼 + 자동 옵션).
8. **실행 전 예상 비용·소요 시간 추정 + `AbortController` 중단 + 배치별 점진 결과 노출**
   - `auditEstimator.ts`: 업로드 파일 크기/문항 수/모델 기준 예상 토큰·소요 시간·비용(무료/유료 USD·원화) 사전 표시.
   - `AbortController`: 파이프라인 진행 중 **`[검토 중단]`** 시 진행 중인 요청을 즉시 취소하되 이미 완료된 배치 검토 결과는 대시보드에 보존.
   - `onPartialResult`: Stage 2에서 5문항 배치가 끝날 때마다 대시보드에 결과를 실시간 점진 렌더링.
9. **좌측 PDF 캔버스 내 문항 위치 핀(Pin) 자동 하이라이트 (`pdfItemLocator.ts`)**
   - 현재 페이지의 `pdfjs` 텍스트 좌표를 분석해 `"1."`, `"4."`, `"[서술형 1]"` 문항 위치 옆에 클릭 가능한 심각도 마커 핀(`CRITICAL`/`WARNING`/`INFO`)을 직접 오버레이.

### D. 아키텍처·성능·품질 개선
10. **초기 번들 코드 스플리팅 최적화**
    - `FullComparisonTab`, `BlueprintAnalysisTab`, `VersionDiffTab`, `RubricAuditTab`, `OfficialPrintReport`를 `React.lazy` + `<Suspense>`로 지연 로딩하고, `auditHwpxBuilder`·`pdf-lib` 기반 무거운 작업을 동적 `import()`로 분리.
11. **대용량 다쪽 시험지(8쪽 초과) Stage 1 페이지 분할 청킹 파싱 (`pdfPageChunker.ts`)**
    - 8쪽을 초과하는 시험지 PDF는 `pdf-lib`로 5쪽 단위 청크로 분할해 Stage 1을 순차 파싱한 뒤 페이지 번호 오프셋을 보정해 병합, 출력 토큰 한도로 인한 후반 서술형 누락 방지.
12. **공개 기출 결함 주입 골든 벤치마크 회귀 테스트셋 (`goldenBenchmark.test.ts`)**
    - 12문항 골든 시험지 픽스처에 의도적 결함(복수정답, 정답불일치, 배점오류, 분류표 불일치, 중복번호, 편중, 암호화 왕복, HWPX 수식 파싱, 1차↔2차 Diff)을 주입해 재현율(Recall 100%) 및 오탐률(0%)을 자동 회귀 검증.

---

## 2. 아키텍처 및 신규/수정 모듈 구조

```text
src/
├── types/examAudit.ts                        # RubricAudit, ClueingAlert, SubjectProfileId, DoubleCheckResult, PdfItemPin
├── schemas/examSchemas.ts                    # Stage 3 clueingAlerts + Stage 4 Rubric Audit JSON Schema & Zod
├── services/
│   ├── gemini/
│   │   ├── subjectProfiles.ts       [NEW]    # 5개 교과별 특화 검증 규칙 및 자동 추론
│   │   ├── auditEstimator.ts        [NEW]    # 예상 토큰·비용·소요 시간 계산기
│   │   ├── geminiClient.ts          [MOD]    # AbortSignal 중단 지원
│   │   ├── stage2PromptBuilder.ts   [MOD]    # 교과별 프로필 규칙 주입
│   │   └── examAuditPipeline.ts     [MOD]    # 대용량 청킹, 점진 렌더링, 중단, 루브릭 감사, CRITICAL 더블체크
│   ├── pdf/
│   │   ├── pdfPageChunker.ts        [NEW]    # >8쪽 PDF 5쪽 단위 분할 청킹
│   │   ├── pdfPiiDetector.ts        [NEW]    # 텍스트 레이어 기관정보 키워드 자동 탐지 마스킹
│   │   └── pdfItemLocator.ts        [NEW]    # 문항 번호 텍스트 좌표 추출(PDF 핀 오버레이용)
│   ├── import/
│   │   └── hwpxExamParser.ts        [NEW]    # 원안지 .hwpx 직접 파싱 (본문·표·한글수식)
│   └── storage/
│       └── encryptedSessionService.ts [NEW]  # Web Crypto AES-256-GCM .examguard.enc 암복호화
├── components/
│   ├── PdfPreviewPane.tsx           [MOD]    # PII 자동 탐지 마스킹 버튼, 문항 핀 오버레이, HWPX 원안지 뷰어
│   ├── UploadAndSetupPanel.tsx      [MOD]    # .hwpx 원안지 지원, 교과 프로필, 채점기준표 입력, 비용 추정, 중단 버튼
│   └── tabs/
│       ├── AuditFeedTab.tsx         [MOD]    # CRITICAL 2차 상위 모델 더블체크 버튼 & 결과 카드
│       ├── BlueprintAnalysisTab.tsx [MOD]    # 문항 간 단서 누설(Clueing) 경고 섹션
│       └── RubricAuditTab.tsx       [NEW]    # 서술형 채점기준표 감사 & 가상 학생 답안 3종 모의 채점 탭
├── data/
│   ├── sampleAuditDemo.ts           [MOD]    # 데모 루브릭 감사 + 단서 누설 + 더블체크 예시 포함
│   └── goldenBenchmarkFixtures.ts   [NEW]    # 12문항 골든 벤치마크 픽스처
└── __tests__/
    ├── advancedFeatures.test.ts     [NEW]    # 교과 프로필, 비용 추정, .hwpx 원안지 파싱, AES-GCM 암복호화, 청킹 계획 테스트
    └── goldenBenchmark.test.ts      [NEW]    # 골든 벤치마크 Recall 100% / FPR 0% 회귀 검증
```

---

## 3. 검증 기준

1. **Vitest 단위 + 골든 벤치마크 회귀 테스트 (`npm test`)**: 전체 테스트 스위트 100% 통과.
2. **TypeScript + 코드 스플리팅 프로덕션 빌드 (`npm run build`)**: 오류 0건 및 지연 청크 분리 확인.
3. **Playwright E2E 검증**: 데모 로드 → 5개 탭(`이슈 우선`, `대조표`, `분류표·단서누설`, `서술형 채점기준`, `1차↔2차 비교`) → `.hwpx` 원안지 직접 업로드 → `.examguard.enc` 암호화 내보내기·복호화 복원 → PDF 기관정보 자동 마스킹 및 문항 핀 표시 검증 → `browser.close()` 정리 확인.
4. **GitHub Pages 배포**: `main` 푸시 후 라이브 주소(https://wbmaker2.github.io/exam-guard/) 정상 반영 확인.
