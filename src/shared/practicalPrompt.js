import { stripQuestionNumberPrefix } from './outputSpace.js'

export const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]
export const GEMINI_MODEL = GEMINI_MODELS[0]
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const MAX_OUTPUT_TOKENS = 8192
export const BATCH_SIZE = 2
export const INTER_BATCH_DELAY_MS = 2000
export const REQUEST_TIMEOUT_MS = 25000
export const RATE_LIMIT_PAUSE_SECONDS = 12
export const MAX_RETRY_ROUNDS = 3
export const RETRY_DELAY_MS = 800

const AUTO_DETECT_LANGUAGE = 'Auto-Detect (from questions)'
const OTHER_CUSTOM_LANGUAGE = 'Other (Custom)'

export const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    referenceContext: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
      },
    },
  },
  required: ['referenceContext', 'questions'],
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

export function isInvalidApiKeyError(err) {
  const status = err?.status || err?.statusCode || err?.response?.status
  const rawMessage = String(err?.message || '').toLowerCase()
  return (
    status === 401 ||
    status === 403 ||
    rawMessage.includes('api_key_invalid') ||
    rawMessage.includes('api key not valid') ||
    rawMessage.includes('api key expired') ||
    rawMessage.includes('invalid api key') ||
    rawMessage.includes('permission_denied') ||
    rawMessage.includes('unauthenticated')
  )
}

export function getErrorStatus(err) {
  const direct = err?.status ?? err?.statusCode ?? err?.response?.status
  if (typeof direct === 'number' && Number.isFinite(direct)) {
    return direct
  }
  const msg = String(err?.message || '')
  const codeMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/)
  if (codeMatch) {
    return Number(codeMatch[1])
  }
  return null
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function generateWithModelFallback({
  ai,
  contents,
  config,
  models = GEMINI_MODELS,
  retryDelayMs = RETRY_DELAY_MS,
  sleepFn = defaultSleep,
}) {
  let lastError = null

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i]
    const hasNext = i < models.length - 1

    try {
      return await ai.models.generateContent({
        model,
        contents,
        config,
      })
    } catch (err) {
      lastError = err

      if (isInvalidApiKeyError(err)) {
        throw err
      }

      const status = getErrorStatus(err)
      if (hasNext) {
        if ((status === 503 || status === 429) && retryDelayMs > 0) {
          await sleepFn(retryDelayMs)
        }
        continue
      }
    }
  }

  if (lastError instanceof Error) {
    throw lastError
  }

  throw new Error(String(lastError || 'Gemini API request failed.'))
}

export function isSingleShortQuestion(questionsText) {
  const trimmed = (questionsText || '').trim()
  if (!trimmed || trimmed.length > 280) {
    return false
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length === 0 || lines.length > 2) {
    return false
  }

  if (lines.length === 2 && /^(?:q\s*)?2\s*[.):-]/i.test(lines[1])) {
    return false
  }

  if (
    /\s+(?:2|ii)\s*[.)]\s+/i.test(trimmed) &&
    /^(?:q\s*)?1\s*[.):-]/i.test(trimmed)
  ) {
    return false
  }

  return true
}

export function normalizeSingleQuestionText(questionsText) {
  const trimmed = (questionsText || '').trim()
  const withoutPrefix = trimmed.replace(/^(?:q\s*)?1\s*[.):-]\s*/i, '').trim()
  return withoutPrefix || trimmed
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

function buildReferenceBookInstructions(referenceBook) {
  const trimmed = (referenceBook || '').trim()
  if (!trimmed) return ''

  return `
- Reference Book Style (${trimmed}):
  - Strictly follow the algorithms, structure, variable naming conventions, and textbook logic of the book: ${trimmed}.
  - If the book is "Reema Thareja" (Data Structures Using C):
    - Use standard textbook C conventions (e.g., struct node { int data; struct node *next; };, start, ptr, new_node, val, top, front, rear, MAX).
    - Use clean do-while + switch-case menu-driven structure for Data Structure operations (Linked List, Stack, Queue, BST, etc.) just like the textbook.
    - Use standard <stdio.h> and <stdlib.h> (DO NOT use outdated Turbo C <conio.h>, clrscr(), or getch() so the code compiles cleanly in modern GCC/VS Code).
    - Keep ZERO comments and proper multi-line { } formatting.`
}

