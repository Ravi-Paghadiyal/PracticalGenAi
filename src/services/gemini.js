import {
  buildGenerateRequest,
  GEMINI_MODEL,
  MAX_UPLOAD_BYTES,
  parsePracticalResponse,
  ValidationError,
} from '../shared/practicalPrompt'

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

async function generateLocallyInDev(payload) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY?.trim()
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error(
      'Missing Gemini API key. Add VITE_GEMINI_API_KEY to your .env file and restart the dev server.',
    )
  }

  const { GoogleGenAI } = await import('@google/genai')
  const { contents, config } = buildGenerateRequest(payload)
  const ai = new GoogleGenAI({ apiKey })

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents,
    config,
  })

  return parsePracticalResponse(response.text)
}

export async function generatePracticalCode({
  language,
  customLanguage,
  inputMode,
  questionsText,
  uploadedFile,
}) {
  let fileData = null
  if (inputMode === 'upload') {
    if (!uploadedFile) {
      throw new Error('Please upload a PNG, JPG, or PDF sheet first.')
    }
    fileData = await fileToBase64(uploadedFile)
  }

  const payload = {
    language,
    customLanguage,
    inputMode,
    questionsText,
    fileData,
  }

  // Validate locally before making a network request
  buildGenerateRequest(payload)

  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (import.meta.env.DEV && response.status === 404) {
    return generateLocallyInDev(payload)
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
    throw new Error(
      data?.error || 'Gemini request failed. Please try again.',
    )
  }

  if (!Array.isArray(data?.practicals)) {
    throw new Error('Invalid response format received from server.')
  }

  return data.practicals
}
