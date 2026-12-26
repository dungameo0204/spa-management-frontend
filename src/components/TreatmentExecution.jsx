import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { executeTreatment } from '../api/resources'
import { canExecuteCard, treatmentCards } from '../utils/todayTreatments'
import { today } from '../utils/format'
import RoleStaffPicker from './RoleStaffPicker'
import MobileSelect from './MobileSelect'
import ConfirmDialog from './ConfirmDialog'
import DateInput from './DateInput'
import { useBranchCatalog } from '../hooks/useProductCatalog'
import { useIsMobile } from '../hooks/useIsMobile'

export default function TreatmentExecution({ card, user, branchId, onUpdated, onCancel, initialSelectedIds = [] }) {
  const isMobile = useIsMobile()
  const manager = user?.system_role === 'MANAGER', grouped = Boolean(card.children?.length)
  const available = treatmentCards(card).filter(canExecuteCard)

  const initialSelected = {}
  if (grouped) {
    if (initialSelectedIds?.length > 0) {
      initialSelectedIds.forEach(id => {
        if (available.some(item => item.id === id)) initialSelected[id] = []
      })
    }
  } else if (available[0]) {
    initialSelected[available[0].id] = []
  }

  const [selected, setSelected] = useState(initialSelected)
  const [branch, setBranch] = useState(branchId || user?.branch_id || ''), [date, setDate] = useState(today())
  const [note, setNote] = useState(''), [metadataOpen, setMetadataOpen] = useState(false)
  const [pending, setPending] = useState(false), [blocked, setBlocked] = useState(false), [message, setMessage] = useState('')
  const busy = useRef(false), qc = useQueryClient()
  const branches = useBranchCatalog()
  const chosen = available.filter(item => Object.hasOwn(selected, item.id))

  async function submit() {
    if (busy.current || blocked || !navigator.onLine) return
    if (!chosen.length || !branch || !date) { setMessage('Vui lòng chọn dịch vụ, cơ sở và ngày thực hiện.'); return }
    if (new TextEncoder().encode(note).length > 65535) { setMessage('Ghi chú tối đa 65535 byte UTF-8.'); return }
    busy.current = true; setPending(true); setMessage('')
    try {
      const payload = grouped
        ? {
            treatment_id: card.id,
            children: chosen.map(item => ({ treatment_id: item.id, staffs: selected[item.id] || [] })),
            ...(manager ? { branch_id: Number(branch) } : {}),
            execution_date: date,
            ...(note.trim() ? { note: note.trim() } : {}),
          }
        : {
            treatment_id: chosen[0].id,
            staffs: selected[chosen[0].id] || [],
            ...(manager ? { branch_id: Number(branch) } : {}),
            execution_date: date,
            ...(note.trim() ? { note: note.trim() } : {}),
          }
      await executeTreatment(payload)
      setBlocked(true)
      await onUpdated?.()
      onCancel?.()
    } catch (error) {
      setBlocked(true)
      setMessage(`${error.message}. Dừng gửi để tránh trừ buổi trùng. Kiểm tra lịch sử trước khi mở lại.`)
    } finally {
      await Promise.allSettled(['treatments', 'treatment-customers', 'dashboard-treatments', 'appointments'].map(key => qc.invalidateQueries({ queryKey: [key] })))
      busy.current = false; setPending(false)
    }
  }

  return (
    <div className={`te-modern-form ${grouped ? 'is-grouped-form' : 'is-single-form'}${isMobile ? ' is-mobile' : ' is-desktop'}`}>
      <fieldset disabled={pending || blocked} className="te-modern-fieldset">
        {grouped && (
          <div className="te-children-list">
            {available.map(item => {
              const checked = Object.hasOwn(selected, item.id)
              return (
                <div className={`te-child-item${checked ? ' is-checked' : ''}`} key={item.id}>
                  <div className="te-child-top">
                    <label className="te-child-label">
                      <input
                        aria-label={item.product_name}
                        type="checkbox"
                        checked={checked}
                        onChange={event => setSelected(current => {
                          const next = { ...current }
                          if (event.target.checked) next[item.id] = []
                          else delete next[item.id]
                          return next
                        })}
                      />
                      <span className="te-child-name">{item.product_name}</span>
                    </label>
                    <span className="te-child-badge">
                      {item.remaining_sessions === null ? 'Trọn đời' : `Còn ${item.remaining_sessions}/${item.total_sessions}`}
                    </span>
                    {!isMobile && checked && (
                      <div className="te-child-staff-inline">
                        <RoleStaffPicker
                          label={`Nhân viên · ${item.product_name}`}
                          selected={selected[item.id] || []}
                          onChange={staffs => setSelected(current => ({ ...current, [item.id]: staffs }))}
                          branchId={branch || 'required'}
                        />
                      </div>
                    )}
                  </div>
                  {isMobile && checked && (
                    <div className="te-child-staff">
                      <RoleStaffPicker
                        label={`Nhân viên · ${item.product_name}`}
                        selected={selected[item.id] || []}
                        onChange={staffs => setSelected(current => ({ ...current, [item.id]: staffs }))}
                        branchId={branch || 'required'}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <div className={`te-controls-grid${manager ? '' : ' is-single-col'}`}>
          {manager && (
            <label className="field te-field">
              <span>Cơ sở thực hiện</span>
              <MobileSelect
                aria-label="Cơ sở thực hiện"
                value={branch}
                onChange={event => {
                  setBranch(event.target.value)
                  setSelected(current => Object.fromEntries(Object.keys(current).map(id => [id, []])))
                }}
              >
                <option value="">Chọn cơ sở</option>
                {branches.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </MobileSelect>
            </label>
          )}
          <label className="field te-field">
            <span>Ngày thực hiện</span>
            <DateInput aria-label="Ngày thực hiện" required value={date} onChange={setDate} />
          </label>
        </div>

        {!grouped && available[0] && (
          <div className="te-single-staff">
            <RoleStaffPicker
              selected={selected[available[0].id] || []}
              onChange={staffs => setSelected(current => ({ ...current, [available[0].id]: staffs }))}
              branchId={branch || 'required'}
            />
          </div>
        )}

        {metadataOpen && (
          <label className="field te-note-field">
            <span>Ghi chú buổi thực hiện</span>
            <textarea
              rows={2}
              value={note}
              onChange={event => setNote(event.target.value)}
              placeholder="Lưu ý cho lần thực hiện này…"
            />
          </label>
        )}
      </fieldset>

      {message && <p role="alert" className="form-alert te-alert">{message}</p>}

      <div className="te-footer">
        <button
          type="button"
          className={`te-note-toggle${note.trim() ? ' has-value' : ''}`}
          disabled={pending || blocked}
          onClick={() => setMetadataOpen(open => !open)}
        >
          <FileText size={14} aria-hidden="true" />
          <span>{metadataOpen ? 'Ẩn ghi chú' : note.trim() ? 'Ghi chú ✓' : 'Ghi chú'}</span>
        </button>
        <div className="te-footer-actions">
          <button type="button" className="btn secondary" disabled={pending} onClick={onCancel}>Đóng</button>
          <button
            type="button"
            className="btn primary"
            disabled={pending || blocked || !chosen.length || !branch || !date || !navigator.onLine}
            onClick={submit}
          >
            {pending ? 'Đang lưu…' : 'Xác nhận'}
          </button>
        </div>
      </div>

      {!navigator.onLine && <ConfirmDialog title="Đang mất kết nối" message="Kết nối lại mạng trước khi xác nhận thực hiện buổi." onCancel={() => {}} onConfirm={() => {}} />}
    </div>
  )
}
