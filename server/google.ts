// Google이 서명한 ID 토큰을 확인한다. 비밀 키는 필요 없다.
import { createPublicKey, verify, type KeyObject } from 'node:crypto'

export interface GoogleUser { sub: string; email: string }
let keys = new Map<string, KeyObject>()
let until = 0
let tried = 0
async function key(kid: string) {
  const now = Date.now()
  // 모르는 kid가 오면 새로 받되, 거짓 토큰으로 계속 부르지 못하게 1분에 한 번만 한다.
  if (now > until || (!keys.has(kid) && now - tried > 60_000)) {
    tried = now
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(5000) })
    if (!r.ok) throw new Error(`Google 인증서를 받지 못함 (${r.status})`)
    const { keys: list } = await r.json() as { keys: { kid: string; kty: string; n: string; e: string }[] }
    keys = new Map(list.map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })]))
    until = now + 3600_000
  }
  return keys.get(kid)
}
const part = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'))

/** 믿을 수 없는 토큰이면 null */
export async function verifyGoogle(token: string, clientId: string): Promise<GoogleUser | null> {
  const p = token.split('.')
  if (p.length !== 3) return null
  let head: any, c: any
  try { head = part(p[0]); c = part(p[1]) } catch { return null }
  if (head?.alg !== 'RS256' || typeof head.kid !== 'string') return null
  const k = await key(head.kid)
  if (!k || !verify('RSA-SHA256', Buffer.from(`${p[0]}.${p[1]}`), k, Buffer.from(p[2], 'base64url'))) return null
  if (c?.aud !== clientId || !['https://accounts.google.com', 'accounts.google.com'].includes(c.iss)) return null
  if (typeof c.exp !== 'number' || c.exp * 1000 <= Date.now()) return null
  if (c.email_verified !== true || typeof c.email !== 'string' || typeof c.sub !== 'string' || !c.sub) return null
  return { sub: c.sub, email: c.email.toLowerCase() }
}
