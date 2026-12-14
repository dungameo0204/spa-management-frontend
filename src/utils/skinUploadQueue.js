import { useSyncExternalStore } from 'react'
import { appendSkinImages, saveSkinSession } from '../api/resources'
import { compressImage } from './compressImage'
import { setCachedSkinBlob } from './skinBlobCache'

const AUTO_DISMISS_MS = 4500

let generation = 0
let nextId = 1
let jobs = []
let activeJobId = null
const pendingQueue = []
const jobMeta = new Map()
const timers = new Map()
const listeners = new Set()
let unloadBound = false

function handleBeforeUnload(event) {
  if (jobs.some(job => job.status === 'uploading' || job.status === 'queued')) {
    event.preventDefault()
    event.returnValue = ''
  }
}

function syncUnloadGuard() {
  if (typeof window === 'undefined') return
  const hasActive = jobs.some(job => job.status === 'uploading' || job.status === 'queued')
  if (hasActive && !unloadBound) {
    window.addEventListener('beforeunload', handleBeforeUnload)
    unloadBound = true
  } else if (!hasActive && unloadBound) {
    window.removeEventListener('beforeunload', handleBeforeUnload)
    unloadBound = false
  }
}

function emit() {
  jobs = [...jobs]
  syncUnloadGuard()
  listeners.forEach(listener => listener())
}

function updateJob(id, patch) {
  let changed = false
  jobs = jobs.map(job => {
    if (job.id !== id) return job
    changed = true
    return { ...job, ...patch }
  })
  if (changed) emit()
}

function clearTimer(id) {
  const timer = timers.get(id)
  if (timer != null) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

export function subscribeSkinUploads(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSkinUploadJobs() {
  return jobs
}

export function useSkinUploadJobs() {
  return useSyncExternalStore(subscribeSkinUploads, getSkinUploadJobs, getSkinUploadJobs)
}

export function dismissSkinUpload(id) {
  clearTimer(id)
  jobMeta.delete(id)
  const queueIdx = pendingQueue.indexOf(id)
  if (queueIdx !== -1) pendingQueue.splice(queueIdx, 1)
  const next = jobs.filter(job => job.id !== id)
  if (next.length !== jobs.length) {
    jobs = next
    emit()
  }
}

export function clearSkinUploads() {
  generation += 1
  activeJobId = null
  pendingQueue.length = 0
  timers.forEach(timer => clearTimeout(timer))
  timers.clear()
  jobMeta.clear()
  if (jobs.length) {
    jobs = []
    emit()
  } else {
    syncUnloadGuard()
  }
}

function pumpQueue() {
  if (activeJobId !== null) return
  while (pendingQueue.length) {
    const next = pendingQueue.shift()
    const meta = jobMeta.get(next)
    if (meta && meta.generation === generation) {
      activeJobId = next
      void runUpload(next)
      return
    }
  }
}

async function runUpload(id) {
  const meta = jobMeta.get(id)
  if (!meta || meta.generation !== generation) {
    if (activeJobId === id) {
      activeJobId = null
      pumpQueue()
    }
    return
  }

  updateJob(id, { status: 'uploading', error: '' })
  try {
    let prepared = meta.prepared
    if (!prepared) {
      const promises = meta.preparedPromises
      meta.preparedPromises = null
      prepared = promises
        ? await Promise.all(promises)
        : await Promise.all(meta.files.map(file => compressImage(file)))
      meta.prepared = prepared
    }
    if (meta.generation !== generation) return

    const body = new FormData()
    prepared.forEach(file => body.append('images', file))

    let res
    if (meta.mode === 'append') {
      res = await appendSkinImages(meta.customerId, meta.sessionId, body)
    } else {
      body.append('captured_date', meta.date)
      body.append('note', meta.note || '')
      res = await saveSkinSession(meta.customerId, null, body)
    }
    if (meta.generation !== generation) return

    const uploaded = res?.data?.images || []
    const resultSessionId = res?.data?.sessionId ?? meta.sessionId
    uploaded.forEach((img, idx) => {
      if (img?.id != null && prepared[idx]) {
        setCachedSkinBlob(meta.tenantId, meta.customerId, resultSessionId, img.id, prepared[idx])
      }
    })

    const qc = meta.queryClient
    if (qc && resultSessionId && uploaded.length) {
      if (meta.mode === 'append') {
        qc.setQueriesData({ queryKey: ['skin-images', meta.customerId] }, current => {
          if (!current || !Array.isArray(current.data)) return current
          return {
            ...current,
            data: current.data.map(session => session.id === resultSessionId
              ? { ...session, images: [...(session.images || []), ...uploaded] }
              : session),
          }
        })
      } else {
        qc.setQueryData(['skin-images', meta.customerId, 1], current => {
          if (!current || !Array.isArray(current.data)) return current
          const nextSession = {
            id: resultSessionId,
            customer_id: meta.customerId,
            captured_date: meta.date,
            note: meta.note || null,
            images: uploaded,
          }
          return {
            ...current,
            total: (current.total || 0) + 1,
            data: [nextSession, ...current.data.filter(session => session.id !== resultSessionId)],
          }
        })
      }
    }
    if (qc) {
      void qc.invalidateQueries({ queryKey: ['skin-images', meta.customerId] })
    }

    jobMeta.delete(id)
    updateJob(id, { status: 'done', error: '' })
    clearTimer(id)
    timers.set(id, setTimeout(() => dismissSkinUpload(id), AUTO_DISMISS_MS))
  } catch (err) {
    if (meta.generation !== generation) return
    const message = err?.message || 'Không thể tải ảnh lên máy chủ.'
    updateJob(id, {
      status: 'error',
      error: `${message} Nếu mạng vừa bị ngắt, hãy kiểm tra lại album trước khi thử lại.`,
    })
  } finally {
    if (activeJobId === id) {
      activeJobId = null
      pumpQueue()
    }
  }
}

export function enqueueSkinUpload({
  tenantId,
  customerId,
  customerName,
  mode,
  sessionId = null,
  date = '',
  note = '',
  files = [],
  preparedPromises = null,
  queryClient = null,
}) {
  const id = nextId++
  const currentGen = generation
  const job = {
    id,
    tenantId,
    customerId,
    customerName: customerName || '',
    mode,
    sessionId,
    date,
    note,
    fileCount: files.length,
    status: activeJobId === null ? 'uploading' : 'queued',
    error: '',
  }
  jobMeta.set(id, {
    generation: currentGen,
    tenantId,
    customerId,
    mode,
    sessionId,
    date,
    note,
    files: [...files],
    preparedPromises: preparedPromises ? [...preparedPromises] : null,
    prepared: null,
    queryClient,
  })
  jobs = [job, ...jobs]
  pendingQueue.push(id)
  emit()
  pumpQueue()
  return id
}

export function retrySkinUpload(id) {
  const meta = jobMeta.get(id)
  if (!meta || meta.generation !== generation) return
  if (activeJobId === id || pendingQueue.includes(id)) return
  updateJob(id, { status: activeJobId === null ? 'uploading' : 'queued', error: '' })
  pendingQueue.push(id)
  pumpQueue()
}
