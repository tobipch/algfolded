import {defineStore} from 'pinia'
import {ref, shallowRef, reactive, toRef} from 'vue'
import {buildMoveRemap} from '@/helpers/scramble_utils'
import {useDisplayStore} from '@/stores/DisplayStore'
import {useSettingsStore} from '@/stores/SettingsStore'
import {useMistakeStore} from '@/stores/MistakeStore'
import {createCubeTracker, createTrackerState, FAR_IDLE_MS} from '@/helpers/cube_tracker'
import {createCubeLog} from '@/helpers/cube_log'
import {takenBackTurn} from '@/helpers/taken_back_turn'
import {readJson, writeJson} from '@/helpers/namespaced_storage'
import {
    chooserOptions, looksLikeOptionsRejection, macFor, withMac, normalizeMac,
    parseLastCube, findLastDevice,
} from '@/helpers/cube_devices'
import {i18n} from '@/locale'

// Remembered cubes: the MAC address of every cube by its name (all brands),
// the last connected cube, and whether the chooser lists every device.
const MAC_BOOK_KEY = 'algfolded_cube_macs'
const LAST_CUBE_KEY = 'algfolded_last_cube'
const SHOW_ALL_KEY = 'algfolded_bt_show_all'
// navigator.userAgentData exists only in Chromium browsers, the ones whose
// chooser handles the libraries' name filters. Elsewhere (Bluefy on iOS) the
// chooser keeps listing every device, as before.
const isChromium = () => typeof navigator !== 'undefined' && !!navigator.userAgentData

// The diagnostic cube log (cube_log.ts) is off for everyone. "cubelog"
// anywhere in the address switches it on, and it stays on (across reloads and
// the redirect of a share link) until it is stopped from its own bar.
const CUBE_LOG_KEY = 'algfolded_cubelog'
const cubeLogRequested = () => {
    try {
        if (typeof location !== 'undefined' && /cubelog/i.test(location.href)) {
            writeJson(CUBE_LOG_KEY, true)
            return true
        }
    } catch (_) {}
    return readJson(CUBE_LOG_KEY, false) === true
}

let kpuzzlePromise = null
async function getKPuzzle() {
    if (!kpuzzlePromise) {
        kpuzzlePromise = import('cubing/puzzles').then(m => m.puzzles['3x3x3'].kpuzzle())
    }
    return kpuzzlePromise
}

