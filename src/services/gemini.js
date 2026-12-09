import {
  BATCH_CONCURRENCY,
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
const REQUEST_TIMEOUT_MS = 45000
const NETWORK_RETRY_DELAY_MS = 700
const IMAGE_COMPRESS_THRESHOLD_BYTES = 500 * 1024
const IMAGE_MAX_DIMENSION = 1600

let stickyWorkingModel = null
let cachedDiscoveredModels = null

export class ApiKeyError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ApiKeyError'
  }
}

function sanitizeApiKey(key) {
  return String(key || '').replace(/\s+/g, '')
}

export function resetModelCache() {
  stickyWorkingModel = null
  cachedDiscoveredModels = null
}

export function getStoredApiKey() {
  try {
    return sanitizeApiKey(window.localStorage.getItem(API_KEY_STORAGE_KEY))
  } catch {
    return ''
  }
}

export function getEnvFallbackApiKey() {
  const raw =
    typeof import.meta.env !== 'undefined'
      ? sanitizeApiKey(import.meta.env.VITE_GEMINI_API_KEY)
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
  resetModelCache()
  const cleaned = sanitizeApiKey(apiKey)
  try {
    if (cleaned) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, cleaned)
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
  return cleaned
}

export function clearStoredApiKey() {
  resetModelCache()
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

function readBlobAsBase64(blob, mimeType) {
  return new Promise((resolve, reject) => {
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
        mimeType,
      })
    }
    reader.onerror = () => {
      reject(new Error('Could not read the uploaded file. Please try again.'))
    }
    reader.readAsDataURL(blob)
  })
}

async function compressImageForUpload(file) {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        let { width, height } = img
        if (width > IMAGE_MAX_DIMENSION || height > IMAGE_MAX_DIMENSION) {
          const scale = Math.min(
            IMAGE_MAX_DIMENSION / width,
            IMAGE_MAX_DIMENSION / height,
          )
          width = Math.round(width * scale)
          height = Math.round(height * scale)
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          URL.revokeObjectURL(objectUrl)
          resolve(null)
          return
        }

        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)

        canvas.toBlob(
          (compressedBlob) => {
            URL.revokeObjectURL(objectUrl)
            if (compressedBlob && compressedBlob.size < file.size) {
              resolve({ blob: compressedBlob, mimeType: 'image/jpeg' })
            } else {
              resolve(null)
            }
          },
          'image/jpeg',
          0.85,
        )
      } catch {
        URL.revokeObjectURL(objectUrl)
        resolve(null)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(null)
    }

    img.src = objectUrl
  })
}

export async function fileToBase64(file) {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ValidationError(
      'Uploaded file is too large (max 8 MB). Please use a smaller PNG, JPG, or PDF.',
    )
  }

  const mimeType = resolveMimeType(file)
  const isImage = mimeType === 'image/png' || mimeType === 'image/jpeg'

  if (isImage && file.size > IMAGE_COMPRESS_THRESHOLD_BYTES) {
    const compressed = await compressImageForUpload(file)
    if (compressed) {
      return readBlobAsBase64(compressed.blob, compressed.mimeType)
    }
  }

  return readBlobAsBase64(file, mimeType)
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

async function fetchWithTimeoutAndRetry(
  url,
  options,
  { timeoutMs = REQUEST_TIMEOUT_MS, sleepFn = sleep } = {},
) {
  const maxAttempts = 2

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null

    try {
      const response = await fetch(url, {
        ...options,
        ...(controller ? { signal: controller.signal } : {}),
      })
      if (timer) clearTimeout(timer)
      return response
    } catch (err) {
      if (timer) clearTimeout(timer)
      const isLast = attempt === maxAttempts - 1
      if (!isLast) {
        await sleepFn(NETWORK_RETRY_DELAY_MS)
        continue
      }
      if (err?.name === 'AbortError') {
        throw new Error(
          'Request timed out while waiting for Gemini API. Please check your connection and try again.',
        )
      }
      throw new Error(
        'Network error: Unable to reach the Gemini API. Please check your internet connection, VPN/ad-blocker, or firewall and try again.',
      )
    }
  }

  throw new Error('Network error: Request failed.')
}

function getOrderedModels(baseModels) {
  if (!stickyWorkingModel) {
    return baseModels
  }
  return [
    stickyWorkingModel,
    ...baseModels.filter((m) => m !== stickyWorkingModel),
  ]
}

const EXCLUDED_DISCOVERY_KEYWORDS = [
  'embedding',
  'imagen',
  'tts',
  'audio',
  'robotics',
  'computer-use',
  'veo',
  'lyria',
  'aqa',
]

async function discoverFallbackModels(apiKey, excludedModels, sleepFn) {
  if (Array.isArray(cachedDiscoveredModels)) {
    const excluded = new Set(excludedModels)
    return cachedDiscoveredModels.filter((m) => !excluded.has(m))
  }

  try {
    const url = `${GEMINI_REST_BASE}?key=${encodeURIComponent(apiKey)}`
    const response = await fetchWithTimeoutAndRetry(
      url,
      { method: 'GET' },
      { timeoutMs: 12000, sleepFn },
    )
    if (!response.ok) return []
    const data = await response.json()
    const list = Array.isArray(data?.models) ? data.models : []

    const discovered = list
      .filter(
        (m) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent'),
      )
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(
        (name) =>
          name &&
          name.includes('gemini') &&
          !EXCLUDED_DISCOVERY_KEYWORDS.some((kw) => name.includes(kw)),
      )
      .sort((a, b) => {
        const score = (n) =>
          n.includes('flash-lite')
            ? 0
            : n.includes('flash')
              ? 1
              : n.includes('pro')
                ? 3
                : 2
        return score(a) - score(b)
      })
      .slice(0, 6)

    cachedDiscoveredModels = discovered
    const excluded = new Set(excludedModels)
    return discovered.filter((m) => !excluded.has(m))
  } catch {
    return []
  }
}

