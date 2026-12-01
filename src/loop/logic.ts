/**
 * 테두리 잇기 (슬리더링크류): 점과 점 사이에 선을 그어 끊기지 않는 고리 하나 만들기.
 * 칸의 숫자 = 그 칸 네 변 중 선이 그어진 개수. 정답은 하나뿐인 판만 냄.
 *
 * 변 번호: 가로 변 h(r, c) = r*n + c  (r 0..n, c 0..n-1)  → 0 .. n(n+1)-1
 *          세로 변 v(r, c) = H + r*(n+1) + c (r 0..n-1, c 0..n) → H .. 2n(n+1)-1
 * 점 번호: r*(n+1) + c (r, c 0..n)
 */

export type Level = 'easy' | 'normal' | 'hard'
export const LEVEL_ORDER: Level[] = ['easy', 'normal', 'hard']
export const LEVELS: Record<Level, { label: string; n: number; keep: number }> = {
  easy: { label: '초급', n: 5, keep: 0.5 },
  normal: { label: '중급', n: 7, keep: 0.36 },
  hard: { label: '고급', n: 10, keep: 0.3 },
}

export interface Puzzle {
  n: number
  /** 칸마다 숫자 (-1 = 숫자 없음) */
  clues: number[]
  /** 정답 고리의 변 번호 (대결 넘기기 공개용) */
  sol?: number[]
}

export interface Geo {
  n: number
  E: number
  /** 변 → 양 끝 점 */
  ev: [number, number][]
  /** 점 → 닿은 변들 */
  ve: number[][]
  /** 칸 → 네 변 */
  ce: number[][]
}

const geoCache = new Map<number, Geo>()
export function geo(n: number): Geo {
  const hit = geoCache.get(n)
  if (hit) return hit
  const H = n * (n + 1), E = 2 * H
  const P = (r: number, c: number) => r * (n + 1) + c
  const ev: [number, number][] = []
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) ev.push([P(r, c), P(r, c + 1)])
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) ev.push([P(r, c), P(r + 1, c)])
  const ve: number[][] = Array.from({ length: (n + 1) * (n + 1) }, () => [])
  ev.forEach(([a, b], e) => { ve[a].push(e); ve[b].push(e) })
  const ce: number[][] = []
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) ce.push([r * n + c, (r + 1) * n + c, H + r * (n + 1) + c, H + r * (n + 1) + c + 1])
  const g = { n, E, ev, ve, ce }
  geoCache.set(n, g)
  return g
}

const rnd = (k: number) => Math.floor(Math.random() * k)
const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

// ───────────────────────── 고리 만들기 ─────────────────────────

/** 구멍 없는 한 덩어리 영역을 무작위로 키우고, 그 둘레를 고리로 */
function randomLoop(n: number, frac: number): number[] {
  const N = n * n
  const inside = new Uint8Array(N)
  const start = (1 + rnd(n - 2)) * n + 1 + rnd(n - 2)
  inside[start] = 1
  let size = 1
  const target = Math.max(3, Math.floor(N * frac))
  const nb = (i: number) => {
    const r = Math.floor(i / n), c = i % n, out: number[] = []
    if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n); if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1)
    return out
  }
  // 바깥(테두리 밖 포함)이 한 덩어리인지 = 구멍 없음
  const outsideConnected = () => {
    const M = n + 2
    const seen = new Uint8Array(M * M)
    const free = (rr: number, cc: number) => rr < 0 || cc < 0 || rr >= n || cc >= n || !inside[rr * n + cc]
    let cnt = 0, total = 0
    for (let rr = -1; rr <= n; rr++) for (let cc = -1; cc <= n; cc++) if (free(rr, cc)) total++
    const st = [0]; seen[0] = 1
    while (st.length) {
      const k = st.pop()!; cnt++
      const rr = Math.floor(k / M) - 1, cc = (k % M) - 1
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const r2 = rr + dr, c2 = cc + dc
        if (r2 < -1 || c2 < -1 || r2 > n || c2 > n) continue
        const k2 = (r2 + 1) * M + c2 + 1
        if (!seen[k2] && free(r2, c2)) { seen[k2] = 1; st.push(k2) }
      }
    }
    return cnt === total
  }
  const members = [start]
  for (let t = 0; size < target && t < N * 60; t++) {
    const from = members[rnd(members.length)]
    const opts = nb(from).filter((i) => !inside[i])
    if (!opts.length) continue
    const j = opts[rnd(opts.length)]
    inside[j] = 1
    if (!outsideConnected()) { inside[j] = 0; continue }
    members.push(j); size++
  }
  const g = geo(n)
  const H = n * (n + 1)
  const ins = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && inside[r * n + c] === 1
  const on: number[] = []
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) if (ins(r - 1, c) !== ins(r, c)) on.push(r * n + c)
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) if (ins(r, c - 1) !== ins(r, c)) on.push(H + r * (n + 1) + c)
  void g
  return on
}

