import {reactive, watch} from 'vue'
import {defineStore} from 'pinia'
import {migrateLocalStorageKey} from '@/helpers/helpers'
import {readJson, writeJson} from '@/helpers/namespaced_storage'

export const fontsList = ["Roboto Mono", "Courier New", "Ubuntu Mono", "Arial", "Helvetica",
    "sans-serif", "Times", "serif",]

const defaultSettings = {
    timerUpdate: "seconds",
    timerPrecision: 2,
    timerFont: fontsList[0],
    scrambleFontSize: 28,
    timerFontSize: 64,
    showHowTo: true,
    timerStartDelayMs: 0,
    cubeOrientation: "",
    letterPairMode: false,
    smartSelection: true,
    // start practice with the timer ("timed") or just step through cases
    timedMode: true,
    // flow mode: how many cases one run drills
    flowCases: 20,
    // flow mode without a smart cube: space moves on by the "block" of five
    // cases on screen, or by one "case" (timing every case on its own)
    flowManualStep: "block",
    // how algorithms are displayed: "commutator" notation or "expanded" moves
    algNotation: "commutator",
    slownessPower: 2,
    recencyDecay: 0.5,
    // buffer order for the 3-twists and corner-commutator algsets (shared)
    bufferOrder: ["UFR", "UFL", "UBR", "UBL", "RDF", "FDL"],
    // buffer order for the edge-commutator algset
    edgeBufferOrder: ["UF", "UB", "UR", "UL", "FR", "FL", "DF", "DB", "DR", "DL"],
}

const localStorageKey = "ltctTrainerSettings"
migrateLocalStorageKey("zbllTrainerSettings", localStorageKey)

export const useSettingsStore = defineStore('settings', () => {
    // merge defaults so settings saved before a new key existed still get it
    const saved = readJson(localStorageKey, {})
    const store = reactive({...defaultSettings, ...saved})
    // Flow runs used to be set in pages of five cases. Keep the length the
    // user chose, so their runs stay comparable with the ones before.
    if ('flowPages' in store) {
        const pages = Math.floor(Number(store.flowPages))
        if (pages >= 1 && saved.flowCases == null) store.flowCases = pages * 5
        delete store.flowPages
    }
    if (store.flowManualStep !== 'block' && store.flowManualStep !== 'case') {
        store.flowManualStep = defaultSettings.flowManualStep
    }

    const resetDefaults = () => {
        for (let key in defaultSettings) {
            store[key] = defaultSettings[key]
        }
    }

    watch(() => store, () => {
        writeJson(localStorageKey, store)
    }, {deep: true})

    return { resetDefaults, store }
});