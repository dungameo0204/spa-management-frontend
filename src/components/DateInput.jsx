import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import './DateInput.css'

const pad = value => String(value).padStart(2, '0')
const isoPattern = /^(\d{4})-(\d{2})-(\d{2})$/

function validIso(value) {
  const match = String(value || '').match(isoPattern)
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return year >= 1000 && year <= 9999 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function dateInputDisplay(value, birthDate = false) {
  const match = String(value || '').match(isoPattern)
  if (!match) return ''
  const [, year, month, day] = match
  if (birthDate && month === '01' && day === '01') return year
  if (birthDate && day === '01') return `${month}/${year}`
  return `${day}/${month}/${year}`
}

export function dateInputValue(text, birthDate = false) {
  const raw = String(text || '').trim()
  if (!raw) return ''
  if (isoPattern.test(raw)) return validIso(raw) ? raw : null
  if (birthDate && /^\d{4}$/.test(raw)) return validIso(`${raw}-01-01`) ? `${raw}-01-01` : null
  if (birthDate && /^(0?[1-9]|1[0-2])\/(\d{4})$/.test(raw)) {
    const [, m, y] = raw.match(/^(\d{1,2})\/(\d{4})$/)
    const iso = `${y}-${pad(m)}-01`
    return validIso(iso) ? iso : null
  }
  const full = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (full) {
    const iso = `${full[3]}-${pad(full[2])}-${pad(full[1])}`
    return validIso(iso) ? iso : null
  }
  const compact = raw.replace(/\D/g, '')
  if (compact.length === 8) {
    const iso = `${compact.slice(4, 8)}-${compact.slice(2, 4)}-${compact.slice(0, 2)}`
    return validIso(iso) ? iso : null
  }
  return null
}

function formatTypedDate(raw, prevText, birthDate) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  if (isoPattern.test(trimmed) && validIso(trimmed)) return dateInputDisplay(trimmed, birthDate)

  // Keep only digits and slashes so user can type naturally on any keyboard / IME.
  const cleaned = raw.replace(/[^\d/]/g, '').replace(/\/{2,}/g, '/')
  const deleting = raw.length < prevText.length

  // If user is typing slashes explicitly (e.g. "5/9/2026" or "08/1995"), don't fight them.
  if (cleaned.includes('/')) {
    const parts = cleaned.split('/').slice(0, 3)
    if (parts.length === 2) {
      const [a, b] = parts
      if (birthDate && b.length <= 4) return `${a.slice(0, 2)}/${b.slice(0, 4)}`
      if (!deleting && b.length > 2) return `${a.slice(0, 2)}/${b.slice(0, 2)}/${b.slice(2, 6)}`
      return `${a.slice(0, 2)}/${b.slice(0, 2)}`
    }
    if (parts.length === 3) {
      return `${parts[0].slice(0, 2)}/${parts[1].slice(0, 2)}/${parts[2].slice(0, 4)}`
    }
    return cleaned.slice(0, 10)
  }

  // Pure digits: auto-insert "/" only when not deleting, and keep 4-digit year intact for birthDate.
  const digits = cleaned.slice(0, 8)
  if (birthDate && digits.length <= 4) return digits
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`
}

function monthStart(date) { return new Date(date.getFullYear(), date.getMonth(), 1) }
function monthLabel(date) { return new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' }).format(date) }
function localIsoDate(date = new Date()) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` }