// ───────────────────────── 풀이기 (답 개수 세기) ─────────────────────────

/** 답을 최대 limit 개까지 센다. clues 의 -1 은 숫자 없음. 탐색이 budget 을 넘으면 '하나라고 장담 못 함' = limit 반환 */
export function countSolutions(n: number, clues: number[], limit = 2, budget = 3000): number {
  const g = geo(n)
  const E = g.E
  const val = new Int8Array(E).fill(-1)
  let found = 0, nodes = 0

  const propagate = (v: Int8Array): boolean => {
    let changed = true
    while (changed) {
      changed = false
      for (let p = 0; p < g.ve.length; p++) {
        const es = g.ve[p]
        let on = 0, un = 0
        for (const e of es) { if (v[e] === 1) on++; else if (v[e] === -1) un++ }
        if (on > 2 || (on === 1 && un === 0)) return false
        if (un === 0) continue
        if (on === 2 || (on === 0 && un === 1)) { for (const e of es) if (v[e] === -1) v[e] = 0; changed = true }
        else if (on === 1 && un === 1) { for (const e of es) if (v[e] === -1) v[e] = 1; changed = true }
      }
      for (let c = 0; c < clues.length; c++) {
        const k = clues[c]
        if (k < 0) continue
        let on = 0, un = 0
        for (const e of g.ce[c]) { if (v[e] === 1) on++; else if (v[e] === -1) un++ }
        if (on > k || on + un < k) return false
        if (un === 0) continue
        if (on === k) { for (const e of g.ce[c]) if (v[e] === -1) v[e] = 0; changed = true }
        else if (on + un === k) { for (const e of g.ce[c]) if (v[e] === -1) v[e] = 1; changed = true }
      }
      if (changed) continue
      // 작은 고리 막기: 같은 선 조각의 두 끝을 잇는 변은, 다른 선이 남아 있으면 그을 수 없음
      const par = new Int32Array(g.ve.length)
      for (let i = 0; i < par.length; i++) par[i] = i
      const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x] } return x }
      let total = 0
      for (let e = 0; e < E; e++) if (v[e] === 1) { total++; const [a, b] = g.ev[e]; par[find(a)] = find(b) }
      if (total === 0) break
      const size = new Int32Array(g.ve.length)
      for (let e = 0; e < E; e++) if (v[e] === 1) size[find(g.ev[e][0])]++
      for (let e = 0; e < E; e++) {
        if (v[e] !== -1) continue
        const [a, b] = g.ev[e]
        const ra = find(a)
        if (ra === find(b) && size[ra] < total) { v[e] = 0; changed = true }
      }
    }
    return true
  }

  /** 닫힌 고리가 생겼으면: 그게 유일한 선이어야 하고 답이어야 함. 반환 0 = 계속, 1 = 답, -1 = 모순 */
  const loopCheck = (v: Int8Array): number => {
    const seen = new Uint8Array(E)
    let comps = 0, closed = false, total = 0
    for (let e = 0; e < E; e++) if (v[e] === 1) total++
    for (let e0 = 0; e0 < E; e0++) {
      if (v[e0] !== 1 || seen[e0]) continue
      comps++
      // 이 덩어리를 따라가며 끝(차수 1 점)이 있는지
      const st = [e0]; seen[e0] = 1
      let open = false
      while (st.length) {
        const e = st.pop()!
        for (const p of g.ev[e]) {
          let deg = 0
          for (const f of g.ve[p]) if (v[f] === 1) { deg++; if (!seen[f]) { seen[f] = 1; st.push(f) } }
          if (deg < 2) open = true
        }
      }
      if (!open) closed = true
    }
    if (!closed) return 0
    if (comps > 1) return -1
    // 고리 하나 완성: 나머지 변은 다 없음, 숫자 확인
    for (let c = 0; c < clues.length; c++) {
      if (clues[c] < 0) continue
      let on = 0
      for (const e of g.ce[c]) if (v[e] === 1) on++
      if (on !== clues[c]) return -1
    }
    void total
    return 1
  }

  const pick = (v: Int8Array): number => {
    // 선 끝(차수 1 점)에 붙은 미정 변을 먼저
    for (let p = 0; p < g.ve.length; p++) {
      let on = 0, cand = -1
      for (const e of g.ve[p]) { if (v[e] === 1) on++; else if (v[e] === -1) cand = e }
      if (on === 1 && cand >= 0) return cand
    }
    for (let e = 0; e < E; e++) if (v[e] === -1) return e
    return -1
  }

  const dfs = (v: Int8Array) => {
    if (found >= limit) return
    if (++nodes > budget) { found = limit; return }
    if (!propagate(v)) return
    const lc = loopCheck(v)
    if (lc === -1) return
    if (lc === 1) { found++; return }
    const e = pick(v)
    if (e < 0) return // 미정 없음 + 고리 없음 = 답 아님
    for (const x of [1, 0]) {
      const w = v.slice()
      w[e] = x
      dfs(w)
      if (found >= limit) return
    }
  }
  dfs(val)
  return found
}

