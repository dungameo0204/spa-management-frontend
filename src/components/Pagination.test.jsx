import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Pagination, { getPageSlots } from './Pagination'
import DataList from './DataList'

afterEach(cleanup)

it('rút gọn số trang theo chuẩn 1 ··· curr ··· N', () => {
  expect(getPageSlots(1, 3)).toEqual([1, 2, 3])
  expect(getPageSlots(1, 12)).toEqual([1, 2, 3, 'ellipsis-end', 12])
  expect(getPageSlots(12, 23)).toEqual([1, 'ellipsis-start', 11, 12, 13, 'ellipsis-end', 23])
  expect(getPageSlots(12, 12)).toEqual([1, 'ellipsis-start', 10, 11, 12])
})

it('ẩn phân trang khi danh sách chỉ có một trang', () => {
  render(<Pagination page={1} totalPages={1} onPage={vi.fn()} />)
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
})

it('hỗ trợ cả onPage và onChange, trạng thái trang hiện tại và nút mũi tên', () => {
  const onChange = vi.fn()
  render(<Pagination page={2} totalPages={3} onChange={onChange} />)
  expect(screen.getByRole('button', { name: 'Trang 2', exact: true })).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(onChange).toHaveBeenLastCalledWith(3)
  fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }))
  expect(onChange).toHaveBeenLastCalledWith(1)
  fireEvent.click(screen.getByRole('button', { name: 'Trang 3', exact: true }))
  expect(onChange).toHaveBeenLastCalledWith(3)
  onChange.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Trang 2', exact: true }))
  expect(onChange).not.toHaveBeenCalled()

  cleanup()
  const onPage = vi.fn()
  render(<Pagination page={1} totalPages={2} onPage={onPage} />)
  fireEvent.click(screen.getByRole('button', { name: 'Trang 2', exact: true }))
  expect(onPage).toHaveBeenCalledWith(2)
})

it('khóa mũi tên ở biên và không submit form cha khi chuyển trang', () => {
  const onSubmit = vi.fn(event => event.preventDefault())
  const onPage = vi.fn()
  const { rerender } = render(<form onSubmit={onSubmit}><Pagination page={1} totalPages={2} onPage={onPage} /></form>)
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(onPage).toHaveBeenCalledWith(2)
  expect(onSubmit).not.toHaveBeenCalled()
  rerender(<Pagination page={2} totalPages={2} onPage={onPage} />)
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
})

it('bấm ··· mở hộp thoại Đi tới trang và chuyển đến trang hợp lệ', () => {
  const onPage = vi.fn()
  render(<Pagination page={12} totalPages={23} onPage={onPage} />)
  const ellipses = screen.getAllByRole('button', { name: 'Chuyển nhanh đến trang' })
  expect(ellipses).toHaveLength(2)
  fireEvent.click(ellipses[0])
  const dialog = screen.getByRole('dialog', { name: 'Đi tới trang' })
  const input = within(dialog).getByLabelText('Nhập số trang')
  fireEvent.change(input, { target: { value: '18' } })
  fireEvent.submit(input.closest('form'))
  expect(onPage).toHaveBeenCalledWith(18)
  expect(screen.queryByRole('dialog', { name: 'Đi tới trang' })).not.toBeInTheDocument()
})

it('bảng dùng metadata API và chuyển trang qua component dùng chung', () => {
  const onPage = vi.fn()
  render(
    <DataList
      data={{ data: [{ id: 1, name: 'Khách A' }], total: 25, pageSize: 10, totalPages: 3 }}
      columns={[{ key: 'name', label: 'Tên' }]}
      search=""
      onSearch={vi.fn()}
      page={1}
      onPage={onPage}
    />
  )
  expect(screen.getByRole('navigation', { name: 'Phân trang' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Trang 2', exact: true }))
  expect(onPage).toHaveBeenCalledWith(2)
})
