// PDF statement for one share loan term, built on the transaction statement's
// page, table and file helpers.

import {
  COLORS, HEADER_HEIGHT, MARGIN, NEXT_TABLE_TOP, PAGE_WIDTH, ROW_HEIGHT, TABLE_BOTTOM,
  assemblePdf, contentWidth, createPage, drawFooter, drawPageHeader, drawSummaryBoxes, drawTableHeader, pageToJpeg,
  setFont, truncate,
} from "./statementPdf"

function drawCells(context, row, columns, top) {
  context.textBaseline = "middle"
  let x = MARGIN
  columns.forEach((column, index) => {
    setFont(context, 8.5, row.bold ? "bold" : "normal", COLORS.text)
    context.textAlign = column.align || "left"
    const text = truncate(context, row.cells[index], column.width - 12)
    context.fillText(text, column.align === "right" ? x + column.width - 8 : x + 8, top + ROW_HEIGHT / 2)
    x += column.width
  })
  context.textAlign = "left"
  context.strokeStyle = COLORS.line
  context.lineWidth = 0.5
  context.beginPath()
  context.moveTo(MARGIN, top + ROW_HEIGHT)
  context.lineTo(MARGIN + contentWidth(columns), top + ROW_HEIGHT)
  context.stroke()
  context.textBaseline = "alphabetic"
}

/**
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.subtitle
 * @param {string} options.generatedLabel
 * @param {Array} options.boxes     Three { label, value } headline figures.
 * @param {Array} options.details   Lines of text under the figures.
 * @param {Array} options.sections  { title, columns, rows: [{ cells, bold }] }
 * @returns {Promise<Blob>}
 */
export async function buildLoanPdf({ title, subtitle, generatedLabel, boxes, details, sections }) {
  const pages = []
  let context
  let y

  function addPage() {
    const page = createPage()
    context = page.context
    const continued = pages.length > 0
    drawPageHeader(context, { bookName: title, rangeLabel: subtitle, generatedLabel, continued })
    pages.push(page)
    y = NEXT_TABLE_TOP
  }

  addPage()
  drawSummaryBoxes(context, boxes.map((box) => ({ ...box, color: COLORS.accent })), 94)
  y = 162
  setFont(context, 9, "normal", COLORS.muted)
  for (const line of details) {
    context.fillText(truncate(context, line, PAGE_WIDTH - MARGIN * 2), MARGIN, y)
    y += 14
  }

  for (const { title: heading, columns, rows } of sections) {
    // Keep a heading together with its column names and first row.
    if (y + 28 + HEADER_HEIGHT + ROW_HEIGHT > TABLE_BOTTOM) addPage()
    setFont(context, 11, "bold")
    context.fillText(heading, MARGIN, y + 18)
    y += 28
    drawTableHeader(context, columns, y)
    y += HEADER_HEIGHT
    for (const row of rows) {
      if (y + ROW_HEIGHT > TABLE_BOTTOM) {
        addPage()
        drawTableHeader(context, columns, y)
        y += HEADER_HEIGHT
      }
      drawCells(context, row, columns, y)
      y += ROW_HEIGHT
    }
    y += 8
  }

  const images = []
  for (const [index, { canvas, context: page }] of pages.entries()) {
    drawFooter(page, index + 1, pages.length)
    images.push({ bytes: await pageToJpeg(canvas), width: canvas.width, height: canvas.height })
    canvas.width = 0
    canvas.height = 0
  }
  return assemblePdf(images)
}
