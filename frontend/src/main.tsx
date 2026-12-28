import './style.css'
import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  useNavigate,
  useLocation,
} from 'react-router-dom'
import {
  LayoutDashboard,
  SlidersHorizontal,
  History as Clock,
  FlaskConical,
  Activity,
  CircleHelp,
  Lock,
  LogOut,
  X,
} from 'lucide-react'
import { Emblem } from './components/Emblem'
import {
  useStream,
  request,
  authStatus,
  unlock,
  lock,
  type Act,
  type AuthState,
} from './services/client'
import type { Mode, Panel, Style } from '../../shared/src/types'
import { Hud } from './overlay/Hud'
import { Overview } from './pages/Overview'
import { Designer } from './pages/Designer'
import { Demo } from './pages/Demo'
import { Logs, History } from './pages/History'
const nav = [
  ['/dashboard', 'Ringkasan', LayoutDashboard],
  ['/designer', 'Designer', SlidersHorizontal],
  ['/history', 'Riwayat', Clock],
  ['/demo', 'Demo Lab', FlaskConical],
  ['/logs', 'Log', Activity],
] as const
function LockScreen({ onUnlock }: { onUnlock: () => Promise<void> }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="app">
      <header>
        <div className="bar">
          <div className="brand">
            <Emblem />
            Rank<span>Cast</span>
          </div>
        </div>
      </header>
      <main>
        <section className="lockCard">
          <h2>
            <Lock />
            Dashboard terkunci
          </h2>
          <p>
            Masukkan password dashboard yang dikonfigurasi pada server untuk
            mengelola sesi dan overlay OBS.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError('')
              try {
                await unlock(password)
                await onUnlock()
              } catch (err) {
                setError((err as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              Password dashboard
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Masukkan password"
                required
                autoFocus
              />
            </label>
            {error && <small className="losses">{error}</small>}
            <button className="primary wide" disabled={busy}>
              {busy ? 'Memeriksa…' : 'Buka Dashboard'}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
function PanelApp() {
  const loc = useLocation(),
    navigate = useNavigate()
  const [auth, setAuth] = useState<AuthState>()
  const [authError, setAuthError] = useState(false)
  const [selected, select] = useState<Mode>(
    sessionStorage.getItem('rankcast-mode') === 'DEMO' ? 'DEMO' : 'LIVE',
  )
  const mode = loc.pathname === '/demo' ? 'DEMO' : selected
  const refreshAuth = async () => {
    try {
      setAuthError(false)
      setAuth(await authStatus())
    } catch {
      setAuthError(true)
    }
  }
  useEffect(() => {
    refreshAuth()
    const onExpired = () => setAuth({ required: true, authenticated: false })
    window.addEventListener('rankcast:unauthorized', onExpired)
    return () => window.removeEventListener('rankcast:unauthorized', onExpired)
  }, [])
  const ready = !!auth?.authenticated
  const { data, cue, offline } = useStream(
    mode,
    true,
    ready,
    auth?.overlayKey || '',
  )
  const p = data as Panel | undefined
  const [msg, notify] = useState(''),
    [busy, wait] = useState(false)
  const guide = useRef<HTMLDialogElement>(null)
  const switchMode = (m: Mode) => {
    select(m)
    sessionStorage.setItem('rankcast-mode', m)
    notify('')
  }
  useEffect(() => {
    if (loc.pathname === '/demo') switchMode('DEMO')
  }, [loc.pathname])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => notify(''), 5200)
    return () => clearTimeout(t)
  }, [msg])
  const act: Act = async (path, body = {}, method) => {
    wait(true)
    notify('')
    try {
      await request(mode, path, body, method)
      if (['preferences', 'overlay/settings'].includes(path))
        notify('Pengaturan tersimpan.')
      return true
    } catch (e) {
      notify((e as Error).message)
      return false
    } finally {
      wait(false)
    }
  }
  if (auth && auth.required && !auth.authenticated)
    return <LockScreen onUnlock={refreshAuth} />
  const props = { p: p!, cue, busy, act }
  return (
    <div className="app">
      <header>
        <div className="bar">
          <div className="brand">
            <Emblem />
            Rank<span>Cast</span>
          </div>
          <nav>
            {nav.map(([to, title, Icon]) => (
              <NavLink key={to} to={to}>
                <Icon />
                {title}
              </NavLink>
            ))}
          </nav>
          <div className="flex gap-3 items-center">
            <div className="modes">
              {(['LIVE', 'DEMO'] as const).map((m) => (
                <button
                  key={m}
                  className={mode === m ? 'selected' : ''}
                  onClick={() => {
                    switchMode(m)
                    if (loc.pathname === '/demo' && m === 'LIVE')
                      navigate('/dashboard')
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            {auth?.required && (
              <button
                className="help"
                aria-label="Kunci dashboard"
                title="Kunci dashboard"
                onClick={async () => {
                  await lock()
                  setAuth({ required: true, authenticated: false })
                }}
              >
                <LogOut />
              </button>
            )}
            <button
              className="help"
              aria-label="Panduan OBS"
              onClick={() => guide.current?.showModal()}
            >
              <CircleHelp />
            </button>
          </div>
        </div>
      </header>
      <main>
        {(offline || authError) && (
          <aside>
            Koneksi ke server terputus. Mencoba menyambung kembali…
          </aside>
        )}
        {msg && (
          <div role="alert" onClick={() => notify('')}>
            {msg}
          </div>
        )}
        {p ? (
          <div key={mode}>
            {p.partial && (
              <aside>
                PARTIAL · Riwayat Ranked belum lengkap. Statistik bertanda *
                masih sementara. Rank mengikuti profil MLBB.
              </aside>
            )}
            {['STALE', 'AUTH_REQUIRED'].includes(p.status) && (
              <aside>
                {p.status} · Snapshot terakhir dipertahankan.{' '}
                {p.status === 'STALE'
                  ? 'Server akan mencoba lagi.'
                  : 'Verifikasi ulang di Ringkasan.'}
              </aside>
            )}
            {p.edited && (
              <aside>
                Statistik sesi mencakup koreksi lokal. Lihat Riwayat untuk hasil
                asli.
              </aside>
            )}
            <Routes>
              <Route path="/designer" element={<Designer {...props} />} />
              <Route path="/history" element={<History {...props} />} />
              <Route path="/demo" element={<Demo {...props} />} />
              <Route path="/logs" element={<Logs {...props} />} />
              <Route path="*" element={<Overview {...props} />} />
            </Routes>
            <footer className="row wrap">
              <span>
                ● &nbsp; {offline ? 'OFFLINE' : p.status} ·{' '}
                {p.mode === 'LIVE' ? 'MLBB' : 'Simulator lokal'}
              </span>
              <button
                className="plain"
                onClick={() => guide.current?.showModal()}
              >
                Panduan OBS ↗
              </button>
            </footer>
          </div>
        ) : (
          <p>Menyambungkan panel…</p>
        )}
      </main>
      <dialog ref={guide}>
        <div className="row">
          <h2>Panduan OBS</h2>
          <button onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <ol>
          <li>
            Verifikasi akun LIVE dengan kode dari surat game, atau pilih DEMO
            untuk latihan. Jangan siarkan kode.
          </li>
          <li>Mulai sesi dan simpan pengaturan Designer.</li>
          <li>
            Salin URL di bagian pratinjau. Dalam OBS pilih Sources → + →
            Browser.
          </li>
          <li>
            Tempel URL lalu samakan lebar dan tinggi dengan angka di panel.
            Biarkan server tetap berjalan. URL DEMO dan LIVE terpisah.
          </li>
        </ol>
      </dialog>
    </div>
  )
}
function Overlay() {
  const mode = location.pathname === '/overlay/demo' ? 'DEMO' : 'LIVE'
  const overlayKey = new URLSearchParams(location.search).get('key') || ''
  const { data, cue, offline } = useStream(mode, false, true, overlayKey)
  if (!data) return null
  const layout = location.pathname.split('/')[2]
  const style: Style =
    layout === 'compact' || layout === 'vertical'
      ? { ...data.style, layout }
      : data.style
  return (
    <Hud
      data={{ ...data, style, status: offline ? 'OFFLINE' : data.status }}
      cue={cue}
    />
  )
}
const obs = location.pathname.startsWith('/overlay')
if (obs) document.documentElement.className = 'obs'
createRoot(document.getElementById('root')!).render(
  obs ? (
    <Overlay />
  ) : (
    <BrowserRouter>
      <PanelApp />
    </BrowserRouter>
  ),
)
