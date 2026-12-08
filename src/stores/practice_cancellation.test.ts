import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { AlgCase } from '@/algsets/types'
import { invertMove } from '@/helpers/scramble_utils'

// Practice shows the next cases ahead, so users flow from one letter pair
// into the next and let the junction cancel (a user's log: QX into XT). The
// cube then never passes through "QX solved"; the solve has to finish both
// cases, as it does in flow.

vi.mock('btcube-web', () => ({ connectSmartCube: vi.fn() }))
vi.mock('gan-web-bluetooth', () => ({ connectGanCube: vi.fn() }))

const split = (s: string) => s.split(' ')
const inverse = (s: string) => split(s).reverse().map(invertMove).join(' ')

// Two corner comms: the first ends in D', the second starts with D.
const A = "R U R' D R U' R' D'"
const B = "D R' D' R U2 R' D R D' U2"
const C = "L U L' U'"

const CASES: AlgCase[] = [
  { id: 'qx', path: ['UFR', 'Q', 'QX'], algs: [A], scrambles: [inverse(A)] },
  { id: 'xt', path: ['UFR', 'X', 'XT'], algs: [B], scrambles: [inverse(B)] },
  { id: 'other', path: ['UFR', 'O', 'OO'], algs: [C], scrambles: [inverse(C)] },
]

vi.mock('@/stores/AlgsetStore', () => ({
  useAlgsetStore: () => ({
    activeId: 'testset',
    cases: CASES,
    byId: Object.fromEntries(CASES.map((c) => [c.id, c])),
    caseLabel: (id: string) => id,
  }),
}))
vi.mock('@/stores/SolveSyncStore', () => ({ useSolveSyncStore: () => ({ enqueue: () => {}, remove: () => {} }) }))
vi.mock('@/stores/DisplayStore', () => ({ useDisplayStore: () => ({ showToast: vi.fn() }) }))

// The store is plain JS; these are the parts of the run the tests touch.
interface Run {
  currentKey: string | null, currentScramble: string | null,
  upcoming: { key: string, scramble: string }[], keysCount: Record<string, number>,
}

let clock = 0
beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setActivePinia(createPinia())
  clock = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})
afterEach(() => { vi.restoreAllMocks() })

const load = async () => {
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  const { useSessionStore } = await import('@/stores/SessionStore')
  const bt = useBluetoothCubeStore()
  bt.forceLetterPair = true
  const s = useSessionStore()
  s.setSelectedKeys(['qx', 'xt', 'other'])
  // QX now, XT next in the preview
  const run = s.store as unknown as Run
  run.currentKey = 'qx'
  run.currentScramble = inverse(A)
  run.upcoming = [{ key: 'xt', scramble: inverse(B) }]
  const { onMove } = bt._getInternals()
  const turn = (m: string) => { clock += 200; onMove(m) }
  // as the practice view arms it
  await bt.startTracking(inverse(A), s.nextScramble())
  return { bt, s, turn }
}

// QX's alg without its last D', XT's without its first D
const cancelled = [...split(A).slice(0, -1), ...split(B).slice(1)]

describe('a cancellation into the next case in practice', () => {
  it('arms the cube with the case shown next', async () => {
    const { s } = await load()
    expect(s.nextScramble()).toBe(inverse(B))
  })

  it('books both cases, timed, each with its own time', async () => {
    const { bt, s, turn } = await load()
    s.startTimer() // turns come every 200ms from here
    for (const m of cancelled) turn(m)
    expect(bt.phase).toBe('idle')
    expect(bt.lastSolveCombined).toBe(true)

    s.stopCombined({ timed: true })
    const stats = s.stats() as unknown as { key: string, ms: number }[]
    expect(stats.map(x => x.key)).toEqual(['qx', 'xt'])
    // QX up to its 7th turn (its last, D', cancelled against XT's first D)
    expect(stats[0].ms).toBe(7 * 200)
    // XT from the 8th turn to the last (the 16th)
    expect(stats[1].ms).toBe(8 * 200)
    expect(s.store.currentKey).not.toBe('xt')
  })

  it('books both cases untimed', async () => {
    const { s, turn } = await load()
    for (const m of cancelled) turn(m)
    s.stopCombined({ timed: false })
    const run = s.store as unknown as Run
    expect(run.keysCount.qx).toBe(1)
    expect(run.keysCount.xt).toBe(1)
    expect((s.lastPracticed as unknown as { key: string }).key).toBe('xt')
  })

  it('books only the first when the case after it changed meanwhile', async () => {
    const { s, turn } = await load()
    for (const m of cancelled) turn(m)
    ;(s.store as unknown as Run).upcoming = [{ key: 'other', scramble: inverse(C) }]
    s.stopCombined({ timed: true })
    const stats = s.stats() as unknown as { key: string }[]
    expect(stats.map(x => x.key)).toEqual(['qx'])
  })

  it('without a cancellation the case finishes on its own, as before', async () => {
    const { bt, turn } = await load()
    for (const m of split(A)) turn(m)
    expect(bt.phase).toBe('idle')
    expect(bt.lastSolveCombined).toBe(false)
  })
})
