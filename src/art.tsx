import type { ReactNode } from 'react'
import { go } from './lib.ts'

const I: Record<string, ReactNode> = {
  strand: <><path d="M4 14q20 18 40 0" fill="none" stroke="#121816" strokeWidth="3" /><circle cx="12" cy="25" r="5" fill="#ffc145" /><circle cx="24" cy="29" r="5" fill="#ff7a85" /><circle cx="36" cy="25" r="5" fill="#7cc6e8" /></>,
  bellbox: <><path d="M6 22h36v20H6z" fill="#c2202f" /><path d="M4 16h40v8H4z" fill="#e2506a" /><path d="M24 4c6 0 8 5 8 12H16c0-7 2-12 8-12z" fill="#cfd9e6" /><circle cx="24" cy="18" r="3" fill="#121816" /></>,
  topstar: <path d="m24 3 6 14 15 1-11 10 4 15-14-8-14 8 4-15L3 18l15-1z" fill="#ffc145" />,
  album: <><circle cx="24" cy="27" r="16" fill="#7cc6e8" /><path d="M20 5h8v7h-8z" fill="#121816" /><path d="M10 27q14-10 28 0" fill="none" stroke="#fff" strokeWidth="4" /></>,
  cord: <><path d="M4 36c12 0 8-20 20-20h6" fill="none" stroke="#121816" strokeWidth="4" /><path d="M28 9h9v14h-9z" fill="#0b6b4b" /><path d="M37 12h7M37 20h7" stroke="#121816" strokeWidth="3" /></>,
  socket: <><rect x="5" y="15" width="38" height="19" rx="5" fill="#0b6b4b" />{[13, 24, 35].map(x => <g key={x}><circle cx={x} cy="24.5" r="4.5" fill="#fff" /><path d={`M${x - 1.5} 23v3m3-3v3`} stroke="#121816" strokeWidth="1.5" /></g>)}</>,
  musicbox: <><rect x="6" y="24" width="30" height="18" rx="2" fill="#7a4b35" /><path d="M36 33h7v-7" fill="none" stroke="#121816" strokeWidth="3" /><path d="M17 21V6l12-2v14" fill="none" stroke="#121816" strokeWidth="3" /><circle cx="14" cy="21" r="4" fill="#c2202f" /><circle cx="26" cy="18" r="4" fill="#c2202f" /></>,
  windmill: <><path d="m20 44 3-22h2l3 22z" fill="#7a4b35" />{[0, 90, 180, 270].map(a => <path key={a} d="M24 20 20 4h9z" fill="#7cc6e8" transform={`rotate(${a + 30} 24 20)`} />)}<circle cx="24" cy="20" r="3.5" fill="#121816" /></>,
  calendar: <><rect x="6" y="8" width="36" height="34" rx="3" fill="#c2202f" />{[0, 1, 2].flatMap(r => [0, 1, 2].map(k => <rect key={`${r}${k}`} x={10 + k * 10} y={12 + r * 10} width="8" height="7" fill={r + k === 2 ? '#ffc145' : '#fff'} />))}</>,
  garland: <><path d="M6 40 24 6l18 34z" fill="#0b6b4b" /><path d="M14 26q10 7 20 0M10 35q14 8 28 0" fill="none" stroke="#ffc145" strokeWidth="3" /></>,
  sled: <><path d="M4 38h34c6 0 6-8 2-9" fill="none" stroke="#121816" strokeWidth="3" /><path d="M6 24h32v6H6z" fill="#c2202f" /><path d="M13 30v8M30 30v8" stroke="#121816" strokeWidth="3" /></>,
  lantern: <><path d="M17 12q7-12 14 0" fill="none" stroke="#121816" strokeWidth="3" /><path d="M13 12h22v5H13zM13 38h22v5H13z" fill="#121816" /><path d="M15 17h18v21H15z" fill="#ffe3a1" /><path d="M24 21c5 6 4 12 0 13-4-1-5-7 0-13z" fill="#f08a24" /></>,
  carol: <><circle cx="15" cy="16" r="7" fill="#f3c9a5" /><circle cx="33" cy="16" r="7" fill="#d9a47c" /><path d="M5 42c0-12 4-17 10-17s9 5 9 17z" fill="#c2202f" /><path d="M24 42c0-12 3-17 9-17s10 5 10 17z" fill="#0b6b4b" /></>,
  cookies: <><circle cx="19" cy="27" r="14" fill="#c98a4b" /><circle cx="34" cy="18" r="10" fill="#e0ab6b" />{[[14, 23], [22, 31], [20, 21], [34, 15], [36, 22]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.2" fill="#6b3d22" />)}</>,
  race: <><path d="M2 44 44 14v30z" fill="#cfe1ef" /><path d="m12 30 18-13 3 4-18 13z" fill="#c2202f" /><path d="m27 10 11-5v8l-11 5z" fill="#ffc145" /><path d="M27 8v14" stroke="#121816" strokeWidth="2.5" /></>,
  socks: <><path d="M8 5h13v20l6 8c3 6-6 11-10 6L8 28z" fill="#c2202f" /><path d="M8 5h13v7H8z" fill="#fff" /><path d="M27 5h13v23l5 7c2 5-6 8-9 4l-9-11z" fill="#7cc6e8" /><path d="M27 5h13v7H27z" fill="#121816" /></>,
  bells: <><path d="M15 8c8 0 8 8 11 18H4C7 16 7 8 15 8z" fill="#ffc145" /><path d="M33 18c8 0 8 8 11 18H22c3-10 3-18 11-18z" fill="#e59d1c" /><circle cx="15" cy="29" r="3.5" fill="#121816" /><circle cx="33" cy="39" r="3.5" fill="#121816" /></>,
  dark: <><rect x="10" y="4" width="28" height="40" rx="4" fill="#121816" /><rect x="18" y="12" width="12" height="24" rx="6" fill="#7482ad" /><circle cx="24" cy="30" r="5" fill="#ffc145" /></>,
}
export function CardIcon({ id }: { id: string }) { return <svg className="card-icon" viewBox="0 0 48 48" aria-hidden="true">{I[id]}</svg> }

export function CloseIcon() { return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" /></svg> }

export function Link({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return <a href={to} className={className} onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(to) } }}>{children}</a>
}
