import { Search, ChevronRight, Inbox } from 'lucide-react'
import { useIsMobile } from '../hooks/useIsMobile'
import Pagination from './Pagination'

const TRAILING_KEYS = new Set(['total_amount', 'sale_price', 'amount', 'total_received', 'paid_amount', 'revenue', 'revenue_amount', 'commission_amount', 'status', 'total_debt', 'price'])
const DEBT_KEYS = new Set(['debt_amount', 'total_debt'])
const DATE_KEYS = new Set(['execution_date', 'invoice_date', 'appointment_date', 'payment_date', 'import_date', 'expense_date', 'created_at'])
const HIDE_WHEN_ZERO_KEYS = new Set(['debt_amount', 'total_debt', 'wallet_balance', 'bonus_amount'])

function isZeroOrEmpty(col, item) {
  const raw = item?.[col.key]
  if (HIDE_WHEN_ZERO_KEYS.has(col.key) && Number(raw || 0) === 0) return true
  if (col.key === 'price' && item?.is_product != null && item?.is_product !== '' && Number(item.is_product) === 0) return true
  if (!col.render && (raw == null || raw === '' || raw === '—')) return true
  if (col.render && raw == null && !['invoice_id'].includes(col.key)) return true
  return false
}

export default function DataList({ data, columns, search, onSearch, page, onPage, pageSize = 20, loading, fetching = false, error, onRetry, onRow, toolbarActions }) {
  const isMobile = useIsMobile()
  if (error) return <div className="empty-state"><Inbox size={38} /><h3>Không tải được dữ liệu</h3><p>{error.message}</p><button className="btn secondary" onClick={onRetry}>Thử lại</button></div>
  const items = data?.data || []

  const visibleCols = columns.filter(col => col.key !== '_actions')
  const primaryCol = visibleCols[0]
  const trailingCol = visibleCols.slice(1).find(col => TRAILING_KEYS.has(col.key)) || (visibleCols.length > 2 ? visibleCols[visibleCols.length - 1] : null)
  const debtSubCol = visibleCols.find(col => DEBT_KEYS.has(col.key) && col !== primaryCol && col !== trailingCol)
  const noteCol = visibleCols.find(col => col.key === 'note' && col !== primaryCol && col !== trailingCol)
  const rawSecondaryCols = visibleCols.filter(col => col !== primaryCol && col !== trailingCol && col !== debtSubCol && col !== noteCol)
  const dateSubCol = !debtSubCol && rawSecondaryCols.length > 2 ? rawSecondaryCols.find(col => DATE_KEYS.has(col.key)) : null
  const branchSubCol = dateSubCol ? rawSecondaryCols.find(col => col.key === 'branch_name' || col.key === 'collection_branch_name') : null
  const secondaryCols = dateSubCol ? rawSecondaryCols.filter(col => col !== dateSubCol && col !== branchSubCol) : rawSecondaryCols

  const renderCell = (col, item) => (col.render ? col.render(item) : item[col.key] ?? '—')
  const totalPages = Math.max(1, data?.totalPages ?? Math.ceil((data?.total || 0) / pageSize))

  return (
    <div className={`list-panel${fetching && !loading ? ' is-fetching' : ''}`}>
      <div className="list-toolbar">
        <div className="search-box">
          <Search size={17} />
          <input aria-label="Tìm kiếm" placeholder="Tìm kiếm..." value={search} onChange={e => onSearch(e.target.value)} />
        </div>
        <div className="list-toolbar-actions">
          <span className="list-count">{data?.total ?? 0} kết quả</span>
          {toolbarActions}
        </div>
      </div>
      {loading ? (
        <div className="skeleton-list" aria-label="Đang tải">{Array.from({ length: 6 }, (_, i) => <div className="skeleton-row" key={i} />)}</div>
      ) : !items.length ? (
        <div className="empty-state"><Inbox size={38} /><h3>Chưa có dữ liệu</h3><p>Thử từ khóa khác hoặc thêm bản ghi mới.</p></div>
      ) : (
        <>
          {!isMobile ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>{columns.map(c => <th key={c.key}>{c.label}</th>)}</tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={item.id ?? index} onClick={() => onRow?.(item)} className={onRow ? 'clickable' : ''}>
                      {columns.map(col => <td key={col.key} data-label={col.label}>{renderCell(col, item)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="dl-mobile-list">
              {items.map((item, index) => {
                const activeMetaCols = secondaryCols.filter(col => !isZeroOrEmpty(col, item)).slice(0, 2)
                const showNote = Boolean(noteCol && item?.[noteCol.key] != null && String(item[noteCol.key]).trim() !== '' && String(item[noteCol.key]).trim() !== '—')
                const showTrailingDebt = debtSubCol && Number(item?.[debtSubCol.key] || 0) > 0
                const showTrailingDate = Boolean(dateSubCol && !isZeroOrEmpty(dateSubCol, item))
                const showTrailingVal = trailingCol && !isZeroOrEmpty(trailingCol, item)

                return (
                  <div
                    key={item.id ?? index}
                    className={`dl-mobile-row${onRow ? ' clickable' : ''}`}
                    role={onRow ? 'button' : undefined}
                    tabIndex={onRow ? 0 : undefined}
                    onClick={() => onRow?.(item)}
                    onKeyDown={onRow ? (e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault()
                        onRow(item)
                      }
                    } : undefined}
                  >
                    <div className="dl-mobile-main">
                      {primaryCol && <span className="dl-mobile-title">{renderCell(primaryCol, item)}</span>}
                      {activeMetaCols.length > 0 && (
                        <div className="dl-mobile-sub">
                          {activeMetaCols.map((col, idx) => (
                            <span key={col.key} className="dl-mobile-meta-item">
                              {idx > 0 && <span className="dl-mobile-dot" aria-hidden="true">·</span>}
                              {col.key === 'wallet_balance' && <span className="dl-mobile-meta-label">Ví </span>}
                              {col.key === 'bonus_amount' && <span className="dl-mobile-meta-label">Thưởng </span>}
                              {renderCell(col, item)}
                            </span>
                          ))}
                        </div>
                      )}
                      {showNote && <div className="dl-mobile-note">{String(item[noteCol.key]).trim()}</div>}
                    </div>
                    {(showTrailingVal || showTrailingDebt || showTrailingDate || onRow) && (
                      <div className="dl-mobile-trailing">
                        <div className="dl-mobile-trailing-stack">
                          {showTrailingVal && (
                            <span className={DEBT_KEYS.has(trailingCol.key) ? 'dl-mobile-trailing-debt' : 'dl-mobile-trailing-val'}>
                              {DEBT_KEYS.has(trailingCol.key) ? 'Nợ ' : ''}{renderCell(trailingCol, item)}
                            </span>
                          )}
                          {showTrailingDebt && (
                            <span className="dl-mobile-trailing-debt">
                              Nợ {renderCell(debtSubCol, item)}
                            </span>
                          )}
                          {!showTrailingDebt && showTrailingDate && (
                            <span className="dl-mobile-trailing-sub">
                              {renderCell(dateSubCol, item)}{branchSubCol && !isZeroOrEmpty(branchSubCol, item) ? ` · ${renderCell(branchSubCol, item)}` : ''}
                            </span>
                          )}
                        </div>
                        {onRow && <ChevronRight size={14} className="dl-mobile-chevron" aria-hidden="true" />}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <Pagination page={page} totalPages={totalPages} onPage={onPage} />
        </>
      )}
    </div>
  )
}
