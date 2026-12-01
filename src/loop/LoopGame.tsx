import { useEffect, useRef, useState } from 'react'
import ExcelFrame, { ExcelDialog } from '../puzzle/ExcelFrame'
import { colName, copyText, fmtMs, loadJSON, saveJSON, useStopwatch } from '../puzzle/common'
import { track } from '../lib/analytics'
import { LEVELS, LEVEL_ORDER, check, geo, type Level, type Marks, type Puzzle } from './logic'
import { generateAsync } from './gen'
import { LoopSvg, useLoopCellSize, useLoopPlay } from './Board'
import './loop.css'

export const FILE_NAME = '3분기_조직도_테두리.xlsx'
const KEY = 'wollu.loop'

interface Game { p: Puzzle; marks: Marks; elapsed: number; no: number; done?: number; /** 정답 보기를 눌렀음 (기록 안 함) */ revealed?: boolean; /** 정답 보기 직전 내 답안 */ mine?: Marks }
interface Saved { level: Level; games: Partial<Record<Level, Game>>; solved: Partial<Record<Level, number>>; best: Partial<Record<Level, number>> }
const defaults: Saved = { level: 'easy', games: {}, solved: {}, best: {} }

/** 이름 상자·수식 칸 */
export function edgeInfo(p: Puzzle, marks: Marks, e: number | null) {
  if (e === null) return { nameBox: 'B3', formula: '' }
  const n = p.n, H = n * (n + 1)
  const horiz = e < H
  const r = horiz ? Math.floor(e / n) : Math.floor((e - H) / (n + 1))
  const c = horiz ? e % n : (e - H) % (n + 1)
  const nameBox = `${colName(1 + c)}${r + 3}`
  const state = marks[e] === 1 ? '선' : marks[e] === 2 ? '×' : '없음'
  return { nameBox, formula: `=테두리(${nameBox}, ${horiz ? '가로' : '세로'}) → ${state}` }
}

/** 판이 들어가는 엑셀 시트 */
export function LoopSheet({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="lp-sheet">
      <div className="lp-t1">{title}</div>
      <div className="lp-sub">{sub}</div>
      <div className="lp-wrap">{children}</div>
    </div>
  )
}

