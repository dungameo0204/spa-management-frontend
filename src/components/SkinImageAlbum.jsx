import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteSkinImage, deleteSkinSession, getSkinImage, listSkinSessions, saveSkinSession } from '../api/resources'
import { dateOnly, formatSpaDate, today } from '../utils/format'
import { validateCustomerBirthDate } from '../utils/validation'
import ConfirmDialog from './ConfirmDialog'
import { ImagePlus, Loader2, Pencil, Trash2, UploadCloud, X } from 'lucide-react'
import SkinImageViewer from './SkinImageViewer'
import useDraftGuard from './useDraftGuard'
import DateInput from './DateInput'
import { compressImage } from '../utils/compressImage'
import { getCachedSkinBlob, removeCachedSkinBlob, setCachedSkinBlob } from '../utils/skinBlobCache'
import { enqueueSkinUpload, useSkinUploadJobs } from '../utils/skinUploadQueue'
import { useAuth } from '../auth/AuthProvider'

const IMAGE_EXT_RE = /\.(jpe?g|jfif|png|webp|gif|bmp|heic|heif|avif|tiff?|ico)$/i
const isAcceptedImage = file => {
  if (!file || file.size === 0 || file.size > 10485760) return false
  const type = String(file.type || '').toLowerCase()
  if (type === 'image/svg+xml') return false
  if (type.startsWith('image/')) return true
  return (!type || type === 'application/octet-stream') && IMAGE_EXT_RE.test(file.name || '')
}

