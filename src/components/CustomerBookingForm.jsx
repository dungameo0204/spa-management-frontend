import { useRef, useState } from 'react'
import SearchPicker from './SearchPicker'
import MobileSelect from './MobileSelect'
import ConfirmDialog from './ConfirmDialog'
import CustomerFormFields from './CustomerFormFields'
import useDraftGuard from './useDraftGuard'
import { useBranchCatalog } from '../hooks/useProductCatalog'
import MoneyInput from './MoneyInput'
import { arrivalTimeSlots, bookingPayload, defaultBookingArrivalDate } from '../utils/customerBookings'
import { prepareCustomerForm, validateCustomerForm } from '../utils/customerForm'
import { dateOnly, today } from '../utils/format'
import DateInput from './DateInput'
import { digitsOnly } from '../utils/phone'

function buildInitialCustomer(booking) {
  const profile = booking?.customer_profile || {}
  return {
    ...profile,
    fullname: profile.fullname || booking?.customer_name || '',
    phone_number: profile.phone_number || booking?.customer_phone || '',
    date_of_birth: dateOnly(profile.date_of_birth) || '',
    profile_date: dateOnly(profile.profile_date) || (booking?.id ? '' : today()),
  }
}

export default function CustomerBookingForm({ booking, branchId, user, pending, onSave, onCancel }) {
  const manager = user.system_role === 'MANAGER'
  const initial = useRef({
    customer_type: booking?.customer_type || 'NEW', customer_id: booking?.customer_id || '',
    customer_name: booking?.customer_name || '', customer_phone: booking?.customer_phone || '',
    branch_id: booking?.branch_id || (manager ? branchId : user.branch_id) || '', product_id: booking?.product_id || '',
    arrival_date: dateOnly(booking?.arrival_date) || defaultBookingArrivalDate(), arrival_time: booking?.arrival_time?.slice(0, 5) || '',
    note: booking?.note || '', promotion_note: booking?.promotion_note || '', consultation_total: String(Math.round(Number(booking?.consultation_total || 0))), status: booking?.status || 'PENDING',
  })
  const initialCustomer = useRef(buildInitialCustomer(booking))
  const [form, setForm] = useState(initial.current), [customerForm, setCustomerForm] = useState(initialCustomer.current), [error, setError] = useState('')
  const [customerLabel, setCustomerLabel] = useState(booking?.registered_customer_name || booking?.customer_name || '')
  const [productLabel, setProductLabel] = useState(booking?.product_name || '')
  const ref = useRef(null)
  const isDirty = JSON.stringify(form) !== JSON.stringify(initial.current) || (form.customer_type === 'NEW' && JSON.stringify(customerForm) !== JSON.stringify(initialCustomer.current))
  const guard = useDraftGuard(ref, isDirty, pending)
  const branches = useBranchCatalog({ enabled: manager })
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
  function updateCustomerField(key, value) {
    setCustomerForm(current => ({ ...current, [key]: value }))
    if (key === 'fullname') setForm(current => ({ ...current, customer_name: value }))
    if (key === 'phone_number') setForm(current => ({ ...current, customer_phone: value }))
  }
  function submit(event) {
    event.preventDefault(); setError('')
    try {
      let customerProfile
      if (form.customer_type === 'NEW') {
        const warning = validateCustomerForm(customerForm, today())
        if (warning) { setError(warning); return }
        const prepared = prepareCustomerForm(customerForm, booking?.id && booking?.customer_type === 'NEW' ? initialCustomer.current : undefined)
        delete prepared.fullname
        delete prepared.phone_number
        if (Object.keys(prepared).length) customerProfile = prepared
      }
      onSave(bookingPayload({ ...form, branch_id: manager ? form.branch_id : user.branch_id }, customerProfile))
    } catch (err) { setError(err.message) }
  }
  return <><form ref={ref} className="booking-editor" onSubmit={submit}>
    {error && <p className="form-alert" role="alert">{error}</p>}
    <fieldset disabled={pending}>
      <legend>1. Thông tin khách hàng</legend>
      <div className="booking-customer-types" role="group" aria-label="Loại khách hàng">{[['NEW', 'Khách mới'], ['EXISTING', 'Khách cũ']].map(([type, label]) => <button type="button" key={type} aria-pressed={form.customer_type === type} className={`btn ${form.customer_type === type ? 'primary' : 'secondary'}`} onClick={() => { setForm(current => ({ ...current, customer_type: type, customer_id: '', customer_name: '', customer_phone: '' })); setCustomerForm({ fullname: '', phone_number: '', date_of_birth: '', profile_date: type === 'NEW' ? today() : '' }); setCustomerLabel('') }}>{label}</button>)}</div>
      {form.customer_type === 'EXISTING' ? <>
        <SearchPicker resource="customers" label="Khách hàng đã đăng ký" value={form.customer_id} initialLabel={customerLabel} onChange={item => { setForm(current => ({ ...current, customer_id: item?.id || '', customer_name: item?.fullname || item?.name || '', customer_phone: item?.phone_number || '' })); setCustomerLabel(item?.fullname || item?.name || '') }} />
        <div className="booking-form-grid"><label className="field"><span>Họ và tên</span><input maxLength={255} value={form.customer_name} onChange={event => set('customer_name', event.target.value)} /></label><label className="field"><span>Số điện thoại</span><input type="tel" inputMode="numeric" pattern="[0-9]*" maxLength={50} value={form.customer_phone} onChange={event => set('customer_phone', digitsOnly(event.target.value))} /></label></div>
      </> : <>
        <CustomerFormFields value={customerForm} onChange={updateCustomerField} />
        <p className="small-muted">{booking?.id ? 'Lưu lịch đặt sẽ đồng thời cập nhật hồ sơ khách hàng mới này.' : 'Lưu lịch đặt sẽ đồng thời tạo mới hồ sơ khách hàng trong hệ thống.'}</p>
      </>}
    </fieldset>
    <fieldset disabled={pending}>
      <legend>2. Lịch hẹn và dịch vụ</legend>
      <div className="booking-form-grid"><label className="field"><span>Ngày đến</span><DateInput aria-label="Ngày đến" required value={form.arrival_date} onChange={value => set('arrival_date', value)} /></label><label className="field booking-time-field"><span className="booking-label-desktop">Giờ đến (không bắt buộc)</span><span className="booking-label-phone" aria-hidden="true">Giờ đến</span><MobileSelect aria-label="Giờ đến (không bắt buộc)" value={form.arrival_time} onChange={event => set('arrival_time', event.target.value)}><option value="">Chưa chọn giờ</option>{form.arrival_time && !arrivalTimeSlots.includes(form.arrival_time) && <option value={form.arrival_time}>{form.arrival_time} (giờ đã lưu)</option>}{arrivalTimeSlots.map(time => <option key={time} value={time}>{time}</option>)}</MobileSelect></label></div>
      {manager ? <div className="booking-form-branch-service"><label className="field"><span className="booking-label-desktop">Chi nhánh tiếp nhận</span><span className="booking-label-phone" aria-hidden="true">Cơ sở</span><select aria-label="Chi nhánh tiếp nhận" required value={form.branch_id} onChange={event => set('branch_id', event.target.value)}><option value="">Chọn chi nhánh</option>{branches.data?.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><SearchPicker resource="products" label="Dịch vụ quan tâm" value={form.product_id} initialLabel={productLabel} onChange={item => { set('product_id', item?.id || ''); setProductLabel(item?.name || '') }} /></div> : <><p className="small-muted">Chi nhánh tiếp nhận: {booking?.branch_name || `Cơ sở #${user.branch_id}`} (theo tài khoản)</p><SearchPicker resource="products" label="Dịch vụ quan tâm" value={form.product_id} initialLabel={productLabel} onChange={item => { set('product_id', item?.id || ''); setProductLabel(item?.name || '') }} /></>}
      {branches.isError && <p role="alert" className="form-alert">{branches.error.message} <button type="button" onClick={() => branches.refetch()}>Thử lại</button></p>}
    </fieldset>
    <fieldset disabled={pending}><legend>3. Thông tin tư vấn</legend>
      <label className="field booking-soft-field"><span>Nhu cầu / ưu đãi</span><textarea rows={2} placeholder="Ví dụ: Quan tâm ưu đãi khách mới…" value={form.promotion_note} onChange={event => set('promotion_note', event.target.value)} /></label>
      <label className="field booking-soft-field"><span>Ghi chú cho nhân viên</span><textarea rows={3} placeholder="Thông tin cần lưu ý khi tư vấn…" value={form.note} onChange={event => set('note', event.target.value)} /></label>
      <label className="field"><span>Giá trị tư vấn dự kiến (VNĐ)</span><MoneyInput min="0" maxLength={17} value={form.consultation_total} onChange={value => set('consultation_total', value)} placeholder="0" /></label>
      <p className="small-muted">Chỉ ghi nhận giá trị tư vấn, không phát sinh thanh toán.</p>
    </fieldset>
    <div className="drawer-actions booking-editor-actions"><button type="button" className="btn secondary" disabled={pending} onClick={() => guard.request(onCancel)}>Hủy</button><button className="btn primary" disabled={pending}>{pending ? 'Đang lưu…' : 'Lưu lịch đặt'}</button></div>
  </form>{guard.discard && <ConfirmDialog title="Bỏ thay đổi?" message="Thông tin đang nhập chưa được lưu." onCancel={guard.keep} onConfirm={guard.confirm} confirmLabel="Bỏ thay đổi" />}</>
}