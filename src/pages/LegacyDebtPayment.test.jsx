import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TransactionPage from './TransactionPage'
import { createResource, getRemainingDebt, getResource, listResource } from '../api/resources'

const context = vi.hoisted(() => ({ role: 'STAFF', branch: 2 }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { system_role: context.role, branch_id: 2 } }) }))
vi.mock('../components/AppShell', () => ({ useBranch: () => ({ branchId: context.branch }) }))
vi.mock('../api/resources', () => ({ listResource: vi.fn(), getResource: vi.fn(), createResource: vi.fn(), getRemainingDebt: vi.fn(), updateResource: vi.fn(), deleteResource: vi.fn() }))
vi.mock('../utils/printReceipt', () => ({ loadReceipt: vi.fn() }))

const customer = { id: 123, fullname: 'Khách hỗn hợp', total_debt: 1500000, invoice_debt: 1000000, legacy_debt: 500000 }

beforeEach(() => {
  vi.resetAllMocks()
  context.role = 'STAFF'; context.branch = 2
  listResource.mockImplementation(async resource => ({
    data: resource === 'customers'
      ? [{ id: customer.id, fullname: customer.fullname }]
      : resource === 'branches'
        ? [{ id: 2, name: 'Cơ sở Hai' }]
        : resource === 'invoices'
          ? [{ id: 12, customer_id: 123, debt_amount: 1000000 }]
          : resource === 'debts'
            ? [{ id: 9, customer_name: customer.fullname, invoice_id: null, amount: 200000, payment_date: '2026-10-30', collection_branch_name: 'Cơ sở Hai' }]
            : [],
    total: 1,
  }))
  getResource.mockImplementation(async resource => resource === 'debts'
    ? { id: 9, customer_name: customer.fullname, invoice_id: null, amount: 200000, payment_date: '2026-10-30', collection_branch_name: 'Cơ sở Hai' }
    : customer)
  getRemainingDebt.mockResolvedValue({ invoiceId: 12, remainingDebtAmount: 1000000 })
  createResource.mockResolvedValue({ debtPaymentId: 8 })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('only offers invoice-based debt collection in the create form', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const actor = userEvent.setup()
  render(<QueryClientProvider client={client}><MemoryRouter><TransactionPage resource="debts" /></MemoryRouter></QueryClientProvider>)
  await actor.click(screen.getByRole('button', { name: 'Thêm mới' }))
  await actor.click(screen.getByRole('combobox', { name: 'Tìm khách hàng' }))
  await actor.click(await screen.findByRole('option', { name: customer.fullname }))
  expect(screen.queryByLabelText('Loại thu nợ')).not.toBeInTheDocument()
  expect(await screen.findByRole('status', { name: 'Khách còn nợ sau thu' })).toBeInTheDocument()
})

it('renders historical legacy debt records as read-only without edit or delete actions', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const actor = userEvent.setup()
  render(<QueryClientProvider client={client}><MemoryRouter><TransactionPage resource="debts" /></MemoryRouter></QueryClientProvider>)
  await actor.click(await screen.findByText('Nợ cũ — không có hóa đơn'))
  await waitFor(() => expect(screen.getByText('Nợ cũ — không có hóa đơn. Chưa hỗ trợ sửa/xóa khoản thu này.')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument()
})
