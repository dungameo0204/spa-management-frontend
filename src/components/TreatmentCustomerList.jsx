import { Fragment, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronUp, History, Search } from 'lucide-react'
import Pagination from './Pagination'
import { executeTreatment, getResource, listResource } from '../api/resources'
import { dateOnly, formatCurrency, formatSpaDate, today } from '../utils/format'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import DebtAmount from './DebtAmount'
import RoleStaffPicker from './RoleStaffPicker'
import MobileSelect from './MobileSelect'
import './TreatmentCustomerList.css'

const PAGE_SIZE = 20

function CustomerContactDesktop({ id }) {
  const { data, isError } = useQuery({
    queryKey: ['customers', 'treatment-summary', id],
    queryFn: () => getResource('customers', id),
    enabled: typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id)),
  })
  return (
    <>
      <td data-label="Số điện thoại">{data?.phone_number || '—'}</td>
      <td data-label="Tiền nợ">{data?.total_debt != null ? <DebtAmount value={data.total_debt} /> : isError ? 'Không tải được' : '—'}</td>
    </>
  )
}

function CustomerContactMobile({ id }) {
  const { data } = useQuery({
    queryKey: ['customers', 'treatment-summary', id],
    queryFn: () => getResource('customers', id),
    enabled: typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id)),
  })
  const debt = Number(data?.total_debt || 0)
  return (
    <div className="tcl-mobile-sub">
      <span>{data?.phone_number || 'Chưa có SĐT'}</span>
      {debt > 0 && <span className="tcl-mobile-debt">· Nợ {formatCurrency(debt)}</span>}
    </div>
  )
}

