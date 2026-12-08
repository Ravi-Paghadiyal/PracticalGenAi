import {
  AlignmentType,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
  VerticalAlign,
} from 'docx'
import fileSaver from 'file-saver'

const saveAs = fileSaver?.saveAs || fileSaver

const OUTPUT_BLANK_LINES = 11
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
          after: idx === lines.length - 1 ? 0 : 20,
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

function buildPracticalSection(item, index, totalCount) {
  const practicalNo = item.number || index + 1
  const questionText = item.question?.trim() || ''

  const elements = [
    new Paragraph({
      spacing: { after: 180 },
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
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'Program / Code:',
          bold: true,
          font: 'Times New Roman',
          size: 22,
        }),
      ],
    }),
    ...buildCodeParagraphs(item.code),
    new Paragraph({
      spacing: { before: 220, after: 100 },
      children: [
        new TextRun({
          text: 'Output:',
          bold: true,
          font: 'Times New Roman',
          size: 22,
        }),
      ],
    }),
    ...Array.from(
      { length: OUTPUT_BLANK_LINES },
      () =>
        new Paragraph({
          spacing: { before: 0, after: 120 },
          children: [],
        }),
    ),
  ]

  if (index < totalCount - 1) {
    elements.push(
      new Paragraph({
        children: [new PageBreak()],
      }),
    )
  }

  return elements
}

export function buildPracticalDocument({ headerDetails, practicals }) {
  if (!practicals || practicals.length === 0) {
    throw new Error('Add or generate at least one practical before exporting.')
  }

  const coverChildren = buildCoverPage(headerDetails)
  const practicalChildren = practicals.flatMap((item, index) =>
    buildPracticalSection(item, index, practicals.length),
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

export async function exportPracticalsToDocx({ headerDetails, practicals }) {
  const doc = buildPracticalDocument({ headerDetails, practicals })
  const blob = await Packer.toBlob(doc)
  const fileName = buildSafeFileName(headerDetails.subjectName)
  saveAs(blob, fileName)
  return fileName
}
