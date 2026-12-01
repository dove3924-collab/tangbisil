/**
 * 링크업: 같은 글자 둘을 선으로 잇기. 선끼리 겹치면 안 됨(다리 칸만 십자 교차 가능), 막힌 칸은 못 지나감.
 * 빈칸은 남아도 되고, 모든 쌍을 이으면 완료.
 */

export type Level = 'easy' | 'normal' | 'hard'
export const LEVEL_ORDER: Level[] = ['easy', 'normal', 'hard']
export const LEVELS: Record<Level, { label: string; n: number; pairs: [number, number]; bridges: number; blockRate: number; orders: number }> = {
  easy: { label: '초급', n: 6, pairs: [4, 5], bridges: 0, blockRate: 0.35, orders: 2 },
  normal: { label: '중급', n: 8, pairs: [5, 6], bridges: 1, blockRate: 0.4, orders: 4 },
  hard: { label: '고급', n: 10, pairs: [7, 8], bridges: 2, blockRate: 0.45, orders: 8 },
}

export const COLORS = ['#e5484d', '#3e7bfa', '#2f9e44', '#f08c00', '#8e5bd9', '#0c9fae', '#e64980', '#8d6e63', '#5c6bc0']
export const LETTERS = 'ABCDEFGHI'
export const DEPTS = ['기획팀', '재무팀', '인사팀', '영업팀', '개발팀', '총무팀', '마케팅팀', '법무팀', '구매팀']

export interface Puzzle {
  n: number
  /** 색마다 끝점 두 칸 */
  ends: [number, number][]
  /** 막힌 칸 */
  blocks?: number[]
  /** 다리 칸 (가로 한 선 + 세로 한 선이 교차 가능) */
  bridges?: number[]
  /** 정답 경로 하나 (대결 넘기기 때 공개용) */
  sol?: number[][]
}

/** 플레이 상태: 색마다 한쪽 끝점에서 시작하는 칸 목록 */
export type Paths = number[][]

const rnd = (k: number) => Math.floor(Math.random() * k)
const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

function neighbors(n: number, i: number) {
  const x = i % n, y = Math.floor(i / n), r: number[] = []
  if (y > 0) r.push(i - n)
  if (x < n - 1) r.push(i + 1)
  if (y < n - 1) r.push(i + n)
  if (x > 0) r.push(i - 1)
  return r
}
export const adjacent = (n: number, a: number, b: number) => neighbors(n, a).includes(b)
export const isBlock = (p: Puzzle, i: number) => !!p.blocks?.includes(i)
export const isBridge = (p: Puzzle, i: number) => !!p.bridges?.includes(i)

// ───────────────────────── 판 만들기 ─────────────────────────

/** 빈 칸을 따라 무작위로 길게 뻗기 (곧게 가는 경향 약간) */
function grow(n: number, path: number[], free: (i: number) => boolean, target: number, oneEnd = false) {
  let stuck = 0
  while (path.length < target && stuck < 2) {
    if (!oneEnd && Math.random() < 0.5) path.reverse()
    const last = path[path.length - 1], prev = path[path.length - 2]
    const opts = shuffle(neighbors(n, last).filter((i) => free(i) && !path.includes(i)))
    if (opts.length === 0) { stuck++; continue }
    stuck = 0
    // 꺾이는 쪽을 조금 더 좋아해서 구불구불하게
    let pick = opts[0]
    if (prev !== undefined && opts.length > 1 && Math.random() < 0.55) {
      const turn = opts.find((o) => o - last !== last - prev)
      if (turn !== undefined) pick = turn
    }
    path.push(pick)
  }
  return path
}

