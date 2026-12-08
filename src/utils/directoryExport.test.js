import { beforeEach, expect, it, vi } from 'vitest'
import { listResource } from '../api/resources'
import { directoryExportOptions, inventoryExportRows, loadDirectoryRows, loadReportRows } from './directoryExport'
import { createTableWorkbook } from './exportTable'

vi.mock('../api/resources', () => ({ listResource: vi.fn(), getReportDetails: vi.fn() }))
beforeEach(() => vi.resetAllMocks())

it('loads every page with identical filters, including an API-capped page size', async () => {
  listResource.mockImplementation(async (_, filters, page) => ({ data: [{ id: page, name: filters.search }], totalPages: 3, pageSize: 1 }))
  const filters = { search: 'Lan', branchId: 2 }
  expect(await loadDirectoryRows('customers', filters)).toEqual([1, 2, 3].map(id => ({ id, name: 'Lan' })))
  expect(listResource.mock.calls).toEqual([1, 2, 3].map(page => ['customers', filters, page, 100]))
})

it('does not return partial data when a later page fails', async () => {
  listResource.mockResolvedValueOnce({ data: [{ id: 1 }], totalPages: 2 }).mockRejectedValueOnce(new Error('Mất kết nối'))
  await expect(loadDirectoryRows('products')).rejects.toThrow('Mất kết nối')
})

it('handles an empty directory', async () => {
  listResource.mockResolvedValue({ data: [], totalPages: 0 })
  expect(await loadDirectoryRows('customers')).toEqual([])
  expect(listResource).toHaveBeenCalledTimes(1)
})

it('loads every consultant-report page with the selected date range and branch', async () => {
  const { getReportDetails } = await import('../api/resources')
  getReportDetails.mockImplementation(async (_, filters, page) => ({ data: [{ id: page, branch: filters.branchId }], totalPages: 2 }))
  const filters = { startDate: '2026-10-01', endDate: '2026-10-31', branchId: 2 }
  expect(await loadReportRows('consultants', filters)).toEqual([{ id: 1, branch: 2 }, { id: 2, branch: 2 }])
  expect(getReportDetails.mock.calls).toEqual([1, 2].map(page => ['consultants', filters, page, 100]))
})

it('flattens stock by branch with real branch names and zero stock for missing branches', () => {
  const products = [{ id: 1, name: 'Kem', unit: 'Hộp', inventory: [{ branch_id: 1, branch_name: 'A', quantity: '5' }, { branch_id: 2, branch_name: 'B', quantity: 0 }] }, { id: 2, name: 'Sữa', unit: 'Chai' }]
  const branches = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]
  expect(inventoryExportRows(products, '2', branches)).toEqual([
    { product_id: 1, branch_id: 2, name: 'Kem', unit: 'Hộp', branch_name: 'B', quantity: 0 },
    { product_id: 2, branch_id: 2, name: 'Sữa', unit: 'Chai', branch_name: 'B', quantity: 0 },
  ])
  expect(inventoryExportRows(products, null, branches)).toEqual([
    { product_id: 1, branch_id: 1, name: 'Kem', unit: 'Hộp', branch_name: 'A', quantity: '5' },
    { product_id: 1, branch_id: 2, name: 'Kem', unit: 'Hộp', branch_name: 'B', quantity: 0 },
    { product_id: 2, branch_id: 1, name: 'Sữa', unit: 'Chai', branch_name: 'A', quantity: 0 },
    { product_id: 2, branch_id: 2, name: 'Sữa', unit: 'Chai', branch_name: 'B', quantity: 0 },
  ])
})

