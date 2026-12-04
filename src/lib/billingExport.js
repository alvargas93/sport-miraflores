// Exportación del listado de facturación mensual a Excel y PDF.
// Las librerías se cargan bajo demanda (import dinámico) para no engordar el bundle principal.
//
// rows: [{ name, email, bono, maxClasses, used, sport, price }]
// month: 'YYYY-MM-01'   ·   monthText: 'diciembre de 2026'

const TEAL = '077A7A'
const BONO_ORDER = ['Bono 5', 'Bono 10', 'Bono 15', 'Ilimitado']

function fileBase(month) {
  return `Facturacion_${month.slice(0, 7)}`
}

function generatedAt() {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date())
}

function eur(n) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(n)
}

// Resumen por bono y por deporte (orden estable: bonos conocidos primero)
export function summarize(rows) {
  const group = (key) => {
    const map = new Map()
    for (const r of rows) {
      const g = map.get(r[key]) ?? { label: r[key], count: 0, revenue: 0, price: r.price }
      g.count += 1
      g.revenue += r.price
      map.set(r[key], g)
    }
    return [...map.values()]
  }
  const byBono = group('bono').sort((a, b) => {
    const ia = BONO_ORDER.indexOf(a.label), ib = BONO_ORDER.indexOf(b.label)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.label.localeCompare(b.label)
  })
  const bySport = group('sport').sort((a, b) => b.count - a.count)
  const total = rows.reduce((s, r) => s + r.price, 0)
  return { byBono, bySport, total }
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportBillingExcel(rows, month, monthText) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const font = { name: 'Arial', size: 10 }
  const headerStyle = (cell) => {
    cell.font = { ...font, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + TEAL } }
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
  }
  const EUR_FMT = '#,##0.00 "€"'

  // ── Hoja 1: listado ──
  const ws = wb.addWorksheet('Socios')
  ws.columns = [
    { width: 30 }, { width: 36 }, { width: 12 }, { width: 15 }, { width: 14 }, { width: 20 }, { width: 13 },
  ]
  ws.getCell('A1').value = `Sport Miraflores · Socios con bono · ${monthText}`
  ws.getCell('A1').font = { ...font, size: 14, bold: true }
  ws.getCell('A2').value = `Generado el ${generatedAt()}. Solo socios (los bonos de admins no se facturan). Importe = precio del bono asignado ese mes.`
  ws.getCell('A2').font = { ...font, size: 9, italic: true, color: { argb: 'FF7A7A7A' } }

  const headers = ['Nombre', 'Email', 'Bono', 'Clases del bono', 'Clases usadas', 'Deporte asignado', 'Importe (€)']
  const hRow = ws.getRow(4)
  headers.forEach((h, i) => { hRow.getCell(i + 1).value = h; headerStyle(hRow.getCell(i + 1)) })

  const first = 5
  rows.forEach((r, i) => {
    const row = ws.getRow(first + i)
    row.values = [r.name, r.email, r.bono, r.maxClasses ?? 'Ilimitado', r.used, r.sport, r.price]
    row.eachCell((c) => { c.font = font })
    row.getCell(4).alignment = { horizontal: 'center' }
    row.getCell(5).alignment = { horizontal: 'center' }
    row.getCell(7).numFmt = EUR_FMT
  })
  const last = first + Math.max(rows.length, 1) - 1
  const totalRow = ws.getRow(last + 1)
  totalRow.getCell(1).value = 'TOTAL'
  totalRow.getCell(2).value = { formula: `COUNTA(A${first}:A${last})&" socios"`, result: `${rows.length} socios` }
  totalRow.getCell(7).value = { formula: `SUM(G${first}:G${last})`, result: rows.reduce((s, r) => s + r.price, 0) }
  totalRow.getCell(7).numFmt = EUR_FMT
  for (let c = 1; c <= 7; c++) {
    const cell = totalRow.getCell(c)
    cell.font = { ...font, bold: true }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9F2F2' } }
  }
  ws.views = [{ state: 'frozen', ySplit: 4 }]
  if (rows.length > 0) ws.autoFilter = { from: 'A4', to: `G${last}` }

  // ── Hoja 2: resumen (con fórmulas sobre el listado) ──
  const { byBono, bySport } = summarize(rows)
  const rs = wb.addWorksheet('Resumen')
  rs.columns = [{ width: 22 }, { width: 12 }, { width: 10 }, { width: 15 }]
  rs.getCell('A1').value = `Resumen · ${monthText}`
  rs.getCell('A1').font = { ...font, size: 14, bold: true }
  const S = `Socios!$`
  const block = (startRow, title, items, col, withPrice) => {
    const h = rs.getRow(startRow)
    ;[title, withPrice ? 'Precio (€)' : '', 'Socios', 'Ingresos (€)'].forEach((t, i) => { h.getCell(i + 1).value = t; headerStyle(h.getCell(i + 1)) })
    items.forEach((it, i) => {
      const r = rs.getRow(startRow + 1 + i)
      r.getCell(1).value = it.label
      if (withPrice) { r.getCell(2).value = it.price; r.getCell(2).numFmt = EUR_FMT }
      r.getCell(3).value = { formula: `COUNTIF(${S}${col}$${first}:$${col}$${last},A${startRow + 1 + i})`, result: it.count }
      r.getCell(4).value = { formula: `SUMIF(${S}${col}$${first}:$${col}$${last},A${startRow + 1 + i},${S}G$${first}:$G$${last})`, result: it.revenue }
      r.getCell(4).numFmt = EUR_FMT
      r.eachCell((c) => { c.font = font })
    })
    const end = startRow + items.length
    const t = rs.getRow(end + 1)
    t.getCell(1).value = 'TOTAL'
    t.getCell(3).value = { formula: `SUM(C${startRow + 1}:C${end})`, result: items.reduce((s, x) => s + x.count, 0) }
    t.getCell(4).value = { formula: `SUM(D${startRow + 1}:D${end})`, result: items.reduce((s, x) => s + x.revenue, 0) }
    t.getCell(4).numFmt = EUR_FMT
    t.eachCell((c) => { c.font = { ...font, bold: true } })
    return end + 1
  }
  const afterBono = block(3, 'Bono', byBono, 'C', true)
  block(afterBono + 2, 'Deporte asignado', bySport, 'F', false)

  const buffer = await wb.xlsx.writeBuffer()
  download(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${fileBase(month)}.xlsx`,
  )
}

export async function exportBillingPdf(rows, month, monthText) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const teal = [7, 122, 122]
  const { byBono, bySport, total } = summarize(rows)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(`Sport Miraflores · Facturación ${monthText}`, 14, 16)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(120)
  doc.text(`Generado el ${generatedAt()}. Solo socios (los bonos de admins no se facturan).`, 14, 22)
  doc.setTextColor(0)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(`Total: ${eur(total)}  ·  ${rows.length} socios`, 14, 30)

  const summaryOpts = {
    theme: 'grid',
    headStyles: { fillColor: teal, textColor: 255 },
    styles: { fontSize: 9 },
    columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' } },
    tableWidth: 125,
  }
  autoTable(doc, {
    ...summaryOpts,
    startY: 34,
    margin: { left: 14 },
    head: [['Bono', 'Socios', 'Ingresos']],
    body: byBono.map((b) => [`${b.label} (${eur(b.price)})`, b.count, eur(b.revenue)]),
    foot: [['TOTAL', { content: rows.length, styles: { halign: 'center' } }, { content: eur(total), styles: { halign: 'right' } }]],
    footStyles: { fillColor: [217, 242, 242], textColor: 0, fontStyle: 'bold' },
  })
  const bonoTableEnd = doc.lastAutoTable.finalY
  autoTable(doc, {
    ...summaryOpts,
    startY: 34,
    margin: { left: 158 },
    head: [['Deporte asignado', 'Socios', 'Ingresos']],
    body: bySport.map((s) => [s.label, s.count, eur(s.revenue)]),
  })

  autoTable(doc, {
    startY: Math.max(bonoTableEnd, doc.lastAutoTable.finalY) + 8,
    showFoot: 'lastPage',
    theme: 'striped',
    headStyles: { fillColor: teal, textColor: 255 },
    styles: { fontSize: 8, cellPadding: 1.5 },
    columnStyles: { 3: { halign: 'center' }, 4: { halign: 'center' }, 6: { halign: 'right' } },
    head: [['Nombre', 'Email', 'Bono', 'Clases bono', 'Usadas', 'Deporte', 'Importe']],
    body: rows.map((r) => [r.name, r.email, r.bono, r.maxClasses ?? 'Ilimitado', r.used, r.sport, eur(r.price)]),
    foot: [['TOTAL', `${rows.length} socios`, '', '', '', '', { content: eur(total), styles: { halign: 'right' } }]],
    footStyles: { fillColor: [217, 242, 242], textColor: 0, fontStyle: 'bold' },
    didDrawPage: () => {
      const page = doc.internal.getCurrentPageInfo().pageNumber
      doc.setFontSize(8)
      doc.setTextColor(120)
      doc.text(`Página ${page}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' })
      doc.setTextColor(0)
    },
  })

  doc.save(`${fileBase(month)}.pdf`)
}
