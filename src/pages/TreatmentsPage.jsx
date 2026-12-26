import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { canUndoTreatmentExecution } from '../auth/permissions'
import { useBranch } from '../components/AppShell'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import TreatmentCustomerList from '../components/TreatmentCustomerList'
import FormDrawer from '../components/FormDrawer'
import ConfirmDialog from '../components/ConfirmDialog'
import SearchPicker from '../components/SearchPicker'
import RoleStaffPicker from '../components/RoleStaffPicker'
import MobileSelect from '../components/MobileSelect'
import TreatmentHistoryList from '../components/TreatmentHistoryList'
import TreatmentGroupedHistory from '../components/TreatmentGroupedHistory'
import { listResource, listTreatmentCustomers, getResource, createResource, executeTreatment, assignTreatmentStaffs, undoTreatmentExecution } from '../api/resources'
import { formatCurrency, today } from '../utils/format'
import DateRangeFilter from '../components/DateRangeFilter'
import MoneyInput from '../components/MoneyInput'
import { validateTreatmentDraft } from '../utils/validation'
import { canExecuteTreatment, treatmentSessionsLabel } from '../utils/treatmentSessions'

export default function TreatmentsPage() {
  const [searchParams] = useSearchParams()
  const linkedCustomerId = searchParams.get('customerId')
  const { user } = useAuth(), { branchId } = useBranch(), manager = user.system_role === 'MANAGER', qc = useQueryClient()
  const [search, setSearch] = useState(''), [selected, setSelected] = useState(null), [mode, setMode] = useState('detail'), [form, setForm] = useState({}), [message, setMessage] = useState(''), [undoId, setUndoId] = useState(null), [staffPopup, setStaffPopup] = useState(null)
  const [startDate, setStartDate] = useState(''), [endDate, setEndDate] = useState(''), [page, setPage] = useState(1)

  const query = useQuery({
    queryKey: ['treatment-customers', search, startDate, endDate, linkedCustomerId, page],
    queryFn: async () => {
      // The treatment list is shared across branches; branchId applies only to execution.
      const filters = { customerSearch: search, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) }
      const result = await listTreatmentCustomers(filters, page, 20)
      return linkedCustomerId ? { ...result, data: result.data.filter(customer => String(customer.customer_id) === linkedCustomerId) } : result
    },
    enabled: !startDate || !endDate || startDate <= endDate,
    placeholderData: keepPreviousData,
  })

  const branches = useQuery({ queryKey: ['branches', 'treatment-picker'], queryFn: () => listResource('branches', {}, 1, 100), enabled: manager })
  const mutation = useMutation({
    mutationFn: async ({ action, body, id }) => {
      const historyById = historyId => {
        const visit = (selected?.histories || []).find(history => Number(history.id) === Number(historyId) || history.children?.some(child => Number(child.id) === Number(historyId)))
        return Number(visit?.id) === Number(historyId) ? visit : visit?.children?.find(child => Number(child.id) === Number(historyId))
      }
      if (action === 'undo' && !canUndoTreatmentExecution(user, historyById(id))) throw new Error('Bạn không có quyền hoàn tác buổi thực hiện này.')
      return action === 'create'
        ? createResource('treatments', body)
        : action === 'execute'
          ? executeTreatment(body)
          : action === 'staffs'
            ? assignTreatmentStaffs(id, body.staffs)
            : undoTreatmentExecution(id)
    },
    onSuccess: (data, variables) => {
      qc.invalidateQueries({ queryKey: ['treatments'] })
      qc.invalidateQueries({ queryKey: ['treatment-customers'] })
      qc.invalidateQueries({ queryKey: ['dashboard-treatments'] })
      qc.invalidateQueries({ queryKey: ['appointments'] })
      if (variables?.action === 'create') {
        setSelected(null)
      } else {
        setStaffPopup(null)
        if (selected?.id) getResource('treatments', selected.id).then(detail => setSelected(current => current?.id === selected.id ? { ...detail, phone_number: detail.phone_number ?? current.phone_number, total_debt: current.total_debt } : current)).catch(() => {})
        setMode('detail')
        setMessage('Thao tác đã thành công.')
      }
    },
    onError: err => setMessage(err.message),
  })

  useAutoDismiss(message, mutation.isError || (message && message !== 'Thao tác đã thành công.') ? 'error' : 'success', setMessage)

  async function open(item) {
    setSelected(item)
    setMode('detail')
    setMessage('')
    try {
      const detail = await getResource('treatments', item.id)
      setSelected(current => current?.id === item.id ? { ...detail, phone_number: detail.phone_number ?? current.phone_number, total_debt: current.total_debt } : current)
    } catch (err) {
      setMessage(err.message)
    }
  }

  function submit(e) {
    e.preventDefault()
    setMessage('')
    if (mode === 'create') {
      const warning = validateTreatmentDraft(form)
      if (warning) return setMessage(warning)
      mutation.mutate({
        action: 'create',
        body: {
          customer_id: Number(form.customer_id),
          product_id: Number(form.product_id),
          commission_base_price: Number(form.commission_base_price),
          commission_quantity: form.is_treatment_combo ? 1 : Number(form.commission_quantity),
          total_sessions: Number(form.total_sessions),
          remaining_sessions: Number(form.remaining_sessions),
          note: form.note || null,
        },
      })
      return
    }
    if (mode === 'staffs') {
      mutation.mutate({ action: 'staffs', id: form.historyId, body: { staffs: form.staffs || [] } })
      return
    }
    if (manager && !form.branch_id && !branchId) return setMessage('Vui lòng chọn cơ sở thực hiện.')
    mutation.mutate({
      action: 'execute',
      body: {
        treatment_id: selected.id,
        ...(manager ? { branch_id: Number(form.branch_id || branchId), execution_date: form.execution_date } : {}),
        staffs: form.staffs || [],
      },
    })
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ĐỒNG HÀNH CÙNG KHÁCH HÀNG</span>
          <h1>Thẻ liệu trình</h1>
          <p>Mỗi buổi chăm sóc, một bước gần hơn tới sự rạng rỡ.</p>
        </div>
        <div className="page-heading-actions" role="group" aria-label="Thao tác liệu trình">
          {manager && (
            <button
              className="btn primary"
              onClick={() => {
                setSelected({})
                setMode('create')
                setForm({ total_sessions: 1, remaining_sessions: 1, commission_quantity: 1, commission_base_price: '' })
                setMessage('')
              }}
            >
              <Plus size={19} /> Tạo thẻ
            </button>
          )}
        </div>
      </div>

      <DateRangeFilter
        startDate={startDate}
        endDate={endDate}
        onChange={(start, end) => {
          setStartDate(start)
          setEndDate(end)
          setPage(1)
        }}
      />
      {startDate && endDate && startDate > endDate && <p className="form-alert">Khoảng ngày không hợp lệ.</p>}

      <TreatmentCustomerList
        key={[branchId, startDate, endDate].join('-')}
        customers={query.data?.data || []}
        page={query.data?.page || page}
        totalPages={query.data?.totalPages || 1}
        totalItems={query.data?.total || 0}
        search={search}
        onSearch={value => { setSearch(value); setPage(1) }}
        onPage={setPage}
        loading={query.isLoading}
        error={query.error}
        onRetry={() => query.refetch()}
        onOpen={open}
        branchId={branchId}
        refreshing={query.isFetching}
      />

      {selected && (
        <FormDrawer
          title={mode === 'create' ? 'Tạo thẻ liệu trình' : selected.product_name || 'Chi tiết liệu trình'}
          onClose={() => setSelected(null)}
          className={mode === 'execute' ? 'treatment-execution-drawer' : ''}
        >
          {message && (
            <p role="status" className={mutation.isError || message !== 'Thao tác đã thành công.' ? 'form-alert' : 'success-alert'}>
              {message}
            </p>
          )}

          {mode === 'detail' ? (
            <>
              <div className="detail-list">
                <div><span>Khách hàng</span><strong>{selected.customer_name}</strong></div>
                {selected.phone_number && <div><span>Số điện thoại</span><strong>{selected.phone_number}</strong></div>}
                <div><span>Dịch vụ</span><strong>{selected.product_name}</strong></div>
                <div><span>Số buổi còn lại</span><strong>{treatmentSessionsLabel(selected)}</strong></div>
                {Number(selected.total_debt) > 0 && (
                  <div className="debt-highlight"><span>Khách còn nợ</span><strong>{formatCurrency(selected.total_debt)}</strong></div>
                )}
              </div>

              <section className="treatment-detail-history">
                <h3>Lịch sử thực hiện</h3>
                {selected.children?.length ? (
                  <TreatmentGroupedHistory
                    card={selected}
                    user={user}
                    branches={branches.data?.data}
                    onAssign={history => {
                      setStaffPopup({
                        historyId: history.id,
                        staffs: (history.staffs || []).map(s => ({ staff_id: Number(s.staff_id) })),
                        branch_id: history.branch_id,
                      })
                      setMessage('')
                    }}
                    onUndo={id => setUndoId(id)}
                    onUpdated={async () => {
                      const detail = await getResource('treatments', selected.id)
                      setSelected(current => current?.id === selected.id ? { ...detail, phone_number: detail.phone_number ?? current.phone_number, total_debt: current.total_debt } : current)
                    }}
                  />
                ) : (
                  <TreatmentHistoryList
                    histories={selected.histories}
                    branches={branches.data?.data}
                    user={user}
                    onAssign={history => {
                      setStaffPopup({
                        historyId: history.id,
                        staffs: (history.staffs || []).map(s => ({ staff_id: Number(s.staff_id) })),
                        branch_id: history.branch_id,
                      })
                      setMessage('')
                    }}
                    onUndo={id => setUndoId(id)}
                  />
                )}
              </section>

              {canExecuteTreatment(selected) && (
                <button
                  className="btn primary"
                  onClick={() => {
                    setMode('execute')
                    setForm({ branch_id: branchId || '', execution_date: today(), staffs: [] })
                  }}
                >
                  {manager ? 'Thực hiện' : 'Thực hiện hôm nay'}
                </button>
              )}
            </>
          ) : mode === 'create' ? (
            <form onSubmit={submit} className="drawer-form">
              <SearchPicker
                resource="customers"
                label="Khách hàng"
                value={form.customer_id}
                required
                initialLabel={form.customer_name}
                onChange={customer => setForm({ ...form, customer_id: customer?.id || '', customer_name: customer?.fullname || '' })}
              />
              <SearchPicker
                resource="products"
                label="Dịch vụ"
                required
                filters={{ is_product: 0 }}
                value={form.product_id}
                initialLabel={form.product_name}
                onChange={product => setForm({ ...form, product_id: product?.id || '', product_name: product?.name || '', commission_base_price: product?.price ?? '', is_treatment_combo: Boolean(Number(product?.is_treatment_combo)), commission_quantity: 1 })}
              />
              <div className="form-row-2">
                <label className="field">
                  Giá dịch vụ
                  <MoneyInput required value={form.commission_base_price} onChange={commission_base_price => setForm({ ...form, commission_base_price })} />
                </label>
                {!form.is_treatment_combo && (
                  <label className="field">
                    Số đơn vị mỗi buổi
                    <input required type="number" min="1" step="1" value={form.commission_quantity} onChange={event => setForm({ ...form, commission_quantity: event.target.value })} />
                  </label>
                )}
              </div>
              <div className="form-row-2">
                <label className="field">
                  Số buổi
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    max="2147483647"
                    value={form.total_sessions}
                    onChange={e => setForm({ ...form, total_sessions: e.target.value, ...(form.remainingSessionsEdited ? {} : { remaining_sessions: e.target.value }) })}
                  />
                </label>
                <label className="field">
                  Số buổi còn lại
                  <input
                    required
                    type="number"
                    min="0"
                    max={form.total_sessions || 0}
                    step="1"
                    value={form.remaining_sessions}
                    onChange={e => setForm({ ...form, remaining_sessions: e.target.value, remainingSessionsEdited: true })}
                  />
                </label>
              </div>
              <small className="small-muted">Nhập số buổi còn lại thực tế nếu là thẻ cũ.</small>
              <label className="field">
                Ghi chú
                <textarea value={form.note || ''} onChange={e => setForm({ ...form, note: e.target.value })} />
              </label>
              <button className="btn primary" disabled={mutation.isPending}>Tạo thẻ</button>
            </form>
          ) : mode === 'staffs' ? (
            <form onSubmit={submit} className="drawer-form">
              <RoleStaffPicker selected={form.staffs || []} onChange={staffs => setForm({ ...form, staffs })} branchId={form.branch_id || branchId} />
              <button className="btn primary" disabled={mutation.isPending}>Xác nhận</button>
            </form>
          ) : (
            <form onSubmit={submit} className="drawer-form treatment-execution-form">
              <p className="treatment-execution-summary">{selected.customer_name} · {treatmentSessionsLabel(selected)}</p>
              {manager && (
                <div className="form-row-2">
                  <label className="field">
                    Cơ sở thực hiện
                    <MobileSelect value={form.branch_id || ''} onChange={e => setForm({ ...form, branch_id: e.target.value, staffs: [] })}>
                      <option value="">Chọn cơ sở</option>
                      {branches.data?.data?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </MobileSelect>
                  </label>
                  <label className="field">
                    Ngày thực hiện
                    <input type="date" required value={form.execution_date || ''} onChange={e => setForm({ ...form, execution_date: e.target.value })} />
                  </label>
                </div>
              )}
              <RoleStaffPicker selected={form.staffs || []} onChange={staffs => setForm({ ...form, staffs })} branchId={form.branch_id || branchId} />
              <button className="btn primary" disabled={mutation.isPending}>{manager ? 'Xác nhận' : 'Xác nhận hôm nay'}</button>
            </form>
          )}
        </FormDrawer>
      )}

      {staffPopup && (
        <RoleStaffPicker
          selected={staffPopup.staffs}
          onChange={staffs => setStaffPopup(current => current ? { ...current, staffs } : null)}
          branchId={staffPopup.branch_id || branchId}
          defaultOpen
          hideTrigger
          confirmLabel={mutation.isPending ? 'Đang lưu...' : 'Lưu nhân viên'}
          onClose={() => !mutation.isPending && setStaffPopup(null)}
          onConfirm={() => mutation.mutate({ action: 'staffs', id: staffPopup.historyId, body: { staffs: staffPopup.staffs || [] } })}
        />
      )}

      {undoId && (
        <ConfirmDialog
          title="Hoàn tác buổi thực hiện?"
          message="Buổi thực hiện này sẽ được hoàn tác."
          onCancel={() => setUndoId(null)}
          onConfirm={() => { mutation.mutate({ action: 'undo', id: undoId }); setUndoId(null) }}
        />
      )}
    </div>
  )
}