export default function DateInput({ value, onChange, birthDate = false, min, max, required = false, disabled = false, 'aria-label': ariaLabel, className = '', id, ...props }) {
  const generatedId = useId(), inputId = id || generatedId
  const [text, setText] = useState(() => dateInputDisplay(value, birthDate))
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => value && validIso(value) ? new Date(`${value}T12:00:00`) : new Date())
  const [popupPosition, setPopupPosition] = useState({ top: 0, left: 0 })
  const wrapper = useRef(null), input = useRef(null), calendar = useRef(null), focused = useRef(false), composing = useRef(false)
  const todayIso = localIsoDate()
  const parsedIso = dateInputValue(text, birthDate)
  const withinLimits = next => (!min || next >= min) && (!max || next <= max)

  function positionPopup() {
    const rect = wrapper.current?.getBoundingClientRect()
    if (rect) setPopupPosition({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.right - 250, window.innerWidth - 258)) })
  }

  useEffect(() => {
    if (!focused.current) setText(dateInputDisplay(value, birthDate))
    if (value && validIso(value)) setMonth(new Date(`${value}T12:00:00`))
  }, [value, birthDate])

  useEffect(() => {
    const close = event => { if (!wrapper.current?.contains(event.target) && !calendar.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  useEffect(() => {
    if (!open) return
    positionPopup()
    window.addEventListener('resize', positionPopup)
    window.addEventListener('scroll', positionPopup, true)
    return () => { window.removeEventListener('resize', positionPopup); window.removeEventListener('scroll', positionPopup, true) }
  }, [open])

  const hasInput = text.trim().length > 0
  useEffect(() => {
    input.current?.setCustomValidity(
      (required || hasInput) && (!parsedIso || (min && parsedIso < min) || (max && parsedIso > max))
        ? 'Vui lòng nhập ngày hợp lệ.'
        : ''
    )
  }, [parsedIso, min, max, required, hasInput])

  const days = useMemo(() => {
    const first = monthStart(month), offset = (first.getDay() + 6) % 7, count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    return Array.from({ length: offset + count }, (_, index) => index < offset ? null : index - offset + 1)
  }, [month])

  function applyRaw(raw) {
    const nextText = formatTypedDate(raw, text, birthDate)
    setText(nextText)
    if (!nextText.trim()) {
      onChange('')
      return
    }
    const iso = dateInputValue(nextText, birthDate)
    if (iso && withinLimits(iso)) {
      onChange(iso)
      setMonth(new Date(`${iso}T12:00:00`))
    }
  }

  function handleChange(event) {
    if (composing.current || event.nativeEvent?.isComposing) {
      setText(event.target.value)
      return
    }
    applyRaw(event.target.value)
  }

  function handleBlur() {
    focused.current = false
    if (!text.trim()) {
      if (value) onChange('')
      return
    }
    const iso = dateInputValue(text, birthDate)
    if (iso && withinLimits(iso)) {
      setText(dateInputDisplay(iso, birthDate))
      if (iso !== value) onChange(iso)
    }
  }

  function choose(day) {
    const next = `${month.getFullYear()}-${pad(month.getMonth() + 1)}-${pad(day)}`
    if (!withinLimits(next)) return
    setText(dateInputDisplay(next, birthDate))
    onChange(next)
    setOpen(false)
    input.current?.focus()
  }

  const calendarPopup = open && createPortal(
    <div ref={calendar} className="date-input-calendar" style={popupPosition} role="dialog" aria-label={`Lịch ${ariaLabel || ''}`.trim()}>
      <div className="date-input-calendar-head">
        <button type="button" aria-label="Tháng trước" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
        <strong>{monthLabel(month)}</strong>
        <button type="button" aria-label="Tháng sau" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="date-input-weekdays">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(day => <span key={day}>{day}</span>)}</div>
      <div className="date-input-days">
        {days.map((day, index) => day == null ? <span key={`empty-${index}`} /> : (() => {
          const next = `${month.getFullYear()}-${pad(month.getMonth() + 1)}-${pad(day)}`
          const classes = [next === todayIso && 'is-today', next === value && 'is-selected'].filter(Boolean).join(' ')
          return <button key={next} type="button" disabled={!withinLimits(next)} className={classes} onClick={() => choose(day)}>{day}</button>
        })())}
      </div>
    </div>,
    document.body
  )

  return <>
    <span ref={wrapper} className={`date-input ${className}`.trim()}>
      <input
        {...props}
        ref={input}
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        min={min}
        max={max}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        required={required}
        disabled={disabled}
        value={text}
        onFocus={() => { focused.current = true }}
        onBlur={handleBlur}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={event => { composing.current = false; applyRaw(event.target.value) }}
        onChange={handleChange}
      />
      <button type="button" className="date-input-toggle" aria-label={`Mở lịch ${ariaLabel || ''}`.trim()} disabled={disabled} onClick={() => { positionPopup(); setOpen(current => !current) }}>
        <CalendarDays size={17} />
      </button>
    </span>
    {calendarPopup}
  </>
}
