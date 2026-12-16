import { getResource } from '../api/resources'
import { directoryExportOptions, loadDirectoryRows } from './directoryExport'
import { addTableSheet, downloadWorkbook } from './exportTable'
import { formatCurrency, formatSpaDate, today } from './format'
import { paymentMethodLabel } from './paymentMethods'
import { todayTreatmentRows, treatmentCards } from './todayTreatments'

function customerKey(id, name) {
  if (id != null && id !== '') return `id:${Number(id)}`
  return `name:${String(name || '').trim().toLocaleLowerCase('vi-VN')}`
}

function buildTodayTreatmentExportRows(cards, details, viewDate, branchId) {
  const viewingToday = viewDate === today()
  const detailResults = details.map(data => ({ data }))
  const rows = todayTreatmentRows(cards, detailResults, viewDate, branchId, viewingToday)
  const blocks = []
  let currentBlock = null
  for (const row of rows) {
    if (row.group) {
      currentBlock = { groupRow: row, childRows: [] }
      blocks.push(currentBlock)
    } else if (currentBlock && row.child) {
      currentBlock.childRows.push(row)
    } else {
      currentBlock = null
      blocks.push({ groupRow: null, childRows: [row] })
    }
  }
  const customerGroupMap = new Map()
  for (const block of blocks) {
    const leadCard = block.groupRow?.card || block.childRows[0]?.card
    const key = customerKey(leadCard?.customer_id, leadCard?.customer_name)
    let group = customerGroupMap.get(key)
    if (!group) {
      group = { key, customerId: leadCard?.customer_id, customerName: leadCard?.customer_name || '', blocks: [] }
      customerGroupMap.set(key, group)
    }
    group.blocks.push(block)
  }
  const customerGroups = [...customerGroupMap.values()]
  const exportRows = customerGroups.flatMap((group, groupIndex) => group.blocks.flatMap(block => {
    const items = []
    if (block.groupRow) {
      const g = block.groupRow
      const executedChildren = block.childRows.filter(r => Boolean(r.history))
      if (!executedChildren.length) return items
      const signed = Boolean(g.history?.customer_signature_svg || g.history?.customer_signed_at)
      items.push({
        _groupIndex: groupIndex,
        _rowKind: 'parent',
        customer_id: group.customerId,
        customer_name: group.customerName,
        service_name: g.groupTitle || g.card.product_name,
        staffs: '',
        note: g.history?.note || '',
        signature_status: g.sessions?.length ? (signed ? 'Đã ký' : 'Chưa ký') : '',
      })
      executedChildren.forEach(r => {
        const staffNames = (r.history?.staffs || [])
          .map(s => s.staff_deleted_at ? `${s.staff_name || 'NV'} (đã xóa)` : (s.staff_name || ''))
          .filter(Boolean)
          .join(', ')
        items.push({
          _groupIndex: groupIndex,
          _rowKind: 'child',
          customer_id: group.customerId,
          customer_name: group.customerName,
          service_name: `↳ ${r.card.product_name}`,
          staffs: staffNames,
          note: '',
          signature_status: '',
        })
      })
    } else {
      block.childRows.filter(r => Boolean(r.history)).forEach(r => {
        const signed = Boolean(r.history?.customer_signature_svg || r.history?.customer_signed_at)
        const staffNames = (r.history?.staffs || [])
          .map(s => s.staff_deleted_at ? `${s.staff_name || 'NV'} (đã xóa)` : (s.staff_name || ''))
          .filter(Boolean)
          .join(', ')
        items.push({
          _groupIndex: groupIndex,
          _rowKind: 'standalone',
          customer_id: group.customerId,
          customer_name: group.customerName,
          service_name: r.card.product_name,
          staffs: staffNames,
          note: r.history?.note || '',
          signature_status: signed ? 'Đã ký' : 'Chưa ký',
        })
      })
    }
    return items
  }))
  return exportRows
}

