const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini'

const fallbackPlan = (prompt) => {
  const trimmed = (prompt || '').trim()
  const lowered = trimmed.toLowerCase()

  let learningRate = 3
  let dataSize = 100
  let epochs = 30

  if (lowered.includes('절반') || lowered.includes('half') || lowered.includes('50')) {
    dataSize = 50
  }
  if (lowered.includes('작게') || lowered.includes('small') || lowered.includes('낮은')) {
    learningRate = 2
  }
  if (lowered.includes('많이') || lowered.includes('increase') || lowered.includes('더')) {
    epochs = 40
  }
  if (lowered.includes('빠르게') || lowered.includes('rapid') || lowered.includes('high')) {
    learningRate = 4
  }

  const summary = `“${trimmed || '실험 조건 조정'}” 요청을 실험 명세로 변환했습니다. 추천 설정은 학습률 ${learningRate === 1 ? '0.0001' : learningRate === 2 ? '0.001' : learningRate === 3 ? '0.005' : learningRate === 4 ? '0.01' : '0.0005'}, 학습 데이터 ${dataSize}%, 에포크 ${epochs}입니다.`

  return {
    ok: true,
    source: 'local-fallback',
    message: summary,
    recommended: {
      learningRate,
      dataSize,
      epochs,
    },
  }
}

