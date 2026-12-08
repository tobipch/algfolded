// @vitest-environment node
import {describe, it, expect} from 'vitest'
import {computeSolveTiming, countStm, meanOf, splitSolveTiming, MAX_RECALL_MS} from '@/helpers/solve_timing'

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

describe('the cube clock', () => {
  it('measures execution and pauses on the cube clock when every turn has one', () => {
    // arrivals bunched by the Bluetooth packets, the cube knows better
    const r = computeSolveTiming(0, [
      {move: 'R', t: 1000, c: 10000},
      {move: 'U', t: 1040, c: 10100},
      {move: 'F', t: 1040, c: 10500},
      {move: 'L', t: 1080, c: 10560},
    ], 1080)!
    expect(r.clock).toBe('cube')
    expect(r.execMs).toBe(560)
    expect(r.maxPauseMs).toBe(400)
    expect(r.maxPauseAfterMove).toBe(2)
    expect(r.tps).toBeCloseTo(4 / 0.56)
    expect(r.recallMs).toBe(1000) // recall stays on the browser clock
  })

  it('falls back to arrival times when a turn has no cube time', () => {
    const r = computeSolveTiming(0, [
      {move: 'R', t: 1000, c: 10000},
      {move: 'U', t: 1300, c: null},
    ], 1300)!
    expect(r.clock).toBe('local')
    expect(r.execMs).toBe(300)
  })

  it('falls back when the cube clock runs backwards or far off', () => {
    const back = computeSolveTiming(0, [{move: 'R', t: 0, c: 500}, {move: 'U', t: 200, c: 100}], 200)!
    expect(back.clock).toBe('local')
    const far = computeSolveTiming(0, [{move: 'R', t: 0, c: 0}, {move: 'U', t: 200, c: 9000}], 200)!
    expect(far.clock).toBe('local')
  })
})

describe('splitSolveTiming', () => {
  const raw = {
    armedAt: 100,
    moves: [{move: 'R', t: 500}, {move: 'U', t: 700}, {move: 'F', t: 900}, {move: 'L', t: 1000}],
    solvedAt: 1000,
  }

  it('gives the first case the recall and the second none', () => {
    const [a, b] = splitSolveTiming(raw, 2)
    expect(a).toEqual({armedAt: 100, moves: raw.moves.slice(0, 2), solvedAt: 700})
    expect(b).toEqual({armedAt: null, moves: raw.moves.slice(2), solvedAt: 1000})
    expect(computeSolveTiming(b!.armedAt, b!.moves, b!.solvedAt)!.recallMs).toBeNull()
  })

  it('handles nothing to split', () => {
    expect(splitSolveTiming(null, 2)).toEqual([null, null])
    expect(splitSolveTiming(raw, 4)[1]).toBeNull()
  })
})
