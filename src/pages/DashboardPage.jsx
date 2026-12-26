import Pagination from '../components/Pagination'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, CalendarDays, UsersRound, ShoppingBag, Sparkles, TrendingUp, Banknote, ReceiptText, Wallet, Trash2 } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { useBranch } from '../components/AppShell'
import { useIsMobile } from '../hooks/useIsMobile'
import { getRevenue, getAppointmentQueue, getResource, deleteResource } from '../api/resources'
import FormDrawer from '../components/FormDrawer'
import ConfirmDialog from '../components/ConfirmDialog'
import { useState } from 'react'
import TodayTreatments from '../components/TodayTreatmentsGrouped'
import { today, formatCurrency, formatSpaDate } from '../utils/format'
export default function DashboardPage() {
  const isMobile = useIsMobile()
  const { user } = useAuth(), { branchId } = useBranch(), manager = user.system_role === 'MANAGER'
  const qc = useQueryClient()
  const [appointment, setAppointment] = useState(null), [remove, setRemove] = useState(null), [error, setError] = useState('')
  const [tomorrowPage, setTomorrowPage] = useState(1), [pendingPage, setPendingPage] = useState(1)
  const range = { startDate: `${today().slice(0, 7)}-01`, endDate: today(), ...(branchId ? { branchId } : {}) }
  const report = useQuery({ queryKey: ['overview', range], queryFn: () => getRevenue(range), enabled: manager })
  const appointments = useQuery({
    queryKey: ['dashboard-appointments', branchId, isMobile ? `m-${tomorrowPage}` : tomorrowPage],
    queryFn: async () => {
      const filters = branchId ? { branchId } : {}
      if (!isMobile) return getAppointmentQueue('tomorrow', filters, tomorrowPage)
      const startIdx = (tomorrowPage - 1) * 6
      const firstServerPage = Math.floor(startIdx / 20) + 1
      const lastServerPage = Math.floor((startIdx + 5) / 20) + 1
      const first = await getAppointmentQueue('tomorrow', filters, firstServerPage)
      const second = lastServerPage > firstServerPage && firstServerPage < (first.totalPages || 1)
        ? await getAppointmentQueue('tomorrow', filters, lastServerPage)
        : null
      const combined = second ? [...(first.data || []), ...(second.data || [])] : (first.data || [])
      const offset = startIdx % 20
      const total = Number(first.total ?? combined.length)
      return { ...first, data: combined.slice(offset, offset + 6), total, page: tomorrowPage, pageSize: 6, totalPages: Math.max(1, Math.ceil(total / 6)) }
    },
  })
  const pending = useQuery({
    queryKey: ['dashboard-pending', branchId, isMobile ? `m-${pendingPage}` : pendingPage],
    queryFn: async () => {
      const filters = branchId ? { branchId } : {}
      if (!isMobile) return getAppointmentQueue('not-arrived', filters, pendingPage)
      const startIdx = (pendingPage - 1) * 6
      const firstServerPage = Math.floor(startIdx / 20) + 1
      const lastServerPage = Math.floor((startIdx + 5) / 20) + 1
      const first = await getAppointmentQueue('not-arrived', filters, firstServerPage)
      const second = lastServerPage > firstServerPage && firstServerPage < (first.totalPages || 1)
        ? await getAppointmentQueue('not-arrived', filters, lastServerPage)
        : null
      const combined = second ? [...(first.data || []), ...(second.data || [])] : (first.data || [])
      const offset = startIdx % 20
      const total = Number(first.total ?? combined.length)
      return { ...first, data: combined.slice(offset, offset + 6), total, page: pendingPage, pageSize: 6, totalPages: Math.max(1, Math.ceil(total / 6)) }
    },
  })
  const removal = useMutation({ mutationFn: id => deleteResource('appointments', id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['dashboard-appointments'] }); qc.invalidateQueries({ queryKey: ['dashboard-pending'] }); qc.invalidateQueries({ queryKey: ['appointments'] }); setAppointment(null); setRemove(null); setError('') }, onError: err => { setError(err.message); setRemove(null) } })
  async function openAppointment(id) { setError(''); try { setAppointment(await getResource('appointments', id)) } catch (err) { setError(err.message) } }
  function queue(query, page, setPage, label) {
    const rows = query.data?.data || []
    const total = query.data?.total ?? rows.length
    const totalPages = query.data?.totalPages || 1
    return <div className="care-group"><div className="care-group-head"><h3>{label}</h3>{total > 0 && <span className="care-count">{total}</span>}</div>{query.isError ? <p className="form-alert">{query.error.message}</p> : query.isLoading ? <p className="muted">Đang tải...</p> : rows.length ? (!isMobile ? <div className="table-scroll care-desktop-table"><table><thead><tr><th>Khách hàng</th><th>Số điện thoại</th><th>Ngày hẹn</th><th>Ghi chú</th><th aria-label="Thao tác" /></tr></thead><tbody>{rows.map(a => <tr key={a.id} className="clickable" onClick={() => openAppointment(a.id)}><td className="care-dt-name">{a.customer_name}</td><td className="care-dt-muted">{a.phone_number || '—'}</td><td><span className="time-chip">{formatSpaDate(a.appointment_date)}</span></td><td className="care-dt-note">{a.note || '—'}</td><td className="care-dt-action"><button type="button" className="btn danger appointment-del-btn" aria-label={`Xóa lịch hẹn ${a.customer_name}`} title="Xóa lịch hẹn" onClick={e => { e.stopPropagation(); setRemove(a.id) }}>Xóa</button></td></tr>)}</tbody></table></div> : <div className="appointment-list">{rows.map(a => <div className="appointment-row" key={a.id}><span className="time-chip">{formatSpaDate(a.appointment_date)}</span><button type="button" className="text-action" onClick={() => openAppointment(a.id)}><strong>{a.customer_name}</strong><small className="appointment-meta"><span className="appointment-date-inline">{formatSpaDate(a.appointment_date)} · </span>{a.phone_number || a.branch_name || 'Chưa có số điện thoại'}</small>{a.note && <span className="appointment-note">{a.note}</span>}</button><button type="button" className="btn danger appointment-del-btn" aria-label={`Xóa lịch hẹn ${a.customer_name}`} title="Xóa lịch hẹn" onClick={() => setRemove(a.id)}>Xóa</button></div>)}</div>) : <p className="muted care-empty">Không có lịch hẹn.</p>}<Pagination page={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} /></div>
  }
  const summary = [
    { icon: TrendingUp, label: 'Doanh thu tháng', value: formatCurrency(report.data?.totalRevenue), tone: 'sage' },
    { icon: Banknote, label: 'Tổng tiền thực thu', value: formatCurrency(report.data?.receipts?.total), tone: 'sand' },
    { icon: ReceiptText, label: 'Tổng chi', value: formatCurrency(report.data?.expenses?.total), tone: 'rose' },
    { icon: Wallet, label: 'Dòng tiền thuần', value: formatCurrency(report.data?.netCashFlow), tone: 'cream' },
  ]
  return <div className="page dashboard">
    <div className="dashboard-snow-layer" aria-hidden="true">
      {[
        { left: '5%', size: 11, delay: '0s', duration: '12s' },
        { left: '15%', size: 9, delay: '3.2s', duration: '14s' },
        { left: '26%', size: 12, delay: '1.5s', duration: '11s' },
        { left: '38%', size: 10, delay: '4.8s', duration: '13s' },
        { left: '49%', size: 12, delay: '0.8s', duration: '12.5s' },
        { left: '61%', size: 9, delay: '2.7s', duration: '14.5s' },
        { left: '72%', size: 13, delay: '1.9s', duration: '11.5s' },
        { left: '84%', size: 10, delay: '4.1s', duration: '13.5s' },
        { left: '93%', size: 11, delay: '0.4s', duration: '12s' },
      ].map((flake, i) => (
        <span
          key={`dash-${i}`}
          className="festive-flake"
          style={{ left: flake.left, fontSize: `${flake.size}px`, animationDelay: flake.delay, animationDuration: flake.duration }}
        >
          ❄
        </span>
      ))}
    </div>
    <div className="page-heading"><div><span className="eyebrow">THỨC DẬY CÙNG XULY ✦</span><h1>Chào {user.fullname?.split(' ').at(-1)}, một ngày thật đẹp!</h1><p>Mọi điều quan trọng trong spa, gọn gàng ở đây.</p></div><span className="date-pill"><CalendarDays size={17} /> {formatSpaDate(today())}</span></div>
    <div className="hero-banner is-festive">
      <div className="festive-snow-layer" aria-hidden="true">
        {[
          { left: '14%', size: 11, delay: '0s', duration: '9s' },
          { left: '36%', size: 9, delay: '2.1s', duration: '11s' },
          { left: '58%', size: 12, delay: '1.2s', duration: '8.5s' },
          { left: '78%', size: 10, delay: '3.4s', duration: '10s' },
          { left: '91%', size: 11, delay: '0.6s', duration: '9.5s' },
        ].map((flake, i) => (
          <span
            key={i}
            className="festive-flake"
            style={{ left: flake.left, fontSize: `${flake.size}px`, animationDelay: flake.delay, animationDuration: flake.duration }}
          >
            ❄
          </span>
        ))}
      </div>
      <svg className="hero-festive-blossom" viewBox="0 0 180 140" fill="none" aria-hidden="true">
        <path d="M176 6 C132 32, 98 56, 56 96" stroke="#8c5436" strokeWidth="4" strokeLinecap="round" />
        <path d="M122 44 C98 28, 76 24, 52 28" stroke="#8c5436" strokeWidth="2.6" strokeLinecap="round" />
        {[
          [142, 26, 12], [104, 52, 14], [70, 84, 12], [72, 28, 10],
        ].map(([cx, cy, r], i) => (
          <g key={i} transform={`translate(${cx} ${cy})`}>
            <circle cx="0" cy={-r * 0.48} r={r * 0.46} fill="#fda4af" />
            <circle cx={r * 0.46} cy={-r * 0.14} r={r * 0.46} fill="#fb7185" />
            <circle cx={r * 0.28} cy={r * 0.4} r={r * 0.46} fill="#fda4af" />
            <circle cx={-r * 0.28} cy={r * 0.4} r={r * 0.46} fill="#fecdd3" />
            <circle cx={-r * 0.46} cy={-r * 0.14} r={r * 0.46} fill="#fb7185" />
            <circle cx="0" cy="0" r={r * 0.25} fill="#fef08a" />
          </g>
        ))}
      </svg>
      <div><span>❄ GIÁNG SINH AN LÀNH · TẾT ĐOÀN VIÊN</span><h2>Một chút chăm chút,<br /><em>vạn điều nở hoa.</em></h2><p>Chào đón khách hàng bằng trải nghiệm tuyệt vời nhất.</p><Link className="hero-action" to="/appointments">Xem lịch hẹn <ArrowUpRight size={18} /></Link></div>
      <div className="hero-art" aria-hidden="true"><div className="hero-circle"><Sparkles size={92} strokeWidth={0.75} /></div><span className="hero-bloom">❄</span></div>
    </div>
    {manager && <><div className="section-heading"><div><span className="eyebrow">BỨC TRANH TỔNG QUAN</span><h2>Hiệu quả trong tháng</h2></div><Link to="/reports">Xem báo cáo <ArrowUpRight size={16} /></Link></div>{report.isError && <p className="form-alert">Không tải được báo cáo: {report.error.message}</p>}<div className="stat-grid">{summary.map(({ icon: Icon, label, value, tone }) => <div className={`stat-card ${tone}`} key={label}><span className="stat-icon"><Icon size={21} /></span><span className="stat-label">{label}</span><strong>{report.isLoading ? 'Đang tải...' : value}</strong></div>)}</div><p className="helper-text">Doanh thu ≠ tiền thực thu; dòng tiền thuần = thực thu − tổng chi, không phải lợi nhuận.</p></>}
     <div className="section-heading"><div><span className="eyebrow">HÓA ĐƠN</span><h2>Hóa đơn & khách hàng</h2></div><Link to="/invoices">Đến bán hàng <ArrowUpRight size={16} /></Link></div><div className="quick-grid"><Link className="quick-card" to="/invoices"><ShoppingBag size={24} /><strong>Tạo hóa đơn</strong><ArrowUpRight size={16} /></Link><Link className="quick-card" to="/customers"><UsersRound size={24} /><strong>Tìm khách hàng</strong><ArrowUpRight size={16} /></Link></div>
      <TodayTreatments />
      <section className="surface"><div className="surface-heading"><div><span className="eyebrow">CẦN QUAN TÂM</span><h2>Khách cần quan tâm</h2></div><Link to="/appointments">Xem tất cả <ArrowUpRight size={16} /></Link></div>{error && <p className="form-alert">{error}</p>}{queue(appointments, tomorrowPage, setTomorrowPage, 'Lịch hẹn ngày mai')}{queue(pending, pendingPage, setPendingPage, 'Khách chưa đến')}</section>
      {appointment && <FormDrawer title={appointment?.customer_name ? `Lịch hẹn · ${appointment.customer_name}` : 'Chi tiết lịch hẹn'} headerActions={<button type="button" className="icon-btn is-danger" aria-label="Xóa lịch hẹn" title="Xóa lịch hẹn" onClick={() => setRemove(appointment.id)}><Trash2 size={17} /></button>} onClose={() => setAppointment(null)}><div className="detail-list">{[['Khách hàng', appointment.customer_name], ['Số điện thoại', appointment.phone_number], ['Cơ sở', appointment.branch_name], ['Ngày hẹn', formatSpaDate(appointment.appointment_date)], ['Trạng thái', appointment.status === 'Khách đã đến' ? 'Đã đến' : appointment.status === 'Khách chưa đến' ? 'Chưa đến' : appointment.status], ['Ghi chú', appointment.note]].filter(([, value]) => value != null && value !== '').map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}</div></FormDrawer>}
      {remove && <ConfirmDialog title="Xóa lịch hẹn?" message="Lịch hẹn này sẽ bị xóa khỏi danh sách cần quan tâm." pending={removal.isPending} onCancel={() => setRemove(null)} onConfirm={() => removal.mutate(remove)} />}
    <div className="section-heading"><div><span className="eyebrow">LỐI TẮT</span><h2>Thao tác nhanh</h2></div></div><div className="quick-grid">{[{ to: '/appointments', icon: CalendarDays, label: 'Đặt lịch hẹn', color: 'sage' }, { to: '/customers', icon: UsersRound, label: 'Khách hàng', color: 'rose' }, { to: '/invoices', icon: ShoppingBag, label: 'Bán hàng', color: 'sand' }, { to: '/treatments', icon: Sparkles, label: 'Liệu trình', color: 'cream' }].map(({ to, icon: Icon, label, color }) => <Link key={to} to={to} className="quick-card"><span className={`quick-icon ${color}`}><Icon size={23} /></span><strong>{label}</strong><ArrowUpRight size={18} /></Link>)}</div>
  </div>
}