function buildReferenceContextInstructions(referenceContext) {
  const trimmed = (referenceContext || '').trim()
  if (!trimmed) return ''

  return `
- Reference Context Rules (STRICT):
  - STRICTLY use the exact table names, exact column names, and exact sample records provided in the Reference Context below. Do NOT invent or rename columns (e.g., if the table uses EmpID, EmpName, DeptID, JoinDate, HoursWorked, use those exact names—never change them to emp_id or employee_name).
  - When writing INSERT queries for those tables, use the exact records/values from the Reference Context.
  - For SELECT, UPDATE, DELETE, JOIN, SUBQUERY, PROCEDURE, CURSOR, and TRIGGER questions, assume the tables from Reference Context already exist—do NOT re-write CREATE TABLE statements unless the question explicitly asks to create or copy a table.`
}

export function buildSystemInstruction({
  isAutoDetect,
  targetLanguage,
  referenceBook,
  referenceContext,
}) {
  const roleLine = isAutoDetect
    ? 'You are an average college student writing code for a practical lab exam. Automatically detect the most appropriate programming language, query language, or framework from each practical question.'
    : `You are an average college student writing code for a practical lab exam in ${targetLanguage}.`

  const referenceInstructions = buildReferenceBookInstructions(referenceBook)
  const referenceContextInstructions =
    buildReferenceContextInstructions(referenceContext)

  return `${roleLine}
Follow these rules strictly so the code NEVER looks AI-written:
- Write code like an average college student in a lab exam.
- ZERO comments anywhere in the code (no //, /* */, #, or -- SQL comments). Never include any comments.
- Strict Full Code Formatting (NO one-liners or compressed code):
  - NEVER write single-line for, while, if, or else statements (for example, NEVER write \`for(i=0; i<n; i++) scanf("%d", &a[i]);\` or \`if (a > b) max = a;\`).
  - ALWAYS use proper curly braces { } on separate lines with clean 4-space indentation for every loop and conditional block (and for Python, always place loop/conditional bodies on their own 4-space indented lines).
  - Write complete, properly expanded, standard multi-line code—no shorthand, no ternary operators (? :), no single-line blocks, and no compressed formatting.
- Strict Multi-Line SQL Formatting (whenever writing SQL queries):
  - NEVER write SQL queries on a single line or chain multiple queries together on one line.
  - Preserve all \\n newlines and 4-space indentation inside the JSON "code" string.
  - CREATE TABLE: Put opening "(" at the end of the first line, each column/constraint definition on a new line indented with 4 spaces, and closing ");" on its own line. Example:
    CREATE TABLE users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        email VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  - INSERT INTO (Bulk Multi-Row Inserts, NEVER Repeated Single INSERTs):
    * Whenever inserting data into a table (either explicitly asked or to populate a newly created table before running SELECT/UPDATE/JOIN queries), ALWAYS insert 5 to 7 realistic records (unless the question explicitly specifies a different row count).
    * NEVER write separate repeated INSERT INTO ...; statements for each row.
    * ALWAYS combine all 5 to 7 rows into ONE single INSERT INTO query with VALUES on its own line and each row tuple indented by 4 spaces on its own line:
      INSERT INTO Department (DeptID, DeptName, Location)
      VALUES
          (1, 'Computer Science', 'Block A'),
          (2, 'Information Technology', 'Block B'),
          (3, 'Electronics', 'Block C'),
          (4, 'Mechanical', 'Block D'),
          (5, 'Civil Engineering', 'Block E'),
          (6, 'Mathematics', 'Block F');
  - SELECT, UPDATE, DELETE, ALTER (Clean & Natural Clause Formatting):
    * Put each major SQL clause (SELECT, FROM, JOIN, WHERE, GROUP BY, HAVING, ORDER BY, UPDATE, SET, DELETE FROM, ALTER TABLE) on its own line.
    * Do NOT put *, single column lists, or single table names on separate indented lines for SELECT, UPDATE, or DELETE queries. Write clauses cleanly like:
      SELECT *
      FROM Orders
      WHERE OrderDate BETWEEN '2026-01-01' AND '2026-06-30';
  - Label EVERY Query Sequentially as i), ii), iii), iv)...:
    * Whenever a single practical question requires multiple SQL queries (including any setup CREATE TABLE or INSERT INTO queries plus sub-questions), number EVERY query sequentially from i), ii), iii), iv)... separated by a blank line.
    * NEVER leave CREATE TABLE or INSERT INTO unnumbered above i):
      i)
      CREATE TABLE Department (
          DeptID INT PRIMARY KEY,
          DeptName VARCHAR(50) NOT NULL UNIQUE
      );

      ii)
      INSERT INTO Department (DeptID, DeptName)
      VALUES
          (1, 'Computer Science'),
          (2, 'Information Technology'),
          (3, 'Electronics'),
          (4, 'Mechanical'),
          (5, 'Civil Engineering');

      iii)
      SELECT DeptID, DeptName
      FROM Department
      ORDER BY DeptName;
  - Keep ZERO SQL comments (-- or /* */).
- Always include clear Input and Output prompts:
  - Before every user input (cin, scanf, Scanner, input(), etc.), ALWAYS print a clear prompt message like "Enter a string: ", "Enter first number: ", "Enter array size: ", etc.
  - Before printing the final answer, ALWAYS print a clear label like "Reversed string: ", "Sum is: ", "Factorial = ", etc.
- Use simple, beginner-friendly human logic (NOT competitive programming or optimized tricks):
  - Write the most straightforward, easy-to-understand logic a normal college student thinks of first.
  - For example, when reversing a string, DO NOT use in-place n / 2 swapping; instead, create a new empty string like rev = "" and run a basic backward for loop from n - 1 down to 0 to append characters.
  - Avoid clever shortcuts, bit manipulation, or compact optimizations. Prefer readable, step-by-step basic loops (for, while) and simple variables.
- Use short, simple variable names like a, b, n, i, j, temp, sum, ans, rev (or the reference book's standard textbook variable names when a reference book is specified).
- Do NOT use advanced one-liners, lambda expressions, fancy optimizations, or unnecessary try-catch blocks unless the question explicitly asks for exception handling.${referenceInstructions}${referenceContextInstructions}
- Return ONLY a valid JSON array in this exact format: [{ "number": 1, "question": "...", "code": "..." }].`
}

