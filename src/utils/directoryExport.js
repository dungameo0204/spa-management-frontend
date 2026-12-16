import { listResource } from '../api/resources'
import { formatCurrency, formatSpaDate, today } from './format'
import { paymentMethodLabel } from './paymentMethods'

const text = (key, label) => ({ label, value: row => row[key] == null ? '' : String(row[key]) })
const number = (key, label, money = false) => ({ label, money, value: row => row[key] == null || row[key] === '' ? null : Number(row[key]) })
const date = (key, label) => ({ label, value: row => row[key] ? formatSpaDate(row[key]) : '' })

export const directoryExports = {
  staffs: {
    title: 'Hồ sơ nhân viên', filename: 'ho-so-nhan-vien',
    columns: [text('fullname', 'Họ tên'), text('phone_number', 'Số điện thoại'), text('role_name', 'Chức vụ'), text('branch_name', 'Chi nhánh'), text('address', 'Địa chỉ')],
  },
  customers: {
    title: 'Khách hàng', filename: 'khach-hang',
    columns: [text('fullname', 'Họ tên'), text('phone_number', 'Số điện thoại'), date('date_of_birth', 'Ngày sinh'), text('address', 'Địa chỉ'), number('wallet_balance', 'Số dư ví', true), number('total_debt', 'Công nợ', true), text('note', 'Ghi chú')],
  },
  products: {
    title: 'Sản phẩm & dịch vụ', filename: 'san-pham-dich-vu',
    columns: [text('name', 'Tên sản phẩm / dịch vụ'), { label: 'Loại', value: row => Number(row.is_product) === 1 ? 'Sản phẩm' : 'Dịch vụ' }, text('unit', 'Đơn vị'), number('price', 'Giá nhập', true), number('sale_price', 'Giá bán', true), { label: 'Là liệu trình', value: row => Number(row.is_treatment_combo) === 1 ? 'Có' : 'Không' }, number('default_sessions', 'Số buổi tự tạo'), number('next_appointment_days', 'Ngày tới lần hẹn kế tiếp')],
  },
  inventory: {
    title: 'Tồn kho', filename: 'ton-kho',
    columns: [text('name', 'Sản phẩm'), text('branch_name', 'Cơ sở'), number('quantity', 'Tồn kho'), text('unit', 'Đơn vị')],
  },
  treatments: {
    title: 'Thẻ liệu trình', filename: 'lieu-trinh',
    columns: [text('id', 'Mã thẻ'), text('customer_name', 'Khách hàng'), text('product_name', 'Dịch vụ'), number('total_sessions', 'Tổng số buổi'), number('remaining_sessions', 'Số buổi còn lại'), { label: 'Trạng thái', value: row => Number(row.remaining_sessions) > 0 ? 'Còn buổi' : 'Đã hoàn thành' }, date('created_at', 'Ngày tạo'), number('matching_execution_count', 'Số buổi khớp bộ lọc thực hiện'), date('latest_matching_execution_date', 'Ngày thực hiện khớp gần nhất')],
  },
  debts: {
    title: 'Thu công nợ', filename: 'thu-cong-no', compact: true,
    columns: [
      { ...text('customer_name', 'Khách hàng'), width: 18 },
      { label: 'Mã hóa đơn', width: 11, value: row => row.invoice_id == null ? 'Nợ cũ' : `#${row.invoice_id}` },
      { ...date('payment_date', 'Ngày thu'), width: 11 },
      { ...text('note', 'Ghi chú'), width: 18 },
      { label: 'Phương thức', width: 13, value: row => paymentMethodLabel(row.payment_method) },
      { ...number('amount', 'Số tiền', true), width: 14 },
      { label: 'Cơ sở', width: 14, value: row => row.collection_branch_name || row.branch_name || '' },
    ],
  },
  wallet: {
    title: 'Nạp ví khách hàng', filename: 'nap-vi-khach-hang',
    columns: [text('customer_name', 'Khách hàng'), number('paid_amount', 'Tiền nạp', true), number('bonus_amount', 'Tiền thưởng', true), number('total_received', 'Tổng nhận', true), text('payment_method', 'Phương thức thanh toán'), date('created_at', 'Ngày tạo'), text('branch_name', 'Chi nhánh'), text('note', 'Ghi chú')],
  },
  expenses: {
    title: 'Phiếu chi', filename: 'phieu-chi',
    mergeColumns: [1, 2, 3, 6],
    columns: [
      text('branch_name', 'Chi nhánh'),
      date('expense_date', 'Ngày chi'),
      text('note', 'Ghi chú'),
      text('item_expense_type', 'Nội dung khoản chi'),
      number('item_amount', 'Số tiền khoản chi', true),
      number('amount', 'Tổng số tiền', true),
    ],
  },
  imports: {
    title: 'Nhập kho', filename: 'nhap-kho',
    columns: [text('import_code', 'Mã phiếu'), text('supplier_name', 'Nhà cung cấp'), number('total_amount', 'Thành tiền', true), date('import_date', 'Ngày nhập'), text('branch_name', 'Chi nhánh'), text('note', 'Ghi chú')],
  },
  invoices: {
    title: 'Bán hàng & hóa đơn', filename: 'ban-hang-hoa-don', compact: true,
    columns: [
      {
        label: 'Khách hàng',
        width: 18,
        value: row => [row.customer_name || '', row.phone_number || ''].filter(Boolean).join('\n'),
      },
      { label: 'Mã HĐ', width: 9, value: row => row.id != null ? `#${row.id}` : '' },
      {
        label: 'Thanh toán',
        width: 24,
        value: row => {
          const lines = [`Tổng: ${formatCurrency(row.total_amount || 0)}`]
          const isCod = String(row.payment_method || '').toUpperCase() === 'COD'
          const method = paymentMethodLabel(row.payment_method)
          const paid = Number(row.paid_amount || 0)
          const wallet = Number(row.wallet_used || 0)
          const debt = Number(row.remaining_debt ?? row.debt_amount ?? 0)
          if (isCod) {
            if (row.deleted_at) lines.push('Ship COD · Đã hoàn')
            else if (debt > 0) lines.push('Ship COD · Chờ thu')
            else lines.push('Ship COD · Đã thu')
          } else if (paid > 0) {
            lines.push(`Trả: ${formatCurrency(paid)} (${method})`)
          }
          if (wallet > 0) lines.push(`Ví: ${formatCurrency(wallet)}`)
          if (debt > 0 && !row.deleted_at) lines.push(`Nợ: ${formatCurrency(debt)}`)
          return lines.join('\n')
        },
      },
      {
        label: 'Tư vấn',
        width: 28,
        value: row => (row.consultants || [])
          .map(c => `${c.staff_name || 'NV'} - ${formatCurrency(c.revenue_amount || 0)}${c.product_name ? ` - ${c.product_name}` : ''}`)
          .join('\n'),
      },
      { ...text('note', 'Ghi chú'), width: 16 },
      {
        label: 'Ngày & Cơ sở',
        width: 14,
        value: row => [row.invoice_date ? formatSpaDate(row.invoice_date) : '', row.branch_name || ''].filter(Boolean).join('\n'),
      },
    ],
  },
  consultants: {
    title: 'Doanh số tư vấn', filename: 'doanh-so-tu-van',
    columns: [text('staff_name', 'Nhân viên tư vấn'), text('customer_name', 'Khách hàng'), text('product_name', 'Sản phẩm / dịch vụ'), number('revenue_amount', 'Doanh số tư vấn', true), date('invoice_date', 'Ngày bán'), text('branch_name', 'Chi nhánh')],
  },
  'customer-bookings': {
    title: 'Khách đặt lịch', filename: 'khach-dat-lich', compact: true,
    rowFill: (row, index) => row.customer_type !== 'EXISTING' ? 'FFFFF4E0' : (index % 2 === 1 ? 'FFF2F7FB' : 'FFFFFFFF'),
    columns: [
      {
        label: 'Khách hàng',
        width: 18,
        value: row => {
          const name = row.customer_name || row.registered_customer_name || ''
          const phone = row.customer_phone || row.registered_customer_phone || ''
          const type = row.customer_type === 'EXISTING' ? 'Khách cũ' : 'Khách mới'
          return [name, phone, type].filter(Boolean).join('\n')
        },
      },
      {
        label: 'Dịch vụ',
        width: 12,
        value: row => row.product_name || '',
      },
      {
        label: 'Giờ',
        width: 6,
        value: row => row.arrival_time ? String(row.arrival_time).slice(0, 5) : '',
      },
      {
        label: 'Ghi chú',
        width: 15,
        value: row => row.note || '',
      },
      {
        label: 'Tư vấn & Ưu đãi',
        width: 21,
        value: row => {
          const lines = []
          const amt = Number(row.consultation_total || 0)
          if (amt > 0) lines.push(`Tư vấn: ${formatCurrency(amt)}`)
          if (row.promotion_note) lines.push(`Ưu đãi: ${row.promotion_note}`)
          return lines.join('\n')
        },
      },
      {
        label: 'Lịch hẹn',
        width: 12,
        value: row => {
          const day = row.arrival_date ? formatSpaDate(row.arrival_date) : ''
          const branch = row.branch_name || (row.branch_id ? `CN #${row.branch_id}` : '')
          return [day, branch].filter(Boolean).join('\n')
        },
      },
    ],
  },
  'today-treatments': {
    title: 'Khách hàng làm dịch vụ', filename: 'khach-hang-lam-dich-vu',
    mergeColumns: [1],
    rowStyle: (row, _index, colIndex) => {
      if (colIndex === 1) return { font: { bold: true, color: { argb: 'FF1E293B' } } }
      if (row._rowKind === 'parent' || row._rowKind === 'standalone') {
        return {
          fill: 'FFE6F4EF',
          font: colIndex === 2 ? { bold: true, color: { argb: 'FF1F4E43' } } : { color: { argb: 'FF1F4E43' } },
        }
      }
      return { fill: 'FFFFFFFF', font: { color: { argb: 'FF334155' } } }
    },
    columns: [
      { ...text('customer_name', 'Khách hàng'), width: 20 },
      { ...text('service_name', 'Dịch vụ'), width: 28 },
      { ...text('staffs', 'Nhân viên thực hiện'), width: 24 },
      { ...text('note', 'Ghi chú'), width: 24 },
      { ...text('signature_status', 'Chữ ký khách hàng'), width: 16 },
    ],
  },
}