/** 다리를 지날 때는 곧게: (칸, 다리 위에서의 방향) 상태로 BFS */
function route(p: Puzzle, from: number, to: number, used: Uint8Array, bridgeUse: Map<number, Set<'h' | 'v'>>) {
  const n = p.n
  const key = (i: number, d: number) => i * 5 + d // d: 0 = 일반, 1..4 = 다리 위 진행 방향
  const prev = new Map<number, number>()
  const start = key(from, 0)
  const q = [start]
  prev.set(start, -1)
  const dirs = [-n, 1, n, -1]
  while (q.length) {
    const s = q.shift()!
    const i = Math.floor(s / 5), d = s % 5
    const steps = d ? [d - 1] : [0, 1, 2, 3]
    for (const di of steps) {
      const delta = dirs[di]
      const j = i + delta
      if (j < 0 || j >= n * n) continue
      if ((delta === 1 || delta === -1) && Math.floor(j / n) !== Math.floor(i / n)) continue
      if (j === to) {
        prev.set(key(j, 0), s)
        const out: number[] = []
        let cur = key(j, 0)
        while (cur !== -1) { out.push(Math.floor(cur / 5)); cur = prev.get(cur)! }
        return out.reverse()
      }
      let ns: number
      if (isBridge(p, j)) {
        const o = delta === 1 || delta === -1 ? 'h' : 'v'
        if (bridgeUse.get(j)?.has(o)) continue
        ns = key(j, di + 1)
      } else {
        if (used[j]) continue
        ns = key(j, 0)
      }
      if (prev.has(ns)) continue
      prev.set(ns, s)
      q.push(ns)
    }
  }
  return null
}

/** 각 쌍을 가장 짧은 길로 차례로 이었을 때 다 이어지면 = 너무 쉬운 판 */
function greedySolves(p: Puzzle, order: number[]) {
  const used = new Uint8Array(p.n * p.n)
  p.blocks?.forEach((i) => { used[i] = 1 })
  p.ends.forEach(([a, b]) => { used[a] = 1; used[b] = 1 })
  const bridgeUse = new Map<number, Set<'h' | 'v'>>()
  for (const c of order) {
    const [a, b] = p.ends[c]
    const r = route(p, a, b, used, bridgeUse)
    if (!r) return false
    for (let k = 1; k < r.length - 1; k++) {
      const i = r[k]
      if (isBridge(p, i)) {
        const o = Math.abs(i - r[k - 1]) === 1 ? 'h' : 'v'
        if (!bridgeUse.has(i)) bridgeUse.set(i, new Set())
        bridgeUse.get(i)!.add(o)
      } else used[i] = 1
    }
  }
  return true
}

function tryGenerate(level: Level): Puzzle | null {
  const L = LEVELS[level], n = L.n, N = n * n
  const k = L.pairs[0] + rnd(L.pairs[1] - L.pairs[0] + 1)
  const occ = new Int16Array(N).fill(-1) // -1 빈칸, -2 다리, 그 외 색
  const paths: number[][] = []
  const bridges: number[] = []

  // 다리: 가장자리에서 떨어진 칸, 서로 떨어지게
  for (let t = 0; bridges.length < L.bridges && t < 200; t++) {
    const x = 1 + rnd(n - 2), y = 1 + rnd(n - 2), b = y * n + x
    if (bridges.some((o) => Math.abs((o % n) - x) + Math.abs(Math.floor(o / n) - y) < 4)) continue
    bridges.push(b)
  }
  if (bridges.length < L.bridges) return null
  bridges.forEach((b) => { occ[b] = -2 })
  const free = (i: number) => occ[i] === -1
  const target = () => n + rnd(n + 2)

  // 다리마다 가로 선 하나, 세로 선 하나가 곧게 지나가게 심기
  for (const b of bridges) {
    for (const [d1, d2] of [[b - 1, b + 1], [b - n, b + n]]) {
      if (!free(d1) || !free(d2)) return null
      const c = paths.length
      occ[d1] = c; occ[d2] = c
      // 다리 양쪽으로 한 칸씩 확보한 뒤 양 끝을 키움
      const left = grow(n, [d1], (i) => free(i), 1 + rnd(n), true)
      left.forEach((i) => { occ[i] = c })
      const right = grow(n, [d2], (i) => free(i), 1 + rnd(n), true)
      right.forEach((i) => { occ[i] = c })
      // left 는 d1 에서 바깥으로 자람 → 뒤집어서 d1 이 다리 바로 앞에 오게
      paths.push([...left.slice().reverse(), b, ...right])
    }
  }
  // 나머지 쌍
  for (let t = 0; paths.length < k && t < 60; t++) {
    const starts = []
    for (let i = 0; i < N; i++) if (free(i)) starts.push(i)
    if (starts.length < 3) break
    const s = starts[rnd(starts.length)]
    const c = paths.length
    occ[s] = c
    const path = grow(n, [s], (i) => free(i), target())
    if (path.length < 3) { occ[s] = -1; continue }
    path.forEach((i) => { occ[i] = c })
    paths.push(path)
  }
  if (paths.length < k) return null
  // 같은 쌍 끝점이 붙어 있으면 너무 쉬움
  if (paths.some((ps) => ps.length < 4 || adjacent(n, ps[0], ps[ps.length - 1]))) return null

  // 남은 빈칸 일부를 막힌 칸으로
  const blocks: number[] = []
  for (let i = 0; i < N; i++) if (occ[i] === -1 && Math.random() < L.blockRate) blocks.push(i)

  const order = shuffle(paths.map((_, i) => i))
  const ps = order.map((i) => paths[i])
  return { n, ends: ps.map((x) => [x[0], x[x.length - 1]] as [number, number]), blocks, bridges, sol: ps }
}

