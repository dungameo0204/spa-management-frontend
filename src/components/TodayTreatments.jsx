import { Fragment, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useBranch } from './AppShell'
import { useAuth } from '../auth/AuthProvider'
import { canUndoTreatmentExecution } from '../auth/permissions'
import { assignTreatmentStaffs, executeTreatment, getDailyTreatments, listResource, undoTreatmentExecution } from '../api/resources'
import { formatSpaDate, today } from '../utils/format'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import RoleStaffPicker from './RoleStaffPicker'
import ConfirmDialog from './ConfirmDialog'
import Pagination from './Pagination'
import MobileSelect from './MobileSelect'
import './TodayTreatments.css'

const PAGE_SIZE = 50
const shiftDay = (day, amount) => {
  const value = new Date(`${day}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + amount)
  return value.toISOString().slice(0, 10)
}

export default function TodayTreatments() {
  const { branchId } = useBranch(), { user } = useAuth(), qc = useQueryClient(), manager = user.system_role === 'MANAGER'
  const isMobile = useIsMobile()
  const [viewDate, setViewDate] = useState(today), [executionDate, setExecutionDate] = useState(today)
  const [page, setPage] = useState(1), [selected, setSelected] = useState(null), [undo, setUndo] = useState(null)
  const [staffs, setStaffs] = useState([]), [executionBranch, setExecutionBranch] = useState(''), [message, setMessage] = useState(''), [messageType, setMessageType] = useState('success')
  useAutoDismiss(message, messageType, setMessage)
  useEffect(() => { setPage(1); setSelected(null) }, [branchId])
  const todayDate = today(), viewingToday = viewDate === todayDate
  const dailyFilters = { date: viewDate, ...(branchId ? { branchId } : {}) }
  const daily = useQuery({
    queryKey: ['dashboard-treatments', 'daily', viewDate, branchId, page],
    queryFn: () => getDailyTreatments(dailyFilters, page, PAGE_SIZE),
  })
  const staffBranch = manager ? (selected ? executionBranch : branchId) : branchId
  const employees = useQuery({
    queryKey: ['staffs', 'today', staffBranch],
    queryFn: () => listResource('staffs', staffBranch ? { branchId: staffBranch } : {}, 1, 100),
    enabled: !manager || Boolean(staffBranch),
  })
  const branches = useQuery({
    queryKey: ['branches', 'dashboard-treatment'],
    queryFn: () => listResource('branches', {}, 1, 100),
    enabled: manager,
  })

  const rows = useMemo(() => daily.data?.data || [], [daily.data])
  const pages = Math.max(1, Number(daily.data?.totalPages || 1))
  const currentPage = Math.min(page, pages)

  // Gom nhóm theo ĐẦU KHÁCH HÀNG: khách làm nhiều dịch vụ trong ngày chỉ tính 1 khách
  const customerGroups = useMemo(() => {
    const map = new Map()
    for (const row of rows) {
      const key = row.card.customer_id ?? `name-${row.card.customer_name}`
      if (!map.has(key)) {
        map.set(key, {
          key,
          customerId: row.card.customer_id,
          customerName: row.card.customer_name,
          items: [],
        })
      }
      map.get(key).items.push(row)
    }
    return [...map.values()]
  }, [rows])

  const uniqueCustomerCount = daily.data?.totalCustomers ?? customerGroups.length

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
    qc.invalidateQueries({ queryKey: ['treatments'] })
    qc.invalidateQueries({ queryKey: ['commissions'] })
  }

  const mutation = useMutation({
    mutationFn: async ({ card, historyId, assigned, branch, execution_date }) => {
      if (historyId) return assignTreatmentStaffs(historyId, assigned)
      const createdHistory = await executeTreatment({
        treatment_id: card.id,
        ...(manager ? { branch_id: Number(branch), execution_date } : {}),
        staffs: [],
      })
      if (assigned.length) await assignTreatmentStaffs(createdHistory.treatmentHistoryId, assigned)
      return createdHistory
    },
    onSuccess: () => {
      invalidate()
      setMessageType('success')
      setMessage('Đã ghi nhận buổi và lưu nhân viên thực hiện.')
      setSelected(null)
    },
    onError: error => {
      setMessageType('error')
      setMessage(error.message)
    },
  })

  const undoMutation = useMutation({
    mutationFn: id => {
      const history = rows.find(row => row.history?.id === id)?.history
      if (!canUndoTreatmentExecution(user, history)) throw new Error('Bạn không có quyền hoàn tác buổi thực hiện này.')
      return undoTreatmentExecution(id)
    },
    onSuccess: () => {
      invalidate()
      setUndo(null)
      setSelected(null)
      setMessageType('success')
      setMessage('Đã hoàn tác buổi thực hiện.')
      setPage(1)
    },
    onError: error => {
      setUndo(null)
      setMessageType('error')
      setMessage(error.message)
    },
  })

  function changeViewDate(value) {
    if (!value || value > today()) return
    setViewDate(value)
    setPage(1)
    setSelected(null)
    setMessage('')
  }

  function pick(card, history) {
    if (selected?.card.id === card.id && selected.historyId === history?.id) {
      setSelected(null)
      setMessage('')
      return
    }
    setSelected({ card, historyId: history?.id })
    setExecutionDate(todayDate)
    setExecutionBranch(String(history?.branch_id || card.branch_id || branchId || ''))
    setStaffs((history?.staffs || []).map(staff => ({ staff_id: Number(staff.staff_id) })))
    setMessage('')
  }

  function handleCheckToggle(checked, card, history, active, canUndo) {
    if (checked) pick(card, history)
    else if (!history && active) { setSelected(null); setMessage('') }
    else if (history && canUndo) setUndo(history.id)
  }

  function save() {
    if (!selected.historyId && Number(selected.card.remaining_sessions) < 1) return setMessage('Thẻ đã hết buổi.')
    if (!selected.historyId && !viewingToday) return setMessage('Chỉ ghi nhận buổi mới trong ngày hôm nay.')
    if (manager && !selected.historyId && !Number(executionBranch)) return setMessage('Chọn cơ sở thực hiện trước khi xác nhận.')
    if (employees.isLoading || (manager && !employees.data)) return setMessage('Đang tải danh sách nhân viên. Vui lòng chờ trước khi xác nhận.')
    if (employees.isError) return setMessage(`Không tải được danh sách nhân viên: ${employees.error.message}`)
    if (employees.data?.totalPages > 1) return setMessage('Danh sách nhân viên vượt 100 người. Vui lòng kiểm tra phạm vi danh sách trước khi gán.')
    setMessage('')
    mutation.mutate({ ...selected, assigned: staffs, branch: executionBranch, execution_date: executionDate })
  }

  const needsBranchChoice = Boolean(selected && manager && !selected.historyId && !selected.card.branch_id && !branchId)

  function renderInlineEditor() {
    return (
      <div className="co-tick-form" style={{ marginTop: 6 }}>
        <div className="co-tick-grid">
          <label className="field">
            Cơ sở thực hiện
            <MobileSelect aria-label="Cơ sở thực hiện" value={executionBranch} onChange={event => { setExecutionBranch(event.target.value); setStaffs([]); setMessage('') }}>
              <option value="">Chọn cơ sở</option>
              {branches.data?.data?.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </MobileSelect>
          </label>
        </div>
        <RoleStaffPicker
          selected={staffs}
          onChange={setStaffs}
          branchId={staffBranch || 'required'}
          defaultOpen={false}
          confirmLabel="Xong"
        />
        <div className="co-tick-actions">
          <button type="button" className="btn secondary" onClick={() => { setSelected(null); setMessage('') }}>Hủy</button>
          <button type="button" className="btn primary" disabled={mutation.isPending || !navigator.onLine} onClick={save}>
            {mutation.isPending ? 'Đang lưu...' : 'Xác nhận'}
          </button>
        </div>
        {branches.isError && <p className="form-alert">Không tải được cơ sở: {branches.error.message}</p>}
        {message && <p role="alert" className="form-alert">{message}</p>}
      </div>
    )
  }

  return (
    <section className="section-card tt-section">
      <div className="tt-header">
        <div>
          <span className="eyebrow">KHÁCH LÀM DỊCH VỤ</span>
          <div className="tt-title-row">
            <h2>{viewingToday ? 'Khách hàng hôm nay' : `Khách hàng ngày ${formatSpaDate(viewDate)}`}</h2>
            {!daily.isLoading && !daily.error && (
              <span className="tt-customer-count">{uniqueCustomerCount} khách</span>
            )}
          </div>
        </div>

        <div className="tt-date-bar">
          <button type="button" className="icon-btn" aria-label="Ngày trước" onClick={() => changeViewDate(shiftDay(viewDate, -1))}>
            <ChevronLeft size={16} />
          </button>
          <input aria-label="Ngày xem" type="date" max={todayDate} value={viewDate} onChange={event => changeViewDate(event.target.value)} />
          <button type="button" className="btn secondary tt-today-btn" disabled={viewingToday} onClick={() => changeViewDate(todayDate)}>
            Hôm nay
          </button>
          <button type="button" className="icon-btn" aria-label="Ngày tiếp theo" disabled={viewingToday} onClick={() => changeViewDate(shiftDay(viewDate, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {message && !selected && <p role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert'}>{message}</p>}

      {daily.error ? (
        <p className="form-alert">Không tải được danh sách dịch vụ: {daily.error.message}</p>
      ) : daily.isLoading ? (
        <p className="small-muted">Đang tải danh sách...</p>
      ) : customerGroups.length ? (
        <>
          {!isMobile ? (
          <div className="table-scroll tt-desktop-table">
            <table>
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th>Dịch vụ</th>
                  <th>Đã làm</th>
                  <th>Nhân viên thực hiện</th>
                </tr>
              </thead>
              <tbody>
                {customerGroups.map(group => (
                  group.items.map(({ card, history, multiple }, idx) => {
                    const active = selected?.card.id === card.id && selected.historyId === history?.id
                    const canUndo = canUndoTreatmentExecution(user, history)
                    const suffix = multiple ? ` · Buổi #${history.id}` : ''
                    const staffNames = (history?.staffs || []).map(staff => staff.staff_name || staff.fullname).join(', ')
                    return (
                      <Fragment key={`${card.id}-${history?.id || 'new'}`}>
                        <tr data-history-id={history?.id} className={idx === 0 ? 'tt-group-start' : 'tt-group-continuation'}>
                          <td className="tt-customer-cell" data-label="Khách hàng">
                            {idx === 0 ? (
                              <>
                                {group.customerName}
                                {group.items.length > 1 && <span className="tt-customer-sub-count">{group.items.length} dịch vụ</span>}
                              </>
                            ) : null}
                          </td>
                          <td data-label="Dịch vụ">
                            {card.product_name}
                            {history && <small className="small-muted" style={{ display: 'block' }}>Buổi #{history.id}</small>}
                          </td>
                          <td data-label="Đã làm hôm nay">
                            <input
                              type="checkbox"
                              aria-label={`Đã làm ${card.customer_name} - ${card.product_name}${suffix}`}
                              checked={Boolean(history) || (active && !selected.historyId)}
                              disabled={(Boolean(history) && !canUndo) || (!history && (!viewingToday || Number(card.remaining_sessions) < 1)) || mutation.isPending || undoMutation.isPending}
                              onChange={event => handleCheckToggle(event.target.checked, card, history, active, canUndo)}
                            />
                          </td>
                          <td data-label="Nhân viên thực hiện">
                            {active ? 'Đang chọn nhân viên bên dưới' : history ? (
                              <button
                                type="button"
                                className={`tt-staff-chip-btn${staffNames ? '' : ' is-empty'}`}
                                onClick={() => pick(card, history)}
                                aria-label={`Sửa nhân viên ${card.customer_name} - ${card.product_name}${suffix}`}
                              >
                                {staffNames || 'Chưa gán NV · Sửa'}
                              </button>
                            ) : <span className="small-muted">Chưa thực hiện</span>}
                          </td>
                        </tr>
                        {active && needsBranchChoice && (
                          <tr className="today-staff-row">
                            <td colSpan={4}>{renderInlineEditor()}</td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })
                ))}
              </tbody>
            </table>
          </div>
          ) : (
          <div className="tt-mobile-groups">
            {customerGroups.map(group => (
              <div className="tt-mobile-group" key={group.key}>
                <div className="tt-mobile-group-head">
                  <strong>{group.customerName}</strong>
                  {group.items.length > 1 && <span>{group.items.length} dịch vụ</span>}
                </div>
                {group.items.map(({ card, history }) => {
                  const active = selected?.card.id === card.id && selected.historyId === history?.id
                  const canUndo = canUndoTreatmentExecution(user, history)
                  const staffNames = (history?.staffs || []).map(staff => staff.staff_name || staff.fullname).join(', ')
                  return (
                    <Fragment key={`m-${card.id}-${history?.id || 'new'}`}>
                      <div className="tt-mobile-row">
                        <input
                          type="checkbox"
                          checked={Boolean(history) || (active && !selected.historyId)}
                          disabled={(Boolean(history) && !canUndo) || (!history && (!viewingToday || Number(card.remaining_sessions) < 1)) || mutation.isPending || undoMutation.isPending}
                          onChange={event => handleCheckToggle(event.target.checked, card, history, active, canUndo)}
                        />
                        <div className="tt-mobile-row-info">
                          <span className="tt-mobile-row-title">{card.product_name}</span>
                          {history && <span className="tt-mobile-row-sub">Buổi #{history.id}</span>}
                        </div>
                        <div className="tt-mobile-staff-wrap">
                          {history ? (
                            <button
                              type="button"
                              className={`tt-staff-chip-btn${staffNames ? '' : ' is-empty'}`}
                              onClick={() => pick(card, history)}
                            >
                              {staffNames || 'Gán NV'}
                            </button>
                          ) : (
                            <span className="small-muted">Chưa làm</span>
                          )}
                        </div>
                      </div>
                      {active && needsBranchChoice && renderInlineEditor()}
                    </Fragment>
                  )
                })}
              </div>
            ))}
          </div>
          )}

          <Pagination page={currentPage} totalPages={pages} onPage={setPage} />
        </>
      ) : (
        <p className="small-muted">{viewingToday ? 'Chưa có khách làm dịch vụ hôm nay.' : `Chưa có khách làm dịch vụ ngày ${formatSpaDate(viewDate)}.`}</p>
      )}
      {selected && !needsBranchChoice && (
        <RoleStaffPicker
          key={`${selected.card.id}-${selected.historyId || 'new'}`}
          selected={staffs}
          onChange={setStaffs}
          branchId={staffBranch || 'required'}
          hideTrigger
          defaultOpen
          confirmLabel="Xác nhận"
          onConfirm={save}
          onClose={() => { setSelected(null); setMessage('') }}
        />
      )}
      {undo && <ConfirmDialog title="Hoàn tác buổi thực hiện?" message="Buổi thực hiện và tiền công đã ghi nhận sẽ bị hoàn tác." pending={undoMutation.isPending} onCancel={() => setUndo(null)} onConfirm={() => undoMutation.mutate(undo)} />}
    </section>
  )
}