export function buildExtractQuestionsRequest({
  inputMode,
  questionsText,
  fileData,
}) {
  const systemInstruction = `You are a precise document schema and question extractor.
Extract BOTH:
1) "referenceContext": Any reference tables, schemas, column names, data type/constraint hints, and sample records/rows found before or between the questions (e.g., Table 1: Department, Table 2: Employee, etc.). Preserve EVERY table name, exact column name, data type/constraint hint, and all rows verbatim as clear text/markdown. If there are no reference tables, set "referenceContext" to "".
2) "questions": EVERY SINGLE practical or programming question from the entire document or text across ALL pages in exact order.

Rules:
- Extract EVERY SINGLE question from the entire document. Do not skip any question or stop early.
- Keep sub-parts grouped under their parent practical question: if a practical question has sub-parts (such as i), ii), iii) or (a), (b), (c)), keep ALL those sub-parts together inside that single parent question string instead of splitting every sub-part into separate practicals.
- If there is only 1 question, return a 1-element "questions" array: ["Question 1..."].
- Keep each question complete and clear as its own item.
- Do NOT generate code yet.
- Return ONLY a valid JSON object in this exact format: { "referenceContext": "...", "questions": ["1. ...", "2. ..."] }.`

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
        text: `Extract all reference table schemas/sample data into "referenceContext" AND EVERY SINGLE question across ALL pages in order into "questions".
Preserve every table name, exact column name, constraint hint, and all sample rows verbatim inside "referenceContext" (or "" if none).
Do not skip any question or stop early. If a question has sub-parts (i), ii), iii) or (a), (b), (c)), keep them grouped together inside their parent practical question.
Return ONLY a valid JSON object: { "referenceContext": "...", "questions": ["1. ...", "2. ..."] }.`,
      },
    ]
  } else if (inputMode === 'paste') {
    const trimmed = (questionsText || '').trim()
    if (!trimmed) {
      throw new ValidationError(
        'Please paste at least one practical question first.',
      )
    }
    contents = `Extract any reference table schemas/sample data into "referenceContext" AND EVERY SINGLE question in order into "questions".
Preserve every table name, exact column name, constraint hint, and all sample rows verbatim inside "referenceContext" (or "" if none).
If there is only 1 question, return a 1-element "questions" array. Do not skip any question or stop early.
If a question has sub-parts (i), ii), iii) or (a), (b), (c)), keep them grouped together inside their parent practical question.
Return ONLY a valid JSON object: { "referenceContext": "...", "questions": ["1. ...", "2. ..."] }.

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
  referenceBook,
  referenceContext,
  questionsBatch,
}) {
  if (!Array.isArray(questionsBatch) || questionsBatch.length === 0) {
    throw new ValidationError('Missing practical questions batch.')
  }

  const languageSpec = resolveLanguageSelection(language, customLanguage)
  const trimmedBook = (referenceBook || '').trim()
  const trimmedContext = (referenceContext || '').trim()
  const languageDirective = languageSpec.isAutoDetect
    ? 'Programming Language: Auto-detect the best fitting programming language, query language, or framework directly from each question.'
    : `Programming Language: ${languageSpec.targetLanguage}`
  const bookDirective = trimmedBook ? `\nReference Book: ${trimmedBook}` : ''
  const contextSection = trimmedContext
    ? `\n\nReference Context (USE THESE EXACT TABLE NAMES, COLUMN NAMES, AND SAMPLE RECORDS):\n${trimmedContext}`
    : ''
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

  const contents = `${languageDirective}${bookDirective}${contextSection}

Write ${codeTarget} for EACH of the ${questionsBatch.length} practical questions listed below.
Keep the exact question number and question text for each item.
Return ONLY a valid JSON array of ${questionsBatch.length} objects in this exact format:
[{ "number": 1, "question": "...", "code": "..." }]

Questions:
${numberedList}`

  return {
    contents,
    config: {
      systemInstruction: buildSystemInstruction({
        ...languageSpec,
        referenceBook: trimmedBook,
        referenceContext: trimmedContext,
      }),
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

  let referenceContext = ''
  let rawQuestions = null

  if (Array.isArray(parsed)) {
    rawQuestions = parsed
  } else if (parsed && typeof parsed === 'object') {
    referenceContext =
      typeof parsed.referenceContext === 'string'
        ? parsed.referenceContext.trim()
        : ''
    rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : null
  }

  if (!Array.isArray(rawQuestions)) {
    throw new Error('Could not extract a list of questions. Please try again.')
  }

  const questions = rawQuestions
    .map((q) => (typeof q === 'string' ? q : String(q?.question ?? q ?? '')))
    .map((q) => stripQuestionNumberPrefix(q))
    .filter(Boolean)

  if (questions.length === 0) {
    throw new Error(
      'No practical questions were found in the input. Please check your text or file.',
    )
  }

  return {
    referenceContext,
    questions,
  }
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

    const parsedQuestion = stripQuestionNumberPrefix(item?.question ?? '')
    const fallbackQuestion = stripQuestionNumberPrefix(fallback?.question ?? '')

    return {
      number: fallbackNum ?? parsedNum ?? index + 1,
      question: parsedQuestion || fallbackQuestion,
      code: String(item?.code ?? '').replace(/\r\n/g, '\n').trimEnd(),
    }
  })
}
