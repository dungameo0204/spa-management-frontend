import { AlertCircle, CheckCircle2, Clock, Loader2, RotateCcw, X } from 'lucide-react'
import { dismissSkinUpload, retrySkinUpload, useSkinUploadJobs } from '../utils/skinUploadQueue'

export default function SkinUploadToast() {
  const jobs = useSkinUploadJobs()
  if (!jobs.length) return null
  return (
    <aside className="skin-upload-toast-stack" aria-live="polite" aria-label="Trạng thái tải ảnh">
      {jobs.map(job => {
        const who = job.customerName ? ` · ${job.customerName}` : ''
        const label = job.status === 'uploading'
          ? `Đang tải ${job.fileCount} ảnh${who}`
          : job.status === 'queued'
            ? `Đang chờ tải ${job.fileCount} ảnh${who}`
            : job.status === 'done'
              ? `Đã lưu ${job.fileCount} ảnh${who}`
              : `Tải ảnh chưa thành công${who}`
        return (
          <div key={job.id} className={`skin-upload-toast is-${job.status}`} role={job.status === 'error' ? 'alert' : 'status'}>
            <span className="skin-upload-toast-icon" aria-hidden="true">
              {job.status === 'uploading' && <Loader2 size={18} className="is-spinning" />}
              {job.status === 'queued' && <Clock size={18} />}
              {job.status === 'done' && <CheckCircle2 size={18} />}
              {job.status === 'error' && <AlertCircle size={18} />}
            </span>
            <div className="skin-upload-toast-body">
              <strong>{label}</strong>
              {(job.status === 'uploading' || job.status === 'queued') && (
                <small>Có thể đóng bảng khách hàng hoặc chuyển mục; giữ trang ứng dụng mở.</small>
              )}
              {job.status === 'error' && <small>{job.error}</small>}
            </div>
            <div className="skin-upload-toast-actions">
              {job.status === 'error' && (
                <button type="button" className="skin-upload-toast-retry" onClick={() => retrySkinUpload(job.id)}>
                  <RotateCcw size={14} /> Thử lại
                </button>
              )}
              {job.status !== 'uploading' && job.status !== 'queued' && (
                <button type="button" className="skin-upload-toast-close" aria-label="Đóng thông báo tải ảnh" onClick={() => dismissSkinUpload(job.id)}>
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        )
      })}
    </aside>
  )
}
