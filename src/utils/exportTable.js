const safeCell = value => typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value

export async function createTableWorkbook({ title, context, columns, rows, totals, mergeColumns }) {
  const ExcelJS = (await import('exceljs')).default
  const book = new ExcelJS.Workbook()
  book.creator = 'ROSA'
  addTableSheet(book, { title, context, columns, rows, totals, mergeColumns })
  return book
}

export function addTableSheet(book, { title, context, columns, rows, totals, mergeColumns }) {
  const sheet = book.addWorksheet(title)
  sheet.addRow([title])
  sheet.addRow(context.map(safeCell))
  sheet.addRow([])
  sheet.addRow(columns.map(col => col.label))
  rows.forEach(row => sheet.addRow(columns.map(col => safeCell(col.value(row) ?? null))))
  if (totals) sheet.addRow(totals)
  columns.forEach((col, index) => {
    sheet.getColumn(index + 1).width = Math.max(18, Math.min(38, col.label.length + 8))
    if (col.money) sheet.getColumn(index + 1).numFmt = '#,##0" đ"'
  })
  sheet.getRow(1).font = { bold: true, size: 16, color: { argb: 'FF315E50' } }
  sheet.getRow(4).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF315E50' } }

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
  if (!Array.isArray(mergeColumns) || !mergeColumns.length) {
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