function TreatmentCard({ card, onOpen, active, setActive, setMessage, branchId, branches, manager, execution, completed }) {
  const detail = useQuery({ queryKey: ['treatments', 'card-detail', card.id], queryFn: () => getResource('treatments', card.id) })
  const todayExecutions = detail.data?.histories?.filter(history => dateOnly(history.execution_date) === today()).length || 0
  const total = Math.max(1, Number(card.total_sessions || 0))
  const remaining = Math.max(0, Number(card.remaining_sessions || 0))
  const done = Math.max(0, total - remaining)
  const progress = Math.min(100, Math.round((done / total) * 100))
  const isComplete = remaining === 0
  const isFormOpen = active?.id === card.id

  return (
    <div className="tcl-service-card">
      <div className="tcl-service-row">
        <div className="tcl-service-info">
          <button
            type="button"
            className="tcl-service-name"
            aria-label={`${card.product_name} · Xem lịch sử`}
            onClick={() => onOpen(card)}
          >
            {card.product_name}
          </button>
          <div className="tcl-service-meta">
            <span>{formatSpaDate(card.created_at)}</span>
            {todayExecutions > 0 && <span className="tcl-today-chip">· Hôm nay: {todayExecutions} buổi</span>}
          </div>
        </div>

        <div className="tcl-service-progress">
          <div className="co-progress-meta">
            <span>Đã dùng {done}/{total}</span>
            <span>{isComplete ? 'Hết buổi' : `Còn ${remaining}`}</span>
          </div>
          <div className="co-progress-bar">
            <div className={`co-progress-fill${isComplete ? ' is-complete' : ''}`} style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="tcl-service-status">
          <span className={`co-badge ${isComplete ? 'is-muted' : 'is-done'}`}>
            {isComplete ? (completed ? 'Hoàn thành' : 'Xong hôm nay') : 'Đang dùng'}
          </span>
        </div>

        <div className="tcl-service-btns">
          <button type="button" className="btn secondary" onClick={() => onOpen(card)}>
            <History size={13} /> Lịch sử
          </button>
          {!isComplete && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setActive(isFormOpen ? null : { id: card.id, branch: branchId || card.branch_id || '', execution_date: today(), staffs: [] })
                setMessage('')
              }}
            >
              {manager ? 'Thực hiện' : 'Thực hiện hôm nay'}
            </button>
          )}
        </div>
      </div>

      {isFormOpen && (
        <div className={`tcl-exec-form${manager ? '' : ' is-staff'}`}>
          {manager && (
            <>
              <label className="field">
                Cơ sở thực hiện
                <MobileSelect value={active.branch} onChange={e => setActive({ ...active, branch: e.target.value, staffs: [] })}>
                  <option value="">Chọn cơ sở</option>
                  {branches.data?.data?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </MobileSelect>
              </label>
              <label className="field">
                Ngày thực hiện
                <input type="date" required max={today()} value={active.execution_date} onChange={e => setActive({ ...active, execution_date: e.target.value })} />
              </label>
            </>
          )}
          <RoleStaffPicker
            selected={active.staffs}
            onChange={staffs => setActive({ ...active, staffs })}
            branchId={manager && !active.branch ? 'required' : active.branch}
          />
          <div className="tcl-exec-actions">
            <button type="button" className="btn secondary" onClick={() => { setActive(null); setMessage('') }}>Hủy</button>
            <button
              type="button"
              className="btn primary"
              disabled={execution.isPending || (manager && (!active.branch || !active.execution_date)) || !navigator.onLine}
              onClick={() => { setMessage(''); execution.mutate(active) }}
            >
              {execution.isPending ? 'Đang lưu...' : (manager ? 'Xác nhận' : 'Xác nhận hôm nay')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function TreatmentCustomerList({ cards = [], completedCards = [], search, onSearch, loading, error, onRetry, onOpen, manager, branchId }) {
  const qc = useQueryClient()
  const isMobile = useIsMobile()
  const [page, setPage] = useState(1), [expanded, setExpanded] = useState(null), [active, setActive] = useState(null), [message, setMessage] = useState(''), [messageType, setMessageType] = useState('success')
  useAutoDismiss(message, messageType, setMessage)
  const branches = useQuery({ queryKey: ['branches', 'treatment-picker'], queryFn: () => listResource('branches', {}, 1, 100), enabled: manager })
  const execution = useMutation({
    mutationFn: ({ id, branch, execution_date, staffs }) => executeTreatment({ treatment_id: id, ...(manager ? { branch_id: Number(branch), execution_date } : {}), staffs }),
    onSuccess: () => {
      setActive(null)
      setMessageType('success')
      setMessage('Đã ghi nhận buổi thực hiện.')
      qc.invalidateQueries({ queryKey: ['treatments'] })
      qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: ['commissions'] })
      qc.invalidateQueries({ queryKey: ['customers', 'treatment-summary'] })
    },
    onError: err => {
      setMessageType('error')
      setMessage(`Chưa xác nhận được trạng thái buổi: ${err.message}. Kiểm tra lịch sử trước khi thử lại.`)
    },
  })

  const completedIds = new Set(completedCards.map(card => card.id))
  const customers = Array.from([...cards, ...completedCards.filter(card => !cards.some(visible => visible.id === card.id))].reduce((map, card) => {
    const key = card.customer_id ?? `card-${card.id}`
    if (!map.has(key)) map.set(key, { id: key, name: card.customer_name, cards: [], completed: [] })
    const customer = map.get(key)
    if (Number(card.remaining_sessions) === 0 && completedIds.has(card.id)) customer.completed.push(card)
    if (!completedIds.has(card.id) || cards.some(visible => visible.id === card.id)) customer.cards.push(card)
    return map
  }, new Map()).values()).map(customer => ({
    ...customer,
    cards: customer.cards.sort((a, b) => Number(b.remaining_sessions > 0) - Number(a.remaining_sessions > 0)),
  })).sort((a, b) => Number(b.cards.some(card => Number(card.remaining_sessions) > 0)) - Number(a.cards.some(card => Number(card.remaining_sessions) > 0)))

  const totalPages = Math.max(1, Math.ceil(customers.length / PAGE_SIZE))
  const visibleCustomers = customers.slice((Math.min(page, totalPages) - 1) * PAGE_SIZE, Math.min(page, totalPages) * PAGE_SIZE)

  return (
    <div className="list-panel treatment-customers">
      <div className="list-toolbar">
        <div className="search-box">
          <Search size={17} />
          <input
            aria-label="Tìm kiếm"
            placeholder="Tìm khách hàng..."
            value={search}
            onChange={e => { onSearch(e.target.value); setPage(1); setExpanded(null); setActive(null) }}
          />
        </div>
        <span className="list-count">{customers.length} khách hàng</span>
      </div>

      {message && <p role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert'}>{message}</p>}

      {error ? (
        <div className="empty-state">
          <h3>Không tải được dữ liệu</h3>
          <p>{error.message}</p>
          <button className="btn secondary" onClick={onRetry}>Thử lại</button>
        </div>
      ) : loading ? (
        <div className="skeleton-list" aria-label="Đang tải">Đang tải dữ liệu...</div>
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
                {visibleCustomers.map(customer => {
                  const toggle = kind => {
                    setExpanded(expanded?.id === customer.id && expanded.kind === kind ? null : { id: customer.id, kind })
                    setActive(null)
                  }
                  const openRemaining = expanded?.id === customer.id && expanded.kind === 'remaining'
                  const openCompleted = expanded?.id === customer.id && expanded.kind === 'completed'

                  return (
                    <Fragment key={customer.id}>
                      <tr className="clickable" onClick={() => toggle(customer.cards.length ? 'remaining' : 'completed')}>
                        <td className="tcl-customer-name-cell" data-label="Khách hàng">{customer.name}</td>
                        <CustomerContactDesktop id={customer.id} />
                        <td data-label="Dịch vụ">
                          {customer.cards.length > 0 && (
                            <button
                              type="button"
                              className={`tcl-toggle-link${openRemaining ? ' is-open' : ''}`}
                              aria-expanded={openRemaining}
                              aria-label={`${customer.name}: ${customer.cards.length} dịch vụ`}
                              onClick={event => { event.stopPropagation(); toggle('remaining') }}
                            >
                              {customer.cards.length} dịch vụ {openRemaining ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}
                        </td>
                        <td data-label="Đã hoàn thành">
                          {customer.completed.length > 0 && (
                            <button
                              type="button"
                              className={`tcl-toggle-link is-finished${openCompleted ? ' is-open' : ''}`}
                              aria-expanded={openCompleted}
                              aria-label={`${customer.name}: ${customer.completed.length} đã hoàn thành`}
                              onClick={event => { event.stopPropagation(); toggle('completed') }}
                            >
                              {customer.completed.length} đã hoàn thành {openCompleted ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}
                        </td>
                      </tr>
                      {expanded?.id === customer.id && (
                        <tr className="treatment-expanded-row">
                          <td colSpan={5} className="tcl-expanded-cell">
                            <div className="tcl-cards-wrap">
                              {(openCompleted ? customer.completed : customer.cards).map(card => (
                                <TreatmentCard
                                  key={card.id}
                                  card={card}
                                  onOpen={onOpen}
                                  active={active}
                                  setActive={setActive}
                                  setMessage={setMessage}
                                  branchId={branchId}
                                  branches={branches}
                                  manager={manager}
                                  execution={execution}
                                  completed={openCompleted}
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
            {visibleCustomers.map(customer => {
              const toggle = kind => {
                setExpanded(expanded?.id === customer.id && expanded.kind === kind ? null : { id: customer.id, kind })
                setActive(null)
              }
              const openRemaining = expanded?.id === customer.id && expanded.kind === 'remaining'
              const openCompleted = expanded?.id === customer.id && expanded.kind === 'completed'

              return (
                <div className="tcl-mobile-item" key={customer.id}>
                  <div className="tcl-mobile-row" onClick={() => toggle(customer.cards.length ? 'remaining' : 'completed')}>
                    <div className="tcl-mobile-main">
                      <span className="tcl-mobile-name">{customer.name}</span>
                      <CustomerContactMobile id={customer.id} />
                    </div>
                    <div className="tcl-mobile-trailing">
                      {customer.cards.length > 0 && (
                        <button
                          type="button"
                          className={`tcl-toggle-link${openRemaining ? ' is-open' : ''}`}
                          onClick={event => { event.stopPropagation(); toggle('remaining') }}
                        >
                          {customer.cards.length} dịch vụ {openRemaining ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      )}
                      {customer.completed.length > 0 && (
                        <button
                          type="button"
                          className={`tcl-toggle-link is-finished${openCompleted ? ' is-open' : ''}`}
                          onClick={event => { event.stopPropagation(); toggle('completed') }}
                        >
                          {customer.completed.length} xong {openCompleted ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      )}
                    </div>
                  </div>
                  {expanded?.id === customer.id && (
                    <div className="tcl-cards-wrap">
                      {(openCompleted ? customer.completed : customer.cards).map(card => (
                        <TreatmentCard
                          key={card.id}
                          card={card}
                          onOpen={onOpen}
                          active={active}
                          setActive={setActive}
                          setMessage={setMessage}
                          branchId={branchId}
                          branches={branches}
                          manager={manager}
                          execution={execution}
                          completed={openCompleted}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          )}

          <Pagination page={Math.min(page, totalPages)} totalPages={totalPages} onPage={next => { setPage(next); setExpanded(null) }} />
        </>
      )}
    </div>
  )
}
