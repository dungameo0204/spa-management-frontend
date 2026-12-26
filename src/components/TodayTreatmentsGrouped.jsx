import { Fragment, useMemo, useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react'
import { useBranch } from './AppShell'
import { useAuth } from '../auth/AuthProvider'
import { canAssignTreatmentStaffs, canFollowUpTreatmentHistory, canUndoTreatmentExecution } from '../auth/permissions'
import { assignTreatmentStaffs, getResource, listResource, listAllResource, undoTreatmentExecution, updateGroupedTreatmentExecution } from '../api/resources'
import { formatSpaDate, today } from '../utils/format'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import RoleStaffPicker from './RoleStaffPicker'
import ConfirmDialog from './ConfirmDialog'
import RefreshButton from './RefreshButton'
import TreatmentSessionDialog from './TreatmentSessionDialog'
import TreatmentGroupSessionDialog from './TreatmentGroupSessionDialog'
import { todayTreatmentRows, treatmentCards, mergeTreatmentCards } from '../utils/todayTreatments'
import Pagination from './Pagination'
import './TodayTreatments.css'
import { useStaffCatalog } from '../hooks/useProductCatalog'
import DateInput from './DateInput'

export default function TodayTreatments() {
  const isMobile = useIsMobile()
  const { branchId } = useBranch(), { user } = useAuth(), qc = useQueryClient()
  const manager = user.system_role === 'MANAGER'
  const [viewDate, setViewDate] = useState(today)
  const [filterMode, setFilterMode] = useState('day')
  const [rangeStart, setRangeStart] = useState(today), [rangeEnd, setRangeEnd] = useState(today)
  const [appliedRange, setAppliedRange] = useState(() => ({ start: today(), end: today() }))
  const [sessionEditor, setSessionEditor] = useState(null)
  const [page, setPage] = useState(1), [selected, setSelected] = useState(null), [undo, setUndo] = useState(null), [groupRemoval, setGroupRemoval] = useState(null)
  const [staffs, setStaffs] = useState([]), [message, setMessage] = useState(''), [messageType, setMessageType] = useState('success')
  useAutoDismiss(message, messageType, setMessage)

  const todayDate = today(), rangeActive = filterMode === 'range'
  const executionStartDate = rangeActive ? appliedRange.start : viewDate
  const executionEndDate = rangeActive ? appliedRange.end : viewDate
  const viewingToday = !rangeActive && viewDate === todayDate
  const resetInteraction = () => { setPage(1); setSelected(null); setUndo(null); setGroupRemoval(null); setMessage('') }
  const query = useQuery({ queryKey: ['dashboard-treatments', executionStartDate, executionEndDate, branchId], queryFn: async () => {
    const executionFilters = { executionStartDate, executionEndDate }
    const executedCards = await listAllResource('treatments', executionFilters)
    return mergeTreatmentCards(executedCards)
  } })
  const staffBranch = selected?.branchId || branchId
  const staffCatalog = useStaffCatalog({ enabled: !manager || Boolean(staffBranch) })
  const employees = { ...staffCatalog, data: (staffCatalog.data || []).filter(staff => !staffBranch || Number(staff.branch_id) === Number(staffBranch)) }
  const roles = useQuery({ queryKey: ['roles', 'staff-picker'], queryFn: () => listResource('roles', {}, 1, 100) })
  function staffSummary(history) {
    return (history.staffs || []).map(staff => {
      const role = staff.role_name || staff.role_type || roles.data?.data?.find(role => Number(role.id) === Number(staff.role_id))?.name || ''
      return `${role.replace(/^bác sĩ/i, 'BS').replace(/^kỹ thuật viên/i, 'KTV')} ${staff.staff_name || staff.fullname || `#${staff.staff_id}`}`.trim()
    }).join(' · ')
  }
  const allCards = query.data || []
  // The list endpoint includes child cards but not their execution histories.
  // Only skip detail requests when histories are explicitly present on every card.
  const cardDetails = useQueries({ queries: allCards.map(card => ({
    queryKey: ['dashboard-treatments', 'detail', card.id, executionStartDate, executionEndDate],
    queryFn: () => getResource('treatments', card.id, { executionStartDate, executionEndDate }),
    enabled: treatmentCards(card).some(item => !Array.isArray(item.histories)),
    initialData: treatmentCards(card).every(item => Array.isArray(item.histories)) ? card : undefined,
  })) })
  const detailError = cardDetails.find(detail => detail.isError)?.error
  const rows = todayTreatmentRows(allCards, cardDetails, executionStartDate, executionEndDate, branchId)

  // Gom các dòng theo khối lượt thực hiện (block) để không bao giờ bị cắt đôi giữa 2 trang
  const blocks = useMemo(() => {
    const list = []
    let currentBlock = null
    for (const row of rows) {
      if (row.group) {
        currentBlock = { day: row.day, groupRow: row, childRows: [] }
        list.push(currentBlock)
      } else if (currentBlock && row.child) {
        currentBlock.childRows.push(row)
      } else {
        currentBlock = null
        list.push({ day: row.day, groupRow: null, childRows: [row] })
      }
    }
    list.sort((a, b) => a.day.localeCompare(b.day) || Number(a.groupRow?.history?.id || a.childRows[0]?.history?.id || 0) - Number(b.groupRow?.history?.id || b.childRows[0]?.history?.id || 0))
    return list
  }, [rows])

  // Gom blocks theo (ngày + đầu khách hàng) để phân trang đúng 20 khách hàng / trang
  const customerPageUnits = useMemo(() => {
    const unitMap = new Map()
    for (const block of blocks) {
      const card = block.groupRow?.card || block.childRows[0]?.card
      const custKey = card?.customer_id ?? `name-${card?.customer_name || 'unknown'}`
      const unitKey = `${block.day}::${custKey}`
      if (!unitMap.has(unitKey)) {
        unitMap.set(unitKey, {
          day: block.day,
          custKey,
          customerName: card?.customer_name || 'Khách hàng',
          blocks: [],
        })
      }
      unitMap.get(unitKey).blocks.push(block)
    }
    return [...unitMap.values()]
  }, [blocks])

  // Đếm theo ĐẦU KHÁCH HÀNG duy nhất (không tách lẻ theo từng thẻ)
  const uniqueCustomerCount = useMemo(() => {
    const keys = new Set()
    for (const unit of customerPageUnits) keys.add(unit.custKey)
    return keys.size
  }, [customerPageUnits])

  const PAGE_SIZE = 20
  const pages = Math.max(1, Math.ceil(customerPageUnits.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages)
  const startIdx = (currentPage - 1) * PAGE_SIZE
  const endIdx = Math.min(startIdx + PAGE_SIZE, customerPageUnits.length)
  const visibleUnits = customerPageUnits.slice(startIdx, endIdx)
  const visibleBlocks = useMemo(() => visibleUnits.flatMap(unit => unit.blocks), [visibleUnits])

  // Gom theo ngày + khách hàng cho giao diện thẻ Mobile Native
  const mobileDayGroups = useMemo(() => {
    const dayMap = new Map()
    for (const unit of visibleUnits) {
      if (!dayMap.has(unit.day)) dayMap.set(unit.day, [])
      dayMap.get(unit.day).push({
        key: `${unit.day}-${unit.custKey}`,
        customerName: unit.customerName,
        blocks: unit.blocks,
      })
    }
    return [...dayMap.entries()].map(([day, customers]) => ({
      day,
      customers,
    }))
  }, [visibleUnits])

  function changeViewDate(offset) {
    const date = new Date(`${viewDate}T12:00:00+07:00`)
    date.setUTCDate(date.getUTCDate() + offset)
    setViewDate(date.toISOString().slice(0, 10)); resetInteraction()
  }
  function selectViewDate(value) {
    if (!value || value > todayDate) return
    setFilterMode('day'); setViewDate(value); resetInteraction()
  }
  function applyRange() {
    if (!rangeStart || !rangeEnd) { setMessageType('error'); setMessage('Vui lòng chọn đủ từ ngày và đến ngày.'); return }
    if (rangeStart > rangeEnd) { setMessageType('error'); setMessage('Từ ngày không được sau đến ngày.'); return }
    if (rangeEnd > todayDate) { setMessageType('error'); setMessage('Không thể xem ngày trong tương lai.'); return }
    setAppliedRange({ start: rangeStart, end: rangeEnd }); resetInteraction()
  }
  function applyPreset(start, end) {
    setFilterMode('range'); setRangeStart(start); setRangeEnd(end); setAppliedRange({ start, end }); resetInteraction()
  }
  function viewSingleDay(day) { setFilterMode('day'); setViewDate(day); resetInteraction() }
  async function refreshTreatments() {
    setSelected(null); setUndo(null); setGroupRemoval(null); setMessage('')
    try {
      await query.refetch()
    } catch (error) {
      setMessageType('error'); setMessage(`Không tải lại được danh sách khách hàng: ${error.message}`)
    }
  }
  const mutation = useMutation({
    mutationFn: async draft => {
      if (draft.type === 'group') return updateGroupedTreatmentExecution(draft.parentHistoryId, {
        treatment_id: Number(draft.parentCard.id),
        children: draft.children.map(child => ({ treatment_id: Number(child.treatment_id), staffs: child.staffs })),
      })
      return assignTreatmentStaffs(draft.historyId, draft.staffs)
    },
    onSuccess: async (_, draft) => { qc.invalidateQueries({ queryKey: ['treatments'] }); qc.invalidateQueries({ queryKey: ['commissions'] }); try { await query.refetch(); setMessageType('success'); setMessage(draft.type === 'group' ? 'Đã cập nhật lần thực hiện nhóm.' : 'Đã lưu nhân viên thực hiện.'); setSelected(null); setGroupRemoval(null) } catch (error) { setMessageType('error'); setMessage(`Đã lưu nhưng chưa tải lại được danh sách: ${error.message}`); setGroupRemoval(null) } },
    onError: err => { qc.invalidateQueries({ queryKey: ['dashboard-treatments'] }); setGroupRemoval(null); setMessageType('error'); setMessage(err.message) },
  })
  const undoMutation = useMutation({ mutationFn: id => {
    const history = rows.find(row => Number(row.history?.id) === Number(id))?.history
    if (!history) throw new Error('Không tìm thấy lịch sử dịch vụ để hoàn tác. Vui lòng tải lại danh sách.')
    if (!canUndoTreatmentExecution(user, history)) throw new Error('Bạn không có quyền hoàn tác buổi thực hiện này.')
    return undoTreatmentExecution(id)
  }, onSuccess: async () => { qc.invalidateQueries({ queryKey: ['treatments'] }); qc.invalidateQueries({ queryKey: ['commissions'] }); try { await query.refetch(); setUndo(null); setSelected(null); setMessageType('success'); setMessage('Đã hoàn tác buổi hôm nay.') } catch (error) { setUndo(null); setMessageType('error'); setMessage(`Đã hoàn tác nhưng chưa tải lại được danh sách: ${error.message}`) } }, onError: err => { setUndo(null); setMessageType('error'); setMessage(err.message) } })
  function pick(card, history) {
    if (selected?.type !== 'group' && selected?.card?.id === card.id && selected.historyId === history?.id) { setSelected(null); setMessage(''); return }
    setSelected({ card, historyId: history?.id, branchId: history?.branch_id || branchId || card.branch_id || '' })
    setStaffs((history?.staffs || []).map(s => ({ staff_id: Number(s.staff_id) })))
    setMessage('')
  }
  function groupChildren(childRows, current) {
    return current || childRows.filter(row => row.history).map(row => ({ treatment_id: Number(row.card.id), staffs: (row.history.staffs || []).map(staff => ({ staff_id: Number(staff.staff_id) })) }))
  }
  function openGroupDraft(parentCard, parentHistory, childRows, card, history) {
    const current = selected?.type === 'group' && Number(selected.parentHistoryId) === Number(parentHistory.id) ? selected.children : null
    const children = groupChildren(childRows, current)
    setSelected({ type: 'group', parentCard, parentHistoryId: parentHistory.id, branchId: parentHistory.branch_id || branchId || parentCard.branch_id || '', children, activeTreatmentId: Number(card.id), showStaffPicker: true })
    setStaffs(children.find(item => Number(item.treatment_id) === Number(card.id))?.staffs || (history?.staffs || []).map(staff => ({ staff_id: Number(staff.staff_id) })))
    setMessage('')
  }
  function toggleGroupChild(parentCard, parentHistory, childRows, card, history, checked) {
    if (!canUndoTreatmentExecution(user, parentHistory)) return
    const current = selected?.type === 'group' && Number(selected.parentHistoryId) === Number(parentHistory.id) ? selected.children : null
    const existing = groupChildren(childRows, current)
    const children = checked
      ? [...existing.filter(item => Number(item.treatment_id) !== Number(card.id)), { treatment_id: Number(card.id), staffs: (history?.staffs || []).map(staff => ({ staff_id: Number(staff.staff_id) })) }]
      : existing.filter(item => Number(item.treatment_id) !== Number(card.id))
    if (!checked) {
      setGroupRemoval({
        draft: { type: 'group', parentCard, parentHistoryId: parentHistory.id, branchId: parentHistory.branch_id || branchId || parentCard.branch_id || '', children },
        serviceName: card.product_name || `dịch vụ #${card.id}`,
        removesVisit: children.length === 0,
      })
      return
    }
    setSelected({ type: 'group', parentCard, parentHistoryId: parentHistory.id, branchId: parentHistory.branch_id || branchId || parentCard.branch_id || '', children, activeTreatmentId: Number(card.id), showStaffPicker: checked })
    setStaffs(children.find(item => Number(item.treatment_id) === Number(card.id))?.staffs || [])
    setMessage('')
  }
  function changeGroupStaffs(nextStaffs) {
    setStaffs(nextStaffs)
    setSelected(current => current?.type === 'group' ? { ...current, children: current.children.map(child => Number(child.treatment_id) === Number(current.activeTreatmentId) ? { ...child, staffs: nextStaffs } : child) } : current)
  }
  function save() {
    if (!selected) return
    if (selected.type !== 'group' && (cardDetails.some(detail => detail.isFetching) || detailError)) { setMessageType('error'); return setMessage('Chưa tải đầy đủ lịch sử thực hiện. Vui lòng tải lại trước khi xác nhận.') }
    if (selected.type !== 'group' || selected.showStaffPicker) {
      if (employees.isLoading || (manager && !employees.data)) { setMessageType('error'); return setMessage('Đang tải danh sách nhân viên. Vui lòng chờ trước khi xác nhận.') }
      if (employees.isError) { setMessageType('error'); return setMessage(`Không tải được danh sách nhân viên: ${employees.error.message}`) }
    }
    setMessage('')
    mutation.mutate(selected.type === 'group' ? selected : { type: 'staffs', historyId: selected.historyId, staffs })
  }
  function confirmGroupRemoval() {
    if (!groupRemoval || mutation.isPending || !navigator.onLine) return
    setMessage('')
    mutation.mutate(groupRemoval.draft)
  }

  return (
    <section className="section-card today-treatments tt-section">
      <div className="surface-heading today-treatments-heading">
        <div>
          <span className="eyebrow">KHÁCH LÀM DỊCH VỤ</span>
          <div className="tt-title-row">
            <h2>{rangeActive ? `Khách hàng từ ${formatSpaDate(executionStartDate)} đến ${formatSpaDate(executionEndDate)}` : viewingToday ? 'Khách hàng hôm nay' : `Khách hàng ngày ${formatSpaDate(viewDate)}`}</h2>
            {!query.isLoading && !query.isError && (
              <span className="tt-customer-count">{uniqueCustomerCount} khách</span>
            )}
          </div>
        </div>
        <div className="today-filter-controls">
          <div className="today-filter-mode" role="group" aria-label="Chế độ xem khách hàng">
            <button type="button" className={rangeActive ? 'tt-mode-btn' : 'tt-mode-btn is-active'} onClick={() => { setFilterMode('day'); resetInteraction() }}>Theo ngày</button>
            <button type="button" className={rangeActive ? 'tt-mode-btn is-active' : 'tt-mode-btn'} onClick={() => { setFilterMode('range'); resetInteraction() }}>Khoảng ngày</button>
          </div>
          {rangeActive ? (
            <div className="today-range-picker" role="group" aria-label="Chọn khoảng ngày xem khách hàng">
              <label className="today-date-input"><span>Từ ngày</span><DateInput aria-label="Từ ngày" max={todayDate} value={rangeStart} onChange={setRangeStart} /></label>
              <span className="today-range-separator" aria-hidden="true">→</span>
              <label className="today-date-input"><span>Đến ngày</span><DateInput aria-label="Đến ngày" max={todayDate} value={rangeEnd} onChange={setRangeEnd} /></label>
              <button type="button" className="btn primary today-button" onClick={applyRange}>Xem</button>
              <div className="today-range-presets">
                <button type="button" className="btn secondary" onClick={() => applyPreset(todayDate, todayDate)}>Hôm nay</button>
                <button type="button" className="btn secondary" onClick={() => { const start = new Date(`${todayDate}T12:00:00+07:00`); start.setUTCDate(start.getUTCDate() - 6); applyPreset(start.toISOString().slice(0, 10), todayDate) }}>7 ngày qua</button>
                <button type="button" className="btn secondary" onClick={() => applyPreset(`${todayDate.slice(0, 8)}01`, todayDate)}>Tháng này</button>
              </div>
            </div>
          ) : (
            <div className="today-date-picker" role="group" aria-label="Chọn ngày xem khách hàng">
              <button type="button" className="icon-btn" aria-label="Ngày trước" onClick={() => changeViewDate(-1)}><ChevronLeft size={18} /></button>
              <label className="today-date-input"><span>Ngày xem</span><DateInput aria-label="Ngày xem" max={todayDate} value={viewDate} onChange={selectViewDate} /></label>
              <button type="button" className="btn secondary today-button" disabled={viewingToday} onClick={() => selectViewDate(todayDate)}>Hôm nay</button>
              <button type="button" className="icon-btn" aria-label="Ngày tiếp theo" disabled={viewingToday} onClick={() => changeViewDate(1)}><ChevronRight size={18} /></button>
            </div>
          )}
        </div>
      </div>

      <div className="today-treatments-status-row">
        <p className="small-muted">
          {rangeActive
            ? <>Đang xem các buổi đã thực hiện từ {formatSpaDate(executionStartDate)} đến {formatSpaDate(executionEndDate)}. Chọn một ngày để xem và thao tác nhanh từng ngày.</>
            : viewingToday
              ? <>Các lần thực hiện hôm nay. Với liệu trình nhóm, tick/bỏ tick và nhân viên được lưu cùng lúc cho cả lần đến.{!manager && ' Nhân viên chỉ được sửa/xóa lịch sử có ngày thực hiện và ngày tạo đều là hôm nay, tại cơ sở của mình.'}</>
              : manager
                ? <>Đang xem các buổi đã thực hiện ngày {formatSpaDate(viewDate)}. Quản lý có thể sửa lần thực hiện, nhân viên hoặc hoàn tác tại ngày này.</>
                : <>Đang xem các buổi đã thực hiện ngày {formatSpaDate(viewDate)}. Nhân viên chỉ có thể gán lại nhân viên thực hiện.</>}
        </p>
        <div className="list-toolbar today-treatments-toolbar">
          <span className="list-count">{blocks.length} lượt làm</span>
          <RefreshButton label="Tải lại danh sách khách hàng" disabled={query.isFetching} onClick={refreshTreatments} />
        </div>
      </div>

      {message && !selected && <p role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert'}>{message}</p>}
      {detailError && <p role="alert" className="form-alert">Không tải được lịch sử thực hiện: {detailError.message}</p>}

      {query.isError ? (
        <p className="form-alert">Không tải được thẻ: {query.error.message}</p>
      ) : query.isLoading ? (
        <p className="small-muted">Đang tải thẻ...</p>
      ) : blocks.length ? (
        <>
          {!isMobile ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Khách hàng</th>
                    <th>Dịch vụ</th>
                    <th>{viewingToday ? 'Đã làm hôm nay' : 'Đã thực hiện'}</th>
                    <th>Nhân viên thực hiện</th>
                    <th>Ghi chú</th>
                  </tr>
                </thead>
                {visibleBlocks.map((block, index) => (
                  <Fragment key={block.groupRow ? `block-group-${block.groupRow.card.id}-${block.groupRow.groupKey || '0'}` : `block-standalone-${block.childRows[0]?.card.id}-${block.childRows[0]?.history?.id || 'new'}`}>
                    {rangeActive && (index === 0 || visibleBlocks[index - 1].day !== block.day) && (
                      <tbody className="today-range-day">
                        <tr>
                          <th colSpan={5}>
                            <span>{block.day === todayDate ? `${formatSpaDate(block.day)} · Hôm nay` : formatSpaDate(block.day)}</span>
                            <button type="button" className="text-action" onClick={() => viewSingleDay(block.day)}>Xem riêng ngày này</button>
                          </th>
                        </tr>
                      </tbody>
                    )}
                    <tbody className="today-visit">
                      {block.groupRow && (() => {
                        const { card, groupKey, groupTitle, history: groupHistory, sessions: rowSessions } = block.groupRow
                        const sessions = rowSessions || []
                        const groupNote = groupHistory?.note
                        return (
                          <tr key={`group-${card.id}-${groupKey || '0'}`} className="today-treatment-group" data-history-id={groupHistory?.id}>
                            <td data-label="Khách hàng"><strong>{card.customer_name}</strong></td>
                            <td colSpan={3}>
                              <div className="today-group-heading">
                                <strong>{groupTitle || card.product_name}</strong>
                                <small>{sessions.length ? `${sessions.length} dịch vụ` : `${card.children?.length || 0} dịch vụ`}</small>
                              </div>
                            </td>
                            <td data-label="Ghi chú">
                              {groupHistory ? (
                                <div className="today-treatment-note">
                                  <span title={groupNote || ''}>{groupNote || '—'}</span>
                                  <button type="button" className="session-followup-button" aria-label={`Sửa ghi chú #${groupHistory.id}`} title="Sửa ghi chú" onClick={() => setSessionEditor({ card, history: groupHistory, group: true })}>
                                    <Pencil size={14} aria-hidden="true" />
                                  </button>
                                </div>
                              ) : '—'}
                            </td>
                          </tr>
                        )
                      })()}
                      {block.childRows.map(row => {
                        const { card, history, multiple, child, groupKey } = row
                        const parentHistory = block.groupRow?.history
                        const groupedVisit = Boolean(parentHistory && Array.isArray(parentHistory.children))
                        const canUndo = canUndoTreatmentExecution(user, history)
                        const allowed = canFollowUpTreatmentHistory(user, history)
                        const canEditGroup = groupedVisit && canUndoTreatmentExecution(user, parentHistory)
                        const canAssign = canAssignTreatmentStaffs(user, history)
                        const draftChildren = selected?.type === 'group' && Number(selected.parentHistoryId) === Number(parentHistory?.id) ? selected.children : null
                        const checked = groupedVisit ? (draftChildren ? draftChildren.some(entry => Number(entry.treatment_id) === Number(card.id)) : Boolean(history)) : Boolean(history)
                        const suffix = multiple ? ` · Buổi #${history?.id}` : ''
                        const summary = history ? staffSummary(history) : ''
                        return (
                          <Fragment key={`row-${card.id}-${history?.id || 'new'}-${groupKey || 'standalone'}`}>
                            <tr className={child ? 'today-treatment-child' : 'today-treatment-standalone'} data-history-id={history?.id}>
                              <td data-label="Khách hàng">{child ? null : card.customer_name}</td>
                              <td data-label="Dịch vụ"><span className={child ? 'today-child-service' : undefined}>{card.product_name}</span></td>
                              <td data-label="Đã thực hiện">
                                <input
                                  type="checkbox"
                                  aria-label={`Đã làm ${card.customer_name} - ${card.product_name}${suffix}`}
                                  checked={checked}
                                  disabled={groupedVisit ? !canEditGroup || mutation.isPending || undoMutation.isPending || Boolean(groupRemoval) : !history || !canUndo || mutation.isPending || undoMutation.isPending}
                                  onChange={e => groupedVisit ? toggleGroupChild(block.groupRow.card, parentHistory, block.childRows, card, history, e.target.checked) : e.target.checked ? pick(card, history) : canUndo && setUndo(history.id)}
                                />
                              </td>
                              <td data-label="Nhân viên thực hiện">
                                {groupedVisit && checked && canEditGroup ? (
                                  <button type="button" className={`tt-staff-chip-btn${summary ? '' : ' is-empty'}`} onClick={() => openGroupDraft(block.groupRow.card, parentHistory, block.childRows, card, history)} aria-label={`Sửa nhân viên ${card.customer_name} - ${card.product_name}${suffix}`}>
                                    {history ? summary || 'Chưa gán NV' : 'Gán nhân viên'}
                                  </button>
                                ) : history ? canAssign ? (
                                  <button type="button" className={`tt-staff-chip-btn${summary ? '' : ' is-empty'}`} onClick={() => pick(card, history)} aria-label={`Sửa nhân viên ${card.customer_name} - ${card.product_name}${suffix}`}>
                                    {summary || 'Chưa gán NV'}
                                  </button>
                                ) : (summary || 'Chưa gán NV') : 'Chưa thực hiện'}
                              </td>
                              <td data-label="Ghi chú">
                                {!child && history ? (
                                  <div className="today-treatment-note">
                                    <span title={history.note || ''}>{history.note || '—'}</span>
                                    <button type="button" className="session-followup-button" aria-label={`${allowed ? 'Sửa ghi chú' : 'Xem ghi chú'} #${history.id} - ${card.customer_name}`} title={allowed ? 'Sửa ghi chú' : 'Xem ghi chú'} onClick={() => setSessionEditor({ card, history })}>
                                      <Pencil size={12} aria-hidden="true" />
                                    </button>
                                  </div>
                                ) : '—'}
                              </td>
                            </tr>
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </Fragment>
                ))}
              </table>
            </div>
          ) : (
            <div className="tt-mobile-groups">
              {mobileDayGroups.map(dayGroup => (
                <Fragment key={dayGroup.day}>
                  {rangeActive && (
                    <div className="tt-mobile-day-head">
                      <span>{dayGroup.day === todayDate ? `${formatSpaDate(dayGroup.day)} · Hôm nay` : formatSpaDate(dayGroup.day)}</span>
                      <button type="button" className="text-action" onClick={() => viewSingleDay(dayGroup.day)}>Xem riêng ngày này</button>
                    </div>
                  )}
                  {dayGroup.customers.map(custGroup => {
                    const totalServiceCount = custGroup.blocks.reduce((sum, blk) => sum + (blk.groupRow ? (blk.groupRow.sessions?.length || blk.childRows.length) : blk.childRows.length), 0)
                    return (
                      <div className="tt-mobile-group" key={custGroup.key}>
                        <div className="tt-mobile-group-head">
                          <strong>{custGroup.customerName}</strong>
                          {totalServiceCount > 1 && <span className="tt-mobile-count-pill">{totalServiceCount} dịch vụ</span>}
                        </div>
                        {custGroup.blocks.map(block => {
                          const groupKey = block.groupRow ? `m-blk-${block.groupRow.card.id}-${block.groupRow.groupKey || '0'}` : `m-blk-${block.childRows[0]?.card.id}-${block.childRows[0]?.history?.id || 'new'}`
                          return (
                            <div className="tt-mobile-visit" key={groupKey}>
                              {block.groupRow && (() => {
                                const { card, groupTitle, history: groupHistory, sessions: rowSessions } = block.groupRow
                                const sessions = rowSessions || []
                                const groupNote = groupHistory?.note
                                return (
                                  <>
                                    <div className="tt-mobile-package-head">
                                      <div className="tt-mobile-package-info">
                                        <strong>{groupTitle || card.product_name}</strong>
                                        <small>{sessions.length ? `${sessions.length} dịch vụ` : `${card.children?.length || 0} dịch vụ`}</small>
                                      </div>
                                      {groupHistory && (
                                        <button
                                          type="button"
                                          className={`session-followup-button tt-mobile-note-btn${groupNote ? ' has-value' : ''}`}
                                          aria-label={`Sửa ghi chú #${groupHistory.id}`}
                                          title={groupNote || 'Sửa ghi chú'}
                                          onClick={() => setSessionEditor({ card, history: groupHistory, group: true })}
                                        >
                                          <Pencil size={13} aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
                                    {groupNote && (
                                      <button type="button" className="tt-mobile-row-note" title={groupNote} onClick={() => groupHistory && setSessionEditor({ card, history: groupHistory, group: true })}>
                                        {groupNote}
                                      </button>
                                    )}
                                  </>
                                )
                              })()}
                              {block.childRows.map(row => {
                                const { card, history, multiple, child, groupKey: rowGroupKey } = row
                                const parentHistory = block.groupRow?.history
                                const groupedVisit = Boolean(parentHistory && Array.isArray(parentHistory.children))
                                const canUndo = canUndoTreatmentExecution(user, history)
                                const allowed = canFollowUpTreatmentHistory(user, history)
                                const canEditGroup = groupedVisit && canUndoTreatmentExecution(user, parentHistory)
                                const canAssign = canAssignTreatmentStaffs(user, history)
                                const draftChildren = selected?.type === 'group' && Number(selected.parentHistoryId) === Number(parentHistory?.id) ? selected.children : null
                                const checked = groupedVisit ? (draftChildren ? draftChildren.some(entry => Number(entry.treatment_id) === Number(card.id)) : Boolean(history)) : Boolean(history)
                                const suffix = multiple ? ` · Buổi #${history?.id}` : ''
                                const summary = history ? staffSummary(history) : ''

                                return (
                                  <Fragment key={`m-row-${card.id}-${history?.id || 'new'}-${rowGroupKey || 'standalone'}`}>
                                      <div className="tt-mobile-row-wrap" data-history-id={history?.id}>
                                      <div className="tt-mobile-row">
                                        <input
                                          type="checkbox"
                                          aria-label={`Đã làm ${card.customer_name} - ${card.product_name}${suffix}`}
                                          checked={checked}
                                          disabled={groupedVisit ? !canEditGroup || mutation.isPending || undoMutation.isPending || Boolean(groupRemoval) : !history || !canUndo || mutation.isPending || undoMutation.isPending}
                                          onChange={e => groupedVisit ? toggleGroupChild(block.groupRow.card, parentHistory, block.childRows, card, history, e.target.checked) : e.target.checked ? pick(card, history) : canUndo && setUndo(history.id)}
                                        />
                                        <div className="tt-mobile-row-info">
                                          <span className="tt-mobile-row-title">{card.product_name}</span>
                                        </div>
                                        <div className="tt-mobile-row-actions">
                                          <div className="tt-mobile-staff-wrap">
                                            {groupedVisit && checked && canEditGroup ? (
                                              <button type="button" className={`tt-staff-chip-btn${summary ? '' : ' is-empty'}`} onClick={() => openGroupDraft(block.groupRow.card, parentHistory, block.childRows, card, history)} aria-label={`Sửa nhân viên ${card.customer_name} - ${card.product_name}${suffix}`}>
                                                {history ? summary || 'Gán NV' : 'Gán NV'}
                                              </button>
                                            ) : history ? canAssign ? (
                                              <button type="button" className={`tt-staff-chip-btn${summary ? '' : ' is-empty'}`} onClick={() => pick(card, history)} aria-label={`Sửa nhân viên ${card.customer_name} - ${card.product_name}${suffix}`}>
                                                {summary || 'Gán NV'}
                                              </button>
                                            ) : (
                                              <span className="small-muted">{summary || 'Chưa gán NV'}</span>
                                            ) : (
                                              <span className="small-muted">Chưa làm</span>
                                            )}
                                          </div>
                                          {!child && history && (
                                            <button
                                              type="button"
                                              className={`session-followup-button tt-mobile-note-btn${history.note ? ' has-value' : ''}`}
                                              aria-label={`${allowed ? 'Sửa ghi chú' : 'Xem ghi chú'} #${history.id} - ${card.customer_name}`}
                                              title={allowed ? 'Sửa ghi chú' : 'Xem ghi chú'}
                                              onClick={() => setSessionEditor({ card, history })}
                                            >
                                              <Pencil size={12} aria-hidden="true" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      {!child && history?.note && (
                                        <button type="button" className="tt-mobile-row-note" title={history.note} onClick={() => setSessionEditor({ card, history })}>
                                          {history.note}
                                        </button>
                                      )}
                                      </div>
                                  </Fragment>
                                )
                              })}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </Fragment>
              ))}
            </div>
          )}

          <Pagination page={currentPage} totalPages={pages} onPage={setPage} />
        </>
      ) : (
        <p className="small-muted">
          {rangeActive
            ? `Chưa có khách làm dịch vụ từ ${formatSpaDate(executionStartDate)} đến ${formatSpaDate(executionEndDate)}.`
            : viewingToday
              ? 'Chưa có khách làm dịch vụ hôm nay.'
              : `Chưa có khách làm dịch vụ ngày ${formatSpaDate(viewDate)}.`}
        </p>
      )}
      {undo && <ConfirmDialog title="Hoàn tác buổi thực hiện?" message="Buổi thực hiện và tiền công đã ghi nhận sẽ bị hoàn tác." pending={undoMutation.isPending} onCancel={() => setUndo(null)} onConfirm={() => undoMutation.mutate(undo)} />}
      {groupRemoval && <ConfirmDialog title="Bỏ dịch vụ khỏi lần thực hiện?" message={groupRemoval.removesVisit ? `Bỏ ${groupRemoval.serviceName} sẽ xóa lần thực hiện này và hoàn lại buổi dịch vụ.` : `Bỏ ${groupRemoval.serviceName} sẽ hoàn lại buổi dịch vụ này khỏi lần thực hiện.`} pending={mutation.isPending} confirmLabel="Bỏ dịch vụ" onCancel={() => setGroupRemoval(null)} onConfirm={confirmGroupRemoval} />}
      {sessionEditor && (sessionEditor.group ? <TreatmentGroupSessionDialog card={sessionEditor.card} history={sessionEditor.history} user={user} onClose={() => setSessionEditor(null)} /> : <TreatmentSessionDialog history={sessionEditor.history} card={sessionEditor.card} user={user} onClose={() => setSessionEditor(null)} />)}
      {selected && (selected.type !== 'group' || selected.showStaffPicker) && (
        <RoleStaffPicker
          key={`tt-rsp-${selected.type}-${selected.historyId || selected.activeTreatmentId}`}
          selected={staffs}
          onChange={selected.type === 'group' ? changeGroupStaffs : setStaffs}
          branchId={staffBranch || 'required'}
          defaultOpen
          hideTrigger
          confirmLabel={mutation.isPending ? 'Đang lưu...' : selected.type === 'group' ? 'Lưu thay đổi' : 'Xác nhận'}
          confirmDisabled={mutation.isPending || !navigator.onLine}
          errorMessage={message}
          onConfirm={save}
          onClose={() => { setSelected(null); setMessage('') }}
        />
      )}
    </section>
  )
}