function buildBodyWithoutSchema(requestBody) {
  const { responseSchema: _omit, ...restGenConfig } =
    requestBody.generationConfig || {}
  return {
    ...requestBody,
    generationConfig: restGenConfig,
  }
}

async function callGeminiRestWithFallback({
  contents,
  config,
  apiKey,
  models = GEMINI_MODELS,
  retryDelayMs = RETRY_DELAY_MS,
  sleepFn = sleep,
}) {
  const requestBody = formatRestRequestBody({ contents, config })
  const orderedModels = getOrderedModels(models)
  let lastError = null

  const postModel = async (model, bodyPayload) => {
    const url = `${GEMINI_REST_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const response = await fetchWithTimeoutAndRetry(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      },
      { sleepFn },
    )

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }
    return { response, data }
  }

  const tryModels = async (candidateModels) => {
    for (let i = 0; i < candidateModels.length; i += 1) {
      const model = candidateModels[i]
      const hasNext = i < candidateModels.length - 1

      let { response, data } = await postModel(model, requestBody)

      if (
        !response.ok &&
        response.status === 400 &&
        String(data?.error?.message || '')
          .toLowerCase()
          .includes('schema') &&
        requestBody.generationConfig?.responseSchema
      ) {
        ;({ response, data } = await postModel(
          model,
          buildBodyWithoutSchema(requestBody),
        ))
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
          if (hasNext) continue
          return null
        }

        stickyWorkingModel = model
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

      if (stickyWorkingModel === model) {
        stickyWorkingModel = null
      }

      if (hasNext) {
        if ((status === 503 || status === 429) && retryDelayMs > 0) {
          await sleepFn(retryDelayMs)
        }
        continue
      }
    }
    return null
  }

  const primaryResult = await tryModels(orderedModels)
  if (primaryResult !== null) {
    return primaryResult
  }

  // Always check live models on this API key if all primary models failed (handles 404, 503, etc.)
  if (models === GEMINI_MODELS) {
    const discovered = await discoverFallbackModels(
      apiKey,
      orderedModels,
      sleepFn,
    )
    if (discovered.length > 0) {
      const discoveredResult = await tryModels(discovered)
      if (discoveredResult !== null) {
        return discoveredResult
      }
    }
  }

  // Final brief cooldown retry if all models hit temporary 503 high demand
  if (lastError?.status === 503 && retryDelayMs > 0) {
    await sleepFn(1500)
    const cooldownResult = await tryModels([orderedModels[0]])
    if (cooldownResult !== null) {
      return cooldownResult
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
  const trimmedKey = sanitizeApiKey(apiKey || getEffectiveApiKey())
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  resolveLanguageSelection(language, customLanguage)

  let extractPayload
  if (inputMode === 'upload') {
    if (!uploadedFile) {
      throw new ValidationError('Please upload a PNG, JPG, or PDF sheet first.')
    }
    onProgress?.('Preparing file...')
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

  // Step 2: Generate code in batches of 5 with 2-way concurrency
  const total = questions.length
  const batches = []
  for (let start = 0; start < total; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE, total)
    batches.push({
      batchIndex: batches.length,
      questionsBatch: questions.slice(start, end).map((question, offset) => ({
        number: start + offset + 1,
        question,
      })),
    })
  }

  const completedBatches = new Array(batches.length)
  let nextBatchCursor = 0
  let nextEmitCursor = 0
  let completedQuestions = 0

  onProgress?.(`Generating code: 0 / ${total}...`)

  const runWorker = async () => {
    while (nextBatchCursor < batches.length) {
      const current = batches[nextBatchCursor]
      nextBatchCursor += 1

      const batchRequest = buildBatchCodeRequest({
        language,
        customLanguage,
        referenceBook,
        questionsBatch: current.questionsBatch,
      })

      const rawBatchText = await callGeminiRestWithFallback({
        ...batchRequest,
        apiKey: trimmedKey,
      })
      const parsedBatch = parsePracticalResponse(
        rawBatchText,
        current.questionsBatch,
      )

      completedBatches[current.batchIndex] = parsedBatch
      completedQuestions += parsedBatch.length
      onProgress?.(
        `Generating code: ${Math.min(completedQuestions, total)} / ${total}...`,
      )

      // Emit contiguous completed batches in exact practical order
      while (
        nextEmitCursor < batches.length &&
        completedBatches[nextEmitCursor]
      ) {
        onBatchComplete?.(completedBatches[nextEmitCursor])
        nextEmitCursor += 1
      }
    }
  }

  const workerCount = Math.min(BATCH_CONCURRENCY, batches.length)
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

  return completedBatches.flat()
}

export async function regenerateSinglePractical({
  language,
  customLanguage,
  referenceBook,
  number,
  question,
  apiKey,
}) {
  const trimmedKey = sanitizeApiKey(apiKey || getEffectiveApiKey())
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
