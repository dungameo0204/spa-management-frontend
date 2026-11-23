import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import CustomerRecordPrint from './CustomerRecordPrint'

afterEach(cleanup)

const signature = '<svg><path d="M 0 0 L 1 1" /></svg>'

const sampleRecord = {
  customer: { id: 1, profile_code: 'HS-001', profile_date: '2026-10-10', fullname: 'Nguyễn An', phone_number: '0901000000', date_of_birth: '1995-08-01', gender: 'FEMALE', address: 'Hà Nội', referral_sources: ['FACEBOOK'], skin_assessment: 'Da khô', consultation_note: 'Dưỡng ẩm\nChống nắng', total_debt: 500000, note: 'Khách da nhạy cảm, tránh mùi hương liệu' },
  timeline: [{ type: 'purchase', date: '2026-11-03', item: { invoice_item_id: 7, is_product: 0, product_name: 'Gói chữa nám', quantity: 1, unit_price: 30000000, final_price: 30000000, treatment: { children: [{ id: 13, product_name: 'Chăm sóc da', total_sessions: null }] } } }],
  invoices: [{ id: 100, invoice_date: '2026-10-01 09:00:00', paid_amount: 2000000, note: 'Khách cọc đợt 1' }], debtPayments: [{ id: 11, payment_date: '2026-10-03 09:00:00', invoice_id: 100, amount: 1000000 }],
  treatments: [{ id: 10, product_name: 'Gói chữa nám', total_sessions: null, created_at: '2026-09-01 09:00:00', histories: [{ id: 200, treatment_id: 10, execution_date: '2026-11-04 09:00:00', note: 'Bôi phục hồi', customer_signature_svg: signature, children: [{ id: 201, parent_history_id: 200, treatment_id: 11, execution_date: '2026-11-04 09:00:00', note: 'Da hơi đỏ', staffs: [{ staff_name: 'KTV Lan' }] }, { id: 202, parent_history_id: 200, treatment_id: 12, execution_date: '2026-11-04 09:00:00', staffs: [{ staff_name: 'KTV Hương' }] }] }], children: [{ id: 11, product_id: 501, product_name: 'Laser', total_sessions: 10, created_at: '2026-09-01 09:00:00', histories: [] }, { id: 12, product_id: 502, product_name: 'PNP', total_sessions: null, created_at: '2026-09-01 09:00:00', histories: [] }] }],
}

