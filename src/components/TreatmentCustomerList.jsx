import { Fragment, useState } from 'react'
import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import DebtAmount from './DebtAmount'
import TreatmentCardPanel from './TreatmentCardPanel'
import Pagination from './Pagination'
import RefreshButton from './RefreshButton'
import { useBranchCatalog } from '../hooks/useProductCatalog'
import { useIsMobile } from '../hooks/useIsMobile'
import { formatCurrency } from '../utils/format'
import './TreatmentCustomerList.css'

export default function TreatmentCustomerList({ customers = [], page = 1, totalPages = 1, totalItems = 0, search, onSearch, onPage, loading, error, onRetry, onOpen, branchId, executionFilters, refreshing = false }) {
  const isMobile = useIsMobile()
  const [expanded, setExpanded] = useState(null)
  const branchesQuery = useBranchCatalog()
  const branches = branchesQuery.data || []

  return (
    <div className={`list-panel treatment-customers${refreshing && !loading ? ' is-fetching' : ''}`}>
      <div className="list-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            aria-label="Tìm kiếm"
            placeholder="Tìm kiếm..."
            value={search}
            onChange={e => { onSearch(e.target.value); setExpanded(null) }}
          />
        </div>
        <div className="list-toolbar-actions">
          <span className="list-count">{totalItems} khách hàng</span>
          <RefreshButton label="Tải lại thẻ liệu trình" disabled={refreshing} onClick={onRetry} />
        </div>
      </div>

      {error ? (
        <div className="empty-state">
          <h3>Không tải được dữ liệu</h3>
          <p>{error.message}</p>
          <button className="btn secondary" onClick={onRetry}>Thử lại</button>
        </div>
      ) : loading ? (
        <div className="skeleton-list" aria-label="Đang tải">
          {Array.from({ length: 6 }, (_, i) => <div className="skeleton-row" key={i} />)}
        </div>
      ) : !customers.length ? (
        <div className="empty-state">
          <h3>Chưa có thẻ liệu trình</h3>
          <p>Thử từ khóa hoặc khoảng ngày khác.</p>
        </div>
      ) : (
        <>
          {!isMobile ? (
            <div className="table-scroll tcl-desktop-table">
              <table>
                <thead>
                  <tr>
                    <th>Khách hàng</th>
                    <th>Số điện thoại</th>
                    <th>Tiền nợ</th>
                    <th>Dịch vụ</th>
                    <th>Đã hoàn thành</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map(customer => {
                    const activeTreatments = customer.active_treatments || [], completedTreatments = customer.completed_treatments || []
                    const toggle = kind => { setExpanded(expanded?.id === customer.customer_id && expanded.kind === kind ? null : { id: customer.customer_id, kind }) }
                    const openRemaining = expanded?.id === customer.customer_id && expanded.kind === 'remaining'
                    const openCompleted = expanded?.id === customer.customer_id && expanded.kind === 'completed'
                    return (
                      <Fragment key={customer.customer_id}>
                        <tr className="clickable" onClick={() => toggle(activeTreatments.length ? 'remaining' : 'completed')}>
                          <td className="tcl-customer-name-cell" data-label="Khách hàng">{customer.customer_name}</td>
                          <td data-label="Số điện thoại">{customer.phone_number || '—'}</td>
                          <td data-label="Tiền nợ">{customer.total_debt != null ? <DebtAmount value={customer.total_debt} /> : '—'}</td>
                          <td data-label="Dịch vụ">
                            {activeTreatments.length > 0 ? (
                              <button
                                type="button"
                                className={`tcl-toggle-link${openRemaining ? ' is-open' : ''}`}
                                aria-expanded={openRemaining}
                                aria-label={`${customer.customer_name}: ${activeTreatments.length} dịch vụ`}
                                onClick={event => { event.stopPropagation(); toggle('remaining') }}
                              >
                                {activeTreatments.length} dịch vụ {openRemaining ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                            ) : <span className="small-muted">—</span>}
                          </td>
                          <td data-label="Đã hoàn thành">
                            {completedTreatments.length > 0 ? (
                              <button
                                type="button"
                                className={`tcl-toggle-link is-finished${openCompleted ? ' is-open' : ''}`}
                                aria-expanded={openCompleted}
                                aria-label={`${customer.customer_name}: ${completedTreatments.length} đã hoàn thành`}
                                onClick={event => { event.stopPropagation(); toggle('completed') }}
                              >
                                {completedTreatments.length} đã hoàn thành {openCompleted ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                            ) : <span className="small-muted">—</span>}
                          </td>
                        </tr>
                        {expanded?.id === customer.customer_id && (
                          <tr className="treatment-expanded-row">
                            <td colSpan={5} className="tcl-expanded-cell">
                              <div className="tcl-cards-wrap treatment-card-list">
                                {(expanded.kind === 'completed' ? completedTreatments : activeTreatments).map(card => (
                                  <TreatmentCardPanel
                                    key={card.id}
                                    card={{ ...card, customer_id: card.customer_id ?? customer.customer_id, customer_name: card.customer_name || customer.customer_name, phone_number: card.phone_number || customer.phone_number, total_debt: customer.total_debt }}
                                    onOpen={onOpen}
                                    branchId={branchId}
                                    branches={branches}
                                    executionFilters={executionFilters}
                                  />
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="tcl-mobile-list">
              {customers.map(customer => {
                const activeTreatments = customer.active_treatments || [], completedTreatments = customer.completed_treatments || []
                const toggle = kind => { setExpanded(expanded?.id === customer.customer_id && expanded.kind === kind ? null : { id: customer.customer_id, kind }) }
                const openRemaining = expanded?.id === customer.customer_id && expanded.kind === 'remaining'
                const openCompleted = expanded?.id === customer.customer_id && expanded.kind === 'completed'
                const debt = Number(customer.total_debt || 0)
                return (
                  <div className="tcl-mobile-item" key={customer.customer_id}>
                    <div className="tcl-mobile-row" onClick={() => toggle(activeTreatments.length ? 'remaining' : 'completed')}>
                      <div className="tcl-mobile-main">
                        <span className="tcl-mobile-name">{customer.customer_name}</span>
                        {(customer.phone_number || debt > 0) && (
                          <div className="tcl-mobile-sub">
                            {customer.phone_number && <span>{customer.phone_number}</span>}
                            {debt > 0 && <span className="tcl-mobile-debt">{customer.phone_number ? '· ' : ''}Nợ {formatCurrency(debt)}</span>}
                          </div>
                        )}
                      </div>
                      <div className="tcl-mobile-trailing">
                        {activeTreatments.length > 0 && (
                          <button
                            type="button"
                            className={`tcl-toggle-link${openRemaining ? ' is-open' : ''}`}
                            aria-expanded={openRemaining}
                            aria-label={`${customer.customer_name}: ${activeTreatments.length} dịch vụ`}
                            onClick={event => { event.stopPropagation(); toggle('remaining') }}
                          >
                            {activeTreatments.length} dịch vụ {openRemaining ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        )}
                        {completedTreatments.length > 0 && (
                          <button
                            type="button"
                            className={`tcl-toggle-link is-finished${openCompleted ? ' is-open' : ''}`}
                            aria-expanded={openCompleted}
                            aria-label={`${customer.customer_name}: ${completedTreatments.length} đã hoàn thành`}
                            onClick={event => { event.stopPropagation(); toggle('completed') }}
                          >
                            {completedTreatments.length} xong {openCompleted ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        )}
                      </div>
                    </div>
                    {expanded?.id === customer.customer_id && (
                      <div className="tcl-cards-wrap treatment-card-list">
                        {(openCompleted ? completedTreatments : activeTreatments).map(card => (
                          <TreatmentCardPanel
                            key={card.id}
                            card={{ ...card, customer_id: card.customer_id ?? customer.customer_id, customer_name: card.customer_name || customer.customer_name, phone_number: card.phone_number || customer.phone_number, total_debt: customer.total_debt }}
                            onOpen={onOpen}
                            branchId={branchId}
                            branches={branches}
                            executionFilters={executionFilters}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <Pagination
            page={page}
            totalPages={totalPages}
            onPage={nextPage => { onPage(nextPage); setExpanded(null) }}
          />
        </>
      )}
    </div>
  )
}
