import Pagination from './Pagination'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { listResource } from '../api/resources'
export default function SearchPicker({ resource, label, value, onChange, initialLabel, filters = {}, required = false, onCreate, emptyOptionLabel, excludeIds = [], itemFilter = () => true }) {
  const [search, setSearch] = useState(''), [editingSearch, setEditingSearch] = useState(false), [open, setOpen] = useState(false), [page, setPage] = useState(1)
  const [debounced, setDebounced] = useState('')
  const pickerRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = event => { if (!pickerRef.current?.contains(event.target)) { setOpen(false); setEditingSearch(false); setSearch('') } }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])
  useEffect(() => { const timeout = setTimeout(() => setDebounced(editingSearch ? search : ''), 300); return () => clearTimeout(timeout) }, [search, editingSearch])
  const query = useQuery({ queryKey: ['picker', resource, filters, debounced, page], queryFn: ({ signal }) => listResource(resource, { ...filters, search: debounced }, page, 20, signal), enabled: open })
  const display = item => item.fullname || item.name || item.customer_name || ''
  const visibleItems = (query.data?.data || []).filter(item => !excludeIds.some(id => String(id) === String(item.id)) && itemFilter(item))
  const inputValue = editingSearch ? search : initialLabel || ''
  return <div className="field picker" ref={pickerRef}><label>{label}{required && ' *'}</label><input role="combobox" aria-label={`Tìm ${label.toLowerCase()}`} aria-expanded={open} placeholder={`Tìm theo tên ${label.toLowerCase()}...`} value={inputValue} onKeyDown={event => { if (event.key === 'Enter' && onCreate && editingSearch && search.trim() && !query.isLoading && !query.isError && visibleItems.length === 0) { event.preventDefault(); onCreate(search.trim()); setOpen(false); setEditingSearch(false); setSearch('') } }} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => { onChange(null); setEditingSearch(true); setSearch(event.target.value); setPage(1); setOpen(true) }} />{required && <input type="text" required value={value || ''} tabIndex={-1} aria-label={`Mã ${label.toLowerCase()} đã chọn`} className="picker-required" onChange={() => {}} />}{open && <div className="picker-options" role="listbox">{emptyOptionLabel && <button role="option" aria-selected={!value} type="button" onClick={() => { onChange(null); setEditingSearch(false); setSearch(''); setOpen(false) }}>{emptyOptionLabel}</button>}{query.isLoading ? <p>Đang tìm...</p> : query.isError ? <p>Không tải được dữ liệu: {query.error.message}</p> : visibleItems.length ? visibleItems.map(item => <button role="option" aria-selected={String(value) === String(item.id)} type="button" key={item.id} onClick={() => { onChange(item); setEditingSearch(false); setSearch(''); setOpen(false) }}>{display(item)}{item.phone_number ? ` · ${item.phone_number}` : ''}</button>) : <p>Không tìm thấy kết quả</p>}{onCreate && editingSearch && search.trim() && !query.isLoading && !query.isError && !visibleItems.length && <button type="button" onClick={() => { onCreate(search.trim()); setOpen(false); setEditingSearch(false); setSearch('') }}>+ Tạo khách “{search.trim()}” (Enter)</button>}<Pagination page={page} totalPages={query.data?.totalPages || 1} totalItems={query.data?.total} pageSize={query.data?.pageSize || 20} onChange={setPage} label="kết quả" compact /><button type="button" className="picker-close" onClick={() => { setOpen(false); setEditingSearch(false); setSearch('') }}>Đóng</button></div>}</div>
}