it('prints grouped child services once, customer note and payment history without internal notes or staff column', () => {
  vi.spyOn(window, 'print').mockImplementation(() => {})
  render(<CustomerRecordPrint onDone={vi.fn()} record={sampleRecord} />)

  expect(screen.getAllByText('Dịch vụ điều trị:')).toHaveLength(2)
  expect(screen.queryByText('Nội dung tư vấn')).not.toBeInTheDocument()
  expect(screen.getByText(/Chăm sóc da × Trọn gói/)).toBeInTheDocument()
  const cover = document.querySelector('.customer-record-cover')
  const advisory = document.querySelector('.customer-record-page.customer-record-advisory')
  expect(cover).toHaveTextContent('KHAI THÁC TIỀN SỬ')
  expect(cover).not.toHaveTextContent('THÔNG TIN TƯ VẤN')
  expect(advisory).toHaveTextContent('THÔNG TIN TƯ VẤN')
  const paymentDebt = document.querySelector('.customer-record-payments .customer-record-payment-debt')
  expect(paymentDebt).toHaveTextContent('Công nợ còn lại: 500.000 ₫')
  const paymentRows = document.querySelectorAll('.customer-record-payments tbody tr')
  expect(paymentRows[0]).toHaveTextContent('01/10/2026Thanh toán hóa đơn #100')
  expect(paymentRows[0]).not.toHaveTextContent('Khách cọc đợt 1')
  expect(paymentRows[1]).toHaveTextContent('03/10/2026Thanh toán bổ sung hóa đơn #100')
  const customerNote = document.querySelector('.customer-record-customer-note')
  expect(customerNote).toHaveTextContent('GHI CHÚ KHÁCH HÀNG')
  expect(customerNote).toHaveTextContent('Khách da nhạy cảm, tránh mùi hương liệu')
  const treatmentSheet = document.querySelector('.customer-record-treatment-page')
  expect(treatmentSheet.textContent.indexOf('SĐT:')).toBeLessThan(treatmentSheet.textContent.indexOf('Dịch vụ điều trị:'))
  const treatmentServiceLines = treatmentSheet.querySelectorAll('.customer-record-treatment-service .customer-record-line')
  expect(treatmentServiceLines).toHaveLength(2)
  expect(treatmentServiceLines[0]).toHaveTextContent('Dịch vụ điều trị:Dưỡng ẩm')
  expect(treatmentServiceLines[1]).toHaveTextContent('Chống nắng')
  expect(screen.queryByText('Nhân viên')).not.toBeInTheDocument()
  const headers = [...document.querySelectorAll('.customer-record-treatment-table thead th')].map(th => th.textContent)
  expect(headers).toEqual(['Ngày', 'Dịch vụ thực hiện', 'STT', 'Chữ ký KH'])
  const historyRow = document.querySelector('.customer-record-treatment-table tbody tr')
  expect(historyRow).toHaveTextContent('04/11/2026')
  expect(historyRow).toHaveTextContent('Laser (lần 1/10), PNP (lần 1/Trọn gói)')
  expect(historyRow).toHaveTextContent('1')
  expect(historyRow).not.toHaveTextContent('KTV Lan')
  expect(historyRow).not.toHaveTextContent('Bôi phục hồi')
  expect(historyRow).not.toHaveTextContent('Da hơi đỏ')
  expect(screen.getByAltText('Chữ ký khách hàng').getAttribute('src')).toContain('xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22')
})

it('includes invoice notes, customer note, treatment notes and comma-separated staff in share mode', () => {
  render(<CustomerRecordPrint onDone={vi.fn()} record={sampleRecord} mode="share" />)
  const paymentRows = document.querySelectorAll('.customer-record-payments tbody tr')
  expect(paymentRows[0]).toHaveTextContent('01/10/2026Thanh toán hóa đơn #100Ghi chú: Khách cọc đợt 1')
  expect(document.querySelector('.customer-record-customer-note')).toHaveTextContent('Khách da nhạy cảm, tránh mùi hương liệu')
  expect(screen.getByText('Nhân viên')).toBeInTheDocument()
  const headers = [...document.querySelectorAll('.customer-record-treatment-table thead th')].map(th => th.textContent)
  expect(headers).toEqual(['Ngày', 'Dịch vụ thực hiện', 'STT', 'Nhân viên', 'Chữ ký KH'])
  const historyRow = document.querySelector('.customer-record-treatment-table tbody tr')
  expect(historyRow).toHaveTextContent('Laser (lần 1/10), PNP (lần 1/Trọn gói)')
  expect(historyRow).toHaveTextContent('KTV Lan, KTV Hương')
  expect(historyRow).not.toHaveTextContent('Laser: KTV Lan')
  expect(historyRow).toHaveTextContent('Ghi chú: Bôi phục hồi')
  expect(historyRow).toHaveTextContent('Ghi chú: Da hơi đỏ')
})

it('skips the empty purchases/payments page when customer has no purchases, payments or notes', () => {
  vi.spyOn(window, 'print').mockImplementation(() => {})
  render(<CustomerRecordPrint onDone={vi.fn()} record={{ customer: { id: 2, fullname: 'Khách mới', profile_code: null, referral_sources: [] }, timeline: [], invoices: [], debtPayments: [], treatments: [] }} />)
  expect(document.querySelectorAll('.customer-record-page')).toHaveLength(3)
  expect(document.querySelector('.customer-record-page.customer-record-advisory')).toHaveTextContent('THÔNG TIN TƯ VẤN')
  expect(document.querySelector('.customer-record-page.customer-record-consultation')).toBeNull()
  expect(document.querySelector('.customer-record-code')).not.toHaveTextContent('KH-2')
  expect(document.querySelector('.customer-record-code b')).toHaveTextContent('')
})