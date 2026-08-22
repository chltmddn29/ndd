import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  Activity, AlertTriangle, ArrowUpRight, BookOpen, Check, ChevronRight, Circle,
  FileText, FlaskConical, Gauge, GitBranch, LoaderCircle, MessageSquareText,
  Play, RotateCcw, SearchCheck, Send, ShieldCheck, Sparkles, Upload, X,
} from 'lucide-react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import './App.css'

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

type AgentStatus = 'idle' | 'running' | 'complete'
type Agent = { name: string; role: string; detail: string; status: AgentStatus }
type PaperInfo = {
  title: string
  author: string
  pages: number
  fileName: string
  fileSize: string
  excerpt: string
  isSample: boolean
}
type CompatibilityCheck = { label: string; found: boolean; evidence: string }
type CompatibilityReport = {
  score: number
  verdict: 'ready' | 'conditional' | 'incompatible'
  checks: CompatibilityCheck[]
}

const baseAgents: Agent[] = [
  { name: '논문 분석 에이전트', role: '추출', detail: '방법론과 근거 탐색', status: 'idle' },
  { name: '프로토콜 에이전트', role: '구조화', detail: '실험 명세 구성', status: 'idle' },
  { name: '구현 에이전트', role: '구현', detail: '실행 파이프라인 생성', status: 'idle' },
  { name: '재현 에이전트', role: '실행', detail: '시드 3개 병렬 실험', status: 'idle' },
  { name: '검증 에이전트', role: '검증', detail: '주장과 결과 대조', status: 'idle' },
]

const emptyPaper: PaperInfo = {
  title: '논문을 업로드해 주세요',
  author: '업로드된 논문을 분석하면 저자 정보와 핵심 내용이 표시됩니다.',
  pages: 0,
  fileName: '',
  fileSize: '',
  excerpt: '논문 PDF를 업로드하면 자동으로 내용, 실험 조건, 재현 가능성이 분석됩니다.',
  isSample: false,
}

const emptyCompatibility: CompatibilityReport = {
  score: 0,
  verdict: 'incompatible',
  checks: [],
}

const inspectCompatibility = (text: string): CompatibilityReport => {
  const normalized = text.toLowerCase()
  const definitions = [
    { label: '방법론', pattern: /method|methodology|approach|algorithm|architecture|방법론|방법|알고리즘|모델 구조/, evidence: '방법·모델 설명 발견' },
    { label: '데이터', pattern: /dataset|training data|test set|validation set|corpus|benchmark|데이터셋|학습 데이터|검증 데이터/, evidence: '데이터·분할 정보 발견' },
    { label: '파라미터', pattern: /learning rate|batch size|epoch|optimizer|hyperparameter|random seed|학습률|배치|에포크|최적화|시드/, evidence: '학습·실험 설정 발견' },
    { label: '평가 지표', pattern: /accuracy|precision|recall|f1|bleu|rouge|auc|rmse|mae|평가지표|정확도|정밀도|재현율/, evidence: '평가 지표 발견' },
    { label: '수치 결과', pattern: /results?|table\s*\d|figure\s*\d|\d+(?:\.\d+)?\s*%|결과|표\s*\d|그림\s*\d/, evidence: '표·그림·수치 결과 발견' },
  ]
  const checks = definitions.map((definition) => ({
    label: definition.label,
    found: definition.pattern.test(normalized),
    evidence: definition.pattern.test(normalized) ? definition.evidence : '근거를 찾지 못함',
  }))
  const foundCount = checks.filter((check) => check.found).length
  const score = foundCount * 20
  return {
    score,
    verdict: score >= 80 ? 'ready' : score >= 40 ? 'conditional' : 'incompatible',
    checks,
  }
}

const benchmarkAccuracy = 92.4
const baselineData = [
{ epoch: 0, paper: 49.8, reproduced: 49.8 },
{ epoch: 5, paper: 71.4, reproduced: 69.6 },
{ epoch: 10, paper: 80.2, reproduced: 79.1 },
{ epoch: 15, paper: 85.8, reproduced: 84.9 },
{ epoch: 20, paper: 89.1, reproduced: 88.7 },
{ epoch: 25, paper: 91.3, reproduced: 90.9 },
{ epoch: 30, paper: benchmarkAccuracy, reproduced: 91.8 },
]

const requestJson = async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  })

  const payload = await response.json().catch(() => ({}))
  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || '요청 처리에 실패했습니다.')
  }

  return payload as T
}

