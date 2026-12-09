import {
  BATCH_SIZE,
  buildBatchCodeRequest,
  buildExtractQuestionsRequest,
  GEMINI_MODELS,
  isInvalidApiKeyError,
  isSingleShortQuestion,
  MAX_UPLOAD_BYTES,
  normalizeSingleQuestionText,
  parseExtractedQuestions,
  parsePracticalResponse,
  resolveLanguageSelection,
  RETRY_DELAY_MS,
  ValidationError,
} from '../shared/practicalPrompt.js'

export const API_KEY_STORAGE_KEY = 'practicalgen_gemini_api_key'
const GEMINI_REST_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models'

export class ApiKeyError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ApiKeyError'
  }
}

export function getStoredApiKey() {
  try {
    return (window.localStorage.getItem(API_KEY_STORAGE_KEY) || '').trim()
  } catch {
    return ''
  }
}

export function getEnvFallbackApiKey() {
  const raw =
    typeof import.meta.env !== 'undefined'
      ? (import.meta.env.VITE_GEMINI_API_KEY || '').trim()
      : ''
  if (!raw || raw === 'your_gemini_api_key_here') {
    return ''
  }
  return raw
}

export function getEffectiveApiKey() {
  return getStoredApiKey() || getEnvFallbackApiKey()
}

export function saveStoredApiKey(apiKey) {
  const trimmed = (apiKey || '').trim()
  try {
    if (trimmed) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, trimmed)
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
  return trimmed
}

export function clearStoredApiKey() {
  try {
    window.localStorage.removeItem(API_KEY_STORAGE_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

function resolveMimeType(file) {
  if (file.type) return file.type
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.pdf')) return 'application/pdf'
  return 'application/octet-stream'
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(
        new ValidationError(
          'Uploaded file is too large (max 3 MB). Please use a smaller PNG, JPG, or PDF.',
        ),
      )
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result !== 'string') {
        reject(new Error('Failed to read the uploaded file.'))
        return
      }
      const commaIndex = result.indexOf(',')
      const base64Data = commaIndex >= 0 ? result.slice(commaIndex + 1) : result
      resolve({
        data: base64Data,
        mimeType: resolveMimeType(file),
      })
    }
    reader.onerror = () => {
      reject(new Error('Could not read the uploaded file. Please try again.'))
    }
    reader.readAsDataURL(file)
  })
}

function formatRestRequestBody({ contents, config }) {
  const parts = Array.isArray(contents) ? contents : [{ text: String(contents) }]

  const body = {
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      responseMimeType: config.responseMimeType,
      responseSchema: config.responseSchema,
      maxOutputTokens: config.maxOutputTokens,
    },
  }

  if (config.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: config.systemInstruction }],
    }
  }

  return body
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function callGeminiRestWithFallback({
  contents,
  config,
  apiKey,
  models = GEMINI_MODELS,
  retryDelayMs = RETRY_DELAY_MS,
  sleepFn = sleep,
}) {
  const requestBody = formatRestRequestBody({ contents, config })
  let lastError = null

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i]
    const hasNext = i < models.length - 1
    const url = `${GEMINI_REST_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`

    let response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      })
    } catch {
      throw new Error(
        'Network error: Unable to reach the Gemini API. Please check your internet connection and try again.',
      )
    }

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }

    if (response.ok) {
      const candidate = data?.candidates?.[0]
      const text =
        candidate?.content?.parts?.map((p) => p?.text || '').join('') || ''

      if (!text.trim()) {
        const finishReason = candidate?.finishReason
        const emptyErr = new Error(
          finishReason && finishReason !== 'STOP'
            ? `Gemini returned an empty response (${finishReason}).`
            : 'Gemini returned an empty response. Please try again.',
        )
        emptyErr.status = response.status
        lastError = emptyErr
        if (hasNext) {
          continue
        }
        throw emptyErr
      }

      return text
    }

    const rawMessage =
      data?.error?.message ||
      `Gemini API request failed with status ${response.status}.`
    const status = response.status
    const err = new Error(
      String(rawMessage).includes(String(status))
        ? rawMessage
        : `(${status}) ${rawMessage}`,
    )
    err.status = status
    lastError = err

    if (isInvalidApiKeyError(err)) {
      throw new ApiKeyError(
        'Your Gemini API key appears invalid or expired. Please open Settings and replace it.',
      )
    }

    if (hasNext) {
      if ((status === 503 || status === 429) && retryDelayMs > 0) {
        await sleepFn(retryDelayMs)
      }
      continue
    }
  }

  if (lastError instanceof Error) {
    if (lastError.status === 429) {
      throw new Error(
        `Gemini quota or rate limit exceeded: ${lastError.message}`,
      )
    }
    throw lastError
  }

  throw new Error('Gemini API request failed. Please try again.')
}

