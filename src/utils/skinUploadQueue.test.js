import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { clearSkinBlobCache, getCachedSkinBlob } from './skinBlobCache'

vi.mock('../api/resources', () => ({
  saveSkinSession: vi.fn(),
  appendSkinImages: vi.fn(),
}))

vi.mock('./compressImage', () => ({
  compressImage: vi.fn(async file => file),
}))

import { appendSkinImages, saveSkinSession } from '../api/resources'
import { clearSkinUploads, dismissSkinUpload, enqueueSkinUpload, getSkinUploadJobs, retrySkinUpload } from './skinUploadQueue'

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

describe('skinUploadQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearSkinUploads()
    clearSkinBlobCache()
  })

  afterEach(() => {
    clearSkinUploads()
    clearSkinBlobCache()
  })

  it('uploads in background, warms blob cache, and updates React Query cache', async () => {
    const file = new File(['abc'], 'a.webp', { type: 'image/webp' })
    saveSkinSession.mockResolvedValueOnce({
      data: { sessionId: 99, images: [{ id: 501, original_filename: 'a.webp' }] },
    })
    const qc = new QueryClient()
    qc.setQueryData(['skin-images', 10, 1], { total: 0, totalPages: 1, data: [] })

    enqueueSkinUpload({
      tenantId: 1,
      customerId: 10,
      customerName: 'Nguyễn Thị Hải',
      mode: 'create',
      date: '2026-12-14',
      note: 'Trước điều trị',
      files: [file],
      preparedPromises: [Promise.resolve(file)],
      queryClient: qc,
    })

    expect(getSkinUploadJobs()).toHaveLength(1)
    expect(getSkinUploadJobs()[0].status).toBe('uploading')

    await flush()

    expect(getSkinUploadJobs()[0].status).toBe('done')
    expect(getCachedSkinBlob(1, 10, 99, 501)).toBe(file)
    const cached = qc.getQueryData(['skin-images', 10, 1])
    expect(cached.data[0].id).toBe(99)
    expect(cached.data[0].images[0].id).toBe(501)
  })

  it('records error on failure and supports retry without losing prepared files', async () => {
    const file = new File(['xyz'], 'b.webp', { type: 'image/webp' })
    appendSkinImages
      .mockRejectedValueOnce(new Error('Mất kết nối mạng'))
      .mockResolvedValueOnce({ data: { sessionId: 42, images: [{ id: 601, original_filename: 'b.webp' }] } })

    const qc = new QueryClient()
    const id = enqueueSkinUpload({
      tenantId: 1,
      customerId: 10,
      customerName: 'Nguyễn Thị Hải',
      mode: 'append',
      sessionId: 42,
      files: [file],
      preparedPromises: [Promise.resolve(file)],
      queryClient: qc,
    })

    await flush()
    expect(getSkinUploadJobs()[0].status).toBe('error')
    expect(getSkinUploadJobs()[0].error).toContain('Mất kết nối mạng')

    retrySkinUpload(id)
    await flush()

    expect(getSkinUploadJobs()[0].status).toBe('done')
    expect(appendSkinImages).toHaveBeenCalledTimes(2)

    dismissSkinUpload(id)
    expect(getSkinUploadJobs()).toHaveLength(0)
  })

  it('ignores in-flight upload results after clearSkinUploads (logout/tenant switch)', async () => {
    let resolveUpload
    saveSkinSession.mockImplementationOnce(() => new Promise(resolve => { resolveUpload = resolve }))
    const file = new File(['secret'], 'c.webp', { type: 'image/webp' })
    const qc = new QueryClient()

    enqueueSkinUpload({
      tenantId: 1,
      customerId: 10,
      customerName: 'Khách cũ',
      mode: 'create',
      date: '2026-12-14',
      note: '',
      files: [file],
      preparedPromises: [Promise.resolve(file)],
      queryClient: qc,
    })

    await flush()
    clearSkinUploads()
    resolveUpload({ data: { sessionId: 77, images: [{ id: 701, original_filename: 'c.webp' }] } })
    await flush()

    expect(getSkinUploadJobs()).toHaveLength(0)
    expect(getCachedSkinBlob(1, 10, 77, 701)).toBeNull()
  })

  it('recovers on retry even if initial pre-compression promise rejected', async () => {
    const file = new File(['img'], 'd.webp', { type: 'image/webp' })
    saveSkinSession.mockResolvedValueOnce({
      data: { sessionId: 88, images: [{ id: 801, original_filename: 'd.webp' }] },
    })
    const qc = new QueryClient()
    const id = enqueueSkinUpload({
      tenantId: 1,
      customerId: 10,
      customerName: 'Khách test',
      mode: 'create',
      date: '2026-12-14',
      note: '',
      files: [file],
      preparedPromises: [Promise.reject(new Error('Lỗi nén tạm thời'))],
      queryClient: qc,
    })

    await flush()
    expect(getSkinUploadJobs()[0].status).toBe('error')

    retrySkinUpload(id)
    await flush()
    expect(getSkinUploadJobs()[0].status).toBe('done')
    expect(saveSkinSession).toHaveBeenCalledTimes(1)
  })
})
