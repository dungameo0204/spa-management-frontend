import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Search, Users, X } from 'lucide-react'
import { listResource } from '../api/resources'
import { useAuth } from '../auth/AuthProvider'
import './RoleStaffPicker.css'

export default function RoleStaffPicker({ selected = [], onChange, branchId, label = 'Nhân viên thực hiện', defaultOpen = false, hideTrigger = false, onClose, confirmLabel = 'Xong', confirmDisabled = false, errorMessage = '', onConfirm }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(defaultOpen)
  const [keyword, setKeyword] = useState('')
  const effectiveBranch = user.system_role === 'STAFF' ? user.branch_id : branchId
  const needsBranch = !effectiveBranch || effectiveBranch === 'required'

  const close = () => {
    setOpen(false)
    onClose?.()
  }

  const roles = useQuery({
    queryKey: ['roles', 'staff-picker'],
    queryFn: () => listResource('roles', {}, 1, 100),
  })
  const people = useQuery({
    queryKey: ['staffs', 'role-picker', effectiveBranch],
    queryFn: () => listResource('staffs', { branchId: effectiveBranch }, 1, 100),
    enabled: !needsBranch,
  })

  const roleMap = useMemo(
    () => new Map((roles.data?.data || []).map(role => [Number(role.id), role.name])),
    [roles.data]
  )

  const available = useMemo(
    () => (people.data?.data || []).filter(staff => Number(staff.branch_id) === Number(effectiveBranch)),
    [people.data, effectiveBranch]
  )

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = event => { if (event.key === 'Escape') { setOpen(false); onClose?.() } }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (!people.isSuccess) return
    const valid = selected.filter(person => available.some(staff => Number(staff.id) === Number(person.staff_id)))
    if (valid.length !== selected.length) onChange(valid)
  }, [people.isSuccess, available, selected, onChange])

  const selectedIds = useMemo(() => new Set(selected.map(item => Number(item.staff_id))), [selected])
  const selectedStaffs = useMemo(
    () => available.filter(staff => selectedIds.has(Number(staff.id))),
    [available, selectedIds]
  )

  const filteredStaffs = useMemo(() => {
    const q = keyword.trim().toLocaleLowerCase()
    if (!q) return available
    return available.filter(staff => {
      const roleName = staff.role_name || roleMap.get(Number(staff.role_id)) || ''
      return String(staff.fullname || '').toLocaleLowerCase().includes(q) || roleName.toLocaleLowerCase().includes(q)
    })
  }, [available, keyword, roleMap])

  function toggleStaff(staffId) {
    const id = Number(staffId)
    if (selectedIds.has(id)) {
      onChange(selected.filter(item => Number(item.staff_id) !== id))
    } else {
      onChange([...selected, { staff_id: id }])
    }
  }

  const dialog = open ? createPortal(
    <div className="rsp-backdrop" role="presentation" onClick={close}>
      <div className="rsp-dialog" role="dialog" aria-modal="true" aria-label={`Chọn ${label.toLowerCase()}`} onClick={event => event.stopPropagation()}>
        <div className="rsp-dialog-head">
          <h3>Chọn nhân viên thực hiện</h3>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <div className="rsp-search">
          <Search size={15} style={{ color: 'var(--muted)', flex: 'none' }} />
          <input
            type="text"
            placeholder="Tìm theo tên hoặc chức vụ..."
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
          />
        </div>
        <div className="rsp-list">
          {people.isLoading ? (
            <p className="small-muted" style={{ textAlign: 'center', margin: '12px 0' }}>
              Đang tải danh sách nhân viên...
            </p>
          ) : !filteredStaffs.length ? (
            <p className="small-muted" style={{ textAlign: 'center', margin: '12px 0' }}>
              {available.length ? 'Không tìm thấy nhân viên phù hợp.' : 'Chưa có nhân viên tại cơ sở này.'}
            </p>
          ) : (
            filteredStaffs.map(staff => {
              const checked = selectedIds.has(Number(staff.id))
              const roleName = staff.role_name || roleMap.get(Number(staff.role_id)) || ''
              return (
                <label className={`rsp-row${checked ? ' is-checked' : ''}`} key={staff.id}>
                  <span className="rsp-row-left">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStaff(staff.id)}
                    />
                    <span className="rsp-row-name">{staff.fullname}</span>
                  </span>
                  {roleName && <span className="rsp-role-pill">{roleName}</span>}
                </label>
              )
            })
          )}
        </div>
        {(errorMessage || roles.isError || people.isError) && (
          <p className="form-alert" role="alert" style={{ margin: '8px 16px 0' }}>
            {errorMessage || `Không tải được nhân viên: ${roles.error?.message || people.error?.message}`}
          </p>
        )}
        <div className="rsp-dialog-foot">
          <span className="small-muted">Đã chọn: <strong>{selectedStaffs.length}</strong></span>
          <div className="rsp-foot-actions">
            {selectedStaffs.length > 0 && (
              <button type="button" className="btn secondary" onClick={() => onChange([])}>Bỏ chọn</button>
            )}
            <button type="button" className="btn primary" disabled={confirmDisabled} onClick={() => { if (onConfirm) { onConfirm() } else { close() } }}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  ) : null

  if (hideTrigger) return dialog

  return (
    <div className="role-staff-picker rsp-root" aria-label={label}>
      <span className="rsp-label">{label}</span>
      {roles.isError || people.isError ? (
        <p className="form-alert">Không tải được nhân viên: {roles.error?.message || people.error?.message}</p>
      ) : null}
      <button
        type="button"
        className="rsp-trigger"
        disabled={needsBranch}
        aria-label={label}
        onClick={() => { setKeyword(''); setOpen(true) }}
      >
        <span className="rsp-trigger-content">
          <Users size={15} style={{ color: 'var(--muted)', flex: 'none' }} />
          {needsBranch ? (
            <span className="rsp-placeholder">Chọn cơ sở trước...</span>
          ) : people.isLoading ? (
            <span className="rsp-placeholder">Đang tải nhân viên...</span>
          ) : selectedStaffs.length ? (
            selectedStaffs.map(staff => (
              <span className="rsp-chip" key={staff.id}>{staff.fullname}</span>
            ))
          ) : (
            <span className="rsp-placeholder">Chọn nhân viên thực hiện...</span>
          )}
        </span>
        <ChevronDown size={16} style={{ color: 'var(--muted)', flex: 'none' }} />
      </button>

      {dialog}
    </div>
  )
}
