import { battleBoards, generate, type Level } from './logic'

/** 판 만들기는 오래 걸릴 수 있어서 화면이 멈추지 않게 따로 돌림 */
self.onmessage = (e: MessageEvent<{ id: number; kind: 'one' | 'battle'; level: Level; k?: number }>) => {
  const { id, kind, level, k } = e.data
  const result = kind === 'one' ? generate(level) : battleBoards(level, k)
  ;(self as unknown as { postMessage: (m: unknown) => void }).postMessage({ id, result })
}
