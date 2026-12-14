const MAX_EDGE = 1600
const SKIP_UNDER_BYTES = 250 * 1024
const WEBP_QUALITY = 0.82
const JPEG_QUALITY = 0.84

const toBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality))

let webpSupported = null
function supportsWebp() {
  if (webpSupported !== null) return webpSupported
  try {
    const c = document.createElement('canvas')
    c.width = 1
    c.height = 1
    webpSupported = c.toDataURL('image/webp').startsWith('data:image/webp')
  } catch {
    webpSupported = false
  }
  return webpSupported
}

const replaceExtension = (name, ext) => {
  const base = String(name || 'photo').replace(/\.[^.]+$/, '')
  return `${base || 'photo'}.${ext}`
}

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return { width: bitmap.width, height: bitmap.height, draw: ctx => ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height), release: () => bitmap.close() }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('decode failed'))
      el.src = url
    })
    return { width: img.naturalWidth, height: img.naturalHeight, draw: ctx => ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height), release: () => URL.revokeObjectURL(url) }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

/**
 * Compresses large raster photos client-side (max 1600px, WebP/JPEG) to cut upload time
 * by 10-20x over mobile/Cloudflare Tunnel. Falls back to the original file safely on any
 * unsupported format (e.g. HEIC on desktop Chrome) or if the compressed output is not smaller.
 */
export async function compressImage(file) {
  if (!file || typeof document === 'undefined') return file
  const mime = String(file.type || '').toLowerCase()
  if (mime === 'image/gif' || file.size <= SKIP_UNDER_BYTES) return file

  let decoded
  try {
    decoded = await decodeImage(file)
    const { width, height } = decoded
    if (!width || !height) return file
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    decoded.draw(ctx)

    const useWebp = supportsWebp()
    const mime = useWebp ? 'image/webp' : 'image/jpeg'
    const ext = useWebp ? 'webp' : 'jpg'
    const blob = await toBlob(canvas, mime, useWebp ? WEBP_QUALITY : JPEG_QUALITY)
    if (!blob || blob.size === 0 || blob.size >= file.size) return file
    return new File([blob], replaceExtension(file.name, ext), { type: blob.type, lastModified: file.lastModified })
  } catch {
    return file
  } finally {
    decoded?.release()
  }
}
