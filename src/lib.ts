import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error {
  status: number
  constructor(m: string, status: number) { super(m); this.status = status }
}
export const TOKEN = 'twinkle-token-v1'
export function getToken() { try { return localStorage.getItem(TOKEN) } catch { return null } }
export function setToken(t: string | null) { try { if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN) } catch { /* 저장이 막힌 브라우저 */ } }

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const t = getToken()
  if (t && path.startsWith('play')) headers.Authorization = `Bearer ${t}`
  let res: Response
  try { res = await fetch(`/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000) }) }
  catch { throw new ApiError('서버와 연결이 끊겼어요. 다시 연결하는 중이에요.', 0) }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? '요청을 처리하지 못했어요.', res.status)
  return data
}

/** 일정 간격으로 다시 읽는다. 더 새로운 응답보다 먼저 보낸 응답은 버린다. */
export function usePoll<T>(path: string, ms: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const seq = useRef(0)
  const put = useCallback((d: T) => { seq.current++; setData(d); setError(null) }, [])
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const run = async () => {
      const mine = ++seq.current
      try { const d = await api<T>(path); if (!stop && mine === seq.current) { setData(d); setError(null) } }
      catch (e) { if (!stop && mine === seq.current) setError(e as ApiError) }
      if (!stop) timer = setTimeout(run, ms)
    }
    run()
    return () => { stop = true; clearTimeout(timer) }
  }, [path, ms])
  return { data, error, put }
}

/** 서버 시각에 맞춘 남은 시간(ms). */
export function useRemaining(endsAt: number | null | undefined, serverNow: number | undefined) {
  const [, force] = useState(0)
  const offset = useRef(0)
  useEffect(() => { if (serverNow) offset.current = serverNow - Date.now() }, [serverNow])
  useEffect(() => { const t = setInterval(() => force(x => x + 1), 250); return () => clearInterval(t) }, [])
  return endsAt ? Math.max(0, endsAt - (Date.now() + offset.current)) : 0
}
export const clock = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function go(path: string) { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0) }
export function usePath() {
  const [p, set] = useState(location.pathname)
  useEffect(() => { const f = () => set(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  return p
}
