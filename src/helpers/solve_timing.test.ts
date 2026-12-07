// @vitest-environment node
import {describe, it, expect} from 'vitest'
import {computeSolveTiming, countStm, meanOf, MAX_RECALL_MS} from '@/helpers/solve_timing'

// distinct faces in turn, so every reported turn is one STM turn
const FACES = ['R', 'U', 'F', 'L', 'D', 'B']
const moves = (...ts: number[]) => ts.map((t, i) => ({move: FACES[i % 6], t}))

describe('computeSolveTiming', () => {
  it('splits recall and execution', () => {
    const r = computeSolveTiming(1000, moves(2500, 2700, 2900, 3100), 3500)
    expect(r).not.toBeNull()
    expect(r!.recallMs).toBe(1500)
    expect(r!.execMs).toBe(1000)
    expect(r!.moves).toBe(4)
    expect(r!.tps).toBeCloseTo(4)
  })

  it('finds the longest pause and the move it followed', () => {
    const r = computeSolveTiming(0, moves(100, 200, 1200, 1300), 1400)!
    expect(r.maxPauseMs).toBe(1000)
    expect(r.maxPauseAfterMove).toBe(2)
  })

  it('treats a recall over the limit as a pause', () => {
    const r = computeSolveTiming(0, moves(MAX_RECALL_MS + 1, MAX_RECALL_MS + 100), MAX_RECALL_MS + 200)!
    expect(r.recallMs).toBeNull()
    expect(r.execMs).toBe(199)
  })

  it('keeps a recall exactly at the limit', () => {
    expect(computeSolveTiming(0, moves(MAX_RECALL_MS), MAX_RECALL_MS + 10)!.recallMs).toBe(MAX_RECALL_MS)
  })

  it('has no recall without an arm time or with a first move before it', () => {
    expect(computeSolveTiming(null, moves(10, 20), 30)!.recallMs).toBeNull()
    expect(computeSolveTiming(50, moves(10, 20), 30)!.recallMs).toBeNull()
  })

  it('handles a single move', () => {
    const r = computeSolveTiming(0, moves(300), 300)!
    expect(r.execMs).toBe(0)
    expect(r.tps).toBeNull()
    expect(r.maxPauseMs).toBe(0)
    expect(r.maxPauseAfterMove).toBeNull()
  })

  it('returns null when there is nothing to measure', () => {
    expect(computeSolveTiming(0, [], 10)).toBeNull()
    expect(computeSolveTiming(0, null, 10)).toBeNull()
    expect(computeSolveTiming(0, moves(1), NaN)).toBeNull()
  })
})

describe('meanOf', () => {
  it('averages only real numbers', () => {
    expect(meanOf([1000, null, 3000, undefined])).toBe(2000)
    expect(meanOf([null, undefined])).toBeNull()
    expect(meanOf([])).toBeNull()
  })
})

describe('countStm', () => {
  it('counts a half turn reported as two quarter turns as one', () => {
    expect(countStm(['R', 'R'])).toBe(1)
    expect(countStm(['R2'])).toBe(1)
    expect(countStm(["U'", "U'", 'R'])).toBe(2)
  })

  it('counts a slice as one turn and an anti-slice as two', () => {
    expect(countStm(['R', "L'"])).toBe(1) // M'
    expect(countStm(["L'", 'R'])).toBe(1)
    expect(countStm(['R2', 'L2'])).toBe(1) // M2
    expect(countStm(['R', 'L'])).toBe(2)
  })

  it('counts a cancelled run as nothing, but keeps separated turns', () => {
    expect(countStm(['R', "R'"])).toBe(0)
    expect(countStm(['R', 'U', "U'", "R'"])).toBe(2)
  })

  it("counts r2 U R' U' M U R U' R' r' as 10, as the cube reports it", () => {
    // wide turns arrive as the opposite outer face, slices as two faces;
    // the frame shifts with every wide/slice turn, so the faces differ from
    // the written alg, but the grouping is what matters for the count
    const reported = ['L2', 'U', "R'", "U'", "R'", 'L', 'U', 'R', "U'", "R'", "L'"]
    // r2 -> L2, M -> R' L (one slice), r' -> L'
    expect(countStm(reported)).toBe(10)
  })
})

describe('computeSolveTiming in STM', () => {
  it('uses STM for moves, TPS and the pause position', () => {
    const r = computeSolveTiming(0, [
      {move: 'R', t: 100}, {move: 'R', t: 110}, // R2
      {move: 'U', t: 900},                      // after a pause
      {move: "R'", t: 1000}, {move: 'L', t: 1005}, // M
    ], 1100)!
    expect(r.moves).toBe(3)
    expect(r.tps).toBeCloseTo(3)
    expect(r.maxPauseMs).toBe(790)
    expect(r.maxPauseAfterMove).toBe(1)
  })
})
