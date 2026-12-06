import { describe, it, expect } from 'vitest'
import { caseWeight, MIN_SOLVES_WEIGHTED } from './srs'

describe('caseWeight', () => {
  const settings = { slownessPower: 2, recencyDecay: 0.5 }

  it('treats a case with few times like one not practised yet', () => {
    const unseen = caseWeight({ a: null, n: 0, s: 0 }, 2, 10, 10, settings)
    for (let n = 1; n < MIN_SOLVES_WEIGHTED; n++) {
      // fast or slow, a few early times do not decide how often it comes up
      expect(caseWeight({ a: 0.5, n, s: 9 }, 2, 10, 10, settings)).toBe(unseen)
      expect(caseWeight({ a: 20, n, s: 9 }, 2, 10, 10, settings)).toBe(unseen)
    }
  })

  it('weights by slowness once the case has enough times', () => {
    const n = MIN_SOLVES_WEIGHTED
    const slow = caseWeight({ a: 4, n, s: 10 }, 2, 10, 10, settings)
    const fast = caseWeight({ a: 1, n, s: 10 }, 2, 10, 10, settings)
    expect(slow).toBeCloseTo(4)
    expect(fast).toBeCloseTo(0.25)
  })
})
