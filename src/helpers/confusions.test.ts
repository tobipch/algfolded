import {describe, it, expect} from 'vitest'
import {addConfusion, sanitizeConfusions, topConfusions} from '@/helpers/confusions'

describe('confusion tally', () => {
    it('counts confusions per asked case', () => {
        let t = addConfusion({}, 'ADM', 'ADN')
        t = addConfusion(t, 'ADM', 'ADN')
        t = addConfusion(t, 'ADM', 'AMD')
        expect(t).toEqual({ADM: {ADN: 2, AMD: 1}})
    })

    it('ignores a case confused with itself or a missing id', () => {
        expect(addConfusion({}, 'ADM', 'ADM')).toEqual({})
        expect(addConfusion({}, 'ADM', '')).toEqual({})
    })

    it('does not mutate the tally it was given', () => {
        const t = {ADM: {ADN: 1}}
        addConfusion(t, 'ADM', 'ADN')
        expect(t).toEqual({ADM: {ADN: 1}})
    })

    it('lists the most frequent first, capped', () => {
        const t = {A: {B: 1, C: 4}, D: {E: 2}, F: {G: 3}, H: {I: 1}, J: {K: 1}, L: {M: 5}}
        expect(topConfusions(t).map(c => c.count)).toEqual([5, 4, 3, 2, 1])
        expect(topConfusions(t, 1)).toEqual([{caseId: 'L', confusedWith: 'M', count: 5}])
        expect(topConfusions({})).toEqual([])
    })

    it('sanitizes whatever storage hands back', () => {
        expect(sanitizeConfusions(null)).toEqual({})
        expect(sanitizeConfusions([1, 2])).toEqual({})
        expect(sanitizeConfusions('x')).toEqual({})
        expect(sanitizeConfusions({A: {B: 2, C: 'x', D: -1, E: 0}, F: 3, G: [1]})).toEqual({A: {B: 2}})
    })
})
