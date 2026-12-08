import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// The cube store stamps every solving move on arrival and remembers when the
// case was armed, so a solve can be split into recall and execution. Driven
// through the keyboard simulator's onMove, the same path real cube moves take.

vi.mock('@/stores/DisplayStore', () => ({
  useDisplayStore: () => ({ showToast: vi.fn() }),
}))

let now = 0
beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setActivePinia(createPinia())
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})

const armed = async (scramble: string) => {
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  const bt = useBluetoothCubeStore()
  bt.forceLetterPair = true
  await bt.startTracking(scramble)
  return { bt, onMove: bt._getInternals().onMove as (m: string, cubeTime?: number | null) => void }
}

describe('solve timing in the cube store', () => {
  it('hands out arm time, stamped moves and solve time once', async () => {
    const { bt, onMove } = await armed("R U")
    expect(bt.phase).toBe('awaiting_solve')
    now = 1700; onMove("U'")
    now = 2000; onMove("R'")
    expect(bt.phase).toBe('idle')
    expect(bt.consumeSolveTiming()).toEqual({
      armedAt: 1000,
      moves: [{ move: "U'", t: 1700, c: null }, { move: "R'", t: 2000, c: null }],
      solvedAt: 2000,
    })
    expect(bt.consumeSolveTiming()).toBeNull()
  })

  it('keeps the time the cube reports next to the arrival time', async () => {
    const { bt, onMove } = await armed("R U")
    now = 1700; onMove("U'", 50000)
    now = 1720; onMove("R'", 50180) // arrived in the next packet, turned 180 ms later
    const timing = bt.consumeSolveTiming()!
    expect(timing.moves).toEqual([
      { move: "U'", t: 1700, c: 50000 },
      { move: "R'", t: 1720, c: 50180 },
    ])
  })

  it('restarts the clock when the attempt is undone back to the start', async () => {
    const { bt, onMove } = await armed("R U")
    now = 1500; onMove('F')
    now = 1600; onMove("F'") // back at the case's start: re-armed
    expect(bt.phase).toBe('awaiting_solve')
    now = 2600; onMove("U'")
    now = 2800; onMove("R'")
    const timing = bt.consumeSolveTiming()!
    expect(timing.armedAt).toBe(1600)
    expect(timing.moves.map((m: { t: number }) => m.t)).toEqual([2600, 2800])
  })
})
