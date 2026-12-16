export const paymentMethods = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'TRANSFER', label: 'Chuyển khoản' },
  { value: 'CARD', label: 'Thẻ' },
]

export const invoicePaymentMethods = [
  ...paymentMethods,
  { value: 'COD', label: 'Ship COD' },
]

export const isPaymentMethod = value => paymentMethods.some(method => method.value === value)
export const isInvoicePaymentMethod = value => invoicePaymentMethods.some(method => method.value === value)

export function paymentMethodLabel(value) {
  const normalized = String(value || '').trim().toUpperCase()
  const found = invoicePaymentMethods.find(method => method.value === normalized)
  return found ? found.label : (value || '')
}
