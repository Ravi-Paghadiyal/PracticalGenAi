import { stripQuestionNumberPrefix } from './outputSpace.js'

export const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]
export const EXTRACTION_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]
export const GEMINI_MODEL = GEMINI_MODELS[0]
export const MAX_UPLOAD_BYTES = 14 * 1024 * 1024
export const MAX_OUTPUT_TOKENS = 8192
export const EXTRACTION_MAX_OUTPUT_TOKENS = 16384
export const EXTRACTION_TEMPERATURE = 0.1
export const BATCH_SIZE = 2
export const INTER_BATCH_DELAY_MS = 2000
export const REQUEST_TIMEOUT_MS = 25000
export const EXTRACTION_TIMEOUT_MS = 45000
export const RATE_LIMIT_PAUSE_SECONDS = 12
export const MAX_RETRY_ROUNDS = 3
export const RETRY_DELAY_MS = 800

const AUTO_DETECT_LANGUAGE = 'Auto-Detect (from questions)'
const OTHER_CUSTOM_LANGUAGE = 'Other (Custom)'

export const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    detectedLanguage: { type: 'STRING' },
    referenceContext: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
      },
    },
  },
  required: ['detectedLanguage', 'referenceContext', 'questions'],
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

const DETECTED_LANGUAGE_MAP = {
  c: 'C',
  'c language': 'C',
  'c++': 'C++',
  cpp: 'C++',
  java: 'Java',
  python: 'Python',
  py: 'Python',
  sql: 'SQL',
  mysql: 'SQL',
  postgresql: 'SQL',
  postgres: 'SQL',
  sqlite: 'SQL',
  oracle: 'SQL',
  'pl/sql': 'SQL',
  php: 'PHP',
  javascript: 'JavaScript',
  js: 'JavaScript',
  'html/css/js': 'HTML/CSS/JS',
  nosql: 'NoSQL',
  mongodb: 'NoSQL',
}

export function normalizeDetectedLanguage(rawLanguage) {
  const trimmed = String(rawLanguage || '').trim()
  if (!trimmed || trimmed.includes('|')) {
    return ''
  }
  const lower = trimmed.toLowerCase()
  if (
    lower === 'unknown' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'mixed' ||
    lower === 'auto' ||
    lower === 'auto-detect'
  ) {
    return ''
  }
  return DETECTED_LANGUAGE_MAP[lower] || trimmed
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
  - STRICTLY follow every table name, exact column name, data type, sample record, struct/class name, interface/method signature, formula, sample input/output format, and assignment constraint provided in the Reference Context below.
  - NEVER invent, rename, or alter identifiers from Reference Context (for example, if the table uses EmpID, EmpName, DeptID, JoinDate, HoursWorked, or a struct uses struct Student, keep those exact names and casing).
  - For SQL: when writing INSERT queries for Reference Context tables, use the exact sample records/values from Reference Context (or 5–7 matching rows when extra rows are needed).
  - For SQL SELECT, UPDATE, DELETE, JOIN, SUBQUERY, PROCEDURE, CURSOR, and TRIGGER questions, assume the tables from Reference Context already exist—do NOT re-write CREATE TABLE statements unless the question explicitly asks to create or copy a table.`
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
  - ALWAYS place opening and closing curly braces { and } on their own separate lines with clean 4-space indentation for every function, class, struct, loop (for, while, do-while), and conditional (if, else, switch) block. (For Python, always place every loop/conditional/function body on its own 4-space indented lines.)
  - Write complete, properly expanded, standard multi-line code—no shorthand, no ternary operators (? :), no single-line blocks, and no compressed formatting.
- Complete Runnable Programs (C / C++ / Java / Python):
  - For C, C++, and Java: ALWAYS write a complete runnable program with necessary headers/imports (#include <stdio.h>, #include <iostream>, import java.util.Scanner;, etc.) and a complete main() function/method (int main() or public static void main(String[] args)).
  - For Python: write a complete runnable program with clean indentation, input() prompts, and print() outputs.
  - Before every user input (scanf, cin, Scanner, input(), etc.), ALWAYS print a clear prompt message (using printf, cout, System.out.print, or input("...")) such as "Enter a string: ", "Enter first number: ", or "Enter array size: ".
  - Before printing the final result, ALWAYS print a clear label like "Reversed string: ", "Sum is: ", "Factorial = ", etc.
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
    * Whenever inserting data into a table (either explicitly asked or to populate a newly created table before running SELECT/UPDATE/JOIN queries), ALWAYS insert 5 to 7 realistic records (unless the question explicitly specifies a different row count or Reference Context already lists exact records).
    * NEVER write separate repeated INSERT INTO ...; statements for each row.
    * ALWAYS combine all rows into ONE single INSERT INTO query with VALUES on its own line and each row tuple indented by 4 spaces on its own line:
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
  - Stored Procedures, Functions, Cursors & Triggers (Use DELIMITER //):
    * Whenever writing a CREATE PROCEDURE, CREATE FUNCTION, CREATE TRIGGER, or block with CURSOR in SQL/MySQL, wrap it cleanly with DELIMITER // at the top, END // at the end, and DELIMITER ; on its own line.
  - Dynamic & Complete Related Sub-Queries (No Fixed Query Count):
    * Do NOT force or restrict a fixed number of sub-queries (like 2 or 3) per practical. Dynamically generate EVERY related query needed to fully answer, execute, and verify that specific practical in MySQL Workbench, numbering them sequentially as i), ii), iii), iv)... separated by a blank line.
    * NEVER leave setup or follow-up queries unnumbered—label every query starting from i):
      - Multi-Requirement Questions: If a question asks for multiple tasks, constraints, or operations (e.g., multiple queries, multiple constraints, or TRUNCATE, DROP, and RENAME), write a separate numbered sub-query (i), ii), iii)...) for EVERY single task—never skip any sub-part or combine two distinct operations into one block.
      - DDL / DML Operations (CREATE, ALTER, INSERT, UPDATE, DELETE, RENAME): Alongside the main query (or queries), include all related follow-up/verification queries needed to populate or verify output in MySQL Workbench (such as multi-row INSERT + SELECT * after CREATE TABLE, or DESCRIBE / SELECT * after ALTER, INSERT, UPDATE, or DELETE).
      - Procedures, Functions, Cursors & Triggers: Write the DELIMITER // ... END // DELIMITER ; definition block as i), followed by all related test/execution queries (CALL ...;, SELECT func(...);, or trigger-firing INSERT/UPDATE/DELETE + SELECT * from the target or audit table) as ii), iii), etc., so the output can be executed and verified.
      - Standalone SELECT / JOIN / Subquery Questions: If the question asks for a single query on existing tables, write just i) (or i), ii)... if multiple queries are requested). Assume tables from Reference Context already exist—do NOT repeat CREATE TABLE unless the question asks to create or copy a table.
    * Example (Procedure + Test Execution):
      i)
      DELIMITER //
      CREATE PROCEDURE GetDepartmentEmployees(IN dept_id INT)
      BEGIN
          SELECT EmpID, EmpName
          FROM Employee
          WHERE DeptID = dept_id;
      END //
      DELIMITER ;

      ii)
      CALL GetDepartmentEmployees(1);

      Example (Standalone Query on Existing Table):
      i)
      SELECT EmpID, EmpName, DeptID
      FROM Employee
      ORDER BY EmpName;
  - Keep ZERO SQL comments (-- or /* */).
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
  const systemInstruction = `You are a precise document layout, schema, and question extractor capable of reading text PDFs, multi-column sheets, tables, code snippets, and scanned documents.
Read EVERY page from Page 1 to the final page carefully and extract ALL THREE fields:
1) "detectedLanguage": Identify the primary programming language, query language, or technology of the assignment (for example: "C", "C++", "Java", "Python", "SQL", "PHP", or "JavaScript").
2) "referenceContext": Capture ANY shared context found anywhere in the document (before, between, or after questions)—including SQL reference tables, column names, data types/constraints, sample rows/records, C/C++ struct definitions, Java class/interface signatures, given formulas, or sample input/output formats and general lab constraints. Preserve every table name, exact column name, constraint hint, struct/class/signature, and sample row verbatim as clear plain text or markdown. If there is no shared reference context, set "referenceContext" to "".
3) "questions": Extract EVERY SINGLE numbered practical or programming question from Page 1 through the last page in exact order.

