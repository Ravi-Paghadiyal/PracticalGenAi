export const GEMINI_MODEL = 'gemini-2.5-flash'
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024
export const MAX_OUTPUT_TOKENS = 8192
export const BATCH_SIZE = 3

const AUTO_DETECT_LANGUAGE = 'Auto-Detect (from questions)'
const OTHER_CUSTOM_LANGUAGE = 'Other (Custom)'

export const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'STRING',
  },
}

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
- Strict Full Code Formatting (NO one-liners or compressed code):
  - NEVER write single-line for, while, if, or else statements (for example, NEVER write \`for(i=0; i<n; i++) scanf("%d", &a[i]);\` or \`if (a > b) max = a;\`).
  - ALWAYS use proper curly braces { } on separate lines with clean 4-space indentation for every loop and conditional block (and for Python, always place loop/conditional bodies on their own 4-space indented lines).
  - Write complete, properly expanded, standard multi-line code—no shorthand, no ternary operators (? :), no single-line blocks, and no compressed formatting.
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

export function buildExtractQuestionsRequest({
  inputMode,
  questionsText,
  fileData,
}) {
  const systemInstruction = `You are a precise document question extractor.
Extract EVERY SINGLE practical or programming question from the entire document or text across ALL pages in exact order.
Rules:
- Extract EVERY SINGLE question from the entire document. Do not skip any question or stop early.
- If there is only 1 question, return a 1-element array: ["Question 1..."].
- Keep each question complete and clear as its own item.
- Do NOT generate code yet.
- Return ONLY a valid JSON array of strings: ["Question 1...", "Question 2...", ...].`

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
        text: `Extract EVERY SINGLE question from the entire document across ALL pages in order.
Do not skip any question or stop early.
Return ONLY a valid JSON array of strings: ["Question 1...", "Question 2...", ...].`,
      },
    ]
  } else if (inputMode === 'paste') {
    const trimmed = (questionsText || '').trim()
    if (!trimmed) {
      throw new ValidationError(
        'Please paste at least one practical question first.',
      )
    }
    contents = `Extract EVERY SINGLE question from the text below in order.
If there is only 1 question, return a 1-element array. Do not skip any question or stop early.
Return ONLY a valid JSON array of strings: ["Question 1...", "Question 2...", ...].

Text:
${trimmed}`
  } else {
    throw new ValidationError(
      'Invalid input mode. Choose Paste Questions or Upload Sheet.',
    )
  }

  return {
    contents,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_RESPONSE_SCHEMA,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  }
}

export function buildBatchCodeRequest({
  language,
  customLanguage,
  questionsBatch,
}) {
  if (!Array.isArray(questionsBatch) || questionsBatch.length === 0) {
    throw new ValidationError('Missing practical questions batch.')
  }

  const languageSpec = resolveLanguageSelection(language, customLanguage)
  const languageDirective = languageSpec.isAutoDetect
    ? 'Programming Language: Auto-detect the best fitting programming language, query language, or framework directly from each question.'
    : `Programming Language: ${languageSpec.targetLanguage}`
  const codeTarget = languageSpec.isAutoDetect
    ? 'appropriate code in the detected language'
    : `complete ${languageSpec.targetLanguage} code`

  const numberedList = questionsBatch
    .map((item, idx) => {
      const num =
        typeof item?.number === 'number' && Number.isFinite(item.number)
          ? item.number
          : idx + 1
      return `${num}. ${String(item?.question ?? '').trim()}`
    })
    .join('\n')

  const contents = `${languageDirective}
Write ${codeTarget} for EACH of the ${questionsBatch.length} practical questions listed below.
Keep the exact question number and question text for each item.
Return ONLY a valid JSON array of ${questionsBatch.length} objects in this exact format:
[{ "number": 1, "question": "...", "code": "..." }]

Questions:
${numberedList}`

  return {
    contents,
    config: {
      systemInstruction: buildSystemInstruction(languageSpec),
      responseMimeType: 'application/json',
      responseSchema: PRACTICAL_RESPONSE_SCHEMA,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  }
}

function cleanJsonText(rawText) {
  if (!rawText || !rawText.trim()) {
    throw new Error('Gemini returned an empty response. Please try again.')
  }
  return rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
}

export function parseExtractedQuestions(rawText) {
  const cleaned = cleanJsonText(rawText)
  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new Error(
      'Failed to parse extracted questions from Gemini. Please try again.',
    )
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Could not extract a list of questions. Please try again.')
  }

  const questions = parsed
    .map((q) => (typeof q === 'string' ? q : String(q?.question ?? q ?? '')))
    .map((q) => q.trim())
    .filter(Boolean)

  if (questions.length === 0) {
    throw new Error(
      'No practical questions were found in the input. Please check your text or file.',
    )
  }

  return questions
}

export function parsePracticalResponse(rawText, expectedBatch = []) {
  const cleaned = cleanJsonText(rawText)

  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new Error(
      'Failed to parse Gemini code response as JSON. Please try generating again.',
    )
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(
      'No practical solutions were returned. Please check your input and try again.',
    )
  }

  return parsed.map((item, index) => {
    const fallback = expectedBatch[index]
    const parsedNum =
      typeof item?.number === 'number' && Number.isFinite(item.number)
        ? item.number
        : null
    const fallbackNum =
      typeof fallback?.number === 'number' && Number.isFinite(fallback.number)
        ? fallback.number
        : index + 1

    const parsedQuestion = String(item?.question ?? '').trim()
    const fallbackQuestion = String(fallback?.question ?? '').trim()

    return {
      number: fallbackNum ?? parsedNum ?? index + 1,
      question: parsedQuestion || fallbackQuestion,
      code: String(item?.code ?? '').trimEnd(),
    }
  })
}
