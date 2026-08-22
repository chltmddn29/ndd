import express from 'express'
import cors from 'cors'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import healthRouter from './src/routes/health.js'
import paperRouter from './src/routes/papers.js'
import experimentRouter from './src/routes/experiments.js'
import copilotRouter from './src/routes/copilot.js'

const app = express()
const port = Number(process.env.PORT || 4000)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distDir = path.resolve(__dirname, '../dist')

app.use(cors())
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))

app.use('/api', healthRouter)
app.use('/api/papers', paperRouter)
app.use('/api/experiments', experimentRouter)
app.use('/api/copilot', copilotRouter)

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDir))
}

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(500).json({
    success: false,
    message: '서버 내부 오류가 발생했습니다.',
  })
})

app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next()
  }

  if (req.method === 'GET' && !req.path.includes('.')) {
    return res.sendFile(path.join(distDir, 'index.html'))
  }

  return next()
})

app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({
      success: false,
      message: `엔드포엔드트를 찾을 수 없습니다: ${req.originalUrl}`,
    })
  }

  return res.sendFile(path.join(distDir, 'index.html'))
})

app.listen(port, () => {
  console.log(`Paper2Lab server running on http://localhost:${port}`)
})

export default app
