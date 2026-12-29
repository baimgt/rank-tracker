import { useEffect, useState } from 'react'
import {
  ShieldCheck,
  KeyRound,
  UserPlus,
  Copy,
  Check,
  LogOut,
  CalendarPlus,
  Ban,
  RotateCcw,
  Trash2,
  Users,
  ExternalLink,
} from 'lucide-react'
import { Emblem } from '../components/Emblem'
import { adminRequest, setAdminToken } from '../services/client'

type AdminUser = {
  id: string
  name: string
  code: string
  overlayToken: string
  months: number
  createdAt: string
  expiresAt: string
  revoked: boolean
  note?: string
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED'
  daysLeft: number
  summary: {
    rank: string | null
    stars: number | null
    wins: number
    losses: number
    streak: number
    active: boolean
  } | null
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

export function AdminPage() {
  const [status, setStatus] = useState<{
    configured: boolean
    authenticated: boolean
  }>()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [authError, setAuthError] = useState('')
  const [busy, setBusy] = useState(false)

  const [users, setUsers] = useState<AdminUser[]>([])
  const [name, setName] = useState('')
  const [months, setMonths] = useState(1)
  const [note, setNote] = useState('')
  const [created, setCreated] = useState<AdminUser | null>(null)
  const [copiedId, setCopiedId] = useState('')
  const [msg, setMsg] = useState('')

  const loadStatus = async () => {
    try {
      const s = await adminRequest<{
        configured: boolean
        authenticated: boolean
      }>('status')
      setStatus(s)
      if (s.authenticated) {
        const list = await adminRequest<{ users: AdminUser[] }>('users')
        setUsers(list.users)
      }
    } catch (err) {
      setAuthError((err as Error).message)
    }
  }

  useEffect(() => {
    void loadStatus()
  }, [])

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 4500)
    return () => clearTimeout(t)
  }, [msg])

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      setTimeout(() => setCopiedId(''), 1800)
    } catch {
      alert('Salin manual: ' + value)
    }
  }

  const refreshUsers = async () => {
    const list = await adminRequest<{ users: AdminUser[] }>('users')
    setUsers(list.users)
  }

  if (!status) {
    return (
      <div className="app">
        <header>
          <div className="bar">
            <div className="brand">
              <Emblem />
              Rank<span>Cast</span>
            </div>
            <span className="tag">ADMIN</span>
          </div>
        </header>
        <main>
          <p>{authError || 'Memeriksa akses admin…'}</p>
        </main>
      </div>
    )
  }

  if (!status.configured) {
    return (
      <div className="app">
        <header>
          <div className="bar">
            <div className="brand">
              <Emblem />
              Rank<span>Cast</span>
            </div>
            <span className="tag">ADMIN</span>
          </div>
        </header>
        <main>
          <section className="lockCard">
            <h2>
              <ShieldCheck />
              Admin belum dikonfigurasi
            </h2>
            <p>
              Halaman admin mewajibkan <code>ADMIN_EMAIL</code>,{' '}
              <code>ADMIN_PASSWORD</code>, dan <code>ADMIN_MFA_SECRET</code> di
              file <code>.env</code> server.
            </p>
            <p>
              Jalankan <code>npm run admin:mfa &lt;email-anda&gt;</code> di
              terminal untuk membuat secret MFA (Google Authenticator / Authy),
              lalu restart server.
            </p>
          </section>
        </main>
      </div>
    )
  }

  if (!status.authenticated) {
    return (
      <div className="app">
        <header>
          <div className="bar">
            <div className="brand">
              <Emblem />
              Rank<span>Cast</span>
            </div>
            <span className="tag">ADMIN</span>
          </div>
        </header>
        <main>
          <section className="lockCard">
            <h2>
              <ShieldCheck />
              Login Admin (MFA)
            </h2>
            <p>
              Akses khusus admin. Wajib menggunakan Email, Password, dan kode
              MFA 6 digit dari aplikasi Authenticator.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setBusy(true)
                setAuthError('')
                try {
                  const res = await adminRequest<{ ok: boolean; token?: string }>(
                    'login',
                    { email, password, mfaCode },
                    'POST',
                  )
                  if (res.token) setAdminToken(res.token)
                  setPassword('')
                  setMfaCode('')
                  await loadStatus()
                } catch (err) {
                  setAuthError((err as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <label>
                Email Admin
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="admin@domain.com"
                  required
                  autoFocus
                />
              </label>
              <label>
                Password Admin
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Masukkan password admin"
                  required
                />
              </label>
              <label>
                Kode MFA (6 digit)
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={mfaCode}
                  onChange={(e) =>
                    setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  required
                />
              </label>
              {authError && <small className="losses">{authError}</small>}
              <button className="primary wide" disabled={busy}>
                {busy ? 'Memverifikasi…' : 'Masuk Admin'}
              </button>
            </form>
          </section>
        </main>
      </div>
    )
  }

  const activeCount = users.filter((u) => u.status === 'ACTIVE').length

  return (
    <div className="app">
      <header>
        <div className="bar">
          <div className="brand">
            <Emblem />
            Rank<span>Cast</span>
          </div>
          <div className="flex gap-3 items-center">
            <span className="tag">ADMIN MFA</span>
            <a className="btn" href="/dashboard">
              <ExternalLink />
              Dashboard
            </a>
            <button
              onClick={async () => {
                await adminRequest('logout', {}, 'POST').catch(() => {})
                setAdminToken('')
                setStatus({ configured: true, authenticated: false })
              }}
            >
              <LogOut />
              Keluar
            </button>
          </div>
        </div>
      </header>
      <main>
        {msg && (
          <div role="alert" onClick={() => setMsg('')}>
            {msg}
          </div>
        )}
        <div className="row wrap title">
          <div>
            <div className="kicker">
              <ShieldCheck /> PANEL ADMIN RANKCAST
            </div>
            <h1>
              Kelola Kode Akses<span>.</span>
            </h1>
          </div>
          <span className="tag">
            {activeCount} AKTIF / {users.length} TOTAL
          </span>
        </div>

        <div className="columns">
          <div className="stack">
            <section>
              <h2>
                <UserPlus />
                Buat kode akses user
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  setBusy(true)
                  try {
                    const res = await adminRequest<{ user: AdminUser }>(
                      'users',
                      { name, months, note },
                      'POST',
                    )
                    setCreated(res.user)
                    setName('')
                    setNote('')
                    setMsg('Kode akses berhasil dibuat dan tersimpan.')
                    await refreshUsers()
                  } catch (err) {
                    setMsg((err as Error).message)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <label>
                  Nama User / Streamer
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Budi Gaming"
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  Masa berlaku (bulan)
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={months}
                    onChange={(e) =>
                      setMonths(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
                    }
                    required
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 6, 12].map((m) => (
                    <button
                      type="button"
                      key={m}
                      className={months === m ? 'primary' : ''}
                      onClick={() => setMonths(m)}
                    >
                      {m} Bln
                    </button>
                  ))}
                </div>
                <label>
                  Catatan (opsional)
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Paket bulanan / kontak"
                    maxLength={200}
                  />
                </label>
                <button className="primary wide" disabled={busy}>
                  <KeyRound />
                  {busy ? 'Membuat…' : 'Buat Kode Akses'}
                </button>
              </form>
            </section>

            {created && (
              <section>
                <div className="row">
                  <h2>
                    <KeyRound />
                    Kode baru siap dibagikan
                  </h2>
                  <span className="tag">{created.months} BULAN</span>
                </div>
                <p>
                  User <b>{created.name}</b> — berlaku hingga{' '}
                  <b>{fmtDate(created.expiresAt)}</b>.
                </p>
                <div className="copy row">
                  <input
                    readOnly
                    value={created.code}
                    aria-label="Kode akses baru"
                    onClick={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    onClick={() => copyText('new', created.code)}
                  >
                    {copiedId === 'new' ? <Check /> : <Copy />}
                    {copiedId === 'new' ? 'Disalin' : 'Salin'}
                  </button>
                </div>
                <small>
                  Berikan kode di atas ke user untuk masuk di{' '}
                  {location.origin}/dashboard. Semua data rank, riwayat &amp; WS
                  user tersimpan terpisah.
                </small>
              </section>
            )}
          </div>

          <section>
            <div className="row">
              <h2>
                <Users />
                Daftar user terdaftar
              </h2>
              <small>Tersimpan permanen di server/MongoDB</small>
            </div>
            {!users.length && (
              <div className="empty">
                Belum ada kode akses user. Buat kode pertama di panel kiri.
              </div>
            )}
            <div className="stack">
              {users.map((u) => (
                <div key={u.id} className="adminUserCard">
                  <div className="row wrap">
                    <div>
                      <h3>{u.name}</h3>
                      <small>
                        Dibuat {fmtDate(u.createdAt)} · Berakhir{' '}
                        <b>{fmtDate(u.expiresAt)}</b>
                        {u.status === 'ACTIVE'
                          ? ' · Sisa ' + u.daysLeft + ' hari'
                          : ''}
                      </small>
                    </div>
                    <span
                      className={
                        'tag ' +
                        (u.status === 'ACTIVE'
                          ? 'wins'
                          : u.status === 'REVOKED'
                            ? 'losses'
                            : '')
                      }
                    >
                      {u.status === 'ACTIVE'
                        ? 'AKTIF'
                        : u.status === 'EXPIRED'
                          ? 'KEDALUWARSA'
                          : 'DICABUT'}
                    </span>
                  </div>

                  <div className="copy row">
                    <input
                      readOnly
                      value={u.code}
                      aria-label={'Kode ' + u.name}
                      onClick={(e) => e.currentTarget.select()}
                    />
                    <button
                      type="button"
                      onClick={() => copyText(u.id, u.code)}
                    >
                      {copiedId === u.id ? <Check /> : <Copy />}
                      {copiedId === u.id ? 'Disalin' : 'Salin'}
                    </button>
                  </div>

                  {u.summary && u.summary.rank && (
                    <small>
                      Rank terakhir: <b>{u.summary.rank}</b> ★ {u.summary.stars}{' '}
                      · {u.summary.wins}W/{u.summary.losses}L · WS{' '}
                      <b>{u.summary.streak}</b>
                    </small>
                  )}
                  {u.note && <small>Catatan: {u.note}</small>}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const input = prompt(
                          'Perpanjang masa berlaku untuk ' +
                            u.name +
                            ' berapa bulan? (1-60)',
                          '1',
                        )
                        const add = Number(input)
                        if (!input || !Number.isInteger(add) || add < 1 || add > 60)
                          return
                        setBusy(true)
                        try {
                          await adminRequest(
                            'users/' + encodeURIComponent(u.id) + '/extend',
                            { months: add },
                            'POST',
                          )
                          setMsg(
                            'Masa berlaku ' + u.name + ' diperpanjang +' + add + ' bulan.',
                          )
                          await refreshUsers()
                        } catch (err) {
                          setMsg((err as Error).message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      <CalendarPlus />
                      Perpanjang
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        try {
                          await adminRequest(
                            'users/' + encodeURIComponent(u.id),
                            { revoked: !u.revoked },
                            'PATCH',
                          )
                          setMsg(
                            u.revoked
                              ? 'Kode ' + u.name + ' diaktifkan kembali.'
                              : 'Kode ' + u.name + ' dinonaktifkan.',
                          )
                          await refreshUsers()
                        } catch (err) {
                          setMsg((err as Error).message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      {u.revoked ? <RotateCcw /> : <Ban />}
                      {u.revoked ? 'Aktifkan' : 'Nonaktifkan'}
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !confirm(
                            'Hapus user ' +
                              u.name +
                              ' beserta seluruh riwayat & datanya secara permanen?',
                          )
                        )
                          return
                        setBusy(true)
                        try {
                          await adminRequest(
                            'users/' + encodeURIComponent(u.id),
                            {},
                            'DELETE',
                          )
                          setMsg('User ' + u.name + ' dihapus.')
                          if (created?.id === u.id) setCreated(null)
                          await refreshUsers()
                        } catch (err) {
                          setMsg((err as Error).message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      <Trash2 />
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
