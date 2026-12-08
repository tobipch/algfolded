import { describe, it, expect, beforeAll } from 'vitest'
import type { KPuzzle } from 'cubing/kpuzzle'
import { createCubeLog, turnSource, compactPattern, patternDiff, type PatternLike } from './cube_log'

let kpuzzle: KPuzzle
beforeAll(async () => {
  const { puzzles } = await import('cubing/puzzles')
  kpuzzle = await puzzles['3x3x3'].kpuzzle()
})
const solved = () => kpuzzle.defaultPattern() as unknown as PatternLike
const after = (alg: string) => kpuzzle.defaultPattern().applyAlg(alg) as unknown as PatternLike

describe('turnSource', () => {
  it('tells the live turn from recovered and guessed ones', () => {
    expect(turnSource({ cubeTimestamp: 100, localTimestamp: 5 })).toBe('live')
    expect(turnSource({ cubeTimestamp: 100 })).toBe('history')
    expect(turnSource({})).toBe('guessed')
  })
})

describe('the physical cross-check', () => {
  it('stays quiet while every turn arrives', () => {
    let t = 0
    const log = createCubeLog(100, () => t++)
    log.cubeState('hello', solved())
    log.libTurn('R', { cubeTimestamp: 1, localTimestamp: 1 })
    log.libTurn('U', { cubeTimestamp: 2, localTimestamp: 2 })
    log.cubeState('state', after('R U'))
    expect(log.mismatches).toBe(0)
    const states = log.dump().events.filter((e) => e.k === 'state')
    expect(states[1]).toMatchObject({ type: 'state', ok: true, turns: 2 })
  })

  it('flags the packet where a turn went missing, then carries on from the cube', () => {
    const log = createCubeLog()
    log.cubeState('hello', solved())
    log.libTurn('R', { cubeTimestamp: 1, localTimestamp: 1 })
    // the cube turned R U, the app only heard R
    log.cubeState('state', after('R U'))
    expect(log.mismatches).toBe(1)
    const bad = log.dump().events.at(-1)!
    expect(bad).toMatchObject({ k: 'state', ok: false })
    expect(bad.off).toBeGreaterThan(0)
    expect(bad.expected).toBe(compactPattern(after('R')))
    // the next packet is judged against what the cube said, not the old error
    log.libTurn('F', { cubeTimestamp: 3, localTimestamp: 3 })
    log.cubeState('state', after('R U F'))
    expect(log.mismatches).toBe(1)
  })

  it('has nothing to compare against before the first state', () => {
    const log = createCubeLog()
    log.libTurn('R', {})
    log.cubeState('state', after('R'))
    expect(log.dump().events.at(-1)).not.toHaveProperty('ok')
    expect(log.dump().events[0]).toMatchObject({ k: 'lib', move: 'R', src: 'guessed' })
  })
})

describe('the log itself', () => {
  it('keeps the newest events and counts what it dropped', () => {
    const log = createCubeLog(3)
    for (let i = 0; i < 5; i++) log.push('x', { i })
    const dump = log.dump()
    expect(dump.events.map((e) => e.i)).toEqual([2, 3, 4])
    expect(dump.dropped).toBe(2)
    log.clear()
    expect(log.size).toBe(0)
  })

  it('writes patterns compactly and compares them by data', () => {
    expect(compactPattern(solved())).toBe(compactPattern(after('R R R R')))
    expect(compactPattern(after('R'))).not.toBe(compactPattern(solved()))
    expect(patternDiff(after("R U R' U'"), solved())).toBeGreaterThan(0)
    expect(patternDiff(after('U4'), solved())).toBe(0)
  })
})
