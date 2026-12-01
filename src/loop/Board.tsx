import { useEffect, useRef, useState } from 'react'
import { cellCount, clueDone, geo, pointDegree, type Marks, type Puzzle } from './logic'

export const MARGIN = 14

/** 판 그림 (혼자·대결·정답 공개) */
export function LoopSvg({ p, marks, cs, done, handlers, svgRef, lineColor = '#1f4e9c', cursor = null, pen = false, overlay }: {
  p: Puzzle; marks: Marks; cs: number; done?: boolean; handlers?: React.SVGProps<SVGSVGElement>; svgRef?: React.RefObject<SVGSVGElement>; lineColor?: string
  /** 키보드 커서(점 번호)와 펜 내림 여부 */
  cursor?: number | null; pen?: boolean
  /** 비교 보기: 변마다 색 (있으면 선은 이걸로 그림, × 는 marks 그대로) */
  overlay?: ({ color: string; dash?: boolean } | null)[]
}) {
  const n = p.n, m = MARGIN, g = geo(n)
  const W = n * cs + 2 * m
  const col = done ? '#217346' : lineColor
  const sw = Math.max(4, cs * 0.12)
  const xy = (pt: number) => [m + (pt % (n + 1)) * cs, m + Math.floor(pt / (n + 1)) * cs]
  return (
    <svg ref={svgRef} className={'lp-board' + (done ? ' done' : '') + (handlers ? '' : ' ro')} width={W} height={W} onContextMenu={(e) => e.preventDefault()} {...handlers}>
      <rect width={W} height={W} fill="#fff" />
      {p.clues.map((k, c) => {
        if (k < 0) return null
        const cnt = cellCount(p, marks, c)
        const fill = cnt > k ? '#d93025' : clueDone(p, marks, c) ? '#a7afb8' : '#222'
        return <text key={c} x={m + (c % n) * cs + cs / 2} y={m + Math.floor(c / n) * cs + cs / 2 + cs * 0.17} textAnchor="middle" fontSize={cs * 0.48} fontWeight={700} fill={fill}>{k}</text>
      })}
      {overlay && overlay.map((o, e) => {
        if (!o) return null
        const [a, b] = g.ev[e]
        const [x1, y1] = xy(a), [x2, y2] = xy(b)
        return <line key={'o' + e} x1={x1} y1={y1} x2={x2} y2={y2} stroke={o.color} strokeWidth={o.dash ? sw * 0.7 : sw} strokeLinecap="round" strokeDasharray={o.dash ? `${sw * 1.2} ${sw * 1.1}` : undefined} />
      })}
      {marks.map((v, e) => {
        if (!v || (overlay && v === 1)) return null
        const [a, b] = g.ev[e]
        const [x1, y1] = xy(a), [x2, y2] = xy(b)
        if (v === 1) return <line key={e} x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={sw} strokeLinecap="round" />
        return <text key={e} x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 5} textAnchor="middle" fontSize={Math.max(12, cs * 0.3)} fontWeight={700} fill="#c0392b">×</text>
      })}
      {Array.from({ length: (n + 1) * (n + 1) }, (_, pt) => {
        const [x, y] = xy(pt)
        const bad = pointDegree(p, marks, pt) > 2
        return <circle key={pt} cx={x} cy={y} r={bad ? sw * 0.8 : Math.max(2.5, cs * 0.06)} fill={bad ? '#d93025' : '#333'} />
      })}
      {cursor !== null && (() => {
        const [x, y] = xy(cursor)
        return <circle cx={x} cy={y} r={Math.max(8, cs * 0.2)} fill={pen ? 'rgba(33,115,70,.35)' : 'none'} stroke="#217346" strokeWidth={3} strokeDasharray={pen ? '' : '4 3'} pointerEvents="none" />
      })()}
    </svg>
  )
}

