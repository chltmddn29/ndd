import { Router } from 'express'

const router = Router()

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    message: 'Paper2Lab backend is running.',
    timestamp: new Date().toISOString(),
  })
})

export default router