/** 새 판. 정답 경로를 먼저 깔고 끝점만 남기므로 항상 풀 수 있고, '짧은 길로 차례로 잇기'로는 안 풀리는 판만 고름 */
export function generate(level: Level): Puzzle {
  const L = LEVELS[level]
  let fallback: Puzzle | null = null
  for (let t = 0; t < 4000; t++) {
    const p = tryGenerate(level)
    if (!p) continue
    fallback = fallback ?? p
    const k = p.ends.length
    const idx = p.ends.map((_, i) => i)
    const lens = idx.map((i) => {
      const [a, b] = p.ends[i]
      return Math.abs((a % p.n) - (b % p.n)) + Math.abs(Math.floor(a / p.n) - Math.floor(b / p.n))
    })
    const orders = [
      [...idx].sort((a, b) => lens[a] - lens[b]),
      [...idx].sort((a, b) => lens[b] - lens[a]),
      ...Array.from({ length: L.orders }, () => shuffle([...idx])),
    ]
    if (k > 0 && !orders.some((o) => greedySolves(p, o))) return p
  }
  return fallback ?? generate(level)
}

/** 대결용 판 묶음: 판과 정답 경로를 따로 */
export function battleBoards(level: Level, k = 24): { puzzles: Omit<Puzzle, 'sol'>[]; answers: number[][][] } {
  const puzzles: Omit<Puzzle, 'sol'>[] = []
  const answers: number[][][] = []
  for (let i = 0; i < k; i++) {
    const g = generate(level)
    puzzles.push({ n: g.n, ends: g.ends, blocks: g.blocks ?? [], bridges: g.bridges ?? [] })
    answers.push(g.sol ?? [])
  }
  return { puzzles, answers }
}

// ───────────────────────── 플레이 ─────────────────────────

export const emptyPaths = (p: Puzzle): Paths => p.ends.map(() => [])

/** 칸 i 가 어느 색의 끝점인지 (-1 = 아님) */
export function endColor(p: Puzzle, i: number) {
  return p.ends.findIndex(([a, b]) => a === i || b === i)
}

/** 칸 i 를 지나는 선의 색 (-1 = 없음, 다리 칸은 먼저 찾은 색) */
export function owner(paths: Paths, i: number) {
  return paths.findIndex((ps) => ps.includes(i))
}

/** 경로 ps 의 k번째 칸(다리)을 지나는 방향 */
const orient = (ps: number[], k: number): 'h' | 'v' => (Math.abs(ps[k] - ps[k - 1]) === 1 ? 'h' : 'v')

