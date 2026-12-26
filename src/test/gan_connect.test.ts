import {beforeEach, expect, it, vi} from 'vitest'
import {createPinia, setActivePinia} from 'pinia'
// @ts-expect-error -- comes with gan-web-bluetooth, has no types
import aes from 'aes-js'
import {useBluetoothCubeStore} from '@/stores/BluetoothCubeStore'
import {useSettingsStore} from '@/stores/SettingsStore'

// A simulated GAN Gen2 cube behind the real gan-web-bluetooth library. Like
// the cube of the bug report it only answers what it is asked, and the library
// drops every turn until the cube has reported its state once.

const MAC = 'AA:BB:CC:DD:EE:01'
const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dc4179'
const COMMAND = '28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4'

const salt = MAC.split(':').map(x => parseInt(x, 16)).reverse()
const salted = (bytes: number[]) => bytes.map((v, i) => (i < 6 ? (v + salt[i]) % 0xFF : v))
const KEY = salted([0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53])
const IV = salted([0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43])

// 20-byte messages: the first and the last 16 bytes are encrypted in turn.
const crypt = (how: 'encrypt' | 'decrypt', data: Uint8Array) => {
    const out = new Uint8Array(data)
    for (const at of how === 'encrypt' ? [0, 4] : [4, 0]) {
        const cbc = new aes.ModeOfOperation.cbc(KEY, IV)
        out.set(cbc[how](out.slice(at, at + 16)), at)
    }
    return out
}

/** [value, bits] fields -> a 20-byte message */
const pack = (fields: number[][]) => {
    const bits = fields.map(([v, n]) => v.toString(2).padStart(n, '0')).join('').padEnd(160, '0')
    return Uint8Array.from(bits.match(/.{8}/g)!, b => parseInt(b, 2))
}

const fakeCube = () => {
    const state: any = Object.assign(new EventTarget(), {
        startNotifications: async () => {}, stopNotifications: async () => {},
    })
    const send = (fields: number[][]) => {
        state.value = new DataView(crypt('encrypt', pack(fields)).buffer)
        state.dispatchEvent(new Event('characteristicvaluechanged'))
    }
    const command = {
        writeValue: async (message: Uint8Array) => {
            const opcode = crypt('decrypt', new Uint8Array(message))[0]
            if (opcode === 0x09) send([[9, 4], [0, 4], [95, 8]])
            if (opcode === 0x04) send([
                [4, 4], [0, 8],
                ...Array.from({length: 7}, (_, i) => [i, 3]), [0, 14],
                ...Array.from({length: 11}, (_, i) => [i, 4]),
            ])
        },
    }
    const service = {uuid: SERVICE, getCharacteristic: async (id: string) => (id === COMMAND ? command : state)}
    const device = Object.assign(new EventTarget(), {
        id: 'cube-1', name: 'GANicTEST',
        gatt: {connected: true, disconnect() {}, connect: async () => ({getPrimaryServices: async () => [service]})},
    })
    let serial = 0
    // a clockwise U turn, 50 ms after the one before
    const turnU = () => send([[2, 4], [++serial, 8], [0, 4], [0, 1], [0, 30], [50, 16]])
    return {device, turnU}
}

beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
})

it('registers the turns of a GAN cube that reports its state only when asked', async () => {
    const {device, turnU} = fakeCube()
    vi.stubGlobal('navigator', {bluetooth: {requestDevice: async () => device}})
    vi.stubGlobal('prompt', () => MAC)
    useSettingsStore().store.letterPairMode = true

    const bt = useBluetoothCubeStore()
    try {
        await bt.connect('gan')
        expect(bt.connected).toBe(true)
        await vi.waitFor(() => expect(bt.battery).toBe(95))

        await bt.startTracking("R U R' U'")
        expect(bt.phase).toBe('awaiting_solve')
        turnU()
        await vi.waitFor(() => expect(bt.phase).toBe('solving'))
    } finally {
        bt.disconnect()
        vi.unstubAllGlobals()
    }
})
