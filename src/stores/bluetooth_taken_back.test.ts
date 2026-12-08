import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { invertMove } from '@/helpers/scramble_utils'

// A QiYi that now and then reports a turn and in the same packet sends a state
// that says nothing moved (btcube-web then guesses the turn back). Taken from a
// user's cube log: the last turn of a correct case got lost this way and the
// case never went green. See taken_back_turn.ts.

vi.mock('btcube-web', () => ({ connectSmartCube: vi.fn() }))
vi.mock('gan-web-bluetooth', () => ({ connectGanCube: vi.fn() }))

const inverse = (s: string) => s.split(' ').reverse().map(invertMove).join(' ')

type Listener<T> = (v: T) => void
const subject = <T>() => {
  const ls: Listener<T>[] = []
  return {
    subscribe: (l: Listener<T>) => { ls.push(l); return { unsubscribe: () => {} } },
    next: (v: T) => { for (const l of ls) l(v) },
  }
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setActivePinia(createPinia())
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const connectQiYi = async () => {
  const moves = subject<{ move: string, cubeTimestamp?: number, localTimestamp?: number }>()
  const state = subject<{ type: string, pattern: unknown }>()
  const fake = {
    device: { name: 'QY-QYSC-S-98BE', addEventListener: () => {}, removeEventListener: () => {}, gatt: { connected: true, disconnect: () => {} } },
    events: { moves, state, info: subject() },
    commands: { disconnect: () => {} },
  }
  const btcube = await import('btcube-web')
  vi.mocked(btcube.connectSmartCube).mockResolvedValue(fake as never)
  vi.stubGlobal('navigator', { ...navigator, bluetooth: { requestDevice: vi.fn() } })
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  const bt = useBluetoothCubeStore()
  bt.forceLetterPair = true
  await bt.connect('moyu')

  const { puzzles } = await import('cubing/puzzles')
  let cube = (await puzzles['3x3x3'].kpuzzle()).defaultPattern() // the cube's own idea of itself
  state.next({ type: 'hello', pattern: cube })
  let ts = 0
  // a turn the cube reports and its state agrees with
  const turn = (m: string) => {
    cube = cube.applyMove(m)
    moves.next({ move: m, cubeTimestamp: (ts += 160), localTimestamp: ts })
    state.next({ type: 'state', pattern: cube })
  }
  // the cube reports `m` but its state does not move; btcube-web guesses it back
  const takeBack = (m: string) => {
    moves.next({ move: m, cubeTimestamp: (ts += 160), localTimestamp: ts })
    moves.next({ move: invertMove(m) })
    state.next({ type: 'state', pattern: cube })
  }
  return { bt, turn, takeBack }
}

describe('a turn the QiYi took back', () => {
  it('still finishes the case it was the last turn of (the case from the log)', async () => {
    const { bt, turn, takeBack } = await connectQiYi()
    await bt.startTracking("U2 B R' L2 F' D2 F L' R U' F2 U L' B' U2")
    for (const m of "U' R D U' B' B' R' B L' R D' R D L R' B D' U R'".split(' ')) turn(m)
    expect(bt.phase).toBe('solving')
    takeBack("U'") // U was due
    expect(bt.phase).toBe('idle')
    // recorded as executed: the reported pair, then the turn that solved it
    expect((bt.lastSolveMoves as unknown as string[]).slice(-3)).toEqual(["U'", 'U', 'U'])
  })

  it('finishes when the lost turn was in the middle of the alg', async () => {
    const A = "R U R' D R U' R' D'"
    const { bt, turn, takeBack } = await connectQiYi()
    await bt.startTracking(inverse(A))
    // (a lost turn that makes the reported moves cancel back to the start
    // restarts the recording instead; that is the existing undo rule)
    turn('R'); turn('U'); takeBack("R'")
    for (const m of "D R U' R' D'".split(' ')) turn(m)
    expect(bt.phase).toBe('idle')
    expect(bt.lastSolveMoves).toEqual(['R', 'U', "R'", 'R', "R'", 'D', 'R', "U'", "R'", "D'"])
  })

  it('does not finish a case the lost turn would not have finished', async () => {
    const A = "R U R' D R U' R' D'"
    const { bt, turn, takeBack } = await connectQiYi()
    await bt.startTracking(inverse(A))
    for (const m of "R U R' D R U' R'".split(' ')) turn(m)
    takeBack('U') // D' is what is missing, not a U-layer turn
    expect(bt.phase).toBe('solving')
    turn("D'")
    expect(bt.phase).toBe('idle')
  })

  it('forgets the alternatives once the case is re-armed', async () => {
    const A = "R U R' D R U' R' D'"
    const { bt, turn, takeBack } = await connectQiYi()
    await bt.startTracking(inverse(A))
    turn('R'); takeBack('U')
    for (const m of ['U', 'U', 'U', 'U']) turn(m) // U4: re-arm
    await new Promise(r => setTimeout(r, 0))
    expect(bt.phase).toBe('awaiting_solve')
    // the remaining moves of the first attempt no longer solve anything
    for (const m of "R' D R U' R' D'".split(' ')) turn(m)
    expect(bt.phase).toBe('solving')
  })
})
