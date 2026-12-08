// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest'
import { puzzles } from 'cubing/puzzles'
import type { KPuzzle } from 'cubing/kpuzzle'
import { createCubeTracker, FAR_IDLE_MS, type TrackerEvent } from '@/helpers/cube_tracker'
import { invertMove } from '@/helpers/scramble_utils'

// The tracking core on its own: no store, no timers, a clock the test moves.

const A = "R U R' D R U' R' D'"
const inverse = (s: string) => s.split(' ').reverse().map(invertMove).join(' ')

let kpuzzle: KPuzzle
beforeAll(async () => { kpuzzle = await puzzles['3x3x3'].kpuzzle() })

const make = (letterPair = true) => {
  let clock = 0
  const events: TrackerEvent[] = []
  const farTimers: (number | null)[] = []
  const tracker = createCubeTracker({
    letterPair: () => letterPair,
    now: () => clock,
    wall: () => clock,
    onEvent: (e) => { if (e.type !== 'turn') events.push(e) },
    onFarTimer: (due) => farTimers.push(due),
  })
  const turn = (m: string, gap = 150) => { clock += gap; return tracker.turn(m) }
  const wait = (ms: number) => { clock += ms; tracker.tick(clock) }
  const types = () => events.map(e => e.type)
  return { tracker, turn, wait, events, types, farTimers }
}

describe('cube tracker', () => {
  it('arms letter-pair style and reports the first move and the solve', () => {
    const { tracker, turn, events, types } = make()
    tracker.prepare(inverse(A))
    tracker.arm(kpuzzle)
    expect(tracker.state.phase).toBe('awaiting_solve')
    for (const m of A.split(' ')) turn(m)
    expect(tracker.state.phase).toBe('idle')
    expect(types()).toEqual(['armed', 'firstMove', 'solved'])
    const solved = events[2] as Extract<TrackerEvent, { type: 'solved' }>
    expect(solved.moves).toEqual(A.split(' '))
    expect(solved.timing.armedAt).toBe(0)
    expect(solved.timing.solvedAt).toBe(8 * 150)
  })

  it('follows the scramble in normal mode and arms once it is on the cube', () => {
    const { tracker, turn, events } = make(false)
    tracker.prepare("R U")
    tracker.arm(kpuzzle)
    expect(tracker.state.phase).toBe('scrambling')
    turn('F')
    expect(tracker.state.correctionMoves).toEqual(["F'"])
    turn("F'"); turn('R'); turn('U')
    expect(tracker.state.phase).toBe('solving')
    expect(events.at(-1)).toMatchObject({ type: 'armed', how: 'scrambled' })
  })

  it('runs the far check on its clock, not on a timer', () => {
    const { tracker, turn, wait, events, farTimers } = make()
    tracker.prepare(inverse(A))
    tracker.arm(kpuzzle)
    turn('F'); turn('B')
    expect(farTimers.at(-1)).toBe(300 + FAR_IDLE_MS)
    wait(FAR_IDLE_MS - 1)
    expect(tracker.state.tooFarFromSolved).toBe(false)
    wait(1)
    expect(tracker.state.tooFarFromSolved).toBe(true)
    expect(events.at(-1)).toMatchObject({ type: 'far' })
    turn('U')
    expect(tracker.state.tooFarFromSolved).toBe(false)
  })

  it('reports a reset gesture and leaves the re-arm to the caller', () => {
    const { tracker, turn, types } = make()
    tracker.prepare(inverse(A))
    tracker.arm(kpuzzle)
    turn('R')
    turn('D', 900); turn('D'); turn('D')
    expect(turn('D')).toBe('reset')
    expect(types()).toEqual(['armed', 'firstMove', 'reset'])
    tracker.rearm(kpuzzle)
    expect(tracker.state.phase).toBe('awaiting_solve')
  })

  it('ignores turns while paused', () => {
    const { tracker, turn } = make()
    tracker.prepare(inverse(A))
    tracker.arm(kpuzzle)
    tracker.pause()
    expect(turn('R')).toBe('paused')
    expect(tracker.state.phase).toBe('awaiting_solve')
  })
})
