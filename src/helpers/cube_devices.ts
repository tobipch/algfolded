// Choosing and remembering the smart cube. Pure: no store, no DOM, no
// navigator - the caller hands in what the browser offers.
//
// The cube libraries ask the browser for a device with name-prefix filters
// (GAN/MG/AiCube, WCU_MY32, QY-QYSC). They also pick their driver by that same
// name afterwards, so a device the filter hides could not have connected
// anyway. Web Bluetooth never exposes a MAC address, so nothing is filtered
// by MAC.

/** The subset of RequestDeviceOptions the cube libraries use. */
export interface DeviceRequest {
    filters?: Array<{services?: Array<string | number>, namePrefix?: string}>
    optionalServices?: Array<string | number>
    optionalManufacturerData?: number[]
    acceptAllDevices?: boolean
}

/** BLE 16/32-bit numeric UUID -> canonical 128-bit string form. */
export const canonicalUuid = (u: string | number): string =>
    typeof u === 'number'
        ? '0000' + (u >>> 0).toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb'
        : u

/** Every service UUID mentioned anywhere in a request. */
export const collectServices = (options: DeviceRequest): string[] => {
    const out = new Set<string>()
    for (const f of options.filters || []) {
        for (const s of f.services || []) out.add(canonicalUuid(s))
    }
    for (const s of options.optionalServices || []) out.add(canonicalUuid(s))
    return [...out]
}

/**
 * The request the browser actually gets.
 *
 * - `showAll: false` on Chromium: the library's own request, so the chooser
 *   lists only smart cubes.
 * - `showAll: true`, or any non-Chromium browser (Bluefy on iOS rejects
 *   numeric UUIDs and `optionalManufacturerData`, and its name filters often
 *   list nothing): every nearby device, all services reachable.
 *
 * Chromium keeps `optionalManufacturerData` in both cases: GAN reads the cube's
 * MAC address from it, and without it the user is asked to type the MAC.
 */
export const chooserOptions = (
    options: DeviceRequest,
    {showAll, chromium}: {showAll: boolean, chromium: boolean},
): DeviceRequest => {
    if (!showAll && chromium) return options
    const out: DeviceRequest = {acceptAllDevices: true, optionalServices: collectServices(options)}
    if (chromium && options.optionalManufacturerData) {
        out.optionalManufacturerData = options.optionalManufacturerData
    }
    return out
}

/**
 * The browser refused the shape of the request (as opposed to the user
 * cancelling, a missing adapter or a permission error). Worth one retry with
 * the permissive request.
 */
export const looksLikeOptionsRejection = (e: unknown): boolean => {
    const err = e as {name?: string, message?: string} | null
    return err?.name === 'TypeError' ||
        /parse|argument|member|dictionary|not a valid|expected|malformed/i.test(err?.message || '')
}

// --- Remembered MAC addresses -------------------------------------------------

const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/

/** "ab-cd-ef-12-34-56" / " AB:CD:EF:12:34:56 " -> "AB:CD:EF:12:34:56", else null. */
export const normalizeMac = (mac: unknown): string | null => {
    if (typeof mac !== 'string') return null
    const m = mac.trim().replace(/-/g, ':').toLowerCase()
    return MAC_RE.test(m) ? m.toUpperCase() : null
}

/** MAC addresses by advertised device name, for every brand. */
export type MacBook = Record<string, string>

/** The saved MAC of a cube, or null. Tolerates a corrupt stored value. */
export const macFor = (book: unknown, name: string | null | undefined): string | null => {
    if (!name || !book || typeof book !== 'object') return null
    return normalizeMac((book as Record<string, unknown>)[name])
}

/** A copy of `book` with `mac` saved for `name`; unchanged when either is unusable. */
export const withMac = (book: unknown, name: string | null | undefined, mac: unknown): MacBook => {
    const clean: MacBook = {}
    if (book && typeof book === 'object') {
        for (const [k, v] of Object.entries(book as Record<string, unknown>)) {
            const m = normalizeMac(v)
            if (m) clean[k] = m
        }
    }
    const m = normalizeMac(mac)
    if (name && m) clean[name] = m
    return clean
}

// --- The last cube --------------------------------------------------------------

export type CubeBrand = 'gan' | 'moyu'

/** What is kept of the last connected cube. */
export interface LastCube {
    id: string
    name: string
    brand: CubeBrand
}

export const parseLastCube = (raw: unknown): LastCube | null => {
    const r = raw as Partial<LastCube> | null
    if (!r || typeof r !== 'object') return null
    if (typeof r.id !== 'string' || !r.id) return null
    if (r.brand !== 'gan' && r.brand !== 'moyu') return null
    return {id: r.id, name: typeof r.name === 'string' ? r.name : '', brand: r.brand}
}

/**
 * The remembered device among those the browser still allows this page
 * (`navigator.bluetooth.getDevices()`), matched by its id.
 */
export const findLastDevice = <D extends {id: string}>(devices: readonly D[], last: LastCube | null): D | null =>
    (last && devices.find(d => d.id === last.id)) || null
