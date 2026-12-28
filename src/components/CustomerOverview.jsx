import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Banknote, CalendarDays, ChevronDown, ChevronRight, Images, Package, ReceiptText, Sparkles, User, Wallet } from 'lucide-react'
import DebtAmount from './DebtAmount'
import CustomerDebtSummary from './CustomerDebtSummary'
import DetailNote from './DetailNote'
import TreatmentCardPanel from './TreatmentCardPanel'
import SkinImageAlbum from './SkinImageAlbum'
import { getCustomerOverview, undoTreatmentExecution } from '../api/resources'
import { formatCurrency, formatSpaDate } from '../utils/format'
import { isTreatmentComplete } from '../utils/todayTreatments'
import { useBranch } from './AppShell'
import { useAuth } from '../auth/AuthProvider'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import { useBranchCatalog, useProductCatalog } from '../hooks/useProductCatalog'
import './CustomerOverview.css'

function getLineDiscountInfo(item) {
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

function deriveInvoicesFromPurchases(purchases = []) {
  const map = new Map()
  for (const item of purchases) {
    const id = item.invoice_id
    if (!map.has(id)) {
      map.set(id, {
        id,
        invoice_date: item.purchase_date,
        branch_id: item.branch_id,
        branch_name: item.branch_name || '',
        total_amount: 0,
        paid_amount: 0,
        wallet_used: 0,
        debt_amount: 0,
        remaining_debt: 0,
        discount_percent: 0,
        discount_amount: 0,
        payment_method: null,
        note: null,
        items: [],
      })
    }
    const group = map.get(id)
    group.items.push(item)
    group.total_amount += Number(item.final_price || 0)
  }
  return [...map.values()].sort((a, b) => new Date(b.invoice_date) - new Date(a.invoice_date) || Number(b.id) - Number(a.id))
}

function splitDateTile(value) {
  const formatted = formatSpaDate(value)
  const [day = '--', month = '--'] = formatted.split('/')
  return { day, month: `Th${Number(month) || month}` }
}

export default function CustomerOverview({ customerId, overview, onOverview }) {
  const isMobile = useIsMobile()
  const { user } = useAuth(), { branchId } = useBranch(), qc = useQueryClient()
  const [tab, setTab] = useState('info')
  const [txFilter, setTxFilter] = useState('all')
  const [onlyDebtInvoices, setOnlyDebtInvoices] = useState(false)
  const [expandedPurchases, setExpandedPurchases] = useState({})
  const togglePurchaseExpand = key => setExpandedPurchases(prev => ({ ...prev, [key]: !prev[key] }))
  const [openInvoiceId, setOpenInvoiceId] = useState(null)
  const [purchaseFilter, setPurchaseFilter] = useState('all')
  const [showAllPurchases, setShowAllPurchases] = useState(false)
  const [cardFilter, setCardFilter] = useState('all')
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')
  useAutoDismiss(message, messageType, setMessage)

  const branches = useBranchCatalog()
  const products = useProductCatalog()

  const customer = overview?.customer
  const invoices = useMemo(() => {
    if (!overview) return []
    if (Array.isArray(overview.invoices) && overview.invoices.length) return overview.invoices
    if (Array.isArray(overview.purchases) && overview.purchases.length) return deriveInvoicesFromPurchases(overview.purchases)
    return []
  }, [overview])

  const debtPayments = useMemo(() => overview?.debt_payments || [], [overview])
  const walletLogs = useMemo(() => overview?.wallet_logs || [], [overview])
  const treatments = useMemo(() => {
    if (Array.isArray(overview?.treatments)) return overview.treatments
    return (overview?.timeline || [])
      .map(entry => (entry.type === 'purchase' ? entry.item?.treatment : entry.type === 'treatment' ? entry.treatment : null))
      .filter(Boolean)
  }, [overview])
  const appointments = useMemo(() => overview?.appointments || [], [overview])

  const purchases = useMemo(() => {
    if (Array.isArray(overview?.purchases) && overview.purchases.length) return overview.purchases
    return invoices.flatMap(inv => (inv.items || []).map(item => ({
      ...item,
      invoice_id: item.invoice_id ?? inv.id,
      purchase_date: item.purchase_date ?? inv.invoice_date,
      branch_name: item.branch_name ?? inv.branch_name,
    })))
  }, [overview, invoices])

  const filteredPurchases = useMemo(() => {
    if (purchaseFilter === 'service') return purchases.filter(item => Number(item.is_product) === 0)
    if (purchaseFilter === 'product') return purchases.filter(item => Number(item.is_product) === 1)
    return purchases
  }, [purchases, purchaseFilter])

  const visiblePurchases = showAllPurchases ? filteredPurchases : filteredPurchases.slice(0, 6)

  const transactionFeed = useMemo(() => {
    const entries = []
    if (txFilter === 'all' || txFilter === 'invoices') {
      for (const inv of invoices) {
        if (onlyDebtInvoices && Number(inv.remaining_debt || 0) <= 0) continue
        entries.push({ kind: 'invoice', id: `inv-${inv.id}`, date: inv.invoice_date, data: inv })
      }
    }
    if (txFilter === 'all' || txFilter === 'payments') {
      for (const dp of debtPayments) {
        if (txFilter !== 'payments' && onlyDebtInvoices) continue
        entries.push({ kind: 'debt_payment', id: `dp-${dp.id}`, date: dp.payment_date, data: dp })
      }
      for (const wl of walletLogs) {
        if (txFilter !== 'payments' && onlyDebtInvoices) continue
        entries.push({ kind: 'wallet_log', id: `wl-${wl.id}`, date: wl.created_at, data: wl })
      }
    }
    return entries.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
  }, [invoices, debtPayments, walletLogs, txFilter, onlyDebtInvoices])

  const filteredCards = useMemo(() => {
    if (cardFilter === 'active') return treatments.filter(card => !isTreatmentComplete(card))
    if (cardFilter === 'completed') return treatments.filter(isTreatmentComplete)
    return treatments
  }, [treatments, cardFilter])

  // Chỉ cộng giá trị hóa đơn (không cộng phiếu thu nợ để tránh tính trùng doanh thu ảo)
  const totalOrderValue = useMemo(
    () => invoices.reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0),
    [invoices]
  )

  const totalDebtCollected = useMemo(
    () => debtPayments.reduce((sum, dp) => sum + Number(dp.amount || 0), 0),
    [debtPayments]
  )

  if (!overview || !customer) return <p>Đang tải hồ sơ khách hàng...</p>

  const initials = (customer.fullname || 'K').trim().split(/\s+/).at(-1)?.[0]?.toUpperCase() || 'K'
  const totalTxCount = invoices.length + debtPayments.length + walletLogs.length
  const hasWallet = Number(customer.wallet_balance || 0) > 0
  const hasTotalDebt = Number(customer.total_debt || 0) > 0

  return (
    <section className={`customer-overview co-root${!isMobile ? ' is-desktop' : ''}`}>
      {isMobile ? (
        <>
          <div className="co-hero customer-identity">
            <div className="co-hero-top">
              <div className="co-avatar" aria-hidden="true">{initials}</div>
              <div className="co-hero-main">
                <strong>{customer.fullname}</strong>
                <div className="co-hero-meta">
                  <span>{customer.phone_number || 'Chưa có SĐT'}</span>
                  {customer.address && <span>· {customer.address}</span>}
                </div>
              </div>
            </div>
            {(hasWallet || hasTotalDebt) && (
              <div className="co-hero-stats">
                {hasWallet && (
                  <div className="co-stat-box">
                    <span className="co-stat-box-label">Số dư ví</span>
                    <strong className="co-stat-box-value">{formatCurrency(customer.wallet_balance)}</strong>
                  </div>
                )}
                {hasTotalDebt && (
                  <div className="co-stat-box">
                    <span className="co-stat-box-label">Nợ:{' '}</span>
                    <strong className="co-stat-box-value"><DebtAmount value={customer.total_debt} /></strong>
                  </div>
                )}
              </div>
            )}
          </div>

          {customerId && (
            <div className="co-quick-actions">
              <Link className="co-quick-btn is-primary" to={`/invoices?customerId=${encodeURIComponent(customerId)}`}>
                <ReceiptText size={15} aria-hidden="true" />
                <span>Tạo hóa đơn</span>
              </Link>
              {hasTotalDebt && (
                <Link className="co-quick-btn is-secondary" to={`/debts?customerId=${encodeURIComponent(customerId)}`}>
                  <Wallet size={15} aria-hidden="true" />
                  <span>Thu nợ</span>
                </Link>
              )}
              <button type="button" className="co-quick-btn is-secondary" onClick={() => setTab('skin')}>
                <Images size={15} aria-hidden="true" />
                <span>Ảnh da</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <header className="co-desktop-header customer-identity">
          <div className="co-desktop-header-top">
            <div className="co-hero-main">
              <strong>{customer.fullname}</strong>
              <div className="co-hero-meta">
                <span>{customer.phone_number || 'Chưa có SĐT'}</span>
                {customer.address && <span>· {customer.address}</span>}
              </div>
            </div>
            {customerId && (
              <div className="co-desktop-actions">
                <button type="button" className="co-quick-btn is-secondary" onClick={() => setTab('skin')}>
                  <Images size={14} aria-hidden="true" />
                  <span>Ảnh da</span>
                </button>
                {hasTotalDebt && (
                  <Link className="co-quick-btn is-secondary" to={`/debts?customerId=${encodeURIComponent(customerId)}`}>
                    <Wallet size={14} aria-hidden="true" />
                    <span>Thu nợ</span>
                  </Link>
                )}
                <Link className="co-quick-btn is-primary" to={`/invoices?customerId=${encodeURIComponent(customerId)}`}>
                  <ReceiptText size={14} aria-hidden="true" />
                  <span>Tạo hóa đơn</span>
                </Link>
              </div>
            )}
          </div>
          <div className="co-desktop-metrics">
            <div className="co-desktop-metric">
              <span>Số dư ví</span>
              <strong>{formatCurrency(customer.wallet_balance)}</strong>
            </div>
            <div className="co-desktop-metric">
              <span>Công nợ</span>
              <strong><DebtAmount value={customer.total_debt} /></strong>
            </div>
            <div className="co-desktop-metric">
              <span>Tổng chi tiêu</span>
              <strong>{formatCurrency(totalOrderValue)}</strong>
            </div>
          </div>
        </header>
      )}

      {message && (
        <p role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert'}>
          {message}
        </p>
      )}

      <div className="co-tabs" role="tablist" aria-label="Thông tin khách hàng">
        <button type="button" role="tab" aria-selected={tab === 'info'} className={`co-tab${tab === 'info' ? ' is-active' : ''}`} onClick={() => setTab('info')}>
          <User size={13} />
          <span className="co-tab-label">Thông tin</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'transactions'} className={`co-tab${tab === 'transactions' ? ' is-active' : ''}`} onClick={() => setTab('transactions')}>
          <ReceiptText size={13} />
          <span className="co-tab-label">Giao dịch <span className="co-tab-count">{totalTxCount}</span></span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'treatments'} className={`co-tab${tab === 'treatments' ? ' is-active' : ''}`} onClick={() => setTab('treatments')}>
          <Sparkles size={13} />
          <span className="co-tab-label">Liệu trình <span className="co-tab-count">{treatments.length}</span></span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'appointments'} className={`co-tab${tab === 'appointments' ? ' is-active' : ''}`} onClick={() => setTab('appointments')}>
          <CalendarDays size={13} />
          <span className="co-tab-label">Lịch hẹn <span className="co-tab-count">{appointments.length}</span></span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'skin'} className={`co-tab${tab === 'skin' ? ' is-active' : ''}`} onClick={() => setTab('skin')}>
          <Images size={13} />
          <span className="co-tab-label">Ảnh da</span>
        </button>
      </div>

      {tab === 'info' && (() => {
        const hasDebt = Number(customer.total_debt || 0) > 0 || Number(customer.invoice_debt || 0) > 0 || Number(customer.legacy_debt || 0) > 0
        const hasNote = Boolean(customer.note?.trim())
        return (
          <div className="co-panel">
            <div className={`co-info-sections${!isMobile && (hasDebt || hasNote) ? ' has-side' : ''}`}>
              <div className="co-group-card">
                <h3 className="co-group-title">Thông tin cá nhân</h3>
                <div className="co-info-grid">
                  <div className="co-info-item"><span>Họ tên</span><strong>{customer.fullname || '—'}</strong></div>
                  <div className="co-info-item"><span>Số điện thoại</span><strong>{customer.phone_number || '—'}</strong></div>
                  <div className="co-info-item"><span>Ngày sinh</span><strong>{customer.date_of_birth ? formatSpaDate(customer.date_of_birth) : 'Chưa cập nhật'}</strong></div>
                  <div className="co-info-item"><span>Địa chỉ</span><strong>{customer.address || 'Chưa có địa chỉ'}</strong></div>
                </div>
              </div>

              {(hasDebt || hasNote) && (
                <div className="co-info-side">
                  {hasDebt && (
                    <div className="co-group-card">
                      <h3 className="co-group-title">Chi tiết công nợ</h3>
                      <CustomerDebtSummary customer={customer} />
                    </div>
                  )}

                  {hasNote && (
                    <div className="co-group-card">
                      <DetailNote note={customer.note} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="co-group-card co-purchases-card">
              <div className="co-purchases-head">
                <h3 className="co-group-title">Dịch vụ & sản phẩm đã mua ({purchases.length})</h3>
                {purchases.length > 0 && (
                  <div className="co-mini-pills" role="group" aria-label="Lọc loại đã mua">
                    {[
                      { key: 'all', label: 'Tất cả' },
                      { key: 'service', label: 'Dịch vụ' },
                      { key: 'product', label: 'Sản phẩm' },
                    ].map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        className={`co-mini-pill${purchaseFilter === opt.key ? ' is-active' : ''}`}
                        onClick={() => { setPurchaseFilter(opt.key); setShowAllPurchases(false) }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!filteredPurchases.length ? (
                <p className="co-purchases-empty">
                  {purchases.length ? 'Không có mục phù hợp với bộ lọc.' : 'Khách chưa mua dịch vụ hoặc sản phẩm nào.'}
                </p>
              ) : !isMobile ? (
                <>
                  <div className="co-desktop-table-wrap">
                    <table className="co-desktop-table">
                      <thead>
                        <tr>
                          <th>Sản phẩm / Dịch vụ</th>
                          <th>Loại</th>
                          <th className="is-num">SL</th>
                          <th>Ngày mua</th>
                          <th className="is-num">Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visiblePurchases.map((item, idx) => {
                          const isProduct = Number(item.is_product) === 1
                          const disc = getLineDiscountInfo(item)
                          return (
                            <tr key={item.invoice_item_id || `${item.invoice_id}-${idx}`}>
                              <td className="co-dt-name">{item.product_name || item.snapshot_name || 'Dịch vụ / Sản phẩm'}</td>
                              <td><span className={`co-dt-type${isProduct ? ' is-product' : ''}`}>{isProduct ? 'Sản phẩm' : 'Dịch vụ'}</span></td>
                              <td className="is-num">{Number(item.quantity || 1)}</td>
                              <td className="co-dt-date">{formatSpaDate(item.purchase_date)}</td>
                              <td className="is-num">
                                <div className="co-dt-price">
                                  <strong>{formatCurrency(item.final_price)}</strong>
                                  {disc.hasDiscount && (
                                    <span className="co-purchase-disc">
                                      <s className="price-strike">{formatCurrency(disc.gross)}</s>
                                      <span className="discount-badge">{disc.badge}</span>
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {filteredPurchases.length > 6 && (
                    <button
                      type="button"
                      className="co-purchases-more"
                      onClick={() => setShowAllPurchases(prev => !prev)}
                    >
                      {showAllPurchases ? 'Thu gọn' : `Xem thêm ${filteredPurchases.length - 6} mục nữa`}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="co-purchase-list">
                    {visiblePurchases.map((item, idx) => {
                      const isProduct = Number(item.is_product) === 1
                      const disc = getLineDiscountInfo(item)
                      const rowKey = item.invoice_item_id || `${item.invoice_id}-${item.product_id || idx}`
                      const expanded = Boolean(expandedPurchases[rowKey])
                      return (
                        <div
                          className={`co-purchase-row is-expandable${expanded ? ' is-expanded' : ''}`}
                          key={rowKey}
                          role="button"
                          tabIndex={0}
                          aria-expanded={expanded}
                          onClick={() => togglePurchaseExpand(rowKey)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              togglePurchaseExpand(rowKey)
                            }
                          }}
                        >
                          <div className={`co-purchase-icon${isProduct ? ' is-product' : ' is-service'}`} aria-hidden="true">
                            {isProduct ? <Package size={15} /> : <Sparkles size={15} />}
                            <span className="co-purchase-qty">{Number(item.quantity || 1)}</span>
                          </div>
                          <div className="co-purchase-main">
                            <span className="co-purchase-name">{item.product_name || item.snapshot_name || 'Dịch vụ / Sản phẩm'}</span>
                            <span className="co-purchase-sub">
                              {formatSpaDate(item.purchase_date)}
                              {` · ${isProduct ? 'Sản phẩm' : 'Dịch vụ'}`}
                            </span>
                          </div>
                          <div className="co-purchase-price">
                            <strong>{formatCurrency(item.final_price)}</strong>
                            {disc.hasDiscount && (
                              <div className="co-purchase-disc">
                                <s className="price-strike">{formatCurrency(disc.gross)}</s>
                                <span className="discount-badge">{disc.badge}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {filteredPurchases.length > 6 && (
                    <button
                      type="button"
                      className="co-purchases-more"
                      onClick={() => setShowAllPurchases(prev => !prev)}
                    >
                      {showAllPurchases ? 'Thu gọn' : `Xem thêm ${filteredPurchases.length - 6} mục nữa`}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )
      })()}

      {tab === 'transactions' && (
        <div className="co-panel">
          <div className="co-toolbar">
            <div className="co-filter-pills" role="group" aria-label="Lọc loại giao dịch">
              {[
                { key: 'all', label: 'Tất cả' },
                { key: 'invoices', label: `Hóa đơn (${invoices.length})` },
                { key: 'payments', label: `Thu nợ & Nạp ví (${debtPayments.length + walletLogs.length})` },
              ].map(option => (
                <button
                  key={option.key}
                  type="button"
                  className={`co-pill${txFilter === option.key ? ' is-active' : ''}`}
                  onClick={() => {
                    setTxFilter(option.key)
                    if (option.key === 'payments') setOnlyDebtInvoices(false)
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {txFilter !== 'payments' && (
              <label className="choice-row">
                <input type="checkbox" checked={onlyDebtInvoices} onChange={e => setOnlyDebtInvoices(e.target.checked)} />
                <span>Hóa đơn còn nợ</span>
              </label>
            )}
          </div>

          <div className="co-summary-strip">
            {txFilter === 'payments' ? (
              <>
                <div>
                  <span>Tổng tiền thu nợ đã ghi nhận</span>
                  <strong>{formatCurrency(totalDebtCollected)}</strong>
                </div>
                <span>{debtPayments.length} lần thu nợ · {walletLogs.length} nạp ví</span>
              </>
            ) : (
              <>
                <div>
                  <span>Tổng giá trị hóa đơn</span>
                  <strong>{formatCurrency(totalOrderValue)}</strong>
                </div>
                <span>{invoices.length} hóa đơn</span>
              </>
            )}
          </div>

          {!transactionFeed.length ? (
            <p className="co-empty">Chưa có giao dịch phù hợp.</p>
          ) : !isMobile ? (
            <div className="co-desktop-table-wrap is-standalone">
              <table className="co-desktop-table">
                <thead>
                  <tr>
                    <th>Giao dịch</th>
                    <th>Ngày</th>
                    <th>Cơ sở</th>
                    <th>Trạng thái</th>
                    <th className="is-num">Số tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {transactionFeed.map(entry => {
                    if (entry.kind === 'invoice') {
                      const inv = entry.data
                      const isOpen = openInvoiceId === inv.id
                      const remainingDebt = Number(inv.remaining_debt || 0)
                      const hasInvDiscount = Number(inv.discount_percent || 0) > 0 || Number(inv.discount_amount || 0) > 0
                      return (
                        <Fragment key={entry.id}>
                          <tr className="co-dt-clickable" onClick={() => setOpenInvoiceId(isOpen ? null : inv.id)}>
                            <td className="co-dt-name">
                              <span className="co-dt-expand-title">
                                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                Hóa đơn
                              </span>
                            </td>
                            <td className="co-dt-date">{formatSpaDate(inv.invoice_date)}</td>
                            <td className="co-dt-date">{inv.branch_name || '—'}</td>
                            <td>
                              <span className={`co-badge ${remainingDebt > 0 ? 'is-debt' : 'is-done'}`}>
                                {remainingDebt > 0 ? `Nợ ${formatCurrency(remainingDebt)}` : 'Hoàn thành'}
                              </span>
                            </td>
                            <td className="is-num"><strong>{formatCurrency(inv.total_amount)}</strong></td>
                          </tr>
                          {isOpen && (
                            <tr className="co-dt-detail-row">
                              <td colSpan={5}>
                                <div className="co-dt-detail-box">
                                  {(inv.items || []).map((item, idx) => {
                                    const disc = getLineDiscountInfo(item)
                                    const treatmentInfo = item.treatment
                                      ? (item.treatment.total_sessions === null
                                        ? ' · Trọn đời'
                                        : ` · Còn ${item.treatment.remaining_sessions}/${item.treatment.total_sessions} buổi`)
                                      : ''
                                    return (
                                      <div className="co-line-row" key={item.invoice_item_id || idx}>
                                        <div className="co-line-info">
                                          <strong>{item.product_name}</strong>
                                          <small>
                                            {item.quantity} × {formatCurrency(item.unit_price)}
                                            {treatmentInfo}
                                          </small>
                                        </div>
                                        <div className="co-line-price">
                                          <strong>{formatCurrency(item.final_price)}</strong>
                                          {disc.hasDiscount && (
                                            <div className="co-line-discount-meta">
                                              <s className="price-strike">{formatCurrency(disc.gross)}</s>
                                              <span className="discount-badge">{disc.badge}</span>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  })}
                                  <div className="co-invoice-foot">
                                    {hasInvDiscount && (
                                      <span>
                                        Giảm đơn:{' '}
                                        <strong>
                                          {[
                                            Number(inv.discount_percent) > 0 ? `-${Number(inv.discount_percent)}%` : null,
                                            Number(inv.discount_amount) > 0 ? `-${formatCurrency(inv.discount_amount)}` : null,
                                          ].filter(Boolean).join(' · ')}
                                        </strong>
                                      </span>
                                    )}
                                    <span>Đã trả: <strong>{formatCurrency(inv.paid_amount)}</strong></span>
                                    {Number(inv.wallet_used || 0) > 0 && <span>Ví: <strong>{formatCurrency(inv.wallet_used)}</strong></span>}
                                    {inv.note && <span>Ghi chú: {inv.note}</span>}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    }
                    if (entry.kind === 'debt_payment') {
                      const dp = entry.data
                      return (
                        <tr key={entry.id}>
                          <td className="co-dt-name">{dp.invoice_id ? 'Thu nợ hóa đơn' : 'Thu nợ cũ'}</td>
                          <td className="co-dt-date">{formatSpaDate(dp.payment_date)}</td>
                          <td className="co-dt-date">{dp.collection_branch_name || dp.branch_name || '—'}</td>
                          <td><span className="co-badge is-active">Thu nợ</span></td>
                          <td className="is-num"><strong className="co-card-amount is-plus">+{formatCurrency(dp.amount)}</strong></td>
                        </tr>
                      )
                    }
                    const wl = entry.data
                    return (
                      <tr key={entry.id}>
                        <td className="co-dt-name">Nạp ví</td>
                        <td className="co-dt-date">{formatSpaDate(wl.created_at)}</td>
                        <td className="co-dt-date">{wl.branch_name || '—'}</td>
                        <td><span className="co-badge is-muted">Nạp ví</span></td>
                        <td className="is-num"><strong className="co-card-amount is-plus">+{formatCurrency(wl.total_received ?? wl.paid_amount)}</strong></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="co-list">
              {transactionFeed.map(entry => {
                if (entry.kind === 'invoice') {
                  const inv = entry.data
                  const isOpen = openInvoiceId === inv.id
                  const remainingDebt = Number(inv.remaining_debt || 0)
                  const hasInvDiscount = Number(inv.discount_percent || 0) > 0 || Number(inv.discount_amount || 0) > 0
                  return (
                    <article className="co-card" key={entry.id}>
                      <button
                        type="button"
                        className="co-card-btn"
                        aria-expanded={isOpen}
                        onClick={() => setOpenInvoiceId(isOpen ? null : inv.id)}
                      >
                        <div className="co-card-icon" aria-hidden="true">
                          <ReceiptText size={18} />
                        </div>
                        <div className="co-card-left">
                          <span className="co-card-title">
                            Hóa đơn
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </span>
                          <span className="co-card-sub">
                            {formatSpaDate(inv.invoice_date)}
                            {inv.branch_name ? ` · ${inv.branch_name}` : ''}
                          </span>
                        </div>
                        <div className="co-card-right">
                          <strong className="co-card-amount">{formatCurrency(inv.total_amount)}</strong>
                          <span className={`co-badge ${remainingDebt > 0 ? 'is-debt' : 'is-done'}`}>
                            {remainingDebt > 0 ? `Nợ ${formatCurrency(remainingDebt)}` : 'Hoàn thành'}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="co-card-body">
                          <div className="co-line-list">
                            {(inv.items || []).map((item, idx) => {
                              const disc = getLineDiscountInfo(item)
                              const treatmentInfo = item.treatment
                                ? (item.treatment.total_sessions === null
                                  ? ' · Trọn đời'
                                  : ` · Còn ${item.treatment.remaining_sessions}/${item.treatment.total_sessions} buổi`)
                                : ''
                              return (
                                <div className="co-line-row" key={item.invoice_item_id || idx}>
                                  <div className="co-line-info">
                                    <strong>{item.product_name}</strong>
                                    <small>
                                      {item.quantity} × {formatCurrency(item.unit_price)}
                                      {treatmentInfo}
                                    </small>
                                  </div>
                                  <div className="co-line-price">
                                    <strong>{formatCurrency(item.final_price)}</strong>
                                    {disc.hasDiscount && (
                                      <div className="co-line-discount-meta">
                                        <s className="price-strike">{formatCurrency(disc.gross)}</s>
                                        <span className="discount-badge">{disc.badge}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                          <div className="co-invoice-foot">
                            {hasInvDiscount && (
                              <span>
                                Giảm đơn:{' '}
                                <strong>
                                  {[
                                    Number(inv.discount_percent) > 0 ? `-${Number(inv.discount_percent)}%` : null,
                                    Number(inv.discount_amount) > 0 ? `-${formatCurrency(inv.discount_amount)}` : null,
                                  ].filter(Boolean).join(' · ')}
                                </strong>
                              </span>
                            )}
                            <span>Đã trả: <strong>{formatCurrency(inv.paid_amount)}</strong></span>
                            {Number(inv.wallet_used || 0) > 0 && <span>Ví: <strong>{formatCurrency(inv.wallet_used)}</strong></span>}
                            {inv.note && <span>Ghi chú: {inv.note}</span>}
                          </div>
                        </div>
                      )}
                    </article>
                  )
                }

                if (entry.kind === 'debt_payment') {
                  const dp = entry.data
                  return (
                    <article className="co-card" key={entry.id}>
                      <div className="co-card-btn" style={{ cursor: 'default' }}>
                        <div className="co-card-icon is-debt" aria-hidden="true">
                          <Banknote size={18} />
                        </div>
                        <div className="co-card-left">
                          <span className="co-card-title">
                            {dp.invoice_id ? 'Thu nợ hóa đơn' : 'Thu nợ cũ'}
                          </span>
                          <span className="co-card-sub">
                            {formatSpaDate(dp.payment_date)}
                            {dp.collection_branch_name || dp.branch_name ? ` · ${dp.collection_branch_name || dp.branch_name}` : ''}
                          </span>
                        </div>
                        <div className="co-card-right">
                          <strong className="co-card-amount is-plus">+{formatCurrency(dp.amount)}</strong>
                          <span className="co-badge is-active">Thu nợ</span>
                        </div>
                      </div>
                    </article>
                  )
                }

                const wl = entry.data
                return (
                  <article className="co-card" key={entry.id}>
                    <div className="co-card-btn" style={{ cursor: 'default' }}>
                      <div className="co-card-icon is-wallet" aria-hidden="true">
                        <Wallet size={18} />
                      </div>
                      <div className="co-card-left">
                        <span className="co-card-title">Nạp ví</span>
                        <span className="co-card-sub">
                          {formatSpaDate(wl.created_at)}
                          {wl.branch_name ? ` · ${wl.branch_name}` : ''}
                        </span>
                      </div>
                      <div className="co-card-right">
                        <strong className="co-card-amount is-plus">+{formatCurrency(wl.total_received ?? wl.paid_amount)}</strong>
                        <span className="co-badge is-muted">Nạp ví</span>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'treatments' && (
        <div className="co-panel">
          <div className="co-toolbar">
            <div className="co-filter-pills" role="group" aria-label="Lọc trạng thái liệu trình">
              {[
                { key: 'all', label: `Tất cả (${treatments.length})` },
                { key: 'active', label: `Đang dùng (${treatments.filter(c => !isTreatmentComplete(c)).length})` },
                { key: 'completed', label: `Hoàn thành (${treatments.filter(isTreatmentComplete).length})` },
              ].map(option => (
                <button
                  key={option.key}
                  type="button"
                  className={`co-pill${cardFilter === option.key ? ' is-active' : ''}`}
                  onClick={() => setCardFilter(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {!filteredCards.length ? (
            <p className="co-empty">Không có liệu trình nào trong nhóm này.</p>
          ) : (
            <div className="co-treatments-list">
              {filteredCards.map(treatment => {
                const catalogProduct = products.data?.find(product => Number(product.id) === Number(treatment.product_id))
                const treatmentName = treatment.product_name?.trim() || catalogProduct?.name?.trim() || 'Dịch vụ không rõ tên'
                return (
                  <TreatmentCardPanel
                    key={treatment.id}
                    card={{ ...treatment, product_name: treatmentName, customer_name: customer.fullname }}
                    branchId={branchId || user.branch_id}
                    branches={branches.data}
                    embedded
                    onUpdated={async () => {
                      qc.invalidateQueries({ queryKey: ['treatments'] })
                      qc.invalidateQueries({ queryKey: ['treatment-customers'] })
                      qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
                      onOverview(await getCustomerOverview(customerId))
                      setMessageType('success')
                      setMessage('Đã ghi nhận buổi thực hiện thành công.')
                    }}
                    onUndo={async id => {
                      try {
                        await undoTreatmentExecution(id)
                        qc.invalidateQueries({ queryKey: ['treatments'] })
                        qc.invalidateQueries({ queryKey: ['treatment-customers'] })
                        qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
                        onOverview(await getCustomerOverview(customerId))
                        setMessageType('success')
                        setMessage('Đã hoàn tác buổi thực hiện.')
                      } catch (error) {
                        setMessageType('error')
                        setMessage(error.message)
                      }
                    }}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'appointments' && (
        <div className="co-panel">
          {!appointments.length ? (
            <p className="co-empty">Khách hàng chưa có lịch hẹn nào.</p>
          ) : !isMobile ? (
            <div className="co-desktop-table-wrap is-standalone">
              <table className="co-desktop-table">
                <thead>
                  <tr>
                    <th>Ngày hẹn</th>
                    <th>Cơ sở</th>
                    <th>Ghi chú</th>
                    <th className="is-num">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map(appt => {
                    const arrived = appt.status === 'Khách đã đến'
                    const shortStatus = arrived ? 'Đã đến' : appt.status === 'Khách chưa đến' ? 'Chưa đến' : appt.status || 'Chưa đến'
                    return (
                      <tr key={appt.id}>
                        <td className="co-dt-date">{formatSpaDate(appt.appointment_date)}</td>
                        <td className="co-dt-date">{appt.branch_name || '—'}</td>
                        <td className="co-dt-name">{appt.note || 'Lịch hẹn chăm sóc'}</td>
                        <td className="is-num">
                          <span className={`co-badge ${arrived ? 'is-done' : 'is-debt'}`}>{shortStatus}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="co-list">
              {appointments.map(appt => {
                const tile = splitDateTile(appt.appointment_date)
                const arrived = appt.status === 'Khách đã đến'
                const shortStatus = arrived ? 'Đã đến' : appt.status === 'Khách chưa đến' ? 'Chưa đến' : appt.status || 'Chưa đến'
                return (
                  <article className="co-card" key={appt.id}>
                    <div className="co-appt-row">
                      <div className="co-date-tile" aria-hidden="true">
                        <strong>{tile.day}</strong>
                        <span>{tile.month}</span>
                      </div>
                      <div className="co-card-left">
                        <span className="co-card-title">{appt.note || 'Lịch hẹn chăm sóc'}</span>
                        <span className="co-card-sub">
                          {formatSpaDate(appt.appointment_date)}
                          {appt.branch_name ? ` · ${appt.branch_name}` : ''}
                        </span>
                      </div>
                      <div className="co-card-right">
                        <span className={`co-badge ${arrived ? 'is-done' : 'is-debt'}`}>
                          {shortStatus}
                        </span>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'skin' && (
        <div className="co-panel">
          <SkinImageAlbum customerId={customer.id} customerName={customer.fullname} />
        </div>
      )}
    </section>
  )
}
