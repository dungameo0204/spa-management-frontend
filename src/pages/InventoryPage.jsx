import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listResource } from '../api/resources'
import { useAuth } from '../auth/AuthProvider'
import { useBranch } from '../components/AppShell'
import { useBranchCatalog } from '../hooks/useProductCatalog'
import { Search } from 'lucide-react'
import ExportTableButton from '../components/ExportTableButton'
import Pagination from '../components/Pagination'
import { directoryExportFilename, directoryExportOptions, inventoryExportRows, loadDirectoryRows } from '../utils/directoryExport'
import RefreshButton from '../components/RefreshButton'

export default function InventoryPage() {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const manager = user?.system_role === 'MANAGER'
  const branches = useBranchCatalog({ enabled: manager })
  const [page, setPage] = useState(1), [search, setSearch] = useState('')
  const products = useQuery({ queryKey: ['inventory', page, search, branchId], queryFn: () => listResource('products', { is_product: 1, search }, page), placeholderData: keepPreviousData })
  const rows = inventoryExportRows(products.data?.data || [], branchId, branches.data || [], user?.branch_name || '')
  return <div className="page"><div className="page-heading"><div><span className="eyebrow">QUẢN LÝ KHO</span><h1>Tồn kho</h1><p>Số lượng sản phẩm theo từng cơ sở.</p></div><div className="page-heading-actions"><ExportTableButton disabled={products.isFetching || products.isError || !products.data?.data?.length} filename={directoryExportFilename('inventory')} options={async () => directoryExportOptions('inventory', inventoryExportRows(await loadDirectoryRows('products', { is_product: 1, search }), branchId, branches.data || [], user?.branch_name || ''), ['Tìm kiếm', search || 'Tất cả', 'Mã cơ sở', branchId || 'Tất cả'])} /></div></div>
    <div className={`list-panel ${products.isFetching && !products.isLoading ? 'is-fetching' : ''}`.trim()}><div className="list-toolbar"><div className="search-box"><Search size={18} /><input aria-label="Tìm sản phẩm tồn kho" placeholder="Tìm sản phẩm..." value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} /></div><div className="list-toolbar-actions"><span className="list-count">{products.data?.total || 0} sản phẩm</span><RefreshButton label="Tải lại tồn kho" disabled={products.isFetching} onClick={() => products.refetch()} /></div></div>
      {products.isError ? <p className="form-alert">{products.error.message}</p> : products.isLoading ? <p>Đang tải tồn kho...</p> : <div className="table-scroll"><table><thead><tr><th>Sản phẩm</th><th>Cơ sở</th><th>Tồn kho</th></tr></thead><tbody>{rows.map((entry, index) => <tr key={`${entry.product_id ?? entry.name}-${entry.branch_id ?? index}`}><td data-label="Sản phẩm">{entry.name}</td><td data-label="Cơ sở">{entry.branch_name}</td><td data-label="Tồn kho"><strong>{entry.quantity ?? 0} {entry.unit || ''}</strong></td></tr>)}</tbody></table></div>}
      <Pagination
        page={page}
        totalPages={products.data?.totalPages || 1}
        totalItems={products.data?.total}
        pageSize={20}
        onChange={setPage}
        label="sản phẩm"
      />
    </div></div>
}
