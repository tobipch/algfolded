import {describe, it, expect} from 'vitest'
import {mistakeSentence} from '@/helpers/mistake_text'

const t = (key: string, params?: Record<string, unknown>) => key + (params ? ' ' + JSON.stringify(params) : '')
const label = (id: string) => ({ADM: 'AB', AMD: 'BA', ADN: 'AC'} as Record<string, string>)[id] ?? id
const ctx = {caseId: 'ADM', inverseId: 'AMD', label, t}

describe('mistakeSentence', () => {
    it('is empty without a diagnosis', () => {
        expect(mistakeSentence(null, ctx)).toBe('')
    })

    it('names the inverse by its letters when known', () => {
        expect(mistakeSentence({type: 'inverse'}, ctx)).toBe('mistake.inverse {"actual":"BA","expected":"AB"}')
        expect(mistakeSentence({type: 'inverse'}, {...ctx, inverseId: null})).toBe('mistake.inverse_plain')
    })

    it('names the other case', () => {
        expect(mistakeSentence({type: 'other_case', caseId: 'ADN', differingTargets: []}, ctx))
            .toBe('mistake.other_case {"actual":"AC","expected":"AB"}')
    })

    it('lists the missing moves', () => {
        expect(mistakeSentence({type: 'almost', missing: ["U'", 'R']}, ctx)).toBe('mistake.almost {"moves":"U\' R"}')
    })

    it('says where the execution left the alg', () => {
        expect(mistakeSentence({type: 'diverged', algIndex: 0, correctMoves: 6, expected: "R'", actual: 'R'}, ctx))
            .toBe('mistake.diverged {"n":6,"actual":"R","expected":"R\'"}')
        expect(mistakeSentence({type: 'diverged', algIndex: 0, correctMoves: 3, expected: 'D', actual: null}, ctx))
            .toBe('mistake.diverged_stopped {"n":3,"expected":"D"}')
    })

    it('does not guess for anything else', () => {
        expect(mistakeSentence({type: 'unknown', piecesOff: 7}, ctx)).toBe('mistake.unknown')
    })
})