export function buildDailySummaryRows({ bookings = [], treatmentRows = [], invoices = [], debts = [] }) {
  const map = new Map()
  const ensure = (id, name, phone, customerType) => {
    const key = customerKey(id, name)
    let entry = map.get(key)
    if (!entry) {
      entry = {
        key,
        customer_name: name || '',
        customer_phone: phone || '',
        customer_type: customerType || 'EXISTING',
        services: new Set(),
        times: new Set(),
        notes: new Set(),
        consultations: new Set(),
        payments: [],
        staffs: new Set(),
        remarks: new Set(),
      }
      map.set(key, entry)
    } else {
      if (!entry.customer_name && name) entry.customer_name = name
      if (!entry.customer_phone && phone) entry.customer_phone = phone
      if (customerType && customerType !== 'EXISTING') entry.customer_type = customerType
    }
    return entry
  }

  bookings.forEach(b => {
    const entry = ensure(b.customer_id, b.customer_name || b.registered_customer_name, b.customer_phone || b.registered_customer_phone, b.customer_type)
    if (b.product_name) entry.services.add(b.product_name)
    if (b.arrival_time) entry.times.add(String(b.arrival_time).slice(0, 5))
    if (b.note) entry.notes.add(b.note)
    const amt = Number(b.consultation_total || 0)
    if (amt > 0) entry.consultations.add(`Tư vấn: ${formatCurrency(amt)}`)
    if (b.promotion_note) entry.consultations.add(`Ưu đãi: ${b.promotion_note}`)
  })

  treatmentRows.forEach(t => {
    const entry = ensure(t.customer_id, t.customer_name, '', 'EXISTING')
    if (t.service_name) entry.services.add(t.service_name)
    if (t.staffs) t.staffs.split(',').map(s => s.trim()).filter(Boolean).forEach(s => entry.staffs.add(s))
    if (t.note) entry.notes.add(t.note)
    if (t.signature_status) entry.remarks.add(`Ký: ${t.signature_status}`)
  })

  invoices.forEach(inv => {
    const entry = ensure(inv.customer_id, inv.customer_name, inv.phone_number, 'EXISTING')
    const paid = Number(inv.paid_amount || 0)
    const wallet = Number(inv.wallet_used || 0)
    const debt = Number(inv.remaining_debt ?? inv.debt_amount ?? 0)
    const method = paymentMethodLabel(inv.payment_method)
    const parts = [`HĐ #${inv.id}: ${formatCurrency(inv.total_amount || 0)}`]
    if (paid > 0) parts.push(`Trả ${formatCurrency(paid)} (${method})`)
    if (wallet > 0) parts.push(`Ví ${formatCurrency(wallet)}`)
    if (debt > 0) parts.push(`Nợ ${formatCurrency(debt)}`)
    entry.payments.push(parts.join(' · '))
    if (inv.note) entry.notes.add(inv.note)
    if (String(inv.payment_method || '').toUpperCase() === 'COD' && debt > 0) entry.remarks.add('Ship COD · Chờ thu')
  })

  debts.forEach(d => {
    const entry = ensure(d.customer_id, d.customer_name, d.phone_number, 'EXISTING')
    const method = paymentMethodLabel(d.payment_method)
    entry.payments.push(`Thu nợ${d.invoice_id ? ` #${d.invoice_id}` : ''}: ${formatCurrency(d.amount || 0)} (${method})`)
    if (d.note) entry.notes.add(d.note)
  })

  return [...map.values()].sort((a, b) => {
    const aNew = a.customer_type !== 'EXISTING' ? 1 : 0
    const bNew = b.customer_type !== 'EXISTING' ? 1 : 0
    if (aNew !== bNew) return aNew - bNew
    const aTime = [...a.times][0] || '99:99'
    const bTime = [...b.times][0] || '99:99'
    return aTime.localeCompare(bTime) || a.customer_name.localeCompare(b.customer_name, 'vi')
  })
}

export async function exportDailySummaryReport({ date, branchId, manager }) {
  const reportDate = date || today()
  const branchParam = branchId ? { branchId } : {}
  const debtBranchParam = branchId ? { [manager ? 'branchId' : 'collectionBranchId']: branchId } : {}

  const [bookings, invoices, debts, executedCards] = await Promise.all([
    loadDirectoryRows('bookings', { startDate: reportDate, endDate: reportDate, ...branchParam }),
    loadDirectoryRows('invoices', { startDate: reportDate, endDate: reportDate, ...branchParam }),
    loadDirectoryRows('debts', { startDate: reportDate, endDate: reportDate, ...debtBranchParam }),
    loadDirectoryRows('treatments', { executionStartDate: reportDate, executionEndDate: reportDate }),
  ])

  const details = await Promise.all(
    executedCards.map(card => (
      treatmentCards(card).every(item => Array.isArray(item.histories))
        ? Promise.resolve(card)
        : getResource('treatments', card.id)
    ))
  )

  const treatmentRows = buildTodayTreatmentExportRows(executedCards, details, reportDate, branchId)
  const summaryRows = buildDailySummaryRows({ bookings, treatmentRows, invoices, debts })

  const ExcelJS = (await import('exceljs')).default
  const book = new ExcelJS.Workbook()
  book.creator = 'ROSA'

  const context = ['Ngày báo cáo', formatSpaDate(reportDate), 'Mã cơ sở', branchId || 'Tất cả']

  // Sheet 1: Tổng hợp ngày (đúng 8 cột mẫu của khách)
  addTableSheet(book, {
    title: 'Tổng hợp ngày',
    compact: true,
    rowFill: (row, index) => row.customer_type !== 'EXISTING' ? 'FFFFF4E0' : (index % 2 === 1 ? 'FFF2F7FB' : 'FFFFFFFF'),
    context: ['Ngày xuất', today(), ...context],
    columns: [
      {
        label: 'Khách hàng',
        width: 18,
        value: r => [r.customer_name, r.customer_phone, r.customer_type === 'EXISTING' ? 'Khách cũ' : 'Khách mới'].filter(Boolean).join('\n'),
      },
      { label: 'Dịch vụ', width: 18, value: r => [...r.services].join('\n') },
      { label: 'Giờ', width: 6, value: r => [...r.times].join('\n') },
      { label: 'Ghi chú', width: 16, value: r => [...r.notes].join('\n') },
      { label: 'Tư vấn & Ưu đãi', width: 20, value: r => [...r.consultations].join('\n') },
      { label: 'Thanh Toán', width: 24, value: r => r.payments.join('\n') },
      { label: 'Nhân Viên', width: 16, value: r => [...r.staffs].join('\n') },
      { label: 'Lưu ý', width: 14, value: r => [...r.remarks].join('\n') },
    ],
    rows: summaryRows,
  })

  // Sheet 2-5: 4 bảng chi tiết đồng bộ
  addTableSheet(book, directoryExportOptions('customer-bookings', bookings, context))
  addTableSheet(book, directoryExportOptions('today-treatments', treatmentRows, context))
  addTableSheet(book, directoryExportOptions('invoices', invoices, context))
  addTableSheet(book, directoryExportOptions('debts', debts, context))

  await downloadWorkbook(book, `ROSA-bao-cao-ngay-${reportDate}.xlsx`)
  return { count: summaryRows.length }
}
