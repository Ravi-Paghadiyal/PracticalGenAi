import { stripQuestionNumberPrefix } from '../shared/outputSpace.js'
import {
  BATCH_SIZE,
  buildBatchCodeRequest,
  buildExtractQuestionsRequest,
  EXTRACTION_GEMINI_MODELS,
  EXTRACTION_TIMEOUT_MS,
  GEMINI_MODELS,
  INTER_BATCH_DELAY_MS,
  isInvalidApiKeyError,
  isSingleShortQuestion,
  MAX_RETRY_ROUNDS,
  MAX_UPLOAD_BYTES,
  normalizeSingleQuestionText,
  parseExtractedQuestions,
  parsePracticalResponse,
  RATE_LIMIT_PAUSE_SECONDS,
  REQUEST_TIMEOUT_MS,
  resolveLanguageSelection,
  RETRY_DELAY_MS,
  ValidationError,
} from '../shared/practicalPrompt.js'

export const API_KEY_STORAGE_KEY = 'practicalgen_gemini_api_key'
export const PRACTICALS_STORAGE_KEY = 'practicalgen_saved_practicals'
export const EXTRACTION_STATE_STORAGE_KEY = 'practicalgen_extraction_state'
export const REFERENCE_CONTEXT_STORAGE_KEY = 'practicalgen_reference_context'
export const FORM_STATE_STORAGE_KEY = 'practicalgen_form_state'

const GEMINI_REST_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models'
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

