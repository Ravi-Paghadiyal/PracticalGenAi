export function stripQuestionNumberPrefix(question) {
  let text = String(question || '').trim()
  let prev
  do {
    prev = text
    text = text
      .replace(/^\s*(?:Practical\s*|Q\.?\s*)?\d+\s*[.):-]\s*/i, '')
      .trim()
  } while (text !== prev)
  return text
}

export function isSqlPractical(language, code) {
  const lang = String(language || '').trim()
  if (/\bsql\b|mysql|postgres|sqlite|oracle|pl\/sql/i.test(lang)) {
    return true
  }
  if (lang && !/auto/i.test(lang)) {
    return false
  }
  return /^\s*(?:[ivxlcdm]+\)\s*)?(?:CREATE\s+TABLE|SELECT\s+|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE)\b/im.test(
    String(code || ''),
  )
}

export function calculateOutputSpace(language, code) {
  const source = String(code || '').replace(/\r\n/g, '\n')
  const isSql = isSqlPractical(language, source)

  let outputTwips
  let detailLabel

  if (isSql) {
    const queryCount = Math.max(1, (source.match(/;/g) || []).length)
    outputTwips = queryCount <= 2 ? 3200 : 5200
    detailLabel = `${queryCount} ${queryCount === 1 ? 'query' : 'queries'}`
  } else {
    const lineCount = source ? source.split('\n').length : 0
    if (lineCount <= 25) {
      outputTwips = 3200
    } else if (lineCount <= 55) {
      outputTwips = 4500
    } else {
      outputTwips = 5200
    }
    detailLabel = `${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`
  }

  const roundedPages = Math.round((outputTwips / 11500) * 20) / 20
  const pageText = roundedPages === 1 ? '1.0' : String(roundedPages)

  return {
    isSql,
    outputTwips,
    pageText,
    previewText: `[ Output Space (~${pageText} Page for ${detailLabel}) will be added here in Word file ]`,
  }
}
