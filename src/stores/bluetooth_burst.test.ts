import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { watch } from 'vue'
import { invertMove } from '@/helpers/scramble_utils'

// QiYi cubes do not always send every turn on its own: under fast turning
// several turns arrive in one packet, and btcube-web hands them to us in one
// synchronous loop. Turning fluidly from one case into the next, the turn
// that solves a case and the first turns of the next one can share a packet.
// They must all count, even though the next case is armed asynchronously.

vi.mock('btcube-web', () => ({ connectSmartCube: vi.fn() }))
vi.mock('gan-web-bluetooth', () => ({ connectGanCube: vi.fn() }))

const split = (s: string) => s.split(' ')
const inverse = (s: string) => split(s).reverse().map(invertMove).join(' ')

const A = "R U R' D R U' R' D'"
const B = "F R U R' U' F'"   // no cancellation with A

let clock = 0
const load = async () => {
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  const bt = useBluetoothCubeStore()
  bt.forceLetterPair = true
  const { onMove } = bt._getInternals()
  // A packet: every turn in it is delivered within one task.
  const packet = (moves: string[]) => { clock += 150; for (const m of moves) onMove(m) }
  const settle = () => new Promise(r => setTimeout(r, 0))
  return { bt, packet, settle }
}

beforeEach(() => {
  vi.resetModules()
  setActivePinia(createPinia())
  clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})
afterEach(() => { vi.restoreAllMocks() })

describe('turns that arrive together with the solving turn', () => {
  it('count towards the next case once it is armed', async () => {
    const { bt, packet, settle } = await load()
    const cases = [inverse(A), inverse(B)]
    let armed = 0
    // Like flow: the next case is armed the moment the current one solves.
    watch(() => bt.phase, (p, old) => {
      if (old === 'solving' && p === 'idle' && armed < cases.length - 1) {
        bt.startTracking(cases[++armed])
      }
    }, { flush: 'sync' })

    await bt.startTracking(cases[0])
    const a = split(A), b = split(B)
    for (const m of a.slice(0, -1)) { packet([m]); await settle() }
    // The last turn of A and the first two of B in one packet.
    packet([a[a.length - 1], b[0], b[1]])
    await settle()
    expect(bt.phase).toBe('solving')
    for (const m of b.slice(2)) { packet([m]); await settle() }
    expect(bt.phase).toBe('idle')
    expect(bt.lastSolveMoves).toEqual(b)
  })

  it('are not carried into a case armed much later', async () => {
    const { bt, packet, settle } = await load()
    await bt.startTracking(inverse(A))
    for (const m of split(A)) { packet([m]); await settle() }
    expect(bt.phase).toBe('idle')
    // Fiddling with the cube after the run, then a new run starts.
    packet(['U'])
    clock += 5000
    await bt.startTracking(inverse(B))
    expect(bt.phase).toBe('awaiting_solve')
    for (const m of split(B)) { packet([m]); await settle() }
    expect(bt.phase).toBe('idle')
    expect(bt.lastSolveMoves).toEqual(split(B))
  })
})
