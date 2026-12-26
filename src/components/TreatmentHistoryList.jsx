import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, FileText, RotateCcw, Users } from 'lucide-react'
import { formatSpaDate } from '../utils/format'
import { canUndoTreatmentExecution } from '../auth/permissions'
import { assignTreatmentStaffs } from '../api/resources'
import RoleStaffPicker from './RoleStaffPicker'

export default function TreatmentHistoryList({ histories, branches, user, onAssign, onUndo, onFollowUp, onUpdated }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [draftStaffs, setDraftStaffs] = useState([])
  const [error, setError] = useState('')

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

  if (!histories?.length) return <p className="small-muted">Chưa thực hiện buổi nào.</p>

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
    <div className="th-modern-list">
      {error && <p role="alert" className="form-alert">{error}</p>}
      {histories.map(history => {
        const branch = branches?.find(item => Number(item.id) === Number(history.branch_id))
        const branchName = history.branch_name || branch?.name || (history.branch_id != null && Number(history.branch_id) === Number(user.branch_id) ? user.branch_name : null) || (history.branch_id != null ? `CS ${history.branch_id}` : '')
        const canEdit = user.system_role === 'MANAGER' || (history.branch_id != null && Number(history.branch_id) === Number(user.branch_id))
        const staffNames = (history.staffs || []).map(staff => staff.staff_name).filter(Boolean)
        return (
          <div key={history.id} className="th-modern-card">
            <div className="th-modern-top">
              <div className="th-modern-date">
                <CalendarDays size={13} aria-hidden="true" />
                <strong>{formatSpaDate(history.execution_date)}</strong>
                {branchName && <span className="th-modern-branch">· {branchName}</span>}
              </div>
              <div className="th-modern-actions">
                {onFollowUp && (
                  <button type="button" className="th-act-btn" onClick={() => onFollowUp(history)}>
                    <FileText size={13} aria-hidden="true" />
                    <span>Ghi chú</span>
                  </button>
                )}
                {canEdit && (
                  <button type="button" className="th-act-btn is-staff" onClick={() => handleAssignClick(history)}>
                    <Users size={13} aria-hidden="true" />
                    <span>Gán nhân viên</span>
                  </button>
                )}
                {canEdit && onUndo && canUndoTreatmentExecution(user, history) && (
                  <button type="button" className="th-act-btn is-danger" onClick={() => onUndo(history.id)}>
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>Hoàn tác</span>
                  </button>
                )}
              </div>
            </div>
            <div className="th-modern-staff-row">
              {staffNames.length ? (
                staffNames.map((name, idx) => (
                  <span key={`${history.id}-${idx}`} className="th-staff-chip">{name}</span>
                ))
              ) : (
                <span className="th-staff-empty">Chưa gán nhân viên</span>
              )}
            </div>
            {history.note && <p className="th-modern-note">{history.note}</p>}
          </div>
        )
      })}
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
