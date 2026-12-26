import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { History } from 'lucide-react'
import { getResource } from '../api/resources'
import { useAuth } from '../auth/AuthProvider'
import { canExecuteCard, canCloseTreatment, isTreatmentComplete, treatmentCards, treatmentHistoryGroups } from '../utils/todayTreatments'
import { dateOnly, formatSpaDate, today } from '../utils/format'
import TreatmentExecution from './TreatmentExecution'
import TreatmentCloseDialog from './TreatmentCloseDialog'
import TreatmentGroupedHistory from './TreatmentGroupedHistory'
import TreatmentHistoryList from './TreatmentHistoryList'
import TreatmentSessionDialog from './TreatmentSessionDialog'
import './TreatmentCardPanel.css'
import { useBranchCatalog } from '../hooks/useProductCatalog'

export function sessionBaseLabel(card) {
  return card.closed_at ? 'Đã ký kết thúc' : (card.total_sessions === null || card.remaining_sessions === null) ? 'Trọn đời' : `${card.remaining_sessions ?? '—'}/${card.total_sessions ?? '—'} buổi`
}

export function sessionLabel(card) {
  return card.closed_at ? 'Đã ký kết thúc' : (card.total_sessions === null || card.remaining_sessions === null) ? 'Trọn đời' : `${card.remaining_sessions ?? '—'}/${card.total_sessions ?? '—'} buổi${card.remaining_sessions != null && Number(card.remaining_sessions) === 0 ? ' · Đã hoàn thành' : ''}`
}

