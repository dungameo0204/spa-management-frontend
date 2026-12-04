import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { executeTreatment } from '../api/resources'
import { canExecuteCard, treatmentCards } from '../utils/todayTreatments'
import { today } from '../utils/format'
import InvoiceChildStaffPicker from './InvoiceChildStaffPicker'
import MobileSelect from './MobileSelect'
import SignaturePad from './SignaturePad'
import ConfirmDialog from './ConfirmDialog'
import DateInput from './DateInput'
import { useBranchCatalog } from '../hooks/useProductCatalog'

export default function TreatmentExecution({ card, user, branchId, onUpdated, onCancel, initialSelectedIds = [] }) {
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
  const [branch, setBranch] = useState(manager ? (branchId || user?.branch_id || '') : (user?.branch_id || '')), [date, setDate] = useState(today())
  const [note, setNote] = useState(''), [signature, setSignature] = useState(null), [metadataOpen, setMetadataOpen] = useState(false)
  const [pending, setPending] = useState(false), [blocked, setBlocked] = useState(false), [message, setMessage] = useState(''), [confirm, setConfirm] = useState(false), [multiStaffWarn, setMultiStaffWarn] = useState(null)
  const busy = useRef(false), qc = useQueryClient()
  const branches = useBranchCatalog()
  const chosen = available.filter(item => Object.hasOwn(selected, item.id))

  async function submit(unsigned = false) {
    if (busy.current || !navigator.onLine) return
    if (!chosen.length || !branch || !date) { setMessage('Chọn dịch vụ, cơ sở và ngày thực hiện.'); return }
    if (new TextEncoder().encode(note).length > 65535) { setMessage('Ghi chú tối đa 65535 byte UTF-8.'); return }
    if (!signature && !unsigned) { setConfirm(true); return }
    busy.current = true; setPending(true); setConfirm(false); setMessage('')
    try {
      const payload = grouped
        ? { treatment_id: card.id, children: chosen.map(item => ({ treatment_id: item.id, staffs: selected[item.id] })), branch_id: Number(branch), execution_date: date, ...(note.trim() ? { note: note.trim() } : {}), ...(signature ? { customer_signature_svg: signature } : {}) }
        : { treatment_id: chosen[0].id, staffs: selected[chosen[0].id], branch_id: Number(branch), execution_date: date, ...(note.trim() ? { note: note.trim() } : {}), ...(signature ? { customer_signature_svg: signature } : {}) }
      await executeTreatment(payload)
      await onUpdated?.()
      onCancel?.()
    } catch (error) {
      // A rejected child must not lock the whole combo: the operator may still
      // select another child service and submit it as its own execution.
      if (!grouped) setBlocked(true)
      setMessage(error.message)
    } finally {
      await Promise.allSettled(['treatments', 'dashboard-treatments', 'appointments'].map(key => qc.invalidateQueries({ queryKey: [key] })))
      busy.current = false; setPending(false)
    }
  }

  return <div className={`treatment-execution-form ${grouped ? 'is-grouped-form' : 'is-single-form'}`}>
    <fieldset disabled={pending}>
      {grouped ? (
        <div className="treatment-execution-split">
          <div className="treatment-execution-left-col">
            {(card.children || []).map(item => {
              const executable = canExecuteCard(item)
              return <div className="treatment-child-execution is-child" key={item.id}>
              <div className="treatment-child-execution-row">
                <label className="treatment-child-label">
                  <input
                    aria-label={item.product_name}
                    type="checkbox"
                    disabled={!executable}
                    checked={Object.hasOwn(selected, item.id)}
                    onChange={event => setSelected(current => {
                      const next = { ...current };
                      if (event.target.checked) next[item.id] = [];
                      else delete next[item.id];
                      return next;
                    })}
                  />
                  <span className="treatment-child-name">{item.product_name}</span>
                </label>
                <span className="treatment-session-count">{item.closed_at ? 'Đã ký kết thúc' : item.remaining_sessions === null ? 'Không giới hạn' : `${Number(item.total_sessions) - Number(item.remaining_sessions)}/${item.total_sessions} buổi${Number(item.remaining_sessions) === 0 ? ' · Đã hoàn thành' : ''}`}</span>
                {executable && Object.hasOwn(selected, item.id) ? (
                  <div className="treatment-child-staff-inline">
                    <InvoiceChildStaffPicker name={item.product_name} selected={selected[item.id]} onChange={staffs => { const otherAssigned = chosen.filter(entry => Number(entry.id) !== Number(item.id) && selected[entry.id]?.length).length; if (staffs.length > 0 && otherAssigned > 0 && !(selected[item.id]?.length)) { setMultiStaffWarn({ count: otherAssigned + 1, apply: () => setSelected(current => ({ ...current, [item.id]: staffs })) }); return } setSelected(current => ({ ...current, [item.id]: staffs })) }} branchId={branch || 'required'} />
                  </div>
                ) : (
                  <span className="treatment-child-staff-placeholder" aria-hidden="true" />
                )}
              </div>
            </div>
            })}
          </div>
          <div className="treatment-execution-right-col">
            <div className="treatment-execution-controls-row">
              <div className={`treatment-execution-manager-row${manager ? '' : ' no-branch'}`}>
                {manager && <label className="field compact-field branch-field"><span>Cơ sở thực hiện</span><MobileSelect aria-label="Cơ sở thực hiện" value={branch} onChange={event => { setBranch(event.target.value); setSelected(current => Object.fromEntries(Object.keys(current).map(id => [id, []]))) }}><option value="">Chọn cơ sở</option>{branches.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</MobileSelect></label>}
                <label className="field compact-field date-field"><span>Ngày thực hiện</span><DateInput aria-label="Ngày thực hiện" required value={date} onChange={setDate} /></label>
              </div>
              <div className="treatment-session-tools">
                <button type="button" className={`session-followup-button${note.trim() ? ' has-value' : ''}`} onClick={() => setMetadataOpen(open => !open)}>{metadataOpen ? 'Ẩn ghi chú' : note.trim() ? 'Ghi chú ✓' : 'Ghi chú'}</button>
                <span className={`treatment-signature-state${signature ? ' has-value' : ''}`}>{signature ? 'Đã ký ✓' : 'Chưa ký'}</span>
                <div className="treatment-execution-signature"><SignaturePad customerName={card.customer_name} productName={card.product_name} disabled={pending || blocked} onChange={setSignature} /></div>
              </div>
            </div>
            {metadataOpen && <label className="field treatment-execution-note">Ghi chú buổi thực hiện<textarea rows={2} value={note} onChange={event => setNote(event.target.value)} placeholder="Lưu ý cho lần thực hiện này…" /></label>}
          </div>
        </div>
      ) : (
        /* Staff selection precedes the shared note/signature tools. */
        <div className="treatment-single-bar">
          <div className="treatment-single-execution-row">
            <div className={`treatment-execution-manager-row is-single-manager${manager ? '' : ' no-branch'}`}>
              {manager && <label className="field compact-field branch-field"><span>Cơ sở thực hiện</span><MobileSelect aria-label="Cơ sở thực hiện" value={branch} onChange={event => { setBranch(event.target.value); setSelected(current => Object.fromEntries(Object.keys(current).map(id => [id, []]))) }}><option value="">Chọn cơ sở</option>{branches.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</MobileSelect></label>}
              <label className="field compact-field date-field"><span>Ngày thực hiện</span><DateInput aria-label="Ngày thực hiện" required value={date} onChange={setDate} /></label>
            </div>
            {available[0] && Object.hasOwn(selected, available[0].id) && (
              <div className="treatment-single-staff">
                <InvoiceChildStaffPicker name={available[0].product_name} selected={selected[available[0].id]} onChange={staffs => setSelected({ [available[0].id]: staffs })} branchId={branch || 'required'} />
              </div>
            )}
          </div>
          <div className="treatment-single-footer-row">
            <div className="treatment-session-tools">
              <button type="button" className={`session-followup-button${note.trim() ? ' has-value' : ''}`} disabled={pending} onClick={() => setMetadataOpen(open => !open)}>{metadataOpen ? 'Ẩn ghi chú' : note.trim() ? 'Ghi chú ✓' : 'Ghi chú'}</button>
              <span className={`treatment-signature-state${signature ? ' has-value' : ''}`}>{signature ? 'Đã ký ✓' : 'Chưa ký'}</span>
              <div className="treatment-execution-signature"><SignaturePad customerName={card.customer_name} productName={card.product_name} disabled={pending || blocked} onChange={setSignature} /></div>
            </div>
            <div className="treatment-execution-actions treatment-single-actions"><button type="button" className="btn secondary" disabled={pending} onClick={onCancel}>Đóng</button><button type="button" className="btn primary" disabled={pending || blocked || !chosen.length || !navigator.onLine} onClick={() => submit()}>{pending ? 'Đang ghi nhận...' : 'Xác nhận'}</button></div>
          </div>
        </div>
      )}

      {!grouped && metadataOpen && (
        <label className="field treatment-execution-note treatment-single-note">Ghi chú buổi thực hiện<textarea rows={2} value={note} onChange={event => setNote(event.target.value)} placeholder="Lưu ý cho lần thực hiện này…" /></label>
      )}
    </fieldset>

    {message && <p role="alert" aria-live="assertive" className="treatment-execution-alert">{message}</p>}
    {grouped && (
      <div className="treatment-execution-actions"><button type="button" className="btn secondary" disabled={pending} onClick={onCancel}>Đóng</button><button type="button" className="btn primary" disabled={pending || blocked || !chosen.length || !navigator.onLine} onClick={() => submit()}>{pending ? 'Đang ghi nhận...' : 'Xác nhận'}</button></div>
    )}
    {confirm && <ConfirmDialog title="Ghi nhận buổi chưa có chữ ký?" message="Bạn có chắc chắn muốn ghi nhận những dịch vụ đã chọn mà không có chữ ký khách hàng? Có thể ký bổ sung sau." cancelLabel="Quay lại ký" confirmLabel="Ghi nhận không có chữ ký" onCancel={() => setConfirm(false)} onConfirm={() => submit(true)} />}
    {multiStaffWarn && <ConfirmDialog warning title="Cảnh báo gán nhân viên nhiều dịch vụ con" message={`Dịch vụ "${card.product_name}" thường chỉ gán nhân viên tại 1 dịch vụ con trong mỗi buổi. Bạn có chắc chắn muốn gán nhân viên cho ${multiStaffWarn.count} dịch vụ con cùng lúc không?`} cancelLabel="Hủy" confirmLabel="Vẫn gán nhân viên" onCancel={() => setMultiStaffWarn(null)} onConfirm={() => { multiStaffWarn.apply(); setMultiStaffWarn(null) }} />}
  </div>
}
