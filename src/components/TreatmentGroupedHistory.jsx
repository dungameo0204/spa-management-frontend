import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, FileText, RotateCcw, Users } from 'lucide-react'
import { formatSpaDate } from '../utils/format'
import { treatmentHistoryGroups } from '../utils/todayTreatments'
import { canUndoTreatmentExecution } from '../auth/permissions'
import { assignTreatmentStaffs } from '../api/resources'
import TreatmentGroupSessionDialog from './TreatmentGroupSessionDialog'
import RoleStaffPicker from './RoleStaffPicker'

export default function TreatmentGroupedHistory({ card, user, branches, onAssign, onUndo, onUpdated }) {
  const qc = useQueryClient()
  const [sessionGroup, setSessionGroup] = useState(null)
  const [editing, setEditing] = useState(null)
  const [draftStaffs, setDraftStaffs] = useState([])
  const [error, setError] = useState('')
  const groups = treatmentHistoryGroups(card)

  const assignMutation = useMutation({
    mutationFn: ({ historyId, staffs }) => assignTreatmentStaffs(historyId, staffs),
    onSuccess: async () => {
      setEditing(null)
      setError('')
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['treatments'] }),
        qc.invalidateQueries({ queryKey: ['treatment-customers'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-treatments'] }),
        qc.invalidateQueries({ queryKey: ['commissions'] }),
      ])
      await onUpdated?.()
    },
    onError: err => setError(err.message),
  })

  if (!groups.length) return <p className="small-muted">Chưa thực hiện buổi nào.</p>

  function handleAssignClick(history) {
    if (onAssign) {
      onAssign(history)
      return
    }
    setError('')
    setDraftStaffs((history.staffs || []).map(s => ({ staff_id: Number(s.staff_id) })))
    setEditing(history)
  }

  return (
    <div className="th-modern-list treatment-grouped-history">
      {error && <p role="alert" className="form-alert">{error}</p>}
      {groups.map(group => {
        const branch = group.branch_name || branches?.find(item => Number(item.id) === Number(group.branch_id))?.name || (Number(group.branch_id) === Number(user.branch_id) ? user.branch_name : null) || (group.branch_id != null ? `CS ${group.branch_id}` : '')
        const groupNote = group.history?.note
        return (
          <section className="th-modern-card treatment-history-day" key={group.key} data-history-id={group.historyId}>
            <div className="th-modern-top">
              <div className="th-modern-date">
                <CalendarDays size={13} aria-hidden="true" />
                <strong>{formatSpaDate(group.day)}</strong>
                {branch && <span className="th-modern-branch">· {branch}</span>}
              </div>
              <button type="button" className="th-act-btn" onClick={() => setSessionGroup(group)}>
                <FileText size={13} aria-hidden="true" />
                <span>Ghi chú</span>
              </button>
            </div>
            {groupNote && <p className="th-modern-note">{groupNote}</p>}
            <div className="th-grouped-services">
              {group.sessions.map(entry => {
                const canEdit = user.system_role === 'MANAGER' || (entry.history.branch_id != null && Number(entry.history.branch_id) === Number(user.branch_id))
                const names = entry.history.staffs?.map(staff => staff.staff_name).filter(Boolean).join(', ')
                return (
                  <div className="th-grouped-row" key={entry.history.id}>
                    <div className="th-grouped-row-main">
                      <span className="th-grouped-name">{entry.card.product_name}</span>
                      {names ? (
                        <span className="th-staff-chip">{names}</span>
                      ) : (
                        <span className="th-staff-empty">Chưa gán nhân viên</span>
                      )}
                    </div>
                    <div className="th-modern-actions">
                      {canEdit && (
                        <button type="button" className="th-act-btn is-staff" onClick={() => handleAssignClick(entry.history)}>
                          <Users size={13} aria-hidden="true" />
                          <span>Gán lại</span>
                        </button>
                      )}
                      {onUndo && canUndoTreatmentExecution(user, entry.history) && (
                        <button type="button" className="th-act-btn is-danger" onClick={() => onUndo(entry.history.id)}>
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>Hoàn tác</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
      {sessionGroup && (
        <TreatmentGroupSessionDialog
          card={card}
          history={sessionGroup.history}
          user={user}
          onClose={async () => { setSessionGroup(null); await onUpdated?.() }}
        />
      )}
      {editing && (
        <RoleStaffPicker
          selected={draftStaffs}
          onChange={setDraftStaffs}
          branchId={editing.branch_id || user.branch_id}
          defaultOpen
          hideTrigger
          confirmLabel={assignMutation.isPending ? 'Đang lưu...' : 'Lưu nhân viên'}
          onClose={() => !assignMutation.isPending && setEditing(null)}
          onConfirm={() => assignMutation.mutate({ historyId: editing.id, staffs: draftStaffs })}
        />
      )}
    </div>
  )
}
