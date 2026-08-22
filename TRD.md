# TRD: Paper2Lab Technical Requirements Document

## 1. 목적

이 문서는 Paper2Lab의 기술적 구현 기준을 정의한다. 제품은 논문 PDF를 업로드해 재현 적합성을 평가하고, 실험 조건을 조정하며, 결과를 비교하고 시각화하는 브라우저 기반 연구 워크벤치이다.

본 문서는 다음을 설명한다.

- 시스템 구성 요소와 책임
- 사용자 흐름과 데이터 흐름
- 기능별 기술 요구사항
- 입력/출력 인터페이스
- 에러 처리 및 제약 조건
- 검증 기준

## 2. 범위

### 2.1 포함 범위

- PDF 업로드 및 텍스트 추출
- 논문 적합성 점수 계산
- 재현 워크플로우 실행
- 실험 조건 변경 UI
- 결과 그래프/비교 표기
- Copilot-like 자연어 실험 제안 입력

### 2.2 제외 범위

- 실제 모델 학습 엔진 구축
- 외부 AI API 연동 필수화
- 대규모 연구 데이터셋 자동 수집
- 공유/협업 저장소 백엔드
- 분산 실험 스케줄러

## 3. 시스템 목표

### 3.1 기능적 목표

- 브라우저 내에서 PDF를 읽고 핵심 정보 추출
- 재현 가능성을 자동 분석
- 에이전트 방식으로 재현 상태를 시각화
- 실험 조건을 제어하고 즉시 재실행
- 기준 결과와 비교 결과를 그래프로 제공

### 3.2 비기능 목표

- 사용자 경험이 1회 클릭 내에 핵심 상태를 확인 가능해야 함
- PDF 처리 실패를 사용자에게 명확하게 안내
- 로컬 브라우저에서 가능한 범위 내에서 안전하게 동작
- 큰 라이브러리 로딩과 PDF 렌더링이 수반되더라도 경고를 통해 사용성 유지

## 4. 사용자 요구사항 및 시스템 반영

### 4.1 사용자 요구사항

- PDF 업로드 후 재현 가능성 점수를 즉시 확인하고 싶다.
- 논문의 핵심 실험 정보가 있는지 빠르게 알고 싶다.
- 세부 실험 조건을 바꿔서 결과를 다시 보며 가설을 검증하고 싶다.
- 기준 결과와 실제 재현 결과를 비교하고 싶다.
- 작업 진행 상태를 이해하고 싶다.

### 4.2 기술적 반영

- 텍스트 추출 모듈 기반으로 PDF 분석
- 규칙 기반 compatibility 검사 엔진
- 상태 머신 기반의 에이전트 진행 UI
- 실험 인자 state 기반 반응형 UI
- Recharts 기반 결과 시각화

## 5. 아키텍처 개요

### 5.1 클라이언트 중심 아키텍처

Paper2Lab은 현재 단일 페이지 애플리케이션(SPA) 구조로 구현된다.

- Frontend: React + TypeScript + Vite
- PDF 처리: pdfjs-dist
- 시각화: Recharts
- UI 아이콘: lucide-react
- 스타일: CSS modules / component-scoped CSS

### 5.2 구성 요소

1. App shell
   - 전체 레이아웃과 섹션 구조 관리
   - 상태값 저장소 역할

2. Upload pipeline
   - PDF 선택 처리
   - 파일 형식 검증
   - PDF 페이지 로드 및 텍스트 추출
   - 메타데이터/제목 추론

3. Compatibility engine
   - 방법론, 데이터, 파라미터, 평가 지표, 수치 결과 검사
   - 점수 계산 및 verdict 결정

4. Experiment controller
   - 학습률, 데이터 비율, 에포크 값 관리
   - 실험 실행 로직 및 타이머 기반 결과 반영

5. Agent orchestration UI
   - 에이전트 상태 시각화
   - 재현 단계 표시
   - 완료 상태 집계

6. Results visualization
   - 논문 기준값과 재현값 그래프
   - 정확도 차이 값 계산

7. Copilot panel
   - 사용자 입력 수신
   - 자연어 프롬프트를 실험 명세로 변환하는 UX 피드백

## 6. 데이터 모델

### 6.1 PaperInfo

```ts
type PaperInfo = {
  title: string
  author: string
  pages: number
  fileName: string
  fileSize: string
  excerpt: string
  isSample: boolean
}
```

### 6.2 CompatibilityReport

```ts
type CompatibilityCheck = {
  label: string
  found: boolean
  evidence: string
}

type CompatibilityReport = {
  score: number
  verdict: 'ready' | 'conditional' | 'incompatible'
  checks: CompatibilityCheck[]
}
```

### 6.3 Agent status

```ts
type AgentStatus = 'idle' | 'running' | 'complete'

type Agent = {
  name: string
  role: string
  detail: string
  status: AgentStatus
}
```

### 6.4 Experiment state

```ts
learningRate: number
dataSize: number
epochs: number
accuracy: number
runCount: number
completed: boolean
```

## 7. 기술 요구사항

### 7.1 PDF 업로드

- 지원 형식: PDF only
- 입력 검증: `file.type === 'application/pdf'` 또는 `.pdf` 확장자 허용
- 예외 처리: 파일이 없거나 잘못된 형식이면 사용자에게 경고 출력
- 로딩 상태: `isParsing` 상태를 사용해 UI 전환

### 7.2 PDF 분석

