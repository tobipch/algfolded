import {defineStore} from 'pinia'
import {computed, ref, watch} from 'vue'
import type {KPattern} from 'cubing/kpuzzle'
import {useAlgsetStore} from '@/stores/AlgsetStore'
// @ts-ignore -- plain JS store
import {useCustomAlgsStore} from '@/stores/CustomAlgsStore'
// @ts-ignore -- plain JS store
import {usePreferredAlgStore} from '@/stores/PreferredAlgStore'
import {diagnoseMistake, type Diagnosis} from '@/helpers/mistake_diagnosis'
import {addConfusion, sanitizeConfusions, topConfusions, type ConfusionTally} from '@/helpers/confusions'
import {readNamespaced, writeNamespaced} from '@/helpers/namespaced_storage'

// Confusions per algset: which case was executed when another was asked for.
const confusionKey = 'algfolded_confusions'

const loadConfusions = (algsetId: string): ConfusionTally =>
    sanitizeConfusions(readNamespaced(confusionKey, algsetId, {}))

/** The local stats fields a booked mistake adds (see SessionStore.recordSolve). */
export interface MistakeExtra {
    mistake?: Diagnosis['type']
    confusedWith?: string
}

/**
 * Wrong executions: naming them (from the cube's state, for the case on
 * screen) and keeping the tally of confusions between cases.
 *
 * The cube store calls `diagnose` when its far check fires; it owns nothing
 * of the case data, so this is where the case, its inverse and its algs are
 * looked up. Booking happens once the case is finished (solved or advanced),
 * through SessionStore.
 */
export const useMistakeStore = defineStore('mistake', () => {
    const algset = useAlgsetStore()
    const confusions = ref<ConfusionTally>(loadConfusions(algset.activeId))

    watch(() => algset.activeId, (id) => { confusions.value = loadConfusions(id) })

    const inverseIdOf = (caseId: string): string | null => {
        const c = algset.byId[caseId]
        const inversePath = algset.active.inversePath
        if (!c || !inversePath) return null
        const want = inversePath(c.path).join('\u0000')
        return algset.cases.find(o => o.path.join('\u0000') === want)?.id ?? null
    }

    /** What the user did instead of `caseId`. Null when it cannot be told. */
    const diagnose = (caseId: string | null, start: KPattern | null, current: KPattern | null,
                      executed: string[]): Diagnosis | null => {
        if (!caseId || !start || !current || !algset.byId[caseId]) return null
        try {
            const custom = useCustomAlgsStore()
            const prefs = usePreferredAlgStore()
            const merged: string[] = custom.mergedAlgs(caseId)
            const preferred: string | null = prefs.resolvePreferred(caseId, merged)
            // The preferred alg first: on a tie it is the one meant.
            const algs = preferred ? [preferred, ...merged.filter(a => a !== preferred)] : merged
            return diagnoseMistake({
                kpuzzle: start.kpuzzle,
                start, current,
                cases: algset.cases,
                caseId,
                inverseId: inverseIdOf(caseId),
                executed,
                algs,
            })
        } catch (_) {
            return null
        }
    }

    /**
     * Book a mistake made on `caseId`. Returns the fields for the local stats
     * entry; a confusion with another case (the inverse included) is also
     * counted in the tally.
     */
    const book = (caseId: string, diagnosis: Diagnosis | null): MistakeExtra => {
        if (!diagnosis) return {}
        let confusedWith: string | null = null
        if (diagnosis.type === 'other_case') confusedWith = diagnosis.caseId
        else if (diagnosis.type === 'inverse') confusedWith = inverseIdOf(caseId)
        if (confusedWith) {
            confusions.value = addConfusion(confusions.value, caseId, confusedWith)
            writeNamespaced(confusionKey, algset.activeId, confusions.value)
            return {mistake: diagnosis.type, confusedWith}
        }
        return {mistake: diagnosis.type}
    }

    const topFive = computed(() => topConfusions(confusions.value, 5))

    return {confusions, topFive, diagnose, book, inverseIdOf}
})