// ───────────────────────── 판 만들기 ─────────────────────────

/** 무작위 고리 → 숫자 전부 → 답이 하나로 남는 한 숫자를 하나씩 지움 */
export function generate(level: Level): Puzzle {
  const { n, keep } = LEVELS[level]
  const g = geo(n)
  for (;;) {
    const sol = randomLoop(n, 0.45 + Math.random() * 0.2)
    if (sol.length < n * 2) continue
    const on = new Uint8Array(g.E)
    sol.forEach((e) => { on[e] = 1 })
    const clues = g.ce.map((es) => es.reduce((s, e) => s + on[e], 0))
    if (countSolutions(n, clues) !== 1) continue
    const minKeep = Math.floor(n * n * keep)
    let left = n * n
    for (const c of shuffle(clues.map((_, i) => i))) {
      if (left <= minKeep) break
      const k = clues[c]
      clues[c] = -1
      if (countSolutions(n, clues) !== 1) clues[c] = k
      else left--
    }
    return { n, clues, sol }
  }
}

/** 대결용 판 묶음 */
export function battleBoards(level: Level, k = 8): { puzzles: { n: number; clues: number[] }[]; answers: number[][] } {
  const puzzles: { n: number; clues: number[] }[] = []
  const answers: number[][] = []
  for (let i = 0; i < k; i++) {
    const p = generate(level)
    puzzles.push({ n: p.n, clues: p.clues })
    answers.push(p.sol ?? [])
  }
  return { puzzles, answers }
}

// ───────────────────────── 플레이 ─────────────────────────

/** 변 상태: 0 빈칸, 1 선, 2 × */
export type Marks = number[]

export function cellCount(p: Puzzle, marks: Marks, c: number) {
  return geo(p.n).ce[c].reduce((s, e) => s + (marks[e] === 1 ? 1 : 0), 0)
}

/** 맞은 숫자 수 · 전체 숫자 수 · 완성 여부 (고리 하나 + 숫자 전부 맞음) */
export function check(p: Puzzle, marks: Marks) {
  const g = geo(p.n)
  let ok = 0, total = 0, raw = 0
  p.clues.forEach((k, c) => {
    if (k < 0) return
    total++
    if (cellCount(p, marks, c) === k) { raw++; if (clueDone(p, marks, c)) ok++ }
  })
  const onEdges: number[] = []
  marks.forEach((m, e) => { if (m === 1) onEdges.push(e) })
  let solved = false
  if (raw === total && onEdges.length >= 4) {
    // 모든 점 차수 0 또는 2, 한 덩어리
    let good = true
    for (const es of g.ve) { const d = es.reduce((s, e) => s + (marks[e] === 1 ? 1 : 0), 0); if (d !== 0 && d !== 2) { good = false; break } }
    if (good) {
      const seen = new Set<number>([onEdges[0]])
      const st = [onEdges[0]]
      while (st.length) {
        const e = st.pop()!
        for (const pt of g.ev[e]) for (const f of g.ve[pt]) if (marks[f] === 1 && !seen.has(f)) { seen.add(f); st.push(f) }
      }
      solved = seen.size === onEdges.length
    }
  }
  return { ok, total, solved, lines: onEdges.length, pct: total ? Math.round((ok / total) * 100) : 0 }
}

/** 화면에 '맞음'(회색)으로 보일지: 개수가 맞고, 0 이면 네 변이 모두 × 로 정리됐을 때 */
export function clueDone(p: Puzzle, marks: Marks, c: number) {
  const k = p.clues[c]
  if (k < 0 || cellCount(p, marks, c) !== k) return false
  return k > 0 || geo(p.n).ce[c].every((e) => marks[e] === 2)
}

/** 점 p 의 선 개수 (3 이상이면 빨갛게) */
export function pointDegree(p: Puzzle, marks: Marks, pt: number) {
  return geo(p.n).ve[pt].reduce((s, e) => s + (marks[e] === 1 ? 1 : 0), 0)
}
