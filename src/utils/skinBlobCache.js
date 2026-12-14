const MAX_ENTRIES = 60
const MAX_BYTES = 30 * 1024 * 1024
const cache = new Map()
let activeTenant = null
let totalBytes = 0

const keyOf = (tenantId, customerId, sessionId, imageId) => `${tenantId}:${customerId}:${sessionId}:${imageId}`

export function clearSkinBlobCache() {
  cache.clear()
  totalBytes = 0
}

function ensureTenant(tenantId) {
  if (tenantId == null) return false
  if (activeTenant !== null && activeTenant !== tenantId) clearSkinBlobCache()
  activeTenant = tenantId
  return true
}

export function getCachedSkinBlob(tenantId, customerId, sessionId, imageId) {
  if (!ensureTenant(tenantId) || customerId == null || sessionId == null || imageId == null) return null
  return cache.get(keyOf(tenantId, customerId, sessionId, imageId))?.blob || null
}

export function setCachedSkinBlob(tenantId, customerId, sessionId, imageId, blob) {
  if (!ensureTenant(tenantId) || customerId == null || sessionId == null || imageId == null || !blob) return
  const size = Number(blob.size) || 0
  if (size > MAX_BYTES) return
  const key = keyOf(tenantId, customerId, sessionId, imageId)
  const existing = cache.get(key)
  if (existing) {
    totalBytes -= existing.size
    cache.delete(key)
  }
  cache.set(key, { blob, size })
  totalBytes += size
  while (cache.size > MAX_ENTRIES || totalBytes > MAX_BYTES) {
    const oldestKey = cache.keys().next().value
    if (oldestKey === undefined) break
    const oldest = cache.get(oldestKey)
    totalBytes -= oldest?.size || 0
    cache.delete(oldestKey)
  }
}

export function removeCachedSkinBlob(tenantId, customerId, sessionId, imageId) {
  if (!ensureTenant(tenantId) || customerId == null || sessionId == null) return
  if (imageId != null) {
    const key = keyOf(tenantId, customerId, sessionId, imageId)
    const entry = cache.get(key)
    if (entry) {
      totalBytes -= entry.size
      cache.delete(key)
    }
    return
  }
  const prefix = `${tenantId}:${customerId}:${sessionId}:`
  for (const [key, entry] of cache.entries()) {
    if (key.startsWith(prefix)) {
      totalBytes -= entry.size
      cache.delete(key)
    }
  }
}
