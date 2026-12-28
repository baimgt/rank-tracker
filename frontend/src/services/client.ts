import { useEffect, useState, useRef } from 'react'
import { io } from 'socket.io-client'
import type { Snapshot, Panel, Cue, Mode } from '../../../shared/src/types'
const TOKEN_KEY = 'rankcast-auth-token'
export function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}
export function setToken(token: string) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}
function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { 'X-RankCast-Auth': token } : {}
}
export type AuthState = {
  required: boolean
  authenticated: boolean
  overlayKey?: string
}
export async function authStatus(): Promise<AuthState> {
  const res = await fetch('/api/auth/status', { headers: authHeaders() })
  if (!res.ok) throw Error('Gagal memeriksa status akses.')
  return res.json()
}
export async function unlock(password: string): Promise<void> {
  const res = await fetch('/api/auth/unlock', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RankCast': 'dashboard',
    },
    body: JSON.stringify({ password }),
  })
  const data = (await res.json()) as {
    ok?: boolean
    token?: string
    error?: string
  }
  if (!res.ok) throw Error(data.error || 'Password dashboard salah.')
  if (data.token) setToken(data.token)
}
export async function lock(): Promise<void> {
  setToken('')
  await fetch('/api/auth/lock', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RankCast': 'dashboard',
    },
    body: '{}',
  }).catch(() => {})
}
export async function request<T>(
  mode: Mode,
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch(
    '/api/' + path + (path.includes('?') ? '&' : '?') + 'mode=' + mode,
    {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-RankCast': 'dashboard',
        ...authHeaders(),
      },
      body: JSON.stringify(body),
    },
  )
  const data = await res.json()
  if (res.status === 401 && data?.authRequired) {
    setToken('')
    window.dispatchEvent(new Event('rankcast:unauthorized'))
  }
  if (!res.ok) throw Error(data.error)
  return data
}
export function useStream(
  mode: Mode,
  panel: boolean,
  enabled = true,
  overlayKey = '',
) {
  const [data, set] = useState<Snapshot | Panel>()
  const [cue, play] = useState<Cue>()
  const [offline, disconnect] = useState(false)
  const version = useRef(-1),
    skip = useRef(true)
  useEffect(() => {
    if (!enabled) {
      set(undefined)
      play(undefined)
      disconnect(false)
      return
    }
    let live = true
    version.current = -1
    set(undefined)
    play(undefined)
    const socket = io('/' + mode, {
      transports: ['websocket'],
      forceNew: true,
      auth: { token: getToken(), key: overlayKey },
    })
    async function change(s: Snapshot) {
      if (!live || s.revision < version.current) return
      skip.current = version.current < 0 || s.revision !== version.current + 1
      version.current = s.revision
      if (!panel) set(s)
      else
        try {
          const p = await request<Panel>(mode, 'status')
          if (live && p.revision >= version.current) {
            set(p)
            version.current = p.revision
          }
        } catch {
          if (live) disconnect(true)
        }
    }
    socket.on('connect', () => {
      version.current = -1
      disconnect(false)
      play(undefined)
    })
    socket.on('state:snapshot', change)
    socket.on('animation:play', (c: Cue) => {
      if (!skip.current && c.revision === version.current) play(c)
    })
    const fail = () => disconnect(true)
    socket.on('disconnect', fail)
    socket.on('connect_error', fail)
    return () => {
      live = false
      socket.disconnect()
    }
  }, [mode, panel, enabled, overlayKey])
  return { data: data?.mode === mode ? data : undefined, cue, offline }
}
export type Act = (
  path: string,
  body?: unknown,
  method?: string,
) => Promise<boolean>
export async function download(mode: Mode, path: string, filename: string) {
  if (!confirm('Ekspor data ini ke komputer?')) return
  const res = await fetch('/api/export?mode=' + mode + '&' + path, {
    headers: { 'X-RankCast': 'dashboard', ...authHeaders() },
  })
  if (!res.ok) {
    alert('Ekspor gagal. Pastikan sesi tersedia.')
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await res.blob())
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
