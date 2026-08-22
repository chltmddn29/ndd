import { Router } from 'express'
import { evaluateCompatibility } from '../services/compatibilityService.js'

const router = Router()

router.post('/analyze', (req, res) => {
  const { text = '', title = '업로드된 논문', author = '저자 정보 없음' } = req.body || {}

  if (!text || !text.trim()) {
    return res.status(400).json({
      success: false,
      message: '분석할 논문 텍스트가 비어 있습니다.',
    })
  }

  const compatibility = evaluateCompatibility(text)

  return res.json({
    success: true,
    paper: {
      title,
      author,
      pages: 12,
      fileName: 'uploaded-paper.pdf',
      fileSize: 'N/A',
      excerpt: text.slice(0, 300),
      isSample: false,
    },
    compatibility,
  })
})

export default router
