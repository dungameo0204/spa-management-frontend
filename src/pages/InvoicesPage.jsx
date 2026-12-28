import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Pencil } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { canEditSameDay } from '../auth/permissions'
import { useBranch } from '../components/AppShell'
import DataList from '../components/DataList'
import DebtAmount from '../components/DebtAmount'
import DetailNote from '../components/DetailNote'
import FormDrawer from '../components/FormDrawer'
import ConfirmDialog from '../components/ConfirmDialog'
import { createResource, deleteResource, getResource, listResource, updateResource } from '../api/resources'
import { formatCurrency, formatSpaDate, dateOnly, today, toSqlDateTime } from '../utils/format'
import { validateCustomerBirthDate, validateInvoiceDraft } from '../utils/validation'
import SearchPicker from '../components/SearchPicker'
import DateRangeFilter from '../components/DateRangeFilter'
import DateInput from '../components/DateInput'
import InvoiceChildStaffPicker from '../components/InvoiceChildStaffPicker'
import InvoiceSessionActions from '../components/InvoiceSessionActions'
import MobileSelect from '../components/MobileSelect'
import MoneyInput from '../components/MoneyInput'
import InvoiceConsultantPicker from '../components/InvoiceConsultantPicker'
import InvoiceServiceChildren, { InvoiceTreatmentDetail } from '../components/InvoiceServiceChildren'
import { serviceGroupForProduct, validateInvoiceServiceGroups, invoiceServiceGroupPayload, validateInvoiceSessionMetadata } from '../utils/invoiceServiceGroups'
import { recordInvoiceSessions } from '../utils/invoiceTreatments'
import ReceiptPrint from '../components/ReceiptPrint'
import ReceiptSizePicker, { readReceiptSize } from '../components/ReceiptSizePicker'
import { loadReceipt } from '../utils/printReceipt'
import { invoiceLineFromApi, updateInvoiceLine, invoiceTotal, lineTotal, pairedDiscount, paymentFromInput, discountPayload, priceLineForProduct, synchronizeInvoiceDiscount, invoiceConsultants, validateConsultants, syncInvoicePayment } from '../utils/invoice'
import ExportTableButton from '../components/ExportTableButton'
import RefreshButton from '../components/RefreshButton'
import { directoryExportFilename, directoryExportOptions, loadDirectoryRows } from '../utils/directoryExport'
import { clearProductCatalogCache, useBranchCatalog, useStaffCatalog } from '../hooks/useProductCatalog'
import { useIsMobile } from '../hooks/useIsMobile'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import { isPaymentMethod, paymentMethods } from '../utils/paymentMethods'
import '../styles/invoice-entry.css'
import '../styles/invoice-responsive.css'
export default function InvoicesPage() {
  const isMobile = useIsMobile()
  const [searchParams, setSearchParams] = useSearchParams()
  const prefillCustomerId = searchParams.get('customerId')
  const { user } = useAuth(), { branchId } = useBranch(), manager = user.system_role === 'MANAGER', qc = useQueryClient()
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [selected, setSelected] = useState(null), [editing, setEditing] = useState(false), [form, setForm] = useState({}), [message, setMessage] = useState(''), [confirmDelete, setConfirmDelete] = useState(false)
  const [startDate, setStartDate] = useState(''), [endDate, setEndDate] = useState('')
  const [customerDraft, setCustomerDraft] = useState(null), [saving, setSaving] = useState(false), [messageType, setMessageType] = useState('success'), [printAfterSave, setPrintAfterSave] = useState(false), [receipt, setReceipt] = useState(null), [receiptSize, setReceiptSize] = useState(readReceiptSize)
  useAutoDismiss(message, messageType, setMessage)
  const closeReceipt = useCallback(() => setReceipt(null), [])
  const [savedInvoiceId, setSavedInvoiceId] = useState(null)
  const submitLock = useRef(false)
  const childIds = [...new Set((form.items || []).flatMap(line => (line.serviceChildren || []).filter(child => !child.existing).map(child => child.product_id)))]
  const childQueries = useQueries({ queries: childIds.map(id => ({ queryKey: ['products', 'child-service', id], queryFn: () => getResource('products', id), staleTime: 60_000, retry: false })) })
  const childrenUnavailable = childQueries.some(query => query.isPending || query.isError || !query.data || Number(query.data.is_product) || query.data.deleted_at)
  const productStockIds = [...new Set((form.items || []).filter(line => line.product_id && Number(line.is_product)).map(line => Number(line.product_id)))]
  const productStockQueries = useQueries({ queries: productStockIds.map(id => ({ queryKey: ['products', 'invoice-stock', id], queryFn: () => getResource('products', id), staleTime: 30_000 })) })
  const productInventoryMap = useMemo(() => {
    const map = new Map()
    for (const q of productStockQueries) {
      if (q.data?.id) map.set(Number(q.data.id), q)
    }
    return map
  }, [productStockQueries])
  const invoiceBranchId = Number(selected?.id ? (selected.branch_id || form.branch_id || branchId) : (manager ? (form.branch_id || branchId) : branchId)) || 0
  const originalQtyByProduct = useMemo(() => {
    const map = new Map()
    if (!selected?.id || Number(selected.branch_id) !== invoiceBranchId) return map
    for (const item of selected.items || []) {
      const pid = Number(item.product_id)
      if (!pid) continue
      map.set(pid, (map.get(pid) || 0) + Number(item.quantity || 0))
    }
    return map
  }, [selected, invoiceBranchId])
  function stockHintText(item) {
    if (!invoiceBranchId) return 'Chọn cơ sở để xem tồn kho'
    const queryEntry = productInventoryMap.get(Number(item.product_id))
    if (!queryEntry?.data && !item.inventory) {
      if (queryEntry?.isError) return 'Tồn kho: Chưa tải được'
      if (queryEntry?.isLoading || queryEntry?.isFetching) return 'Tồn kho: Đang tải...'
    }
    const inventory = queryEntry?.data?.inventory ?? item.inventory ?? []
    const entry = inventory.find(e => Number(e.branch_id) === invoiceBranchId)
    const currentQty = Number(entry?.quantity || 0)
    const restoredQty = originalQtyByProduct.get(Number(item.product_id)) || 0
    return `Tồn kho: ${currentQty + restoredQty}`
  }
  useEffect(() => {
    if (!prefillCustomerId) return undefined
    let cancelled = false
    getResource('customers', prefillCustomerId).then(customer => {
      if (cancelled) return
      setSavedInvoiceId(null)
      setSelected({})
      setPrintAfterSave(false)
      setCustomerDraft(null)
      setEditing(true)
      setMessage('')
      setForm({
        items: [],
        invoice_date: today(),
        discount_percent: 0,
        discount_amount: 0,
        useWallet: false,
        paid_amount: undefined,
        payment_method: 'CASH',
        customer_id: customer.id,
        customer_name: customer.fullname,
        wallet_balance: Number(customer.wallet_balance || 0),
        total_debt: Number(customer.total_debt || 0),
      })
    }).catch(err => {
      if (!cancelled) {
        setMessageType('error')
        setMessage(`Không tải được thông tin khách hàng: ${err.message}`)
      }
    }).finally(() => {
      if (!cancelled) {
        const next = new URLSearchParams(searchParams)
        next.delete('customerId')
        setSearchParams(next, { replace: true })
      }
    })
    return () => { cancelled = true }
  }, [prefillCustomerId, searchParams, setSearchParams])
  const successRef = useRef(null)
  useEffect(() => {
    if (message && messageType === 'success' && selected) successRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })
  }, [message, messageType, selected])
  async function printSaved(id) { try { setReceipt({ ...await loadReceipt('invoices', [id]), size: receiptSize }) } catch (err) { setMessageType('error'); setMessage(`Đã lưu hóa đơn nhưng không tải được bản in: ${err.message}. Mở lại hóa đơn để in.`) } }
  useEffect(() => setPage(1), [search, branchId])
  const query = useQuery({ queryKey: ['invoices', search, branchId, page, startDate, endDate], queryFn: () => listResource('invoices', { search, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}), ...(branchId ? { branchId } : {}) }, page), enabled: !startDate || !endDate || startDate <= endDate, placeholderData: keepPreviousData })
  const branches = useBranchCatalog({ enabled: manager })
  const staffBranch = manager ? (form.branch_id || branchId) : branchId
  const staffCatalog = useStaffCatalog({ enabled: !manager || Boolean(staffBranch) })
  const staffs = { ...staffCatalog, data: (staffCatalog.data || []).filter(staff => !staffBranch || Number(staff.branch_id) === Number(staffBranch)) }
  const mutation = useMutation({ mutationFn: ({ action, body, id }) => action === 'create' ? createResource('invoices', body) : action === 'update' ? updateResource('invoices', id, body) : deleteResource('invoices', id), onSuccess: async (_result, variables) => { if (variables.action === 'delete') setSelected(null); else if (variables.action === 'update') { try { const detail = await getResource('invoices', variables.id); setSelected(detail); setForm({ ...detail, paidAmountEdited: false, useWallet: Number(detail.wallet_used) > 0, items: detail.items?.map(invoiceLineFromApi) || [] }); setEditing(false) } catch (error) { setSavedInvoiceId(variables.id); setMessageType('error'); setMessage(`Đã lưu hóa đơn nhưng chưa tải lại được chi tiết: ${error.message}. Không lưu lại; đóng và mở lại hóa đơn.`); return } } setPage(1); clearProductCatalogCache(); qc.invalidateQueries({ queryKey: ['customers'] }); qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['product-catalog'] }); qc.invalidateQueries({ queryKey: ['treatments'] }); qc.invalidateQueries({ queryKey: ['dashboard-treatments'] }); try { await qc.invalidateQueries({ queryKey: ['invoices'], refetchType: 'all' }); setMessageType('success'); setMessage('Đã lưu hóa đơn thành công.') } catch (err) { setMessageType('error'); setMessage(`Đã lưu hóa đơn nhưng không tải lại được danh sách: ${err.message}`) } if (variables.action === 'update' && printAfterSave) await printSaved(variables.id) }, onError: err => { setMessageType('error'); setMessage(err.message) } })
  async function open(item) { setSavedInvoiceId(null); setSelected(item); setEditing(false); setMessage(''); try { const detail = await getResource('invoices', item.id); setSelected(current => current?.id === item.id ? detail : current); setForm({ ...detail, paidAmountEdited: false, useWallet: Number(detail.wallet_used) > 0, items: detail.items?.map(invoiceLineFromApi) || [] }); const customer = await getResource('customers', detail.customer_id); setForm(current => current.customer_id === detail.customer_id ? { ...current, wallet_balance: Number(customer.wallet_balance) + Number(detail.wallet_used || 0), total_debt: customer.total_debt } : current); return detail } catch (err) { setMessageType('error'); setMessage(err.message); return false } }
  function begin() { setSavedInvoiceId(null); setSelected({}); setPrintAfterSave(false); setCustomerDraft(null); setEditing(true); setMessage(''); setForm({ items: [], invoice_date: today(), discount_percent: 0, discount_amount: 0, useWallet: false, paid_amount: undefined, payment_method: 'CASH' }) }
  function updateLine(index, key, value) { setForm(f => syncInvoicePayment(f, synchronizeInvoiceDiscount({ ...f, items: f.items.map((line, n) => n === index ? updateInvoiceLine(line, key, value) : line) }))) }
  function chooseProduct(index, product) { setForm(f => syncInvoicePayment(f, synchronizeInvoiceDiscount({ ...f, items: f.items.map((line, n) => n === index ? { ...priceLineForProduct(line, product), is_product: product.is_product, inventory: product.inventory, sessionNote: '', treatmentConfigured: false, treatmentTotalSessions: undefined, serviceChildren: serviceGroupForProduct(product), quantity: serviceGroupForProduct(product).length ? 1 : line.quantity, performNow: !Number(product.is_product) && !serviceGroupForProduct(product).length, performStaffs: [] } : line) }))) }
  function changeDiscount(key, value) { setForm(f => syncInvoicePayment(f, { ...f, ...pairedDiscount(f.items.reduce((sum, item) => sum + lineTotal(item), 0), value, key === 'discount_percent' ? 'percent' : 'amount') })) }
  function executionChoice(item, index) { return !selected.id && item.product_id && !Number(item.is_product) && !item.serviceChildren?.length ? <div className="execution-controls"><label className="choice-row execution-toggle"><span>Chưa làm</span><input type="checkbox" checked={!item.performNow} onChange={e => updateLine(index, 'performNow', !e.target.checked)} /></label>{item.performNow && <InvoiceChildStaffPicker name={item.product_name} selected={item.performStaffs || []} onChange={staffs => updateLine(index, 'performStaffs', staffs)} branchId={manager ? (form.branch_id || branchId || 'required') : branchId} />}</div> : null }
  async function createCustomer(event) { event.preventDefault(); if (saving) return; const warning = validateCustomerBirthDate(customerDraft.date_of_birth, today()); if (warning) { setMessageType('error'); setMessage(warning); return } setSaving(true); let customerId; try { const result = await createResource('customers', customerDraft); customerId = result.customerId; if (!customerId) throw new Error('Đã gửi tạo khách nhưng chưa có mã khách. Kiểm tra danh sách trước khi tạo lại.'); const customer = await getResource('customers', customerId); setForm(current => ({ ...current, customer_id: customer.id, customer_name: customer.fullname, wallet_balance: customer.wallet_balance || 0, total_debt: customer.total_debt || 0 })); setCustomerDraft(null); qc.invalidateQueries({ queryKey: ['customers'] }); setMessageType('success'); setMessage('Đã tạo khách hàng.') } catch (error) { setMessageType('error'); setMessage(customerId ? `Đã tạo khách hàng nhưng không tải được chi tiết: ${error.message}. Tìm lại khách, không tạo lại.` : error.message); if (customerId) setCustomerDraft(null) } finally { setSaving(false) } }
  const total = invoiceTotal(form)
  const payment = paymentFromInput(total, form.wallet_balance, form.useWallet, form.paid_amount, form.wallet_used)