- `pdfjs-dist` 로드
- 첫 페이지 텍스트 추출
- 상위 8페이지까지 검사
- 메타데이터 제목 우선, 실패 시 텍스트 기반 추론
- 텍스트가 비어 있으면 excerpt fallback 제공

### 7.3 Compatibility 검사

핵심 키워드 기반 로직으로 판단한다.

검사 항목:
- Method / methodology / approach
- Dataset / training data / benchmark
- Learning rate / batch size / epoch / seed
- Accuracy / precision / recall / F1 / AUC / RMSE
- Table/figure/numeric result patterns

점수 계산 규칙:
- 5개 항목 각각 20점
- 발견된 항목 수에 따라 score 계산
- 80 이상: ready
- 40 이상: conditional
- 미만: incompatible

### 7.4 실험 실행

- 버튼 클릭 시 `isExperimenting` 시작
- 900ms 지연 후 결과 업데이트
- 정확도는 파라미터 값에 기반해 계산
- 기준 실험값과 차이 표시
- 차트 데이터 갱신

수학적 구성 예시:

```ts
const nextAccuracy = Math.min(94.1, Math.max(83.4,
  91.8 + (learningRate - 3) * 0.16 + (dataSize - 100) * 0.035 + (epochs - 30) * 0.045,
))
```

### 7.5 결과 그래프

- `LineChart` 기반 비교 시각화
- X축: epoch
- Y축: accuracy (%)
- 데이터 키: `paper`, `reproduced`
- legend와 tooltip 제공

### 7.6 상태 UI

- `agents` 배열 기반 진행 표시
- 상태 전환 규칙: idle -> running -> complete
- 완료 비율을 프로그레스 바 형태로 표시

## 8. 사용자 인터랙션 요구사항

### 8.1 업로드 플로우

1. 사용자가 PDF 선택
2. 파일 검사
3. 브라우저에서 파싱
4. 제목/정보 추출
5. compatibility score 표시
6. 결과 메시지 갱신

### 8.2 재현 플로우

1. 사용자 클릭: “논문 재현하기”
2. 재현 상태 시작
3. 에이전트 진행 표시
4. 완료 후 결과와 검증 메시지 표시

### 8.3 실험 조정 플로우

1. 슬라이더 값 변경
2. state 반영
3. 실험 실행 버튼 발생
4. 임시 결과 계산
5. 차트 업데이트

### 8.4 Copilot 입력 플로우

1. 사용자 문장 입력
2. 입력값 저장 및 초기화
3. 내부 프롬프트를 실험 명세 형태의 메시지로 변환
4. 사용자가 실행을 이어가도록 안내

## 9. 예외 처리

### 9.1 PDF 실패

- 잘못된 파일 형식: `PDF 파일만 업로드할 수 있습니다.`
- 읽기 실패: `PDF를 읽지 못했습니다. 암호화되지 않은 일반 PDF인지 확인해 주세요.`

### 9.2 불충분한 논문

- `incompatible` 상태 진입 시 재현 버튼 비활성화
- 사용자에게 누락된 정보 안내

### 9.3 상태 중복 실행

- `isExperimenting` 또는 `isReproducing` 상태에서 중복 액션 방지
- 버튼 disable 처리

## 10. 보안 및 데이터 처리

- 외부 API를 호출하지 않는 구조로 유지
- 로컬 브라우저에서 PDF 텍스트를 처리
- 사용자 파일은 세션 동안만 브라우저 메모리에서 처리
- 네트워크 차단 / 샌드박스 표현을 UI에 반영

## 11. 성능 요구사항

- PDF 분석: 초기 응답이 짧아야 함
- 상태 전환 지연: 실험 처리 결과를 사용자에게 즉시 보이도록 0.9초 수준의 타이머 사용
- 그래프 렌더링: 데이터 수가 적어도 즉시 반응

## 12. 테스트 전략

### 12.1 단위 테스트

- `inspectCompatibility` 함수의 키워드 인식 검증
- verdict 계산 로직 검증
- 점수 경계값 테스트

### 12.2 통합 테스트

- 업로드 후 상태값 변경 확인
- 재현 플로우가 에이전트 상태를 순서대로 이동시키는지 검증
- 실험 실행 후 결과 계산 값이 UI에 반영되는지 확인

### 12.3 수동 QA

- 유효한 PDF 업로드 시 적합성 점수 표시
- 비PDF 업로드 시 에러 메시지
- 비호환 문서에서 실험 실행 제한
- 그래프 값 및 차이 표기 확인

## 13. 구현 제약

- 브라우저 기반 환경에서 수행되므로 파일 전송 및 서버 처리 불필요
- 여러 PDF 페이지를 전부 읽는 것은 비용이 크므로 상위 N페이지 샘플링 사용
- 실험 결과는 시뮬레이션 기반 보조 값으로 정의
- 실제 과학적 재현 엔진이 아님을 UI/문서에서 명확히 관리

## 14. 성공 기준

- 논문 PDF를 업로드하면 적합성 점수와 상태가 표시된다.
- 규칙 기반 검사 시 누락 항목을 사용자에게 명확하게 전달한다.
- 재현 가능한 논문에 대해 실험 실행이 가능해진다.
- 실험 결과를 그래프로 비교할 수 있다.
- 사용자가 조건을 변경하면서 빠르게 검증을 반복할 수 있다.

## 15. 향후 확장

- 서버 연동형 실제 학습 실행 엔진
- 논문별 저장/비교 히스토리
- 자동 추출 정밀도 개선을 위한 LLM 통합
- PDF 요약 및 주장-근거 추적 시각화
- 실험 중 설정 저장 및 재시작 기능
