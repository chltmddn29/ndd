import { Router } from 'express'
import { runExperiment } from '../services/experimentService.js'

const router = Router()

router.post('/run', (req, res) => {
  const { learningRate, dataSize, epochs } = req.body || {}

  const parsedLearningRate = Number(learningRate)
  const parsedDataSize = Number(dataSize)
  const parsedEpochs = Number(epochs)

  if ([parsedLearningRate, parsedDataSize, parsedEpochs].some((value) => Number.isNaN(value))) {
    return res.status(400).json({
      success: false,
      message: '실험 파라미터 값이 올바르지 않습니다.',
    })
  }

  const result = runExperiment({
    learningRate: parsedLearningRate,
    dataSize: parsedDataSize,
    epochs: parsedEpochs,
  })

  return res.json({
    success: true,
    result,
  })
})

export default router
