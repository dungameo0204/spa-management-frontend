import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TodayTreatments from './TodayTreatments'
import { getDailyTreatments, listResource } from '../api/resources'

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { system_role: 'MANAGER', branch_id: 1 } }) }))
vi.mock('./AppShell', () => ({ useBranch: () => ({ branchId: 1 }) }))
vi.mock('./RoleStaffPicker', () => ({ default: () => <div>Chọn nhân viên</div> }))
vi.mock('../api/resources', () => ({
  getDailyTreatments: vi.fn(),
  listResource: vi.fn(),
  executeTreatment: vi.fn(),
  assignTreatmentStaffs: vi.fn(),
  undoTreatmentExecution: vi.fn(),
}))

afterEach(() => vi.clearAllMocks())

it('loads a historical day with the dedicated daily treatments API', async () => {
  listResource.mockResolvedValue({ data: [], totalPages: 1 })
  getDailyTreatments.mockImplementation(async (filters = {}) => {
    if (filters.date === '2026-10-20') {
      return {
        data: [
          {
            card: { id: 10, customer_name: 'Khách A', product_name: 'Laser', remaining_sessions: 1, branch_id: 1 },
            history: { id: 50, execution_date: '2026-10-20', branch_id: 1, staffs: [{ staff_name: 'Lan' }] },
            multiple: false,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      }
    }
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 1 }
  })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TodayTreatments /></QueryClientProvider>)
  fireEvent.change(screen.getByLabelText('Ngày xem'), { target: { value: '2026-10-20' } })
  await waitFor(() => expect(getDailyTreatments).toHaveBeenCalledWith({ date: '2026-10-20', branchId: 1 }, 1, 50))
  expect(await screen.findByText('Laser')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sửa nhân viên Khách A - Laser' })).toHaveTextContent('Lan')
})

it('uses card branch + today without extra branch/date inputs and lets unchecking cancel', async () => {
  listResource.mockResolvedValue({ data: [], totalPages: 1 })
  getDailyTreatments.mockResolvedValue({
    data: [
      {
        card: { id: 11, customer_id: 2, customer_name: 'Khách B', product_name: 'Tàn nhang', remaining_sessions: 2, branch_id: 2 },
        history: null,
        multiple: false,
      },
    ],
    total: 1,
    page: 1,
    pageSize: 50,
    totalPages: 1,
  })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TodayTreatments /></QueryClientProvider>)
  const checkbox = await screen.findByRole('checkbox', { name: 'Đã làm Khách B - Tàn nhang' })
  fireEvent.click(checkbox)
  expect(await screen.findByText('Chọn nhân viên')).toBeInTheDocument()
  expect(screen.queryByLabelText('Cơ sở thực hiện')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Ngày thực hiện')).not.toBeInTheDocument()
  fireEvent.click(checkbox)
  await waitFor(() => expect(screen.queryByText('Chọn nhân viên')).not.toBeInTheDocument())
})