// Fetch sequentially to avoid a burst of requests on large customer directories.
// Let errors propagate: never download an incomplete workbook after a failed page.
export async function loadDirectoryRows(resource, filters = {}) {
  const first = await listResource(resource, filters, 1, 100)
  const rows = [...first.data]
  for (let page = 2; page <= first.totalPages; page += 1) {
    const next = await listResource(resource, filters, page, 100)
    rows.push(...next.data)
  }
  return rows
}

export async function loadReportRows(type, filters = {}) {
  const { getReportDetails } = await import('../api/resources')
  const first = await getReportDetails(type, filters, 1, 100)
  const rows = [...first.data]
  for (let page = 2; page <= first.totalPages; page += 1) rows.push(...(await getReportDetails(type, filters, page, 100)).data)
  return rows
}

export function inventoryExportRows(products, branchId, branches = [], fallbackBranchName = '') {
  const knownBranches = new Map()
  ;(branches || []).forEach(branch => {
    if (branch?.id != null && branch?.name) knownBranches.set(Number(branch.id), branch.name)
  })
  ;(products || []).forEach(product => {
    ;(product.inventory || []).forEach(entry => {
      if (entry?.branch_id != null && entry?.branch_name && !knownBranches.has(Number(entry.branch_id))) {
        knownBranches.set(Number(entry.branch_id), entry.branch_name)
      }
    })
  })
  const branchList = [...knownBranches.entries()].map(([id, name]) => ({ id, name }))
  const targetBranches = branchId
    ? branchList.filter(branch => Number(branch.id) === Number(branchId))
    : branchList

  return (products || []).flatMap(product => {
    const inventory = product.inventory || []
    if (targetBranches.length) {
      return targetBranches.map(branch => {
        const entry = inventory.find(item => Number(item.branch_id) === Number(branch.id))
        return {
          product_id: product.id,
          branch_id: branch.id,
          name: product.name,
          unit: product.unit,
          branch_name: entry?.branch_name || branch.name,
          quantity: entry?.quantity ?? 0,
        }
      })
    }
    const entries = branchId ? inventory.filter(entry => Number(entry.branch_id) === Number(branchId)) : inventory
    if (entries.length) {
      return entries.map(entry => ({
        product_id: product.id,
        branch_id: entry.branch_id,
        name: product.name,
        unit: product.unit,
        branch_name: entry.branch_name || fallbackBranchName || (entry.branch_id ? `Cơ sở #${entry.branch_id}` : ''),
        quantity: entry.quantity ?? 0,
      }))
    }
    return [{
      product_id: product.id,
      branch_id: branchId || null,
      name: product.name,
      unit: product.unit,
      branch_name: fallbackBranchName || (branchId ? `Cơ sở #${branchId}` : ''),
      quantity: 0,
    }]
  })
}

