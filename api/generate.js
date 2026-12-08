import { GoogleGenAI } from '@google/genai'
import {
  buildGenerateRequest,
  GEMINI_MODEL,
  parsePracticalResponse,
  ValidationError,
} from '../src/shared/practicalPrompt.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim()

  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return res.status(500).json({
      error:
        'Server Gemini API key is not configured. Add GEMINI_API_KEY in your Vercel Project Environment Variables.',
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

  try {
    const { contents, config } = buildGenerateRequest({
      language: body.language,
      customLanguage: body.customLanguage,
      inputMode: body.inputMode,
      questionsText: body.questionsText,
      fileData: body.fileData,
    })

    const ai = new GoogleGenAI({ apiKey })
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config,
    })

    const practicals = parsePracticalResponse(response.text)
    return res.status(200).json({ practicals })
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message })
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Gemini request failed. Please verify your API key and try again.'
    return res.status(500).json({ error: message })
  }
}
