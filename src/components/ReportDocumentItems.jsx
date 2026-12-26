import { formatCurrency } from '../utils/format'
import { getLineDiscountInfo } from '../utils/paymentMethod'

export default function ReportDocumentItems({ kind, items }) {
  if (kind === 'expenses') {
    if (!items?.length) return null
    return (
      <section aria-label="Các khoản chi">
        <h3>Các khoản chi</h3>
        {items.map((line, index) => (
          <div className="line-item" key={line.id ?? index}>
            <strong>{line.expense_type || 'Khoản chi'}</strong>
            <p>Số tiền: {formatCurrency(line.amount)}</p>
          </div>
        ))}
      </section>
    )
  }
  return items?.map((line, index) => {
    const disc = getLineDiscountInfo(line)
    return (
      <div className="line-item" key={line.id ?? index}>
        <strong>{line.snapshot_name || line.product_name}</strong>
        <p>
          {line.quantity} × {formatCurrency(line.snapshot_price ?? line.unit_price)} · Thành tiền:{' '}
          <strong>{formatCurrency(line.final_price ?? line.total_price)}</strong>
          {disc.hasDiscount && (
            <>
              {' '}
              <s className="price-strike">{formatCurrency(disc.gross)}</s>{' '}
              <span className="discount-badge">{disc.badge}</span>
            </>
          )}
        </p>
        {line.consultants?.length > 0 && (
          <p>Tư vấn: {line.consultants.map(c => c.staff_name).join(', ')}</p>
        )}
      </div>
    )
  })
}