export function expenseExportRows(vouchers = []) {
  return (vouchers || []).flatMap((voucher, voucherIndex) => {
    const items = Array.isArray(voucher.items) && voucher.items.length
      ? voucher.items
      : [{ expense_type: voucher.expense_type || '', amount: voucher.amount }]
    return items.map((item, itemIndex) => ({
      ...voucher,
      _groupIndex: voucherIndex,
      _itemIndex: itemIndex,
      item_expense_type: item.expense_type ?? '',
      item_amount: item.amount ?? null,
    }))
  })
}

export function directoryExportOptions(resource, rows, context = []) {
  const { title, columns, mergeColumns, compact, rowFill, rowStyle } = directoryExports[resource]
  if (resource === 'expenses') {
    const expanded = expenseExportRows(rows)
    const grandTotal = (rows || []).reduce((sum, row) => sum + Number(row.amount || 0), 0)
    const totals = (rows || []).length ? ['Tổng cộng', '', '', '', null, grandTotal] : undefined
    return { title, columns, rows: expanded, mergeColumns, totals, context: ['Ngày xuất', today(), ...context] }
  }
  if (resource === 'invoices') {
    const active = (rows || []).filter(row => !row.deleted_at)
    const totalAmt = active.reduce((sum, row) => sum + Number(row.total_amount || 0), 0)
    const totalPaid = active.reduce((sum, row) => sum + Number(row.paid_amount || 0), 0)
    const totalDebt = active.reduce((sum, row) => sum + Number(row.remaining_debt ?? row.debt_amount ?? 0), 0)
    const totals = (rows || []).length
      ? ['Tổng cộng', `${active.length} HĐ`, `Tổng: ${formatCurrency(totalAmt)} · Trả: ${formatCurrency(totalPaid)}${totalDebt > 0 ? ` · Nợ: ${formatCurrency(totalDebt)}` : ''}`, '', '', '']
      : undefined
    return { title, columns, rows, mergeColumns, compact, rowFill, rowStyle, totals, context: ['Ngày xuất', today(), ...context] }
  }
  if (resource === 'debts') {
    const totalDebt = (rows || []).reduce((sum, row) => sum + Number(row.amount || 0), 0)
    const totals = (rows || []).length ? ['Tổng cộng', '', '', '', '', totalDebt, ''] : undefined
    return { title, columns, rows, mergeColumns, compact, rowFill, rowStyle, totals, context: ['Ngày xuất', today(), ...context] }
  }
  return { title, columns, rows, mergeColumns, compact, rowFill, rowStyle, context: ['Ngày xuất', today(), ...context] }
}

export const directoryExportFilename = resource => `ROSA-${directoryExports[resource].filename}-${today()}.xlsx`