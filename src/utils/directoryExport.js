import { listResource } from '../api/resources'
import { formatCurrency, formatSpaDate, today } from './format'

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
    columns: [text('name', 'Tên sản phẩm / dịch vụ'), { label: 'Loại', value: row => Number(row.is_product) === 1 ? 'Sản phẩm' : 'Dịch vụ' }, text('unit', 'Đơn vị'), number('price', 'Giá niêm yết', true), number('sale_price', 'Giá bán', true), { label: 'Là liệu trình', value: row => Number(row.is_treatment_combo) === 1 ? 'Có' : 'Không' }, number('default_sessions', 'Số buổi tự tạo'), number('next_appointment_days', 'Ngày tới lần hẹn kế tiếp')],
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
    title: 'Thu công nợ', filename: 'thu-cong-no',
    columns: [text('customer_name', 'Khách hàng'), text('invoice_id', 'Mã hóa đơn'), number('amount', 'Số tiền thu', true), text('payment_method', 'Phương thức thanh toán'), date('payment_date', 'Ngày thu'), text('collection_branch_name', 'Cơ sở thu'), text('note', 'Ghi chú')],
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
    title: 'Bán hàng & hóa đơn', filename: 'ban-hang-hoa-don',
    columns: [text('id', 'Mã hóa đơn'), text('customer_name', 'Khách hàng'), number('total_amount', 'Thành tiền', true), number('paid_amount', 'Khách thanh toán', true), number('wallet_used', 'Dùng ví', true), number('debt_amount', 'Công nợ', true), date('invoice_date', 'Ngày bán'), text('branch_name', 'Chi nhánh'), text('note', 'Ghi chú')],
  },
  consultants: {
    title: 'Doanh số tư vấn', filename: 'doanh-so-tu-van',
    columns: [text('staff_name', 'Nhân viên tư vấn'), text('customer_name', 'Khách hàng'), text('product_name', 'Sản phẩm / dịch vụ'), number('revenue_amount', 'Doanh số tư vấn', true), date('invoice_date', 'Ngày bán'), text('branch_name', 'Chi nhánh')],
  },
  'customer-bookings': {
    title: 'Khách đặt lịch', filename: 'khach-dat-lich', compact: true,
    columns: [
      {
        label: 'Lịch hẹn',
        width: 14,
        value: row => {
          const day = row.arrival_date ? formatSpaDate(row.arrival_date) : ''
          const time = row.arrival_time ? String(row.arrival_time).slice(0, 5) : ''
          const when = [time, day].filter(Boolean).join(' · ')
          const branch = row.branch_name || (row.branch_id ? `CN #${row.branch_id}` : '')
          const status = row.has_arrived ? 'Đã đến' : 'Chưa đến'
          return [when, branch, status].filter(Boolean).join('\n')
        },
      },
      {
        label: 'Khách hàng',
        width: 16,
        value: row => {
          const name = row.customer_name || row.registered_customer_name || ''
          const phone = row.customer_phone || row.registered_customer_phone || ''
          const type = row.customer_type === 'EXISTING' ? 'Khách cũ' : 'Khách mới'
          return [name, phone, type].filter(Boolean).join('\n')
        },
      },
      {
        label: 'Dịch vụ & Tư vấn',
        width: 18,
        value: row => {
          const service = row.product_name || ''
          const consultation = row.consultation_total != null && row.consultation_total !== ''
            ? `Tư vấn: ${formatCurrency(Number(row.consultation_total))}`
            : ''
          return [service, consultation].filter(Boolean).join('\n')
        },
      },
      {
        label: 'Ghi chú',
        width: 20,
        value: row => {
          const lines = []
          if (row.promotion_note) lines.push(`Ưu đãi: ${row.promotion_note}`)
          if (row.note) lines.push(`Ghi chú: ${row.note}`)
          if (row.created_at) lines.push(`Tạo: ${formatSpaDate(row.created_at)}`)
          return lines.join('\n')
        },
      },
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
  const { title, columns, mergeColumns, compact } = directoryExports[resource]
  if (resource === 'expenses') {
    const expanded = expenseExportRows(rows)
    const grandTotal = (rows || []).reduce((sum, row) => sum + Number(row.amount || 0), 0)
    const totals = (rows || []).length ? ['Tổng cộng', '', '', '', null, grandTotal] : undefined
    return { title, columns, rows: expanded, mergeColumns, totals, context: ['Ngày xuất', today(), ...context] }
  }
  return { title, columns, rows, compact, context: ['Ngày xuất', today(), ...context] }
}

export const directoryExportFilename = resource => `ROSA-${directoryExports[resource].filename}-${today()}.xlsx`