export const useBluetoothCubeStore = defineStore('bluetoothCube', () => {
    const connected = ref(false)
    // A connect attempt is in flight (chooser open, or handshaking with the
    // cube). Exposed so the UI can show progress and block a second attempt.
    const connecting = ref(false)
    const deviceName = ref(null)
    const battery = ref(null)


    // --- Tracking: the pure core (helpers/cube_tracker.ts) ---------------------
    // Phases, scramble matching, gestures, the far check, cancellations and
    // turns the cube took back all live in the tracker. This store feeds it the
    // turns and maps its events onto the refs below. The tracker's observable
    // state is a reactive object, so watchers see every change exactly where
    // the tracker makes it.
    // 'idle'          : nothing to track
    // 'scrambling'    : user is reproducing the scramble on the physical cube
    // 'awaiting_solve': letter-pair mode — virtual cube is already scrambled,
    //                   waiting for the first solving move (timer not started yet)
    // 'solving'       : tracking the solution; cube returning to solved ends it
    const state = reactive(createTrackerState())
    const phase = toRef(state, 'phase')
    const scrambleMoves = toRef(state, 'scrambleMoves')
    const position = toRef(state, 'position')
    const correctionMoves = toRef(state, 'correctionMoves')
    // Pending face turn: reactive so Scramble.vue can show orange state
    // { face: string, accumulated: number (quarter turns mod 4), moves: string[] }
    const pendingFaceTurn = toRef(state, 'pendingFaceTurn')
    // Paused: when true, incoming cube moves are ignored
    const paused = toRef(state, 'paused')

    // Flow mode arms every case the letter-pair way (virtual cube starts
    // scrambled, success is bringing it back to solved) no matter what the
    // global setting says. Set by the flow view for as long as it is on screen.
    const forceLetterPair = ref(false)
    const letterPairArming = () => forceLetterPair.value || useSettingsStore().store.letterPairMode

    // --- Diagnostic cube log ---------------------------------------------------
    const cubeLog = createCubeLog()
    const cubeLogOn = ref(cubeLogRequested())
    const cubeLogSize = ref(0)
    const cubeLogMismatches = ref(0)
    const logEvent = (k, data = {}) => {
        if (!cubeLogOn.value) return
        cubeLog.push(k, data)
        cubeLogSize.value = cubeLog.size
    }
    // a turn as the cube library handed it over, before the app sees it
    const logLib = (move, event) => {
        if (!cubeLogOn.value) return
        cubeLog.libTurn(move, event || {})
        cubeLogSize.value = cubeLog.size
    }
    // a full state the cube reported (btcube-web only)
    const logState = (type, pattern) => {
        if (!cubeLogOn.value || !pattern) return
        cubeLog.cubeState(type, pattern)
        cubeLogSize.value = cubeLog.size
        cubeLogMismatches.value = cubeLog.mismatches
    }
    const startCubeLog = () => {
        cubeLogOn.value = true
        writeJson(CUBE_LOG_KEY, true)
    }
    const stopCubeLog = () => {
        cubeLogOn.value = false
        writeJson(CUBE_LOG_KEY, false)
        cubeLog.clear()
        cubeLogSize.value = 0
        cubeLogMismatches.value = 0
    }
    // Everything needed to replay the session offline: the settings that shape
    // how turns are read, and the build that read them.
    const cubeLogDump = () => {
        const settings = useSettingsStore().store
        return cubeLog.dump({
            build: typeof __BUILD_SHA__ !== 'undefined' ? __BUILD_SHA__ : 'dev',
            savedAt: new Date().toISOString(),
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
            device: deviceName.value,
            cubeOrientation: settings.cubeOrientation,
            letterPairMode: settings.letterPairMode,
            timedMode: settings.timedMode,
        })
    }
    const downloadCubeLog = () => {
        const blob = new Blob([JSON.stringify(cubeLogDump())], {type: 'application/json'})
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'algfolded-cubelog-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }


    // Letter-pair mode: true when the solving cube is far from solved (likely a
    // wrong alg), used to surface the "spin the bottom layer to reset" hint.
    const tooFarFromSolved = toRef(state, 'tooFarFromSolved')
    // Bumped each time the user performs the reset gesture (a full 360° spin of
    // the bottom layer), so the UI can show a toast.
    const resetSignal = ref(0)
    // Bumped when the user performs the "help" gesture — a full 360° spin of the
    // left (L) layer — so the UI can reveal the current case's algorithm.
    const hintSignal = ref(0)

    // Moves of the finished solve, for algorithm detection. Set when the cube
    // reaches solved; consumed (and cleared) by the session store's stopTimer.
    const lastSolveMoves = ref(null)
    // When each of those moves arrived (Date.now()), and whether the solve
    // finished the next case as well (a cancellation, see cube_tracker.ts).
    // Together with the case's start state that is everything needed to tell
    // where the first case ended.
    const lastSolveTimes = ref(null)
    const lastSolveCombined = ref(false)
    // With `lastSolveCombined`: the scramble of the next case it finished.
    const lastSolveNext = ref(null)
    const lastSolveStart = shallowRef(null)

    // What went wrong, once the far check fired: a Diagnosis from
    // helpers/mistake_diagnosis, or null. Cleared by every move.
    /** @type {import('vue').Ref<import('@/helpers/mistake_diagnosis').Diagnosis | null>} */
    const diagnosis = toRef(state, 'diagnosis')
    // The case being tracked (passed to startTracking), and the mistake made on
    // it so far. The mistake outlives re-arming the same case (D4/U4, undo) and
    // is handed out once, when the case is booked.
    let trackedCaseId = null
    let caseMistake = null

    // Recall / execution timing of the last finished solve (see
    // solve_timing.ts): {armedAt, moves: [{move, t, c}], solvedAt}. Handed out
    // once per finished solve by consumeSolveTiming; callers that split a
    // solve between two cases assign it, like lastSolveMoves.
    /** @type {import('vue').ShallowRef<import('@/helpers/solve_timing').RawSolveTiming | null>} */
    const lastSolveTiming = shallowRef(null)

    let cube = null               // underlying brand-specific connection object
    let cubeDisconnect = null     // brand-specific disconnect fn
    let gattDevice = null         // BluetoothDevice for gattserverdisconnected listener
    // The last device the chooser handed out. The brand libraries only expose
    // their BluetoothDevice once they are fully connected, so this is the only
    // handle we have on a connection that died half-way through setup.
    let lastRequestedDevice = null
    // A device from getDevices() that the next requestDevice hands out instead
    // of opening the chooser ("connect last cube").
    let pendingDevice = null
    let subscriptions = []        // active event subscriptions ({ unsubscribe() })

    // The tracker's far check asks to be ticked at a given time; a timer
    // elapsing is the clock reaching that time.
    let idleTimer = null
    const onFarTimer = (dueAt) => {
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null }
        if (dueAt === null) return
        idleTimer = setTimeout(() => { idleTimer = null; tracker.tick(dueAt) }, FAR_IDLE_MS)
    }

    // What the tracker reports, mapped onto the store.
    const onTrackerEvent = (e) => {
        switch (e.type) {
        case 'solved':
            logEvent('solved', {combined: e.combined, moves: e.moves.length})
            lastSolveMoves.value = e.moves
            lastSolveTimes.value = e.times
            lastSolveTiming.value = e.timing
            lastSolveCombined.value = e.combined
            lastSolveNext.value = e.next
            lastSolveStart.value = e.start
            break
        case 'reset':
            resetSignal.value++
            resetToSolved()
            break
        case 'hint':
            hintSignal.value++
            break
        case 'far':
            // A named cause is worth more than a later "not recognised".
            if (e.diagnosis && (!caseMistake || e.diagnosis.type !== 'unknown')) {
                caseMistake = {caseId: trackedCaseId, diagnosis: e.diagnosis}
            }
            logEvent('too_far', {off: e.off})
            break
        case 'doubt':
            logEvent('doubt', {raw: e.raw})
            break
        case 'doubtSolved':
            logEvent('doubt_solved', {turn: e.turn})
            break
        case 'armed':
            if (e.how === 'arm') {
                logEvent('arm', {
                    scramble: e.scramble, next: e.next, letterPair: letterPairArming(),
                    phase: e.phase, carried: e.carried,
                })
            } else if (e.how === 'rearm') {
                logEvent('rearm', {phase: e.phase})
            }
            break
        case 'turn':
            // Every turn the app acts on. With the cube log on, it also records
            // what the turn did: the phase before and after, and how far the
            // case's virtual cube (and the combined one, across a
            // cancellation) is from solved.
            if (cubeLogOn.value) {
                const data = {raw: e.raw, from: e.from, to: e.to}
                if (e.tag) data.tag = e.tag
                Object.assign(data, tracker.distance())
                if (e.cubeTime != null) data.ct = Math.round(e.cubeTime)
                logEvent('move', data)
            }
            break
        }
    }

    const tracker = createCubeTracker({
        state,
        letterPair: letterPairArming,
        remap: () => buildMoveRemap(useSettingsStore().store.cubeOrientation),
        diagnose: (start, pattern, moves) => useMistakeStore().diagnose(trackedCaseId, start, pattern, moves),
        onEvent: onTrackerEvent,
        onFarTimer,
    })

    // Hand the executed moves of the last finished solve to the caller
    // exactly once (avoids a stale sequence leaking into the next case).
    const consumeSolveMoves = () => {
        const moves = lastSolveMoves.value
        lastSolveMoves.value = null
        return moves
    }

    // Same, for the timing of the last finished solve:
    // {armedAt, moves: [{move, t, c}], solvedAt} or null.
    const consumeSolveTiming = () => {
        const timing = lastSolveTiming.value
        lastSolveTiming.value = null
        return timing
    }

    // An unexpected drop (device powered off / out of range / the OS tearing
    // the link down when the page is backgrounded). Guard so it runs once, and
    // stay quiet while we are tearing the connection down ourselves — the GAN
    // library emits its DISCONNECT event from inside disconnect(), which lands
    // back here and would otherwise report a normal disconnect as a failure.
    const onGattDisconnect = () => {
        if (tearingDown || !connected.value) return
        const display = useDisplayStore()
        logEvent('link_lost')
        cleanupConnection()
        display.showToast('Smart cube connection lost — tap the bluetooth icon to reconnect', 'danger')
    }

    // --- Connection liveness -------------------------------------------------
    // On mobile the OS can tear down the GATT link (e.g. during an app switch)
    // without always delivering the 'gattserverdisconnected' event, which would
    // leave the header showing "connected" while moves do nothing.
    //
    // `gatt.connected` is unreliable on iOS (it can momentarily read false on a
    // perfectly good link, and right after connecting), so we treat it as dead
    // only after several CONSECUTIVE dead readings and never during a grace
    // period after connecting — otherwise the monitor would drop a working
    // connection. This is a safety net, not the primary disconnect signal (the
    // library's gattserverdisconnected / DISCONNECT events are).
    let livenessTimer = null
    let deadReadings = 0
    let monitorArmedAt = 0
    const gattIsLive = () => !!(gattDevice && gattDevice.gatt && gattDevice.gatt.connected)
    const checkLiveness = () => {
        if (!connected.value || !gattDevice) { deadReadings = 0; return }
        if (Date.now() - monitorArmedAt < 8000) return // settle after connect
        deadReadings = gattIsLive() ? 0 : deadReadings + 1
        if (deadReadings >= 3) { deadReadings = 0; onGattDisconnect() }
    }
    const startLivenessMonitor = () => {
        stopLivenessMonitor()
        deadReadings = 0
        monitorArmedAt = Date.now()
        livenessTimer = setInterval(checkLiveness, 3000)
    }
    const stopLivenessMonitor = () => {
        if (livenessTimer) { clearInterval(livenessTimer); livenessTimer = null }
        deadReadings = 0
    }

    // GAN cubes derive their encryption key from the device MAC address. The
    // library auto-detects it from the BLE advertisement when possible; if that
    // fails it calls this provider as a last resort, where we ask the user.
    // A MAC remembered for this cube is used before asking; a typed one is
    // remembered. The book is shared by all brands and keyed by cube name.
    const ganMacProvider = async (device, isFallbackCall) => {
        if (!isFallbackCall) return null // let the library try auto-detection first
        return savedOrAskedMac(device)
    }
    const savedOrAskedMac = (device) => {
        const saved = macFor(readJson(MAC_BOOK_KEY, {}), device?.name)
        if (saved) return saved
        const typed = normalizeMac(window.prompt(i18n.global.t('nav.bluetooth_mac_prompt')))
        if (typed) rememberMac(device?.name, typed)
        return typed
    }
    const rememberMac = (name, mac) => {
        if (!name || !normalizeMac(mac)) return
        writeJson(MAC_BOOK_KEY, withMac(readJson(MAC_BOOK_KEY, {}), name, mac))
    }

    // Connect a MoYu / QiYi cube via btcube-web.
    const connectMoyu = async (display, attempt) => {
        const {connectSmartCube} = await import('btcube-web')
        patchRequestDevice()
        // Called only when the library cannot derive the MAC from the name.
        const c = await connectSmartCube(async (device) => savedOrAskedMac(device))
        if (!adoptAttempt(attempt)) { closeAbandoned(c); return }
        cube = c
        cubeDisconnect = () => { try { c.commands.disconnect() } catch (_) {} }
        connected.value = true
        deviceName.value = c.device?.name || 'Smart Cube'
        // QiYi cubes count time in ticks of 1/1.6 ms; MoYu reports ms.
        const ticksPerMs = /^QY-/.test(c.device?.name || '') ? 1.6 : 1
        logEvent('connect', {device: deviceName.value, lib: 'btcube-web'})
        // The turns of one packet, until the state that closes it arrives.
        let packetTurns = []
        subscriptions.push(c.events.moves.subscribe(event => {
            logLib(event.move, event)
            packetTurns.push({move: event.move, cubeTimestamp: event.cubeTimestamp})
            onMove(event.move, event.cubeTimestamp != null ? event.cubeTimestamp / ticksPerMs : null)
        }))
        if (c.events.state) {
            subscriptions.push(c.events.state.subscribe(event => {
                logState(event.type, event.pattern)
                const turns = packetTurns
                packetTurns = []
                const reference = tracker.solved || event.pattern
                const taken = reference && !paused.value ? takenBackTurn(turns, reference) : null
                if (taken) tracker.doubtTurn(taken)
            }))
        }
        subscriptions.push(c.events.info.subscribe(event => {
            if ('battery' in event) battery.value = event.battery
        }))
        gattDevice = c.device || null
        gattDevice?.addEventListener('gattserverdisconnected', onGattDisconnect)
        startLivenessMonitor()
        rememberLastCube(gattDevice, 'moyu')
        display.showToast('Connected to ' + deviceName.value, 'success')
    }

    // Which devices the browser's chooser lists: only smart cubes (the
    // libraries' own name filters) unless the user ticked "show all devices",
    // or on browsers that need every device listed (cube_devices.ts).
    const storedShowAll = readJson(SHOW_ALL_KEY, null)
    const showAllDevices = ref(typeof storedShowAll === 'boolean' ? storedShowAll : !isChromium())
    const setShowAllDevices = (on) => {
        showAllDevices.value = !!on
        writeJson(SHOW_ALL_KEY, showAllDevices.value)
    }

    // Warm the (large) cube-library chunks ahead of time. Called when the user
    // opens the connect menu, so that when they pick a brand the module is
    // already cached and requestDevice fires promptly within the click gesture
    // — otherwise the dynamic import's await can consume the user activation
    // and the browser's device chooser appears late (or not at all).
    let libsWarmed = false
    const warmupLibraries = () => {
        if (libsWarmed) return
        libsWarmed = true
        import('btcube-web').catch(() => { libsWarmed = false })
        import('gan-web-bluetooth').catch(() => { libsWarmed = false })
    }

    const wrapRequestDevice = (original) => async (options) => {
        let device
        if (pendingDevice) {
            device = pendingDevice
            pendingDevice = null
            await waitForAdvertisement(device)
        } else if (!options) {
            device = await original(options)
        } else {
            const chromium = isChromium()
            const request = chooserOptions(options, {showAll: showAllDevices.value, chromium})
            try {
                device = await original(request)
            } catch (e) {
                // a browser that refuses the filtered request gets every device
                if (request.acceptAllDevices || !looksLikeOptionsRejection(e)) throw e
                device = await original(chooserOptions(options, {showAll: true, chromium}))
            }
        }
        // Remember what the chooser handed out: the connect flow can die at any
        // point after gatt.connect() succeeded, and only this reference lets us
        // close the link again (see closeGatt).
        lastRequestedDevice = device
        // The chooser is done; from here on the cube has to answer promptly.
        armDeadline(HANDSHAKE_TIMEOUT_MS)
        return device
    }

    // --- The last cube ---------------------------------------------------------
    // Browsers that keep Web Bluetooth permissions (getDevices) can reconnect
    // to a cube without the chooser. `lastCube` is set only when the browser
    // still offers the remembered device; everywhere else it stays null and the
    // menu looks as before.
    const lastCube = ref(null)
    let lastCubeDevice = null
    const refreshLastCube = async () => {
        lastCube.value = null
        lastCubeDevice = null
        const last = parseLastCube(readJson(LAST_CUBE_KEY, null))
        if (!last || typeof navigator === 'undefined' || !navigator.bluetooth?.getDevices) return
        try {
            const device = findLastDevice(await navigator.bluetooth.getDevices(), last)
            if (!device) return
            lastCubeDevice = device
            lastCube.value = {name: device.name || last.name, brand: last.brand}
        } catch (_) { /* no permission store: behave as before */ }
    }
    const rememberLastCube = (device, brand) => {
        if (!device?.id) return
        writeJson(LAST_CUBE_KEY, {id: device.id, name: device.name || '', brand})
    }
    // A remembered device has to be seen advertising before a GATT connect is
    // likely to work. Without watchAdvertisements just try the connect.
    const ADVERTISEMENT_WAIT_MS = 8000
    const waitForAdvertisement = (device) => new Promise((resolve) => {
        if (typeof device?.watchAdvertisements !== 'function') { resolve(); return }
        const abort = new AbortController()
        const done = () => {
            clearTimeout(timer)
            try { device.removeEventListener('advertisementreceived', done) } catch (_) {}
            abort.abort()
            resolve()
        }
        const timer = setTimeout(done, ADVERTISEMENT_WAIT_MS)
        device.addEventListener('advertisementreceived', done)
        device.watchAdvertisements({signal: abort.signal}).catch(done)
    })
    const connectLast = () => {
        if (!lastCube.value || !lastCubeDevice || connecting.value || connected.value) return
        pendingDevice = lastCubeDevice
        return connect(lastCube.value.brand)
    }

    // Install the wrapper once. Some browsers expose navigator.bluetooth as
    // read-only, so fall back from plain assignment to defineProperty on the
    // bluetooth object, then to shadowing navigator.bluetooth with a proxy.
    let requestDevicePatched = false
    const patchRequestDevice = () => {
        if (requestDevicePatched || !navigator.bluetooth) return
        const bt = navigator.bluetooth
        const wrapped = wrapRequestDevice(bt.requestDevice.bind(bt))
        try { bt.requestDevice = wrapped } catch (_) { /* try harder below */ }
        if (bt.requestDevice !== wrapped) {
            try {
                Object.defineProperty(bt, 'requestDevice', {value: wrapped, configurable: true})
            } catch (_) { /* try harder below */ }
        }
        if (bt.requestDevice !== wrapped) {
            try {
                // plain shadow object (a Proxy would trip invariants on a
                // frozen target); other members are carried over bound
                const shadow = {requestDevice: wrapped}
                for (const k in bt) {
                    if (k === 'requestDevice') continue
                    const v = bt[k]
                    shadow[k] = typeof v === 'function' ? v.bind(bt) : v
                }
                Object.defineProperty(navigator, 'bluetooth', {value: shadow, configurable: true})
            } catch (_) { /* proceed unwrapped: original behaviour */ }
        }
        requestDevicePatched = true
    }

    // Connect a GAN cube via gan-web-bluetooth.
    const connectGan = async (display, attempt) => {
        const {connectGanCube} = await import('gan-web-bluetooth')
        patchRequestDevice()
        const conn = await connectGanCube(ganMacProvider)
        if (!adoptAttempt(attempt)) { closeAbandoned(conn); return }
        cube = conn
        cubeDisconnect = () => { try { conn.disconnect() } catch (_) {} }
        connected.value = true
        deviceName.value = conn.deviceName || 'GAN Smart Cube'
        logEvent('connect', {device: deviceName.value, lib: 'gan-web-bluetooth'})
        // The library exposes the BluetoothDevice; keep it for liveness polling.
        gattDevice = conn.device || null
        subscriptions.push(conn.events$.subscribe(event => {
            if (event.type === 'MOVE') {
                logLib(event.move, event)
                onMove(event.move, event.cubeTimestamp)
            } else if (event.type === 'BATTERY') {
                battery.value = event.batteryLevel
            } else if (event.type === 'DISCONNECT') {
                onGattDisconnect()
            }
        }))
        startLivenessMonitor()
        rememberMac(gattDevice?.name || conn.deviceName, conn.deviceMAC)
        rememberLastCube(gattDevice, 'gan')
        // Ask for the cube's state first: the library ignores every turn of a
        // Gen2/Gen3 cube until the cube has reported its state once.
        try { await conn.sendCubeCommand({type: 'REQUEST_FACELETS'}) } catch (_) {}
        // Ask the cube to report its hardware info and battery level.
        try { await conn.sendCubeCommand({type: 'REQUEST_HARDWARE'}) } catch (_) {}
        try { await conn.sendCubeCommand({type: 'REQUEST_BATTERY'}) } catch (_) {}
        display.showToast('Connected to ' + deviceName.value, 'success')
    }

    // A connect attempt can wedge: the MoYu library waits forever for the cube
    // to answer with its MAC, and GAN's advertisement-based MAC lookup can sit
    // for a while too. Without a deadline the UI just stays "disconnected" with
    // no error and no way to retry, and the half-open GATT link keeps the cube
    // bound to the browser.
    //
    // The deadline can't simply run from the start of connect(): the browser's
    // device chooser is open inside that same promise and the user may take as
    // long as they like there. So the short handshake deadline is armed only
    // once a device has been picked; until then a much longer one runs purely
    // so a wedged attempt can't stick around forever.
    const HANDSHAKE_TIMEOUT_MS = 30000
    const CHOOSER_TIMEOUT_MS = 300000

    let deadlineTimer = null
    let deadlineReject = null
    const armDeadline = (ms) => {
        clearTimeout(deadlineTimer)
        deadlineTimer = setTimeout(() => {
            deadlineReject?.(Object.assign(new Error('the cube did not answer'), {name: 'TimeoutError'}))
        }, ms)
    }
    const clearDeadline = () => {
        clearTimeout(deadlineTimer)
        deadlineTimer = null
        deadlineReject = null
    }

    // Attempt bookkeeping. A timed-out attempt can still succeed later, long
    // after we gave up on it; `attempt` marks who is allowed to install itself
    // as the live connection, and anyone else closes what they opened.
    let attemptSeq = 0
    let currentAttempt = 0
    const adoptAttempt = (attempt) => attempt === currentAttempt
    const closeAbandoned = (c) => {
        try { c?.commands?.disconnect?.() } catch (_) {}
        try { c?.disconnect?.() } catch (_) {}
        closeGatt(c?.device)
    }

    const connect = async (brand = 'moyu') => {
        const display = useDisplayStore()
        // Two attempts in flight would each open their own GATT link, and the
        // one that loses is never closed — that alone can make the cube
        // unreachable for the rest of the session.
        if (connecting.value || connected.value) return
        const attempt = currentAttempt = ++attemptSeq
        connecting.value = true
        try {
            if (!navigator.bluetooth) {
                display.showToast('Bluetooth is not supported in this browser', 'danger')
                return
            }
            const deadline = new Promise((_, reject) => { deadlineReject = reject })
            armDeadline(CHOOSER_TIMEOUT_MS)
            const pending = brand === 'gan'
                ? connectGan(display, attempt)
                : connectMoyu(display, attempt)
            await Promise.race([pending, deadline])
        } catch (e) {
            console.error('Bluetooth connect failed:', e)
            // Give up on this attempt before cleaning up, so a late success
            // tears itself down instead of installing a connection nobody
            // expects any more.
            if (currentAttempt === attempt) currentAttempt = 0
            cleanupConnection()
            if (e?.name === 'NotFoundError') {
                display.showToast(showAllDevices.value
                    ? 'No smart cube found. Make sure your cube is on and nearby.'
                    : i18n.global.t('nav.bluetooth_not_found_filtered'), 'danger')
            } else if (e?.name === 'TimeoutError') {
                display.showToast('The cube did not respond. Turn it off and on again, then retry.', 'danger')
            } else {
                // Include the error name so failures on browsers we can't debug
                // directly (e.g. Bluefy on iOS) can be reported back.
                const detail = [e?.name, e?.message].filter(Boolean).join(': ') || 'Unknown error'
                display.showToast('Failed to connect: ' + detail, 'danger')
            }
        } finally {
            pendingDevice = null
            clearDeadline()
            connecting.value = false
        }
    }

    const disconnect = () => {
        const display = useDisplayStore()
        if (keyboardListener) {
            disconnectKeyboard()
            display.showToast('Keyboard simulator disconnected', 'info')
            return
        }
        cleanupConnection()
        display.showToast('Smart cube disconnected', 'info')
    }

    // Close a GATT link we may still be holding. Safe on an already-closed one.
    const closeGatt = (device) => {
        try {
            if (device?.gatt?.connected) device.gatt.disconnect()
        } catch (_) { /* the link is gone anyway */ }
    }

    // Re-entrancy guard: the GAN library emits DISCONNECT synchronously from
    // inside its disconnect(), which comes back through onGattDisconnect().
    let tearingDown = false

    const cleanupConnection = () => {
        if (tearingDown) return
        tearingDown = true
        try {
            logEvent('disconnect')
            stopLivenessMonitor()
            for (const s of subscriptions) { try { s.unsubscribe() } catch (_) {} }
            subscriptions = []
            // Always close the link ourselves instead of trusting the brand
            // library to have done it. It only closes on its happy path (and
            // GAN only after awaiting stopNotifications), while this runs on
            // every teardown — user disconnect, silent drop, failed or
            // abandoned connect. A cube left bound to the browser stops
            // advertising, so it never shows up in the chooser again and no
            // later attempt can reach it until the page is reloaded.
            if (cubeDisconnect) { try { cubeDisconnect() } catch (_) {} }
            closeGatt(gattDevice)
            closeGatt(lastRequestedDevice)
            if (gattDevice) {
                try { gattDevice.removeEventListener('gattserverdisconnected', onGattDisconnect) } catch (_) {}
            }
            gattDevice = null
            lastRequestedDevice = null
            cube = null
            cubeDisconnect = null
            connected.value = false
            deviceName.value = null
            battery.value = null
            resetTracking()
        } finally {
            tearingDown = false
        }
    }


    // `nextScrambleString`: the case that comes after this one, when the
    // caller knows it, so a cancellation into it can be recognised. `caseId`:
    // the case being armed, so a wrong execution can be named and booked.
    // In normal mode the virtual cube starts solved and the user reproduces the
    // scramble; in letter-pair mode it starts scrambled (see cube_tracker.ts).
    /** @param {string} scrambleString @param {string | null} [nextScrambleString] @param {string | null} [caseId] */
    const startTracking = async (scrambleString, nextScrambleString = null, caseId = null) => {
        if (!scrambleString) return
        if (caseId !== trackedCaseId) caseMistake = null
        trackedCaseId = caseId
        tracker.prepare(scrambleString, nextScrambleString)
        tracker.arm(await getKPuzzle())
    }

    const resetTracking = () => {
        logEvent('untrack')
        tracker.reset()
        trackedCaseId = null
        caseMistake = null
        lastSolveTiming.value = null
    }

    const pauseTracking = () => { tracker.pause(); logEvent('pause') }
    const resumeTracking = () => { tracker.resume(); logEvent('resume') }

    // Re-arm tracking for the current case from the beginning. In normal mode
    // this resets the virtual cube to solved (re-sync after the physical cube is
    // back to solved); in letter-pair mode it re-scrambles the virtual cube so the
    // case can be attempted again. Useful after the user did random moves (e.g.
    // while paused).
    const resetToSolved = async () => {
        const kpuzzle = await getKPuzzle()
        tracker.rearm(kpuzzle)
    }

    // The mistake made on `caseId` since it was armed, handed out once.
    const consumeMistake = (caseId) => {
        const m = caseMistake
        caseMistake = null
        return m && m.caseId === caseId ? m.diagnosis : null
    }

    // Every turn the app acts on. `cubeTime`: when the cube says the turn
    // happened, in ms on its own clock, or null/undefined when it does not
    // report one (see spin_gesture.ts). `arrivedAt`: when the turn reached the
    // browser (performance.now()).
    /** @param {string} rawMove @param {number | null} [cubeTime] @param {number | null} [arrivedAt] */
    const onMove = (rawMove, cubeTime = null, arrivedAt = null) => {
        tracker.turn(rawMove, cubeTime, arrivedAt)
    }

    // Keyboard simulator for testing without a real cube
    let keyboardListener = null

    const connectKeyboard = () => {
        if (keyboardListener) return
        connected.value = true
        deviceName.value = 'Keyboard Simulator'
        battery.value = 100

        const keyMap = {
            'r': 'R', 'l': 'L', 'u': 'U', 'd': 'D', 'f': 'F', 'b': 'B',
            'R': "R'", 'L': "L'", 'U': "U'", 'D': "D'", 'F': "F'", 'B': "B'",
        }

        keyboardListener = (e) => {
            let move = null
            const lower = e.key.toLowerCase()
            if (e.ctrlKey && 'rludfb'.includes(lower)) {
                move = lower.toUpperCase() + '2'
            } else {
                move = keyMap[e.key]
            }
            if (move && (phase.value === 'scrambling' || phase.value === 'awaiting_solve' || phase.value === 'solving')) {
                e.preventDefault()
                e.stopPropagation()
                onMove(move)
            }
        }
        window.addEventListener('keydown', keyboardListener, true) // capture phase
        console.log(
            '%cKeyboard cube simulator active!',
            'color: #0d6efd; font-weight: bold',
            '\n  r/l/u/d/f/b = clockwise',
            '\n  R/L/U/D/F/B (shift) = prime',
            '\n  Ctrl+r/l/u/d/f/b = double (R2, L2, ...)',
            '\n  Disconnect: window.btSim.disconnect()'
        )
    }

    const disconnectKeyboard = () => {
        if (keyboardListener) {
            window.removeEventListener('keydown', keyboardListener, true)
            keyboardListener = null
        }
        connected.value = false
        deviceName.value = null
        battery.value = null
        resetTracking()
    }

    // Expose internals for btSim (set up after store return)
    const _getInternals = () => ({ connectKeyboard, disconnectKeyboard, onMove })

    return {
        connected, connecting, deviceName, battery,
        phase, scrambleMoves, position, correctionMoves, pendingFaceTurn, paused,
        tooFarFromSolved, resetSignal, hintSignal, lastSolveMoves, consumeSolveMoves, lastSolveTiming, consumeSolveTiming, warmupLibraries,
        diagnosis, consumeMistake,
        cubeLogOn, cubeLogSize, cubeLogMismatches, startCubeLog, stopCubeLog, downloadCubeLog, cubeLogDump,
        lastSolveTimes, lastSolveCombined, lastSolveNext, lastSolveStart,
        forceLetterPair,
        connect, disconnect, startTracking, resetTracking,
        showAllDevices, setShowAllDevices, lastCube, refreshLastCube, connectLast,
        pauseTracking, resumeTracking, resetToSolved, _getInternals
    }
})

// Expose keyboard simulator on window at module load time (no store instantiation needed)
if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'btSim', {
        get() {
            const store = useBluetoothCubeStore()
            const { connectKeyboard, disconnectKeyboard, onMove } = store._getInternals()
            return {
                connect: connectKeyboard,
                disconnect: disconnectKeyboard,
                move: (m) => onMove(m),
            }
        },
        configurable: true
    })
}
