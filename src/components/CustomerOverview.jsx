import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, CalendarDays, ChevronDown, ChevronRight, Package, ReceiptText, Sparkles, User, Wallet } from 'lucide-react'
import MobileSelect from './MobileSelect'
import DebtAmount from './DebtAmount'
import CustomerDebtSummary from './CustomerDebtSummary'
import RoleStaffPicker from './RoleStaffPicker'
import DetailNote from './DetailNote'
import { executeTreatment, getCustomerOverview, listResource } from '../api/resources'
import { dateOnly, formatCurrency, formatSpaDate, today } from '../utils/format'
import { getLineDiscountInfo } from '../utils/paymentMethod'
import { useBranch } from './AppShell'
import { useAuth } from '../auth/AuthProvider'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import './CustomerOverview.css'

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
  const { user } = useAuth(), { branchId } = useBranch(), manager = user.system_role === 'MANAGER', qc = useQueryClient()
  const [tab, setTab] = useState('info')
  const [txFilter, setTxFilter] = useState('all')
  const [onlyDebtInvoices, setOnlyDebtInvoices] = useState(false)
  const [openInvoiceId, setOpenInvoiceId] = useState(null)
  const [purchaseFilter, setPurchaseFilter] = useState('all')
  const [showAllPurchases, setShowAllPurchases] = useState(false)
  const [cardFilter, setCardFilter] = useState('all')
  const [expandedCardId, setExpandedCardId] = useState(null)
  const [active, setActive] = useState(null)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')
  useAutoDismiss(message, messageType, setMessage)

  const branches = useQuery({
    queryKey: ['branches', 'customer-overview'],
    queryFn: () => listResource('branches', {}, 1, 100),
    enabled: manager,
  })

  const execution = useMutation({
    mutationFn: executeTreatment,
    onSuccess: async () => {
      setActive(null)
      setMessageType('success')
      setMessage('Đã ghi nhận một buổi thực hiện.')
      qc.invalidateQueries({ queryKey: ['treatments'] })
      qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
      try {
        onOverview(await getCustomerOverview(customerId))
      } catch (error) {
        setMessageType('error')
        setMessage(`Đã ghi nhận buổi; không tải lại được hồ sơ: ${error.message}. Không xác nhận lại.`)
      }
    },
    onError: error => {
      setMessageType('error')
      setMessage(`Chưa xác nhận được trạng thái buổi: ${error.message}. Kiểm tra lịch sử trước khi thử lại.`)
    },
  })

  const customer = overview?.customer
  const invoices = useMemo(() => {
    if (!overview) return []
    if (Array.isArray(overview.invoices) && overview.invoices.length) return overview.invoices
    if (Array.isArray(overview.purchases) && overview.purchases.length) return deriveInvoicesFromPurchases(overview.purchases)
    return []
  }, [overview])

  const debtPayments = useMemo(() => overview?.debt_payments || [], [overview])
  const walletLogs = useMemo(() => overview?.wallet_logs || [], [overview])
  const treatments = useMemo(() => overview?.treatments || [], [overview])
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
    if (cardFilter === 'active') return treatments.filter(card => Number(card.remaining_sessions || 0) > 0)
    if (cardFilter === 'completed') return treatments.filter(card => Number(card.remaining_sessions || 0) <= 0)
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

  function toggleCard(card) {
    if (expandedCardId === card.id) {
      setExpandedCardId(null)
      if (active?.id === card.id) setActive(null)
      return
    }
    setExpandedCardId(card.id)
    setMessage('')
  }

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
            <div className="co-hero-stats">
              <div className="co-stat-box">
                <span className="co-stat-box-label">Số dư ví</span>
                <strong className="co-stat-box-value">{formatCurrency(customer.wallet_balance)}</strong>
              </div>
              <div className="co-stat-box">
                <span className="co-stat-box-label">Nợ:{' '}</span>
                <strong className="co-stat-box-value"><DebtAmount value={customer.total_debt} /></strong>
              </div>
            </div>
          </div>

          {customerId && (
            <div className="co-quick-actions">
              <Link className="co-quick-btn is-primary" to={`/invoices?customerId=${encodeURIComponent(customerId)}`}>
                <ReceiptText size={15} aria-hidden="true" />
                <span>Tạo hóa đơn</span>
              </Link>
              <Link className="co-quick-btn is-secondary" to={`/debts?customerId=${encodeURIComponent(customerId)}`}>
                <Wallet size={15} aria-hidden="true" />
                <span>Thu nợ</span>
              </Link>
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
                <Link className="co-quick-btn is-secondary" to={`/debts?customerId=${encodeURIComponent(customerId)}`}>
                  <Wallet size={14} aria-hidden="true" />
                  <span>Thu nợ</span>
                </Link>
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
        <button type="button" role="tab" aria-selected={tab === 'cards'} className={`co-tab${tab === 'cards' ? ' is-active' : ''}`} onClick={() => setTab('cards')}>
          <Sparkles size={13} />
          <span className="co-tab-label">Thẻ DV <span className="co-tab-count">{treatments.length}</span></span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'appointments'} className={`co-tab${tab === 'appointments' ? ' is-active' : ''}`} onClick={() => setTab('appointments')}>
          <CalendarDays size={13} />
          <span className="co-tab-label">Lịch hẹn <span className="co-tab-count">{appointments.length}</span></span>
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
                      return (
                        <div className="co-purchase-row" key={item.invoice_item_id || `${item.invoice_id}-${idx}`}>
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
                                Hóa đơn #{inv.id}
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
                                    return (
                                      <div className="co-line-row" key={item.invoice_item_id || idx}>
                                        <div className="co-line-info">
                                          <strong>{item.product_name}</strong>
                                          <small>
                                            {item.quantity} × {formatCurrency(item.unit_price)}
                                            {item.treatment ? ` · Còn ${item.treatment.remaining_sessions}/${item.treatment.total_sessions} buổi` : ''}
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
                            Hóa đơn #{inv.id}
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
                              return (
                                <div className="co-line-row" key={item.invoice_item_id || idx}>
                                  <div className="co-line-info">
                                    <strong>{item.product_name}</strong>
                                    <small>
                                      {item.quantity} × {formatCurrency(item.unit_price)}
                                      {item.treatment ? ` · Còn ${item.treatment.remaining_sessions}/${item.treatment.total_sessions} buổi` : ''}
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

      {tab === 'cards' && (
        <div className="co-panel">
          <div className="co-toolbar">
            <div className="co-filter-pills" role="group" aria-label="Lọc trạng thái thẻ dịch vụ">
              {[
                { key: 'all', label: `Tất cả (${treatments.length})` },
                { key: 'active', label: `Đang dùng (${treatments.filter(c => Number(c.remaining_sessions || 0) > 0).length})` },
                { key: 'completed', label: `Hoàn thành (${treatments.filter(c => Number(c.remaining_sessions || 0) <= 0).length})` },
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
            <p className="co-empty">Không có thẻ dịch vụ nào trong nhóm này.</p>
          ) : (
            <div className="co-list">
              {filteredCards.map(treatment => {
                const total = Math.max(1, Number(treatment.total_sessions || 0))
                const remaining = Math.max(0, Number(treatment.remaining_sessions || 0))
                const completed = Math.max(0, total - remaining)
                const progress = Math.min(100, Math.round((completed / total) * 100))
                const isComplete = remaining === 0
                const isExpanded = expandedCardId === treatment.id
                const selectedForToday = active?.id === treatment.id
                const todayExecutions = treatment.histories?.filter(history => dateOnly(history.execution_date) === today()).length || 0

                return (
                  <article className="co-card" key={treatment.id}>
                    <button
                      type="button"
                      className="co-card-btn"
                      aria-expanded={isExpanded}
                      onClick={() => toggleCard(treatment)}
                    >
                      <div className={`co-card-icon${isComplete ? ' is-complete' : ''}`} aria-hidden="true">
                        <Sparkles size={18} />
                      </div>
                      <div className="co-card-left">
                        <span className="co-card-title">{treatment.product_name}</span>
                        {(treatment.purchase_date || treatment.created_at) && (
                          <span className="co-card-sub">
                            {formatSpaDate(treatment.purchase_date || treatment.created_at)}
                          </span>
                        )}
                        <div className="co-progress-wrap">
                          <div className="co-progress-meta">
                            <span>Đã dùng {completed}/{total} buổi</span>
                            <span>{isComplete ? 'Hết buổi' : `Còn ${remaining} buổi`}</span>
                          </div>
                          <div className="co-progress-bar">
                            <div className={`co-progress-fill${isComplete ? ' is-complete' : ''}`} style={{ width: `${progress}%` }} />
                          </div>
                        </div>
                        {todayExecutions > 0 && (
                          <span className="today-execution-badge">Đã làm {todayExecutions} buổi hôm nay</span>
                        )}
                      </div>
                      <div className="co-card-right">
                        <span className={`co-badge ${isComplete ? 'is-muted' : 'is-done'}`}>
                          {isComplete ? 'Hoàn thành' : 'Đang dùng'}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="co-card-body">
                        {!isComplete && (
                          <div className="co-tick-box">
                            <label className={`choice-row ${selectedForToday ? 'is-selected' : ''}`} style={{ margin: 0 }}>
                              <input
                                type="checkbox"
                                checked={selectedForToday}
                                onChange={event => {
                                  setActive(event.target.checked ? { id: treatment.id, staffs: [], branch: branchId || treatment.branch_id || '', execution_date: today() } : null)
                                  setMessage('')
                                }}
                              />
                              <span>{manager ? 'Ghi nhận buổi thực hiện' : 'Tick thực hiện buổi hôm nay'}</span>
                            </label>
                            {selectedForToday && (
                              <div className="co-tick-form">
                                <div className={`co-tick-grid${manager ? '' : ' is-staff'}`}>
                                  {manager && (
                                    <>
                                      <label className="field">
                                        Cơ sở thực hiện
                                        <MobileSelect value={active.branch} onChange={event => setActive({ ...active, branch: event.target.value, staffs: [] })}>
                                          <option value="">Chọn cơ sở</option>
                                          {branches.data?.data?.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                                        </MobileSelect>
                                      </label>
                                      <label className="field">
                                        Ngày thực hiện
                                        <input
                                          type="date"
                                          required
                                          max={today()}
                                          value={active.execution_date || today()}
                                          onChange={event => setActive({ ...active, execution_date: event.target.value })}
                                        />
                                      </label>
                                    </>
                                  )}
                                  <RoleStaffPicker
                                    selected={active.staffs}
                                    onChange={staffs => setActive({ ...active, staffs })}
                                    branchId={manager && !active.branch ? 'required' : active.branch}
                                  />
                                </div>
                                <div className="co-tick-actions">
                                  <button type="button" className="btn secondary" onClick={() => { setActive(null); setMessage('') }}>Hủy</button>
                                  <button
                                    className="btn primary"
                                    type="button"
                                    disabled={execution.isPending || (manager && (!active.branch || !active.execution_date))}
                                    onClick={() => execution.mutate({
                                      treatment_id: treatment.id,
                                      ...(manager ? { branch_id: Number(active.branch), execution_date: active.execution_date } : {}),
                                      staffs: active.staffs,
                                    })}
                                  >
                                    {execution.isPending ? 'Đang lưu...' : (manager ? 'Xác nhận' : 'Xác nhận hôm nay')}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="co-history-list">
                          <span className="co-group-title">Lịch sử buổi thực hiện</span>
                          {treatment.histories?.length ? (
                            !isMobile ? (
                              <div className="co-desktop-table-wrap">
                                <table className="co-desktop-table co-history-table">
                                  <thead>
                                    <tr>
                                      <th>Ngày thực hiện</th>
                                      <th>Cơ sở</th>
                                      <th>Nhân viên thực hiện</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {treatment.histories.map(history => (
                                      <tr key={history.id}>
                                        <td className="co-dt-date">{formatSpaDate(history.execution_date)}</td>
                                        <td>{history.branch_name || (history.branch_id != null ? `Cơ sở #${history.branch_id}` : 'Chưa rõ cơ sở')}</td>
                                        <td className="co-dt-name">{history.staffs?.map(person => person.staff_name).join(', ') || 'Chưa gán NV'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              treatment.histories.map(history => (
                                <div className="co-history-item" key={history.id}>
                                  <div>
                                    <strong>{formatSpaDate(history.execution_date)}</strong>
                                    <div><small>{history.branch_name || (history.branch_id != null ? `Cơ sở #${history.branch_id}` : 'Chưa rõ cơ sở')}</small></div>
                                  </div>
                                  <small>{history.staffs?.map(person => person.staff_name).join(', ') || 'Chưa gán NV'}</small>
                                </div>
                              ))
                            )
                          ) : (
                            <p className="small-muted" style={{ margin: 0 }}>Chưa thực hiện buổi nào.</p>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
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
    </section>
  )
}
