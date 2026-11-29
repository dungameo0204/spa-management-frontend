import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { listResource } from '../api/resources'
import { filterProductCatalog, useProductCatalog } from '../hooks/useProductCatalog'
export default function SearchPicker({ resource, label, value, onChange, initialLabel, filters = {}, required = false, onCreate, excludeIds = [], itemFilter, emptyOptionLabel }) {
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
  const productPicker = resource === 'products'
  const catalog = useProductCatalog({ enabled: open && productPicker })
  const query = useQuery({ queryKey: ['picker', resource, filters, debounced, page], queryFn: ({ signal }) => listResource(resource, { ...filters, search: debounced }, page, 20, signal), enabled: open && !productPicker })
  const display = item => item.fullname || item.name || item.customer_name || ''
  const source = productPicker ? catalog.data : query.data?.data
  const options = (productPicker ? filterProductCatalog(source, debounced, filters) : source || []).filter(item => !excludeIds.some(id => String(id) === String(item.id)) && (!itemFilter || itemFilter(item)))
  const loading = productPicker ? catalog.isLoading : query.isLoading
  const error = productPicker ? catalog.error : query.error
  const noResults = productPicker ? catalog.isSuccess && options.length === 0 : query.data?.data?.length === 0
  const customerPicker = resource === 'customers'
  const placeholder = customerPicker ? 'Tìm theo tên, SĐT hoặc mã hồ sơ...' : `Tìm ${label.toLowerCase()}...`
  const inputValue = editingSearch ? search : initialLabel || ''
  return <div className="field picker" ref={pickerRef}><label>{label}{required && ' *'}</label><input role="combobox" aria-label={`Tìm ${label.toLowerCase()}`} aria-expanded={open} placeholder={placeholder} value={inputValue} onKeyDown={event => { if (event.key === 'Enter' && onCreate && editingSearch && search.trim() && !loading && !error && noResults) { event.preventDefault(); onCreate(search.trim()); setOpen(false); setEditingSearch(false); setSearch('') } }} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => { onChange(null); setEditingSearch(true); setSearch(event.target.value); setPage(1); setOpen(true) }} />{required && <input type="text" required value={value || ''} tabIndex={-1} aria-label={`Mã ${label.toLowerCase()} đã chọn`} className="picker-required" onChange={() => {}} />}{open && <div className="picker-options" role="listbox">{emptyOptionLabel && <button role="option" aria-selected={!value} type="button" onClick={() => { onChange(null); setEditingSearch(false); setSearch(''); setOpen(false) }}>{emptyOptionLabel}</button>}{loading ? <p>Đang tìm...</p> : error ? <p>Không tải được dữ liệu: {error.message}</p> : options.length ? options.map(item => <button role="option" aria-selected={String(value) === String(item.id)} type="button" key={item.id} onClick={() => { onChange(item); setEditingSearch(false); setSearch(''); setOpen(false) }}>{display(item)}{item.phone_number ? ` · ${item.phone_number}` : ''}{customerPicker && item.profile_code ? ` · Mã hồ sơ: ${item.profile_code}` : ''}</button>) : <p>Không tìm thấy kết quả</p>}{onCreate && editingSearch && search.trim() && !loading && !error && noResults && <button type="button" onClick={() => { onCreate(search.trim()); setOpen(false); setEditingSearch(false); setSearch('') }}>+ Tạo khách “{search.trim()}” (Enter)</button>}{!productPicker && query.data?.totalPages > 1 && <div className="picker-pages"><button type="button" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Trước</button><span>{page}/{query.data.totalPages}</span><button type="button" disabled={page === query.data.totalPages} onClick={() => setPage(p => p + 1)}>Sau</button></div>}</div>}</div>
}