export async function generatePracticalCode({
  language,
  customLanguage,
  referenceBook,
  inputMode,
  questionsText,
  uploadedFile,
  apiKey,
  onProgress,
  onBatchComplete,
}) {
  const trimmedKey = (apiKey || getEffectiveApiKey()).trim()
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  resolveLanguageSelection(language, customLanguage)

  let extractPayload
  if (inputMode === 'upload') {
    if (!uploadedFile) {
      throw new ValidationError('Please upload a PNG, JPG, or PDF sheet first.')
    }
    const fileData = await fileToBase64(uploadedFile)
    extractPayload = {
      inputMode: 'upload',
      fileData,
    }
  } else if (inputMode === 'paste') {
    if (!(questionsText || '').trim()) {
      throw new ValidationError(
        'Please paste at least one practical question first.',
      )
    }
    extractPayload = {
      inputMode: 'paste',
      questionsText,
    }
  } else {
    throw new ValidationError(
      'Invalid input mode. Choose Paste Questions or Upload Sheet.',
    )
  }

  const extractRequest = buildExtractQuestionsRequest(extractPayload)

  // Fast single-call mode for short pasted text (1-2 lines, single question)
  if (inputMode === 'paste' && isSingleShortQuestion(questionsText)) {
    const singleQuestion = normalizeSingleQuestionText(questionsText)
    onProgress?.('Generating code: 1 / 1...')

    const batchQuestion = [{ number: 1, question: singleQuestion }]
    const batchRequest = buildBatchCodeRequest({
      language,
      customLanguage,
      referenceBook,
      questionsBatch: batchQuestion,
    })

    const rawText = await callGeminiRestWithFallback({
      ...batchRequest,
      apiKey: trimmedKey,
    })

    const batchPracticals = parsePracticalResponse(rawText, batchQuestion)
    onBatchComplete?.(batchPracticals)
    return batchPracticals
  }

  // Step 1: Extract ALL questions across all pages
  onProgress?.('Extracting questions...')
  const rawExtractText = await callGeminiRestWithFallback({
    ...extractRequest,
    apiKey: trimmedKey,
  })
  const questions = parseExtractedQuestions(rawExtractText)

  // Step 2: Generate code in batches of 3 questions
  const total = questions.length
  const allPracticals = []

  for (let start = 0; start < total; start += BATCH_SIZE) {
    const batchEnd = Math.min(start + BATCH_SIZE, total)
    onProgress?.(`Generating code: ${batchEnd} / ${total}...`)

    const questionsBatch = questions
      .slice(start, batchEnd)
      .map((question, offset) => ({
        number: start + offset + 1,
        question,
      }))

    const batchRequest = buildBatchCodeRequest({
      language,
      customLanguage,
      referenceBook,
      questionsBatch,
    })

    const rawBatchText = await callGeminiRestWithFallback({
      ...batchRequest,
      apiKey: trimmedKey,
    })
    const batchPracticals = parsePracticalResponse(rawBatchText, questionsBatch)

    allPracticals.push(...batchPracticals)
    onBatchComplete?.(batchPracticals)
  }

  return allPracticals
}

export async function regenerateSinglePractical({
  language,
  customLanguage,
  referenceBook,
  number,
  question,
  apiKey,
}) {
  const trimmedKey = (apiKey || getEffectiveApiKey()).trim()
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  const trimmedQuestion = (question || '').trim()
  if (!trimmedQuestion) {
    throw new ValidationError(
      'Enter a practical question before regenerating code.',
    )
  }

  resolveLanguageSelection(language, customLanguage)

  const practicalNumber =
    typeof number === 'number' && Number.isFinite(number) && number > 0
      ? number
      : 1

  const questionsBatch = [
    {
      number: practicalNumber,
      question: trimmedQuestion,
    },
  ]

  const batchRequest = buildBatchCodeRequest({
    language,
    customLanguage,
    referenceBook,
    questionsBatch,
  })

  const rawText = await callGeminiRestWithFallback({
    ...batchRequest,
    apiKey: trimmedKey,
  })

  const practicals = parsePracticalResponse(rawText, questionsBatch)
  if (!practicals[0]) {
    throw new Error('Failed to regenerate code. Please try again.')
  }

  return practicals[0]
}