export class RateLimitError extends Error {
  constructor(message) {
    super(message)
    this.name = 'RateLimitError'
    this.status = 429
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

export function clearLegacyWorkspaceStorage() {
  try {
    window.localStorage.removeItem(PRACTICALS_STORAGE_KEY)
    window.localStorage.removeItem(EXTRACTION_STATE_STORAGE_KEY)
    window.localStorage.removeItem(REFERENCE_CONTEXT_STORAGE_KEY)
    window.localStorage.removeItem(FORM_STATE_STORAGE_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

export function loadSavedReferenceContext() {
  try {
    return (
      window.sessionStorage.getItem(REFERENCE_CONTEXT_STORAGE_KEY) || ''
    ).trim()
  } catch {
    return ''
  }
}

export function saveReferenceContextToStorage(referenceContext) {
  try {
    const trimmed = (referenceContext || '').trim()
    if (!trimmed) {
      window.sessionStorage.removeItem(REFERENCE_CONTEXT_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(REFERENCE_CONTEXT_STORAGE_KEY, trimmed)
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function loadSavedFormState() {
  try {
    const raw = window.sessionStorage.getItem(FORM_STATE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

export function saveFormStateToStorage(formState) {
  try {
    window.sessionStorage.setItem(
      FORM_STATE_STORAGE_KEY,
      JSON.stringify(formState),
    )
  } catch {
    // Ignore storage quota restrictions
  }
}

export function loadSavedPracticals() {
  try {
    const raw = window.sessionStorage.getItem(PRACTICALS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item) => item && typeof item === 'object' && 'id' in item)
      .map((item) => ({
        ...item,
        question: stripQuestionNumberPrefix(item.question),
      }))
  } catch {
    return []
  }
}

export function savePracticalsToStorage(practicals) {
  try {
    if (!Array.isArray(practicals) || practicals.length === 0) {
      window.sessionStorage.removeItem(PRACTICALS_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(
        PRACTICALS_STORAGE_KEY,
        JSON.stringify(practicals),
      )
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function loadSavedExtractionState() {
  try {
    const raw = window.sessionStorage.getItem(EXTRACTION_STATE_STORAGE_KEY)
    if (!raw) return { questions: [], nextIndex: 0 }
    const parsed = JSON.parse(raw)
    const questions = Array.isArray(parsed?.questions)
      ? parsed.questions.filter((q) => typeof q === 'string' && q.trim())
      : []
    const nextIndex =
      typeof parsed?.nextIndex === 'number' && parsed.nextIndex >= 0
        ? Math.min(parsed.nextIndex, questions.length)
        : 0
    return { questions, nextIndex }
  } catch {
    return { questions: [], nextIndex: 0 }
  }
}

export function saveExtractionState({ questions, nextIndex }) {
  try {
    if (
      !Array.isArray(questions) ||
      questions.length === 0 ||
      nextIndex >= questions.length
    ) {
      window.sessionStorage.removeItem(EXTRACTION_STATE_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(
        EXTRACTION_STATE_STORAGE_KEY,
        JSON.stringify({ questions, nextIndex }),
      )
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function clearExtractionState() {
  try {
    window.sessionStorage.removeItem(EXTRACTION_STATE_STORAGE_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

function resolveMimeType(file) {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (file.type && file.type !== 'application/octet-stream') return file.type
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  return file.type || 'application/octet-stream'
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
      'Uploaded file is too large (max 14 MB). Please use a smaller PNG, JPG, or PDF.',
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
      ...(typeof config.temperature === 'number'
        ? { temperature: config.temperature }
        : {}),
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

async function fetchWithTimeout(
  url,
  options,
  { timeoutMs = REQUEST_TIMEOUT_MS } = {},
) {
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
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s.`,
      )
      timeoutErr.isTimeout = true
      timeoutErr.status = 408
      throw timeoutErr
    }
    const netErr = new Error(
      'Network error: Unable to reach the Gemini API. Please check your connection.',
    )
    netErr.isNetwork = true
    throw netErr
  }
}

async function pauseWithCountdown(seconds, onProgress, sleepFn) {
  for (let remaining = seconds; remaining >= 1; remaining -= 1) {
    onProgress?.(`Rate limit pause, resuming in ${remaining}s...`)
    await sleepFn(1000)
  }
}

function getOrderedModels(baseModels, useSticky = true) {
  if (!useSticky || !stickyWorkingModel) {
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

async function discoverFallbackModels(apiKey, excludedModels) {
  if (Array.isArray(cachedDiscoveredModels)) {
    const excluded = new Set(excludedModels)
    return cachedDiscoveredModels.filter((m) => !excluded.has(m))
  }

  try {
    const url = `${GEMINI_REST_BASE}?key=${encodeURIComponent(apiKey)}`
    const response = await fetchWithTimeout(
      url,
      { method: 'GET' },
      { timeoutMs: 12000 },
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

export async function callGeminiRestWithFallback({
  contents,
  config,
  apiKey,
  models = GEMINI_MODELS,
  maxRetryRounds = MAX_RETRY_ROUNDS,
  rateLimitPauseSeconds = RATE_LIMIT_PAUSE_SECONDS,
  retryDelayMs = RETRY_DELAY_MS,
  timeoutMs = REQUEST_TIMEOUT_MS,
  onProgress,
  statusLabel,
  sleepFn = sleep,
}) {
  const requestBody = formatRestRequestBody({ contents, config })
  let lastError = null

  const postModel = async (model, bodyPayload) => {
    const url = `${GEMINI_REST_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      },
      { timeoutMs },
    )

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }
    return { response, data }
  }

  const tryCandidateModels = async (candidateModels) => {
    for (let i = 0; i < candidateModels.length; i += 1) {
      const model = candidateModels[i]
      const hasNext = i < candidateModels.length - 1

      let response
      let data
      try {
        ;({ response, data } = await postModel(model, requestBody))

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
      } catch (err) {
        lastError = err
        if (stickyWorkingModel === model) {
          stickyWorkingModel = null
        }
        if (hasNext && retryDelayMs > 0) {
          await sleepFn(retryDelayMs)
        }
        continue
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

        stickyWorkingModel = models === GEMINI_MODELS ? model : stickyWorkingModel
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

      if (status === 429) {
        if (rateLimitPauseSeconds > 0) {
          await pauseWithCountdown(rateLimitPauseSeconds, onProgress, sleepFn)
          if (statusLabel) {
            onProgress?.(statusLabel)
          }
        }
        continue
      }

      if (hasNext && status === 503 && retryDelayMs > 0) {
        await sleepFn(retryDelayMs)
      }
    }

    return null
  }

  for (let round = 0; round < maxRetryRounds; round += 1) {
    const orderedModels = getOrderedModels(models, models === GEMINI_MODELS)
    const primaryResult = await tryCandidateModels(orderedModels)
    if (primaryResult !== null) {
      return primaryResult
    }

    if (models === GEMINI_MODELS || models === EXTRACTION_GEMINI_MODELS) {
      const discovered = await discoverFallbackModels(apiKey, orderedModels)
      if (discovered.length > 0) {
        const discoveredResult = await tryCandidateModels(discovered)
        if (discoveredResult !== null) {
          return discoveredResult
        }
      }
    }

    const canRetryAgain =
      round < maxRetryRounds - 1 &&
      (lastError?.isTimeout ||
        lastError?.isNetwork ||
        lastError?.status === 429 ||
        lastError?.status === 503 ||
        (typeof lastError?.status === 'number' && lastError.status >= 500))

    if (!canRetryAgain) {
      break
    }

    if (lastError?.status === 503 && retryDelayMs > 0) {
      await sleepFn(retryDelayMs)
    }
  }

  if (lastError instanceof Error) {
    if (lastError.status === 429) {
      throw new RateLimitError(
        `Gemini quota or rate limit exceeded: ${lastError.message}`,
      )
    }
    throw lastError
  }

  throw new Error('Gemini API request failed. Please try again.')
}

export async function generateBatchesFromIndex({
  questions,
  startIndex = 0,
  language,
  customLanguage,
  referenceBook,
  referenceContext,
  apiKey,
  onProgress,
  onBatchComplete,
  interBatchDelayMs = INTER_BATCH_DELAY_MS,
  sleepFn = sleep,
  ...restOptions
}) {
  const trimmedKey = sanitizeApiKey(apiKey || getEffectiveApiKey())
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  resolveLanguageSelection(language, customLanguage)

  const total = questions.length
  const completed = []

  for (let start = startIndex; start < total; start += BATCH_SIZE) {
    const batchEnd = Math.min(start + BATCH_SIZE, total)
    const statusLabel = `Generating code: ${batchEnd} / ${total}...`
    onProgress?.(statusLabel)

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
      referenceContext,
      questionsBatch,
    })

    const rawBatchText = await callGeminiRestWithFallback({
      ...batchRequest,
      apiKey: trimmedKey,
      onProgress,
      statusLabel,
      sleepFn,
      ...restOptions,
    })

    const parsedBatch = parsePracticalResponse(rawBatchText, questionsBatch)
    completed.push(...parsedBatch)
    onBatchComplete?.(parsedBatch, batchEnd)

    if (batchEnd < total && interBatchDelayMs > 0) {
      await sleepFn(interBatchDelayMs)
    }
  }

  return completed
}

export async function extractSheetContextAndQuestions({
  inputMode,
  questionsText,
  uploadedFile,
  apiKey,
  onProgress,
  ...restOptions
}) {
  const trimmedKey = sanitizeApiKey(apiKey || getEffectiveApiKey())
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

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
  const extractStatus =
    inputMode === 'upload'
      ? 'Reading PDF/image schemas & questions...'
      : 'Extracting questions...'
  onProgress?.(extractStatus)

  const rawExtractText = await callGeminiRestWithFallback({
    ...extractRequest,
    apiKey: trimmedKey,
    models: EXTRACTION_GEMINI_MODELS,
    timeoutMs:
      inputMode === 'upload' ? EXTRACTION_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
    onProgress,
    statusLabel: extractStatus,
    ...restOptions,
  })

  return parseExtractedQuestions(rawExtractText)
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
  onQuestionsExtracted,
  onBatchComplete,
  ...restOptions
}) {
  const trimmedKey = sanitizeApiKey(apiKey || getEffectiveApiKey())
  if (!trimmedKey) {
    throw new ApiKeyError('Please enter your Gemini API Key first.')
  }

  const languageSpec = resolveLanguageSelection(language, customLanguage)

  // Fast single-call mode for short pasted text (1-2 lines, single question)
  if (inputMode === 'paste' && isSingleShortQuestion(questionsText)) {
    const singleQuestion = normalizeSingleQuestionText(questionsText)
    onQuestionsExtracted?.([singleQuestion], '', '')

    return generateBatchesFromIndex({
      questions: [singleQuestion],
      startIndex: 0,
      language,
      customLanguage,
      referenceBook,
      referenceContext: '',
      apiKey: trimmedKey,
      onProgress,
      onBatchComplete,
      ...restOptions,
    })
  }

  // Step 1: Universal multimodal extraction (detectedLanguage + referenceContext + ALL questions)
  const { detectedLanguage, referenceContext, questions } =
    await extractSheetContextAndQuestions({
      inputMode,
      questionsText,
      uploadedFile,
      apiKey: trimmedKey,
      onProgress,
      ...restOptions,
    })

  const effectiveLanguage =
    languageSpec.isAutoDetect && detectedLanguage ? detectedLanguage : language

  onQuestionsExtracted?.(questions, referenceContext, detectedLanguage)

  // Step 2: Generate code in paced batches of 2 questions with 2s delay
  return generateBatchesFromIndex({
    questions,
    startIndex: 0,
    language: effectiveLanguage,
    customLanguage,
    referenceBook,
    referenceContext,
    apiKey: trimmedKey,
    onProgress,
    onBatchComplete,
    ...restOptions,
  })
}

export async function regenerateSinglePractical({
  language,
  customLanguage,
  referenceBook,
  referenceContext,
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
    referenceContext,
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