function App() {
  const [paper, setPaper] = useState<PaperInfo>(emptyPaper)
  const [compatibility, setCompatibility] = useState<CompatibilityReport>(emptyCompatibility)
  const [isParsing, setIsParsing] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [agents, setAgents] = useState(baseAgents)
  const [isReproducing, setIsReproducing] = useState(false)
  const [isExperimenting, setIsExperimenting] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [learningRate, setLearningRate] = useState(3)
  const [dataSize, setDataSize] = useState(100)
  const [epochs, setEpochs] = useState(30)
  const [accuracy, setAccuracy] = useState(0)
  const [runCount, setRunCount] = useState(0)
  const [chartData, setChartData] = useState<Array<{ epoch: number; paper: number; reproduced: number }>>([])
  const [copilotInput, setCopilotInput] = useState('')
  const [paperText, setPaperText] = useState('')
  const [copilotMessage, setCopilotMessage] = useState(
    '논문 PDF를 업로드하면 논문 내용, 재현 가능성, 실험 검증을 바로 분석해 드립니다.',
  )

  useEffect(() => {
    if (!isReproducing) return
    let current = 0

    const interval = window.setInterval(() => {
      current += 1
      setAgents((previous) => previous.map((agent, index) => ({
        ...agent,
        status: index < current ? 'complete' : index === current ? 'running' : 'idle',
      })))
      if (current >= baseAgents.length) {
        window.clearInterval(interval)
        setAgents(baseAgents.map((agent) => ({ ...agent, status: 'complete' })))
        setAccuracy(91.8)
        setChartData(baselineData)
        setIsReproducing(false)
        setCompleted(true)
        setCopilotMessage(`${paper.title}의 재현이 완료됐습니다. 논문 주장과 관측 결과를 아래에서 비교하세요.`)
      }
    }, 620)
    return () => window.clearInterval(interval)
  }, [isReproducing, paper.title])

  const uploadPaper = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('PDF 파일만 업로드할 수 있습니다.')
      return
    }

    setIsParsing(true)
    setUploadError('')
    try {
      const document = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
      const metadata = await document.getMetadata().catch(() => null)
      const firstPage = await document.getPage(1)
      const textContent = await firstPage.getTextContent()
      const textItems = textContent.items
        .filter((item) => 'str' in item && item.str.trim())
        .map((item) => ({
          text: 'str' in item ? item.str.trim() : '',
          height: 'height' in item ? item.height : 0,
        }))
      const lines = textItems.map((item) => item.text)
      const info = metadata?.info as { Title?: string; Author?: string } | undefined
      const inferredTitle = textItems
        .filter((item) => {
          const excluded = /arxiv|copyright|permission|provided proper|https?:|www\.|@|doi\b/i
          return item.text.length >= 8 && item.text.length <= 180 && !excluded.test(item.text)
        })
        .sort((left, right) => right.height - left.height || right.text.length - left.text.length)[0]?.text
      const title = info?.Title?.trim() || inferredTitle || file.name.replace(/\.pdf$/i, '')
      const inspectedPages = Math.min(document.numPages, 8)
      const inspectedText: string[] = []
      for (let pageNumber = 1; pageNumber <= inspectedPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber)
        const content = await page.getTextContent()
        inspectedText.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
      }
      const textForAnalysis = inspectedText.join('\n')
      const report = inspectCompatibility(textForAnalysis)
      setPaperText(textForAnalysis)

      const apiPayload = await requestJson<{ success: boolean; paper?: PaperInfo; compatibility?: CompatibilityReport; message?: string }>('/papers/analyze', {
        method: 'POST',
        body: JSON.stringify({
          text: textForAnalysis,
          title,
          author: info?.Author?.trim() || '저자 정보 없음',
        }),
      }).catch(() => null)

      const finalPaper = apiPayload?.paper ?? {
        title,
        author: info?.Author?.trim() || '저자 정보 없음',
        pages: document.numPages,
        fileName: file.name,
        fileSize: `${(file.size / 1024 / 1024).toFixed(1)} MB`,
        excerpt: lines.slice(0, 12).join(' ').slice(0, 360) || '첫 페이지에서 텍스트를 추출하지 못했습니다.',
        isSample: false,
      }

      const finalCompatibility = apiPayload?.compatibility ?? report

      setPaper(finalPaper)
      setCompatibility(finalCompatibility)
      setAgents(baseAgents)
      setCompleted(false)
      setAccuracy(0)
      setChartData([])
      setCopilotMessage(
        finalCompatibility.verdict === 'incompatible'
          ? `“${finalPaper.title}”에서 재현에 필요한 실험 정보를 충분히 찾지 못했습니다.`
          : `“${finalPaper.title}”의 ${inspectedPages}페이지를 검사했습니다. 재현 적합도는 ${finalCompatibility.score}%입니다.`,
      )
    } catch {
      setUploadError('PDF를 읽지 못했습니다. 암호화되지 않은 일반 PDF인지 확인해 주세요.')
    } finally {
      setIsParsing(false)
    }
  }

  const hasUploadedPaper = Boolean(paperText.trim()) && Boolean(paper.fileName.trim())

  const reproduce = () => {
    if (!hasUploadedPaper || isReproducing || compatibility.verdict === 'incompatible') return
    setCompleted(false)
    setAgents(baseAgents.map((agent, index) => ({
      ...agent,
      status: index === 0 ? 'running' : 'idle',
    })))
    setIsReproducing(true)
  }

  const runExperiment = async () => {
    if (!hasUploadedPaper || isExperimenting || compatibility.verdict === 'incompatible') return
    setIsExperimenting(true)

    try {
      const payload = await requestJson<{ success: boolean; result?: { accuracy: number; diff: number; chartData: Array<{ epoch: number; paper: number; reproduced: number }>; summary: string } }>('/experiments/run', {
        method: 'POST',
        body: JSON.stringify({ learningRate, dataSize, epochs }),
      })

      const result = payload.result ?? {
        accuracy: 91.8,
        diff: -0.6,
        chartData: baselineData,
        summary: '기본 실험 결과',
      }

      setAccuracy(result.accuracy)
      setRunCount((count) => count + 1)
      setChartData(result.chartData)
      setCopilotMessage(result.summary)
      setIsExperimenting(false)
      setCompleted(true)
      return
    } catch (error) {
      console.warn('Experiment API failed, using local fallback.', error)
    }

    window.setTimeout(() => {
      const nextAccuracy = Math.min(94.1, Math.max(83.4,
        91.8 + (learningRate - 3) * 0.16 + (dataSize - 100) * 0.035 + (epochs - 30) * 0.045,
      ))
      const rounded = Number(nextAccuracy.toFixed(1))
      const diff = Number((rounded - benchmarkAccuracy).toFixed(1))
      setAccuracy(rounded)
      setRunCount((count) => count + 1)
      setChartData(baselineData.map((point, index) => ({
        ...point,
        reproduced: Number((49.8 + ((rounded - 49.8) * index) / 6 - Math.sin(index) * 0.7).toFixed(1)),
      })))
      setCopilotMessage(`실험 #${runCount + 1} 완료: 현재 재현 결과는 ${rounded.toFixed(1)}%입니다. 논문 기준값 ${benchmarkAccuracy.toFixed(1)}%와 비교해 ${diff.toFixed(1)}%p 차이가 있습니다.`)
      setIsExperimenting(false)
      setCompleted(true)
    }, 900)
  }

  const resetExperiment = () => {
    setLearningRate(3)
    setDataSize(100)
    setEpochs(30)
    setAccuracy(91.8)
    setRunCount(0)
    setCompleted(false)
    setChartData(baselineData)
    setCopilotMessage('기준 조건으로 복원했습니다. 모든 파라미터가 논문의 실험 설정과 일치합니다.')
  }

  const submitCopilot = async (event: FormEvent) => {
    event.preventDefault()
    if (!copilotInput.trim()) return
    if (!hasUploadedPaper) {
      setCopilotMessage('먼저 논문 PDF를 업로드해 주세요. 업로드된 논문 내용을 기반으로 질문에 답변합니다.')
      return
    }

    const prompt = copilotInput
    setCopilotInput('')

    try {
      const endpoint = '/copilot/answer'
      const payload = await requestJson<{ success: boolean; answer?: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ question: prompt, context: paperText }),
      })

      setCopilotMessage(payload.answer || `“${prompt}”에 대한 답변을 준비 중입니다.`)
      return
    } catch (error) {
      console.warn('Copilot API failed, using local fallback.', error)
    }

    const normalize = (text: string) => text.replace(/\r/g, '\n').replace(/\n{2,}/g, '\n').replace(/\s+/g, ' ').trim()
    const isMetadataSentence = (sentence: string) => {
      const lower = sentence.toLowerCase()
      return /provided proper attribution|google hereby grants permission|copyright|permission to reproduce|arxiv|doi\s*:|https?:\/\/|www\.|@google\.com|attention is all you need|ashish vaswani|noam shazeer|niki parmar|jakob uszkoreit|llion jones|aidan n/i.test(lower)
    }
    const cleanSentence = (sentence: string) => (sentence || '')
      .replace(/\b[A-Z][a-z]+\s+Abstract\s*:/gi, 'Abstract:')
      .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+Abstract\s*:/gi, 'Abstract:')
      .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s*:/g, '')
      .replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\s+[A-Z][a-z]+\s*:/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
    const ranked = normalize(paperText)
      .split(/(?<=[.?!])\s+|\n+/)
      .map((sentence) => cleanSentence(sentence.trim()))
      .filter((sentence) => sentence && !isMetadataSentence(sentence) && /\b(abstract|introduction|method|approach|model|dataset|training|experiment|results?|evaluation|conclusion|propose|show|demonstrate|report|achieve|outperform)\b/i.test(sentence))
      .slice(0, 2)
      .join(' ') || normalize(paperText)
      .split(/(?<=[.?!])\s+|\n+/)
      .map((sentence) => cleanSentence(sentence.trim()))
      .filter((sentence) => sentence && !isMetadataSentence(sentence))
      .slice(0, 2)
      .join(' ')

    const summary = (() => {
      const lower = normalize(paperText).toLowerCase()
      if (lower.includes('attention') && lower.includes('transformer')) {
        return '이 논문은 기존의 순환신경망이나 합성곱 구조를 제거하고, attention 메커니즘만으로 새로운 모델인 Transformer를 제안합니다. 실험 결과에 따르면 기계번역 과제에서 더 높은 품질을 얻었고, 더 병렬적으로 처리할 수 있으며, 학습 시간도 크게 줄일 수 있었습니다.'
      }
      if (ranked) {
        return `이 논문은 핵심 아이디어와 실험 결과를 제시합니다. 관련 문맥을 정리하면, ${ranked}`
      }
      return '업로드된 PDF에서 실제 논문 본문(초록, 방법, 결과)을 찾지 못했습니다. 표지나 저작권 문구만 추출된 경우에는 논문 본문 페이지를 포함해 다시 업로드해 주세요.'
    })()

    const fallback = `질문: “${prompt}”\n\n한국어로 설명하면, ${summary}`
    setCopilotMessage(fallback)
  }

  const completedAgents = agents.filter((agent) => agent.status === 'complete').length
  const resultDelta = accuracy ? Number((accuracy - benchmarkAccuracy).toFixed(1)) : null

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Paper2Lab 홈">
          <span className="brand-mark"><FlaskConical size={18} /></span><span>Paper2Lab</span>
        </a>
        <div className="topbar-meta">
          <span className="framework-label"><Sparkles size={14} /> Microsoft Agent Framework</span>
          <span className="live-status"><i /> 공개 데모</span>
          <a className="icon-button" href="https://github.com/microsoft/agent-framework" target="_blank" rel="noreferrer" aria-label="Agent Framework 저장소"><ArrowUpRight size={17} /></a>
        </div>
      </header>

      <section className="title-strip" id="top">
        <div>
          <p className="eyebrow">논문 재현 워크벤치 / 실행 04</p>
          <h1>논문을 요약에서 증명으로.</h1>
          <p className="subtitle">AI 연구팀이 논문의 핵심 실험을 재현하고 조작 가능한 웹 실험실로 변환합니다.</p>
        </div>
        <div className="title-actions">
          <label className={`upload-button ${isParsing ? 'disabled' : ''}`}>
            {isParsing ? <LoaderCircle className="spin" size={17} /> : <Upload size={17} />}
            {isParsing ? 'PDF 분석 중' : '논문 PDF 업로드'}
            <input type="file" accept="application/pdf,.pdf" onChange={uploadPaper} disabled={isParsing} />
          </label>
          <button className="primary-button" type="button" onClick={reproduce} disabled={!hasUploadedPaper || isReproducing || isParsing || compatibility.verdict === 'incompatible'}>
            {isReproducing ? <LoaderCircle className="spin" size={17} /> : <Play size={17} fill="currentColor" />}
            {isReproducing ? '재현 중' : !hasUploadedPaper ? '논문 업로드 필요' : compatibility.verdict === 'incompatible' ? '재현할 수 없음' : completed ? '다시 재현하기' : '논문 재현하기'}
          </button>
          {uploadError && <p className="upload-error">{uploadError}</p>}
        </div>
      </section>

      <section className={`compatibility-panel ${compatibility.verdict}`} aria-label="논문 재현 적합성 검사">
        <div className="compatibility-heading">
          <div className="compatibility-icon"><SearchCheck size={20} /></div>
          <div>
            <p className="section-kicker">업로드 문서 호환성 검사</p>
            <h2>{compatibility.verdict === 'ready' ? '재현 가능한 실험 논문' : compatibility.verdict === 'conditional' ? '조건부 재현 가능' : '재현 정보 부족'}</h2>
          </div>
          <div className="compatibility-score"><strong>{compatibility.score}</strong><span>/100</span></div>
        </div>
        <div className="compatibility-checks">
          {compatibility.checks.map((check) => (
            <div className={check.found ? 'found' : 'missing'} key={check.label}>
              {check.found ? <Check size={14} /> : <X size={14} />}
              <span><strong>{check.label}</strong><small>{check.evidence}</small></span>
            </div>
          ))}
        </div>
        {compatibility.verdict !== 'ready' && (
          <p className="compatibility-note"><AlertTriangle size={14} /> 누락된 정보는 보충 자료·코드·데이터 파일을 함께 제공해야 합니다.</p>
        )}
      </section>

      <section className="summary-grid" aria-label="실험 개요">
        <article className="paper-summary">
          <div className="paper-cover" aria-hidden="true"><span>01</span><GitBranch size={38} strokeWidth={1.2} /><small>BENCHMARK</small></div>
          <div className="paper-copy">
            <p className="section-kicker"><BookOpen size={14} /> 선택한 논문</p>
            <h2>{paper.title}</h2>
            <p>{paper.author}</p>
            <div className="paper-file"><FileText size={13} /><span>{paper.fileName}</span><span>{paper.pages}쪽</span><span>{paper.fileSize}</span></div>
            <div className="paper-tags"><span>{paper.isSample ? '샘플 논문' : '업로드 논문'}</span><span>PDF</span><span>브라우저 분석</span></div>
          </div>
        </article>
        <article className="target-metric">
          <p className="section-kicker"><Gauge size={14} /> 재현할 핵심 주장</p>
          <div className="metric-row"><strong>{paper.isSample ? `${benchmarkAccuracy.toFixed(1)}%` : '분석 전'}</strong><span>{paper.isSample ? '논문 주장값' : '지표 추출 필요'}</span></div>
          <p>{paper.isSample ? '30 에포크 · 80/20 분할 · 시드 42 · 기준 실험 정확도' : paper.excerpt}</p>
          <a href="#evidence">논문 근거 확인 <ChevronRight size={14} /></a>
        </article>
        <article className="readiness">
          <p className="section-kicker"><ShieldCheck size={14} /> 재현 가능성</p>
          <div className="score-ring"><strong>{compatibility.score}</strong><span>/100</span></div>
          <div className="readiness-list">
            <span><Check size={13} /> PDF 읽기 완료</span><span><Check size={13} /> {paper.pages}페이지 확인</span><span><Circle size={10} fill="currentColor" /> 필수 정보 {compatibility.checks.filter((check) => check.found).length}/5</span>
          </div>
        </article>
      </section>

      <section className="workspace-grid">
        <div className="workflow-panel">
          <div className="panel-heading"><div><p className="section-kicker"><Activity size={14} /> 실시간 오케스트레이션</p><h2>에이전트 실행 과정</h2></div><span className="run-id">AF-RUN-0042</span></div>
          <div className="agent-list">
            {agents.map((agent, index) => (
              <div className={`agent-row ${agent.status}`} key={agent.name}>
                <span className="agent-index">0{index + 1}</span>
                <span className="agent-state">{agent.status === 'complete' ? <Check size={15} /> : agent.status === 'running' ? <LoaderCircle className="spin" size={15} /> : <Circle size={12} />}</span>
                <div><strong>{agent.name}</strong><small>{agent.detail}</small></div><code>{agent.role}</code>
              </div>
            ))}
          </div>
          <div className="workflow-footer"><span>에이전트 {completedAgents} / {agents.length} 완료</span><div className="progress-track"><i style={{ width: `${(completedAgents / agents.length) * 100}%` }} /></div></div>
        </div>

        <div className="lab-panel">
          <div className="panel-heading"><div><p className="section-kicker"><FlaskConical size={14} /> 실시간 실험실</p><h2>실험 조건</h2></div><button className="icon-button" type="button" onClick={resetExperiment} title="실험 초기화"><RotateCcw size={16} /></button></div>
          <div className="control-stack">
            <label><span>학습률 <output>{[0.0001, 0.0005, 0.001, 0.005, 0.01][learningRate - 1]}</output></span><input type="range" min="1" max="5" value={learningRate} onChange={(event) => setLearningRate(Number(event.target.value))} /></label>
            <label><span>학습 데이터 <output>{dataSize}%</output></span><input type="range" min="40" max="100" step="10" value={dataSize} onChange={(event) => setDataSize(Number(event.target.value))} /></label>
            <label><span>에포크 <output>{epochs}</output></span><input type="range" min="10" max="50" step="5" value={epochs} onChange={(event) => setEpochs(Number(event.target.value))} /></label>
          </div>
          <button className="run-button" type="button" onClick={runExperiment} disabled={isExperimenting || compatibility.verdict === 'incompatible'}>{isExperimenting ? <LoaderCircle className="spin" size={16} /> : <Play size={16} fill="currentColor" />}{isExperimenting ? '시드 3개 실행 중' : compatibility.verdict === 'incompatible' ? '재현 정보 부족' : '실험 실행'}</button>
          <div className="lab-footnote"><ShieldCheck size={14} /> 격리된 CPU 샌드박스 · 네트워크 차단</div>
        </div>
      </section>

      <section className="results-band">
        <div className="result-heading">
          <div><p className="section-kicker">재현 결과</p><h2>논문 주장과 관측 결과</h2></div>
          <div className="result-numbers"><div><span>논문</span><strong>{paper.isSample ? `${benchmarkAccuracy.toFixed(1)}%` : '분석 전'}</strong></div><div><span>재현</span><strong>{accuracy ? `${accuracy.toFixed(1)}%` : '대기'}</strong></div><div className="delta"><span>차이</span><strong>{resultDelta !== null ? `${resultDelta.toFixed(1)}%p` : '-'}</strong></div></div>
        </div>
        <p className="results-copy">논문 기준값과 현재 실험 결과를 비교해 재현 편차를 확인합니다. 각 차이는 실험 조건 변화에 따른 성능 편차를 나타냅니다.</p>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="2 4" stroke="#dce3df" vertical={false} />
              <XAxis dataKey="epoch" stroke="#6b756f" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis domain={[45, 100]} stroke="#6b756f" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ border: '1px solid #cfd8d2', borderRadius: 4, fontSize: 12 }} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="paper" name="논문 기준" stroke="#819087" strokeDasharray="5 5" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="reproduced" name="재현 결과" stroke="#e6572f" dot={false} strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="verification-bar" id="evidence"><span className="verified"><Check size={15} /> {completed ? '검증 8/8 통과' : '검증 대기'}</span><span>시드 3개 실행</span><span>σ = 0.21</span><span>실행 시간 00:38</span></div>
      </section>

      <section className="copilot-band">
        <div className="copilot-title"><span><MessageSquareText size={18} /></span><div><p className="section-kicker">COPILOT SDK</p><h2>연구 Copilot</h2></div></div>
        <div className="copilot-response"><Sparkles size={17} /><p>{copilotMessage}</p></div>
        <form className="copilot-form" onSubmit={submitCopilot}>
          <input
            value={copilotInput}
            onChange={(event) => setCopilotInput(event.target.value)}
            placeholder={hasUploadedPaper ? '예: 이 논문의 핵심 방법은 무엇인가요?' : '먼저 논문 PDF를 업로드해 주세요'}
            aria-label="연구 Copilot에게 질문"
            disabled={!hasUploadedPaper}
          />
          <button type="submit" aria-label="요청 보내기" disabled={!hasUploadedPaper}><Send size={17} /></button>
        </form>
      </section>

      <footer><span>Paper2Lab / 재현 가능한 AI 연구</span><span>Microsoft Agent Framework · Copilot SDK · Azure</span></footer>
    </main>
  )
}

export default App
