import { formatCurrency } from './format'

export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'TRANSFER', label: 'Chuyển khoản' },
  { value: 'CARD', label: 'Thẻ' },
]

export function normalizePaymentMethod(value) {
  const raw = String(value || '').trim().toUpperCase()
  if (!raw || ['CASH', 'TIỀN MẶT', 'TIEN MAT', 'TM'].includes(raw)) return 'CASH'
  if (['TRANSFER', 'CHUYỂN KHOẢN', 'CHUYEN KHOAN', 'CK', 'BANK', 'BANK_TRANSFER'].includes(raw)) return 'TRANSFER'
  if (['CARD', 'THẺ', 'THE', 'QUẸT THẺ', 'QUET THE', 'POS'].includes(raw)) return 'CARD'
  return 'CASH'
}

export function formatPaymentMethod(value) {
  if (value == null || String(value).trim() === '') return '—'
  const raw = String(value).trim().toUpperCase()
  if (['CASH', 'TIỀN MẶT', 'TIEN MAT', 'TM'].includes(raw)) return 'Tiền mặt'
  if (['TRANSFER', 'CHUYỂN KHOẢN', 'CHUYEN KHOAN', 'CK', 'BANK', 'BANK_TRANSFER'].includes(raw)) return 'Chuyển khoản'
  if (['CARD', 'THẺ', 'THE', 'QUẸT THẺ', 'QUET THE', 'POS'].includes(raw)) return 'Thẻ'
  return String(value)
}

/**
 * Trả về thông tin chiết khấu để hiển thị badge giảm giá + giá gốc gạch ngang kiểu Omeskin/SalonHero.
 */
export function getLineDiscountInfo(item) {
  const quantity = Number(item?.quantity || 0)
  const unitPrice = Number(item?.unit_price ?? item?.snapshot_price ?? 0)
  const gross = Math.max(0, quantity * unitPrice)
  const finalPrice = Number(item?.final_price ?? item?.total_price ?? gross)
  const pct = Number(item?.discount_percent || 0)
  const amt = Number(item?.discount_amount || 0)
  const effectiveDiscount = Math.max(0, Math.round((gross - finalPrice) * 100) / 100)

  if (effectiveDiscount <= 0 && pct <= 0 && amt <= 0) {
    return { hasDiscount: false, gross, finalPrice, effectiveDiscount: 0, badge: '' }
  }

  let badge = ''
  if (pct > 0) {
    const roundedPct = Math.round(pct * 100) / 100
    badge = `-${roundedPct}%`
  } else if (amt > 0) {
    badge = `-${formatCurrency(amt)}`
  } else if (gross > 0 && effectiveDiscount > 0) {
    const inferredPct = Math.round((effectiveDiscount / gross) * 1000) / 10
    badge = Number.isInteger(inferredPct) ? `-${inferredPct}%` : `-${formatCurrency(effectiveDiscount)}`
  }

  return {
    hasDiscount: true,
    gross,
    finalPrice,
    effectiveDiscount,
    discountPercent: pct,
    discountAmount: amt,
    badge,
  }
}
