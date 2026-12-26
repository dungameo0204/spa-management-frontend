import { useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Sparkles, UserRound } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'

const SNOWFLAKES = [
  { left: '6%', size: 12, delay: '0s', duration: '9s' },
  { left: '16%', size: 9, delay: '2.2s', duration: '11s' },
  { left: '28%', size: 14, delay: '1.1s', duration: '8.5s' },
  { left: '41%', size: 10, delay: '3.6s', duration: '10.5s' },
  { left: '54%', size: 13, delay: '0.7s', duration: '9.5s' },
  { left: '68%', size: 9, delay: '2.8s', duration: '11.5s' },
  { left: '81%', size: 14, delay: '1.6s', duration: '8.8s' },
  { left: '92%', size: 11, delay: '4.1s', duration: '10.2s' },
]

function BlossomBranchSvg({ className = 'festive-blossom-svg' }) {
  const flowers = [
    [194, 42, 16], [148, 72, 18], [104, 114, 16], [62, 152, 14],
    [102, 38, 13], [74, 42, 10.5], [136, 138, 14.5], [154, 174, 11.5],
    [224, 24, 12],
  ]
  const buds = [
    [212, 68, -20], [164, 106, 25], [82, 92, -35], [40, 178, -15], [122, 164, 38],
  ]
  const leaves = [
    [176, 56, -28], [128, 88, 22], [86, 132, -32], [116, 44, 16], [146, 154, 30],
  ]
  return (
    <svg className={className} viewBox="0 0 260 220" fill="none" aria-hidden="true">
      <path d="M252 8 C194 46, 148 76, 90 128 C60 154, 36 178, 14 206" stroke="#6b3e26" strokeWidth="6" strokeLinecap="round" />
      <path d="M248 11 C194 47, 150 77, 94 126" stroke="#8c5436" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M170 64 C142 42, 112 34, 74 38" stroke="#6b3e26" strokeWidth="3.8" strokeLinecap="round" />
      <path d="M116 104 C132 132, 144 156, 154 186" stroke="#6b3e26" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M196 46 C206 60, 214 68, 222 76" stroke="#6b3e26" strokeWidth="2.4" strokeLinecap="round" />
      {leaves.map(([lx, ly, rot], i) => (
        <g key={`l-${i}`} transform={`translate(${lx} ${ly}) rotate(${rot})`}>
          <path d="M0 0 C6 -8, 16 -6, 20 0 C14 7, 5 6, 0 0 Z" fill="#84cc16" opacity="0.9" />
          <path d="M1 0 L15 0" stroke="#4d7c0f" strokeWidth="0.9" />
        </g>
      ))}
      {buds.map(([bx, by, rot], i) => (
        <g key={`b-${i}`} transform={`translate(${bx} ${by}) rotate(${rot})`}>
          <ellipse cx="0" cy="-4" rx="4.2" ry="6.5" fill="#fb7185" />
          <path d="M-4 1 Q0 5 4 1" stroke="#4d7c0f" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      {flowers.map(([cx, cy, r], i) => (
        <g key={`f-${i}`} transform={`translate(${cx} ${cy})`}>
          <circle cx="0" cy={-r * 0.48} r={r * 0.47} fill="#fda4af" />
          <circle cx={r * 0.46} cy={-r * 0.14} r={r * 0.47} fill="#fb7185" />
          <circle cx={r * 0.28} cy={r * 0.4} r={r * 0.47} fill="#fda4af" />
          <circle cx={-r * 0.28} cy={r * 0.4} r={r * 0.47} fill="#fecdd3" />
          <circle cx={-r * 0.46} cy={-r * 0.14} r={r * 0.47} fill="#fb7185" />
          <circle cx="0" cy="0" r={r * 0.26} fill="#fef08a" />
          <circle cx="-2" cy="-2" r="1.1" fill="#d97706" />
          <circle cx="2.2" cy="-1.5" r="1.1" fill="#d97706" />
          <circle cx="0" cy="2.3" r="1.1" fill="#d97706" />
        </g>
      ))}
    </svg>
  )
}

function SnowmanSvg({ className = 'festive-snowman-svg' }) {
  return (
    <svg className={className} viewBox="0 0 120 138" fill="none" aria-hidden="true">
      <ellipse cx="60" cy="126" rx="46" ry="10" fill="#e2e8f0" opacity="0.92" />
      <ellipse cx="60" cy="124" rx="34" ry="6" fill="rgba(15, 23, 42, 0.14)" />
      <circle cx="60" cy="94" r="28" fill="#ffffff" stroke="#dbe7e4" strokeWidth="2" />
      <path d="M40 105 Q60 118 82 102" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
      <circle cx="60" cy="55" r="20" fill="#ffffff" stroke="#dbe7e4" strokeWidth="2" />
      <path d="M40 70 Q60 78 80 70 L77 77 Q60 84 43 77 Z" fill="#dc2626" />
      <path d="M44 73 Q60 79 76 73" stroke="#facc15" strokeWidth="1.5" strokeDasharray="3 3" />
      <rect x="65" y="72" width="9.5" height="20" rx="4.5" fill="#dc2626" />
      <rect x="66.5" y="86" width="6.5" height="2.5" rx="1" fill="#facc15" />
      <circle cx="52.5" cy="51" r="2.3" fill="#1e293b" />
      <circle cx="67.5" cy="51" r="2.3" fill="#1e293b" />
      <circle cx="48.5" cy="56.5" r="3" fill="#fda4af" opacity="0.65" />
      <circle cx="71.5" cy="56.5" r="3" fill="#fda4af" opacity="0.65" />
      <polygon points="60,54 74,57.5 60,60.5" fill="#f97316" />
      <circle cx="54" cy="63.5" r="1.2" fill="#334155" />
      <circle cx="58" cy="65" r="1.2" fill="#334155" />
      <circle cx="62" cy="65" r="1.2" fill="#334155" />
      <circle cx="66" cy="63.5" r="1.2" fill="#334155" />
      <circle cx="60" cy="86" r="2.4" fill="#1e293b" />
      <circle cx="60" cy="96" r="2.4" fill="#1e293b" />
      <circle cx="60" cy="106" r="2.4" fill="#1e293b" />
      <path d="M43 39 L77 39 L71 17 Q60 11 49 17 Z" fill="#dc2626" />
      <rect x="39" y="36" width="42" height="7.5" rx="3.75" fill="#f8fafc" />
      <circle cx="60" cy="14" r="5.2" fill="#f8fafc" />
      <path d="M32 88 L16 76 M88 88 L104 76" stroke="#7c4a2d" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="15" cy="75" r="4.2" fill="#dc2626" />
      <circle cx="105" cy="75" r="4.2" fill="#dc2626" />
    </svg>
  )
}

export default function LoginPage() {
  const { user, login } = useAuth(), navigate = useNavigate()
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [visible, setVisible] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const usernameRef = useRef(null), passwordRef = useRef(null)
  if (user) return <Navigate to="/" replace />
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try { await login({ username, password }); navigate('/') } catch (err) { setError(err.message) } finally { setBusy(false) } }
  return (
    <div className="login-page is-festive">
      <div className="login-art">
        <div className="festive-snow-layer" aria-hidden="true">
          {SNOWFLAKES.map((flake, i) => (
            <span
              key={i}
              className="festive-flake"
              style={{ left: flake.left, fontSize: `${flake.size}px`, animationDelay: flake.delay, animationDuration: flake.duration }}
            >
              ❄
            </span>
          ))}
        </div>
        <BlossomBranchSvg />
        <div className="festive-couplet is-left" aria-hidden="true">
          <span>Tân</span><span>Niên</span><span>Vạn</span><span>Phúc</span>
        </div>
        <div className="festive-couplet is-right" aria-hidden="true">
          <span>Khai</span><span>Xuân</span><span>Đắc</span><span>Lộc</span>
        </div>
        <div className="login-art-content">
          <div className="art-icon"><Sparkles size={30} /></div>
          <span>KHÔNG GIAN CỦA BẠN</span>
          <h1>Một không gian<br />đẹp để chăm sóc<br /><em>mọi điều quan trọng.</em></h1>
          <p>Chăm chút từng cuộc hẹn, nâng niu từng khách hàng, đón mùa lễ hội thật rạng rỡ và nhẹ nhàng.</p>
          <div className="art-line">✦ &nbsp;GIÁNG SINH AN LÀNH · TẾT ĐOÀN VIÊN</div>
        </div>
        <div className="festive-snow-ground" aria-hidden="true" />
        <SnowmanSvg />
      </div>

      <div className="login-form-side">
        <div className="festive-snow-layer festive-mobile-only" aria-hidden="true">
          {SNOWFLAKES.slice(0, 6).map((flake, i) => (
            <span
              key={`m-${i}`}
              className="festive-flake"
              style={{ left: flake.left, fontSize: `${flake.size}px`, animationDelay: flake.delay, animationDuration: flake.duration }}
            >
              ❄
            </span>
          ))}
        </div>
        <BlossomBranchSvg className="festive-blossom-svg festive-mobile-blossom festive-mobile-only" />
        <SnowmanSvg className="festive-snowman-svg festive-mobile-snowman festive-mobile-only" />
        <div className="login-card">
          <div className="login-logo"><img src="/icons/icon.svg" alt="" width="48" height="48" /> Xuly</div>
          <h2>Một ngày mới thật<br /><em>rạng rỡ nhé!</em></h2>
          <p>Đăng nhập để tiếp tục quản lý spa của bạn.</p>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="login-username">Tên đăng nhập</label>
              <div className="login-input" onClick={e => { if (e.target.tagName !== 'INPUT') usernameRef.current?.focus() }}>
                <UserRound size={19} aria-hidden="true" />
                <input ref={usernameRef} id="login-username" name="username" type="text" inputMode="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} required placeholder="Nhập tên đăng nhập" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className="login-input" onClick={e => { if (!e.target.closest('button') && e.target.tagName !== 'INPUT') passwordRef.current?.focus() }}>
                <LockKeyhole size={19} aria-hidden="true" />
                <input ref={passwordRef} id="login-password" name="password" autoComplete="current-password" type={visible ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required placeholder="Nhập mật khẩu" />
                <button type="button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            {error && <div className="form-alert" role="alert">{error}</div>}
            <button className="btn primary login-submit" disabled={busy}>
              {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}<ArrowRight size={19} />
            </button>
          </form>
          <small>Không gian quản lý được thiết kế dành riêng cho spa của bạn.</small>
        </div>
      </div>
    </div>
  )
}