it('writes real customer Excel cells with phone text, numeric money, date and safe text', async () => {
  const book = await createTableWorkbook(directoryExportOptions('customers', [{ fullname: '=HYPERLINK("bad")', phone_number: '0901234567', date_of_birth: '1990-05-02', wallet_balance: '120000', total_debt: '0' }], ['Tìm kiếm', 'Lan']))
  const sheet = book.worksheets[0]
  expect(sheet.getCell('A5').value).toBe('\'=HYPERLINK("bad")')
  expect(sheet.getCell('B5').value).toBe('0901234567')
  expect(sheet.getCell('C5').value).toBe('02/05/1990')
  expect(sheet.getCell('E5').value).toBe(120000)
  expect(sheet.getCell('F5').value).toBe(0)
  expect(sheet.getCell('E5').numFmt).toBe('#,##0" đ"')
  expect((await book.xlsx.writeBuffer()).byteLength).toBeGreaterThan(0)
}, 30000)

it('exports product types, treatment flags and prices as the appropriate cell types', () => {
  const options = directoryExportOptions('products', [])
  const row = { name: 'Laser', is_product: '0', price: '1000000', sale_price: '800000', is_treatment_combo: '1', default_sessions: '5' }
  expect(options.columns.map(col => col.value(row))).toEqual(['Laser', 'Dịch vụ', '', 1000000, 800000, 'Có', 5, null])
})

it('exports both active and completed treatment cards, preserving execution-filter metadata', () => {
  const options = directoryExportOptions('treatments', [])
  const rows = [{ id: 1, customer_name: 'Lan', product_name: 'Laser', total_sessions: '5', remaining_sessions: '2', created_at: '2026-10-01', matching_execution_count: '3', latest_matching_execution_date: '2026-10-16' }, { id: 2, remaining_sessions: 0 }]
  expect(options.columns.map(col => col.value(rows[0]))).toEqual(['1', 'Lan', 'Laser', 5, 2, 'Còn buổi', '01/10/2026', 3, '16/10/2026'])
  expect(options.columns[5].value(rows[1])).toBe('Đã hoàn thành')
})

it('defines numeric VND cells for transactional, invoice and consultant exports', () => {
  for (const resource of ['debts', 'wallet', 'expenses', 'imports', 'invoices', 'consultants']) {
    const moneyColumns = directoryExportOptions(resource, []).columns.filter(column => column.money)
    expect(moneyColumns.length).toBeGreaterThan(0)
    expect(moneyColumns.every(column => column.money)).toBe(true)
  }
})

it('exports customer bookings into compact mobile-friendly columns in requested order', async () => {
  const row = {
    id: 15, customer_type: 'EXISTING', registered_customer_name: 'Lan', registered_customer_phone: '0901234567',
    arrival_date: '2026-11-22', arrival_time: '09:30:00', branch_name: 'ROSA CLINIC', product_name: 'Chăm sóc da',
    has_arrived: 1, consultation_total: '1500000', promotion_note: 'Ưu đãi tháng 11', note: 'Khách yêu cầu phòng riêng',
    created_at: '2026-11-20',
  }
  const emptyNoteRow = { ...row, promotion_note: '', note: '' }
  const options = directoryExportOptions('customer-bookings', [row, emptyNoteRow], ['Tìm kiếm', 'Tất cả', 'Từ ngày', '2026-11-22'])
  expect(options.compact).toBe(true)
  expect(options.columns.map(col => col.label)).toEqual(['Khách hàng', 'Dịch vụ', 'Giờ', 'Ghi chú', 'Tư vấn & Ưu đãi', 'Lịch hẹn'])
  expect(options.columns.map(col => col.value(row))).toEqual([
    'Lan\n0901234567\nKhách cũ',
    'Chăm sóc da',
    '09:30',
    'Khách yêu cầu phòng riêng',
    'Tư vấn: 1.500.000\u00a0₫\nƯu đãi: Ưu đãi tháng 11',
    '22/11/2026\nROSA CLINIC',
  ])
  expect(options.columns[3].value(emptyNoteRow)).toBe('')
  const book = await createTableWorkbook(options)
  const sheet = book.worksheets[0]
  expect(sheet.columnCount).toBe(6)
  expect(sheet.autoFilter).toBeFalsy()
  expect(sheet.getCell('A5').alignment.wrapText).toBe(true)
  expect(sheet.pageSetup.fitToWidth).toBe(1)
})