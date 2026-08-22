# Agent Design: Paper2Lab

## 1. 개요

Paper2Lab은 논문 재현을 위해 여러 역할의 에이전트가 협업하는 구조로 설계된 실험 보조 워크플로우다. 각 에이전트는 단일 책임을 가지며, UI에서는 진행 상태와 역할명을 직관적으로 보여준다.

현재 구현에서는 에이전트 형태를 UI 상태로 노출하는 시뮬레이션 모델을 사용하고 있으며, 향후 실제 Agent Framework/LLM 기반 실행으로 확장할 수 있는 구조를 고려한다.

## 2. 에이전트 설계 원칙

- 역할 분리: 각 에이전트는 특정 단계에 책임을 가진다.
- 상태 기반 실행: 각 에이전트는 idle / running / complete 상태를 가진다.
- 사용자 가시성: 진행 상태를 UI에서 직관적으로 확인할 수 있어야 한다.
- 확장 가능성: 실제 모델 호출, 코드 실행, 결과 검증 로직으로 단계별 교체 가능해야 한다.
- 안전성: 잘못된 논문이나 불완전한 실험 조건은 실행을 막고 명확한 피드백을 보인다.

## 3. 에이전트 목록

### 3.1 논문 분석 에이전트

역할: 추출

책임:
- PDF 텍스트 읽기
- 문서 구조 분석
- 핵심 실험 관련 문장 추출
- 제목, 저자, 페이지, 데이터셋 정보 수집

입력:
- PDF file
- page text content
- metadata

출력:
- PaperInfo
- excerpt
- 추출된 문장/근거

예외:
- 텍스트가 비어 있으면 오류 상태로 전환

### 3.2 프로토콜 에이전트

역할: 구조화

책임:
- 논문에서 실험 정보 파악
- 방법론, 데이터, 파라미터, 지표, 결과를 구조화
- 재현 적합성 체크리스트 생성

출력:
- CompatibilityReport
- 검증 항목별 결과

핵심 규칙:
- 키워드 기반 탐지
- 메타데이터와 텍스트 정보 결합
- 점수화와 verdict 계산

### 3.3 구현 에이전트

역할: 구현

책임:
- 실험 설정 모델 정의
- 조건 입력 값 구조화
- 재현용 계산 로직 준비
- 그래프 데이터 생성 준비

출력:
- 실험 설정값
- 초기 baseline data
- 결과 계산 함수

### 3.4 재현 에이전트

역할: 실행

책임:
- 실험 실행 트리거
- 시드 3개 병렬 실행 같은 시나리오 표현
- 정확도/차트 계산 수행
- 결과 상태 반영

흐름:
- `isExperimenting` 활성화
- 시간 지연 후 결과 계산
- `accuracy`, `chartData`, `runCount` 업데이트
- 완료 여부 반영

### 3.5 검증 에이전트

역할: 검증

책임:
- 논문 기준값과 재현값 비교
- 차이 계산
- 검증 통과 여부 판단
- 사용자에게 결과 메시지 전달

출력:
- `completed` 상태
- 검증 메시지
- 결과 요약

## 4. 에이전트 상태 머신

```ts
type AgentStatus = 'idle' | 'running' | 'complete'
```

상태 전이 규칙:

- idle: 초기 대기 상태
- running: 현재 단계 처리 중
- complete: 해당 단계 완료

상태 시퀀스:

논문 분석 에이전트 → 프로토콜 에이전트 → 구현 에이전트 → 재현 에이전트 → 검증 에이전트

각 단계는 UI의 progress bar와 agent row를 통해 시각화된다.

## 5. 에이전트 간 데이터 전달

### 5.1 업로드 후

```text
PDF upload
  -> PaperInfo
  -> CompatibilityReport
  -> agent states reset
```

### 5.2 재현 시작 시

```text
PaperInfo + CompatibilityReport
  -> ExperimentController
  -> runExperiment()
  -> accuracy / chartData / runCount
  -> validation summary
```

### 5.3 사용자 실험 수정 시

```text
User prompt
  -> natural language to experimental spec
  -> modified params
  -> experiment rerun
  -> comparison output
```

## 6. 내부 동작 모델

### 6.1 논문 분석 에이전트 동작

- PDF 읽기
- 첫 페이지 텍스트 추출
- 일부 페이지 샘플링
- 제목 추론 및 author 추론
- excerpt 생성

특이점:
- `pdfjs-dist`를 활용하여 브라우저 내에서 동작
- 외부 API 없이 텍스트를 처리

### 6.2 프로토콜 에이전트 동작

- 키워드 패턴 정규식 검사
- found 여부 저장
- evidence 문구 생성
- total score 계산