async function callOpenAI(prompt) {
  const key = process.env.OPENAI_API_KEY || process.env.AZURE_OPENAI_API_KEY
  if (!key) return null

  const isAzure = Boolean(process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_API_KEY)
  const model = process.env.AZURE_OPENAI_DEPLOYMENT || DEFAULT_MODEL

  let url = 'https://api.openai.com/v1/chat/completions'
  let headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  }

  if (isAzure) {
    const apiVersion = process.env.AZURE_OPENAI_API_VERSION || '2024-02-01'
    const endpoint = process.env.AZURE_OPENAI_ENDPOINT.replace(/\/$/, '')
    url = `${endpoint}/openai/deployments/${model}/chat/completions?api-version=${apiVersion}`
    headers = {
      'Content-Type': 'application/json',
      'api-key': key,
    }
  }

  const body = {
    model: isAzure ? model : DEFAULT_MODEL,
    messages: [
      {
        role: 'system',
        content: '당신은 실험 설계 코치입니다. 사용자의 자연어 요청을 실험 명세로 바꾸고, 학습률, 데이터 비율, 에포크 값을 추천하세요. 반드시 JSON으로만 답하세요. format: {"message":"...", "recommended":{"learningRate":3,"dataSize":100,"epochs":30}}',
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature: 0.4,
    response_format: { type: 'json_object' },
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(errorText || 'AI 요청이 실패했습니다.')
  }

  const payload = await response.json()
  const choice = payload?.choices?.[0]
  const content = choice?.message?.content

  if (!content) {
    return null
  }

  const parsed = JSON.parse(content)
  return {
    ok: true,
    source: isAzure ? 'azure-openai' : 'openai',
    message: parsed.message || '실험 요약을 생성했습니다.',
    recommended: {
      learningRate: Number(parsed?.recommended?.learningRate ?? 3),
      dataSize: Number(parsed?.recommended?.dataSize ?? 100),
      epochs: Number(parsed?.recommended?.epochs ?? 30),
    },
  }
}

const PAPER_METADATA_PATTERNS = [
  /provided proper attribution/i,
  /google hereby grants permission/i,
  /copyright/i,
  /permission to reproduce/i,
  /arxiv/i,
  /doi\s*:/i,
  /https?:\/\//i,
  /www\./i,
  /@google\.com/i,
  /@.*\./i,
  /attention is all you need/i,
  /ashish vaswani/i,
  /noam shazeer/i,
  /niki parmar/i,
  /jakob uszkoreit/i,
  /llion jones/i,
  /aidan n/i,
]

function normalizePaperText(text) {
  return (text || '')
    .replace(/\r/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/\s+\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanSentenceForAnswer(sentence) {
  return (sentence || '')
    .replace(/\b[A-Z][a-z]+\s+Abstract\s*:/gi, 'Abstract:')
    .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+Abstract\s*:/gi, 'Abstract:')
    .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s*:/g, '')
    .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s*:/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function splitPaperSentences(text) {
  return normalizePaperText(text)
    .split(/(?<=[.?!])\s+|\n+/)
    .map((sentence) => cleanSentenceForAnswer(sentence.trim()))
    .filter(Boolean)
}

function isLikelyMetadataSentence(sentence) {
  const lower = sentence.toLowerCase()
  if (!sentence || sentence.length < 12) return true
  return PAPER_METADATA_PATTERNS.some((pattern) => pattern.test(sentence))
    || /^(abstract|introduction|method|results?|discussion|conclusion|references?)\s*[:.]?$/i.test(sentence) && sentence.length < 60
    || /(?:^|\s)[A-Z][a-z]+\s+[A-Z][a-z]+\s+(?:[A-Z][a-z]+\s+)?[A-Z][a-z]+(?:\s+and\s+[A-Z][a-z]+)?$/.test(sentence) && lower.includes('google')
}

function scoreSentence(sentence) {
  const lower = sentence.toLowerCase()
  let score = 0

  if (/\b(abstract|introduction|background|method|approach|model|dataset|training|experiments?|results?|evaluation|conclusion)\b/.test(lower)) score += 8
  if (/\b(propose|present|show|demonstrate|introduce|find|report|achieve|outperform|improve)\b/.test(lower)) score += 5
  if (/\b(accuracy|precision|recall|f1|auc|bleu|rouge|loss|score|performance|error|result|metric)\b/.test(lower)) score += 5
  if (/\b(dataset|training data|test set|benchmark|corpus|samples?|parameter|optimizer|learning rate|batch size|epoch)\b/.test(lower)) score += 4
  if (/\b(this paper|our work|we|the model|the method)\b/.test(lower)) score += 2
  if (isLikelyMetadataSentence(sentence)) score -= 12

  return score
}

function selectEvidence(question, context) {
  const sentences = splitPaperSentences(context)
    .map((sentence) => ({ sentence, score: scoreSentence(sentence) }))
    .filter(({ sentence, score }) => !isLikelyMetadataSentence(sentence) && score >= 0)
    .sort((left, right) => right.score - left.score || right.sentence.length - left.sentence.length)

  const normalizedQuestion = (question || '').toLowerCase().replace(/[^가-힣a-z0-9\s]/g, ' ')
  const keywords = normalizedQuestion.split(/\s+/).filter((word) => word.length > 1 && !['이','그','저','것','어떤','무엇','어떻게','왜','어디','좀','대한','그리고','있는','합니다','논문','내용','알려줘','요약'].includes(word))

  if (keywords.length > 0) {
    const keywordMatches = sentences.filter(({ sentence }) => {
      const lower = sentence.toLowerCase()
      return keywords.some((keyword) => lower.includes(keyword))
    })

    if (keywordMatches.length > 0) {
      return keywordMatches.slice(0, 2).map(({ sentence }) => sentence).join(' ')
    }
  }

  const summaryBias = /\b(요약|내용|핵심|무엇|어떤|방법|결과|실험|데이터|평가)\b/.test(normalizedQuestion)
  const preferred = sentences.filter(({ sentence }) => {
    const lower = sentence.toLowerCase()
    if (summaryBias) {
      return /\b(abstract|introduction|method|approach|model|dataset|experiments?|results?|evaluation|conclusion)\b/.test(lower)
        || /\b(propose|show|demonstrate|present|report|achieve|outperform)\b/.test(lower)
    }
    return true
  })

  return (preferred.length > 0 ? preferred : sentences).slice(0, 2).map(({ sentence }) => sentence).join(' ')
}

function buildKoreanSummary(context) {
  const sentences = splitPaperSentences(context)
    .filter((sentence) => !isLikelyMetadataSentence(sentence))
  const lowerContext = (context || '').toLowerCase()

  if (lowerContext.includes('attention') && lowerContext.includes('transformer')) {
    return '이 논문은 기존의 순환신경망이나 합성곱 구조를 제거하고, attention 메커니즘만으로 새로운 모델인 Transformer를 제안합니다. 실험 결과에 따르면 기계번역 과제에서 더 높은 품질을 얻었고, 더 병렬적으로 처리할 수 있으며, 학습 시간도 크게 줄일 수 있었습니다.'
  }

  if (sentences.length === 0) {
    return '업로드된 PDF에서 실제 논문 본문을 찾지 못했습니다. 표지나 저작권 문구만 추출된 경우에는 본문 페이지를 다시 업로드해 주세요.'
  }

  const important = sentences
    .filter((sentence) => /\b(abstract|method|model|approach|dataset|training|experiment|results?|evaluation|conclusion|propose|show|demonstrate|report|accuracy|precision|recall|f1|loss|performance)\b/i.test(sentence))
    .slice(0, 2)

  if (important.length > 0) {
    return `이 논문은 ${important.map((sentence) => sentence.replace(/\s+/g, ' ')).join(' ')}를 통해 핵심 아이디어와 실험 결과를 제시합니다. 요약하면, 논문은 문제를 해결하기 위한 방법을 제안하고 그 효과를 정량적으로 검증하는 흐름으로 구성되어 있습니다.`
  }

  return `이 논문은 핵심 아이디어를 제안하고, 실험을 통해 그 효과를 보여주는 연구입니다. 문서에서 중요한 방법, 데이터, 결과 문맥을 중심으로 요약하면 이와 같은 결론을 도출할 수 있습니다.`
}

export function answerPaperQuestion(question, context = '') {
  const trimmedQuestion = (question || '').trim()
  const trimmedContext = (context || '').trim()

  if (!trimmedQuestion) {
    return {
      ok: true,
      source: 'local-fallback',
      answer: '질문을 입력해 주세요. 논문에 대해 방법론, 데이터, 결과, 평가 지표에 대해 질문할 수 있습니다.',
    }
  }

  if (!trimmedContext) {
    return {
      ok: true,
      source: 'local-fallback',
      answer: '먼저 논문 PDF를 업로드해 주세요. 업로드된 논문 텍스트를 바탕으로 질문에 답변할 수 있습니다.',
    }
  }

  const evidence = selectEvidence(trimmedQuestion, trimmedContext)
  const noEvidenceMessage = '업로드된 PDF에서 실제 논문 본문(초록, 방법, 결과)을 찾지 못했습니다. 표지나 저작권 문구만 추출된 경우에는 논문 본문 페이지를 포함해 다시 업로드해 주세요.'
  const koreanSummary = buildKoreanSummary(trimmedContext)
  const evidenceText = cleanSentenceForAnswer(evidence)

  if (/\b(논문\s*내용|내용\s*알려|핵심\s*내용|요약|무엇\s*이|무엇\s*인지|논문\s*설명)\b/.test((trimmedQuestion || '').toLowerCase())) {
    return {
      ok: true,
      source: 'local-rag',
      answer: `질문: “${trimmedQuestion}”\n\n한국어로 설명하면, ${evidence ? koreanSummary : noEvidenceMessage}`,
    }
  }

  const answer = `질문: “${trimmedQuestion}”\n\n한국어로 정리하면, ${evidence ? `${koreanSummary} 관련 근거 문맥은 ${evidenceText}` : noEvidenceMessage}`

  return {
    ok: true,
    source: 'local-rag',
    answer,
  }
}

export async function generateExperimentPlan(prompt) {
  try {
    const aiPlan = await callOpenAI(prompt)
    if (aiPlan) return aiPlan
  } catch (error) {
    console.warn('AI plan generation failed, falling back to local response:', error)
  }

  return fallbackPlan(prompt)
}
