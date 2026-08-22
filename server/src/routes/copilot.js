import { Router } from 'express'
import { answerPaperQuestion, generateExperimentPlan } from '../services/aiService.js'

const router = Router()

router.post('/answer', (req, res) => {
  const { question = '', context = '' } = req.body || {}

  if (!question.trim()) {
    return res.status(400).json({
      success: false,
      message: '질문 내용을 입력해 주세요.',
    })
  }

  const answer = answerPaperQuestion(question, context)
  return res.json({
    success: true,
    answer: answer.answer,
    source: answer.source,
  })
})

router.post('/plan', async (req, res) => {
  const { prompt = '' } = req.body || {}

  if (!prompt.trim()) {
    return res.status(400).json({
      success: false,
      message: '요청 문구를 입력해 주세요.',
    })
  }

  try {
    const suggestion = await generateExperimentPlan(prompt)
    return res.json({
      success: true,
      suggestion,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'AI 계획 생성 중 오류가 발생했습니다.',
    })
  }
})

export default router