Rules:
- Read every single page from start to finish; NEVER stop early, summarize, or skip questions.
- Keep sub-parts (a, b, c or i, ii, iii) and bullet constraints attached to their parent question inside one question string instead of splitting sub-parts into separate items.
- NEVER merge two distinct numbered questions together.
- If there is only 1 question, return a 1-element "questions" array: ["1. ..."].
- Do NOT generate solution code yet.
- Return ONLY a valid JSON object matching this exact structure:
{
  "detectedLanguage": "C | C++ | Java | Python | SQL | PHP | JavaScript",
  "referenceContext": "...",
  "questions": ["1. ...", "2. ..."]
}`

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
        text: `Read EVERY page from page 1 to the final page of this document.
Extract:
1. "detectedLanguage": Primary programming or query language (e.g., "C", "C++", "Java", "Python", "SQL", "PHP", "JavaScript").
2. "referenceContext": ALL shared reference tables, schemas, column names, constraints, sample rows, struct/class/method definitions, formulas, sample I/O formats, or general constraints found anywhere in the PDF (verbatim, or "" if none).
3. "questions": EVERY numbered question across ALL pages in exact order, keeping sub-parts (a, b, c / i, ii, iii) and bullet constraints attached to their parent question without merging separate questions.

Return ONLY valid JSON: { "detectedLanguage": "...", "referenceContext": "...", "questions": ["1. ...", "2. ..."] }.`,
      },
    ]
  } else if (inputMode === 'paste') {
    const trimmed = (questionsText || '').trim()
    if (!trimmed) {
      throw new ValidationError(
        'Please paste at least one practical question first.',
      )
    }
    contents = `Extract "detectedLanguage", "referenceContext" (any shared tables, column names, sample rows, struct/class signatures, formulas, or constraints verbatim, or "" if none), and EVERY numbered question in exact order into "questions" (keeping sub-parts a/b/c or i/ii/iii attached to their parent question).
Return ONLY valid JSON: { "detectedLanguage": "...", "referenceContext": "...", "questions": ["1. ...", "2. ..."] }.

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
      maxOutputTokens: EXTRACTION_MAX_OUTPUT_TOKENS,
      temperature: EXTRACTION_TEMPERATURE,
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

  let detectedLanguage = ''
  let referenceContext = ''
  let rawQuestions = null

  if (Array.isArray(parsed)) {
    rawQuestions = parsed
  } else if (parsed && typeof parsed === 'object') {
    detectedLanguage = normalizeDetectedLanguage(parsed.detectedLanguage)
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
    detectedLanguage,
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