예시 패턴:

- method: /method|methodology|approach|algorithm/
- data: /dataset|training data|validation set/
- params: /learning rate|batch size|epoch|seed/
- metrics: /accuracy|precision|recall|f1|auc/
- result: /table\s*\d|figure\s*\d|\d+\.\d+%/

### 6.3 구현 에이전트 동작

- 학습률, 데이터 비율, 에포크 수를 state로 관리
- 실행 로직 함수 정의
- chart baseline 및 비교 그래프 데이터 설계

### 6.4 재현 에이전트 동작

실험 수행 시나리오:

- 학습률, 데이터 비율, 에포크 값 읽기
- 정확도 계산
- 결과 차트 갱신
- 사용자 메시지 생성

예시 로그 메시지:

```text
실험 #3 완료: 정확도 91.8%. 기준 실험과의 차이는 -0.6%p입니다.
```

### 6.5 검증 에이전트 동작

- `paper` 기준값 vs `reproduced` 값 비교
- 차이의 절대값 및 방향성 계산
- 전체 검증 상태를 completed로 갱신

## 7. 에이전트 UX 역할

### 7.1 화면 상 표현

- `agent-row` 컴포넌트로 각 에이전트 상태 표시
- 로딩 아이콘으로 running 상태 표현
- 체크 아이콘으로 complete 상태 표현
- circular progress, bar, status text로 전체 진행 표시

### 7.2 사용자 경험 목표

- 사용자가 “무엇이 진행 중인지” 이해할 수 있어야 함
- 각 단계의 이름과 역할이 명확해야 함
- 진행 중에도 어떤 액션이 발생하는지 직관적으로 인지 가능해야 함

## 8. 확장성 설계

### 8.1 실제 Agent Framework 연동 가능 구조

현재는 UI 하에서 상태 기반으로 동작하지만, 아래 단계로 확장 가능하다.

- 에이전트별 실행 함수 추출
- 각 역할을 외부 service 또는 tool로 분리
- LLM prompt 기반 추론 엔진 추가
- 결과 비교/검증 엔진을 별도 모듈 구현

예시 구조:

```text
analysis-agent -> extractPaperFacts()
protocol-agent -> buildCompatibilityReport()
implementation-agent -> buildExperimentSpec()
reproduction-agent -> runSimulation()
verification-agent -> verifyAgainstPaper()
```

### 8.2 실제 실행 환경으로 확장 시 주의점

- 네트워크 전송/외부 호출을 허용할지 여부 결정
- 실험 결과를 사용자에게 어떻게 설명할지 설계
- 불완전한 논문에 대해 실행을 막는 정책 유지
- 실제 실험 엔진은 시뮬레이션이 아니라 실제 훈련 엔진과 구분해야 함

## 9. 에러/예외 시나리오

### 9.1 PDF 분석 실패

- analysis-agent가 실패 상태 전환
- uploadError 메시지 표시
- 다른 에이전트는 실행하지 않음

### 9.2 논문 적합성 부족

- protocol-agent는 incompatible verdict 반환
- 실행 에이전트는 차단
- 사용자에게 누락 정보 안내

### 9.3 중복 실행 방지

- `isExperimenting` 또는 `isReproducing` 상태가 true면 추가 실행 무시
- UI disable 처리로 사용자 혼동 방지

## 10. 구현 제약

- 브라우저 환경에서 사용되므로 서버 상태를 의존하지 않는다.
- 에이전트는 UI 상태 기반으로 시뮬레이션되므로 실제 멀티 에이전트 협업은 제한적이다.
- 본 문서의 에이전트 구조는 확장 기반이며, 실험 기능 본체는 클라이언트에서 계산된다.

## 11. 성공 기준

- 에이전트 5개 역할이 화면에 명확하게 표현된다.
- 각 단계가 상태 전환을 통해 사용자에게 진행 상황을 보여준다.
- 재현 시나리오가 에이전트 흐름을 따라 정상적으로 완료된다.
- 오류 상황에서 실행이 막히고 적절한 안내가 제공된다.
- 향후 실제 Agent Framework 또는 LLM 연동으로 확장 가능한 구조이다.

## 12. 결론

Paper2Lab의 에이전트 설계는 논문 재현을 “단일 기능”이 아니라 “협업형 실험 워크플로우”로 구성하는 데 초점을 둔다. 각 에이전트는 명확한 역할을 가지며, 브라우저 기반 환경에서 사용자가 실험 진행 상황을 직관적으로 이해할 수 있도록 설계되었다. 향후에는 실제 Agent Framework와 연결해 더 정교한 자동화와 검증 체계를 구축할 수 있다.