export default function LoopGame() {
  const [saved, setSaved] = useState<Saved>(() => ({ ...defaults, ...loadJSON<Partial<Saved>>(KEY, {}) }))
  const level = saved.level
  const game = saved.games[level]
  const p = game?.p ?? null
  const cs = useLoopCellSize(p?.n ?? LEVELS[level].n, 260)
  const [dialog, setDialog] = useState(false)
  const [toast, setToast] = useState('')
  const [making, setMaking] = useState(false)

  // 판이 없으면 만들기 (백그라운드)
  const makingFor = useRef<string>('')
  useEffect(() => {
    if (game) return
    const key = level
    if (makingFor.current === key) return
    makingFor.current = key
    setMaking(true)
    void generateAsync(level).then((np) => {
      makingFor.current = ''
      setMaking(false)
      setSaved((s) => (s.games[level] ? s : { ...s, games: { ...s.games, [level]: { p: np, marks: Array(geo(np.n).E).fill(0), elapsed: 0, no: 1 } } }))
    })
  }, [game, level])
  useEffect(() => { saveJSON(KEY, saved) }, [saved])

  const ended = game?.done !== undefined || !!game?.revealed
  const [askReveal, setAskReveal] = useState(false)
  const { elapsed, setElapsed } = useStopwatch(!!p && !ended && !making)
  const elapsedRef = useRef(0)
  elapsedRef.current = elapsed
  useEffect(() => { setElapsed(game?.done ?? game?.elapsed ?? 0); setDialog(false) }, [level, game?.no]) // eslint-disable-line react-hooks/exhaustive-deps
  const sec = Math.floor(elapsed / 1000)
  useEffect(() => { setSaved((s) => (s.games[s.level] && s.games[s.level]!.done === undefined ? { ...s, games: { ...s.games, [s.level]: { ...s.games[s.level]!, elapsed: elapsedRef.current } } } : s)) }, [sec])

  const setMarks = (fn: (m: Marks) => Marks) => setSaved((s) => {
    const g = s.games[s.level]
    if (!g || g.done !== undefined || g.revealed) return s
    return { ...s, games: { ...s.games, [s.level]: { ...g, marks: fn(g.marks), elapsed: elapsedRef.current } } }
  })
  const newGame = (lv: Level = level) => {
    if (making) return
    setMaking(true)
    void generateAsync(lv).then((np) => {
      setMaking(false)
      setSaved((s) => ({ ...s, level: lv, games: { ...s.games, [lv]: { p: np, marks: Array(geo(np.n).E).fill(0), elapsed: 0, no: (s.games[lv]?.no ?? 0) + 1 } } }))
    })
  }
  const play = useLoopPlay({ p, marks: game?.marks ?? [], setMarks, cs, enabled: !!p && !ended && !making, resetKey: `${level}.${game?.no}` })
  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(''), 2200) }

  const newRef = useRef(() => newGame())
  newRef.current = () => newGame()
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); newRef.current() } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const st = p && game ? check(p, game.marks) : null
  useEffect(() => {
    if (!p || !st?.solved || ended) return
    const ms = elapsedRef.current
    setSaved((s) => ({
      ...s,
      solved: { ...s.solved, [level]: (s.solved[level] ?? 0) + 1 },
      best: s.best[level] === undefined || ms < s.best[level]! ? { ...s.best, [level]: ms } : s.best,
      games: { ...s.games, [level]: { ...s.games[level]!, done: ms, elapsed: ms } },
    }))
    setDialog(true)
    track('puzzle_clear', { game_id: 'loop', level, result: 'win', seconds: Math.round(ms / 1000) })
  }, [st?.solved]) // eslint-disable-line react-hooks/exhaustive-deps

  const L = LEVELS[level]
  const best = saved.best[level]
  const info = p && game ? edgeInfo(p, game.marks, play.hover) : { nameBox: 'B3', formula: '' }
  const share = async () => {
    if (game?.done === undefined) return
    await copyText(`테두리 잇기 ${L.label} ${fmtMs(game.done)} ⏱\n${location.origin}/loop`)
    track('share_result', { game_id: 'loop' })
    flash('결과를 복사했어요. 메신저에 붙여 넣어 보세요')
  }

  return (
    <ExcelFrame
      fileName={FILE_NAME}
      nameBox={info.nameBox}
      formula={info.formula}
      tools={<>
        <div className="grp">{LEVEL_ORDER.map((lv) => (
          <button key={lv} className={lv === level ? 'on' : ''} disabled={making} onClick={() => lv !== level && setSaved((s) => ({ ...s, level: lv }))}>{LEVELS[lv].label} {LEVELS[lv].n}×{LEVELS[lv].n}</button>
        ))}</div>
        <div className="grp">
          <button onClick={play.undo} disabled={ended || !play.canUndo}>↶ 되돌리기</button>
          <button onClick={play.reset} disabled={ended || !game?.marks.some(Boolean)}>처음부터</button>
          <button onClick={() => newGame()} disabled={making}>↺ 새 판 (F2)</button>
          <button onClick={() => setAskReveal(true)} disabled={making || ended || !p?.sol}>💡 정답 보기</button>
        </div>
        <div className="grp hint-txt">클릭: 선 · 우클릭(폰은 길게): × · 드래그로 여러 변 · 키보드: 방향키 이동 + Space 펜</div>
      </>}
      side={
        <div className="lp-side">
          <div className="lp-kpi"><small>{L.label} {L.n}×{L.n}</small><b>{fmtMs(elapsed)}</b><small>최고 {best !== undefined ? fmtMs(best) : '-'}</small></div>
          <ul>
            <li>숫자 = 그 칸 네 변 중 선의 개수</li>
            <li><b>숫자 없는 칸</b>은 선이 몇 개든 상관없어요 (일부러 비워 둔 칸)</li>
            <li>선은 끊기지 않는 <b>고리 하나</b></li>
            <li>갈라지거나 교차하면 안 돼요</li>
            <li>맞은 숫자는 회색, 넘치면 빨강</li>
            <li>우클릭 ×로 "여긴 선 없음" 표시</li>
            <li>정답은 딱 하나예요</li>
            <li><b>키보드</b>: 방향키로 점 이동, Space로 펜 내리기(초록 원) → 움직이면 선, 되돌아가면 지움 · Shift+방향키 = ×</li>
          </ul>
        </div>
      }
      tabs={<><button className="on">테두리</button><span className="plus">+</span></>}
      status={<>
        <span>{making ? '새 판 만드는 중…' : game?.revealed ? '정답 공개 (기록 안 됨)' : ended ? '완료' : '그리는 중'}</span>
        <span>⏱ <b>{fmtMs(elapsed)}</b></span>
        {st && <span>맞은 숫자 <b>{st.ok}</b> / {st.total}</span>}
        <span className="sp" />
        <span>{L.label} 완료 {saved.solved[level] ?? 0}번 · 최고 {best !== undefined ? fmtMs(best) : '-'}</span>
      </>}
      overlay={<>
        {askReveal && p?.sol && (
          <ExcelDialog title="정답 보기" icon="?" onClose={() => setAskReveal(false)} buttons={<>
            <button className="ok" onClick={() => {
              const sol = p.sol!
              setSaved((s) => {
                const g = s.games[s.level]
                if (!g) return s
                const marks = g.marks.map((v, e) => (sol.includes(e) ? 1 : v === 1 ? 0 : v))
                return { ...s, games: { ...s.games, [s.level]: { ...g, marks, mine: [...g.marks], revealed: true, elapsed: elapsedRef.current } } }
              })
              setAskReveal(false)
              track('puzzle_reveal', { game_id: 'loop', level })
            }}>정답 보기</button>
            <button onClick={() => setAskReveal(false)}>계속 풀기</button>
          </>}>
            <p><b>정답을 볼까요?</b></p>
            <p className="muted">정답을 보면 이번 판은 완료·최고 기록에 들어가지 않아요. [새 판]으로 다시 시작할 수 있어요.</p>
          </ExcelDialog>
        )}
        {dialog && game?.done !== undefined && (
          <ExcelDialog title="테두리 완료" onClose={() => setDialog(false)} buttons={<>
            <button className="ok" onClick={() => newGame()}>새 판</button>
            <button onClick={share}>결과 복사</button>
            <button onClick={() => setDialog(false)}>판 보기</button>
          </>}>
            <p><b>모든 테두리가 맞아요. {fmtMs(game.done)}</b></p>
            <p className="muted">{L.label} {L.n}×{L.n}{best === game.done ? ' · 🎉 개인 최고 기록!' : ` · 최고 기록 ${best !== undefined ? fmtMs(best) : '-'}`}</p>
          </ExcelDialog>
        )}
        {toast && <div className="wb-toast">{toast}</div>}
      </>}
    >
      <LoopSheet title={`테두리 잇기 · ${L.label} (${L.n}×${L.n})`} sub="점과 점 사이에 선을 그어 끊기지 않는 고리 하나를 만드세요. 숫자는 그 칸 네 변 중 선의 개수예요. 숫자가 없는 칸은 선이 몇 개든 상관없어요.">
        {p && game && !making && game.revealed && (() => {
          const mine = game.mine ?? game.marks.map(() => 0)
          const sol = new Set(p.sol ?? [])
          let ok = 0, bad = 0, miss = 0
          const left = mine.map((v, e) => (v !== 1 ? null : sol.has(e) ? (ok++, { color: '#2f9e44' }) : (bad++, { color: '#d93025' })))
          const right = mine.map((v, e) => (!sol.has(e) ? null : v === 1 ? { color: '#2f9e44' } : (miss++, { color: '#e8710a' })))
          const ccs = Math.min(cs, 46)
          return (
            <>
              <div className="lp-rvbar"><b>💡 정답 공개</b><span>이번 판은 기록에 안 들어가요</span>
                <em className="ok">맞게 그은 선 {ok}</em><em className="bad">틀린 선 {bad}</em><em className="miss">놓친 선 {miss}</em></div>
              <div className="lp-rvtwo">
                <div><div className="cap">내 답안<small>정답 보기 누르기 전 그대로</small></div><LoopSvg p={p} marks={mine} cs={ccs} overlay={left} /></div>
                <div><div className="cap">정답</div><LoopSvg p={p} marks={mine.map((v) => (v === 2 ? 2 : 0))} cs={ccs} overlay={right} /></div>
              </div>
              <div className="lp-rvleg"><span><i style={{ background: '#2f9e44' }} />맞게 그은 선</span><span><i style={{ background: '#d93025' }} />틀리게 그은 선 (내 답안에만)</span><span><i style={{ background: '#e8710a' }} />놓친 선 (정답에만)</span></div>
            </>
          )
        })()}
        {p && game && !making && game.revealed ? null : p && game && !making
          ? <LoopSvg p={p} marks={game.marks} cs={cs} done={game.done !== undefined} lineColor={game.revealed ? '#e8710a' : undefined} svgRef={play.svgRef} handlers={ended ? undefined : play.handlers} cursor={ended ? null : play.cursor} pen={play.pen} />
          : <div className="lp-making">새 판 만드는 중…</div>}
      </LoopSheet>
    </ExcelFrame>
  )
}
