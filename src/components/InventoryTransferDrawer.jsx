import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Search } from 'lucide-react'
import FormDrawer from './FormDrawer'
import MobileSelect from './MobileSelect'
import DateInput from './DateInput'
import { createInventoryTransfer } from '../api/resources'
import { syncCache } from '../utils/cacheSync'
import { loadDirectoryRows } from '../utils/directoryExport'
import { today } from '../utils/format'

const stockAtBranch = (product, branchId) => {
  const entry = (product.inventory || []).find(item => Number(item.branch_id) === Number(branchId))
  return Number(entry?.quantity ?? 0)
}

export default function InventoryTransferDrawer({ branches = [], defaultFromBranchId, onClose, onSuccess }) {
  const qc = useQueryClient()
  const initialFrom = defaultFromBranchId ? String(defaultFromBranchId) : (branches[0] ? String(branches[0].id) : '')
  const initialTo = branches.find(b => String(b.id) !== initialFrom)?.id ? String(branches.find(b => String(b.id) !== initialFrom).id) : ''
  const [fromBranchId, setFromBranchId] = useState(initialFrom)
  const [toBranchId, setToBranchId] = useState(initialTo)
  const [transferDate, setTransferDate] = useState(today)
  const [note, setNote] = useState('')
  const [search, setSearch] = useState('')
  const [onlyInStock, setOnlyInStock] = useState(true)
  const [onlySelected, setOnlySelected] = useState(false)
  const [quantities, setQuantities] = useState({})
  const [error, setError] = useState('')

  const allProducts = useQuery({
    queryKey: ['inventory-transfer-products'],
    queryFn: () => loadDirectoryRows('products', { is_product: 1 }),
  })

  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase()
    return (allProducts.data || []).map(product => ({
      id: product.id,
      name: product.name,
      unit: product.unit || '',
      fromQty: fromBranchId ? stockAtBranch(product, fromBranchId) : 0,
      toQty: toBranchId ? stockAtBranch(product, toBranchId) : 0,
    })).filter(row => {
      if (onlySelected && !(Number(quantities[row.id]) > 0)) return false
      if (q && !row.name.toLocaleLowerCase().includes(q)) return false
      if (onlyInStock && row.fromQty <= 0 && !(Number(quantities[row.id]) > 0)) return false
      return true
    })
  }, [allProducts.data, fromBranchId, toBranchId, search, onlyInStock, onlySelected, quantities])

  const selectedItems = useMemo(() => {
    return Object.entries(quantities)
      .map(([productId, val]) => ({ product_id: Number(productId), quantity: Number(val) }))
      .filter(item => Number.isFinite(item.quantity) && item.quantity > 0)
  }, [quantities])

  const mutation = useMutation({
    mutationFn: createInventoryTransfer,
    onSuccess: async res => {
      await syncCache(qc, 'inventory-transfer')
      onSuccess?.(res)
    },
    onError: err => setError(err.message),
  })

  function submit(e) {
    e.preventDefault()
    setError('')
    if (!fromBranchId || !toBranchId) return setError('Vui lòng chọn cơ sở xuất và cơ sở nhận.')
    if (fromBranchId === toBranchId) return setError('Cơ sở xuất và cơ sở nhận phải khác nhau.')
    if (!selectedItems.length) return setError('Nhập số lượng chuyển cho ít nhất 1 sản phẩm.')
    for (const item of selectedItems) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) return setError('Số lượng chuyển phải là số nguyên dương.')
      const prod = (allProducts.data || []).find(p => Number(p.id) === item.product_id)
      const available = prod ? stockAtBranch(prod, fromBranchId) : 0
      if (item.quantity > available) {
        return setError(`Sản phẩm "${prod?.name || item.product_id}" tại cơ sở xuất chỉ còn ${available}, không đủ chuyển ${item.quantity}.`)
      }
    }
    mutation.mutate({
      from_branch_id: Number(fromBranchId),
      to_branch_id: Number(toBranchId),
      transfer_date: transferDate ? `${transferDate} 00:00:00` : undefined,
      note: note.trim() || null,
      items: selectedItems,
    })
  }

  return (
    <FormDrawer title="Chuyển kho giữa cơ sở" className="inventory-transfer-drawer" onClose={onClose}>
      <form className="form-stack" onSubmit={submit}>
        {error && <p role="alert" className="form-alert">{error}</p>}
        <div className="inventory-transfer-meta">
          <label className="field">Cơ sở xuất
            <MobileSelect required value={fromBranchId} onChange={e => { setFromBranchId(e.target.value); setQuantities({}) }}>
              <option value="">Chọn cơ sở xuất</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </MobileSelect>
          </label>
          <label className="field">Cơ sở nhận
            <MobileSelect required value={toBranchId} onChange={e => setToBranchId(e.target.value)}>
              <option value="">Chọn cơ sở nhận</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </MobileSelect>
          </label>
          <label className="field">Ngày chuyển
            <DateInput aria-label="Ngày chuyển" max={today()} value={transferDate} onChange={setTransferDate} />
          </label>
          <label className="field">Ghi chú
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Ghi chú chuyển kho (tùy chọn)" />
          </label>
        </div>
        <div className="inventory-transfer-tools">
          <div className="search-box"><Search size={16} /><input placeholder="Tìm sản phẩm cần chuyển..." value={search} onChange={e => setSearch(e.target.value)} /></div>
          <label className="choice-row"><input type="checkbox" checked={onlyInStock} onChange={e => setOnlyInStock(e.target.checked)} /> Chỉ hiện SP còn hàng</label>
          <label className="choice-row"><input type="checkbox" checked={onlySelected} onChange={e => setOnlySelected(e.target.checked)} /> Đã chọn ({selectedItems.length})</label>
        </div>
        {allProducts.isLoading ? <p>Đang tải danh sách sản phẩm...</p> : (
          <div className="inventory-transfer-table">
            <table>
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Tồn cơ sở xuất</th>
                  <th>Tồn cơ sở nhận</th>
                  <th>SL chuyển</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={4} className="small-muted">Không có sản phẩm phù hợp.</td></tr>
                ) : rows.map(row => {
                  const raw = quantities[row.id] ?? ''
                  const qty = Number(raw || 0)
                  const invalid = raw !== '' && (!Number.isInteger(qty) || qty < 0 || qty > row.fromQty)
                  return (
                    <tr key={row.id}>
                      <td><strong>{row.name}</strong>{row.unit && <small className="small-muted"> ({row.unit})</small>}</td>
                      <td>
                        <span className="inventory-stock-preview">
                          <span>{row.fromQty}</span>
                          {qty > 0 && <><span className="arrow">→</span><span className={`after ${row.fromQty - qty < 0 ? 'is-low' : ''}`}>{row.fromQty - qty}</span></>}
                        </span>
                      </td>
                      <td>
                        <span className="inventory-stock-preview">
                          <span>{row.toQty}</span>
                          {qty > 0 && <><span className="arrow">→</span><span className="after is-gain">{row.toQty + qty}</span></>}
                        </span>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={Math.max(0, row.fromQty)}
                          step="1"
                          aria-label={`Số lượng chuyển ${row.name}`}
                          className={`inventory-balance-input${qty > 0 ? ' is-changed' : ''}${invalid ? ' is-invalid' : ''}`}
                          placeholder="0"
                          value={raw}
                          onChange={e => setQuantities(prev => ({ ...prev, [row.id]: e.target.value }))}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="drawer-actions">
          <span className="small-muted" style={{ marginRight: 'auto' }}>Đã chọn <strong>{selectedItems.length}</strong> sản phẩm</span>
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button type="submit" className="btn primary" disabled={mutation.isPending || !selectedItems.length}>
            <ArrowRightLeft size={16} /> {mutation.isPending ? 'Đang chuyển...' : `Xác nhận chuyển (${selectedItems.length} SP)`}
          </button>
        </div>
      </form>
    </FormDrawer>
  )
}
