import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Scale, Search, X } from 'lucide-react'
import {
  createInventoryAdjustment,
  getInventoryAdjustment,
  listInventoryAdjustments,
  listResource,
} from '../api/resources'
import { useAuth } from '../auth/AuthProvider'
import { useBranch } from '../components/AppShell'
import { matchesSearchTokens, useBranchCatalog } from '../hooks/useProductCatalog'
import { useIsMobile } from '../hooks/useIsMobile'
import ExportTableButton from '../components/ExportTableButton'
import Pagination from '../components/Pagination'
import RefreshButton from '../components/RefreshButton'
import DateRangeFilter from '../components/DateRangeFilter'
import FormDrawer from '../components/FormDrawer'
import MobileSelect from '../components/MobileSelect'
import { directoryExportFilename, directoryExportOptions, inventoryExportRows, loadDirectoryRows } from '../utils/directoryExport'
import { formatSpaDate } from '../utils/format'
import './InventoryPage.css'

export default function InventoryPage() {
  const isMobile = useIsMobile()
  const { user } = useAuth()
  const { branchId } = useBranch()
  const qc = useQueryClient()
  const manager = user?.system_role === 'MANAGER'
  const branches = useBranchCatalog()

  const [tab, setTab] = useState('stock')
  const [page, setPage] = useState(1), [search, setSearch] = useState('')
  const [histPage, setHistPage] = useState(1), [histSearch, setHistSearch] = useState('')
  const [startDate, setStartDate] = useState(''), [endDate, setEndDate] = useState('')
  const [message, setMessage] = useState(''), [messageType, setMessageType] = useState('success')

  // Inline Cân bằng kho state
  const [balanceMode, setBalanceMode] = useState(false)
  const [balanceBranchId, setBalanceBranchId] = useState('')
  const [balanceDrafts, setBalanceDrafts] = useState({})
  const [expandedBalanceItems, setExpandedBalanceItems] = useState({})
  const toggleBalanceExpand = key => setExpandedBalanceItems(prev => ({ ...prev, [key]: !prev[key] }))
  const [balanceReason, setBalanceReason] = useState('')
  const [onlyChangedBalance, setOnlyChangedBalance] = useState(false)
  const [selectedAdj, setSelectedAdj] = useState(null)

  useEffect(() => {
    if (!message || messageType !== 'success') return
    const timer = setTimeout(() => setMessage(''), 4500)
    return () => clearTimeout(timer)
  }, [message, messageType])

  const effectiveBalanceBranch = balanceMode
    ? (balanceBranchId || (branchId ? String(branchId) : (branches.data?.[0]?.id ? String(branches.data[0].id) : '')))
    : ''

  const products = useQuery({
    queryKey: ['inventory', page, balanceMode ? '' : search, branchId, balanceMode, effectiveBalanceBranch],
    queryFn: () => balanceMode
      ? loadDirectoryRows('products', { is_product: 1 }).then(data => ({ data, total: data.length, totalPages: 1 }))
      : listResource('products', { is_product: 1, search }, page),
    placeholderData: keepPreviousData,
    enabled: tab === 'stock',
  })

  const adjustmentsQuery = useQuery({
    queryKey: ['inventory-adjustments', histPage, histSearch, branchId, startDate, endDate],
    queryFn: () => listInventoryAdjustments({
      ...(histSearch ? { search: histSearch } : {}),
      ...(branchId ? { branchId } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    }, histPage),
    placeholderData: keepPreviousData,
    enabled: manager && tab === 'adjustments' && (!startDate || !endDate || startDate <= endDate),
  })

  const allRows = useMemo(() => inventoryExportRows(
    products.data?.data || [],
    balanceMode ? effectiveBalanceBranch : branchId,
    branches.data || [],
    user?.branch_name || ''
  ), [products.data, balanceMode, effectiveBalanceBranch, branchId, branches.data, user?.branch_name])

  const { changedBalanceItems, invalidBalanceCount } = useMemo(() => {
    if (!balanceMode) return { changedBalanceItems: [], invalidBalanceCount: 0 }
    const items = []
    let invalidCount = 0
    for (const row of allRows) {
      const key = String(row.product_id)
      if (!Object.prototype.hasOwnProperty.call(balanceDrafts, key) || balanceDrafts[key] === '') continue
      const nextQty = Number(balanceDrafts[key])
      if (!Number.isInteger(nextQty) || nextQty < 0) {
        invalidCount += 1
      } else if (nextQty !== Number(row.quantity ?? 0)) {
        items.push({ product_id: Number(row.product_id), new_quantity: nextQty, expected_old_quantity: Number(row.quantity ?? 0) })
      }
    }
    return { changedBalanceItems: items, invalidBalanceCount: invalidCount }
  }, [balanceMode, allRows, balanceDrafts])

  const rows = useMemo(() => {
    if (!balanceMode) return allRows
    const changedIds = new Set(changedBalanceItems.map(item => String(item.product_id)))
    return allRows.filter(entry => {
      if (onlyChangedBalance && !changedIds.has(String(entry.product_id))) return false
      return matchesSearchTokens([entry.name, entry.branch_name], search)
    })
  }, [balanceMode, allRows, search, onlyChangedBalance, changedBalanceItems])

  const balanceMutation = useMutation({
    mutationFn: createInventoryAdjustment,
    onSuccess: async res => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['inventory'] }),
        qc.invalidateQueries({ queryKey: ['products'] }),
        qc.invalidateQueries({ queryKey: ['inventory-adjustments'] }),
      ])
      setBalanceMode(false)
      setBalanceDrafts({})
      setBalanceReason('')
      setOnlyChangedBalance(false)
      setMessageType('success')
      setMessage(`Đã lưu phiếu cân bằng kho ${res.adjustment_code || ''} (${res.items?.length || 0} sản phẩm).`)
    },
    onError: err => {
      setMessageType('error')
      setMessage(err.message)
    },
  })

  function startBalanceMode() {
    setTab('stock')
    setBalanceMode(true)
    setBalanceDrafts({})
    setBalanceReason('')
    setOnlyChangedBalance(false)
    setMessage('')
    if (branchId) setBalanceBranchId(String(branchId))
    else if (branches.data?.[0]?.id) setBalanceBranchId(String(branches.data[0].id))
  }

  function submitBalance() {
    setMessage('')
    if (!effectiveBalanceBranch) {
      setMessageType('error')
      return setMessage('Vui lòng chọn cơ sở cần cân bằng kho.')
    }
    if (invalidBalanceCount > 0) {
      setMessageType('error')
      return setMessage(`Có ${invalidBalanceCount} sản phẩm nhập số lượng không hợp lệ (phải là số nguyên >= 0).`)
    }
    if (!changedBalanceItems.length) {
      setMessageType('error')
      return setMessage('Chưa có sản phẩm nào thay đổi số lượng tồn kho.')
    }
    balanceMutation.mutate({
      branch_id: Number(effectiveBalanceBranch),
      reason: balanceReason.trim() || null,
      items: changedBalanceItems,
    })
  }

  async function openAdjustment(item) {
    setSelectedAdj(item)
    try {
      const detail = await getInventoryAdjustment(item.id)
      setSelectedAdj(current => current?.id === item.id ? detail : current)
    } catch (err) {
      setMessageType('error')
      setMessage(err.message)
    }
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">QUẢN LÝ KHO</span>
          <h1>Tồn kho</h1>
          <p>Số lượng sản phẩm theo từng cơ sở và cân bằng kiểm kê kho.</p>
        </div>
        <div className="page-heading-actions">
          {tab === 'stock' && (
            <ExportTableButton
              disabled={products.isFetching || products.isError || !products.data?.data?.length}
              filename={directoryExportFilename('inventory')}
              options={async () => directoryExportOptions(
                'inventory',
                inventoryExportRows(await loadDirectoryRows('products', { is_product: 1, search }), branchId, branches.data || [], user?.branch_name || ''),
                ['Tìm kiếm', search || 'Tất cả', 'Mã cơ sở', branchId || 'Tất cả']
              )}
            />
          )}
          {manager && !balanceMode && (
            <button type="button" className="btn primary" onClick={startBalanceMode}>
              <Scale size={17} /> {isMobile ? 'Cân bằng' : 'Cân bằng kho'}
            </button>
          )}
        </div>
      </div>

      {manager && (
        <div className="inventory-tabs" role="tablist" aria-label="Phân mục tồn kho">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'stock'}
            className={`btn ${tab === 'stock' ? 'active' : ''}`}
            onClick={() => setTab('stock')}
          >
            Tồn kho hiện tại
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'adjustments'}
            className={`btn ${tab === 'adjustments' ? 'active' : ''}`}
            onClick={() => { setBalanceMode(false); setTab('adjustments'); setHistPage(1) }}
          >
            Lịch sử cân bằng kho
          </button>
        </div>
      )}

      {message && (
        <p role={messageType === 'error' ? 'alert' : 'status'} className={messageType === 'error' ? 'form-alert' : 'success-alert'}>
          {message}
        </p>
      )}

      {tab === 'stock' && (
        <div className={`list-panel${products.isFetching && !products.isLoading ? ' is-fetching' : ''}`}>
          {balanceMode && (
            <div className="inventory-balance-bar">
              <label className="field">
                Cơ sở cân bằng
                <MobileSelect value={effectiveBalanceBranch} onChange={e => { setBalanceBranchId(e.target.value); setBalanceDrafts({}) }}>
                  {(branches.data || []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </MobileSelect>
              </label>
              <label className="field balance-reason-field">
                Lý do cân bằng
                <input value={balanceReason} onChange={e => setBalanceReason(e.target.value)} placeholder="VD: Kiểm kê cuối ngày, hàng hỏng..." />
              </label>
              <div className="inventory-balance-actions">
                <label className="choice-row inventory-balance-filter">
                  <input type="checkbox" checked={onlyChangedBalance} onChange={e => setOnlyChangedBalance(e.target.checked)} />
                  Chỉ hiện đã chỉnh ({changedBalanceItems.length})
                </label>
                <div className="inventory-balance-btns">
                  <button type="button" className="btn secondary" disabled={balanceMutation.isPending} onClick={() => { setBalanceMode(false); setBalanceDrafts({}); setOnlyChangedBalance(false) }}>
                    <X size={16} /> Hủy
                  </button>
                  <button type="button" className="btn primary" disabled={balanceMutation.isPending || !changedBalanceItems.length} onClick={submitBalance}>
                    <Check size={16} /> {balanceMutation.isPending ? 'Đang lưu...' : `Lưu cân bằng (${changedBalanceItems.length} SP)`}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="list-toolbar">
            <div className="search-box">
              <Search size={18} />
              <input aria-label="Tìm sản phẩm tồn kho" placeholder="Tìm sản phẩm..." value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
            </div>
            <div className="list-toolbar-actions">
              <span className="list-count">{balanceMode ? `${rows.length} sản phẩm` : `${products.data?.total || 0} sản phẩm`}</span>
              <RefreshButton label="Tải lại tồn kho" disabled={products.isFetching} onClick={() => products.refetch()} />
            </div>
          </div>

          {products.isError ? (
            <p className="form-alert">{products.error.message}</p>
          ) : products.isLoading ? (
            <div className="skeleton-list" aria-label="Đang tải">{Array.from({ length: 6 }, (_, i) => <div className="skeleton-row" key={i} />)}</div>
          ) : !isMobile ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Cơ sở</th>
                    <th>{balanceMode ? 'Tồn hiện tại' : 'Tồn kho'}</th>
                    {balanceMode && <><th>Tồn thực tế</th><th>Chênh lệch</th></>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((entry, index) => {
                    const key = String(entry.product_id)
                    const currentQty = Number(entry.quantity ?? 0)
                    const draftRaw = Object.prototype.hasOwnProperty.call(balanceDrafts, key) ? balanceDrafts[key] : ''
                    const hasDraft = draftRaw !== ''
                    const nextQty = hasDraft ? Number(draftRaw) : currentQty
                    const invalid = hasDraft && (!Number.isInteger(nextQty) || nextQty < 0)
                    const diff = hasDraft && !invalid ? nextQty - currentQty : 0
                    return (
                      <tr key={`${entry.product_id ?? entry.name}-${entry.branch_id ?? index}`}>
                        <td data-label="Sản phẩm">{entry.name}</td>
                        <td data-label="Cơ sở">{entry.branch_name}</td>
                        <td data-label={balanceMode ? 'Tồn hiện tại' : 'Tồn kho'}>
                          <strong>{currentQty}{entry.unit ? ` ${entry.unit}` : ''}</strong>
                        </td>
                        {balanceMode && (
                          <>
                            <td data-label="Tồn thực tế">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label={`Tồn thực tế ${entry.name}`}
                                className={`inventory-balance-input${hasDraft && diff !== 0 ? ' is-changed' : ''}${invalid ? ' is-invalid' : ''}`}
                                placeholder={String(currentQty)}
                                value={draftRaw}
                                onChange={e => setBalanceDrafts(prev => ({ ...prev, [key]: e.target.value }))}
                              />
                            </td>
                            <td data-label="Chênh lệch">
                              {hasDraft && !invalid && diff !== 0 ? (
                                <span className={`inventory-diff ${diff > 0 ? 'is-plus' : 'is-minus'}`}>{diff > 0 ? `+${diff}` : diff}</span>
                              ) : <span className="inventory-diff is-zero">—</span>}
                            </td>
                          </>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : balanceMode ? (
            <div className="inv-mobile-balance-list">
              {rows.map((entry, index) => {
                const key = String(entry.product_id)
                const currentQty = Number(entry.quantity ?? 0)
                const draftRaw = Object.prototype.hasOwnProperty.call(balanceDrafts, key) ? balanceDrafts[key] : ''
                const hasDraft = draftRaw !== ''
                const nextQty = hasDraft ? Number(draftRaw) : currentQty
                const invalid = hasDraft && (!Number.isInteger(nextQty) || nextQty < 0)
                const diff = hasDraft && !invalid ? nextQty - currentQty : 0
                const expandKey = `${entry.product_id ?? entry.name}-${entry.branch_id ?? index}`
                const expanded = Boolean(expandedBalanceItems[expandKey])
                return (
                  <div className="inv-mobile-balance-row" key={expandKey}>
                    <div
                      className={`inv-mobile-balance-info is-expandable${expanded ? ' is-expanded' : ''}`}
                      role="button"
                      tabIndex={0}
                      aria-expanded={expanded}
                      onClick={() => toggleBalanceExpand(expandKey)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          toggleBalanceExpand(expandKey)
                        }
                      }}
                    >
                      <span className="inv-mobile-balance-title">{entry.name}</span>
                      <span className="inv-mobile-balance-sub">
                        {entry.branch_name} · Hiện có {currentQty}{entry.unit ? ` ${entry.unit}` : ''}
                      </span>
                    </div>
                    <div className="inv-mobile-balance-ctrl">
                      {hasDraft && !invalid && diff !== 0 && (
                        <span className={`inventory-diff ${diff > 0 ? 'is-plus' : 'is-minus'}`}>{diff > 0 ? `+${diff}` : diff}</span>
                      )}
                      <input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        aria-label={`Tồn thực tế ${entry.name}`}
                        className={`inventory-balance-input${hasDraft && diff !== 0 ? ' is-changed' : ''}${invalid ? ' is-invalid' : ''}`}
                        placeholder={String(currentQty)}
                        value={draftRaw}
                        onChange={e => setBalanceDrafts(prev => ({ ...prev, [key]: e.target.value }))}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="dl-mobile-list">
              {rows.map((row, index) => (
                <div className="dl-mobile-row" key={`${row.product_id ?? row.name}-${row.branch_id ?? index}`}>
                  <div className="dl-mobile-main">
                    <span className="dl-mobile-title">{row.name}</span>
                    <div className="dl-mobile-sub">
                      <span className="dl-mobile-meta-item">{row.branch_name}</span>
                    </div>
                  </div>
                  <div className="dl-mobile-trailing">
                    <div className="dl-mobile-trailing-stack">
                      <span className="dl-mobile-trailing-val">{row.quantity}{row.unit ? ` ${row.unit}` : ''}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!balanceMode && (
            <Pagination page={page} totalPages={products.data?.totalPages || 1} totalItems={products.data?.total} pageSize={products.data?.pageSize || 20} onPage={setPage} label="sản phẩm" />
          )}
        </div>
      )}

      {manager && tab === 'adjustments' && (
        <>
          <DateRangeFilter startDate={startDate} endDate={endDate} onChange={(s, e) => { setStartDate(s); setEndDate(e); setHistPage(1) }} />
          <div className="list-panel">
            <div className="list-toolbar">
              <div className="search-box">
                <Search size={18} />
                <input placeholder="Tìm mã phiếu, sản phẩm, lý do..." value={histSearch} onChange={e => { setHistSearch(e.target.value); setHistPage(1) }} />
              </div>
              <div className="list-toolbar-actions">
                <span className="list-count">{adjustmentsQuery.data?.total || 0} phiếu</span>
                <RefreshButton label="Tải lại lịch sử cân bằng" disabled={adjustmentsQuery.isFetching} onClick={() => adjustmentsQuery.refetch()} />
              </div>
            </div>
            {adjustmentsQuery.isError ? (
              <p className="form-alert">{adjustmentsQuery.error.message}</p>
            ) : adjustmentsQuery.isLoading ? (
              <div className="skeleton-list" aria-label="Đang tải">{Array.from({ length: 6 }, (_, i) => <div className="skeleton-row" key={i} />)}</div>
            ) : !isMobile ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Mã phiếu</th>
                      <th>Ngày cân bằng</th>
                      <th>Cơ sở</th>
                      <th>Số sản phẩm</th>
                      <th>Lý do</th>
                      <th>Người thực hiện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(adjustmentsQuery.data?.data || []).length === 0 ? (
                      <tr><td colSpan={6} className="small-muted">Chưa có phiếu cân bằng kho nào.</td></tr>
                    ) : (adjustmentsQuery.data?.data || []).map(item => (
                      <tr key={item.id} className="clickable" onClick={() => openAdjustment(item)}>
                        <td data-label="Mã phiếu"><strong>{item.adjustment_code || `#${item.id}`}</strong></td>
                        <td data-label="Ngày cân bằng">{formatSpaDate(item.adjusted_at)}</td>
                        <td data-label="Cơ sở">{item.branch_name}</td>
                        <td data-label="Số sản phẩm">{item.item_count} sản phẩm</td>
                        <td data-label="Lý do">{item.reason || '—'}</td>
                        <td data-label="Người thực hiện">{item.created_by || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (adjustmentsQuery.data?.data || []).length === 0 ? (
              <div className="empty-state"><h3>Chưa có phiếu cân bằng kho</h3><p>Các lần kiểm kê cân bằng kho sẽ hiển thị tại đây.</p></div>
            ) : (
              <div className="dl-mobile-list">
                {(adjustmentsQuery.data?.data || []).map(item => (
                  <div
                    key={item.id}
                    className="dl-mobile-row clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => openAdjustment(item)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAdjustment(item) } }}
                  >
                    <div className="dl-mobile-main">
                      <span className="dl-mobile-title">{item.adjustment_code || `#${item.id}`}</span>
                      <div className="dl-mobile-sub">
                        <span className="dl-mobile-meta-item">{item.branch_name}</span>
                        <span className="dl-mobile-dot" aria-hidden="true">·</span>
                        <span className="dl-mobile-meta-item">{formatSpaDate(item.adjusted_at)}</span>
                      </div>
                      {item.reason && <div className="dl-mobile-note">{item.reason}</div>}
                    </div>
                    <div className="dl-mobile-trailing">
                      <div className="dl-mobile-trailing-stack">
                        <span className="dl-mobile-trailing-val">{item.item_count} SP</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Pagination page={histPage} totalPages={adjustmentsQuery.data?.totalPages || 1} totalItems={adjustmentsQuery.data?.total} pageSize={20} onPage={setHistPage} label="phiếu" />
          </div>
        </>
      )}

      {selectedAdj && (
        <FormDrawer title={`Phiếu cân bằng ${selectedAdj.adjustment_code || `#${selectedAdj.id}`}`} onClose={() => setSelectedAdj(null)}>
          <div className="detail-list">
            <div><span>Cơ sở</span><strong>{selectedAdj.branch_name || '—'}</strong></div>
            <div><span>Ngày cân bằng</span><strong>{formatSpaDate(selectedAdj.adjusted_at)}</strong></div>
            <div><span>Người thực hiện</span><strong>{selectedAdj.created_by || '—'}</strong></div>
            <div><span>Lý do</span><strong>{selectedAdj.reason || '—'}</strong></div>
          </div>
          <h3>Danh sách sản phẩm ({selectedAdj.items?.length || 0} sản phẩm)</h3>
          {(selectedAdj.items || []).map(line => (
            <div className="line-item" key={line.id}>
              <strong>{line.product_name}</strong>
              <p>Tồn cũ: {line.old_quantity} → Tồn mới: <strong>{line.new_quantity}</strong> ({line.difference > 0 ? `+${line.difference}` : line.difference})</p>
            </div>
          ))}
        </FormDrawer>
      )}
    </div>
  )
}
