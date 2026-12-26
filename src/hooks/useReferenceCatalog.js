import { useQuery } from '@tanstack/react-query'
import { listResource } from '../api/resources'

const STORAGE_MAX_AGE = 24 * 60 * 60 * 1000
const PAGE_SIZE = 100
const PREFIX = 'xuly.reference-catalog.v2'
const resources = new Set(['products', 'staffs', 'branches'])

function scope() {
  try {
    const session = JSON.parse(localStorage.getItem('xuly.session'))
    return String(session?.tenant?.id || session?.user?.tenant_id || session?.user?.id || 'anonymous')
  } catch { return 'anonymous' }
}

function key(resource, tenant = scope()) { return `${PREFIX}.${resource}.${tenant}` }
function read(resource, tenant = scope()) {
  try {
    const value = JSON.parse(localStorage.getItem(key(resource, tenant)))
    return Array.isArray(value?.data) && Date.now() - Number(value.savedAt || 0) <= STORAGE_MAX_AGE ? value : undefined
  } catch { return undefined }
}
function write(resource, data, tenant = scope()) {
  try { localStorage.setItem(key(resource, tenant), JSON.stringify({ savedAt: Date.now(), data })) } catch { /* React Query remains available. */ }
}

export function clearReferenceCatalog(resource) {
  try { localStorage.removeItem(key(resource)) } catch { /* Ignore unavailable storage. */ }
}

export function invalidateReferenceCatalog(queryClient, resource) {
  clearReferenceCatalog(resource)
  queryClient?.invalidateQueries({ queryKey: ['reference-catalog', resource] })
}

export async function loadReferenceCatalog(resource, signal) {
  const first = await listResource(resource, {}, 1, PAGE_SIZE, signal)
  const pages = Math.max(1, Number(first.totalPages) || 1)
  const data = [...(first.data || [])]
  for (let page = 2; page <= pages; page += 1) data.push(...((await listResource(resource, {}, page, PAGE_SIZE, signal)).data || []))
  return data
}

export function useReferenceCatalog(resource, { enabled = true } = {}) {
  const tenant = scope(), cached = resources.has(resource) ? read(resource, tenant) : undefined
  return useQuery({
    queryKey: ['reference-catalog', resource, tenant],
    queryFn: async ({ signal }) => {
      const data = await loadReferenceCatalog(resource, signal)
      write(resource, data, tenant)
      return data
    },
    enabled: enabled && resources.has(resource),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.savedAt,
    staleTime: STORAGE_MAX_AGE,
    gcTime: STORAGE_MAX_AGE * 7,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

export const isReferenceCatalog = resource => resources.has(resource)