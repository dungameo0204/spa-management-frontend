import { useState } from 'react'
import { Download } from 'lucide-react'

export default function ExportTableButton({ options, filename, disabled, label = 'Xuất Excel' }) {
  const [exporting, setExporting] = useState(false), [error, setError] = useState('')
  async function download() {
    setExporting(true)
    setError('')
    try {
      const { exportTable } = await import('../utils/exportTable')
      const resolvedOptions = typeof options === 'function' ? await options() : options
      if (!resolvedOptions.rows.length) throw new Error('Không có dữ liệu phù hợp để xuất.')
      await exportTable(resolvedOptions, filename)
    } catch (err) { setError(`Không thể xuất Excel: ${err.message}`) }
    finally { setExporting(false) }
  }
  return <div className="export-btn-wrap"><button type="button" className="btn secondary export-btn" disabled={disabled || exporting} onClick={download}><Download size={15} aria-hidden="true" /><span>{exporting ? 'Đang xuất...' : label}</span></button>{error && <p className="form-alert" role="alert">{error}</p>}</div>
}