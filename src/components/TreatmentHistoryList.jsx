import { formatSpaDate } from '../utils/format'
import { canUndoTreatmentExecution } from '../auth/permissions'

export default function TreatmentHistoryList({ histories, branches, user, onAssign, onUndo }) {
  if (!histories?.length) return <p className="small-muted" style={{ margin: '4px 0 8px' }}>Chưa thực hiện buổi nào.</p>

  return (
    <div className="thl-list">
      {histories.map(history => {
        const branch = branches?.find(item => Number(item.id) === Number(history.branch_id))
        const branchName = history.branch_name || branch?.name || (history.branch_id != null && Number(history.branch_id) === Number(user.branch_id) ? user.branch_name : null) || (history.branch_id != null ? `Cơ sở #${history.branch_id}` : 'Chưa rõ cơ sở')
        const canEdit = user.system_role === 'MANAGER' || (history.branch_id != null && Number(history.branch_id) === Number(user.branch_id))
        return (
          <div key={history.id} className="thl-item">
            <div className="thl-item-top">
              <div className="thl-item-title">
                <strong>{formatSpaDate(history.execution_date)}</strong>
              </div>
              {canEdit && (
                <div className="thl-item-actions">
                  <button type="button" className="btn secondary" onClick={() => onAssign(history)}>Gán nhân viên</button>
                  {canUndoTreatmentExecution(user, history) && (
                    <button type="button" className="btn danger" onClick={() => onUndo(history.id)}>Hoàn tác</button>
                  )}
                </div>
              )}
            </div>
            <div className="thl-item-meta">
              <span className="thl-branch-tag"><span className="sr-only">Cơ sở thực hiện: </span>{branchName}</span>
              <span className="thl-item-staffs">
                {history.staffs?.map(staff => staff.staff_name).join(', ') || 'Chưa gán nhân viên'}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