export function complete(p: Puzzle, paths: Paths, c: number) {
  const ps = paths[c], [a, b] = p.ends[c]
  return ps.length >= 2 && ((ps[0] === a && ps[ps.length - 1] === b) || (ps[0] === b && ps[ps.length - 1] === a))
}

export function stats(p: Puzzle, paths: Paths) {
  const linked = p.ends.filter((_, c) => complete(p, paths, c)).length
  return { linked, pairs: p.ends.length, pct: Math.round((linked / p.ends.length) * 100), solved: linked === p.ends.length }
}

/** 칸 i 를 눌렀을 때: 그릴 색과 새 상태 (null = 그릴 수 없음) */
export function startAt(p: Puzzle, paths: Paths, i: number): { c: number; paths: Paths } | null {
  if (isBlock(p, i) || isBridge(p, i)) return null
  const e = endColor(p, i)
  if (e >= 0) return { c: e, paths: paths.map((ps, k) => (k === e ? [i] : ps)) }
  const o = owner(paths, i)
  if (o >= 0) return { c: o, paths: paths.map((ps, k) => (k === o ? ps.slice(0, ps.indexOf(i) + 1) : ps)) }
  return null
}

/** 색 c 의 선을 이웃 칸 j 로 한 칸 늘리기 (되돌아가면 줄이기, 다른 선을 지나면 그 선을 자름) */
export function stepTo(p: Puzzle, paths: Paths, c: number, j: number): Paths | null {
  const n = p.n
  const ps = paths[c]
  if (ps.length === 0) return null
  const last = ps[ps.length - 1]
  if (j === last) return paths
  if (!adjacent(n, last, j)) return null
  const at = ps.indexOf(j)
  if (at >= 0) return paths.map((q, k) => (k === c ? q.slice(0, at + 1) : q))
  if (complete(p, paths, c) || isBlock(p, j)) return null
  // 다리 위에서는 곧게만
  if (isBridge(p, last) && ps.length >= 2 && j - last !== last - ps[ps.length - 2]) return null
  const e = endColor(p, j)
  if (e >= 0 && e !== c) return null
  if (e === c && j === ps[0]) return null
  if (isBridge(p, j)) {
    const d = j - last, out = j + d
    if (out < 0 || out >= n * n || ((d === 1 || d === -1) && Math.floor(out / n) !== Math.floor(j / n)) || isBlock(p, out)) return null
    const o = d === 1 || d === -1 ? 'h' : 'v'
    // 같은 방향으로 다리를 쓰던 다른 선은 다리 앞에서 자름
    return paths.map((q, k) => {
      if (k === c) return [...q, j]
      const idx = q.indexOf(j)
      if (idx > 0 && orient(q, idx) === o) return q.slice(0, idx)
      return q
    })
  }
  const o = owner(paths, j)
  return paths.map((q, k) => {
    if (k === c) return [...q, j]
    if (k === o) return q.slice(0, q.indexOf(j))
    return q
  })
}

/** 멀리 떨어진 칸으로 끌었을 때 한 칸씩 따라가기 */
export function dragTo(p: Puzzle, paths: Paths, c: number, j: number): Paths {
  let cur = paths
  for (let guard = 0; guard < p.n * 2; guard++) {
    const ps = cur[c]
    const last = ps[ps.length - 1]
    if (last === j || last === undefined) break
    if (ps.includes(j)) { cur = cur.map((q, k) => (k === c ? q.slice(0, q.indexOf(j) + 1) : q)); break }
    const lx = last % p.n, ly = Math.floor(last / p.n), jx = j % p.n, jy = Math.floor(j / p.n)
    const dx = Math.sign(jx - lx), dy = Math.sign(jy - ly)
    const opts = Math.abs(jx - lx) >= Math.abs(jy - ly) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]]
    let moved = false
    for (const [ax, ay] of opts) {
      if (!ax && !ay) continue
      const nxt = stepTo(p, cur, c, (ly + ay) * p.n + lx + ax)
      if (nxt && nxt !== cur) { cur = nxt; moved = true; break }
    }
    if (!moved) break
  }
  return cur
}
