import { clearBranchCatalogCache, clearProductCatalogCache, clearStaffCatalogCache } from '../hooks/useProductCatalog'

const CATALOG_CLEARERS = {
  products: clearProductCatalogCache,
  staffs: clearStaffCatalogCache,
  branches: clearBranchCatalogCache,
}

export const CACHE_SYNC_RULES = {
  invoice: {
    catalogs: ['products'],
    keys: ['invoices', 'products', 'products-catalog', 'inventory', 'customers', 'picker', 'debts', 'debt-balances', 'wallet', 'treatments', 'dashboard-treatments', 'commissions', 'reports'],
  },
  'cod-collect': {
    catalogs: [],
    keys: ['invoices', 'debts', 'debt-balances', 'customers', 'picker', 'reports'],
  },
  import: {
    catalogs: ['products'],
    keys: ['imports', 'products', 'products-catalog', 'inventory', 'reports'],
  },
  'inventory-adjust': {
    catalogs: ['products'],
    keys: ['inventory', 'inventory-adjustments', 'products', 'products-catalog', 'reports'],
  },
  'inventory-transfer': {
    catalogs: ['products'],
    keys: ['inventory', 'inventory-transfers', 'products', 'products-catalog', 'reports'],
  },
  debt: {
    catalogs: [],
    keys: ['debts', 'debt-balances', 'invoices', 'customers', 'picker', 'reports'],
  },
  wallet: {
    catalogs: [],
    keys: ['wallet', 'customers', 'picker', 'reports'],
  },
  expense: {
    catalogs: [],
    keys: ['expenses', 'reports'],
  },
  product: {
    catalogs: ['products'],
    keys: ['products', 'products-catalog', 'inventory', 'picker'],
  },
  staff: {
    catalogs: ['staffs'],
    keys: ['staffs', 'staffs-catalog', 'picker'],
  },
  branch: {
    catalogs: ['branches'],
    keys: ['branches', 'branches-catalog', 'inventory'],
  },
  customer: {
    catalogs: [],
    keys: ['customers', 'picker', 'customer-bookings'],
  },
  treatment: {
    catalogs: [],
    keys: ['treatments', 'dashboard-treatments', 'commissions', 'appointments', 'reports'],
  },
}

/**
 * Synchronizes localStorage catalog caches and React Query caches after a mutation.
 * - Clears affected localStorage catalogs synchronously so reloads/pickers never read stale data.
 * - Marks all affected React Query keys stale (only active queries refetch immediately;
 *   inactive queries on other pages refetch lazily when navigated to -> zero lag).
 * - Optional `eagerKeys` forces immediate refetch even for mounted/inactive queries when needed.
 */
export function syncCache(qc, domain, { eagerKeys = [] } = {}) {
  const rule = CACHE_SYNC_RULES[domain]
  if (!rule) return Promise.resolve([])
  rule.catalogs.forEach(name => CATALOG_CLEARERS[name]?.())
  const eagerSet = new Set(eagerKeys)
  return Promise.all(
    rule.keys.map(key => qc.invalidateQueries({
      queryKey: [key],
      ...(eagerSet.has(key) ? { refetchType: 'all' } : {}),
    }))
  )
}
