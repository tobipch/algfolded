import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { invertMove } from '@/helpers/scramble_utils'

// The cube log as the store feeds it: off unless asked for, and when on, the
// arm, every turn with what it did to the case, and the solve.

vi.mock('btcube-web', () => ({ connectSmartCube: vi.fn() }))
vi.mock('gan-web-bluetooth', () => ({ connectGanCube: vi.fn() }))

const A = "R U R' D R U' R' D'"
const inverse = (s: string) => s.split(' ').reverse().map(invertMove).join(' ')

const load = async () => {
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  const bt = useBluetoothCubeStore()
  bt.forceLetterPair = true
  return { bt, onMove: bt._getInternals().onMove }
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setActivePinia(createPinia())
})
afterEach(() => { vi.restoreAllMocks() })

describe('the cube log', () => {
  it('is off unless asked for', async () => {
    const { bt, onMove } = await load()
    expect(bt.cubeLogOn).toBe(false)
    await bt.startTracking(inverse(A))
    onMove('R')
    expect(bt.cubeLogSize).toBe(0)
  })

  it('records the arm, each turn and the solve once switched on', async () => {
    const { bt, onMove } = await load()
    bt.startCubeLog()
    await bt.startTracking(inverse(A))
    for (const m of A.split(' ')) onMove(m)
    const events = bt.cubeLogDump().events
    expect(events[0]).toMatchObject({ k: 'arm', scramble: inverse(A), letterPair: true, phase: 'awaiting_solve' })
    const moves = events.filter((e) => e.k === 'move')
    expect(moves).toHaveLength(8)
    expect(moves[0]).toMatchObject({ raw: 'R', from: 'awaiting_solve', to: 'solving' })
    expect(moves[7]).toMatchObject({ raw: "D'", from: 'solving', to: 'idle', off: 0 })
    expect(events.find((e) => e.k === 'solved')).toMatchObject({ combined: false, moves: 8 })
    expect(bt.cubeLogSize).toBe(events.length)
  })

  it('stays on across a reload and goes away when stopped', async () => {
    const first = await load()
    first.bt.startCubeLog()
    vi.resetModules(); setActivePinia(createPinia())
    const second = await load()
    expect(second.bt.cubeLogOn).toBe(true)
    second.bt.stopCubeLog()
    vi.resetModules(); setActivePinia(createPinia())
    const third = await load()
    expect(third.bt.cubeLogOn).toBe(false)
  })
})

// A QiYi through btcube-web, as far as the store can tell: turns on one
// stream, the full cube state after each packet on another.
describe('the cube log with a QiYi connected', () => {
  type Listener<T> = (v: T) => void
  const subject = <T>() => {
    const ls: Listener<T>[] = []
    return {
      subscribe: (l: Listener<T>) => { ls.push(l); return { unsubscribe: () => {} } },
      next: (v: T) => { for (const l of ls) l(v) },
    }
  }

  it('notices when a turn the cube made never reached the app', async () => {
    const moves = subject<{ move: string, cubeTimestamp?: number, localTimestamp?: number }>()
    const state = subject<{ type: string, pattern: unknown }>()
    const fake = {
      device: { name: 'QY-QYSC-A1B2', addEventListener: () => {}, removeEventListener: () => {}, gatt: { connected: true, disconnect: () => {} } },
      events: { moves, state, info: subject() },
      commands: { disconnect: () => {} },
    }
    const btcube = await import('btcube-web')
    vi.mocked(btcube.connectSmartCube).mockResolvedValue(fake as never)
    vi.stubGlobal('navigator', { ...navigator, bluetooth: { requestDevice: vi.fn() } })

    const { bt } = await load()
    bt.startCubeLog()
    await bt.connect('moyu')
    expect(bt.connected).toBe(true)
    await bt.startTracking(inverse(A))

    const { puzzles } = await import('cubing/puzzles')
    const kp = await puzzles['3x3x3'].kpuzzle()
    let phys = kp.defaultPattern()
    state.next({ type: 'hello', pattern: phys })
    let ts = 0
    const turn = (m: string, heard = true) => {
      phys = phys.applyMove(m)
      if (heard) moves.next({ move: m, cubeTimestamp: (ts += 160), localTimestamp: ts })
    }
    turn('R'); state.next({ type: 'state', pattern: phys })
    turn('U', false); turn("R'"); state.next({ type: 'state', pattern: phys })

    expect(bt.cubeLogMismatches).toBe(1)
    const events = bt.cubeLogDump().events
    expect(events.filter((e) => e.k === 'lib').map((e) => e.move)).toEqual(['R', "R'"])
    expect(events.filter((e) => e.k === 'state').map((e) => e.ok)).toEqual([undefined, true, false])
    expect(bt.cubeLogDump().meta).toMatchObject({ device: 'QY-QYSC-A1B2' })
    bt.disconnect()
    vi.unstubAllGlobals()
  })
})
