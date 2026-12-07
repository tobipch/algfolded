// @vitest-environment node
import {describe, it, expect} from 'vitest'
import {computeSolveTiming, meanOf, MAX_RECALL_MS} from '@/helpers/solve_timing'

const moves = (...ts: number[]) => ts.map((t, i) => ({move: 'R' + i, t}))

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
