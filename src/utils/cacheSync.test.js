import { describe, expect, it, vi } from 'vitest'
import { syncCache } from './cacheSync'

vi.mock('../hooks/useProductCatalog', () => ({
  clearProductCatalogCache: vi.fn(),
  clearStaffCatalogCache: vi.fn(),
  clearBranchCatalogCache: vi.fn(),
}))

import { clearBranchCatalogCache, clearProductCatalogCache, clearStaffCatalogCache } from '../hooks/useProductCatalog'

describe('syncCache', () => {
  it('clears products localStorage cache and invalidates all invoice-related queries', async () => {
    vi.clearAllMocks()
    const qc = { invalidateQueries: vi.fn(() => Promise.resolve()) }
    await syncCache(qc, 'invoice', { eagerKeys: ['invoices', 'treatments'] })
    expect(clearProductCatalogCache).toHaveBeenCalledTimes(1)
    expect(clearStaffCatalogCache).not.toHaveBeenCalled()
    expect(clearBranchCatalogCache).not.toHaveBeenCalled()
    const calledKeys = qc.invalidateQueries.mock.calls.map(([arg]) => arg.queryKey[0])
    expect(calledKeys).toEqual(expect.arrayContaining([
      'invoices', 'products', 'products-catalog', 'inventory', 'customers', 'picker', 'debts', 'debt-balances', 'wallet', 'treatments', 'dashboard-treatments', 'commissions', 'reports',
    ]))
    const invoicesCall = qc.invalidateQueries.mock.calls.find(([arg]) => arg.queryKey[0] === 'invoices')[0]
    expect(invoicesCall.refetchType).toBe('all')
    const reportsCall = qc.invalidateQueries.mock.calls.find(([arg]) => arg.queryKey[0] === 'reports')[0]
    expect(reportsCall.refetchType).toBeUndefined()
  })

  it('clears products catalog on inventory-adjust and inventory-transfer', async () => {
    vi.clearAllMocks()
    const qc = { invalidateQueries: vi.fn(() => Promise.resolve()) }
    await syncCache(qc, 'inventory-adjust')
    await syncCache(qc, 'inventory-transfer')
    expect(clearProductCatalogCache).toHaveBeenCalledTimes(2)
    const calledKeys = qc.invalidateQueries.mock.calls.map(([arg]) => arg.queryKey[0])
    expect(calledKeys).toContain('inventory-adjustments')
    expect(calledKeys).toContain('inventory-transfers')
    expect(calledKeys).toContain('products-catalog')
  })

  it('clears staffs and branches catalogs on staff and branch domains', async () => {
    vi.clearAllMocks()
    const qc = { invalidateQueries: vi.fn(() => Promise.resolve()) }
    await syncCache(qc, 'staff')
    await syncCache(qc, 'branch')
    expect(clearStaffCatalogCache).toHaveBeenCalledTimes(1)
    expect(clearBranchCatalogCache).toHaveBeenCalledTimes(1)
  })
})
