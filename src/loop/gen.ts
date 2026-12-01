import { battleBoards, generate, type Level, type Puzzle } from './logic'

let w: Worker | null = null
let seq = 0
const pend = new Map<number, (r: unknown) => void>()

function worker() {
  if (w) return w
  try {
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => { const f = pend.get(e.data.id); pend.delete(e.data.id); f?.(e.data.result) }
  } catch { w = null }
  return w
}

function ask<T>(msg: { kind: 'one' | 'battle'; level: Level; k?: number }, fallback: () => T): Promise<T> {
  const wk = worker()
  if (!wk) return Promise.resolve(fallback())
  return new Promise((res) => { const id = ++seq; pend.set(id, res as (r: unknown) => void); wk.postMessage({ id, ...msg }) })
}

export const generateAsync = (level: Level) => ask<Puzzle>({ kind: 'one', level }, () => generate(level))
export const battleBoardsAsync = (level: Level, k = 8) => ask<ReturnType<typeof battleBoards>>({ kind: 'battle', level, k }, () => battleBoards(level, k))
