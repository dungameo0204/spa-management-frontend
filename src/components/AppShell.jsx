import { createContext, useContext, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { LogOut, Menu, X, ChevronDown, MoreHorizontal, Moon, Sun } from 'lucide-react'
import { routes, groupNames } from '../app/routes'
import { canAccess, resolveBranch } from '../auth/permissions'
import { useAuth } from '../auth/AuthProvider'
import { useBranchCatalog } from '../hooks/useProductCatalog'
import InstallPrompt from './InstallPrompt'
import OfflineNotice from './OfflineNotice'
import { useTheme } from './ThemeProvider'

const BranchContext = createContext(null)
const staffCrossBranchPaths = new Set(['/inventory', '/invoices', '/customer-bookings', '/bookings', '/appointments'])
export const useBranch = () => useContext(BranchContext)
export default function AppShell() {
  useEffect(() => { const onWheel = event => { if (event.target instanceof HTMLInputElement && event.target.type === 'number' && document.activeElement === event.target) event.target.blur() }; document.addEventListener('wheel', onWheel, { capture: true, passive: true }); return () => document.removeEventListener('wheel', onWheel, true) }, [])
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const location = useLocation()
  const manager = user.system_role === 'MANAGER'
  const branchStorageKey = `xuly.branch.${user.id ?? user.username ?? 'default'}`
  const defaultBranch = !manager && user.branch_id != null ? String(user.branch_id) : ''
  const [selected, setSelected] = useState(() => {
    if (!manager) return defaultBranch
    const saved = sessionStorage.getItem(branchStorageKey)
    return saved !== null ? saved : defaultBranch
  })
  useEffect(() => {
    if (!manager) {
      setSelected(defaultBranch)
      return
    }
    const saved = sessionStorage.getItem(branchStorageKey)
    setSelected(saved !== null ? saved : defaultBranch)
  }, [manager, branchStorageKey, defaultBranch, location.pathname])
  const [open, setOpen] = useState(false)
  const [branchMenuOpen, setBranchMenuOpen] = useState(false)
  const canSwitchBranch = manager || staffCrossBranchPaths.has(location.pathname)
  const branches = useBranchCatalog()
  const ownBranchName = branches.data?.find(b => Number(b.id) === Number(user.branch_id))?.name || user.branch_name || 'Cơ sở của bạn'
  const branch = canSwitchBranch ? resolveBranch(user, selected) : { branchId: user.branch_id != null ? Number(user.branch_id) : null, locked: true }
  const links = routes.filter(item => !item.permission || canAccess(user, item.permission))
  const active = routes.find(item => item.path === location.pathname)
  const selectBranch = value => { setSelected(String(value)); if (manager) sessionStorage.setItem(branchStorageKey, String(value)); setBranchMenuOpen(false) }
  useEffect(() => {
    if (!branchMenuOpen) return
    const closeOnEscape = event => { if (event.key === 'Escape') setBranchMenuOpen(false) }
    const closeOnOutside = event => { if (!event.target.closest('.branch-picker')) setBranchMenuOpen(false) }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOnOutside)
    return () => { document.removeEventListener('keydown', closeOnEscape); document.removeEventListener('pointerdown', closeOnOutside) }
  }, [branchMenuOpen])
  return <BranchContext.Provider value={branch}>
    <div className="app-shell">
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <div className="brand"><img className="brand-symbol" src="/icons/icon.svg" alt="" width="40" height="40" /><div><strong>ROSA</strong><small>CLINIC &amp; AESTHETIC</small></div><button className="close-menu" aria-label="Đóng menu" onClick={() => setOpen(false)}><X size={20} /></button></div>
        <div className="sidebar-caption">KHÔNG GIAN CỦA BẠN</div>
        <nav aria-label="Điều hướng chính">{Object.entries(groupNames).map(([group, label]) => { const items = links.filter(item => item.group === group); if (!items.length) return null; return <div className="nav-group" key={group}><p>{label}</p>{items.map(({ path, icon: Icon, label: name }) => <NavLink onClick={() => setOpen(false)} key={path} to={path} end={path === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><Icon size={19} strokeWidth={1.85} />{name}</NavLink>)}</div> })}</nav>
        <div className="sidebar-bottom"><button className="theme-toggle" aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} onClick={toggle}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />} {theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}<span className="theme-switch" /></button><InstallPrompt /><button className="logout-link" onClick={logout}><LogOut size={18} /> Đăng xuất</button><small className="app-version">ROSA · v{__APP_VERSION__}</small></div>
      </aside>
      {open && <button className="backdrop" aria-label="Đóng menu" onClick={() => setOpen(false)} />}
      <div className="workspace"><header className="topbar"><button className="menu-trigger" aria-label="Mở menu" onClick={() => setOpen(true)}><Menu size={22} /></button><div className="topbar-title"><span>KHÔNG GIAN QUẢN LÝ</span><strong>{active?.label || 'ROSA'}</strong></div><div className="topbar-actions">{canSwitchBranch ? <div className="branch-picker"><button type="button" className="branch-picker-trigger" aria-label="Chọn chi nhánh" aria-expanded={branchMenuOpen} aria-controls="branch-picker-options" onClick={() => setBranchMenuOpen(value => !value)}><span className="branch-picker-label">Cơ sở</span><strong>{branches.data?.find(b => String(b.id) === selected)?.name || (selected && Number(selected) === Number(user.branch_id) ? ownBranchName : 'Tất cả chi nhánh')}</strong><ChevronDown size={16} aria-hidden="true" /></button>{branchMenuOpen && <div className="branch-picker-options" id="branch-picker-options" aria-label="Cơ sở"><button type="button" aria-current={!selected ? 'true' : undefined} onClick={() => selectBranch('')}>Tất cả chi nhánh</button>{branches.data?.map(b => <button type="button" key={b.id} aria-current={String(b.id) === selected ? 'true' : undefined} onClick={() => selectBranch(b.id)}>{b.name}</button>)}</div>}</div> : <span className="branch-name">{ownBranchName}</span>}<div className="avatar" title={user.fullname}>{user.fullname?.trim()?.[0]?.toUpperCase() || 'X'}</div></div></header><OfflineNotice /><main className="main-content"><Outlet /></main></div>
      <nav className="mobile-nav" aria-label="Điều hướng nhanh">{links.filter(item => item.group === 'main').map(({ path, icon: Icon, label }) => <NavLink key={path} to={path} end={path === '/'}><Icon size={21} /><span>{label}</span></NavLink>)}<button onClick={() => setOpen(true)}><MoreHorizontal size={22} /><span>Thêm</span></button></nav>
    </div>
  </BranchContext.Provider>
}