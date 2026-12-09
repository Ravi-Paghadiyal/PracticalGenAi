import {
  BATCH_SIZE,
  buildBatchCodeRequest,
  buildExtractQuestionsRequest,
  generateWithModelFallback,
  isInvalidApiKeyError,
  isSingleShortQuestion,
  MAX_UPLOAD_BYTES,
  normalizeSingleQuestionText,
  parseExtractedQuestions,
  parsePracticalResponse,
  resolveLanguageSelection,
  ValidationError,
} from '../shared/practicalPrompt.js'

export const API_KEY_STORAGE_KEY = 'practicalgen_gemini_api_key'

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

async function runLocallyInDev(action, payload, userApiKey) {
  const envKey =
    typeof import.meta.env !== 'undefined'
      ? import.meta.env.VITE_GEMINI_API_KEY
      : ''
  const apiKey = (userApiKey || envKey || '').trim()

  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  const { GoogleGenAI } = await import('@google/genai')
  const ai = new GoogleGenAI({ apiKey })

  try {
    if (action === 'extract') {
      const { contents, config } = buildExtractQuestionsRequest(payload)
      const response = await generateWithModelFallback({
        ai,
        contents,
        config,
      })
      return { questions: parseExtractedQuestions(response.text) }
    }

    const { contents, config } = buildBatchCodeRequest(payload)
    const response = await generateWithModelFallback({
      ai,
      contents,
      config,
    })
    return {
      practicals: parsePracticalResponse(response.text, payload.questionsBatch),
    }
  } catch (err) {
    if (isInvalidApiKeyError(err)) {
      throw new ApiKeyError(
        'Your Gemini API key appears invalid or expired. Please open Settings and replace it.',
      )
    }
    throw err
  }
}

async function postGenerateApi(action, payload, apiKey) {
  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-gemini-api-key': apiKey,
    },
    body: JSON.stringify({ action, ...payload }),
  })

  if (
    typeof import.meta.env !== 'undefined' &&
    import.meta.env.DEV &&
    response.status === 404
  ) {
    return runLocallyInDev(action, payload, apiKey)
  }

  if (response.status === 413) {
    throw new Error(
      'Uploaded file exceeds the server payload limit. Please use a file under 3 MB.',
    )
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    throw new Error(
      `Unexpected server response (${response.status}). Please try again.`,
    )
  }

  if (!response.ok) {
    if (
      response.status === 401 ||
      data?.code === 'INVALID_API_KEY' ||
      data?.code === 'MISSING_API_KEY'
    ) {
      throw new ApiKeyError(
        data?.error ||
          'Your Gemini API key appears invalid or expired. Please open Settings and replace it.',
      )
    }
    const errorText = data?.error || 'Gemini request failed. Please try again.'
    const statusCode = data?.status || response.status
    throw new Error(
      statusCode && !String(errorText).includes(String(statusCode))
        ? `(${statusCode}) ${errorText}`
        : errorText,
    )
  }

  return data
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
  const trimmedKey = (apiKey || '').trim()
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

  buildExtractQuestionsRequest(extractPayload)

  // Fast single-call mode for short pasted text (1-2 lines, single question)
  if (inputMode === 'paste' && isSingleShortQuestion(questionsText)) {
    const singleQuestion = normalizeSingleQuestionText(questionsText)
    onProgress?.('Generating code: 1 / 1...')

    const batchResult = await postGenerateApi(
      'generate_batch',
      {
        language,
        customLanguage,
        referenceBook,
        questionsBatch: [
          {
            number: 1,
            question: singleQuestion,
          },
        ],
      },
      trimmedKey,
    )

    const batchPracticals = batchResult?.practicals
    if (!Array.isArray(batchPracticals) || batchPracticals.length === 0) {
      throw new Error('Invalid code response received from Gemini.')
    }

    onBatchComplete?.(batchPracticals)
    return batchPracticals
  }

  // Step 1: Extract ALL questions across all pages
  onProgress?.('Extracting questions...')
  const extractResult = await postGenerateApi(
    'extract',
    extractPayload,
    trimmedKey,
  )

  const questions = extractResult?.questions
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error(
      'No practical questions were found. Please check your input and try again.',
    )
  }

  // Step 2: Generate code in batches of 5 questions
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

    const batchResult = await postGenerateApi(
      'generate_batch',
      {
        language,
        customLanguage,
        referenceBook,
        questionsBatch,
      },
      trimmedKey,
    )

    const batchPracticals = batchResult?.practicals
    if (!Array.isArray(batchPracticals) || batchPracticals.length === 0) {
      throw new Error('Invalid code batch received from Gemini.')
    }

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
  const trimmedKey = (apiKey || '').trim()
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

  const batchResult = await postGenerateApi(
    'generate_batch',
    {
      language,
      customLanguage,
      referenceBook,
      questionsBatch: [
        {
          number: practicalNumber,
          question: trimmedQuestion,
        },
      ],
    },
    trimmedKey,
  )

  const regenerated = batchResult?.practicals?.[0]
  if (!regenerated) {
    throw new Error('Failed to regenerate code. Please try again.')
  }

  return regenerated
}