/** 클릭 = 선 ↔ 없음 · 우클릭/길게 누르기 = × · 드래그로 여러 변 · 되돌리기 */
export function useLoopPlay({ p, marks, setMarks, cs, enabled, resetKey }: {
  p: Puzzle | null; marks: Marks; setMarks: (fn: (m: Marks) => Marks) => void; cs: number; enabled: boolean; resetKey: string
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const undo = useRef<Marks[]>([])
  const [undoN, setUndoN] = useState(0)
  const drag = useRef<{ target: number; last: number } | null>(null)
  const press = useRef<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [cursor, setCursor] = useState<number | null>(null) // 키보드 커서 = 점 번호
  const [pen, setPen] = useState(false)

  useEffect(() => { undo.current = []; setUndoN(0); drag.current = null; setCursor(null); setPen(false) }, [resetKey])
  useEffect(() => { if (!enabled) setPen(false) }, [enabled])

  const edgeAt = (ev: { clientX: number; clientY: number }) => {
    if (!svgRef.current || !p) return null
    const n = p.n, H = n * (n + 1)
    const r0 = svgRef.current.getBoundingClientRect()
    const gx = (ev.clientX - r0.left - MARGIN) / cs, gy = (ev.clientY - r0.top - MARGIN) / cs
    const hr = Math.round(gy), hc = Math.floor(gx), dh = Math.abs(gy - hr)
    const vc = Math.round(gx), vr = Math.floor(gy), dv = Math.abs(gx - vc)
    const okH = hr >= 0 && hr <= n && hc >= 0 && hc < n, okV = vc >= 0 && vc <= n && vr >= 0 && vr < n
    if (okH && (!okV || dh <= dv) && dh < 0.4) return hr * n + hc
    if (okV && dv < 0.4) return H + vr * (n + 1) + vc
    return null
  }
  const apply = (e: number, target: number) => setMarks((m) => (m[e] === target ? m : m.map((v, i) => (i === e ? target : v))))
  const begin = (e: number, x: boolean) => {
    undo.current.push(marks)
    if (undo.current.length > 200) undo.current.shift()
    setUndoN(undo.current.length)
    const target = x ? (marks[e] === 2 ? 0 : 2) : (marks[e] === 1 ? 0 : 1)
    drag.current = { target, last: e }
    apply(e, target)
  }
  const handlers: React.SVGProps<SVGSVGElement> = {
    onPointerDown: (ev) => {
      if (!enabled) return
      setPen(false)
      const e = edgeAt(ev)
      if (e === null) return
      ;(ev.target as Element).setPointerCapture?.(ev.pointerId)
      if (ev.pointerType === 'touch') {
        // 길게 누르면 ×
        const before = marks
        begin(e, false)
        if (press.current) window.clearTimeout(press.current)
        press.current = window.setTimeout(() => {
          if (drag.current && drag.current.last === e) { setMarks(() => before.map((v, i) => (i === e ? (before[e] === 2 ? 0 : 2) : v))); drag.current = null }
        }, 450)
        return
      }
      begin(e, ev.button === 2)
    },
    onPointerMove: (ev) => {
      const e = edgeAt(ev)
      setHover(e)
      if (!drag.current || e === null || e === drag.current.last || !enabled) return
      if (press.current) { window.clearTimeout(press.current); press.current = null }
      drag.current.last = e
      apply(e, drag.current.target)
    },
    onPointerUp: () => { drag.current = null; if (press.current) { window.clearTimeout(press.current); press.current = null } },
    onPointerCancel: () => { drag.current = null },
    onPointerLeave: () => setHover(null),
  }
  const doUndo = () => { const prev = undo.current.pop(); setUndoN(undo.current.length); if (prev && enabled) setMarks(() => prev) }
  const reset = () => { if (!enabled) return; undo.current.push(marks); setUndoN(undo.current.length); setMarks((m) => m.map(() => 0)) }

  const pushUndo = () => { undo.current.push(marks); if (undo.current.length > 200) undo.current.shift(); setUndoN(undo.current.length) }

  // 키보드: 방향키 = 점 이동 · Space = 펜 내리기/올리기 (내린 채 이동하면 선, 그은 선으로 되돌아가면 지움) · Shift+방향키 = 그 방향 변에 × · Ctrl+Z
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyRef.current = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return }
    if (!p || !enabled) return
    const n = p.n
    const d = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, number[]>)[e.key]
    if (d) {
      e.preventDefault()
      if (cursor === null) { setCursor(0); return }
      const x = cursor % (n + 1) + d[0], y = Math.floor(cursor / (n + 1)) + d[1]
      if (x < 0 || y < 0 || x > n || y > n) return
      const next = y * (n + 1) + x
      const g = geo(n)
      const edge = g.ve[cursor].find((ed) => g.ve[next].includes(ed))
      if (edge === undefined) return
      setHover(edge)
      if (e.shiftKey) { pushUndo(); apply(edge, marks[edge] === 2 ? 0 : 2); return }
      if (pen) apply(edge, marks[edge] === 1 ? 0 : 1)
      setCursor(next)
    } else if (e.key === ' ') {
      e.preventDefault()
      if (cursor === null) { setCursor(0); return }
      if (!pen) pushUndo()
      setPen(!pen)
    }
  }
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])

  return { svgRef, handlers, undo: doUndo, canUndo: undoN > 0, reset, hover, cursor, pen }
}

export function useLoopCellSize(n: number, sideW: number) {
  const pick = () => {
    const availW = window.innerWidth - (window.innerWidth > 900 ? sideW : 70)
    const availH = window.innerHeight - 320
    return Math.max(30, Math.min(60, Math.floor(Math.min(availW, availH) / n)))
  }
  const [cs, setCs] = useState(pick)
  useEffect(() => { const f = () => setCs(pick()); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [n, sideW]) // eslint-disable-line react-hooks/exhaustive-deps
  return cs
}
