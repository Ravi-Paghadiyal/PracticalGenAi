export const GEMINI_MODEL = 'gemini-2.5-flash'
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024

const AUTO_DETECT_LANGUAGE = 'Auto-Detect (from questions)'
const OTHER_CUSTOM_LANGUAGE = 'Other (Custom)'

export const PRACTICAL_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      number: { type: 'INTEGER' },
      question: { type: 'STRING' },
      code: { type: 'STRING' },
    },
    required: ['number', 'question', 'code'],
  },
}

export class ValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ValidationError'
  }
}

export function resolveLanguageSelection(language, customLanguage) {
  if (!language || language === AUTO_DETECT_LANGUAGE) {
    return { isAutoDetect: true, targetLanguage: '' }
  }
  if (language === OTHER_CUSTOM_LANGUAGE) {
    const trimmed = customLanguage?.trim()
    if (!trimmed) {
      throw new ValidationError(
        'Please enter a custom programming language or framework.',
      )
    }
    return { isAutoDetect: false, targetLanguage: trimmed }
  }
  return { isAutoDetect: false, targetLanguage: language }
}

export function buildSystemInstruction({ isAutoDetect, targetLanguage }) {
  const roleLine = isAutoDetect
    ? 'You are an average college student writing code for a practical lab exam. Automatically detect the most appropriate programming language, query language, or framework from each practical question.'
    : `You are an average college student writing code for a practical lab exam in ${targetLanguage}.`

  return `${roleLine}
Follow these rules strictly so the code NEVER looks AI-written:
- Write code like an average college student in a lab exam.
- ZERO comments anywhere in the code (no //, /* */, or #). Never include any comments.
- Always include clear Input and Output prompts:
  - Before every user input (cin, scanf, Scanner, input(), etc.), ALWAYS print a clear prompt message like "Enter a string: ", "Enter first number: ", "Enter array size: ", etc.
  - Before printing the final answer, ALWAYS print a clear label like "Reversed string: ", "Sum is: ", "Factorial = ", etc.
- Use simple, beginner-friendly human logic (NOT competitive programming or optimized tricks):
  - Write the most straightforward, easy-to-understand logic a normal college student thinks of first.
  - For example, when reversing a string, DO NOT use in-place n / 2 swapping; instead, create a new empty string like rev = "" and run a basic backward for loop from n - 1 down to 0 to append characters.
  - Avoid clever shortcuts, bit manipulation, or compact optimizations. Prefer readable, step-by-step basic loops (for, while) and simple variables.
- Use short, simple variable names like a, b, n, i, j, temp, sum, ans, rev.
- Do NOT use advanced one-liners, lambda expressions, fancy optimizations, or unnecessary try-catch blocks unless the question explicitly asks for exception handling.
- Return ONLY a valid JSON array in this exact format: [{ "number": 1, "question": "...", "code": "..." }].`
}

export function buildGenerateRequest({
  language,
  customLanguage,
  inputMode,
  questionsText,
  fileData,
}) {
  const languageSpec = resolveLanguageSelection(language, customLanguage)
  const languageDirective = languageSpec.isAutoDetect
    ? 'Programming Language: Auto-detect the best fitting programming language, query language, or framework directly from each question.'
    : `Programming Language: ${languageSpec.targetLanguage}`
  const codeTarget = languageSpec.isAutoDetect
    ? 'appropriate code in the detected language'
    : `complete ${languageSpec.targetLanguage} code`

  let contents
  if (inputMode === 'upload') {
    if (!fileData?.data || !fileData?.mimeType) {
      throw new ValidationError('Please upload a PNG, JPG, or PDF sheet first.')
    }
    contents = [
      {
        inlineData: {
          data: fileData.data,
          mimeType: fileData.mimeType,
        },
      },
      {
        text: `${languageDirective}
Extract all practical questions from the attached file in order and write ${codeTarget} for each question.
Return ONLY a valid JSON array in this exact format:
[{ "number": 1, "question": "...", "code": "..." }]`,
      },
    ]
  } else {
    const trimmed = (questionsText || '').trim()
    if (!trimmed) {
      throw new ValidationError(
        'Please paste at least one practical question first.',
      )
    }
    contents = `${languageDirective}
Write ${codeTarget} for each practical question below.
Return ONLY a valid JSON array in this exact format:
[{ "number": 1, "question": "...", "code": "..." }]

Questions:
${trimmed}`
  }

  return {
    contents,
    config: {
      systemInstruction: buildSystemInstruction(languageSpec),
      responseMimeType: 'application/json',
      responseSchema: PRACTICAL_RESPONSE_SCHEMA,
    },
  }
}

export function parsePracticalResponse(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new Error('Gemini returned an empty response. Please try again.')
  }

  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')

  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new Error(
      'Failed to parse Gemini response as JSON. Please try generating again.',
    )
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(
      'No practical questions were returned. Please check your input and try again.',
    )
  }

  return parsed.map((item, index) => ({
    number:
      typeof item?.number === 'number' && Number.isFinite(item.number)
        ? item.number
        : index + 1,
    question: String(item?.question ?? '').trim(),
    code: String(item?.code ?? '').trimEnd(),
  }))
}