async function submit(e) { e?.preventDefault(); if (submitLock.current || saving || mutation.isPending || savedInvoiceId) return; if (childrenUnavailable) { setMessageType('error'); setMessage('Chưa tải được đầy đủ dịch vụ con. Vui lòng thử lại trước khi lưu.'); return } const error = (!selected.id ? validateInvoiceSessionMetadata(form.items, manager ? (form.branch_id || branchId) : branchId, staffs.data) : '') || validateInvoiceServiceGroups(form.items) || validateInvoiceDraft({ ...form, ...payment, total_amount: total }) || validateConsultants(form.items); if (error) { setMessageType('error'); return setMessage(error) } const body = { customer_id: Number(form.customer_id), items: form.items.map(line => ({ ...(selected.id && line.invoice_item_id != null ? { invoice_item_id: Number(line.invoice_item_id) } : {}), product_id: Number(line.product_id), quantity: Number(line.quantity), unit_price: Number(line.unit_price), ...invoiceServiceGroupPayload(line), ...discountPayload(line), consultants: invoiceConsultants(line).filter(c => c.staff_id).map(c => ({ staff_id: Number(c.staff_id), revenue_amount: Number(c.revenue_amount), role_type: c.role_type || 'Tư vấn' })) })), paid_amount: payment.paid_amount, wallet_used: payment.wallet_used, ...discountPayload(form), payment_method: form.payment_method || 'CASH', note: form.note || null }; if (form.invoice_date) body.invoice_date = selected.id ? toSqlDateTime(form.invoice_date) : `${form.invoice_date} 00:00:00`; if (manager && !selected.id) { if (!form.branch_id && !branchId) { setMessageType('error'); return setMessage('Vui lòng chọn chi nhánh lập hóa đơn.') } body.branch_id = Number(form.branch_id || branchId) } setMessage(''); if (selected.id) { mutation.mutate({ action: 'update', id: selected.id, body }); return } submitLock.current = true; setSaving(true); let invoiceId; try { const result = await createResource('invoices', body); invoiceId = result.invoiceId; if (!invoiceId) throw new Error('Hóa đơn đã gửi nhưng không nhận được mã hóa đơn. Kiểm tra danh sách trước khi tạo lại.'); setSavedInvoiceId(invoiceId); const skipped = await recordInvoiceSessions(invoiceId, form.items, manager ? Number(form.branch_id || branchId) : undefined, result.itemMappings); if (printAfterSave) await printSaved(invoiceId); setMessageType('success'); setMessage(skipped.length ? `Đã lưu hóa đơn thành công. Chưa ghi nhận làm ngay cho ${skipped.length} dòng dịch vụ vì chưa xác định được thẻ tương ứng. Mở Thẻ liệu trình để kiểm tra và ghi nhận buổi; không tạo lại hóa đơn.` : 'Đã lưu hóa đơn thành công và ghi nhận các buổi đã chọn.') } catch (err) { setMessageType('error'); setMessage(invoiceId ? `Hóa đơn đã lưu. ${err.message} Không tạo lại hóa đơn; kiểm tra thẻ liệu trình.` : err.message) } finally { if (invoiceId) { setSavedInvoiceId(invoiceId); setForm(current => ({ ...current, wallet_used: body.wallet_used, paid_amount: body.paid_amount, paidAmountEdited: true })); setPage(1); qc.invalidateQueries({ queryKey: ['invoices'] }); qc.invalidateQueries({ queryKey: ['treatments'] }); qc.invalidateQueries({ queryKey: ['dashboard-treatments'] }); qc.invalidateQueries({ queryKey: ['customers'] }); qc.invalidateQueries({ queryKey: ['products'] }) } submitLock.current = false; setSaving(false) } }
  function formContent() { return <form className="form-stack" onSubmit={submit}><fieldset disabled={Boolean(savedInvoiceId) || saving} className="invoice-saved-fields" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'contents' }}>
    <div className="invoice-header-fields"><SearchPicker resource="customers" label="Khách hàng" required value={form.customer_id} initialLabel={form.customer_name} onCreate={name => setCustomerDraft({ fullname: name, phone_number: '', date_of_birth: '', address: '', note: '' })} onChange={c => setForm(f => ({ ...f, customer_id: c?.id || "", customer_name: c?.fullname || "", wallet_balance: Number(c?.wallet_balance || 0) + (Number(c?.id) === Number(selected.customer_id) ? Number(selected.wallet_used || 0) : 0), total_debt: c?.total_debt || 0, wallet_used: undefined, paid_amount: undefined, paidAmountEdited: false }))} />{manager && !selected.id && <><label className="field">Cơ sở<MobileSelect value={form.branch_id || branchId || ''} onChange={e => setForm(f => ({ ...f, branch_id: e.target.value }))} required><option value="">Chọn cơ sở</option>{branches.data?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</MobileSelect></label></>}<label className="field invoice-date-field">Ngày hóa đơn<DateInput aria-label="Ngày hóa đơn" max={today()} value={dateOnly(form.invoice_date)} onChange={value => setForm(f => ({ ...f, invoice_date: value }))} /></label></div>{form.customer_id && <p className="helper-text"><span>Khách còn nợ: <DebtAmount value={form.total_debt ?? 0} /></span> · Số dư ví: {formatCurrency(form.wallet_balance ?? 0)}</p>}
    {(form.items || []).map((item, index) => <div className="line-item compact-invoice-line" key={index}><div className="invoice-line-scroll"><div className="invoice-line-controls"><div className="invoice-item-main"><div className="product-entry-scroll"><div className="product-entry-row"><div className="product-picker-stack"><SearchPicker resource="products" label="Sản phẩm / dịch vụ" required value={item.product_id} initialLabel={item.product_name} onChange={p => chooseProduct(index, p || { id: '', name: '', price: 0 })} />{Boolean(Number(item.is_product)) && <p className="helper-text stock-hint">{stockHintText(item)}</p>}</div><div className="invoice-quantity-options"><label className="field quantity-field">{item.treatmentConfigured && !item.serviceChildren?.length ? 'Số buổi' : 'Số lượng'}<input aria-label={item.treatmentConfigured && !item.serviceChildren?.length ? 'Số buổi liệu trình' : 'Số lượng'} required type="number" min="1" max={item.treatmentConfigured && !item.serviceChildren?.length ? 2147483647 : item.serviceChildren?.length ? 1 : 999} readOnly={Boolean(item.serviceChildren?.length)} value={item.treatmentConfigured && !item.serviceChildren?.length ? (item.treatmentTotalSessions === null ? '' : item.treatmentTotalSessions ?? 1) : item.quantity ?? ''} disabled={item.treatmentConfigured && !item.serviceChildren?.length && item.treatmentTotalSessions === null} onChange={e => updateLine(index, item.treatmentConfigured && !item.serviceChildren?.length ? 'treatmentTotalSessions' : 'quantity', e.target.value)} /></label></div><label className="field money-field">Đơn giá<MoneyInput required value={item.unit_price ?? ''} onChange={value => updateLine(index, 'unit_price', value)} /></label><label className="field percent-field">Giảm (%)<input type="number" min="0" max="100" step="any" value={item.discount_percent ?? 0} onChange={e => updateLine(index, 'discount_percent', e.target.value)} /></label><label className="field money-field">Giảm (đ)<MoneyInput value={item.discount_amount ?? 0} onChange={value => updateLine(index, 'discount_amount', value)} /></label><p className="line-total"><span>Sau giảm</span><strong>{formatCurrency(lineTotal(item))}</strong></p><div className="invoice-line-actions-row"><div className="invoice-line-execution-actions">{executionChoice(item, index)}{!Number(item.is_product) && !selected.id && <InvoiceSessionActions line={item} onChange={(key, value) => updateLine(index, key, value)} />}</div><div className="invoice-line-note-actions"><div className="invoice-line-top-actions invoice-item-actions"><InvoiceConsultantPicker consultants={item.consultants || []} staffs={staffs.data || []} onChange={value => updateLine(index, 'consultants', value)} /><button type="button" className="icon-btn line-delete" aria-label="Bỏ dòng" title="Bỏ dòng" onClick={() => setForm(f => syncInvoicePayment(f, synchronizeInvoiceDiscount({ ...f, items: f.items.filter((_, n) => n !== index) })))}><Trash2 size={19} /></button></div></div></div></div></div></div>{<InvoiceServiceChildren editing={Boolean(selected.id)} children={item.serviceChildren} queries={childQueries} branchId={manager ? (form.branch_id || branchId) : branchId} onChange={children => updateLine(index, 'serviceChildren', children)} />}</div></div></div>)}<button type="button" className="btn secondary add-line-btn" onClick={() => setForm(f => syncInvoicePayment(f, synchronizeInvoiceDiscount({ ...f, items: [...f.items, { product_id: '', quantity: 1, unit_price: 0, discount_percent: 0, discount_amount: 0, consultants: [] }] })))}><Plus size={15} />Thêm sản phẩm / dịch vụ</button>
    {childrenUnavailable && <p role="alert" className="form-alert">Đang tải hoặc chưa tải được dịch vụ con. Không thể lưu khi dữ liệu chưa đầy đủ. <button type="button" className="btn secondary" onClick={() => childQueries.forEach(query => query.refetch())}>Tải lại dịch vụ con</button></p>}
    <div className="field-grid compact-discount-fields"><label className="field">Giảm đơn (%)<input type="number" min="0" max="100" value={form.discount_percent ?? 0} onChange={e => changeDiscount('discount_percent', e.target.value)} /></label><label className="field">Giảm đơn (đ)<MoneyInput value={form.discount_amount ?? 0} onChange={value => changeDiscount('discount_amount', value)} /></label></div>
    <section className="invoice-summary" aria-label="Thanh toán hóa đơn">
      <div className="invoice-summary-total"><span>Tổng tiền hóa đơn</span><strong>{formatCurrency(total)}</strong></div>
      <div className="invoice-summary-debt"><span>Khách còn nợ hóa đơn này</span><strong><DebtAmount value={payment.debt_amount} /></strong></div>
      <div className="invoice-summary-wallet-control"><label className="choice-row invoice-summary-wallet-toggle"><input type="checkbox" checked={Boolean(form.useWallet)} onChange={e => setForm(f => ({ ...f, useWallet: e.target.checked, wallet_used: undefined, paid_amount: undefined, paidAmountEdited: false }))} /><span>Dùng ví khách hàng<small>Số dư: {formatCurrency(form.wallet_balance ?? 0)}</small></span></label>{Boolean(form.useWallet) && <small className="invoice-wallet-limit">Tối đa: {formatCurrency(Math.min(Number(form.wallet_balance || 0), total))}</small>}</div>
      {Boolean(form.useWallet) && <label className="field invoice-wallet-used">Số tiền dùng ví (đ)<MoneyInput value={form.wallet_used ?? payment.wallet_used} onChange={value => setForm(f => ({ ...f, wallet_used: value, paid_amount: f.paidAmountEdited ? f.paid_amount : undefined }))} /></label>}
      <label className="field money-payment-field">Khách trả (đ)<MoneyInput min="0" max={total - payment.wallet_used} value={form.paid_amount ?? Math.max(0, total - payment.wallet_used)} onChange={value => setForm(f => ({ ...f, paid_amount: value, paidAmountEdited: value !== '' }))} /></label>
      <label className="field invoice-payment-method">Phương thức thanh toán<MobileSelect required value={isPaymentMethod(form.payment_method) ? form.payment_method : ''} onChange={e => setForm(f => ({ ...f, payment_method: e.target.value }))}><option value="">Chọn phương thức thanh toán</option>{paymentMethods.map(method => <option key={method.value} value={method.value}>{method.label}</option>)}</MobileSelect></label>
      <label className="field invoice-payment-note">Ghi chú<input value={form.note || ''} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Ghi chú thêm (nếu có)" /></label>
    </section>
    <label className="choice-row"><input type="checkbox" checked={printAfterSave} onChange={e => setPrintAfterSave(e.target.checked)} /> In hóa đơn sau khi lưu</label>
    {printAfterSave && <ReceiptSizePicker value={receiptSize} onChange={setReceiptSize} />}
    </fieldset><div className="drawer-actions"><button className="btn secondary" type="button" onClick={() => setSelected(null)}>{savedInvoiceId ? 'Đóng' : 'Hủy'}</button>{savedInvoiceId ? <><button type="button" className="btn secondary" onClick={async () => { const detail = await open({ id: savedInvoiceId }); if (detail) setEditing(true) }}>Chỉnh sửa</button><button type="button" className="btn primary" onClick={begin}>Tạo hóa đơn mới</button></> : <button className="btn primary" disabled={mutation.isPending || saving || childrenUnavailable || !navigator.onLine}>{mutation.isPending || saving ? 'Đang lưu...' : 'Lưu hóa đơn'}</button>}</div>
    {form.customer_id && <nav className="invoice-customer-links" aria-label="Thao tác khách hàng"><Link className="btn secondary" to={`/debts?customerId=${encodeURIComponent(form.customer_id)}`}>Thu nợ khách hàng</Link><Link className="btn secondary" to={`/treatments?customerId=${encodeURIComponent(form.customer_id)}&customerSearch=${encodeURIComponent(form.customer_name || "")}`}>Xem liệu trình khách hàng</Link></nav>}
  </form> }
  const columns = [ { key: 'customer_name', label: 'Khách hàng' }, { key: 'invoice_date', label: 'Ngày bán', render: r => formatSpaDate(r.invoice_date) }, { key: 'total_amount', label: 'Thành tiền', render: r => <strong>{formatCurrency(r.total_amount)}</strong> }, { key: 'debt_amount', label: 'Công nợ', render: r => <DebtAmount value={r.debt_amount} /> }, { key: 'branch_name', label: 'Cơ sở' }]
  const editable = Boolean(selected?.id) && (manager || canEditSameDay(selected))
  function invoicePrintActions() { return <div className="drawer-actions receipt-print-bar"><ReceiptSizePicker value={receiptSize} onChange={setReceiptSize} /><button type="button" className="btn secondary" onClick={() => printSaved(selected.id)}>In hóa đơn</button></div> }
  const exportFilters = { search, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}), ...(branchId ? { branchId } : {}) }
  return <div className="page"><div className="page-heading"><div><span className="eyebrow">CHĂM SÓC TỪNG GIAO DỊCH</span><h1>{isMobile ? 'Hóa đơn' : 'Bán hàng & hóa đơn'}</h1><p>Mọi đơn hàng, mọi nụ cười — luôn được ghi nhận.</p></div><div className="page-heading-actions"><ExportTableButton disabled={query.isFetching || query.isError || !query.data?.data?.length} filename={directoryExportFilename('invoices')} options={async () => directoryExportOptions('invoices', await loadDirectoryRows('invoices', exportFilters), ['Tìm kiếm', search || 'Tất cả', 'Từ ngày', startDate || 'Không giới hạn', 'Đến ngày', endDate || 'Không giới hạn', 'Mã cơ sở', branchId || 'Tất cả'])} /><button className="btn primary" onClick={begin}><Plus size={17} /> Tạo hóa đơn</button></div></div>{message && !selected && <p className={messageType === 'error' ? 'form-alert' : 'success-alert'}>{message}</p>}<DateRangeFilter startDate={startDate} endDate={endDate} onChange={(start, end) => { setStartDate(start); setEndDate(end); setPage(1) }} /><DataList data={query.data} columns={columns} search={search} onSearch={setSearch} page={page} onPage={setPage} loading={query.isLoading} fetching={query.isFetching} error={query.error} onRetry={() => query.refetch()} onRow={open} toolbarActions={<RefreshButton label="Tải lại hóa đơn" disabled={query.isFetching} onClick={() => query.refetch()} />} />
    {selected && <FormDrawer className="invoice-drawer" title={selected.id ? editing ? 'Sửa hóa đơn' : 'Chi tiết hóa đơn' : 'Tạo hóa đơn'} headerActions={selected.id && !editing && editable ? <><button type="button" className="icon-btn" aria-label="Chỉnh sửa" title="Chỉnh sửa" onClick={async () => { if (await open(selected)) setEditing(true) }}><Pencil size={17} /></button><button type="button" className="icon-btn is-danger" aria-label="Xóa hóa đơn" title="Xóa hóa đơn" onClick={() => setConfirmDelete(true)}><Trash2 size={17} /></button></> : null} onClose={() => setSelected(null)}>{message && <p key={message} ref={successRef} role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert invoice-save-success'}>{message}</p>}{!editing ? <><div className="detail-list">{[['Khách hàng', selected.customer_name], ['Số điện thoại', selected.phone_number], ['Ngày hóa đơn', formatSpaDate(selected.invoice_date)], ['Cơ sở', selected.branch_name], ['Thành tiền', formatCurrency(selected.total_amount)], ['Khách thanh toán', formatCurrency(selected.paid_amount)], ['Ví đã sử dụng', formatCurrency(selected.wallet_used)], ['Phương thức thanh toán', paymentMethods.find(m => m.value === String(selected.payment_method || '').toUpperCase())?.label || selected.payment_method || '—'], ['Công nợ gốc', <DebtAmount value={selected.debt_amount} />]].map(([k, v]) => <div key={k}><span>{k}</span><strong>{v || '—'}</strong></div>)}</div><DetailNote note={selected.note} />{selected.items?.map((item, index) => <div className="line-item invoice-detail-item" key={index}><strong>{item.snapshot_name || item.product_name}</strong><p>{item.quantity} × {formatCurrency(item.snapshot_price ?? item.unit_price)} · Sau giảm: <strong>{formatCurrency(item.final_price)}</strong></p><InvoiceTreatmentDetail treatment={item.treatment} />{item.consultants?.length > 0 && <small>Tư vấn: {item.consultants.map(c => c.staff_name).join(', ')}</small>}</div>)}{invoicePrintActions()}{!manager && !editable && <p className="helper-text">Nhân viên chỉ được sửa/xóa hóa đơn tạo trong ngày. Máy chủ sẽ kiểm tra lần cuối.</p>}</> : formContent()}</FormDrawer>}
    <ReceiptPrint receipt={receipt} onDone={closeReceipt} />
    {customerDraft && <FormDrawer title="Tạo khách hàng" onClose={() => setCustomerDraft(null)}><form className="form-stack" onSubmit={createCustomer}><label className="field">Họ tên<input required value={customerDraft.fullname} onChange={e => setCustomerDraft(current => ({ ...current, fullname: e.target.value }))} /></label><div className="form-row-2"><label className="field">Số điện thoại<input required value={customerDraft.phone_number} onChange={e => setCustomerDraft(current => ({ ...current, phone_number: e.target.value }))} /></label><label className="field">Ngày sinh<input type="date" min="1000-01-01" max={today()} value={customerDraft.date_of_birth || ''} onChange={e => setCustomerDraft(current => ({ ...current, date_of_birth: e.target.value }))} /></label></div><label className="field">Địa chỉ (tùy chọn)<input value={customerDraft.address} onChange={e => setCustomerDraft(current => ({ ...current, address: e.target.value }))} /></label><label className="field">Ghi chú (tùy chọn)<input value={customerDraft.note} onChange={e => setCustomerDraft(current => ({ ...current, note: e.target.value }))} /></label><div className="drawer-actions"><button type="button" className="btn secondary" onClick={() => setCustomerDraft(null)}>Hủy</button><button className="btn primary" disabled={saving}>Lưu khách hàng</button></div></form></FormDrawer>}{confirmDelete && <ConfirmDialog title="Xóa hóa đơn?" message="Xóa hóa đơn sẽ hoàn ví, tồn kho và công nợ. Máy chủ có thể từ chối nếu đã dùng liệu trình hoặc thu nợ." pending={mutation.isPending} onCancel={() => setConfirmDelete(false)} onConfirm={() => { mutation.mutate({ action: 'delete', id: selected.id }); setConfirmDelete(false) }} />}
  </div>
}