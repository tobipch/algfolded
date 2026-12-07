import type {Diagnosis} from '@/helpers/mistake_diagnosis'

type Translate = (key: string, params?: Record<string, unknown>) => string

/**
 * The sentence shown for a diagnosed wrong execution. A cause is only named
 * when the diagnosis found an exact match; everything else reads "not
 * recognised". `label` renders a case id through the user's letter scheme.
 */
export const mistakeSentence = (
    d: Diagnosis | null | undefined,
    ctx: {caseId: string | null, inverseId?: string | null, label: (id: string) => string, t: Translate},
): string => {
    if (!d) return ''
    const {caseId, inverseId, label, t} = ctx
    const expected = caseId ? label(caseId) : ''
    switch (d.type) {
        case 'inverse':
            return inverseId && expected
                ? t('mistake.inverse', {actual: label(inverseId), expected})
                : t('mistake.inverse_plain')
        case 'other_case':
            return t('mistake.other_case', {actual: label(d.caseId), expected})
        case 'almost':
            return t('mistake.almost', {moves: d.missing.join(' ')})
        case 'diverged':
            if (d.expected && d.actual) {
                return t('mistake.diverged', {n: d.correctMoves, actual: d.actual, expected: d.expected})
            }
            if (d.expected) return t('mistake.diverged_stopped', {n: d.correctMoves, expected: d.expected})
            return t('mistake.unknown')
        default:
            return t('mistake.unknown')
    }
}
