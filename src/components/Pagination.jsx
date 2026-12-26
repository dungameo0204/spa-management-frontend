import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export function getPageSlots(current, total) {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  if (current <= 3) {
    return [1, 2, 3, 'ellipsis-end', total]
  }
  if (current >= total - 2) {
    return [1, 'ellipsis-start', total - 2, total - 1, total]
  }
  return [1, 'ellipsis-start', current - 1, current, current + 1, 'ellipsis-end', total]
}

export default function Pagination({ page = 1, totalPages = 1, onPage, onChange }) {
  const [jumpOpen, setJumpOpen] = useState(false)
  const [jumpInput, setJumpInput] = useState('')
  const goTo = onPage || onChange
  const safeTotal = Math.max(1, Number(totalPages) || 1)
  const safePage = Math.max(1, Math.min(Number(page) || 1, safeTotal))

  useEffect(() => {
    if (!jumpOpen) return undefined
    const onKeyDown = (e) => { if (e.key === 'Escape') setJumpOpen(false) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [jumpOpen])

  if (safeTotal <= 1 && safePage <= 1) return null

  const slots = getPageSlots(safePage, safeTotal)

  return (
    <>
      <nav className="pagination" aria-label="Phân trang">
        <button
          type="button"
          className="pg-nav-btn"
          aria-label="Trang trước"
          title="Trang trước"
          disabled={safePage <= 1}
          onClick={() => goTo?.(safePage - 1)}
        >
          <ChevronLeft size={16} />
        </button>

        {slots.map((slot) =>
          typeof slot === 'string' ? (
            <button
              key={slot}
              type="button"
              className="pg-ellipsis-btn"
              aria-label="Chuyển nhanh đến trang"
              title="Bấm để nhập số trang"
              onClick={() => { setJumpInput(''); setJumpOpen(true) }}
            >
              ···
            </button>
          ) : (
            <button
              key={slot}
              type="button"
              className={`pg-num-btn${slot === safePage ? ' is-active' : ''}`}
              aria-label={`Trang ${slot}`}
              aria-current={slot === safePage ? 'page' : undefined}
              onClick={() => { if (slot !== safePage) goTo?.(slot) }}
            >
              {slot}
            </button>
          )
        )}

        <button
          type="button"
          className="pg-nav-btn"
          aria-label="Trang sau"
          title="Trang sau"
          disabled={safePage >= safeTotal}
          onClick={() => goTo?.(safePage + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </nav>

      {jumpOpen && createPortal(
        <div className="pg-jump-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setJumpOpen(false) }}>
          <section className="pg-jump-dialog" role="dialog" aria-modal="true" aria-label="Đi tới trang">
            <header className="pg-jump-head">
              <strong>Đi tới trang</strong>
              <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => setJumpOpen(false)}>
                <X size={17} />
              </button>
            </header>
            <form
              className="pg-jump-form"
              onSubmit={e => {
                e.preventDefault()
                const target = Math.max(1, Math.min(safeTotal, Number(jumpInput) || 1))
                goTo?.(target)
                setJumpOpen(false)
              }}
            >
              <input
                type="number"
                min="1"
                max={safeTotal}
                inputMode="numeric"
                value={jumpInput}
                onChange={e => setJumpInput(e.target.value)}
                placeholder={`1 – ${safeTotal}`}
                aria-label="Nhập số trang"
              />
              <button type="submit" className="btn primary">Đi</button>
            </form>
          </section>
        </div>,
        document.body
      )}
    </>
  )
}
