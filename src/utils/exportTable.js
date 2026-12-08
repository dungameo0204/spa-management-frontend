const safeCell = value => typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value

export async function createTableWorkbook({ title, context, columns, rows, totals, mergeColumns, compact }) {
  const ExcelJS = (await import('exceljs')).default
  const book = new ExcelJS.Workbook()
  book.creator = 'ROSA'
  addTableSheet(book, { title, context, columns, rows, totals, mergeColumns, compact })
  return book
}

function compactContextText(context = []) {
  const parts = []
  for (let i = 0; i < context.length; i += 2) {
    const label = context[i]
    const val = context[i + 1]
    if (val == null || val === '') continue
    if (i > 0 && ['Tất cả', 'Không giới hạn'].includes(String(val))) continue
    parts.push(label ? `${label}: ${val}` : String(val))
  }
  return parts.join(' · ')
}

function estimateLines(text, width) {
  const charsPerLine = Math.max(8, Math.floor((width || 16) - 2))
  return String(text || '').split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / charsPerLine)), 0)
}

export function addTableSheet(book, { title, context, columns, rows, totals, mergeColumns, compact }) {
  const sheet = book.addWorksheet(title)
  sheet.addRow([title])
  if (compact) {
    sheet.addRow([safeCell(compactContextText(context))])
  } else {
    sheet.addRow(context.map(safeCell))
  }
  sheet.addRow([])
  sheet.addRow(columns.map(col => col.label))
  rows.forEach(row => sheet.addRow(columns.map(col => safeCell(col.value(row) ?? null))))
  if (totals) sheet.addRow(totals)
  columns.forEach((col, index) => {
    sheet.getColumn(index + 1).width = col.width || Math.max(18, Math.min(38, col.label.length + 8))
    if (col.money) sheet.getColumn(index + 1).numFmt = '#,##0" đ"'
  })
  sheet.getRow(1).font = { bold: true, size: compact ? 14 : 16, color: { argb: 'FF315E50' } }
  sheet.getRow(4).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF315E50' } }

  if (compact && columns.length > 1) {
    sheet.mergeCells(1, 1, 1, columns.length)
    sheet.mergeCells(2, 1, 2, columns.length)
    const contextCell = sheet.getCell(2, 1)
    contextCell.font = { size: 10, color: { argb: 'FF51646B' } }
    contextCell.alignment = { vertical: 'middle', wrapText: true }
    const totalWidth = columns.reduce((sum, col) => sum + (col.width || 16), 0)
    sheet.getRow(2).height = Math.max(20, estimateLines(contextCell.value, totalWidth) * 14)
    sheet.getRow(4).font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(4).alignment = { vertical: 'middle', wrapText: true }
    const thinBorder = { style: 'thin', color: { argb: 'FFD9E2EC' } }
    rows.forEach((_row, index) => {
      const excelRow = sheet.getRow(5 + index)
      const fillArgb = index % 2 === 1 ? 'FFF2F7FB' : 'FFFFFFFF'
      let maxLines = 1
      columns.forEach((col, colIndex) => {
        const cell = excelRow.getCell(colIndex + 1)
        cell.font = { size: 10 }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } }
        cell.alignment = { vertical: 'top', wrapText: true }
        cell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder }
        maxLines = Math.max(maxLines, estimateLines(cell.value, col.width || 16))
      })
      excelRow.height = Math.max(20, maxLines * 14 + 5)
    })
    sheet.pageSetup = { fitToPage: true, fitToWidth: 1, fitToHeight: 0, orientation: 'portrait' }
  }

  if (Array.isArray(mergeColumns) && mergeColumns.length && rows.length) {
    const groups = []
    rows.forEach((row, index) => {
      const sheetRow = 5 + index
      const groupId = row._groupIndex ?? index
      const last = groups[groups.length - 1]
      if (last && last.groupId === groupId) last.endRow = sheetRow
      else groups.push({ groupId, startRow: sheetRow, endRow: sheetRow })
    })
    const thinInner = { style: 'thin', color: { argb: 'FFD9E2EC' } }
    const groupEdge = { style: 'medium', color: { argb: 'FF94A3B8' } }
    groups.forEach((group, groupOrder) => {
      const fillArgb = groupOrder % 2 === 1 ? 'FFEAF4FA' : 'FFFFFFFF'
      for (let r = group.startRow; r <= group.endRow; r += 1) {
        const excelRow = sheet.getRow(r)
        for (let c = 1; c <= columns.length; c += 1) {
          const cell = excelRow.getCell(c)
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } }
          cell.alignment = { ...(cell.alignment || {}), vertical: 'middle', wrapText: true }
          cell.border = {
            top: r === group.startRow ? groupEdge : thinInner,
            bottom: r === group.endRow ? groupEdge : thinInner,
            left: thinInner,
            right: thinInner,
          }
        }
      }
      if (group.endRow > group.startRow) {
        mergeColumns.forEach(colIndex => {
          sheet.mergeCells(group.startRow, colIndex, group.endRow, colIndex)
        })
      }
    })
  }

  if (totals) {
    sheet.lastRow.font = { bold: true }
    if (Array.isArray(mergeColumns) && mergeColumns.length) {
      sheet.lastRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2ECE9' } }
    }
  }
  sheet.views = [{ state: 'frozen', ySplit: 4 }]
  if (!compact && (!Array.isArray(mergeColumns) || !mergeColumns.length)) {
    sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + rows.length, column: columns.length } }
  }
  return sheet
}

export async function exportTable(options, filename) {
  const book = await createTableWorkbook(options)
  await downloadWorkbook(book, filename)
}

export async function downloadWorkbook(book, filename) {
  const bytes = await book.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}