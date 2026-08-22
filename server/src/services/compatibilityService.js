const benchmarkAccuracy = 92.4

const compatibilityDefinitions = [
  {
    label: '방법론',
    pattern: /method|methodology|approach|algorithm|architecture|방법론|방법|알고리즘|모델 구조/,
    evidence: '방법·모델 설명 발견',
  },
  {
    label: '데이터',
    pattern: /dataset|training data|test set|validation set|corpus|benchmark|데이터셋|학습 데이터|검증 데이터/,
    evidence: '데이터·분할 정보 발견',
  },
  {
    label: '파라미터',
    pattern: /learning rate|batch size|epoch|optimizer|hyperparameter|random seed|학습률|배치|에포크|최적화|시드/,
    evidence: '학습·실험 설정 발견',
  },
  {
    label: '평가 지표',
    pattern: /accuracy|precision|recall|f1|bleu|rouge|auc|rmse|mae|평가지표|정확도|정밀도|재현율/,
    evidence: '평가 지표 발견',
  },
  {
    label: '수치 결과',
    pattern: /results?|table\s*\d|figure\s*\d|\d+(?:\.\d+)?\s*%|결과|표\s*\d|그림\s*\d/,
    evidence: '표·그림·수치 결과 발견',
  },
]

export const evaluateCompatibility = (text = '') => {
  const normalized = text.toLowerCase()
  const checks = compatibilityDefinitions.map((definition) => {
    const found = definition.pattern.test(normalized)
    return {
      label: definition.label,
      found,
      evidence: found ? definition.evidence : '근거를 찾지 못함',
    }
  })

  const foundCount = checks.filter((check) => check.found).length
  const score = foundCount * 20

  return {
    score,
    verdict: score >= 80 ? 'ready' : score >= 40 ? 'conditional' : 'incompatible',
    checks,
    benchmarkAccuracy,
  }
}
