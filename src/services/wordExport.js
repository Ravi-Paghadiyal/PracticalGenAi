import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx'
import fileSaver from 'file-saver'
import {
  calculateOutputSpace,
  isSqlPractical,
  stripQuestionNumberPrefix,
} from '../shared/outputSpace.js'

const saveAs = fileSaver?.saveAs || fileSaver

const PAGE_PRINTABLE_WIDTH = 9000

export { isSqlPractical }

const NONE_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'auto',
}

const BORDERLESS_TABLE_BORDERS = {
  top: NONE_BORDER,
  bottom: NONE_BORDER,
  left: NONE_BORDER,
  right: NONE_BORDER,
  insideHorizontal: NONE_BORDER,
  insideVertical: NONE_BORDER,
}

const PAGE_CONFIG = {
  margin: {
    top: 1440,
    right: 1440,
    bottom: 1440,
    left: 1440,
  },
}

function buildSafeFileName(subjectName) {
  const cleaned = (subjectName || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')

  return cleaned ? `${cleaned}_Practical_File.docx` : 'Practical_File.docx'
}

function buildCoverPage(headerDetails) {
  const subject = headerDetails.subjectName?.trim()
  const student = headerDetails.studentName?.trim()
  const roll = headerDetails.rollNumber?.trim()

  if (!subject && !student && !roll) {
    return []
  }

  const elements = []

  if (subject) {
    elements.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: subject.toUpperCase(),
            bold: true,
            font: 'Times New Roman',
            size: 56,
          }),
        ],
      }),
    )
  }

  elements.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 480 },
      children: [
        new TextRun({
          text: 'PRACTICAL FILE',
          bold: true,
          font: 'Times New Roman',
          size: 40,
        }),
      ],
    }),
  )

  if (student) {
    elements.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: `Name: ${student}`,
            bold: true,
            font: 'Times New Roman',
            size: 36,
          }),
        ],
      }),
    )
  }

  if (roll) {
    elements.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: `Roll No.: ${roll}`,
            bold: true,
            font: 'Times New Roman',
            size: 36,
          }),
        ],
      }),
    )
  }

  return elements
}

function buildCodeParagraphs(code) {
  const normalized = (code || '').replace(/\r\n/g, '\n').replace(/\t/g, '    ')
  const lines = normalized.length > 0 ? normalized.split('\n') : ['']

  return lines.map(
    (line, idx) =>
      new Paragraph({
        spacing: {
          before: 0,
          after: !line ? 140 : idx === lines.length - 1 ? 0 : 20,
          line: 240,
        },
        children: line
          ? [
              new TextRun({
                text: line,
                font: 'Consolas',
                size: 26,
              }),
            ]
          : [],
      }),
  )
}

function buildOutputSpaceTable(outputHeightTwips) {
  return new Table({
    width: { size: PAGE_PRINTABLE_WIDTH, type: WidthType.DXA },
    columnWidths: [PAGE_PRINTABLE_WIDTH],
    borders: BORDERLESS_TABLE_BORDERS,
    rows: [
      new TableRow({
        height: {
          value: outputHeightTwips,
          rule: HeightRule.ATLEAST,
        },
        children: [
          new TableCell({
            width: { size: PAGE_PRINTABLE_WIDTH, type: WidthType.DXA },
            borders: BORDERLESS_TABLE_BORDERS,
            children: [
              new Paragraph({
                children: [],
              }),
            ],
          }),
        ],
      }),
    ],
  })
}

function buildPracticalSection(item, index, language) {
  const practicalNo = item.number || index + 1
  const questionText = stripQuestionNumberPrefix(item.question)
  const { outputTwips } = calculateOutputSpace(language, item.code)

  return [
    new Paragraph({
      pageBreakBefore: index > 0,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Practical ${practicalNo}: `,
          bold: true,
          font: 'Times New Roman',
          size: 30,
        }),
        new TextRun({
          text: questionText,
          bold: true,
          font: 'Times New Roman',
          size: 30,
        }),
      ],
    }),
    ...buildCodeParagraphs(item.code),
    new Paragraph({
      spacing: { before: 280, after: 120 },
      children: [
        new TextRun({
          text: 'Output:',
          bold: true,
          font: 'Times New Roman',
          size: 28,
        }),
      ],
    }),
    buildOutputSpaceTable(outputTwips),
  ]
}

export function buildPracticalDocument({
  headerDetails,
  practicals,
  language = '',
}) {
  if (!practicals || practicals.length === 0) {
    throw new Error('Add or generate at least one practical before exporting.')
  }

  const coverChildren = buildCoverPage(headerDetails)
  const practicalChildren = practicals.flatMap((item, index) =>
    buildPracticalSection(item, index, language),
  )

  const sections = []

  if (coverChildren.length > 0) {
    sections.push({
      properties: {
        verticalAlign: VerticalAlign.CENTER,
        page: PAGE_CONFIG,
      },
      children: coverChildren,
    })
  }

  sections.push({
    properties: {
      verticalAlign: VerticalAlign.TOP,
      page: PAGE_CONFIG,
    },
    children: practicalChildren,
  })

  return new Document({ sections })
}

export async function exportPracticalsToDocx({
  headerDetails,
  practicals,
  language = '',
}) {
  const doc = buildPracticalDocument({ headerDetails, practicals, language })
  const blob = await Packer.toBlob(doc)
  const fileName = buildSafeFileName(headerDetails.subjectName)
  saveAs(blob, fileName)
  return fileName
}