function UploadZone({ onFiles, disabled }) {
  const [dragging, setDragging] = useState(false)
  return <label className={`skin-dropzone ${dragging ? 'is-dragging' : ''}`} onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }} onDrop={event => { event.preventDefault(); setDragging(false); if (!disabled) onFiles(Array.from(event.dataTransfer.files)) }}>
    <input aria-label="Chọn ảnh" type="file" multiple accept="image/*" disabled={disabled} onChange={event => { onFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
    <UploadCloud size={23} /><span><strong>Chọn ảnh hoặc kéo thả vào đây</strong><small>Hỗ trợ mọi định dạng ảnh (JPG, PNG, WebP, HEIC…) · tối đa 10 MB/ảnh · 10 ảnh/lượt lưu</small></span><span className="skin-pick-label">Chọn ảnh</span>
  </label>
}

function ImagePreview({ tenantId, file, customerId, sessionId, image, onOpen }) {
  const [source, setSource] = useState(''), [error, setError] = useState(''), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true, url
    const controller = new AbortController()
    setSource(''); setError('')
    const load = async () => {
      try {
        const cached = file || getCachedSkinBlob(tenantId, customerId, sessionId, image?.id)
        const blob = cached || await getSkinImage(customerId, sessionId, image.id, controller.signal)
        if (!alive) return
        if (!cached && image?.id) setCachedSkinBlob(tenantId, customerId, sessionId, image.id, blob)
        url = URL.createObjectURL(blob); setSource(url)
      } catch (err) { if (alive && err.name !== 'AbortError') setError(err.message) }
    }
    load()
    return () => { alive = false; controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [tenantId, file, customerId, sessionId, image?.id, attempt])
  const name = file?.name || image?.original_filename || 'Ảnh da'
  if (error) return <button type="button" className="skin-image-error" onClick={() => setAttempt(value => value + 1)} title={error}>Không tải được ảnh · Thử lại</button>
  return <button type="button" className="skin-thumbnail" disabled={!source} onClick={() => onOpen({ source, name })} aria-label={`Xem ảnh ${name}`}>{source ? <img src={source} alt={name} loading="lazy" decoding="async" onError={() => setError('Ảnh hỏng hoặc không đọc được')} /> : <span>Đang tải ảnh…</span>}</button>
}

export default function SkinImageAlbum({ customerId, customerName = '' }) {
  const { user } = useAuth()
  const tenantId = user?.tenant_id ?? user?.id ?? 'default'
  const uploadJobs = useSkinUploadJobs()
  const activeUploads = uploadJobs.filter(job => Number(job.customerId) === Number(customerId) && (job.status === 'uploading' || job.status === 'queued'))
  const qc = useQueryClient(), [page, setPage] = useState(1), [editor, setEditor] = useState(null), [files, setFiles] = useState([]), [warning, setWarning] = useState(''), [notice, setNotice] = useState(''), [removal, setRemoval] = useState(null), [viewer, setViewer] = useState(null)
  const lock = useRef(false)
  const albumRef = useRef(null)
  const precompressedRef = useRef(new WeakMap())
  const queueRef = useRef({ active: 0, pending: [] })
  const runQueued = task => new Promise((resolve, reject) => {
    const start = () => {
      queueRef.current.active++
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        queueRef.current.active--
        const next = queueRef.current.pending.shift()
        if (next) next()
      })
    }
    if (queueRef.current.active < 2) start()
    else queueRef.current.pending.push(start)
  })
  const getPrepared = file => {
    let promise = precompressedRef.current.get(file)
    if (!promise) {
      promise = runQueued(() => compressImage(file))
      precompressedRef.current.set(file, promise)
    }
    return promise
  }
  const query = useQuery({ queryKey: ['skin-images', customerId, page], queryFn: () => listSkinSessions(customerId, page), retry: false })
  const mutation = useMutation({
    mutationFn: async action => {
      if (action.type === 'delete') {
        const res = action.imageId == null ? await deleteSkinSession(customerId, action.sessionId) : await deleteSkinImage(customerId, action.sessionId, action.imageId)
        return { kind: 'delete', action, res }
      }
      if (editor.mode === 'edit') {
        const res = await saveSkinSession(customerId, editor.id, { captured_date: editor.date, note: editor.note.trim() || null })
        return { kind: 'edit', res }
      }
      return null
    },
    onSuccess: outcome => {
      if (outcome?.kind === 'delete') {
        removeCachedSkinBlob(tenantId, customerId, outcome.action.sessionId, outcome.action.imageId)
      }
      setEditor(null); setFiles([]); setRemoval(null); setViewer(null); setWarning(''); setNotice('Đã lưu thay đổi album ảnh.')
      void qc.invalidateQueries({ queryKey: ['skin-images', customerId] })
    },
    onError: error => { setWarning(`${error.message} Nếu kết nối bị ngắt, hãy tải lại album để kiểm tra trước khi gửi lại.`) },
    onSettled: () => { lock.current = false },
  })
  const run = action => { if (lock.current) return; lock.current = true; setWarning(''); setNotice(''); mutation.mutate(action) }
  const dirty = Boolean(editor && (files.length || editor.date !== editor.initialDate || editor.note !== editor.initialNote))
  const guard = useDraftGuard(albumRef, dirty, mutation.isPending)
  useEffect(() => {
    if (query.isSuccess && page > 1 && !query.data.data.length) setPage(current => Math.max(1, Math.min(current - 1, query.data.totalPages || 1)))
  }, [query.isSuccess, query.data, page])
  const openEditor = (mode, session) => { const date = dateOnly(session?.captured_date) || today(), note = session?.note || ''; setEditor({ mode, id: session?.id, date, note, initialDate: date, initialNote: note }); setFiles([]); setWarning(''); setNotice('') }
  const selectFiles = selected => {
    if (!selected.length) return
    if (selected.some(file => !isAcceptedImage(file))) return setWarning('Chọn 1–10 ảnh hợp lệ (không hỗ trợ SVG); mỗi ảnh không quá 10 MB và không rỗng.')
    const combined = [...files]
    const added = []
    selected.forEach(file => {
      if (!combined.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
        combined.push(file)
        added.push(file)
      }
    })
    if (combined.length > 10) return setWarning('Mỗi lượt lưu tối đa 10 ảnh mới. Các ảnh đã chọn vẫn được giữ lại; hãy lưu trước rồi thêm tiếp.')
    added.forEach(file => { void getPrepared(file) })
    setFiles(combined); setWarning('')
  }
  const submit = event => {
    event.preventDefault()
    if (editor.mode !== 'append' && (!editor.date || validateCustomerBirthDate(editor.date, today()))) return setWarning('Ngày chụp phải hợp lệ và không ở tương lai.')
    if (new TextEncoder().encode(editor.note.trim()).length > 65535) return setWarning('Ghi chú tối đa 65535 byte UTF-8.')
    if (editor.mode !== 'edit' && !files.length) return setWarning('Vui lòng chọn ít nhất một ảnh.')
    if (editor.mode === 'edit') {
      run({ type: 'save' })
      return
    }
    enqueueSkinUpload({
      tenantId,
      customerId,
      customerName,
      mode: editor.mode,
      sessionId: editor.id,
      date: editor.date,
      note: editor.note.trim(),
      files,
      preparedPromises: files.map(getPrepared),
      queryClient: qc,
    })
    setEditor(null); setFiles([]); setViewer(null); setWarning(''); setNotice('')
  }
  const cancelEditor = () => guard.request(() => { setEditor(null); setFiles([]); setWarning(''); setViewer(null) })
  const openPending = index => {
    const session = editor?.mode === 'append' ? query.data?.data.find(item => item.id === editor.id) : null
    const existing = session?.images || []
    setViewer({ sessionId: session?.id, images: [...existing, ...files.map(file => ({ file }))], index: existing.length + index })
  }
  const pendingImages = files.map((file, index) => <div className="skin-image-card is-pending" key={`${file.name}-${file.size}-${file.lastModified}`}><ImagePreview tenantId={tenantId} file={file} onOpen={() => openPending(index)} /><span className="skin-pending-badge">Chưa lưu</span><button type="button" className="skin-remove-pending" disabled={mutation.isPending} aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => { setViewer(null); setFiles(current => current.filter((_, position) => position !== index)) }}><X size={15} /></button><small className="skin-image-name" title={file.name}>{file.name}</small></div>)
  const editorTitle = editor?.mode === 'edit' ? 'Chỉnh sửa lần chụp' : editor?.mode === 'append' ? 'Thêm ảnh vào lần chụp' : 'Thêm lần chụp mới'
  const editorForm = (inline = false) => <form className={`skin-editor ${inline ? 'is-inline' : ''}`} onSubmit={submit}><fieldset disabled={mutation.isPending}>
    <div className="skin-editor-head"><h4>{editorTitle}</h4></div>
    {warning && <p role="alert" className="form-alert">{warning}</p>}
    {editor.mode !== 'append' && <div className="skin-metadata"><label className="field">Ngày chụp<DateInput aria-label="Ngày chụp" required min="1000-01-01" max={today()} value={editor.date} onChange={date => setEditor({ ...editor, date })} /></label><label className="field">Ghi chú lần chụp<textarea rows={2} placeholder="Trước / sau điều trị, tình trạng da…" value={editor.note} onChange={event => setEditor({ ...editor, note: event.target.value })} /></label></div>}
    {editor.mode !== 'edit' && <><UploadZone onFiles={selectFiles} disabled={mutation.isPending} />{!inline && files.length > 0 && <div className="skin-image-grid">{pendingImages}</div>}<p className="skin-upload-count" role="status">{files.length ? `${files.length}/10 ảnh mới đang chờ lưu · Chọn tiếp để thêm ảnh` : 'Chọn nhiều lần vẫn giữ các ảnh đã chọn.'}</p></>}
    <div className="skin-actions skin-editor-actions"><button type="button" className="btn secondary" onClick={cancelEditor}>Hủy</button><button type="submit" className="btn primary" disabled={!navigator.onLine || (editor.mode !== 'edit' && !files.length)}>{mutation.isPending ? 'Đang lưu…' : editor.mode === 'edit' ? 'Lưu thay đổi' : 'Lưu album'}</button></div>
  </fieldset></form>
  return <section ref={albumRef} className="skin-album customer-panel" aria-label="Album ảnh da">
    <div className="customer-panel-heading"><div><h3>Album ảnh da</h3><p className="skin-album-caption">Theo dõi thay đổi qua từng lần chụp</p></div><button type="button" className="btn secondary" disabled={mutation.isPending || Boolean(editor)} onClick={() => openEditor('create')}><ImagePlus size={16} />Thêm lần chụp</button></div>
    {notice && <p role="status" className="success-alert">{notice}</p>}{warning && !editor && !removal && <p role="alert" className="form-alert">{warning}</p>}
    {activeUploads.map(job => <div key={job.id} className="skin-uploading-banner" role="status"><Loader2 size={16} className="is-spinning" aria-hidden="true" /><span>{job.status === 'queued' ? `Đang chờ tải ${job.fileCount} ảnh…` : `Đang tải ${job.fileCount} ảnh lên máy chủ…`} Bạn có thể đóng bảng khách hàng hoặc chuyển mục; vui lòng giữ trang ứng dụng mở.</span></div>)}
    {editor?.mode === 'create' && editorForm()}
    {query.isPending && <p role="status">Đang tải album…</p>}{query.isError && <div className="form-alert" role="alert">Không tải được album: {query.error.message}<button type="button" className="text-action" onClick={() => query.refetch()}>Tải lại album</button></div>}
    {query.isSuccess && !query.data.data.length && <p className="small-muted">Chưa có lần chụp nào.</p>}
    {query.data?.data.map(session => <article className="skin-session" key={session.id}>
      <div className="skin-session-heading">
        <h4>{formatSpaDate(session.captured_date)} <small>· {session.images?.length || 0} ảnh</small></h4>
        <div className="skin-session-actions">
          <button type="button" className="skin-session-btn" disabled={mutation.isPending || Boolean(editor)} onClick={() => openEditor('append', session)}><ImagePlus size={14} aria-hidden="true" /><span>Thêm ảnh</span></button>
          <button type="button" className="skin-session-btn" title="Sửa lần chụp" aria-label={`Sửa lần chụp ${formatSpaDate(session.captured_date)}`} disabled={mutation.isPending || Boolean(editor)} onClick={() => openEditor('edit', session)}><Pencil size={14} aria-hidden="true" /></button>
          <button type="button" className="skin-session-btn is-danger" title="Xóa lần chụp" aria-label={`Xóa lần chụp ${formatSpaDate(session.captured_date)}`} disabled={mutation.isPending || Boolean(editor)} onClick={() => { setWarning(''); setRemoval({ type: 'delete', sessionId: session.id }) }}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </div>
      {session.note && <p className="skin-note">{session.note}</p>}
      <div className="skin-image-grid">
        {session.images?.map(image => <div className="skin-image-card" key={image.id}>
          <ImagePreview tenantId={tenantId} customerId={customerId} sessionId={session.id} image={image} onOpen={() => setViewer({ sessionId: session.id, images: [...session.images, ...(editor?.mode === 'append' && editor.id === session.id ? files.map(file => ({ file })) : [])], index: session.images.indexOf(image) })} />
          <button type="button" className="skin-delete-image-icon" disabled={mutation.isPending || Boolean(editor)} onClick={() => { setWarning(''); setRemoval({ type: 'delete', sessionId: session.id, imageId: image.id }) }} title={`Xóa ảnh ${image.original_filename || ''}`} aria-label={`Xóa ảnh ${image.original_filename}`}><Trash2 size={14} aria-hidden="true" /></button>
        </div>)}
        {editor?.mode === 'append' && editor.id === session.id && pendingImages}
      </div>
      {editor?.id === session.id && editorForm(true)}
    </article>)}
    {(page > 1 || query.data?.totalPages > 1) && <nav className="skin-actions" aria-label="Phân trang album"><button type="button" className="btn secondary" disabled={page === 1 || query.isFetching || mutation.isPending || Boolean(editor)} onClick={() => setPage(page - 1)}>Trước</button><span>Trang {page} / {query.data?.totalPages || page}</span><button type="button" className="btn secondary" disabled={!query.data || page >= query.data.totalPages || query.isFetching || mutation.isPending || Boolean(editor)} onClick={() => setPage(page + 1)}>Sau</button></nav>}
    {removal && <ConfirmDialog title={removal.imageId == null ? 'Xóa lần chụp và toàn bộ ảnh?' : 'Xóa ảnh này?'} message={warning || 'Ảnh sẽ không còn hiển thị trong hồ sơ. Thao tác này chưa hỗ trợ khôi phục.'} pending={mutation.isPending} onCancel={() => { if (!mutation.isPending) setRemoval(null) }} onConfirm={() => run(removal)} />}
    {guard.discard && <ConfirmDialog title="Bỏ thay đổi chưa lưu?" message="Ảnh đã chọn và nội dung đang nhập sẽ bị bỏ. Chọn Giữ lại để tiếp tục chỉnh sửa." onCancel={guard.keep} onConfirm={guard.confirm} />}
    {viewer && <SkinImageViewer customerId={customerId} selection={viewer} onClose={() => setViewer(null)} />}
  </section>
}