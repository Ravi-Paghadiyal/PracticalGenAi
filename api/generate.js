import { GoogleGenAI } from '@google/genai'
import {
  buildBatchCodeRequest,
  buildExtractQuestionsRequest,
  EXTRACTION_GEMINI_MODELS,
  generateWithModelFallback,
  getErrorStatus,
  isInvalidApiKeyError,
  parseExtractedQuestions,
  parsePracticalResponse,
  ValidationError,
} from '../src/shared/practicalPrompt.js'

function getHeaderApiKey(headers) {
  if (!headers) return ''
  const raw = headers['x-gemini-api-key']
  if (Array.isArray(raw)) {
    return String(raw[0] || '').trim()
  }
  return typeof raw === 'string' ? raw.trim() : ''
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const headerKey = getHeaderApiKey(req.headers)
  const envKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim()
  const apiKey = headerKey || envKey

  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return res.status(401).json({
      code: 'MISSING_API_KEY',
      error: 'Please enter your Gemini API Key first.',
    })
  }

  let body = req.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' })
    }
  }

  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'Missing request payload.' })
  }

  const action = body.action
  if (action !== 'extract' && action !== 'generate_batch') {
    return res.status(400).json({ error: 'Unsupported action.' })
  }

  try {
    const ai = new GoogleGenAI({ apiKey })

    if (action === 'extract') {
      const resolvedInputMode =
        body.inputMode || (body.fileData ? 'upload' : 'paste')
      const resolvedText = body.questionsText ?? body.text ?? ''
      const { contents, config } = buildExtractQuestionsRequest({
        inputMode: resolvedInputMode,
        questionsText: resolvedText,
        fileData: resolvedInputMode === 'upload' ? body.fileData : null,
      })
      const response = await generateWithModelFallback({
        ai,
        contents,
        config,
        models: EXTRACTION_GEMINI_MODELS,
      })
      const { detectedLanguage, referenceContext, questions } =
        parseExtractedQuestions(response.text)
      return res
        .status(200)
        .json({ detectedLanguage, referenceContext, questions })
    }

    const { contents, config } = buildBatchCodeRequest({
      language: body.language,
      customLanguage: body.customLanguage,
      referenceBook: body.referenceBook,
      referenceContext: body.referenceContext,
      questionsBatch: body.questionsBatch,
    })
    const response = await generateWithModelFallback({
      ai,
      contents,
      config,
    })
    const practicals = parsePracticalResponse(
      response.text,
      body.questionsBatch,
    )
    return res.status(200).json({ practicals })
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message })
    }
    if (isInvalidApiKeyError(err)) {
      return res.status(401).json({
        code: 'INVALID_API_KEY',
        error:
          'Your Gemini API key appears invalid or expired. Please open Settings and replace it.',
      })
    }
    const status = getErrorStatus(err)
    const httpStatus =
      typeof status === 'number' && status >= 400 && status <= 599 ? status : 500
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Gemini request failed. Please verify your API key and try again.'
    return res.status(httpStatus).json({
      error: message,
      status: httpStatus,
    })
  }
}
