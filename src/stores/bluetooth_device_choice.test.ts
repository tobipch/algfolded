import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// The chooser lists only smart cubes (the libraries' own name filters) on
// Chromium, every device on request or elsewhere; the last cube can be
// reconnected without the chooser where the browser keeps permissions; and
// every cube's MAC address is remembered by name.

class FakeGatt {
  connected = false
  device: FakeDevice
  constructor(device: FakeDevice) { this.device = device }
  async connect() { this.connected = true; return this }
  disconnect() { this.connected = false }
}

let nextId = 0
class FakeDevice {
  id = 'dev-' + (++nextId)
  name: string
  gatt: FakeGatt
  constructor(name: string) { this.name = name; this.gatt = new FakeGatt(this) }
  addEventListener() {}
  removeEventListener() {}
}

const LIB_REQUEST = { filters: [{ namePrefix: 'WCU_MY32' }, { namePrefix: 'QY-QYSC' }], optionalServices: [0xfff0] }

let deviceName = 'WCU_MY32_ABCD'
let refuseFiltered = false
const requestDevice = vi.fn(async (options: any) => {
  if (refuseFiltered && options.filters) throw new TypeError('Failed to execute requestDevice')
  return new FakeDevice(deviceName)
})
const getDevices = vi.fn(async () => [] as FakeDevice[])

const makeSubject = () => ({ subscribe: () => ({ unsubscribe: () => {} }) })

let macProvider: ((d: FakeDevice) => Promise<string | null>) | undefined
let usedDevice: FakeDevice | null = null
const connectSmartCube = vi.fn(async (provider?: (d: FakeDevice) => Promise<string | null>) => {
  macProvider = provider
  const device = await (navigator as any).bluetooth.requestDevice(LIB_REQUEST)
  usedDevice = device
  await device.gatt.connect()
  return {
    device,
    events: { moves: makeSubject(), info: makeSubject(), state: makeSubject() },
    commands: { disconnect: async () => device.gatt.disconnect() },
  }
})

const connectGanCube = vi.fn(async () => {
  const device = await (navigator as any).bluetooth.requestDevice({ filters: [{ namePrefix: 'GAN' }], optionalManufacturerData: [1] })
  usedDevice = device
  await device.gatt.connect()
  return {
    device, deviceName: device.name, deviceMAC: 'ab:cd:ef:12:34:56',
    events$: { subscribe: () => ({ unsubscribe: () => {} }) },
    sendCubeCommand: async () => {},
    disconnect: async () => device.gatt.disconnect(),
  }
})

vi.mock('btcube-web', () => ({ connectSmartCube: (...a: unknown[]) => connectSmartCube(...a as []) }))
vi.mock('gan-web-bluetooth', () => ({ connectGanCube: (...a: unknown[]) => connectGanCube(...a as []) }))

const freshStore = async () => {
  const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
  return useBluetoothCubeStore()
}

const setChromium = (on: boolean) => {
  Object.defineProperty(navigator, 'userAgentData', { value: on ? { brands: [] } : undefined, configurable: true })
}

beforeEach(() => {
  vi.resetModules()
  setActivePinia(createPinia())
  localStorage.clear()
  deviceName = 'WCU_MY32_ABCD'
  refuseFiltered = false
  usedDevice = null
  macProvider = undefined
  requestDevice.mockClear()
  getDevices.mockReset()
  getDevices.mockResolvedValue([])
  Object.defineProperty(navigator, 'bluetooth', {
    value: { requestDevice, getDevices }, configurable: true, writable: true,
  })
  setChromium(true)
})

afterEach(() => { setChromium(false); vi.restoreAllMocks() })

describe('which devices the chooser lists', () => {
  it('only smart cubes on Chromium by default', async () => {
    const bt = await freshStore()
    expect(bt.showAllDevices).toBe(false)
    await bt.connect('moyu')
    expect(requestDevice).toHaveBeenCalledWith(LIB_REQUEST)
    expect(bt.connected).toBe(true)
  })

  it('every device once the user asks for it, and that sticks', async () => {
    let bt = await freshStore()
    bt.setShowAllDevices(true)
    await bt.connect('moyu')
    expect(requestDevice.mock.calls[0][0]).toEqual({
      acceptAllDevices: true, optionalServices: ['0000fff0-0000-1000-8000-00805f9b34fb'],
    })
    vi.resetModules(); setActivePinia(createPinia())
    bt = await freshStore()
    expect(bt.showAllDevices).toBe(true)
  })

  it('every device on non-Chromium browsers, as before', async () => {
    setChromium(false)
    const bt = await freshStore()
    expect(bt.showAllDevices).toBe(true)
    await bt.connect('moyu')
    expect(requestDevice.mock.calls[0][0].acceptAllDevices).toBe(true)
  })

  it('falls back to every device when the browser refuses the filters', async () => {
    refuseFiltered = true
    const bt = await freshStore()
    await bt.connect('moyu')
    expect(requestDevice).toHaveBeenCalledTimes(2)
    expect(requestDevice.mock.calls[1][0].acceptAllDevices).toBe(true)
    expect(bt.connected).toBe(true)
  })
})

describe('the last cube', () => {
  it('is offered only when the browser still allows it, and connects without the chooser', async () => {
    let bt = await freshStore()
    await bt.connect('moyu')
    const first = usedDevice!
    bt.disconnect()

    vi.resetModules(); setActivePinia(createPinia())
    bt = await freshStore()
    await bt.refreshLastCube()
    expect(bt.lastCube).toBe(null) // browser offers nothing (no getDevices permission)

    getDevices.mockResolvedValue([first])
    await bt.refreshLastCube()
    expect(bt.lastCube).toEqual({ name: 'WCU_MY32_ABCD', brand: 'moyu' })

    requestDevice.mockClear()
    await bt.connectLast()
    expect(requestDevice).not.toHaveBeenCalled()
    expect(usedDevice).toBe(first)
    expect(bt.connected).toBe(true)
  })

  it('remembers the brand, so a GAN cube reconnects through GAN', async () => {
    deviceName = 'GANic4_1234'
    const bt = await freshStore()
    await bt.connect('gan')
    const first = usedDevice
    bt.disconnect()
    getDevices.mockResolvedValue([first as any])
    await bt.refreshLastCube()
    expect(bt.lastCube).toEqual({ name: 'GANic4_1234', brand: 'gan' })
  })

  it('stays away without getDevices', async () => {
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice }, configurable: true, writable: true })
    const bt = await freshStore()
    await bt.connect('moyu')
    bt.disconnect()
    await bt.refreshLastCube()
    expect(bt.lastCube).toBe(null)
  })
})

describe('remembered MAC addresses', () => {
  it('keeps the MAC of a GAN cube', async () => {
    deviceName = 'GANic4_1234'
    const bt = await freshStore()
    await bt.connect('gan')
    expect(JSON.parse(localStorage.getItem('algfolded_cube_macs')!)).toEqual({ GANic4_1234: 'AB:CD:EF:12:34:56' })
  })

  it('asks once for a cube whose MAC the library cannot derive, then reuses it', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('11-22-33-44-55-66')
    const bt = await freshStore()
    await bt.connect('moyu')
    const device = new FakeDevice('WCU_MY32')
    expect(await macProvider!(device)).toBe('11:22:33:44:55:66')
    expect(await macProvider!(device)).toBe('11:22:33:44:55:66')
    expect(prompt).toHaveBeenCalledTimes(1)
  })
})