export default function TreatmentCardPanel({ card, branchId, showHistory = false, branches, onAssign, onUndo, onUpdated, onOpen, embedded = false, executionFilters }) {
  const { user } = useAuth(), qc = useQueryClient()
  const [historyOpen, setHistoryOpen] = useState(showHistory), [executing, setExecuting] = useState(false), [closing, setClosing] = useState(false), [session, setSession] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const detail = useQuery({ queryKey: ['treatments', 'card-detail', card.id, executionFilters], queryFn: () => getResource('treatments', card.id, executionFilters), enabled: !embedded })
  const branchesQuery = useBranchCatalog({ enabled: !branches })
  const current = embedded ? card : { ...card, ...detail.data }, grouped = Boolean(current.children?.length)
  const cards = treatmentCards(current)
  const activeChildren = current.children?.filter(c => !c.closed_at && (c.remaining_sessions === null || Number(c.remaining_sessions) > 0)) || []
  const totalChildren = current.children?.length || 0
  const childCount = activeChildren.length > 0 ? activeChildren.length : totalChildren
  const isComplete = isTreatmentComplete(current)
  const isLifetime = !grouped && !current.closed_at && (current.total_sessions === null || current.remaining_sessions === null)
  const canExecuteThisCard = !current.closed_at && cards.some(canExecuteCard)
  const histories = cards.flatMap(item => item.histories || []).filter(history => !history.deleted_at)
  const visitGroups = grouped ? treatmentHistoryGroups(current) : histories.map(history => ({ day: dateOnly(history.execution_date) }))
  const visitCount = visitGroups.length
  const todayExecutions = visitGroups.filter(group => group.day === today()).length
  const branchList = Array.isArray(branches) ? branches : (branches?.data || branchesQuery.data || [])

  // Tính phần trăm thanh tiến độ chuẩn O'HINA (hỗ trợ cả thẻ buổi, thẻ trọn đời và gói dịch vụ con)
  let progressLeft = ''
  let progressRight = ''
  let progressPercent = 0
  if (grouped) {
    const doneChildren = Math.max(0, totalChildren - activeChildren.length)
    progressLeft = `Gói ${totalChildren} dịch vụ con`
    progressRight = isComplete ? 'Hoàn thành' : `Còn ${activeChildren.length} dịch vụ`
    progressPercent = totalChildren > 0 ? Math.min(100, Math.round((doneChildren / totalChildren) * 100)) : 0
    if (isComplete) progressPercent = 100
  } else if (isLifetime) {
    progressLeft = `Đã thực hiện ${visitCount} buổi`
    progressRight = 'Trọn đời'
    progressPercent = visitCount > 0 ? 100 : 18
  } else {
    const total = Math.max(1, Number(current.total_sessions || 0))
    const remaining = Math.max(0, Number(current.remaining_sessions || 0))
    const done = Math.max(0, total - remaining)
    progressLeft = `Đã dùng ${done}/${total}`
    progressRight = current.closed_at ? 'Đã kết thúc' : remaining === 0 ? 'Hết buổi' : `Còn ${remaining}`
    progressPercent = current.closed_at ? 100 : Math.min(100, Math.round((done / total) * 100))
  }

  const statusText = current.closed_at
    ? 'Đã ký kết thúc'
    : isComplete
      ? 'Đã hoàn thành'
      : isLifetime
        ? 'Trọn đời'
        : 'Đang dùng'
  const statusTone = isComplete || current.closed_at ? 'is-muted' : 'is-done'

  async function refresh(updated) {
    if (updated) qc.setQueryData(['treatments', 'card-detail', card.id, executionFilters], updated)
    else if (!embedded) await detail.refetch()
    await onUpdated?.(updated)
  }

  return (
    <article className={`treatment-card-item treatment-root-panel tcp-modern-card ${grouped ? 'is-grouped-treatment' : 'is-single-treatment'}`}>
      <div className="tcp-card-top">
        <div className="tcp-card-info">
          <button
            type="button"
            className={`tcp-card-title${canExecuteThisCard ? '' : ' is-disabled'}`}
            disabled={!canExecuteThisCard}
            onClick={() => canExecuteThisCard && setExecuting(!executing)}
          >
            {current.product_name}
          </button>
          <div className="tcp-card-meta">
            {(current.purchase_date || current.created_at) && (
              <span>{formatSpaDate(current.purchase_date || current.created_at)}</span>
            )}
            {grouped && <span>· {childCount} liệu trình con</span>}
            <span className="treatment-today-column">
              {todayExecutions > 0 && <span className="today-execution-badge">Đã thực hiện {todayExecutions} buổi hôm nay</span>}
              {executionFilters && Number(current.matching_execution_count) > 0 && (
                <span className="treatment-execution-range-badge">
                  {current.matching_execution_count} buổi trong khoảng lọc
                  {current.latest_matching_execution_date ? ` · gần nhất ${formatSpaDate(current.latest_matching_execution_date)}` : ''}
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="treatment-completion-column tcp-card-status">
          <span className={`tcp-status-pill ${statusTone}`}>{statusText}</span>
        </div>
      </div>

      {!grouped && !isLifetime && (
        <div className="tcp-progress-block">
          <div className="tcp-progress-meta">
            <span>{progressLeft}</span>
            <span>{progressRight}</span>
          </div>
          <div className="tcp-progress-track">
            <div
              className={`tcp-progress-fill${isComplete || current.closed_at ? ' is-complete' : ''}`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      <div className="tcp-card-actions">
        <button
          type="button"
          className="btn secondary tcp-btn-history"
          aria-label={historyOpen ? 'Ẩn lịch sử' : 'Xem lịch sử'}
          aria-expanded={historyOpen}
          onClick={() => (onOpen ? onOpen(current) : setHistoryOpen(!historyOpen))}
        >
          <History size={14} aria-hidden="true" />
          <span>{historyOpen ? 'Ẩn lịch sử' : 'Lịch sử'}</span>
        </button>
        {canCloseTreatment(current) && !current.parent_treatment_id && ['MANAGER', 'STAFF'].includes(user.system_role) && (
          <button
            type="button"
            className="btn tcp-btn-close"
            aria-label="Kết thúc liệu trình"
            disabled={!embedded && !detail.isSuccess}
            onClick={() => setClosing(true)}
          >
            <span className="close-label-full">Kết thúc liệu trình</span>
            <span className="close-label-short" aria-hidden="true">Kết thúc</span>
          </button>
        )}
        {canExecuteThisCard && (
          <button
            type="button"
            className="btn primary tcp-btn-execute"
            disabled={!embedded && !detail.isSuccess}
            onClick={() => setExecuting(!executing)}
          >
            {executing ? 'Đóng' : 'Thực hiện'}{!executing && selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
          </button>
        )}
      </div>

      {detail.isError && (
        <p role="alert" className="form-alert tcp-alert">
          {detail.error.message} <button type="button" className="text-action" onClick={() => detail.refetch()}>Thử lại</button>
        </p>
      )}

      {executing && canExecuteThisCard && (
        <TreatmentExecution
          key={current.id}
          card={current}
          user={user}
          branchId={branchId}
          initialSelectedIds={selectedIds}
          onUpdated={() => { setSelectedIds([]); setExecuting(false); return refresh() }}
          onCancel={() => setExecuting(false)}
        />
      )}

      {historyOpen && (
        <div className="treatment-history tcp-history-box">
          <div className="treatment-history-header">
            <h4>
              Lịch sử thực hiện
              <span className="treatment-history-visit-count">
                {visitCount > 0 ? `Đã làm ${visitCount} lần` : 'Chưa làm lần nào'}
              </span>
            </h4>
          </div>
          {grouped ? (
            <TreatmentGroupedHistory
              card={current}
              user={user}
              branches={branchList}
              onAssign={onAssign}
              onUndo={onUndo}
              onUpdated={() => refresh()}
            />
          ) : (
            <TreatmentHistoryList
              histories={current.histories}
              branches={branchList}
              user={user}
              onAssign={onAssign}
              onUndo={onUndo}
              onFollowUp={history => setSession({ history, card: current })}
              onUpdated={() => refresh()}
            />
          )}
          {current.closed_at && (
            <details className="treatment-closure">
              <summary>Đã kết thúc: {formatSpaDate(current.closed_at, { timeStyle: 'short' })}</summary>
              {current.closure_note && <p>Ghi chú kết thúc: {current.closure_note}</p>}
            </details>
          )}
        </div>
      )}

      {closing && <TreatmentCloseDialog card={current} onClose={() => setClosing(false)} onUpdated={refresh} />}
      {session && <TreatmentSessionDialog {...session} user={user} onClose={() => setSession(null)} onUpdated={() => refresh()} />}
    </article>
  )
}
