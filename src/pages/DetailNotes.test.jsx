import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ResourcePage from './ResourcePage'
import InvoicesPage from './InvoicesPage'
import TransactionPage from './TransactionPage'
import DetailNote from '../components/DetailNote'
import { getCustomerOverview, getResource, listResource, listSkinSessions } from '../api/resources'

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 1, system_role: 'MANAGER' } }) }))
vi.mock('../components/AppShell', () => ({ useBranch: () => ({ branchId: 2 }) }))
vi.mock('../api/resources', () => ({
  listResource: vi.fn(), getResource: vi.fn(), getCustomerOverview: vi.fn(),
  createResource: vi.fn(), updateResource: vi.fn(), deleteResource: vi.fn(), restoreResource: vi.fn(),
  getReportDetails: vi.fn(), executeTreatment: vi.fn(), assignTreatmentStaffs: vi.fn(),
  listSkinSessions: vi.fn(), saveSkinSession: vi.fn(), appendSkinImages: vi.fn(),
  deleteSkinSession: vi.fn(), deleteSkinImage: vi.fn(), getSkinImage: vi.fn(),
  getRemainingDebt: vi.fn(), createLegacyDebtPayment: vi.fn(),
}))

const note = 'Khách VIP\n27/10/2026 Khách đổi 1 buổi nặn mụn thành 1 buổi peel\n28/10/2026 Khách muốn đổi lịch'
const customer = { id: 20, fullname: 'Lan', phone_number: '0900000000', wallet_balance: 0, total_debt: 0, note }

beforeEach(() => {
  vi.clearAllMocks()
  listSkinSessions.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 10, totalPages: 1 })
})
afterEach(cleanup)

function show(component) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter>{component}</MemoryRouter></QueryClientProvider>)
}

function expectMultilineNote() {
  const section = screen.getByRole('region', { name: 'Ghi chú' })
  const text = section.querySelector('p')
  expect(text.textContent).toBe(note)
  expect(text).toHaveStyle({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })
}

it('mở chi tiết khách hàng hiển thị ghi chú nhiều dòng từ hồ sơ API', async () => {
  listResource.mockImplementation(async resource => ({ data: resource === 'customers' ? [{ ...customer, note: undefined }] : [], totalPages: 1 }))
  getCustomerOverview.mockResolvedValue({ customer, timeline: [] })
  show(<ResourcePage resource="customers" />)
  const actor = userEvent.setup()
  await actor.click(await screen.findByRole('button', { name: 'Xem Lan' }))
  await screen.findByRole('region', { name: 'Ghi chú' })
  expectMultilineNote()
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getAllByText('Công nợ')).toHaveLength(1)
  expect(dialog.querySelector('.customer-identity')).toHaveTextContent(/Công nợ\s*0\s*₫/)
  expect(within(dialog).queryByLabelText('Công nợ khách hàng')).not.toBeInTheDocument()
  expect(within(dialog).queryByText('Nợ hóa đơn còn lại:')).not.toBeInTheDocument()
  expect(within(dialog).queryByText('Nợ cũ không có hóa đơn còn lại:')).not.toBeInTheDocument()
  await actor.click(within(dialog).getByRole('tab', { name: /Ảnh da/ }))
  expect(await within(dialog).findByRole('region', { name: 'Album ảnh da' })).toBeInTheDocument()
  expect(within(dialog).queryByRole('region', { name: 'Hồ sơ khách hàng' })).not.toBeInTheDocument()
})

it('mở chi tiết hóa đơn hiển thị ghi chú từ API chi tiết, giữ xuống dòng và đặt Khách hàng + Số điện thoại lên đầu', async () => {
  const invoice = { id: 15, customer_id: 20, customer_name: 'Lan', phone_number: '0900000000', branch_name: 'Cơ sở 2', total_amount: 1000, paid_amount: 1000, items: [] }
  listResource.mockImplementation(async resource => ({ data: resource === 'invoices' ? [invoice] : [], totalPages: 1 }))
  getResource.mockImplementation(async resource => resource === 'invoices' ? { ...invoice, note } : customer)
  show(<InvoicesPage />)
  await userEvent.setup().click(await screen.findByText('Lan'))
  await screen.findByRole('region', { name: 'Ghi chú' })
  const dialog = screen.getByRole('dialog')
  const labels = [...dialog.querySelectorAll('.detail-list > div > span')].map(el => el.textContent)
  const values = [...dialog.querySelectorAll('.detail-list > div > strong')].map(el => el.textContent)
  expect(labels.slice(0, 2)).toEqual(['Khách hàng', 'Số điện thoại'])
  expect(values.slice(0, 2)).toEqual(['Lan', '0900000000'])
  expect(within(dialog).getByRole('region', { name: 'Ghi chú' })).toBeInTheDocument()
  expectMultilineNote()
})

it.each([
  ['debts', { id: 9, amount: 500000, payment_method: 'CASH', payment_date: '2026-12-10', created_at: '2026-12-10', branch_name: 'CS 1', collection_branch_name: 'CS 1', customer_name: 'Lan', phone_number: '0900000000', invoice_id: 12 }],
  ['wallet', { id: 10, paid_amount: 1000000, bonus_amount: 100000, total_received: 1100000, payment_method: 'TRANSFER', created_at: '2026-12-10', branch_name: 'CS 1', customer_name: 'Lan', phone_number: '0900000000' }],
])('mở chi tiết %s đặt Khách hàng và Số điện thoại lên đầu', async (resource, record) => {
  listResource.mockImplementation(async name => ({ data: name === resource ? [record] : [], totalPages: 1, total: 1 }))
  getResource.mockResolvedValue(record)
  show(<TransactionPage resource={resource} />)
  await userEvent.setup().click(await screen.findByText('Lan'))
  const dialog = await screen.findByRole('dialog')
  const labels = [...dialog.querySelectorAll('.detail-list > div > span')].map(el => el.textContent)
  const values = [...dialog.querySelectorAll('.detail-list > div > strong')].map(el => el.textContent)
  expect(labels.slice(0, 2)).toEqual(['Khách hàng', 'Số điện thoại'])
  expect(values.slice(0, 2)).toEqual(['Lan', '0900000000'])
})

it.each([undefined, null, '', '  \n  '])('không hiển thị mục ghi chú rỗng: %s', note => {
  render(<DetailNote note={note} />)
  expect(screen.queryByRole('region', { name: 'Ghi chú' })).not.toBeInTheDocument()
})

it('ghi chú chứa thẻ HTML chỉ hiển thị như văn bản', () => {
  const { container } = render(<DetailNote note={'<script>alert(1)</script>\n<strong>VIP</strong>'} />)
  expect(container.querySelector('script')).toBeNull()
  expect(container.querySelector('strong')).toBeNull()
  expect(container.querySelector('p').textContent).toBe('<script>alert(1)</script>\n<strong>VIP</strong>')
})